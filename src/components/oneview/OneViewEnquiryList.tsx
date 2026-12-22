import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, Copy, Inbox, Loader2 } from 'lucide-react'
import { AccordionFocusOverlay } from '@/components/oneview/AccordionFocusOverlay'
import { OneViewListToolbar } from '@/components/oneview/OneViewListToolbar'
import { OneViewPageHeader } from '@/components/oneview/OneViewPageHeader'
import { OneViewPagination } from '@/components/oneview/OneViewPagination'
import { usePagination } from '@/hooks/usePagination'
import {
  enquiryDetailLines,
  enquiryHaystack,
  enquiryKindLabels,
  enquiryStatusLabels,
  enquiryStatuses,
  listEnquiries,
  updateEnquiryStatus,
} from '@/lib/enquiries'
import { matchesLetterFilter, type LetterFilter } from '@/lib/oneview-filters'
import type { Enquiry, EnquiryKind, EnquiryStatus } from '@/lib/database.types'
import { cn } from '@/lib/utils'

function formatWhen(value: string) {
  return new Date(value).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const statusSelectStyles: Record<EnquiryStatus, string> = {
  new: 'border-crimson/25 bg-crimson/[0.06] text-crimson',
  contacted: 'border-amber-500/30 bg-amber-500/10 text-amber-800',
  enrolled: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700',
  closed: 'border-charcoal/15 bg-charcoal/[0.04] text-charcoal/60',
}

const emptyMessages: Record<EnquiryKind, string> = {
  contact: 'No general enquiries yet.',
  trial: 'No free trial enquiries yet.',
  tutor: 'No tutor applications yet.',
}

function CopyValueButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation()
        void copy()
      }}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      title={copied ? 'Copied' : `Copy ${label}`}
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-charcoal/35 transition-colors hover:bg-crimson/[0.08] hover:text-crimson"
    >
      {copied ? <Check className="h-3 w-3 text-crimson" /> : <Copy className="h-3 w-3" />}
    </button>
  )
}

function StatusSelect({
  value,
  onChange,
}: {
  value: EnquiryStatus
  onChange: (status: EnquiryStatus) => void
}) {
  const textTone = statusSelectStyles[value].split(' ').find((c) => c.startsWith('text-'))

  return (
    <div
      className={cn('relative inline-block', textTone)}
      onClick={(event) => event.stopPropagation()}
    >
      <select
        aria-label="Enquiry status"
        className={cn(
          'h-8 cursor-pointer appearance-none rounded-lg border pl-3 pr-8 text-xs font-semibold uppercase tracking-wide shadow-2xs transition-colors focus:border-crimson/40 focus:outline-none',
          statusSelectStyles[value],
        )}
        value={value}
        onChange={(event) => onChange(event.target.value as EnquiryStatus)}
      >
        {enquiryStatuses.map((status) => (
          <option key={status} value={status}>
            {enquiryStatusLabels[status]}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-75"
        aria-hidden="true"
      />
    </div>
  )
}

function splitSubjects(value?: string | null) {
  if (!value) return []
  return value
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function OneViewEnquiryList({
  kind,
  title,
  layout = 'table',
}: {
  kind: EnquiryKind
  title?: string
  layout?: 'table' | 'accordion'
}) {
  const [enquiries, setEnquiries] = useState<Enquiry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [letter, setLetter] = useState<LetterFilter>('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [sort, setSort] = useState('newest')
  const [openId, setOpenId] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      try {
        const rows = await listEnquiries(kind)
        if (!cancelled) setEnquiries(rows)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load enquiries.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [kind])

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()

    let rows = enquiries.filter((row) => {
      if (!matchesLetterFilter(row.name, letter)) return false
      if (statusFilter !== 'all' && row.status !== statusFilter) return false
      if (!term) return true
      return enquiryHaystack(row).includes(term)
    })

    rows = [...rows].sort((a, b) => {
      if (sort === 'oldest') {
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      }
      if (sort === 'name-asc') {
        return a.name.localeCompare(b.name, 'en-IN')
      }
      if (sort === 'name-desc') {
        return b.name.localeCompare(a.name, 'en-IN')
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })

    return rows
  }, [enquiries, letter, query, sort, statusFilter])

  const pagination = usePagination(filtered, [kind, query, letter, statusFilter, sort])

  useEffect(() => {
    setOpenId(null)
  }, [kind, query, letter, statusFilter, sort, pagination.page])

  async function handleStatusChange(id: number, status: EnquiryStatus) {
    setError('')
    setEnquiries((rows) => rows.map((row) => (row.id === id ? { ...row, status } : row)))
    try {
      await updateEnquiryStatus(id, status)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update enquiry status.')
    }
  }

  function toggleOpen(id: number) {
    setOpenId((current) => (current === id ? null : id))
  }

  const kindLabel = enquiryKindLabels[kind].toLowerCase()

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5">
      <OneViewPageHeader title={title} />

      <OneViewListToolbar
        searchValue={query}
        onSearchChange={setQuery}
        searchPlaceholder={`Search ${kindLabel}…`}
        resultCount={filtered.length}
        resultLabel={filtered.length === 1 ? 'enquiry' : 'enquiries'}
        loading={loading}
        letter={letter}
        onLetterChange={setLetter}
        filters={[
          {
            id: 'status',
            label: 'Status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: 'all', label: 'All statuses' },
              ...enquiryStatuses.map((status) => ({
                value: status,
                label: enquiryStatusLabels[status],
              })),
            ],
          },
          {
            id: 'sort',
            label: 'Sort by',
            value: sort,
            onChange: setSort,
            options: [
              { value: 'newest', label: 'Newest first' },
              { value: 'oldest', label: 'Oldest first' },
              { value: 'name-asc', label: 'Name A–Z' },
              { value: 'name-desc', label: 'Name Z–A' },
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
          itemLabel={filtered.length === 1 ? 'enquiry' : 'enquiries'}
          loading={loading}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      ) : null}

      {layout === 'accordion' ? (
        <>
          <AccordionFocusOverlay
            open={openId !== null}
            onClose={() => setOpenId(null)}
            label="Close enquiry details"
          />

          {loading ? (
            <section className="rounded-2xl border border-charcoal/[0.06] bg-white px-5 py-16 text-center text-charcoal/45">
              <Loader2 className="mx-auto h-5 w-5 animate-spin text-crimson" />
            </section>
          ) : filtered.length === 0 ? (
            <section className="rounded-2xl border border-charcoal/[0.06] bg-white px-5 py-16 text-center">
              <Inbox className="mx-auto h-8 w-8 text-charcoal/20" />
              <p className="mt-3 font-medium text-charcoal/60">
                {query || letter !== 'all' || statusFilter !== 'all'
                  ? 'No enquiries match your filters.'
                  : emptyMessages[kind]}
              </p>
            </section>
          ) : (
            <div className="space-y-3">
              {pagination.paginatedItems.map((row) => {
                const isOpen = openId === row.id
                const payload = row.payload ?? {}
                const subjects = splitSubjects(payload.subjects)
                const details = enquiryDetailLines(row)

                return (
                  <article
                    key={row.id}
                    className={cn(
                      'overflow-hidden rounded-2xl border border-charcoal/[0.06] bg-white',
                      isOpen && 'relative z-[61] shadow-[0_24px_60px_-28px_rgba(45,45,45,0.55)]',
                    )}
                  >
                    <div className="flex w-full items-start gap-3 px-4 py-4 sm:items-center sm:gap-4 sm:px-5">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-label={isOpen ? 'Collapse enquiry' : 'Expand enquiry'}
                        onClick={() => toggleOpen(row.id)}
                        className={cn(
                          'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-charcoal/[0.05] text-charcoal/55 transition-transform hover:bg-charcoal/[0.08] sm:mt-0',
                          isOpen && 'rotate-180 bg-crimson/[0.08] text-crimson',
                        )}
                      >
                        <ChevronDown className="h-4 w-4" />
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => toggleOpen(row.id)}
                              className="block max-w-full truncate text-left font-semibold text-charcoal transition-colors hover:opacity-90"
                            >
                              {row.name}
                            </button>
                            <div className="mt-0.5 flex min-w-0 flex-wrap items-center text-sm text-charcoal/50">
                              <span className="inline-flex min-w-0 items-center gap-1">
                                <span className="truncate">{row.email}</span>
                                <CopyValueButton value={row.email} label="email" />
                              </span>
                              {row.phone ? (
                                <>
                                  <span className="mx-1.5 font-bold text-crimson" aria-hidden="true">
                                    •
                                  </span>
                                  <span className="inline-flex min-w-0 items-center gap-1">
                                    <span className="truncate">{row.phone}</span>
                                    <CopyValueButton value={row.phone} label="phone number" />
                                  </span>
                                </>
                              ) : null}
                              <span className="mx-1.5 font-bold text-crimson" aria-hidden="true">
                                •
                              </span>
                              <span className="whitespace-nowrap">Submitted {formatWhen(row.created_at)}</span>
                            </div>
                          </div>

                          <div className="shrink-0">
                            <StatusSelect
                              value={row.status}
                              onChange={(status) => void handleStatusChange(row.id, status)}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {isOpen ? (
                      <div className="border-t border-charcoal/[0.06] bg-[#faf7f7]/60 px-4 py-5 sm:px-5">
                        {kind === 'tutor' ? (
                          <div className="grid gap-4 sm:grid-cols-2">
                            <div className="rounded-xl border border-charcoal/[0.06] bg-white p-4">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-charcoal/45">
                                Subjects
                              </p>
                              {subjects.length > 0 ? (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {subjects.map((subject) => (
                                    <span
                                      key={subject}
                                      className="rounded-full bg-crimson/[0.08] px-2.5 py-1 text-xs font-semibold text-crimson"
                                    >
                                      {subject}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <p className="mt-1.5 text-sm text-charcoal/45">—</p>
                              )}
                            </div>

                            <div className="rounded-xl border border-charcoal/[0.06] bg-white p-4">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-charcoal/45">
                                Experience
                              </p>
                              <p className="mt-1.5 text-sm font-medium text-charcoal">
                                {payload.experience || '—'}
                              </p>
                            </div>

                            <div className="rounded-xl border border-charcoal/[0.06] bg-white p-4 sm:col-span-2">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-charcoal/45">
                                Message
                              </p>
                              <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-charcoal/80">
                                {payload.message || '—'}
                              </p>
                            </div>
                          </div>
                        ) : details.length === 0 ? (
                          <p className="text-sm text-charcoal/45">No additional details provided.</p>
                        ) : (
                          <div className="rounded-xl border border-charcoal/[0.06] bg-white p-4">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-charcoal/45">
                              Details
                            </p>
                            <div className="mt-2 space-y-1.5 text-sm text-charcoal/80">
                              {details.map((line) => (
                                <p key={`${row.id}-${line}`} className="leading-relaxed">
                                  {line}
                                </p>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : null}
                  </article>
                )
              })}
            </div>
          )}
        </>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-charcoal/[0.06] bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Submitted</th>
                  <th className="px-5 py-3.5 font-semibold">Name</th>
                  <th className="px-5 py-3.5 font-semibold">Contact</th>
                  <th className="px-5 py-3.5 font-semibold">Details</th>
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
                    <td colSpan={5} className="px-5 py-16 text-center">
                      <Inbox className="mx-auto h-8 w-8 text-charcoal/20" />
                      <p className="mt-3 font-medium text-charcoal/60">
                        {query || letter !== 'all' || statusFilter !== 'all'
                          ? 'No enquiries match your filters.'
                          : emptyMessages[kind]}
                      </p>
                    </td>
                  </tr>
                ) : (
                  pagination.paginatedItems.map((row) => {
                    const details = enquiryDetailLines(row)

                    return (
                      <tr key={row.id} className="border-t border-charcoal/[0.05] hover:bg-[#faf7f7]/80">
                        <td className="whitespace-nowrap px-5 py-4 text-charcoal/60">
                          {formatWhen(row.created_at)}
                        </td>
                        <td className="px-5 py-4">
                          <p className="font-semibold text-charcoal">{row.name}</p>
                        </td>
                        <td className="px-5 py-4">
                          <p className="font-medium text-charcoal/80">{row.email}</p>
                          {row.phone ? <p className="mt-0.5 text-charcoal/50">{row.phone}</p> : null}
                        </td>
                        <td className="max-w-sm px-5 py-4 text-charcoal/70">
                          {details.length === 0 ? (
                            <span className="text-charcoal/40">—</span>
                          ) : (
                            <div className="space-y-1">
                              {details.map((line) => (
                                <p key={`${row.id}-${line}`} className="leading-snug">
                                  {line}
                                </p>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <StatusSelect
                            value={row.status}
                            onChange={(status) => void handleStatusChange(row.id, status)}
                          />
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!loading && filtered.length > 0 ? (
        <OneViewPagination
          {...pagination}
          position="bottom"
          itemLabel={filtered.length === 1 ? 'enquiry' : 'enquiries'}
          loading={loading}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      ) : null}
    </div>
  )
}
