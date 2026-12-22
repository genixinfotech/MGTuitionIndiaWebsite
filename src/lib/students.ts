import { getSupabase } from '@/lib/supabase'
import type { EnrolmentForm } from '@/lib/enrolment'
import type { Student, StudentWithParent } from '@/lib/database.types'

export async function listStudents() {
  const { data, error } = await getSupabase()
    .from('students')
    .select(
      `
      id,
      parent_id,
      user_id,
      email,
      full_name,
      city,
      state,
      school_name,
      board,
      grade,
      notes,
      internal_id,
      created_at,
      parent:profiles!parent_id (
        id,
        full_name,
        email,
        phone
      )
    `,
    )
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message || 'Unable to load students.')
  return (data ?? []) as StudentWithParent[]
}

export type StudentDetails = Omit<EnrolmentForm, 'email' | 'password'> & {
  notes: string
  internal_id: string
}

async function requestStudentUpdate(path: string, method: 'PATCH' | 'POST', body: object) {
  const { data: { session } } = await getSupabase().auth.getSession()
  if (!session?.access_token) throw new Error('Please sign in again to continue.')

  const response = await fetch(`/api/students/${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(body),
  })
  const payload = (await response.json().catch(() => ({}))) as {
    ok?: boolean
    student?: Student
    error?: string
    warning?: string
  }
  if (!response.ok) throw new Error(payload.error || 'Unable to update this student.')
  return payload
}

export async function updateStudent(studentId: number, changes: Partial<StudentDetails>) {
  const { student, warning } = await requestStudentUpdate(String(studentId), 'PATCH', changes)
  if (!student) throw new Error('Unable to save student details.')
  return { student, warning }
}

export async function resetStudentPassword(student: Student, password: string) {
  const result = await requestStudentUpdate(`${student.id}/reset-password`, 'POST', {
    expectedEmail: student.email,
    password,
  })
  if (!result.ok) throw new Error('Unable to reset the student password.')
}

export async function enrolStudent(input: EnrolmentForm & { parent_id: string; internal_id?: string }) {
  const {
    data: { session },
  } = await getSupabase().auth.getSession()

  if (!session?.access_token) {
    throw new Error('Please sign in again to enrol a student.')
  }

  const response = await fetch('/api/students', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({
      parent_id: input.parent_id,
      full_name: input.full_name.trim(),
      email: input.email.trim().toLowerCase(),
      password: input.password,
      city: input.city.trim(),
      state: input.state,
      grade: input.grade,
      board: input.board,
      school_name: input.school_name.trim(),
      internal_id: input.internal_id?.trim() || '',
    }),
  })

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string
    student?: Student
  }

  if (!response.ok || !payload.student) {
    throw new Error(payload.error || 'Unable to enrol this student.')
  }

  return payload.student
}

export type StudentEmailCheckResult = {
  available: boolean
  message?: string
}

export async function checkStudentEmail(email: string, parentId?: string) {
  const {
    data: { session },
  } = await getSupabase().auth.getSession()

  if (!session?.access_token) {
    throw new Error('Please sign in again to check this email.')
  }

  const params = new URLSearchParams({
    email: email.trim().toLowerCase(),
  })
  if (parentId) params.set('parent_id', parentId)

  const response = await fetch(`/api/students/check-email?${params.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
  })

  const payload = (await response.json().catch(() => ({}))) as StudentEmailCheckResult

  if (!response.ok) {
    throw new Error(payload.message || 'Unable to check this email.')
  }

  return payload
}
