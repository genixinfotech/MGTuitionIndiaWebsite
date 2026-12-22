import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import test from 'node:test'
import { createTutorsMiddleware } from './tutors.mjs'

const handle = createTutorsMiddleware({
  SUPABASE_URL: 'http://localhost:54321',
  SUPABASE_ANON_KEY: 'test-public',
  SUPABASE_SERVICE_ROLE_KEY: 'test-server',
})
const email = 'tutor@example.test'
const tutorId = '11111111-1111-4111-8111-111111111111'
const reset = { expectedEmail: email, password: 'example-only' }

async function request(t, { role = 'admin', linkedRole = 'tutor', hasTutorRow = true, edit, body = reset }) {
  const profile = {
    id: tutorId,
    full_name: 'Sample Tutor',
    email,
    phone: '9999999999',
    role: linkedRole,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
  }
  const writes = []
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input)
    const method = init.method || 'GET'
    const path = url.pathname
    const rowResponse = (row) =>
      Response.json(new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object') ? row : [row])
    if (method !== 'GET') writes.push({ path, query: url.searchParams, data: JSON.parse(init.body) })
    if (path === '/auth/v1/user') return Response.json({ id: 'staff' })
    if (path === '/rest/v1/profiles') {
      const caller = url.searchParams.get('id') === 'eq.staff'
      if (caller) return rowResponse({ id: 'staff', role })
      if (linkedRole !== 'tutor') return rowResponse(null)
      return rowResponse({ ...profile, ...JSON.parse(init.body || '{}') })
    }
    if (path === '/rest/v1/tutors') {
      if ((url.searchParams.get('internal_id') || '').startsWith('ilike.')) return Response.json([])
      return rowResponse(hasTutorRow ? { id: tutorId, internal_id: 'T-100', ...JSON.parse(init.body || '{}') } : null)
    }
    if (path === `/auth/v1/admin/users/${tutorId}`) return Response.json({ id: tutorId })
    throw new Error(`Unexpected request: ${method} ${path}`)
  })
  const req = Readable.from([Buffer.from(JSON.stringify(body))])
  req.method = edit ? 'PATCH' : 'POST'
  req.url = edit ? `/api/tutors/${tutorId}` : `/${tutorId}/reset-password`
  req.headers = { authorization: 'Bearer test-token' }
  const res = { setHeader() {}, end(value) { this.body = JSON.parse(value) } }
  await handle(req, res)
  return { status: res.statusCode, body: res.body, writes }
}

test('staff edits only tutor name and phone', async (t) => {
  const result = await request(t, {
    role: 'hr-manager',
    edit: true,
    body: { full_name: '  Updated Tutor ', phone: ' 8888888888 ', email: 'other@example.test', role: 'admin' },
  })
  assert.equal(result.status, 200)
  assert.equal(result.body.tutor.full_name, 'Updated Tutor')
  assert.deepEqual(result.writes.map((row) => row.data), [{ full_name: 'Updated Tutor', phone: '8888888888' }])
  assert.equal(result.writes[0].query.get('id'), `eq.${tutorId}`)
  assert.equal(result.writes[0].query.get('role'), 'eq.tutor')
})

test('staff can set a tutor internal ID', async (t) => {
  const result = await request(t, {
    role: 'hr-manager',
    edit: true,
    body: { internal_id: '  T-204  ' },
  })
  assert.equal(result.status, 200)
  assert.equal(result.body.tutor.internal_id, 'T-204')
  assert.deepEqual(result.writes.map((row) => row.data), [{ internal_id: 'T-204' }])
  assert.equal(result.writes[0].path, '/rest/v1/tutors')
})

test('parents cannot use the staff edit route', async (t) => {
  const result = await request(t, { role: 'parent', edit: true, body: { full_name: 'Test' } })
  assert.equal(result.status, 403)
  assert.deepEqual(result.writes, [])
})

for (const role of ['admin', 'superadmin']) {
  test(`${role} resets only the linked tutor login without returning credentials`, async (t) => {
    const result = await request(t, { role, body: { ...reset, user_id: 'other' } })
    assert.equal(result.status, 200)
    assert.deepEqual(result.body, { ok: true })
    assert.equal(result.writes.length, 1)
    assert.equal(result.writes[0].path, `/auth/v1/admin/users/${tutorId}`)
    assert.deepEqual(result.writes[0].data, { password: reset.password })
  })
}

for (const [label, options, status] of [
  ['hr manager', { role: 'hr-manager' }, 403],
  ['quality manager', { role: 'quality-manager' }, 403],
  ['parent', { role: 'parent' }, 403],
  ['non-tutor login', { linkedRole: 'parent' }, 404],
  ['missing tutor row', { hasTutorRow: false }, 404],
  ['changed email', { body: { ...reset, expectedEmail: 'other@example.test' } }, 409],
  ['short password', { body: { ...reset, password: 'short' } }, 400],
]) {
  test(`rejects password reset for ${label}`, async (t) => {
    const result = await request(t, options)
    assert.equal(result.status, status)
    assert.equal(result.writes.length, 0)
  })
}
