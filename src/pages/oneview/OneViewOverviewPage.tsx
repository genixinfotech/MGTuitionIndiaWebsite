import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, ClipboardCheck, GraduationCap, Inbox, UserRound, Users } from 'lucide-react'
import { useDashboardCounts } from '@/hooks/useDashboardCounts'
import { getSupabase } from '@/lib/supabase'

export function OneViewOverviewPage() {
  const { counts } = useDashboardCounts()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [newEnquiries, setNewEnquiries] = useState(0)
  const [openTrialEnquiries, setOpenTrialEnquiries] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const supabase = getSupabase()
        const [enquiryRes, trialEnquiryRes] = await Promise.all([
          supabase.from('enquiries').select('status').eq('kind', 'contact').order('created_at', { ascending: false }).limit(8),
          supabase.from('enquiries').select('id', { count: 'exact', head: true }).eq('kind', 'trial').in('status', ['new', 'contacted']),
        ])

        if (cancelled) return

        if (enquiryRes.error || trialEnquiryRes.error) {
          setError(enquiryRes.error?.message || trialEnquiryRes.error?.message || 'Unable to load overview.')
        } else {
          setNewEnquiries((enquiryRes.data ?? []).filter((row) => row.status === 'new').length)
          setOpenTrialEnquiries(trialEnquiryRes.count ?? 0)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load overview.')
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

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6">
      {error ? (
        <p className="rounded-xl border border-crimson/20 bg-crimson/5 px-4 py-3 text-sm text-crimson">
          {error}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <MetricCard
          icon={Inbox}
          label="New enquiries"
          value={loading ? '—' : String(newEnquiries)}
          href="/oneview/enquiries"
        />
        <MetricCard
          icon={UserRound}
          label="Parent accounts"
          value={counts.parents?.toString() ?? '—'}
          href="/oneview/parents"
        />
        <MetricCard
          icon={GraduationCap}
          label="Students"
          value={counts.students?.toString() ?? '—'}
          href="/oneview/students"
        />
        <MetricCard
          icon={Users}
          label="Tutors"
          value={counts.tutors?.toString() ?? '—'}
          href="/oneview/tutors"
        />
        <MetricCard
          icon={ClipboardCheck}
          label="Open trial enquiries"
          value={loading ? '—' : String(openTrialEnquiries)}
          href="/oneview/assessments/web"
        />
      </div>
    </div>
  )
}

function MetricCard({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: typeof Inbox
  label: string
  value: string
  href: string
}) {
  return (
    <Link
      to={href}
      className="group rounded-2xl border border-charcoal/[0.06] bg-white p-3 transition-all last:odd:col-span-2 hover:-translate-y-0.5 hover:border-crimson/15 hover:shadow-[0_16px_40px_-28px_rgba(204,0,0,0.45)] focus-visible:outline-crimson md:last:odd:col-span-1 xl:p-4"
    >
      <div className="flex items-center gap-2.5">
        <div className="rounded-lg bg-crimson/[0.08] p-2 text-crimson">
          <Icon className="h-4 w-4" />
        </div>
        <p className="text-2xl font-extrabold tracking-tight">{value}</p>
        <ArrowUpRight className="ml-auto h-4 w-4 self-start text-charcoal/30 transition-colors group-hover:text-crimson" />
      </div>
      <p className="mt-2 text-sm font-medium text-charcoal/65">{label}</p>
    </Link>
  )
}
