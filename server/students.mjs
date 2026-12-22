import { createClient } from '@supabase/supabase-js'
import { internalIdError, internalIdTaken, isUniqueViolation, normalizeInternalId } from './internal-id.mjs'
import { canEnrolStudents, isInternalRole, normalizeRole } from './roles.mjs'

const MAX_BODY_BYTES = 50_000

function supabaseUrl(env) {
  return (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').trim()
}

function publishableKey(env) {
  return (env.VITE_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || '').trim()
}

function serviceRoleKey(env) {
  return (env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
}

function bearerToken(req) {
  const header = req.headers.authorization || req.headers.Authorization || ''
  const match = String(header).match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || ''
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request too large.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
      } catch {
        reject(new Error('Invalid JSON.'))
      }
    })
    req.on('error', reject)
  })
}

function json(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

async function authenticateStudentCaller(req, env) {
  const url = supabaseUrl(env)
  const anon = publishableKey(env)
  const service = serviceRoleKey(env)
  if (!url || !anon || !service) {
    const error = new Error(
      'Student accounts are not configured. Add SUPABASE_SERVICE_ROLE_KEY to the server .env (never prefix it with VITE_).',
    )
    error.status = 500
    throw error
  }

  const token = bearerToken(req)
  if (!token) {
    const error = new Error('Please sign in again to continue.')
    error.status = 401
    throw error
  }

  const publicClient = createClient(url, anon)
  const {
    data: { user: caller },
    error: authError,
  } = await publicClient.auth.getUser(token)
  if (authError || !caller) {
    const error = new Error('Please sign in again to continue.')
    error.status = 401
    throw error
  }

  const admin = createClient(url, service)
  const { data: callerProfile, error: profileError } = await admin
    .from('profiles')
    .select('id, role, email')
    .eq('id', caller.id)
    .maybeSingle()

  if (profileError || !callerProfile) {
    const error = new Error('Your profile was not found.')
    error.status = 403
    throw error
  }
  if (!canEnrolStudents(callerProfile.role)) {
    const error = new Error('You do not have permission to enrol a student.')
    error.status = 403
    throw error
  }

  return { admin, callerProfile }
}

async function resolveEnrolParent(admin, callerProfile, bodyParentId) {
  const callerRole = normalizeRole(callerProfile.role)

  if (isInternalRole(callerRole)) {
    if (!bodyParentId) {
      const error = new Error('Select a parent account to enrol this student under.')
      error.status = 400
      throw error
    }

    const { data: parentRow, error: parentError } = await admin
      .from('parents')
      .select('id')
      .eq('id', bodyParentId)
      .maybeSingle()

    if (parentError || !parentRow) {
      const error = new Error('Parent account not found.')
      error.status = 400
      throw error
    }

    const { data: targetProfile, error: targetError } = await admin
      .from('profiles')
      .select('id, role, email')
      .eq('id', bodyParentId)
      .maybeSingle()

    if (targetError || !targetProfile || normalizeRole(targetProfile.role) !== 'parent') {
      const error = new Error('Parent account not found.')
      error.status = 400
      throw error
    }

    return {
      parentId: targetProfile.id,
      parentEmail: targetProfile.email,
    }
  }

  if (bodyParentId && bodyParentId !== callerProfile.id) {
    const error = new Error('You can only enrol students under your own account.')
    error.status = 403
    throw error
  }

  return {
    parentId: callerProfile.id,
    parentEmail: callerProfile.email,
  }
}

export async function checkStudentEmailInUse(admin, email, parentEmail) {
  const normalized = String(email || '')
    .trim()
    .toLowerCase()

  if (!normalized) {
    return { available: false, message: 'Enter a student email address.' }
  }
  if (!isValidEmail(normalized)) {
    return { available: false, message: 'Enter a valid email address.' }
  }
  if (normalized === String(parentEmail || '').trim().toLowerCase()) {
    return {
      available: false,
      message: 'Use a different email for the student login — not the parent email.',
    }
  }

  const { data: profileMatch, error: profileError } = await admin
    .from('profiles')
    .select('id, role')
    .eq('email', normalized)
    .maybeSingle()

  if (profileError) {
    return { available: false, message: profileError.message }
  }
  if (profileMatch) {
    return {
      available: false,
      message: 'This email is already registered on the platform',
    }
  }

  const { data: studentMatch, error: studentError } = await admin
    .from('students')
    .select('id')
    .eq('email', normalized)
    .maybeSingle()

  if (studentError) {
    return { available: false, message: studentError.message }
  }
  if (studentMatch) {
    return {
      available: false,
      message: 'This email is already registered on the platform',
    }
  }

  return { available: true }
}

async function handleCheckEmail(req, res, env, query) {
  if (req.method !== 'GET') {
    json(res, 405, { error: 'Method not allowed.' })
    return
  }

  try {
    const { admin, callerProfile } = await authenticateStudentCaller(req, env)
    const bodyParentId = String(query.get('parent_id') || '').trim()
    const email = String(query.get('email') || '').trim()
    const { parentEmail } = await resolveEnrolParent(admin, callerProfile, bodyParentId)
    const result = await checkStudentEmailInUse(admin, email, parentEmail)
    json(res, 200, result)
  } catch (error) {
    json(res, error.status || 500, {
      available: false,
      message: error instanceof Error ? error.message : 'Unable to check this email.',
    })
  }
}

async function handleEnrol(req, res, env) {
  if (req.method !== 'POST') {
    json(res, 405, { error: 'Method not allowed.' })
    return
  }

  try {
    const { admin, callerProfile } = await authenticateStudentCaller(req, env)
    const body = await readJson(req)
    const bodyParentId = String(body.parent_id || '').trim()
    const { parentId, parentEmail } = await resolveEnrolParent(admin, callerProfile, bodyParentId)

    const fullName = String(body.full_name || '').trim()
    const email = String(body.email || '').trim().toLowerCase()
    const city = String(body.city || '').trim()
    const state = String(body.state || '').trim()
    const grade = String(body.grade || '').trim()
    const board = String(body.board || '').trim()
    const schoolName = String(body.school_name || '').trim()
    const password = String(body.password || '')
    const staffEnrol = isInternalRole(callerProfile.role)
    const internalId = staffEnrol ? normalizeInternalId(body.internal_id) : ''

    if (!fullName || !email || !password || !city || !state || !grade || !board || !schoolName) {
      json(res, 400, { error: 'Please fill in every enrolment field.' })
      return
    }
    if (staffEnrol) {
      const idError = internalIdError(body.internal_id, { required: true, label: 'student ID' })
      if (idError) {
        json(res, 400, { error: idError })
        return
      }
      const availability = await internalIdTaken(admin, 'students', internalId)
      if (availability.error) {
        json(res, 500, { error: availability.error })
        return
      }
      if (availability.taken) {
        json(res, 409, { error: 'This student ID is already used by another student.' })
        return
      }
    }
    if (password.length < 8) {
      json(res, 400, { error: 'Student password must be at least 8 characters.' })
      return
    }

    const emailCheck = await checkStudentEmailInUse(admin, email, parentEmail)
    if (!emailCheck.available) {
      json(res, 409, { error: emailCheck.message || 'This email is already in use.' })
      return
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
      app_metadata: { role: 'student' },
    })

    if (createError || !created.user) {
      const message = createError?.message || 'Unable to create the student login.'
      if (/already/i.test(message) || /registered/i.test(message)) {
        json(res, 409, { error: 'That email already has an account. Use a different student email.' })
        return
      }
      json(res, 400, { error: message })
      return
    }

    const studentUserId = created.user.id
    const { error: roleError } = await admin
      .from('profiles')
      .update({ role: 'student', full_name: fullName, email })
      .eq('id', studentUserId)

    if (roleError) {
      await admin.auth.admin.deleteUser(studentUserId)
      json(res, 500, { error: roleError.message })
      return
    }

    const { data: student, error: insertError } = await admin
      .from('students')
      .insert({
        parent_id: parentId,
        user_id: studentUserId,
        email,
        full_name: fullName,
        city,
        state,
        grade,
        board,
        school_name: schoolName,
        internal_id: staffEnrol ? internalId : null,
      })
      .select('*')
      .single()

    if (insertError || !student) {
      await admin.auth.admin.deleteUser(studentUserId)
      if (isUniqueViolation(insertError)) {
        json(res, 409, { error: 'This student ID is already used by another student.' })
        return
      }
      json(res, 500, { error: insertError?.message || 'Unable to save the student record.' })
      return
    }

    json(res, 200, {
      ok: true,
      student,
    })
  } catch (error) {
    json(res, error.status || 500, {
      error: error instanceof Error ? error.message : 'Unable to enrol this student.',
    })
  }
}

async function updateStudentDetails(admin, studentId, body, res) {
  const changes = {}
  for (const field of ['full_name', 'school_name', 'city', 'state', 'board', 'grade', 'notes']) {
    if (!Object.hasOwn(body, field)) continue
    if (typeof body[field] !== 'string' || (field !== 'notes' && !body[field].trim())) {
      return json(res, 400, { error: 'Enter a value for each edited student field.' })
    }
    changes[field] = body[field].trim() || null
  }
  if (Object.hasOwn(body, 'internal_id')) {
    const idError = internalIdError(body.internal_id, { required: true, label: 'student ID' })
    if (idError) return json(res, 400, { error: idError })
    changes.internal_id = normalizeInternalId(body.internal_id)
  }
  if (!Object.keys(changes).length) {
    return json(res, 400, { error: 'No student details to update.' })
  }
  if (changes.internal_id) {
    const availability = await internalIdTaken(admin, 'students', changes.internal_id, studentId)
    if (availability.error) return json(res, 500, { error: availability.error })
    if (availability.taken) {
      return json(res, 409, { error: 'This student ID is already used by another student.' })
    }
  }

  const { data: student, error } = await admin
    .from('students')
    .update(changes)
    .eq('id', studentId)
    .select('*')
    .maybeSingle()

  if (error) {
    if (isUniqueViolation(error)) {
      return json(res, 409, { error: 'This student ID is already used by another student.' })
    }
    return json(res, 500, { error: 'Unable to save student details.' })
  }
  if (!student) return json(res, 404, { error: 'Student not found.' })

  // The portal displays the linked profile name, not the enrolment name.
  if (changes.full_name && student.user_id) {
    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .update({ full_name: changes.full_name })
      .eq('id', student.user_id)
      .eq('role', 'student')
      .select('id')
      .maybeSingle()
    if (profileError || !profile) {
      return json(res, 200, {
        student,
        warning: 'Student details saved, but the name on the linked login could not be updated.',
      })
    }
  }
  return json(res, 200, { student })
}

async function resetStudentPassword(admin, studentId, body, res) {
  const { password } = body
  if (typeof password !== 'string' || password.length < 8 || !password.trim()) {
    return json(res, 400, { error: 'Student password must be at least 8 characters.' })
  }

  // Resolve the target from the enrolment. Never accept an Auth account ID as the target.
  const { data: student, error } = await admin
    .from('students')
    .select('user_id, email')
    .eq('id', studentId)
    .maybeSingle()
  if (error) return json(res, 500, { error: 'Unable to verify the student login.' })
  if (!student) return json(res, 404, { error: 'Student not found.' })
  if (!student.user_id || !student.email || student.email !== body.expectedEmail) {
    return json(res, 409, { error: 'Student login is missing or has changed. Refresh the page.' })
  }

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role, email')
    .eq('id', student.user_id)
    .maybeSingle()
  if (profileError || profile?.role !== 'student' || profile.email !== student.email) {
    return json(res, 409, { error: 'The linked account could not be verified as this student.' })
  }

  const { error: resetError } = await admin.auth.admin.updateUserById(student.user_id, { password })
  if (resetError) {
    return json(res, 400, { error: 'Unable to reset the password. Try a different password.' })
  }
  return json(res, 200, { ok: true })
}

async function handleStudentEdit(req, res, env, studentId, reset) {
  if (req.method !== (reset ? 'POST' : 'PATCH')) {
    return json(res, 405, { error: 'Method not allowed.' })
  }
  try {
    const { admin, callerProfile } = await authenticateStudentCaller(req, env)
    const role = normalizeRole(callerProfile.role)
    const isAdmin = role === 'admin' || role === 'superadmin'
    if (!isAdmin && (reset || !['quality-manager', 'student-consultant'].includes(role))) {
      return json(res, 403, { error: 'You do not have permission to perform this action.' })
    }
    const body = await readJson(req).catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json(res, 400, { error: 'Invalid student request.' })
    }
    if (reset) return await resetStudentPassword(admin, studentId, body, res)
    return await updateStudentDetails(admin, studentId, body, res)
  } catch (error) {
    return json(res, error.status || 500, {
      error: error.status ? error.message : 'Unable to update this student. Please try again.',
    })
  }
}

function requestRoute(req) {
  const url = new URL(req.url || '/', 'http://local')
  const pathname = url.pathname.replace(/\/+$/, '') || '/'
  const apiPath = pathname.replace(/^\/api\/students/, '') || '/'
  return { url, route: apiPath }
}

export function createStudentsMiddleware(env) {
  return async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }

    const { url, route } = requestRoute(req)

    const editRoute = route.match(/^\/([1-9]\d*)(\/reset-password)?$/)
    if (editRoute) {
      await handleStudentEdit(req, res, env, editRoute[1], Boolean(editRoute[2]))
      return
    }

    if (route === '/check-email') {
      await handleCheckEmail(req, res, env, url.searchParams)
      return
    }

    if (route === '/' || route === '') {
      await handleEnrol(req, res, env)
      return
    }

    json(res, 404, { error: 'Not found.' })
  }
}

// Backwards-compatible alias used by server.mjs
export { createStudentsMiddleware as createStudentsApi }
