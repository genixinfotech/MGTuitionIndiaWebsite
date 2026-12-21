import { getSupabase } from '@/lib/supabase'
import type { BatchHeroRow } from '@/lib/database.types'

export type BatchHero = {
  id?: number
  name: string
  fullName: string
  field: string
  subjects: string[]
}

export type BatchHeroInput = {
  name: string
  fullName: string
  field: string
  subjects: string[]
}

export const defaultBatchHeroes: BatchHero[] = [
  { name: 'Raman', fullName: 'C. V. Raman', field: 'Physics', subjects: ['Physics', 'Science'] },
  { name: 'Chandra', fullName: 'Subrahmanyan Chandrasekhar', field: 'Physics', subjects: ['Physics'] },
  { name: 'Einstein', fullName: 'Albert Einstein', field: 'Physics', subjects: ['Physics', 'Science'] },
  { name: 'Curie', fullName: 'Marie Curie', field: 'Chemistry', subjects: ['Chemistry', 'Science'] },
  { name: 'Pauling', fullName: 'Linus Pauling', field: 'Chemistry', subjects: ['Chemistry'] },
  { name: 'Khorana', fullName: 'Har Gobind Khorana', field: 'Biology', subjects: ['Biology', 'Science'] },
  { name: 'Watson', fullName: 'James Watson', field: 'Biology', subjects: ['Biology'] },
  { name: 'Crick', fullName: 'Francis Crick', field: 'Biology', subjects: ['Biology'] },
  { name: 'Nash', fullName: 'John Nash', field: 'Mathematics', subjects: ['Mathematics'] },
  { name: 'Ramanujan', fullName: 'Srinivasa Ramanujan', field: 'Mathematics', subjects: ['Mathematics'] },
  { name: 'Sen', fullName: 'Amartya Sen', field: 'Economics', subjects: ['Economics'] },
  { name: 'Tagore', fullName: 'Rabindranath Tagore', field: 'Literature', subjects: ['English'] },
  { name: 'Darwin', fullName: 'Charles Darwin', field: 'Natural Science', subjects: ['Biology', 'Science'] },
  { name: 'Faraday', fullName: 'Michael Faraday', field: 'Physics', subjects: ['Physics', 'Science'] },
  { name: 'Tesla', fullName: 'Nikola Tesla', field: 'Physics', subjects: ['Physics'] },
]

let catalog: BatchHero[] = defaultBatchHeroes

function mapHeroRow(row: BatchHeroRow): BatchHero {
  return {
    id: row.id,
    name: row.name,
    fullName: row.full_name,
    field: row.field,
    subjects: row.subjects ?? [],
  }
}

function normalizeHeroInput(input: BatchHeroInput) {
  const name = input.name.trim()
  const fullName = input.fullName.trim()
  const field = input.field.trim()
  const subjects = [...new Set(input.subjects.map((subject) => subject.trim()).filter(Boolean))]
  if (!name) throw new Error('Enter a short hero name, such as Pacioli.')
  if (!fullName) throw new Error('Enter the hero’s full name.')
  if (subjects.length === 0) throw new Error('Map this hero to at least one subject.')
  return { name, fullName, field, subjects }
}

export function getBatchHeroCatalog() {
  return catalog
}

export async function listBatchHeroes() {
  const { data, error } = await getSupabase()
    .from('batch_heroes')
    .select('id, name, full_name, field, subjects, created_at, updated_at')
    .order('name', { ascending: true })

  if (error) throw new Error(error.message || 'Unable to load batch heroes.')

  catalog = ((data ?? []) as BatchHeroRow[]).map(mapHeroRow)
  return catalog
}

export async function createBatchHero(input: BatchHeroInput) {
  const hero = normalizeHeroInput(input)
  const { data, error } = await getSupabase()
    .from('batch_heroes')
    .insert({
      name: hero.name,
      full_name: hero.fullName,
      field: hero.field,
      subjects: hero.subjects,
    })
    .select('id, name, full_name, field, subjects, created_at, updated_at')
    .single()

  if (error || !data) {
    if (/duplicate|unique/i.test(error?.message || '')) {
      throw new Error('That hero name is already in the catalog.')
    }
    throw new Error(error?.message || 'Unable to add this hero.')
  }

  await listBatchHeroes()
  return mapHeroRow(data as BatchHeroRow)
}

export async function updateBatchHero(id: number, input: BatchHeroInput) {
  const hero = normalizeHeroInput(input)
  const { data, error } = await getSupabase()
    .from('batch_heroes')
    .update({
      name: hero.name,
      full_name: hero.fullName,
      field: hero.field,
      subjects: hero.subjects,
    })
    .eq('id', id)
    .select('id, name, full_name, field, subjects, created_at, updated_at')
    .single()

  if (error || !data) {
    if (/duplicate|unique/i.test(error?.message || '')) {
      throw new Error('That hero name is already in the catalog.')
    }
    throw new Error(error?.message || 'Unable to update this hero.')
  }

  await listBatchHeroes()
  return mapHeroRow(data as BatchHeroRow)
}

export async function deleteBatchHero(id: number) {
  const { error } = await getSupabase().from('batch_heroes').delete().eq('id', id)
  if (error) throw new Error(error.message || 'Unable to remove this hero.')
  await listBatchHeroes()
}

export function heroesForSubject(subject: string, heroes: BatchHero[] = catalog) {
  const normalized = subject.trim()
  return heroes.filter((hero) => hero.subjects.includes(normalized))
}

export function suggestHeroForSubject(
  subject: string,
  usedNames: string[],
  preview?: {
    grade: string
    syllabus: string
    startTime: string
  },
  heroes: BatchHero[] = catalog,
) {
  const matches = heroesForSubject(subject, heroes)
  if (!preview?.grade || !preview.syllabus || !preview.startTime) {
    return matches[0] ?? null
  }

  return (
    matches.find(
      (hero) =>
        !isBatchDisplayNameUsed(
          formatBatchDisplayName({
            grade: preview.grade,
            syllabus: preview.syllabus,
            heroName: hero.name,
            startTime: preview.startTime,
          }),
          usedNames,
        ),
    ) ?? null
  )
}

export function heroByName(name: string, heroes: BatchHero[] = catalog) {
  return heroes.find((hero) => hero.name.toLowerCase() === name.trim().toLowerCase()) ?? null
}

export function heroNameFromBatch(
  batch: { name: string; hero_full_name: string },
  heroes: BatchHero[] = catalog,
) {
  const byFullName = heroes.find(
    (hero) => hero.fullName.toLowerCase() === batch.hero_full_name.trim().toLowerCase(),
  )
  if (byFullName) return byFullName.name

  const byNameInTitle = heroes.find((hero) =>
    batch.name.toLowerCase().includes(` ${hero.name.toLowerCase()} `),
  )
  if (byNameInTitle) return byNameInTitle.name

  return ''
}

const syllabusShortLabels: Record<string, string> = {
  CBSE: 'CBSE',
  'ICSE / ISC': 'ICSE',
  'IGCSE Syllabus': 'IGCSE',
  'Other State Board': 'Other',
}

export function syllabusShortLabel(syllabus: string) {
  const trimmed = syllabus.trim()
  return syllabusShortLabels[trimmed] ?? trimmed
}

export function gradeNumberFromLabel(grade: string) {
  const match = grade.trim().match(/(\d+)/)
  return match?.[1] ?? grade.trim()
}

export function formatBatchStartTime(startTime: string) {
  return startTime.replace(/\s+/g, '').toLowerCase()
}

const batchStartMinutes = 6 * 60
const batchLastStartMinutes = 22 * 60

export function parseBatchClockMinutes(value: string) {
  const trimmed = value.trim().toLowerCase()
  const match = trimmed.match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/)
  if (!match) return null
  let hours = Number(match[1])
  const minutes = Number(match[2])
  const meridiem = match[3]
  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes > 59) return null
  if (meridiem) {
    if (hours < 1 || hours > 12) return null
    if (meridiem === 'pm' && hours !== 12) hours += 12
    if (meridiem === 'am' && hours === 12) hours = 0
  } else if (hours > 23) {
    return null
  }
  return hours * 60 + minutes
}

export function formatBatchClockTime(totalMinutes: number) {
  const normalized = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60)
  const hours24 = Math.floor(normalized / 60)
  const minutes = normalized % 60
  const meridiem = hours24 >= 12 ? 'pm' : 'am'
  const hours12 = hours24 % 12 || 12
  return `${hours12}:${String(minutes).padStart(2, '0')} ${meridiem}`
}

export function batchEndTimeFromStart(startTime: string) {
  const startMinutes = parseBatchClockMinutes(startTime)
  if (startMinutes == null) return ''
  return formatBatchClockTime(startMinutes + 60)
}

export function normalizeBatchClockTime(startTime: string) {
  const minutes = parseBatchClockMinutes(startTime)
  return minutes == null ? startTime.trim() : formatBatchClockTime(minutes)
}

export const batchStartTimeOptions = Array.from(
  { length: (batchLastStartMinutes - batchStartMinutes) / 30 + 1 },
  (_, index) => formatBatchClockTime(batchStartMinutes + index * 30),
)

export function batchStartTimeChoices(currentStart?: string) {
  const current = currentStart ? normalizeBatchClockTime(currentStart) : ''
  if (current && !batchStartTimeOptions.includes(current)) {
    return [current, ...batchStartTimeOptions]
  }
  return batchStartTimeOptions
}

export function formatBatchDisplayName(input: {
  grade: string
  syllabus: string
  heroName: string
  startTime: string
}) {
  const grade = gradeNumberFromLabel(input.grade)
  const syllabus = syllabusShortLabel(input.syllabus)
  const hero = input.heroName.trim()
  const time = formatBatchStartTime(input.startTime)
  return `${grade} ${syllabus} ${hero} - ${time}`
}

export function isBatchDisplayNameUsed(displayName: string, usedNames: string[]) {
  const normalized = displayName.trim().toLowerCase()
  return usedNames.some((name) => name.trim().toLowerCase() === normalized)
}

export const batchWeekdays = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
] as const

export function formatBatchDays(days: number[]) {
  const labels = new Map<number, string>(batchWeekdays.map((day) => [day.value, day.label]))
  return [...days]
    .sort((a, b) => {
      const order = (value: number) => (value === 0 ? 7 : value)
      return order(a) - order(b)
    })
    .map((day) => labels.get(day) ?? String(day))
    .join(', ')
}

export function formatBatchSchedule(input: {
  days_of_week: number[]
  start_time: string
  end_time: string
  start_date: string
}) {
  const start = new Date(`${input.start_date}T00:00:00`)
  const dateLabel = Number.isNaN(start.getTime())
    ? input.start_date
    : start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  return `${formatBatchDays(input.days_of_week)} · ${input.start_time}–${input.end_time} · from ${dateLabel}`
}
