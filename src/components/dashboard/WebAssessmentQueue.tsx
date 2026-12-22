import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, Clock, Copy, Globe, Loader2, Trash2 } from 'lucide-react'
import { OneViewPagination } from '@/components/oneview/OneViewPagination'
import { usePagination } from '@/hooks/usePagination'
import { assessmentStatuses } from '@/lib/assessments'
import type { AssessmentStatus } from '@/lib/database.types'
import type { StaffOption } from '@/lib/staff'
import {
  assignWebAssessmentCounsellor,
  deleteWebAssessmentRequests,
  updateWebAssessmentStatus,
  type WebAssessmentGroup,
} from '@/lib/web-assessments'
import { cn } from '@/lib/utils'

export type WebAssessmentPatch = {
  status?: AssessmentStatus
  student_counsellor_id?: string | null
}

const statusSelectStyles: Record<AssessmentStatus, string> = {
  new: 'border-crimson/25 bg-crimson/[0.06] text-crimson',
  contacted: 'border-amber-500/30 bg-amber-500/10 text-amber-800',
  scheduled: 'border-sky-500/30 bg-sky-500/10 text-sky-800',
  completed: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800',
  cancelled: 'border-charcoal/15 bg-charcoal/[0.04] text-charcoal/60',
}

function CopyIconButton({ value, label }: { value: string; label: string }) {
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
      onClick={() => void copy()}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      title={copied ? 'Copied' : `Copy ${label}`}
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-charcoal/35 transition-colors hover:bg-crimson/[0.08] hover:text-crimson"
    >
      {copied ? <Check className="h-3 w-3 text-crimson" /> : <Copy className="h-3 w-3" />}
    </button>
  )
}

export function WebAssessmentQueue({
  rows,
  counsellors,
  loading,
  canDelete = false,
  onChange,
  onDelete,
  onError,
}: {
  rows: WebAssessmentGroup[]
  counsellors: StaffOption[]
  loading: boolean
  canDelete?: boolean
  onChange: (ids: number[], patch: WebAssessmentPatch) => void
  onDelete?: (ids: number[]) => void
  onError: (message: string) => void
}) {
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [deleting, setDeleting] = useState(false)
  const pagination = usePagination(rows)

  useEffect(() => {
    const validKeys = new Set(rows.map((row) => row.key))
    setSelectedKeys((prev) => {
      if (prev.size === 0) return prev
      const next = new Set([...prev].filter((key) => validKeys.has(key)))
      return next.size === prev.size ? prev : next
    })
  }, [rows])

  const pageKeys = useMemo(
    () => pagination.paginatedItems.map((row) => row.key),
    [pagination.paginatedItems],
  )

  const allOnPageSelected =
    pageKeys.length > 0 && pageKeys.every((key) => selectedKeys.has(key))

  const selectedGroups = useMemo(
    () => rows.filter((row) => selectedKeys.has(row.key)),
    [rows, selectedKeys],
  )

  function toggleRow(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function toggleSelectPage() {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (allOnPageSelected) {
        for (const key of pageKeys) next.delete(key)
      } else {
        for (const key of pageKeys) next.add(key)
      }
      return next
    })
  }

  async function onDeleteSelected() {
    if (!canDelete || selectedGroups.length === 0 || deleting) return
    const count = selectedGroups.length
    const confirmed = window.confirm(
      `Delete ${count} selected ${count === 1 ? 'enquiry' : 'enquiries'} permanently? This cannot be undone.`,
    )
    if (!confirmed) return

    const idsToDelete = selectedGroups.flatMap((group) => group.ids)
    setDeleting(true)
    onError('')
    try {
      await deleteWebAssessmentRequests(idsToDelete)
      onDelete?.(idsToDelete)
      setSelectedKeys(new Set())
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete the selected requests.')
    } finally {
      setDeleting(false)
    }
  }

  async function onStatus(group: WebAssessmentGroup, status: AssessmentStatus) {
    const previous = group.status
    onChange(group.ids, { status })
    setSavingKey(group.key)
    try {
      await updateWebAssessmentStatus(group.ids, status)
    } catch (err) {
      onChange(group.ids, { status: previous })
      onError(err instanceof Error ? err.message : 'Unable to update this request.')
    } finally {
      setSavingKey(null)
    }
  }

  async function onAssignCounsellor(group: WebAssessmentGroup, counsellorId: string) {
    const previous = group.student_counsellor_id
    const nextCounsellorId = counsellorId || null
    onChange(group.ids, { student_counsellor_id: nextCounsellorId })
    setSavingKey(group.key)
    try {
      await assignWebAssessmentCounsellor(group.ids, nextCounsellorId)
    } catch (err) {
      onChange(group.ids, { student_counsellor_id: previous })
      onError(err instanceof Error ? err.message : 'Unable to assign this student counsellor.')
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <>
      {!loading && rows.length > 0 ? (
        <OneViewPagination
          {...pagination}
          position="top"
          itemLabel={rows.length === 1 ? 'request' : 'requests'}
          loading={loading}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-charcoal/[0.06] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-charcoal/[0.06] px-5 py-4">
          <div>
            <div className="flex items-center gap-2 font-bold text-charcoal">
              <Globe className="h-5 w-5 text-crimson" />
              Assessment Requests (Web)
            </div>
            <p className="mt-1 text-sm text-charcoal/50">
              Assign student counsellors and update status for website leads.
            </p>
          </div>

          {canDelete && !loading && rows.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-charcoal/10 bg-white px-3 py-1.5 text-xs font-medium text-charcoal/70 transition-colors hover:border-charcoal/20">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded border-charcoal/25 accent-crimson"
                  checked={allOnPageSelected}
                  disabled={deleting}
                  onChange={toggleSelectPage}
                />
                <span>Select page</span>
              </label>

              {selectedGroups.length > 0 ? (
                <>
                  <span className="text-xs font-semibold text-charcoal/60">
                    {selectedGroups.length} selected
                  </span>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setSelectedKeys(new Set())}
                    className="rounded-lg border border-charcoal/10 bg-white px-2.5 py-1.5 text-xs font-medium text-charcoal/65 transition-colors hover:border-charcoal/20 hover:text-charcoal disabled:opacity-50"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void onDeleteSelected()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-crimson px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-crimson-dark disabled:opacity-60"
                  >
                    {deleting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    Delete selected
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
        </div>

        {!loading && rows.length > 0 ? (
          <div className="hidden border-b border-charcoal/[0.06] bg-charcoal/[0.025] px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-charcoal/45 lg:flex lg:items-center lg:gap-4">
            {canDelete ? <span className="w-4 shrink-0" aria-hidden="true" /> : null}
            <div className="grid min-w-0 flex-1 grid-cols-[minmax(240px,1.5fr)_minmax(140px,0.9fr)_minmax(120px,0.75fr)_minmax(240px,1.4fr)] gap-6">
              <span>Parent</span>
              <span>Student</span>
              <span>Class</span>
              <span>Subjects</span>
            </div>
          </div>
        ) : null}

        <div className="divide-y divide-charcoal/[0.06]">
          {loading ? (
            <p className="px-5 py-10 text-sm text-charcoal/50">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-crimson" />
                Loading website requests…
              </span>
            </p>
          ) : rows.length === 0 ? (
            <p className="px-5 py-10 text-sm text-charcoal/50">No website assessment requests yet.</p>
          ) : (
            pagination.paginatedItems.map((row, index) => {
              const notesText = [row.notes, row.referral ? `Referral: ${row.referral}` : null]
                .filter(Boolean)
                .join(' · ')
              const isSelected = canDelete && selectedKeys.has(row.key)

              return (
                <article
                  key={row.key}
                  className={cn(
                    'flex items-start gap-4 px-5 py-4 transition-colors',
                    isSelected
                      ? 'bg-crimson/[0.04]'
                      : index % 2 === 1
                        ? 'bg-[#faf7f7]'
                        : 'bg-white',
                  )}
                >
                  {canDelete ? (
                    <div className="shrink-0 pt-1">
                      <input
                        type="checkbox"
                        aria-label={`Select request for ${row.student_name} by ${row.parent_name}`}
                        className="h-4 w-4 cursor-pointer rounded border-charcoal/25 accent-crimson"
                        checked={isSelected}
                        disabled={deleting}
                        onChange={() => toggleRow(row.key)}
                      />
                    </div>
                  ) : null}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-charcoal/50">
                        <Clock className="h-3.5 w-3.5 text-charcoal/35" />
                        {new Date(row.created_at).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </span>

                      <div className="flex flex-wrap items-center justify-end gap-2.5">
                        <div className="relative">
                          <select
                            aria-label="Student counsellor"
                            className="h-8 max-w-[210px] cursor-pointer appearance-none rounded-lg border border-charcoal/12 bg-white pl-3 pr-8 text-xs font-medium text-charcoal shadow-2xs transition-colors focus:border-crimson/40 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                            value={row.student_counsellor_id ?? ''}
                            disabled={savingKey === row.key || deleting}
                            onChange={(e) => void onAssignCounsellor(row, e.target.value)}
                          >
                            <option value="">Assign counsellor…</option>
                            {counsellors.map((counsellor) => (
                              <option key={counsellor.id} value={counsellor.id}>
                                {counsellor.full_name || counsellor.email}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-charcoal/45"
                            aria-hidden="true"
                          />
                        </div>

                        <div
                          className={cn(
                            'relative',
                            statusSelectStyles[row.status].split(' ').find((c) => c.startsWith('text-')),
                          )}
                        >
                          <select
                            aria-label="Status"
                            className={cn(
                              'h-8 cursor-pointer appearance-none rounded-lg border pl-3 pr-8 text-xs font-semibold capitalize shadow-2xs transition-colors focus:border-crimson/40 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60',
                              statusSelectStyles[row.status],
                            )}
                            value={row.status}
                            disabled={savingKey === row.key || deleting}
                            onChange={(e) => void onStatus(row, e.target.value as AssessmentStatus)}
                          >
                            {assessmentStatuses.map((status) => (
                              <option key={status} value={status}>
                                {status}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-75"
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(240px,1.5fr)_minmax(140px,0.9fr)_minmax(120px,0.75fr)_minmax(240px,1.4fr)] lg:items-start lg:gap-6">
                      <div className="min-w-0">
                        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-charcoal/40 lg:hidden">
                          Parent
                        </p>
                        <p className="truncate font-semibold text-charcoal">{row.parent_name}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-y-0.5 text-xs text-charcoal/55">
                          <span className="inline-flex min-w-0 items-center gap-1">
                            <span className="truncate">{row.email}</span>
                            <CopyIconButton value={row.email} label="email" />
                          </span>
                          {row.phone ? (
                            <>
                              <span className="mx-1.5 font-bold text-crimson" aria-hidden="true">
                                •
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <span>{row.phone}</span>
                                <CopyIconButton value={row.phone} label="phone number" />
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div className="min-w-0">
                        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-charcoal/40 lg:hidden">
                          Student
                        </p>
                        <p className="truncate font-semibold text-charcoal">{row.student_name}</p>
                      </div>

                      <div className="min-w-0">
                        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-charcoal/40 lg:hidden">
                          Class
                        </p>
                        <p className="font-medium text-charcoal">{row.grade}</p>
                        <p className="mt-0.5 text-xs text-charcoal/50">{row.board}</p>
                      </div>

                      <div className="min-w-0">
                        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-charcoal/40 lg:hidden">
                          Subjects
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {row.subjects.map((subject) => (
                            <span
                              key={subject}
                              className="rounded-full bg-crimson/[0.08] px-2.5 py-1 text-xs font-semibold text-crimson"
                            >
                              {subject}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-baseline gap-1.5 border-t border-charcoal/[0.06] pt-2.5 text-xs text-charcoal/55">
                      <span className="shrink-0 font-medium text-charcoal/45">Notes:</span>
                      <span className="min-w-0 break-words text-charcoal/70">{notesText || '—'}</span>
                    </div>
                  </div>
                </article>
              )
            })
          )}
        </div>
      </section>

      {!loading && rows.length > 0 ? (
        <OneViewPagination
          {...pagination}
          position="bottom"
          itemLabel={rows.length === 1 ? 'request' : 'requests'}
          loading={loading}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      ) : null}
    </>
  )
}
