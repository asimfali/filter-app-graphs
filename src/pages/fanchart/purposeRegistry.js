// Справочник назначений стилей (FanChartStylePurpose из drf_catalog_service).
// Назначение — слот, для которого можно привязать стиль графика (редактор,
// печать, каталог, сайт, пользовательские). Хранится в БД; здесь — fallback
// из 5 встроенных назначений, пока API не загружен.

export const DEFAULT_STYLE_PURPOSES = [
  { id: null, code: 'universal', name: 'Универсальный', description: '', sort_order: 0 },
  { id: null, code: 'editor', name: 'Редактор', description: '', sort_order: 1 },
  { id: null, code: 'print', name: 'Печать', description: '', sort_order: 2 },
  { id: null, code: 'catalog', name: 'Каталог', description: '', sort_order: 3 },
  { id: null, code: 'site', name: 'Сайт', description: '', sort_order: 4 },
]

// Служебные коды, которые фронт использует осознанно: экран редактора,
// экспорт в печать и резолвер site на бэкенде. Переименование name безопасно;
// если назначение удалено, соответствующий стиль падает на universal/базу.
export const RESERVED_PURPOSE_CODES = {
  universal: 'universal',
  editor: 'editor',
  print: 'print',
  catalog: 'catalog',
  site: 'site',
}

function num(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function normalizeStylePurpose(raw, index = 0) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const code = typeof src.code === 'string' && src.code.trim() ? src.code.trim() : null
  if (!code) return null
  return {
    ...src,
    id: src.id,
    code,
    name: typeof src.name === 'string' && src.name.trim() ? src.name.trim() : code,
    description: typeof src.description === 'string' ? src.description : '',
    sort_order: num(src.sort_order, index),
  }
}

export function normalizeStylePurposes(rawList) {
  const list = Array.isArray(rawList)
    ? rawList
    : (Array.isArray(rawList?.results) ? rawList.results : [])
  const seen = new Set()
  const normalized = []
  list.forEach((item, idx) => {
    const purpose = normalizeStylePurpose(item, idx)
    if (!purpose || seen.has(purpose.code)) return
    seen.add(purpose.code)
    normalized.push(purpose)
  })
  normalized.sort((a, b) => (
    (a.sort_order - b.sort_order)
    || String(a.name).localeCompare(String(b.name), 'ru')
  ))
  return normalized
}

export function purposeDefinitionsFromApi(rawList) {
  const list = normalizeStylePurposes(rawList)
  return list.length ? list : DEFAULT_STYLE_PURPOSES.map(p => ({ ...p }))
}

let runtimePurposes = DEFAULT_STYLE_PURPOSES.map(p => ({ ...p }))

export function setRuntimeStylePurposes(rawList) {
  runtimePurposes = purposeDefinitionsFromApi(rawList)
  return runtimePurposes
}

export function resetRuntimeStylePurposes() {
  runtimePurposes = DEFAULT_STYLE_PURPOSES.map(p => ({ ...p }))
  return runtimePurposes
}

export function getRuntimeStylePurposes() {
  return runtimePurposes
}

export function getStylePurposeLabel(code, fallback = null) {
  const purpose = runtimePurposes.find(p => p.code === code)
  return purpose?.name || fallback || code || ''
}
