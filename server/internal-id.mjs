export function normalizeInternalId(value) {
  return typeof value === 'string' ? value.trim() : ''
}

export function internalIdError(value, { required = false, label = 'ID' } = {}) {
  if (value == null || value === '') {
    return required ? `Enter the ${label}.` : ''
  }
  if (typeof value !== 'string') return `Enter a valid ${label}.`
  const internalId = value.trim()
  if (!internalId) return required ? `Enter the ${label}.` : ''
  if (internalId.length > 40) return `${label} must be 40 characters or fewer.`
  if (/[%_]/.test(internalId)) return `${label} cannot include % or _.`
  return ''
}

export async function internalIdTaken(admin, table, internalId, excludeId) {
  let query = admin.from(table).select('id').ilike('internal_id', internalId).limit(1)
  if (excludeId != null) query = query.neq('id', excludeId)
  const { data, error } = await query
  if (error) return { error: `Unable to check this ID.` }
  return { taken: Boolean(data?.length) }
}

export function isUniqueViolation(error) {
  return error?.code === '23505' || /duplicate|unique/i.test(error?.message || '')
}
