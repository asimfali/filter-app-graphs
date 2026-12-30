import { normalizeChartFilters } from './filterTags'

// Переменные для формул пересчёта осей, привязанные к графику/изделию.
// Сейчас: D — диаметр рабочего колеса (Dрк) из фильтра «Диаметр РК»
// (ось diam_RK, например «3,15» → 3.15). Если фильтра нет — берём числовой
// размер из конца названия изделия (например, «ВРН-ДУ-3,15» → 3.15).

export function parseFormulaNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const text = String(value ?? '').trim()
  if (!text) return null
  const normalized = text.replace(/\s+/g, '').replace(',', '.')
  const match = normalized.match(/-?\d+(?:\.\d+)?/)
  if (!match) return null
  const n = Number(match[0])
  return Number.isFinite(n) ? n : null
}

function extractDiamFromName(name) {
  const text = String(name ?? '').trim()
  if (!text) return null
  // Последнее число в названии: «ВРН-ДУ-3,15» / «ВЦ 4-70-2,5».
  const matches = [...text.matchAll(/(\d+(?:[.,]\d+)?)/g)]
  if (!matches.length) return null
  const last = matches[matches.length - 1][1]
  return parseFormulaNumber(last)
}

export function getChartFormulaVars(chart) {
  const filters = normalizeChartFilters(chart?.filters)
  let D = null
  for (const filter of filters) {
    if (filter.is_exclude) continue
    const code = String(filter.axis?.code || '').trim().toLowerCase()
    const name = String(filter.axis?.name || '').trim().toLowerCase()
    if (code !== 'diam_rk' && !name.includes('диаметр рк')) continue
    for (const value of filter.values || []) {
      const n = parseFormulaNumber(value?.value)
      if (n != null) {
        D = n
        break
      }
    }
    if (D != null) break
  }
  if (D == null) D = extractDiamFromName(chart?.product_external_id)
  return D != null ? { D } : {}
}
