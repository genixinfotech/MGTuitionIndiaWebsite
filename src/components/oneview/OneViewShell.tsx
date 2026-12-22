import { useEffect, useReducer, useState, type ReactNode } from 'react'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { DashboardCountsContext, type DashboardCounts } from '@/hooks/useDashboardCounts'
import { oneViewDashboardConfig } from '@/lib/oneview-nav'
import { getSupabase } from '@/lib/supabase'

export function OneViewShell({ children }: { children: ReactNode }) {
  const [counts, setCounts] = useState<DashboardCounts>({})
  const [revision, refresh] = useReducer((value: number) => value + 1, 0)

  useEffect(() => {
    const controller = new AbortController()
    const supabase = getSupabase()
    const options = { count: 'exact', head: true } as const

    async function loadCounts() {
      const [students, parents, tutors] = await Promise.all([
        supabase.from('students').select('id', options).abortSignal(controller.signal),
        supabase.from('profiles').select('id', options).eq('role', 'parent').abortSignal(controller.signal),
        supabase.from('tutors').select('id', options).abortSignal(controller.signal),
      ])
      if (controller.signal.aborted) return
      setCounts({
        students: students.count ?? undefined,
        parents: parents.count ?? undefined,
        tutors: tutors.count ?? undefined,
      })
    }

    void loadCounts()
    return () => controller.abort()
  }, [revision])

  return (
    <DashboardCountsContext.Provider value={{ counts, refresh }}>
      <DashboardShell config={oneViewDashboardConfig}>{children}</DashboardShell>
    </DashboardCountsContext.Provider>
  )
}
