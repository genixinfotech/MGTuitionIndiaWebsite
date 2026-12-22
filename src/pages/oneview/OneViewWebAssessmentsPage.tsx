import { useEffect, useMemo, useState } from 'react'
import { Globe } from 'lucide-react'
import { WebAssessmentQueue, type WebAssessmentPatch } from '@/components/dashboard/WebAssessmentQueue'
import { OneViewPageHeader } from '@/components/oneview/OneViewPageHeader'
import { useAuth } from '@/context/AuthContext'
import { dashedRole } from '@/lib/roles'
import { listStudentCounsellors, type StaffOption } from '@/lib/staff'
import {
  groupWebAssessmentRequests,
  listWebAssessmentRequests,
  type WebAssessmentRequestDetails,
} from '@/lib/web-assessments'

export function OneViewWebAssessmentsPage() {
  const { user } = useAuth()
  const isSuperadmin = dashedRole(user?.role) === 'superadmin'
  const [webAssessments, setWebAssessments] = useState<WebAssessmentRequestDetails[]>([])
  const [counsellors, setCounsellors] = useState<StaffOption[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const [nextWebAssessments, nextCounsellors] = await Promise.all([
          listWebAssessmentRequests(),
          listStudentCounsellors(),
        ])
        if (cancelled) return
        setWebAssessments(nextWebAssessments)
        setCounsellors(nextCounsellors)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load assessment requests.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const groupedAssessments = useMemo(() => groupWebAssessmentRequests(webAssessments), [webAssessments])

  const newWebAssessments = useMemo(
    () => groupedAssessments.filter((row) => row.status === 'new').length,
    [groupedAssessments],
  )

  function onWebAssessmentChange(ids: number[], patch: WebAssessmentPatch) {
    const idSet = new Set(ids)
    setWebAssessments((rows) => rows.map((row) => (idSet.has(row.id) ? { ...row, ...patch } : row)))
  }

  function onWebAssessmentsDelete(ids: number[]) {
    const idSet = new Set(ids)
    setWebAssessments((rows) => rows.filter((row) => !idSet.has(row.id)))
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5">
      <OneViewPageHeader title="Assessment Requests (Web)" />
      <p className="-mt-2 text-sm text-charcoal/55">
        Submitted from the public booking form before sign-up. Enrol the family in the portal before
        preparing reports or tuition subjects.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
        <StatCard icon={Globe} label="New requests" value={loading ? '—' : String(newWebAssessments)} />
        <StatCard icon={Globe} label="All requests" value={loading ? '—' : String(groupedAssessments.length)} />
      </div>

      {error ? (
        <p className="rounded-xl border border-crimson/20 bg-crimson/5 px-3 py-2 text-sm text-crimson">{error}</p>
      ) : null}

      <WebAssessmentQueue
        rows={groupedAssessments}
        counsellors={counsellors}
        loading={loading}
        canDelete={isSuperadmin}
        onChange={onWebAssessmentChange}
        onDelete={onWebAssessmentsDelete}
        onError={setError}
      />
    </div>
  )
}

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Globe
  label: string
  value: string
}) {
  return (
    <div className="rounded-2xl border border-charcoal/[0.06] bg-white px-4 py-4">
      <div className="flex items-center gap-2 text-charcoal/50">
        <Icon className="h-4 w-4 text-crimson" />
        <p className="text-xs font-semibold uppercase tracking-wide">{label}</p>
      </div>
      <p className="mt-2 text-2xl font-bold text-charcoal">{value}</p>
    </div>
  )
}
