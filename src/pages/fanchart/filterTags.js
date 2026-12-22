// Общие фильтры-теги графика: ось + значения (+ is_exclude).
// Формат приходит с бэкенда как у документов (media_library._serialize_filter),
// но нормализуем мягко, чтобы старые/частичные ответы не ломали рендер.

export function normalizeFilter(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = raw.id ?? raw.filter_id
  if (id == null) return null
  const axisRaw = raw.axis && typeof raw.axis === 'object'
    ? raw.axis
    : (raw.filter_axis && typeof raw.filter_axis === 'object' ? raw.filter_axis : {})
  const axisId = axisRaw.id ?? raw.filter_axis_id ?? raw.axis_id ?? null
  const axisName = axisRaw.name ?? raw.axis_name ?? ''
  const axisCode = axisRaw.code ?? raw.axis_code ?? ''
  const rawValues = Array.isArray(raw.values)
    ? raw.values
    : (Array.isArray(raw.filter_values) ? raw.filter_values : [])
  const values = rawValues
    .map(v => {
      if (v && typeof v === 'object') {
        const vid = v.id ?? v.value_id ?? null
        const text = v.value ?? v.label ?? (vid != null ? String(vid) : '')
        if (vid == null && !text) return null
        return { id: vid, value: String(text) }
      }
      return { id: v, value: String(v) }
    })
    .filter(Boolean)
  return {
    id,
    axis: { id: axisId, name: axisName, code: axisCode },
    values,
    is_exclude: raw.is_exclude === true || raw.is_exclude === 1,
    label: typeof raw.label === 'string' ? raw.label : null,
  }
}

export function normalizeChartFilters(raw) {
  if (!Array.isArray(raw)) return []
  return raw.map(normalizeFilter).filter(Boolean)
}

export function filterChipLabel(filter) {
  const values = (filter?.values || []).map(v => v.value).join(', ')
  const axisName = filter?.axis?.name || filter?.label || 'Ось'
  const sign = filter?.is_exclude ? '≠ ' : ''
  return `${axisName}: ${sign}${values || '—'}`
}

export function filterLongLabel(filter) {
  const values = (filter?.values || []).map(v => v.value).join(', ')
  const axisName = filter?.axis?.name || ''
  const sign = filter?.is_exclude ? '≠' : '∈'
  return `${axisName} ${sign} [${values}]`.trim()
}

export function mergeChartFilter(list, filter) {
  const normalized = normalizeFilter(filter)
  if (!normalized) return normalizeChartFilters(list)
  const current = normalizeChartFilters(list)
  const idx = current.findIndex(f => String(f.id) === String(normalized.id))
  if (idx === -1) return [...current, normalized]
  const next = [...current]
  next[idx] = normalized
  return next
}

export function removeChartFilter(list, filterId) {
  return normalizeChartFilters(list).filter(f => String(f.id) !== String(filterId))
}

// Совместимость с формой опций фильтров (оси + значения) для чипов.
export function normalizeFilterOptions(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .map(axis => {
      if (!axis || typeof axis !== 'object') return null
      const values = Array.isArray(axis.values) ? axis.values
        .map(v => (v && typeof v === 'object'
          ? { id: v.id, value: String(v.value ?? v.label ?? '') }
          : { id: v, value: String(v) }))
        .filter(v => v.id != null && v.value !== '') : []
      if (axis.id == null && !axis.name) return null
      return {
        id: axis.id ?? axis.code ?? axis.name,
        name: axis.name ?? axis.code ?? 'Ось',
        code: axis.code ?? '',
        product_type: axis.product_type ?? '',
        values,
      }
    })
    .filter(Boolean)
    .filter(axis => axis.values.length > 0)
}
