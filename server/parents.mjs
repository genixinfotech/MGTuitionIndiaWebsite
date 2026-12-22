import { createClient } from '@supabase/supabase-js'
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

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

async function parentHasStudents(admin, parentId) {
  const { data, error } = await admin.from('students').select('id').eq('parent_id', parentId).limit(1)
  if (error) {
    const failure = new Error('Unable to check this parent\'s students.')
    failure.status = 500
    throw failure
  }
  return (data ?? []).length > 0
}

async function deleteQuery(query, message) {
  const { error } = await query
  if (error) {
    const failure = new Error(message)
    failure.status = 500
    throw failure
  }
}

async function detachPaymentRecords(admin, parentId) {
  for (const table of ['tuition_payments', 'admissions']) {
    const { error } = await admin.from(table).update({ parent_id: null }).eq('parent_id', parentId)
    if (error) {
      const failure = new Error('Unable to keep this parent\'s payment records.')
      failure.status = 500
      throw failure
    }
  }
}

async function deleteParentLinkedRows(admin, parentId) {
  const { data: requests, error: requestReadError } = await admin
    .from('assessment_requests')
    .select('id, report_path')
    .or(`parent_id.eq.${parentId},requested_by.eq.${parentId}`)

  if (requestReadError) {
    const failure = new Error('Unable to remove this parent\'s assessment records.')
    failure.status = 500
    throw failure
  }

  const reportPaths = (requests ?? []).map((row) => row.report_path).filter(Boolean)
  if (reportPaths.length) {
    await admin.storage.from('assessment-reports').remove(reportPaths)
  }

  await deleteQuery(
    admin.from('assessment_requests').delete().or(`parent_id.eq.${parentId},requested_by.eq.${parentId}`),
    'Unable to remove this parent\'s account details.',
  )
}

async function removeLeftoverParentRows(admin, parentId) {
  await deleteQuery(
    admin.from('parents').delete().eq('id', parentId),
    'Unable to remove this parent\'s account details.',
  )
  await deleteQuery(
    admin.from('profiles').delete().eq('id', parentId).eq('role', 'parent'),
    'Unable to remove this parent\'s account details.',
  )
}

function requestRoute(req) {
  const url = new URL(req.url || '/', 'http://local')
  const pathname = url.pathname.replace(/\/+$/, '') || '/'
  const apiPath = pathname.replace(/^\/api\/parents/, '') || '/'
  return { url, route: apiPath }
}

async function authenticateInternalCaller(req, env) {
  const url = supabaseUrl(env)
  const anon = publishableKey(env)
  const service = serviceRoleKey(env)
  if (!url || !anon || !service) {
    const error = new Error(
      'Parent accounts are not configured. Add SUPABASE_SERVICE_ROLE_KEY to the server .env (never prefix it with VITE_).',
    )
    error.status = 500
    throw error
  }

  const token = bearerToken(req)
  if (!token) {
    const error = new Error('Please sign in again to manage parents.')
    error.status = 401
    throw error
  }

  const publicClient = createClient(url, anon)
  const {
    data: { user: caller },
    error: authError,
  } = await publicClient.auth.getUser(token)
  if (authError || !caller) {
    const error = new Error('Please sign in again to manage parents.')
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
    const error = new Error('You do not have permission to manage parents.')
    error.status = 403
    throw error
  }

  return { admin }
}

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

async function handleCreateParent(req, res, env) {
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

    if (!fullName || !email || !password) {
      json(res, 400, { error: 'Please fill in name, email, and password.' })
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
      app_metadata: { role: 'parent' },
    })

    if (createError || !created.user) {
      const message = createError?.message || 'Unable to create the parent login.'
      if (/already/i.test(message) || /registered/i.test(message)) {
        json(res, 409, { error: 'This email is already registered on the platform' })
        return
      }
      json(res, 400, { error: message })
      return
    }

    const parentUserId = created.user.id

    const { error: profileError } = await admin
      .from('profiles')
      .update({
        role: 'parent',
        full_name: fullName,
        email,
        phone: phone || null,
      })
      .eq('id', parentUserId)

    if (profileError) {
      await admin.auth.admin.deleteUser(parentUserId)
      json(res, 500, { error: profileError.message })
      return
    }

    const { data: parentRow, error: parentError } = await admin
      .from('parents')
      .upsert({ id: parentUserId }, { onConflict: 'id' })
      .select('id, created_at, updated_at')
      .single()

    if (parentError || !parentRow) {
      await admin.auth.admin.deleteUser(parentUserId)
      json(res, 500, { error: parentError?.message || 'Unable to save the parent record.' })
      return
    }

    const { data: profile, error: readError } = await admin
      .from('profiles')
      .select('id, full_name, email, phone, role, created_at, updated_at')
      .eq('id', parentUserId)
      .single()

    if (readError || !profile) {
      json(res, 500, { error: readError?.message || 'Parent created but profile could not be loaded.' })
      return
    }

    json(res, 200, {
      ok: true,
      parent: {
        ...profile,
        students: [],
      },
    })
  } catch (error) {
    json(res, error.status || 500, {
      error: error instanceof Error ? error.message : 'Unable to add this parent.',
    })
  }
}

async function handleDeleteParent(req, res, env, parentId) {
  if (req.method !== 'DELETE') {
    json(res, 405, { error: 'Method not allowed.' })
    return
  }

  try {
    const { admin } = await authenticateInternalCaller(req, env)
    if (!isUuid(parentId)) {
      json(res, 400, { error: 'Invalid parent.' })
      return
    }

    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('id, role')
      .eq('id', parentId)
      .maybeSingle()

    if (profileError) {
      json(res, 500, { error: 'Unable to load this parent.' })
      return
    }
    if (!profile || profile.role !== 'parent') {
      json(res, 404, { error: 'Parent not found.' })
      return
    }

    if (await parentHasStudents(admin, parentId)) {
      json(res, 409, { error: 'This parent still has enrolled students.' })
      return
    }

    await deleteParentLinkedRows(admin, parentId)
    await detachPaymentRecords(admin, parentId)

    if (await parentHasStudents(admin, parentId)) {
      json(res, 409, { error: 'This parent still has enrolled students.' })
      return
    }

    const { error: deleteError } = await admin.auth.admin.deleteUser(parentId)
    if (deleteError) {
      json(res, 500, { error: 'Unable to delete this parent login.' })
      return
    }

    await removeLeftoverParentRows(admin, parentId)

    const { data: remaining, error: remainingError } = await admin
      .from('profiles')
      .select('id')
      .eq('id', parentId)
      .maybeSingle()

    if (remainingError || remaining) {
      json(res, 500, { error: 'Unable to remove this parent\'s account details.' })
      return
    }

    json(res, 200, { ok: true })
  } catch (error) {
    json(res, error.status || 500, {
      error: error instanceof Error ? error.message : 'Unable to delete this parent.',
    })
  }
}

export function createParentsMiddleware(env) {
  return async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }

    const { url, route } = requestRoute(req)

    if (route === '/check-email') {
      await handleCheckEmail(req, res, env, url.searchParams)
      return
    }

    if (route === '/' || route === '') {
      await handleCreateParent(req, res, env)
      return
    }

    const parentRoute = route.match(/^\/([^/]+)$/)
    if (parentRoute) {
      await handleDeleteParent(req, res, env, parentRoute[1])
      return
    }

    json(res, 404, { error: 'Not found.' })
  }
}
