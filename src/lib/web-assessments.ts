import { getSupabase } from '@/lib/supabase'
import type { AssessmentStatus, WebAssessmentRequest } from '@/lib/database.types'

export type WebAssessmentRequestDetails = WebAssessmentRequest & {
  student_counsellor: {
    id: string
    full_name: string
    email: string
  } | null
}

export type WebAssessmentGroup = {
  key: string
  ids: number[]
  created_at: string
  parent_name: string
  student_name: string
  email: string
  phone: string | null
  board: string
  grade: string
  subjects: string[]
  status: AssessmentStatus
  student_counsellor_id: string | null
  notes: string | null
  referral: string | null
}

const GROUP_WINDOW_MS = 10_000

function childKey(row: WebAssessmentRequestDetails) {
  return `${row.email.trim().toLowerCase()}|${row.student_name.trim().toLowerCase()}`
}

export function groupWebAssessmentRequests(rows: WebAssessmentRequestDetails[]): WebAssessmentGroup[] {
  const chronological = [...rows].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  )
  const groups: Array<WebAssessmentGroup & { lastCreatedAt: number }> = []

  for (const row of chronological) {
    const createdAt = new Date(row.created_at).getTime()
    const current = [...groups]
      .reverse()
      .find(
        (group) =>
          group.key.startsWith(`${childKey(row)}|`) && createdAt - group.lastCreatedAt <= GROUP_WINDOW_MS,
      )

    if (current) {
      current.ids.push(row.id)
      if (!current.subjects.includes(row.subject)) current.subjects.push(row.subject)
      current.lastCreatedAt = createdAt
      if (!current.notes && row.notes) current.notes = row.notes
      if (!current.referral && row.referral) current.referral = row.referral
      if (!current.phone && row.phone) current.phone = row.phone
      continue
    }

    groups.push({
      key: `${childKey(row)}|${row.created_at}|${row.id}`,
      ids: [row.id],
      created_at: row.created_at,
      parent_name: row.parent_name,
      student_name: row.student_name,
      email: row.email,
      phone: row.phone,
      board: row.board,
      grade: row.grade,
      subjects: [row.subject],
      status: row.status,
      student_counsellor_id: row.student_counsellor_id,
      notes: row.notes,
      referral: row.referral,
      lastCreatedAt: createdAt,
    })
  }

  return groups
    .map(({ lastCreatedAt: _lastCreatedAt, ...group }) => group)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
}

export async function listWebAssessmentRequests() {
  const { data, error } = await getSupabase()
    .from('web_assessment_requests')
    .select(
      `
      *,
      student_counsellor:profiles!student_counsellor_id (
        id,
        full_name,
        email
      )
    `,
    )
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message || 'Unable to load website assessment requests.')
  return (data ?? []) as WebAssessmentRequestDetails[]
}

export async function assignWebAssessmentCounsellor(requestIds: number[], counsellorId: string | null) {
  const { error } = await getSupabase()
    .from('web_assessment_requests')
    .update({ student_counsellor_id: counsellorId })
    .in('id', requestIds)

  if (error) throw new Error(error.message || 'Unable to assign this student counsellor.')
}

export async function updateWebAssessmentStatus(ids: number[], status: AssessmentStatus) {
  const { error } = await getSupabase()
    .from('web_assessment_requests')
    .update({ status })
    .in('id', ids)

  if (error) throw new Error(error.message || 'Unable to update this request.')
}

export async function deleteWebAssessmentRequests(ids: number[]) {
  if (ids.length === 0) return

  const { data, error } = await getSupabase()
    .from('web_assessment_requests')
    .delete()
    .in('id', ids)
    .select('id')

  if (error) throw new Error(error.message || 'Unable to delete the selected requests.')
  if (!data || data.length === 0) {
    throw new Error('Unable to delete the selected requests. Only superadmins can delete web assessment requests.')
  }
}
