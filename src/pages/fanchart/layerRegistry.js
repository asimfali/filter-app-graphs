// Справочник слоёв графиков (FanChartLayer из drf_catalog_service).
// Слои — данные БД: код, название, цвет, префикс/суффикс и дефолтное
// оформление. Модуль держит актуальный снимок справочника для синхронного
// доступа из чистых функций (chartConfig/stylePresets/компоненты) и даёт
// встроенный fallback из 5 системных слоёв, пока API не загружен.

const LINE_TYPES = ['solid', 'dashed', 'dotted', 'dashdot']

export const DEFAULT_LAYER_DEFINITIONS = [
  {
    code: 'PRESSURE',
    name: 'Давление Pv(Q)',
    description: '',
    color: '#111827',
    opacity: 1,
    prefix: 'n=',
    suffix: 'об/мин',
    line_width: 3,
    line_type: 'solid',
    label_font_size: 10,
    label_line_width: 0.75,
    sort_order: 0,
    is_system: true,
  },
  {
    code: 'EFFICIENCY',
    name: 'КПД η(Q)',
    description: '',
    color: '#16a34a',
    opacity: 1,
    prefix: 'η=',
    suffix: '',
    line_width: 1.5,
    line_type: 'solid',
    label_font_size: 10,
    label_line_width: 0.75,
    sort_order: 1,
    is_system: true,
  },
  {
    code: 'POWER',
    name: 'Мощность Nu(Q)',
    description: '',
    color: '#0072b6',
    opacity: 1,
    prefix: 'Nу=',
    suffix: 'кВт',
    line_width: 2.5,
    line_type: 'solid',
    label_font_size: 10,
    label_line_width: 0.75,
    sort_order: 2,
    is_system: true,
  },
  {
    code: 'TIP_SPEED',
    name: 'Окружная скорость u(Q)',
    description: '',
    color: '#9333ea',
    opacity: 1,
    prefix: 'u=',
    suffix: 'м/с',
    line_width: 2,
    line_type: 'solid',
    label_font_size: 10,
    label_line_width: 0.75,
    sort_order: 3,
    is_system: true,
  },
  {
    code: 'NETWORK',
    name: 'Сеть',
    description: '',
    color: '#6b7280',
    opacity: 1,
    prefix: '',
    suffix: '',
    line_width: 2,
    line_type: 'solid',
    label_font_size: 10,
    label_line_width: 0.75,
    sort_order: 4,
    is_system: true,
  },
]

function num(value, fallback, min = -Infinity, max = Infinity) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function str(value, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

export function normalizeLayerDefinition(raw, index = 0) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const code = typeof src.code === 'string' && src.code.trim() ? src.code.trim() : null
  if (!code) return null
  return {
    ...src,
    id: src.id,
    code,
    name: str(src.name, code) || code,
    description: str(src.description, ''),
    color: str(src.color, '#111827') || '#111827',
    opacity: num(src.opacity, 1, 0, 1),
    prefix: str(src.prefix, ''),
    suffix: str(src.suffix, ''),
    line_width: num(src.line_width, 2, 0.2, 24),
    line_type: LINE_TYPES.includes(src.line_type) ? src.line_type : 'solid',
    label_font_size: num(src.label_font_size, 10, 5, 72),
    label_line_width: num(src.label_line_width, 0.75, 0.1, 6),
    sort_order: num(src.sort_order, index, -1e9, 1e9),
    is_system: src.is_system === true,
  }
}

export function normalizeLayerDefinitions(rawList) {
  const list = Array.isArray(rawList)
    ? rawList
    : (Array.isArray(rawList?.results) ? rawList.results : [])
  const seen = new Set()
  const normalized = []
  list.forEach((item, idx) => {
    const def = normalizeLayerDefinition(item, idx)
    if (!def || seen.has(def.code)) return
    seen.add(def.code)
    normalized.push(def)
  })
  normalized.sort((a, b) => (
    (a.sort_order - b.sort_order)
    || String(a.name).localeCompare(String(b.name), 'ru')
  ))
  return normalized
}

export function layerDefinitionsFromApi(rawList) {
  const list = normalizeLayerDefinitions(rawList)
  return list.length ? list : DEFAULT_LAYER_DEFINITIONS.map(d => ({ ...d }))
}

let runtimeLayers = DEFAULT_LAYER_DEFINITIONS.map(d => ({ ...d }))
let runtimeLayersLoaded = false

export function setRuntimeLayers(rawList) {
  runtimeLayers = layerDefinitionsFromApi(rawList)
  runtimeLayersLoaded = true
  return runtimeLayers
}

export function resetRuntimeLayers() {
  runtimeLayers = DEFAULT_LAYER_DEFINITIONS.map(d => ({ ...d }))
  runtimeLayersLoaded = false
  return runtimeLayers
}

export function isRuntimeLayersLoaded() {
  return runtimeLayersLoaded
}

export function getRuntimeLayers() {
  return runtimeLayers
}

export function getLayerOrder() {
  return runtimeLayers.map(layer => layer.code)
}

export function getLayerDefinition(code) {
  return runtimeLayers.find(layer => layer.code === code)
    || DEFAULT_LAYER_DEFINITIONS.find(layer => layer.code === code)
    || null
}

export function getLayerLabel(code, fallback = null) {
  const def = getLayerDefinition(code)
  return def?.name || fallback || code || ''
}

export function getLayerColor(code, fallback = '#374151') {
  return getLayerDefinition(code)?.color || fallback
}

// Оформление и подписи слоя по умолчанию из справочника.
export function layerAppearanceFromDefinition(def) {
  if (!def) return {}
  return {
    color: def.color,
    opacity: def.opacity,
    prefix: def.prefix,
    suffix: def.suffix,
    line_width: def.line_width,
    line_type: def.line_type,
    label_font_size: def.label_font_size,
    label_line_width: def.label_line_width,
  }
}

// Накладывает глобальный справочник слоёв (БД) на layer_settings графика:
// оформление, подписи и префиксы/суффиксы берутся из БД, а видимость,
// блокировка и порядок остаются графиковыми. Неизвестные коды (например,
// из старых данных) не теряются — дописываются в конец со своими значениями.
export function applyLayerRegistryToLayers(baseLayerSettings) {
  const base = baseLayerSettings && typeof baseLayerSettings === 'object' ? baseLayerSettings : {}
  const rawLayers = base.layers && typeof base.layers === 'object' ? base.layers : {}
  const baseOrder = Array.isArray(base.order) ? base.order.filter(Boolean) : []
  const registryOrder = getLayerOrder()
  const extraCodes = runtimeLayersLoaded
    ? []
    : Object.keys(rawLayers).filter(code => !registryOrder.includes(code))
  const ordered = [
    ...baseOrder.filter(code => registryOrder.includes(code) || extraCodes.includes(code)),
    ...registryOrder.filter(code => !baseOrder.includes(code)),
    ...extraCodes.filter(code => !baseOrder.includes(code)),
  ]
  const uniqueOrder = [...new Set(ordered)]
  const layers = {}
  for (const code of uniqueOrder) {
    const raw = rawLayers[code] && typeof rawLayers[code] === 'object' ? rawLayers[code] : {}
    const runtimeDef = runtimeLayers.find(layer => layer.code === code) || null
    const def = runtimeDef || getLayerDefinition(code)
    const appearance = layerAppearanceFromDefinition(def)
    // После загрузки справочника из БД глобальные настройки слоя — источник
    // истины для оформления/подписей; до загрузки (fallback/тесты) сохраняем
    // значения, пришедшие в layerSettings графика. Коды, которых нет в БД,
    // сохраняют значения графика (или встроенный fallback при их отсутствии).
    const useRegistry = runtimeLayersLoaded && Boolean(runtimeDef)
    const fallbackColor = code === 'PRESSURE' ? '#111827' : '#374151'
    layers[code] = {
      visible: raw.visible !== false,
      locked: raw.locked === true,
      color: useRegistry ? appearance.color : (raw.color || appearance.color || fallbackColor),
      opacity: useRegistry
        ? appearance.opacity
        : num(raw.opacity, appearance.opacity ?? 1, 0, 1),
      prefix: useRegistry
        ? appearance.prefix
        : (typeof raw.prefix === 'string' ? raw.prefix : (appearance.prefix ?? '')),
      suffix: useRegistry
        ? appearance.suffix
        : (typeof raw.suffix === 'string' ? raw.suffix : (appearance.suffix ?? '')),
      line_width: useRegistry
        ? appearance.line_width
        : num(raw.line_width, appearance.line_width ?? 2, 0.2, 24),
      line_type: useRegistry
        ? appearance.line_type
        : (LINE_TYPES.includes(raw.line_type) ? raw.line_type : (appearance.line_type || 'solid')),
      label_font_size: useRegistry
        ? appearance.label_font_size
        : num(raw.label_font_size, appearance.label_font_size ?? 10, 5, 72),
      label_line_width: useRegistry
        ? appearance.label_line_width
        : num(raw.label_line_width, appearance.label_line_width ?? 0.75, 0.1, 6),
    }
  }
  return { order: uniqueOrder, layers }
}

export function defaultLayerSettingsFromRegistry() {
  return applyLayerRegistryToLayers({ order: getLayerOrder(), layers: {} })
}

export { LINE_TYPES as LAYER_LINE_TYPES_FALLBACK }
