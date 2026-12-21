import { useEffect, useMemo, useState } from 'react'
import { BookMarked, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { listAllSubjectNames } from '@/lib/curriculum'
import {
  createBatchHero,
  deleteBatchHero,
  listBatchHeroes,
  updateBatchHero,
  type BatchHero,
  type BatchHeroInput,
} from '@/lib/batch-heroes'

const emptyDraft: BatchHeroInput = {
  name: '',
  fullName: '',
  field: '',
  subjects: [],
}

function toggleSubject(subjects: string[], subject: string) {
  return subjects.includes(subject)
    ? subjects.filter((item) => item !== subject)
    : [...subjects, subject]
}

export function BatchHeroSettingsSection() {
  const [heroes, setHeroes] = useState<BatchHero[]>([])
  const [subjects, setSubjects] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<BatchHeroInput>(emptyDraft)
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editing, setEditing] = useState<BatchHeroInput>(emptyDraft)
  const [busyId, setBusyId] = useState<number | null>(null)

  const subjectOptions = useMemo(() => {
    const mapped = heroes.flatMap((hero) => hero.subjects)
    return [...new Set([...subjects, ...mapped])].sort((a, b) => a.localeCompare(b))
  }, [heroes, subjects])

  useEffect(() => {
    let cancelled = false
    void Promise.all([listBatchHeroes(), listAllSubjectNames()])
      .then(([heroRows, subjectRows]) => {
        if (cancelled) return
        setHeroes(heroRows)
        setSubjects(subjectRows)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load the hero catalog.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function onAdd() {
    if (adding) return
    setAdding(true)
    setError('')
    try {
      const created = await createBatchHero(draft)
      setHeroes((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)))
      setDraft(emptyDraft)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add this hero.')
    } finally {
      setAdding(false)
    }
  }

  async function onSave(id: number) {
    if (busyId) return
    setBusyId(id)
    setError('')
    try {
      const updated = await updateBatchHero(id, editing)
      setHeroes((current) =>
        current.map((hero) => (hero.id === id ? updated : hero)).sort((a, b) => a.name.localeCompare(b.name)),
      )
      setEditingId(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update this hero.')
    } finally {
      setBusyId(null)
    }
  }

  async function onDelete(hero: BatchHero) {
    if (!hero.id || busyId) return
    if (!window.confirm(`Remove ${hero.name} from the hero catalog?`)) return
    setBusyId(hero.id)
    setError('')
    try {
      await deleteBatchHero(hero.id)
      setHeroes((current) => current.filter((item) => item.id !== hero.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove this hero.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="rounded-2xl border border-charcoal/[0.06] bg-white p-5 shadow-[0_16px_40px_-32px_rgba(45,45,45,0.45)] md:p-6">
      <div className="flex items-start gap-3">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-crimson/[0.08] text-crimson">
          <BookMarked className="h-4 w-4" />
        </span>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-crimson">Batch heroes</p>
          <h2 className="mt-1 text-lg font-extrabold tracking-tight text-charcoal">Hero catalog</h2>
          <p className="mt-1 max-w-2xl text-sm text-charcoal/55">
            Batches are named after a subject hero. Add a hero, then map it to one or more subjects so it
            appears when creating a batch.
          </p>
        </div>
      </div>

      {error ? (
        <p className="mt-4 rounded-xl border border-crimson/20 bg-crimson/5 px-4 py-3 text-sm text-crimson">{error}</p>
      ) : null}

      {loading ? (
        <div className="mt-6 flex items-center gap-2 text-sm text-charcoal/45">
          <Loader2 className="h-4 w-4 animate-spin text-crimson" />
          Loading heroes…
        </div>
      ) : (
        <div className="mt-5 overflow-hidden rounded-2xl border border-charcoal/[0.08]">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-[11px] font-semibold uppercase tracking-wider text-charcoal/45">
              <tr>
                <th className="px-4 py-3">Hero</th>
                <th className="px-4 py-3">Full name</th>
                <th className="px-4 py-3">Subjects</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {heroes.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-charcoal/45">
                    No heroes yet. Add one below and map it to a subject.
                  </td>
                </tr>
              ) : (
                heroes.map((hero) => {
                  const isEditing = editingId === hero.id
                  return (
                    <tr key={hero.id ?? hero.name} className="border-t border-charcoal/[0.06] align-top">
                      <td className="px-4 py-3 font-semibold text-charcoal">
                        {isEditing ? (
                          <input
                            className="w-full rounded-xl border border-charcoal/15 px-3 py-2 text-sm"
                            value={editing.name}
                            onChange={(event) => setEditing((current) => ({ ...current, name: event.target.value }))}
                          />
                        ) : (
                          hero.name
                        )}
                      </td>
                      <td className="px-4 py-3 text-charcoal/70">
                        {isEditing ? (
                          <div className="space-y-2">
                            <input
                              className="w-full rounded-xl border border-charcoal/15 px-3 py-2 text-sm"
                              value={editing.fullName}
                              onChange={(event) =>
                                setEditing((current) => ({ ...current, fullName: event.target.value }))
                              }
                            />
                            <input
                              className="w-full rounded-xl border border-charcoal/15 px-3 py-2 text-sm"
                              placeholder="Field, e.g. Accountancy"
                              value={editing.field}
                              onChange={(event) =>
                                setEditing((current) => ({ ...current, field: event.target.value }))
                              }
                            />
                          </div>
                        ) : (
                          <>
                            <p>{hero.fullName}</p>
                            {hero.field ? <p className="mt-0.5 text-xs text-charcoal/40">{hero.field}</p> : null}
                          </>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isEditing ? (
                          <div className="flex flex-wrap gap-1.5">
                            {subjectOptions.map((subject) => {
                              const selected = editing.subjects.includes(subject)
                              return (
                                <button
                                  key={subject}
                                  type="button"
                                  onClick={() =>
                                    setEditing((current) => ({
                                      ...current,
                                      subjects: toggleSubject(current.subjects, subject),
                                    }))
                                  }
                                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                                    selected
                                      ? 'border-crimson/30 bg-crimson/[0.08] text-crimson'
                                      : 'border-charcoal/10 text-charcoal/55'
                                  }`}
                                >
                                  {subject}
                                </button>
                              )
                            })}
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {hero.subjects.map((subject) => (
                              <span
                                key={subject}
                                className="rounded-full bg-charcoal/[0.05] px-2.5 py-1 text-xs font-semibold text-charcoal/65"
                              >
                                {subject}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                disabled={busyId === hero.id}
                                onClick={() => hero.id && void onSave(hero.id)}
                                className="rounded-full bg-charcoal px-3 py-1.5 text-xs font-semibold text-white"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-charcoal/10 text-charcoal/50"
                                aria-label="Cancel"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={!hero.id}
                                onClick={() => {
                                  if (!hero.id) return
                                  setEditingId(hero.id)
                                  setEditing({
                                    name: hero.name,
                                    fullName: hero.fullName,
                                    field: hero.field,
                                    subjects: [...hero.subjects],
                                  })
                                }}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-charcoal/10 text-charcoal/50 hover:text-crimson disabled:opacity-30"
                                aria-label={`Edit ${hero.name}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={!hero.id || busyId === hero.id}
                                onClick={() => void onDelete(hero)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-charcoal/10 text-charcoal/50 hover:text-crimson disabled:opacity-30"
                                aria-label={`Remove ${hero.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <form
        className="mt-4 space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          void onAdd()
        }}
      >
        <div className="grid gap-3 md:grid-cols-3">
          <input
            required
            className="rounded-xl border border-charcoal/15 px-3 py-2.5 text-sm"
            placeholder="Short name, e.g. Pacioli"
            value={draft.name}
            onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
          />
          <input
            required
            className="rounded-xl border border-charcoal/15 px-3 py-2.5 text-sm"
            placeholder="Full name, e.g. Luca Pacioli"
            value={draft.fullName}
            onChange={(event) => setDraft((current) => ({ ...current, fullName: event.target.value }))}
          />
          <input
            className="rounded-xl border border-charcoal/15 px-3 py-2.5 text-sm"
            placeholder="Field, e.g. Accountancy"
            value={draft.field}
            onChange={(event) => setDraft((current) => ({ ...current, field: event.target.value }))}
          />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-charcoal/45">Map to subjects</p>
          <div className="flex flex-wrap gap-1.5">
            {subjectOptions.map((subject) => {
              const selected = draft.subjects.includes(subject)
              return (
                <button
                  key={subject}
                  type="button"
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      subjects: toggleSubject(current.subjects, subject),
                    }))
                  }
                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                    selected
                      ? 'border-crimson/30 bg-crimson/[0.08] text-crimson'
                      : 'border-charcoal/10 text-charcoal/55'
                  }`}
                >
                  {subject}
                </button>
              )
            })}
          </div>
        </div>
        <button type="submit" disabled={adding} className="btn-primary">
          {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Add hero
        </button>
      </form>
    </section>
  )
}
