import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Loader2, Plus } from 'lucide-react'
import { CreateSessionFlyout } from '@/components/operations/CreateSessionFlyout'
import { OneViewListToolbar } from '@/components/oneview/OneViewListToolbar'
import { OneViewPageHeader } from '@/components/oneview/OneViewPageHeader'
import { OneViewPagination } from '@/components/oneview/OneViewPagination'
import { usePagination } from '@/hooks/usePagination'
import { matchesLetterFilter, type LetterFilter } from '@/lib/oneview-filters'
import {
  dateKey,
  listSessionOccurrences,
  sessionTabForDate,
  weekdayLabelForDate,
  type SessionOccurrence,
  type SessionTab,
} from '@/lib/sessions'
import { listTutors } from '@/lib/tutors'
import { cn } from '@/lib/utils'

const tabs: Array<{ id: SessionTab; label: string }> = [
  { id: 'today', label: "Today's Sessions" },
  { id: 'upcoming', label: 'Upcoming Sessions' },
  { id: 'past', label: 'Past Sessions' },
]

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  })
}

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function staffLabel(profile: { full_name: string | null; email: string } | undefined) {
  if (!profile) return '—'
  return profile.full_name?.trim() || profile.email
}

export function OneViewOperationsSessionsPage() {
  const [sessions, setSessions] = useState<SessionOccurrence[]>([])
  const [tutorLabels, setTutorLabels] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [letter, setLetter] = useState<LetterFilter>('all')
  const [sort, setSort] = useState('soonest')
  const [tab, setTab] = useState<SessionTab>('today')
  const [createOpen, setCreateOpen] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError('')
      try {
        const [rows, tutors] = await Promise.all([listSessionOccurrences(), listTutors()])
        if (cancelled) return
        setSessions(rows)
        setTutorLabels(
          Object.fromEntries(tutors.map((tutor) => [tutor.id, staffLabel(tutor)])),
        )
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load sessions.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const today = dateKey(new Date())

  const tabCounts = useMemo(() => {
    const counts = { today: 0, upcoming: 0, past: 0 }
    for (const row of sessions) {
      counts[sessionTabForDate(row.sessionDate, today)] += 1
    }
    return counts
  }, [sessions, today])

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()

    let rows = sessions.filter((row) => {
      if (sessionTabForDate(row.sessionDate, today) !== tab) return false
      if (!matchesLetterFilter(row.batchName, letter)) return false
      if (!term) return true
      const haystack = [
        row.batchName,
        row.subject,
        row.grade,
        tutorLabels[row.tutorId],
        row.sessionDate,
        ...row.students.map((student) => student.studentName),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(term)
    })

    rows = [...rows].sort((a, b) => {
      if (sort === 'latest') {
        return new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime()
      }
      if (sort === 'batch-asc') {
        return a.batchName.localeCompare(b.batchName, 'en-IN')
      }
      if (sort === 'batch-desc') {
        return b.batchName.localeCompare(a.batchName, 'en-IN')
      }
      return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
    })

    return rows
  }, [letter, query, sessions, sort, tab, today, tutorLabels])

  const pagination = usePagination(filtered, [query, letter, sort, tab])

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5">
      <OneViewPageHeader title="Sessions" icon={CalendarDays}>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 rounded-full bg-gradient-to-br from-[#1a1214] via-[#241418] to-[#2d1a1c] px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-95"
        >
          <Plus className="h-4 w-4" />
          Create session
        </button>
      </OneViewPageHeader>

      <div className="flex flex-wrap gap-2">
        {tabs.map((item) => {
          const selected = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'rounded-full px-4 py-2 text-sm font-semibold transition',
                selected
                  ? 'bg-crimson text-white shadow-lg shadow-crimson/20'
                  : 'border border-charcoal/10 bg-white text-charcoal/65 hover:border-crimson/20 hover:text-crimson',
              )}
            >
              {item.label}
              <span className={cn('ml-2 text-xs', selected ? 'text-white/80' : 'text-charcoal/40')}>
                {tabCounts[item.id]}
              </span>
            </button>
          )
        })}
      </div>

      <OneViewListToolbar
        searchValue={query}
        onSearchChange={setQuery}
        searchPlaceholder="Search batch, subject, tutor, student…"
        resultCount={filtered.length}
        resultLabel={filtered.length === 1 ? 'session' : 'sessions'}
        loading={loading}
        letter={letter}
        onLetterChange={setLetter}
        filters={[
          {
            id: 'sort',
            label: 'Sort by',
            value: sort,
            onChange: setSort,
            options: [
              { value: 'soonest', label: 'Soonest first' },
              { value: 'latest', label: 'Latest first' },
              { value: 'batch-asc', label: 'Batch A–Z' },
              { value: 'batch-desc', label: 'Batch Z–A' },
            ],
          },
        ]}
      />

      {error ? (
        <p className="rounded-xl border border-crimson/20 bg-crimson/5 px-4 py-3 text-sm text-crimson">{error}</p>
      ) : null}

      {!loading && filtered.length > 0 ? (
        <OneViewPagination
          {...pagination}
          position="top"
          itemLabel={filtered.length === 1 ? 'session' : 'sessions'}
          loading={loading}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-charcoal/[0.06] bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="table-head">
              <tr>
                <th className="px-5 py-3.5 font-semibold">Session</th>
                <th className="px-5 py-3.5 font-semibold">Batch</th>
                <th className="px-5 py-3.5 font-semibold">Tutor</th>
                <th className="px-5 py-3.5 font-semibold">Students</th>
                <th className="px-5 py-3.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-16 text-center text-charcoal/45">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-crimson" />
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-16 text-center text-sm text-charcoal/45">
                    {tab === 'today'
                      ? 'No sessions scheduled for today.'
                      : tab === 'upcoming'
                        ? 'No upcoming sessions.'
                        : 'No past sessions.'}
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((row) => (
                  <tr key={`${row.batchId}-${row.sessionDate}`} className="border-t border-charcoal/[0.06]">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-charcoal">
                        {weekdayLabelForDate(row.sessionDate)} {formatDate(row.sessionDate)}
                      </p>
                      <p className="mt-0.5 text-xs text-charcoal/50">
                        {formatTime(row.startsAt)} – {formatTime(row.endsAt)}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-semibold text-charcoal">{row.batchName}</p>
                      <p className="mt-0.5 text-xs text-charcoal/50">
                        {row.grade} · {row.subject}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-charcoal/70">{tutorLabels[row.tutorId] || '—'}</td>
                    <td className="px-5 py-4 text-charcoal/70">
                      {row.students.length} ·{' '}
                      {row.students
                        .map((student) => student.studentName)
                        .slice(0, 3)
                        .join(', ')}
                      {row.students.length > 3 ? '…' : ''}
                    </td>
                    <td className="px-5 py-4 capitalize text-charcoal/70">{row.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {!loading && filtered.length > 0 ? (
        <OneViewPagination
          {...pagination}
          position="bottom"
          itemLabel={filtered.length === 1 ? 'session' : 'sessions'}
          loading={loading}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      ) : null}

      <CreateSessionFlyout
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => setReloadKey((value) => value + 1)}
      />
    </div>
  )
}
