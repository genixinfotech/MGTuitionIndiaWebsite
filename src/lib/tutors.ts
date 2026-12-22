import { getSupabase } from '@/lib/supabase'
import type { Profile, Tutor } from '@/lib/database.types'

export type TutorProfile = Profile & {
  tutor: Tutor
}

export type TutorListItem = Profile & {
  internal_id: string | null
}

function tutorRecord(value: Tutor | Tutor[] | null | undefined) {
  return Array.isArray(value) ? value[0] : value
}

export async function listTutors() {
  const { data, error } = await getSupabase()
    .from('profiles')
    .select(
      `
      id,
      full_name,
      email,
      phone,
      role,
      created_at,
      updated_at,
      tutors!inner ( id, internal_id )
    `,
    )
    .eq('role', 'tutor')
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message || 'Unable to load tutors.')
  return ((data ?? []) as Array<Profile & { tutors: Tutor | Tutor[] }>).map(({ tutors, ...profile }) => ({
    ...profile,
    internal_id: tutorRecord(tutors)?.internal_id ?? null,
  }))
}

export async function getTutor(id: string) {
  const { data, error } = await getSupabase()
    .from('profiles')
    .select(
      `
      id,
      full_name,
      email,
      phone,
      role,
      created_at,
      updated_at,
      tutors!inner ( id, internal_id, timezone, created_at, updated_at )
    `,
    )
    .eq('id', id)
    .eq('role', 'tutor')
    .maybeSingle()

  if (error) throw new Error(error.message || 'Unable to load this tutor.')
  if (!data) return null

  const { tutors, ...profile } = data as Profile & { tutors: Tutor | Tutor[] }
  const tutor = Array.isArray(tutors) ? tutors[0] : tutors
  if (!tutor) return null

  return { ...profile, tutor } as TutorProfile
}

export type CreateTutorInput = {
  full_name: string
  email: string
  phone?: string
  password: string
  internal_id: string
}

export type TutorDetails = {
  full_name: string
  phone: string
  internal_id: string
}

async function requestTutorUpdate(path: string, method: 'PATCH' | 'POST', body: object) {
  const {
    data: { session },
  } = await getSupabase().auth.getSession()
  if (!session?.access_token) throw new Error('Please sign in again to continue.')

  const response = await fetch(`/api/tutors/${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(body),
  })
  const payload = (await response.json().catch(() => ({}))) as {
    ok?: boolean
    tutor?: TutorListItem
    error?: string
  }
  if (!response.ok) throw new Error(payload.error || 'Unable to update this tutor.')
  return payload
}

export async function updateTutor(tutorId: string, changes: Partial<TutorDetails>) {
  const { tutor } = await requestTutorUpdate(tutorId, 'PATCH', changes)
  if (!tutor) throw new Error('Unable to save tutor details.')
  return tutor
}

export async function resetTutorPassword(tutor: Pick<Profile, 'id' | 'email'>, password: string) {
  const result = await requestTutorUpdate(`${tutor.id}/reset-password`, 'POST', {
    expectedEmail: tutor.email,
    password,
  })
  if (!result.ok) throw new Error('Unable to reset the tutor password.')
}

export async function createTutor(input: CreateTutorInput) {
  const {
    data: { session },
  } = await getSupabase().auth.getSession()

  if (!session?.access_token) {
    throw new Error('Please sign in again to add a tutor.')
  }

  const response = await fetch('/api/tutors', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({
      full_name: input.full_name.trim(),
      email: input.email.trim().toLowerCase(),
      phone: input.phone?.trim() || '',
      password: input.password,
      internal_id: input.internal_id.trim(),
    }),
  })

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string
    tutor?: TutorListItem
  }

  if (!response.ok || !payload.tutor) {
    throw new Error(payload.error || 'Unable to add this tutor.')
  }

  return payload.tutor
}

export type TutorEmailCheckResult = {
  available: boolean
  message?: string
}

export async function checkTutorEmail(email: string) {
  const {
    data: { session },
  } = await getSupabase().auth.getSession()

  if (!session?.access_token) {
    throw new Error('Please sign in again to check this email.')
  }

  const params = new URLSearchParams({
    email: email.trim().toLowerCase(),
  })

  const response = await fetch(`/api/tutors/check-email?${params.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
  })

  const payload = (await response.json().catch(() => ({}))) as TutorEmailCheckResult

  if (!response.ok) {
    throw new Error(payload.message || 'Unable to check this email.')
  }

  return payload
}
