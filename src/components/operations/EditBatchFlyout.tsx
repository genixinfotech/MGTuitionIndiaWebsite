import { useEffect, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BookOpen,
  CalendarDays,
  Clock,
  GraduationCap,
  Layers,
  Loader2,
  Sparkles,
  UserRound,
  Users,
  Video,
  X,
} from 'lucide-react'
import { FormField, fieldClass } from '@/components/forms/FormField'
import { useCurriculum, useGradesForSyllabus, useSubjectsForGrade } from '@/hooks/useCurriculum'
import {
  batchEndTimeFromStart,
  batchStartTimeChoices,
  batchWeekdays,
  isBatchDisplayNameUsed,
  normalizeBatchClockTime,
} from '@/lib/batch-heroes'
import { listBatchNames, updateBatch, type Batch } from '@/lib/batches'
import { listStudentCounsellors, type StaffOption } from '@/lib/staff'
import { listTutors } from '@/lib/tutors'
import type { Profile } from '@/lib/database.types'

type BatchForm = {
  name: string
  syllabus: string
  grade: string
  subject: string
  startDate: string
  daysOfWeek: number[]
  startTime: string
  minStudents: number
  maxStudents: number
  counsellorId: string
  tutorId: string
  meetingLink: string
  notes: string
}

function isValidMeetingLink(value: string) {
  return /^https?:\/\/.+/i.test(value.trim())
}

function toggleDay(days: number[], day: number) {
  return days.includes(day) ? days.filter((value) => value !== day) : [...days, day]
}

function formFromBatch(batch: Batch, counsellorIds: Set<string>): BatchForm {
  return {
    name: batch.name,
    syllabus: batch.syllabus,
    grade: batch.grade,
    subject: batch.subject,
    startDate: batch.start_date,
    daysOfWeek: [...batch.days_of_week],
    startTime: normalizeBatchClockTime(batch.start_time) || '4:00 pm',
    minStudents: batch.min_students,
    maxStudents: batch.max_students,
    counsellorId: counsellorIds.has(batch.student_counsellor_id) ? batch.student_counsellor_id : '',
    tutorId: batch.tutor_id,
    meetingLink: batch.meeting_link?.trim() ?? '',
    notes: batch.notes?.trim() ?? '',
  }
}

export function EditBatchFlyout({
  open,
  batch,
  allocatedCount,
  onClose,
  onUpdated,
}: {
  open: boolean
  batch: Batch | null
  allocatedCount: number
  onClose: () => void
  onUpdated: (batch: Batch) => void
}) {
  const [form, setForm] = useState<BatchForm | null>(null)
  const [usedNames, setUsedNames] = useState<string[]>([])
  const [counsellors, setCounsellors] = useState<StaffOption[]>([])
  const [tutors, setTutors] = useState<Profile[]>([])
  const [loadingOptions, setLoadingOptions] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const { syllabi } = useCurriculum()
  const { grades: gradesForSyllabus } = useGradesForSyllabus(form?.syllabus ?? '')
  const { subjects, loading: subjectsLoading } = useSubjectsForGrade(form?.grade ?? '', form?.syllabus ?? '')

  const selectedEndTime = form?.startTime ? batchEndTimeFromStart(form.startTime) : ''
  const startTimeChoices = batchStartTimeChoices(form?.startTime)
  const batchName = form?.name.trim() ?? ''
  const nameTaken = batchName ? isBatchDisplayNameUsed(batchName, usedNames) : false

  useEffect(() => {
    if (!open || !batch) return
    setForm(null)
    setError('')
    setLoadingOptions(true)

    let cancelled = false

    void Promise.all([listBatchNames(), listStudentCounsellors(), listTutors()])
      .then(([names, counsellorRows, tutorRows]) => {
        if (cancelled) return
        setUsedNames(names.filter((name) => name.trim().toLowerCase() !== batch.name.trim().toLowerCase()))
        setCounsellors(counsellorRows)
        setTutors(tutorRows)
        setForm(formFromBatch(batch, new Set(counsellorRows.map((row) => row.id))))
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load batch options.')
          setForm(formFromBatch(batch, new Set()))
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingOptions(false)
      })

    return () => {
      cancelled = true
    }
  }, [batch, open])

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

  function patchForm(patch: Partial<BatchForm>) {
    setForm((current) => {
      if (!current) return current
      const next = { ...current, ...patch }
      if (patch.syllabus !== undefined && patch.syllabus !== current.syllabus) {
        next.grade = ''
        next.subject = ''
      }
      if (patch.grade !== undefined && patch.grade !== current.grade) {
        next.subject = ''
      }
      return next
    })
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!batch || !form) return
    setError('')

    if (!batchName) {
      setError('Enter a batch name.')
      return
    }
    if (form.daysOfWeek.length === 0) {
      setError('Select at least one class day.')
      return
    }
    if (!form.counsellorId) {
      setError('Assign a student counsellor.')
      return
    }
    if (!form.tutorId) {
      setError('Assign a tutor.')
      return
    }
    if (!form.meetingLink.trim()) {
      setError('Enter the online class meeting link.')
      return
    }
    if (!isValidMeetingLink(form.meetingLink)) {
      setError('Meeting link must start with http:// or https://')
      return
    }
    if (form.minStudents < 1) {
      setError('Minimum students must be at least 1.')
      return
    }
    if (form.maxStudents < form.minStudents) {
      setError('Maximum students must be greater than or equal to minimum students.')
      return
    }
    if (form.maxStudents < allocatedCount) {
      setError(`Maximum students cannot be below the ${allocatedCount} students already allocated.`)
      return
    }
    if (nameTaken) {
      setError(`Batch name "${batchName}" is already in use. Choose a different name.`)
      return
    }

    if (!form.startTime || !selectedEndTime) {
      setError('Choose a start time.')
      return
    }

    setSaving(true)
    try {
      const updated = await updateBatch(batch.id, {
        name: batchName,
        hero_full_name: batch.hero_full_name,
        subject: form.subject.trim(),
        syllabus: form.syllabus.trim(),
        grade: form.grade.trim(),
        start_date: form.startDate,
        days_of_week: form.daysOfWeek,
        start_time: form.startTime,
        end_time: selectedEndTime,
        student_counsellor_id: form.counsellorId,
        tutor_id: form.tutorId,
        min_students: form.minStudents,
        max_students: form.maxStudents,
        meeting_link: form.meetingLink.trim(),
        notes: form.notes.trim() || undefined,
      })
      onUpdated(updated)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update this batch.')
    } finally {
      setSaving(false)
    }
  }

  return createPortal(
    <AnimatePresence>
      {open && batch && form ? (
        <motion.div
          key={`edit-batch-${batch.id}`}
          className="fixed inset-0 z-[70]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <button
            type="button"
            className="absolute inset-0 bg-charcoal/55 backdrop-blur-sm disabled:cursor-not-allowed"
            aria-label="Close edit batch panel"
            disabled={saving}
            onClick={onClose}
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-batch-title"
            className="fixed top-0 right-0 flex h-dvh w-full max-w-lg flex-col bg-white shadow-[-24px_0_60px_-28px_rgba(45,45,45,0.45)]"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 320 }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-charcoal/[0.06] px-5 py-5">
              <div>
                <div className="flex items-center gap-2 font-bold text-charcoal">
                  <Layers className="h-5 w-5 text-crimson" />
                  <h2 id="edit-batch-title">Edit batch</h2>
                </div>
                <p className="mt-1 text-sm text-charcoal/50">{batch.name}</p>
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
                {loadingOptions ? (
                  <p className="flex items-center gap-2 text-sm text-charcoal/50">
                    <Loader2 className="h-4 w-4 animate-spin text-crimson" />
                    Loading options…
                  </p>
                ) : null}

                <FormField label="Batch name" icon={Layers}>
                  <input
                    required
                    className={fieldClass(true)}
                    placeholder="Enter batch name"
                    value={form.name}
                    onChange={(event) => patchForm({ name: event.target.value })}
                  />
                </FormField>
                {nameTaken ? (
                  <p className="-mt-2 text-xs font-medium text-crimson">
                    This batch name is already in use. Choose a different name.
                  </p>
                ) : null}

                <FormField label="Syllabus" icon={BookOpen}>
                  <select
                    required
                    className={fieldClass(true)}
                    value={form.syllabus}
                    onChange={(event) => patchForm({ syllabus: event.target.value })}
                  >
                    <option value="">Select syllabus</option>
                    {syllabi.map((syllabus) => (
                      <option key={syllabus} value={syllabus}>
                        {syllabus}
                      </option>
                    ))}
                  </select>
                </FormField>

                <FormField label="Grade" icon={GraduationCap}>
                  <select
                    required
                    className={fieldClass(true)}
                    value={form.grade}
                    disabled={!form.syllabus}
                    onChange={(event) => patchForm({ grade: event.target.value })}
                  >
                    <option value="">{form.syllabus ? 'Select grade' : 'Choose syllabus first'}</option>
                    {gradesForSyllabus.map((grade) => (
                      <option key={grade} value={grade}>
                        {grade}
                      </option>
                    ))}
                  </select>
                </FormField>

                <FormField label="Subject" icon={Sparkles}>
                  <select
                    required
                    className={fieldClass(true)}
                    value={form.subject}
                    disabled={!form.grade || subjectsLoading}
                    onChange={(event) => patchForm({ subject: event.target.value })}
                  >
                    <option value="">
                      {!form.grade
                        ? 'Choose grade first'
                        : subjectsLoading
                          ? 'Loading subjects…'
                          : subjects.length
                            ? 'Select subject'
                            : 'No subjects for this grade'}
                    </option>
                    {subjects.map((subject) => (
                      <option key={subject} value={subject}>
                        {subject}
                      </option>
                    ))}
                  </select>
                </FormField>

                <div className="grid grid-cols-2 gap-3">
                  <FormField label="Min students">
                    <input
                      required
                      type="number"
                      min={1}
                      className={fieldClass()}
                      value={form.minStudents}
                      onChange={(event) =>
                        patchForm({ minStudents: Math.max(1, Number(event.target.value) || 1) })
                      }
                    />
                  </FormField>
                  <FormField label="Max students">
                    <input
                      required
                      type="number"
                      min={Math.max(form.minStudents, allocatedCount)}
                      className={fieldClass()}
                      value={form.maxStudents}
                      onChange={(event) =>
                        patchForm({
                          maxStudents: Math.max(
                            form.minStudents,
                            allocatedCount,
                            Number(event.target.value) || form.minStudents,
                          ),
                        })
                      }
                    />
                  </FormField>
                </div>

                {allocatedCount > 0 ? (
                  <p className="text-xs text-charcoal/45">
                    {allocatedCount} student{allocatedCount === 1 ? '' : 's'} allocated — max cannot go below this.
                  </p>
                ) : null}

                <FormField label="Start date" icon={CalendarDays}>
                  <input
                    required
                    type="date"
                    className={fieldClass(true)}
                    value={form.startDate}
                    onChange={(event) => patchForm({ startDate: event.target.value })}
                  />
                </FormField>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-charcoal/45">
                    Class days
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {batchWeekdays.map((day) => {
                      const active = form.daysOfWeek.includes(day.value)
                      return (
                        <button
                          key={day.value}
                          type="button"
                          onClick={() => patchForm({ daysOfWeek: toggleDay(form.daysOfWeek, day.value) })}
                          className={`rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
                            active
                              ? 'bg-crimson text-white'
                              : 'border border-charcoal/15 text-charcoal/70 hover:border-crimson/30 hover:text-crimson'
                          }`}
                        >
                          {day.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <FormField label="Start time" icon={Clock}>
                    <select
                      required
                      className={fieldClass(true)}
                      value={form.startTime}
                      onChange={(event) => patchForm({ startTime: event.target.value })}
                    >
                      {startTimeChoices.map((startTime) => (
                        <option key={startTime} value={startTime}>
                          {startTime}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <p className="mt-1.5 text-xs text-charcoal/45">
                    Class ends after 1 hour{selectedEndTime ? ` · ${form.startTime} – ${selectedEndTime}` : ''}
                  </p>
                </div>

                <FormField label="Student counsellor" icon={UserRound}>
                  <select
                    required
                    className={fieldClass(true)}
                    value={form.counsellorId}
                    onChange={(event) => patchForm({ counsellorId: event.target.value })}
                  >
                    <option value="">
                      {counsellors.length ? 'Select student counsellor' : 'No student counsellors yet'}
                    </option>
                    {counsellors.map((counsellor) => (
                      <option key={counsellor.id} value={counsellor.id}>
                        {counsellor.full_name || counsellor.email}
                      </option>
                    ))}
                  </select>
                </FormField>

                <FormField label="Tutor" icon={Users}>
                  <select
                    required
                    className={fieldClass(true)}
                    value={form.tutorId}
                    onChange={(event) => patchForm({ tutorId: event.target.value })}
                  >
                    <option value="">Select tutor</option>
                    {tutors.map((tutor) => (
                      <option key={tutor.id} value={tutor.id}>
                        {tutor.full_name || tutor.email}
                      </option>
                    ))}
                  </select>
                </FormField>

                <FormField label="Meeting link" icon={Video}>
                  <input
                    required
                    type="url"
                    className={fieldClass(true)}
                    placeholder="https://meet.google.com/abc-defg-hij"
                    value={form.meetingLink}
                    onChange={(event) => patchForm({ meetingLink: event.target.value })}
                  />
                </FormField>

                <FormField label="Notes (optional)">
                  <textarea
                    rows={3}
                    className={`${fieldClass()} resize-none`}
                    placeholder="Any batch notes for operations…"
                    value={form.notes}
                    onChange={(event) => patchForm({ notes: event.target.value })}
                  />
                </FormField>

                {error ? (
                  <p className="rounded-xl border border-crimson/20 bg-crimson/5 px-4 py-3 text-sm text-crimson">
                    {error}
                  </p>
                ) : null}
              </div>

              <div className="border-t border-charcoal/[0.06] px-5 py-4">
                <button
                  type="submit"
                  disabled={saving || loadingOptions || !batchName || nameTaken}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#1a1214] via-[#241418] to-[#2d1a1c] px-4 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving changes…
                    </>
                  ) : (
                    'Save changes'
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
