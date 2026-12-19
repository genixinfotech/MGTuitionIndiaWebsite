import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { CalendarDays, Clock, Layers, Loader2, Users, X } from 'lucide-react'
import { FormField, fieldClass } from '@/components/forms/FormField'
import { listAllBatchStudents, listBatches, type Batch } from '@/lib/batches'
import { classTimeToInputValue, createBatchSessionOccurrence, dateKey } from '@/lib/sessions'

export function CreateSessionFlyout({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: () => void
}) {
  const [batches, setBatches] = useState<Batch[]>([])
  const [studentCounts, setStudentCounts] = useState<Record<number, number>>({})
  const [batchId, setBatchId] = useState('')
  const [sessionDate, setSessionDate] = useState(dateKey(new Date()))
  const [startTime, setStartTime] = useState('16:00')
  const [endTime, setEndTime] = useState('17:00')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const selectedBatch = useMemo(
    () => batches.find((batch) => String(batch.id) === batchId) ?? null,
    [batchId, batches],
  )
  const allocatedCount = selectedBatch ? (studentCounts[selectedBatch.id] ?? 0) : 0

  useEffect(() => {
    if (!open) return
    setError('')
    setBatchId('')
    setSessionDate(dateKey(new Date()))
    setStartTime('16:00')
    setEndTime('17:00')
    setLoading(true)

    let cancelled = false
    void Promise.all([listBatches(), listAllBatchStudents()])
      .then(([batchRows, allocations]) => {
        if (cancelled) return
        const counts: Record<number, number> = {}
        for (const row of allocations) {
          counts[row.batch_id] = (counts[row.batch_id] ?? 0) + 1
        }
        setBatches(batchRows)
        setStudentCounts(counts)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load batches.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    if (!selectedBatch) return
    setStartTime(classTimeToInputValue(selectedBatch.start_time))
    setEndTime(classTimeToInputValue(selectedBatch.end_time))
  }, [selectedBatch])

  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [open, saving, onClose])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!selectedBatch) {
      setError('Choose a batch for this session.')
      return
    }

    setSaving(true)
    setError('')
    try {
      await createBatchSessionOccurrence({
        batchId: selectedBatch.id,
        sessionDate,
        startTime,
        endTime,
      })
      onCreated()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create this session.')
    } finally {
      setSaving(false)
    }
  }

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          key="create-session"
          className="fixed inset-0 z-[70]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <button
            type="button"
            className="absolute inset-0 bg-charcoal/55 backdrop-blur-sm disabled:cursor-not-allowed"
            aria-label="Close create session panel"
            disabled={saving}
            onClick={onClose}
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="oneview-create-session-title"
            className="fixed top-0 right-0 flex h-dvh w-full max-w-md flex-col bg-white shadow-[-24px_0_60px_-28px_rgba(45,45,45,0.45)]"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 320 }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-charcoal/[0.06] px-5 py-5">
              <div>
                <h2 id="oneview-create-session-title" className="font-bold text-charcoal">
                  Create session
                </h2>
                <p className="mt-1 text-sm text-charcoal/50">
                  Adds a class for every student currently allocated to the batch.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-charcoal/10 text-charcoal/60 transition-colors hover:border-crimson/30 hover:text-crimson disabled:opacity-40"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5">
                {loading ? (
                  <div className="flex items-center gap-2 text-sm text-charcoal/45">
                    <Loader2 className="h-4 w-4 animate-spin text-crimson" />
                    Loading batches…
                  </div>
                ) : (
                  <>
                    <FormField label="Batch" icon={Layers}>
                      <select
                        required
                        className={fieldClass(true)}
                        value={batchId}
                        onChange={(event) => setBatchId(event.target.value)}
                      >
                        <option value="">Select a batch</option>
                        {batches.map((batch) => (
                          <option key={batch.id} value={batch.id}>
                            {batch.name} · {studentCounts[batch.id] ?? 0} students
                          </option>
                        ))}
                      </select>
                    </FormField>

                    <FormField label="Date" icon={CalendarDays}>
                      <input
                        required
                        type="date"
                        className={fieldClass(true)}
                        value={sessionDate}
                        onChange={(event) => setSessionDate(event.target.value)}
                      />
                    </FormField>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField label="Start time" icon={Clock}>
                        <input
                          required
                          type="time"
                          className={fieldClass(true)}
                          value={startTime}
                          onChange={(event) => setStartTime(event.target.value)}
                        />
                      </FormField>
                      <FormField label="End time" icon={Clock}>
                        <input
                          required
                          type="time"
                          className={fieldClass(true)}
                          value={endTime}
                          onChange={(event) => setEndTime(event.target.value)}
                        />
                      </FormField>
                    </div>

                    {selectedBatch ? (
                      <p className="rounded-xl border border-charcoal/10 bg-charcoal/[0.02] px-4 py-3 text-sm text-charcoal/55">
                        <Users className="mr-1.5 inline h-4 w-4 text-crimson" />
                        {allocatedCount === 0
                          ? 'This batch has no allocated students yet.'
                          : `Creates a class record for ${allocatedCount} allocated student${allocatedCount === 1 ? '' : 's'}.`}
                      </p>
                    ) : null}
                  </>
                )}

                {error ? (
                  <p className="rounded-xl border border-crimson/20 bg-crimson/5 px-4 py-3 text-sm text-crimson">
                    {error}
                  </p>
                ) : null}
              </div>

              <div className="border-t border-charcoal/[0.06] px-5 py-4">
                <button
                  type="submit"
                  disabled={saving || loading || !selectedBatch || allocatedCount === 0}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#1a1214] via-[#241418] to-[#2d1a1c] px-4 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Creating session…
                    </>
                  ) : (
                    'Create session'
                  )}
                </button>
              </div>
            </form>
          </motion.aside>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  )
}
