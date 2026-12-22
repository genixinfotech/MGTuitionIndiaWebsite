import { createClient } from '@supabase/supabase-js'
import { internalIdError, internalIdTaken, isUniqueViolation, normalizeInternalId } from './internal-id.mjs'
import { isInternalRole, normalizeRole } from './roles.mjs'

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

function requestRoute(req) {
  const url = new URL(req.url || '/', 'http://local')
  const pathname = url.pathname.replace(/\/+$/, '') || '/'
  const apiPath = pathname.replace(/^\/api\/tutors/, '') || '/'
  return { url, route: apiPath }
}

async function authenticateInternalCaller(req, env) {
  const url = supabaseUrl(env)
  const anon = publishableKey(env)
  const service = serviceRoleKey(env)
  if (!url || !anon || !service) {
    const error = new Error(
      'Tutor accounts are not configured. Add SUPABASE_SERVICE_ROLE_KEY to the server .env (never prefix it with VITE_).',
    )
    error.status = 500
    throw error
  }

  const token = bearerToken(req)
  if (!token) {
    const error = new Error('Please sign in again to manage tutors.')
    error.status = 401
    throw error
  }

  const publicClient = createClient(url, anon)
  const {
    data: { user: caller },
    error: authError,
  } = await publicClient.auth.getUser(token)
  if (authError || !caller) {
    const error = new Error('Please sign in again to manage tutors.')
    error.status = 401
    throw error
  }

  const admin = createClient(url, service)
  const { data: callerProfile, error: profileError } = await admin
    .from('profiles')
    .select('id, role')
    .eq('id', caller.id)
    .maybeSingle()

  if (profileError || !callerProfile) {
    const error = new Error('Your profile was not found.')
    error.status = 403
    throw error
  }
  if (!isInternalRole(normalizeRole(callerProfile.role))) {
    const error = new Error('You do not have permission to manage tutors.')
    error.status = 403
    throw error
  }

  return { admin, callerProfile }
}

const tutorEditorRoles = new Set(['admin', 'superadmin', 'hr-manager', 'quality-manager'])
const tutorIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

async function checkEmailInUse(admin, email) {
  const normalized = String(email || '')
    .trim()
    .toLowerCase()

  if (!normalized) {
    return { available: false, message: 'Enter an email address.' }
  }
  if (!isValidEmail(normalized)) {
    return { available: false, message: 'Enter a valid email address.' }
  }

  const { data: profileMatch, error: profileError } = await admin
    .from('profiles')
    .select('id')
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

  return { available: true }
}

async function handleCheckEmail(req, res, env, query) {
  if (req.method !== 'GET') {
    json(res, 405, { error: 'Method not allowed.' })
    return
  }

  try {
    const { admin } = await authenticateInternalCaller(req, env)
    const email = String(query.get('email') || '').trim()
    const result = await checkEmailInUse(admin, email)
    json(res, 200, result)
  } catch (error) {
    json(res, error.status || 500, {
      available: false,
      message: error instanceof Error ? error.message : 'Unable to check this email.',
    })
  }
}

async function handleCreateTutor(req, res, env) {
  if (req.method !== 'POST') {
    json(res, 405, { error: 'Method not allowed.' })
    return
  }

  try {
    const { admin } = await authenticateInternalCaller(req, env)
    const body = await readJson(req)

    const fullName = String(body.full_name || '').trim()
    const email = String(body.email || '').trim().toLowerCase()
    const phone = String(body.phone || '').trim()
    const password = String(body.password || '')
    const internalId = normalizeInternalId(body.internal_id)

    if (!fullName || !email || !password) {
      json(res, 400, { error: 'Please fill in name, email, and password.' })
      return
    }
    const idError = internalIdError(body.internal_id, { required: true, label: 'tutor ID' })
    if (idError) {
      json(res, 400, { error: idError })
      return
    }
    const availability = await internalIdTaken(admin, 'tutors', internalId)
    if (availability.error) {
      json(res, 500, { error: availability.error })
      return
    }
    if (availability.taken) {
      json(res, 409, { error: 'This tutor ID is already used by another tutor.' })
      return
    }
    if (password.length < 8) {
      json(res, 400, { error: 'Password must be at least 8 characters.' })
      return
    }

    const emailCheck = await checkEmailInUse(admin, email)
    if (!emailCheck.available) {
      json(res, 409, { error: emailCheck.message || 'This email is already in use.' })
      return
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
      app_metadata: { role: 'tutor' },
    })

    if (createError || !created.user) {
      const message = createError?.message || 'Unable to create the tutor login.'
      if (/already/i.test(message) || /registered/i.test(message)) {
        json(res, 409, { error: 'This email is already registered on the platform' })
        return
      }
      json(res, 400, { error: message })
      return
    }

    const tutorUserId = created.user.id

    const { error: profileError } = await admin
      .from('profiles')
      .update({
        role: 'tutor',
        full_name: fullName,
        email,
        phone: phone || null,
      })
      .eq('id', tutorUserId)

    if (profileError) {
      await admin.auth.admin.deleteUser(tutorUserId)
      json(res, 500, { error: profileError.message })
      return
    }

    const { data: tutorRow, error: tutorError } = await admin
      .from('tutors')
      .upsert({ id: tutorUserId, internal_id: internalId }, { onConflict: 'id' })
      .select('id, internal_id, created_at, updated_at')
      .single()

    if (tutorError || !tutorRow) {
      await admin.auth.admin.deleteUser(tutorUserId)
      if (isUniqueViolation(tutorError)) {
        json(res, 409, { error: 'This tutor ID is already used by another tutor.' })
        return
      }
      json(res, 500, { error: tutorError?.message || 'Unable to save the tutor record.' })
      return
    }

    const { data: profile, error: readError } = await admin
      .from('profiles')
      .select('id, full_name, email, phone, role, created_at, updated_at')
      .eq('id', tutorUserId)
      .single()

    if (readError || !profile) {
      json(res, 500, { error: readError?.message || 'Tutor created but profile could not be loaded.' })
      return
    }

    json(res, 200, {
      ok: true,
      tutor: { ...profile, internal_id: tutorRow.internal_id },
    })
  } catch (error) {
    json(res, error.status || 500, {
      error: error instanceof Error ? error.message : 'Unable to add this tutor.',
    })
  }
}

async function loadTutorProfile(admin, tutorId) {
  const { data: profile, error } = await admin
    .from('profiles')
    .select('id, full_name, email, phone, role, created_at, updated_at')
    .eq('id', tutorId)
    .eq('role', 'tutor')
    .maybeSingle()
  if (error) return { error: 'Unable to load this tutor.' }
  if (!profile) return { missing: true }

  const { data: tutor, error: tutorError } = await admin
    .from('tutors')
    .select('id, internal_id')
    .eq('id', tutorId)
    .maybeSingle()
  if (tutorError) return { error: 'Unable to verify this tutor.' }
  if (!tutor) return { missing: true }
  return { profile: { ...profile, internal_id: tutor.internal_id ?? null } }
}

async function updateTutorDetails(admin, tutorId, body, res) {
  const changes = {}
  if (Object.hasOwn(body, 'full_name')) {
    if (typeof body.full_name !== 'string' || !body.full_name.trim()) {
      return json(res, 400, { error: 'Enter the tutor name.' })
    }
    changes.full_name = body.full_name.trim()
  }
  if (Object.hasOwn(body, 'phone')) {
    if (typeof body.phone !== 'string') {
      return json(res, 400, { error: 'Enter a valid phone number.' })
    }
    changes.phone = body.phone.trim() || null
  }
  let internalId
  if (Object.hasOwn(body, 'internal_id')) {
    const idError = internalIdError(body.internal_id, { required: true, label: 'tutor ID' })
    if (idError) return json(res, 400, { error: idError })
    internalId = normalizeInternalId(body.internal_id)
  }
  if (!Object.keys(changes).length && internalId === undefined) {
    return json(res, 400, { error: 'No tutor details to update.' })
  }

  const loaded = await loadTutorProfile(admin, tutorId)
  if (loaded.error) return json(res, 500, { error: loaded.error })
  if (loaded.missing) return json(res, 404, { error: 'Tutor not found.' })

  if (internalId) {
    const availability = await internalIdTaken(admin, 'tutors', internalId, tutorId)
    if (availability.error) return json(res, 500, { error: availability.error })
    if (availability.taken) {
      return json(res, 409, { error: 'This tutor ID is already used by another tutor.' })
    }
  }

  let tutor = loaded.profile
  if (Object.keys(changes).length) {
    const { data, error } = await admin
      .from('profiles')
      .update(changes)
      .eq('id', tutorId)
      .eq('role', 'tutor')
      .select('id, full_name, email, phone, role, created_at, updated_at')
      .maybeSingle()

    if (error) {
      console.error('Unable to save tutor details.', error.message)
      return json(res, 500, { error: 'Unable to save tutor details.' })
    }
    if (!data) return json(res, 404, { error: 'Tutor not found.' })
    tutor = { ...data, internal_id: loaded.profile.internal_id }
  }

  if (internalId !== undefined) {
    const { data: tutorRow, error: tutorError } = await admin
      .from('tutors')
      .update({ internal_id: internalId })
      .eq('id', tutorId)
      .select('internal_id')
      .maybeSingle()
    if (tutorError) {
      if (isUniqueViolation(tutorError)) {
        return json(res, 409, { error: 'This tutor ID is already used by another tutor.' })
      }
      return json(res, 500, { error: 'Unable to save tutor details.' })
    }
    if (!tutorRow) return json(res, 404, { error: 'Tutor not found.' })
    tutor = { ...tutor, internal_id: tutorRow.internal_id }
  }

  return json(res, 200, { tutor })
}

async function resetTutorPassword(admin, tutorId, body, res) {
  const { password } = body
  if (typeof password !== 'string' || password.length < 8 || !password.trim()) {
    return json(res, 400, { error: 'Tutor password must be at least 8 characters.' })
  }

  const loaded = await loadTutorProfile(admin, tutorId)
  if (loaded.error) return json(res, 500, { error: loaded.error })
  if (loaded.missing) return json(res, 404, { error: 'Tutor not found.' })
  if (!loaded.profile.email || loaded.profile.email !== body.expectedEmail) {
    return json(res, 409, { error: 'Tutor login is missing or has changed. Refresh the page.' })
  }

  const { error: resetError } = await admin.auth.admin.updateUserById(tutorId, { password })
  if (resetError) {
    return json(res, 400, { error: 'Unable to reset the password. Try a different password.' })
  }
  return json(res, 200, { ok: true })
}

async function handleTutorEdit(req, res, env, tutorId, reset) {
  if (req.method !== (reset ? 'POST' : 'PATCH')) {
    return json(res, 405, { error: 'Method not allowed.' })
  }
  try {
    const { admin, callerProfile } = await authenticateInternalCaller(req, env)
    const role = normalizeRole(callerProfile.role)
    const isAdmin = role === 'admin' || role === 'superadmin'
    if (!tutorEditorRoles.has(role) || (reset && !isAdmin)) {
      return json(res, 403, { error: 'You do not have permission to perform this action.' })
    }
    const body = await readJson(req).catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json(res, 400, { error: 'Invalid tutor request.' })
    }
    if (reset) return await resetTutorPassword(admin, tutorId, body, res)
    return await updateTutorDetails(admin, tutorId, body, res)
  } catch (error) {
    return json(res, error.status || 500, {
      error: error.status ? error.message : 'Unable to update this tutor. Please try again.',
    })
  }
}

export function createTutorsMiddleware(env) {
  return async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }

    const { url, route } = requestRoute(req)

    const editRoute = route.match(/^\/([^/]+)(\/reset-password)?$/)
    if (editRoute && tutorIdPattern.test(editRoute[1])) {
      await handleTutorEdit(req, res, env, editRoute[1], Boolean(editRoute[2]))
      return
    }

    if (route === '/check-email') {
      await handleCheckEmail(req, res, env, url.searchParams)
      return
    }

    if (route === '/' || route === '') {
      await handleCreateTutor(req, res, env)
      return
    }

    json(res, 404, { error: 'Not found.' })
  }
}
