import assert from 'node:assert/strict'
import test from 'node:test'
import { createParentsMiddleware } from './parents.mjs'

const handle = createParentsMiddleware({
  SUPABASE_URL: 'http://localhost:54321',
  SUPABASE_ANON_KEY: 'test-public',
  SUPABASE_SERVICE_ROLE_KEY: 'test-server',
})
const parentId = '54f54cc3-9bb2-41b3-9202-944e9827204f'

async function request(t, { role = 'admin', parentRole = 'parent', students = [], method = 'DELETE' } = {}) {
  const writes = []
  t.mock.method(globalThis, 'fetch', async (input, init = {}) => {
    const url = new URL(input)
    const httpMethod = init.method || 'GET'
    const path = url.pathname
    const rowResponse = (row) =>
      Response.json(new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object') ? row : [row])

    if (httpMethod !== 'GET' && httpMethod !== 'HEAD') {
      writes.push({
        method: httpMethod,
        path,
        query: url.searchParams,
        data: init.body ? JSON.parse(init.body) : null,
      })
    }

    if (path === '/auth/v1/user') return Response.json({ id: 'staff' })
    if (path === '/rest/v1/profiles') {
      const id = url.searchParams.get('id')
      if (httpMethod === 'DELETE') return new Response(null, { status: 204 })
      if (id === 'eq.staff') return rowResponse({ id: 'staff', role })
      if (id === `eq.${parentId}`) {
        if (writes.some((row) => row.path === `/auth/v1/admin/users/${parentId}`)) {
          if (new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object')) {
            return Response.json(
              {
                code: 'PGRST116',
                message: 'JSON object requested, multiple (or no) rows returned',
                details: 'The result contains 0 rows',
              },
              { status: 406 },
            )
          }
          return Response.json([])
        }
        return rowResponse({ id: parentId, role: parentRole })
      }
    }
    if (path === '/rest/v1/students') return Response.json(students)
    if (path === '/rest/v1/assessment_requests') {
      if (httpMethod === 'GET') return Response.json([])
      return new Response(null, { status: 204 })
    }
    if (path === '/rest/v1/tuition_payments' || path === '/rest/v1/admissions') {
      if (httpMethod === 'PATCH') return new Response(null, { status: 204 })
      throw new Error(`Unexpected request: ${httpMethod} ${path}`)
    }
    if (path === '/rest/v1/parents') {
      return new Response(null, { status: 204 })
    }
    if (path === `/auth/v1/admin/users/${parentId}` && httpMethod === 'DELETE') {
      return Response.json({ id: parentId })
    }
    throw new Error(`Unexpected request: ${httpMethod} ${path}`)
  })

  const req = {
    method,
    url: `/api/parents/${parentId}`,
    headers: { authorization: 'Bearer test-token' },
  }
  const res = {
    setHeader() {},
    end(value) {
      this.body = JSON.parse(value)
    },
  }
  await handle(req, res)
  return { status: res.statusCode, body: res.body, writes }
}

test('staff can delete a parent with no students and remove the login', async (t) => {
  const result = await request(t)
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { ok: true })
  assert.equal(
    result.writes.some((row) => row.method === 'DELETE' && row.path === `/auth/v1/admin/users/${parentId}`),
    true,
  )
  assert.equal(
    result.writes.some((row) => row.path === '/rest/v1/profiles' && row.query.get('role') === 'eq.parent'),
    true,
  )
  assert.equal(
    result.writes.some(
      (row) =>
        row.method === 'DELETE' &&
        (row.path === '/rest/v1/tuition_payments' || row.path === '/rest/v1/admissions'),
    ),
    false,
  )
  assert.deepEqual(
    result.writes
      .filter((row) => row.path === '/rest/v1/tuition_payments' || row.path === '/rest/v1/admissions')
      .map((row) => row.data),
    [{ parent_id: null }, { parent_id: null }],
  )
})

test('refuses to delete a parent who still has students', async (t) => {
  const result = await request(t, { students: [{ id: 7 }] })
  assert.equal(result.status, 409)
  assert.equal(result.body.error, 'This parent still has enrolled students.')
  assert.deepEqual(result.writes, [])
})

test('parents cannot delete parent accounts', async (t) => {
  const result = await request(t, { role: 'parent' })
  assert.equal(result.status, 403)
  assert.deepEqual(result.writes, [])
})
