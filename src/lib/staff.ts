import { getSupabase } from '@/lib/supabase'
import type { Profile } from '@/lib/database.types'

export type StaffOption = Pick<Profile, 'id' | 'full_name' | 'email'>

type QualityManagerRow = {
  id: string
  profiles: Pick<Profile, 'id' | 'full_name' | 'email'> | Pick<Profile, 'id' | 'full_name' | 'email'>[] | null
}

async function listStaffByRole(role: string, errorMessage: string) {
  const dashed = role.replace(/_/g, '-')
  const underscored = dashed.replace(/-/g, '_')
  const { data, error } = await getSupabase()
    .from('system_users')
    .select('id, role, profiles ( id, full_name, email )')
    .in('role', dashed === underscored ? [dashed] : [dashed, underscored])

  if (error) throw new Error(error.message || errorMessage)

  return ((data ?? []) as QualityManagerRow[])
    .map((row) => {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles
      return profile ?? { id: row.id, full_name: null, email: '' }
    })
    .sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email, 'en-IN')) as StaffOption[]
}

export async function listQualityManagers() {
  return listStaffByRole('quality-manager', 'Unable to load quality managers.')
}

export async function listStudentCounsellors() {
  return listStaffByRole('student-consultant', 'Unable to load student counsellors.')
}
