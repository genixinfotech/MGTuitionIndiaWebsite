import { useEffect, useRef, useState, type FormEvent } from 'react'
import { motion } from 'framer-motion'
import { Eye, EyeOff, GraduationCap, KeyRound, Loader2, Lock, NotebookPen, X } from 'lucide-react'
import { FormField, fieldClass } from '@/components/forms/FormField'
import { InternalIdField } from '@/components/oneview/InternalIdField'
import { StudentDetailsFields } from '@/components/oneview/StudentEnrolFormFields'
import { useAuth } from '@/context/AuthContext'
import { useCurriculum } from '@/hooks/useCurriculum'
import type { Student, StudentWithParent } from '@/lib/database.types'
import { resetStudentPassword, updateStudent, type StudentDetails } from '@/lib/students'
import { cn } from '@/lib/utils'

export function EditStudentFlyout({
  student,
  onClose,
  onSaved,
}: {
  student: StudentWithParent
  onClose: () => void
  onSaved: (student: Student, warning?: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { user } = useAuth()
  const { syllabi } = useCurriculum()
  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin'
  const hasLogin = Boolean(student.user_id && student.email)
  const [form, setForm] = useState<StudentDetails>(() => ({
    full_name: student.full_name,
    school_name: student.school_name ?? '',
    city: student.city ?? '',
    state: student.state ?? '',
    board: student.board ?? '',
    grade: student.grade ?? '',
    notes: student.notes ?? '',
    internal_id: student.internal_id ?? '',
  }))
  const [resetMode, setResetMode] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [passwordChanged, setPasswordChanged] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  useEffect(() => {
    const panel = dialog.current!
    const previous = document.body.style.overflow
    panel.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      panel.close()
      document.body.style.overflow = previous
    }
  }, [])

  const changes: Partial<StudentDetails> = {}
  for (const key of Object.keys(form) as (keyof StudentDetails)[]) {
    if (form[key].trim() !== (student[key] ?? '').trim()) changes[key] = form[key].trim()
  }

  function switchMode(reset: boolean) {
    setResetMode(reset)
    setError('')
    setPasswordChanged(false)
    setShowPassword(false)
    setShowConfirmPassword(false)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setError('')
    setPasswordChanged(false)
    setSaving(true)
    try {
      if (resetMode) {
        if (!isAdmin || !hasLogin) return
        const fields = new FormData(event.currentTarget)
        const password = String(fields.get('password') ?? '')
        if (!password.trim() || password.length < 8) {
          setError('Enter a password with at least 8 characters.')
          return
        }
        if (password !== fields.get('confirmPassword')) {
          setError('The passwords do not match.')
          return
        }
        await resetStudentPassword(student, password)
        setResetMode(false)
        setPasswordChanged(true)
      } else {
        if (!form.internal_id.trim()) {
          setError('Enter the student ID.')
          return
        }
        if (!form.full_name.trim() || !form.grade) {
          setError('Enter a student name and select a class.')
          return
        }
        const result = await updateStudent(student.id, changes)
        onSaved(result.student, result.warning)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update this student.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="edit-student-title"
      className="fixed inset-y-0 left-auto right-0 !m-0 h-dvh max-h-none w-full max-w-md overflow-hidden bg-white p-0 text-charcoal shadow-2xl backdrop:bg-charcoal/55 backdrop:backdrop-blur-sm"
      onCancel={(event) => {
        event.preventDefault()
        if (!saving) onClose()
      }}
      onClick={(event) => {
        if (!saving && event.target === event.currentTarget) onClose()
      }}
    >
      <motion.div
        className="flex h-full flex-col"
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        transition={{ type: 'spring', damping: 32, stiffness: 320 }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-charcoal/[0.06] p-5">
          <div className="min-w-0">
            <h2 id="edit-student-title" className="flex items-center gap-2 font-bold">
              <GraduationCap className="h-5 w-5 text-crimson" /> Edit student
            </h2>
            <p className="mt-2 break-words text-sm font-semibold">{student.full_name}</p>
            <p className="break-words text-sm text-charcoal/65">
              {student.email || 'No login email'}
            </p>
            {student.parent ? (
              <p className="break-words text-sm text-charcoal/65">
                Parent: {student.parent.full_name || student.parent.email}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Close edit student"
            disabled={saving}
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-charcoal/10 text-charcoal/60 hover:border-crimson/30 hover:text-crimson disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isAdmin && hasLogin ? (
          <div className="mx-5 mt-4 flex rounded-xl bg-charcoal/5 p-1">
            {['Student details', 'Reset password'].map((label, index) => (
              <button
                key={label}
                type="button"
                aria-pressed={resetMode === (index === 1)}
                disabled={saving}
                onClick={() => switchMode(index === 1)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-1 py-2 text-sm font-semibold text-charcoal/65 hover:text-charcoal aria-pressed:bg-white aria-pressed:text-crimson aria-pressed:shadow-sm"
              >
                {index === 1 ? <KeyRound className="h-4 w-4" /> : null}
                {label}
              </button>
            ))}
          </div>
        ) : isAdmin ? (
          <p className="mx-5 mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            Password reset requires an active student login.
          </p>
        ) : null}

        <form
          key={resetMode ? 'password' : 'details'}
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit}
        >
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {passwordChanged ? (
              <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
                Student password reset successfully.
              </p>
            ) : null}
            <fieldset disabled={saving} className="space-y-4">
              {resetMode ? (
                <>
                  <FormField label="New password" icon={Lock}>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      autoComplete="new-password"
                      className={`${fieldClass(true)} pr-11`}
                      placeholder="At least 8 characters"
                      required
                      minLength={8}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      className="absolute right-3 top-1/2 z-10 -translate-y-1/2 rounded-md p-1 text-charcoal/40 hover:text-charcoal"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </FormField>
                  <FormField label="Confirm new password" icon={Lock}>
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      name="confirmPassword"
                      autoComplete="new-password"
                      className={`${fieldClass(true)} pr-11`}
                      placeholder="Repeat new password"
                      required
                      minLength={8}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((value) => !value)}
                      className="absolute right-3 top-1/2 z-10 -translate-y-1/2 rounded-md p-1 text-charcoal/40 hover:text-charcoal"
                      aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </FormField>
                </>
              ) : (
                <>
                  <InternalIdField
                    label="Student ID"
                    value={form.internal_id}
                    onChange={(internal_id) => setForm((current) => ({ ...current, internal_id }))}
                  />
                  <StudentDetailsFields
                    form={form}
                    onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
                    syllabi={syllabi}
                  />
                  <FormField label="Notes (optional)" icon={NotebookPen} iconAlign="top">
                    <textarea
                      rows={3}
                      className={cn(fieldClass(true), 'resize-y')}
                      value={form.notes}
                      onChange={(event) => setForm({ ...form, notes: event.target.value })}
                    />
                  </FormField>
                </>
              )}
            </fieldset>
          </div>
          <div className="border-t border-charcoal/[0.06] px-5 py-4">
            {error ? (
              <p role="alert" className="mb-3 rounded-xl bg-crimson/5 p-3 text-sm text-crimson">
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={saving || (!resetMode && Object.keys(changes).length === 0)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#1a1214] via-[#241418] to-[#2d1a1c] px-5 py-3 text-sm font-semibold text-white hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {resetMode ? (saving ? 'Resetting…' : 'Reset password') : (saving ? 'Saving…' : 'Save changes')}
            </button>
          </div>
        </form>
      </motion.div>
    </dialog>
  )
}
