import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import test from 'node:test'
import { createStudentsMiddleware } from './students.mjs'

const handle = createStudentsMiddleware({
  SUPABASE_URL: 'http://localhost:54321',
  SUPABASE_ANON_KEY: 'test-public',
  SUPABASE_SERVICE_ROLE_KEY: 'test-server',
})
const email = 'learner@example.test'
const loginId = 'f392a972-0c88-4825-8770-3ab12952c06a'
const reset = { expectedEmail: email, password: 'example-only' }

// Exercise the middleware and Supabase client without contacting an actual project.
async function request(t, { role = 'admin', linkedRole = 'student', pending = false, edit, body = reset }) {
  const student = { id: 7, user_id: pending ? null : loginId, email }
  const writes = []
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input)
    const method = init.method || 'GET'
    const path = url.pathname
    const rowResponse = (row) => Response.json(
      new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object') ? row : [row],
    )
    if (method !== 'GET') writes.push({ path, query: url.searchParams, data: JSON.parse(init.body) })
    if (path === '/auth/v1/user') return Response.json({ id: 'staff' })
    if (path === '/rest/v1/profiles') {
      const caller = url.searchParams.get('id') === 'eq.staff'
      return rowResponse({ id: caller ? 'staff' : loginId, role: caller ? role : linkedRole, email })
    }
    if (path === '/rest/v1/students' && (url.searchParams.get('internal_id') || '').startsWith('ilike.')) {
      return Response.json([])
    }
    if (path === '/rest/v1/students' && url.searchParams.get('id') === 'eq.7') {
      return rowResponse({ ...student, ...JSON.parse(init.body || '{}') })
    }
    if (path === `/auth/v1/admin/users/${loginId}`) return Response.json({ id: loginId })
    throw new Error(`Unexpected request: ${method} ${path}`)
  })
  const req = Readable.from([Buffer.from(JSON.stringify(body))])
  req.method = edit ? 'PATCH' : 'POST'
  req.url = edit ? '/api/students/7' : '/7/reset-password'
  req.headers = { authorization: 'Bearer test-token' }
  const res = { setHeader() {}, end(value) { this.body = JSON.parse(value) } }
  await handle(req, res)
  return { status: res.statusCode, body: res.body, writes }
}

test('staff edits only student details and synchronizes the linked student name', async (t) => {
  const result = await request(t, {
    role: 'student-consultant',
    edit: true,
    body: { full_name: '  Sample Student ', notes: '', user_id: 'other', parent_id: 'other', password: 'ignored' },
  })
  assert.equal(result.status, 200)
  assert.equal(result.body.student.user_id, loginId)
  assert.deepEqual(result.writes.map((row) => row.data), [
    { full_name: 'Sample Student', notes: null },
    { full_name: 'Sample Student' },
  ])
  assert.equal(result.writes[1].query.get('role'), 'eq.student')
  assert.equal(result.writes[1].query.get('id'), `eq.${loginId}`)
})

test('staff can set a student internal ID', async (t) => {
  const result = await request(t, {
    role: 'admin',
    edit: true,
    body: { internal_id: '  S-118  ' },
  })
  assert.equal(result.status, 200)
  assert.equal(result.body.student.internal_id, 'S-118')
  assert.deepEqual(result.writes.map((row) => row.data), [{ internal_id: 'S-118' }])
})

test('parents cannot use the staff edit route', async (t) => {
  const result = await request(t, { role: 'parent', edit: true, body: { full_name: 'Test' } })
  assert.equal(result.status, 403)
  assert.deepEqual(result.writes, [])
})

for (const role of ['admin', 'superadmin']) {
  test(`${role} resets only the linked login without returning credentials`, async (t) => {
    const result = await request(t, { role, body: { ...reset, user_id: 'other' } })
    assert.equal(result.status, 200)
    assert.deepEqual(result.body, { ok: true })
    assert.equal(result.writes.length, 1)
    assert.equal(result.writes[0].path, `/auth/v1/admin/users/${loginId}`)
    assert.deepEqual(result.writes[0].data, { password: reset.password })
  })
}

for (const [label, options, status] of [
  ['counsellor', { role: 'student-consultant' }, 403],
  ['quality manager', { role: 'quality-manager' }, 403],
  ['parent', { role: 'parent' }, 403],
  ['pending login', { pending: true }, 409],
  ['non-student login', { linkedRole: 'admin' }, 409],
  ['changed email', { body: { ...reset, expectedEmail: 'old@example.test' } }, 409],
  ['short password', { body: { ...reset, password: 'short' } }, 400],
]) {
  test(`rejects password reset for ${label}`, async (t) => {
    const result = await request(t, options)
    assert.equal(result.status, status)
    assert.deepEqual(result.writes, [])
  })
}
