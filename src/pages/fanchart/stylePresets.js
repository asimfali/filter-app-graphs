// Стили оформления графиков: именованные пресеты (FanChartStylePreset).
// Пресет — шаблон визуального оформления: холст, шрифты, оси, сетка, слои,
// выноски и экспорт. Данные графика (диапазоны, подписи осей, кривые,
// калибровка, подложка, фильтры) пресет не трогает.
// Схема settings v1 совпадает с контрактом с drf_catalog_service.

import {
  LAYER_LINE_TYPES,
  normalizeLayerSettings,
  normalizeLineType,
} from './chartConfig'
import {
  getLayerDefinition,
  getLayerOrder,
  getRuntimeLayers,
  isRuntimeLayersLoaded,
} from './layerRegistry'

export const STYLE_FONT_OPTIONS = [
  { value: "'GOST Type B', sans-serif", label: 'ГОСТ тип Б' },
  { value: 'Arial, Helvetica, sans-serif', label: 'Arial' },
  { value: '"Times New Roman", Times, serif', label: 'Times New Roman' },
  { value: 'Verdana, Geneva, sans-serif', label: 'Verdana' },
  { value: 'sans-serif', label: 'Системный sans-serif' },
  { value: 'serif', label: 'Системный serif' },
  { value: 'monospace', label: 'Monospace' },
]

export const DEFAULT_FONT_FAMILY = "'GOST Type B', sans-serif"

export const GRID_LINE_TYPES = LAYER_LINE_TYPES

export const GRID_LINE_DASHARRAYS = {
  solid: null,
  dashed: '3 3',
  dotted: '1 3',
  dashdot: '8 3 2 3',
}

export const ANNOTATION_POINT_SHAPES = ['circle', 'square', 'diamond']
export const ANNOTATION_LABEL_VARIANTS = ['shelf', 'badge']

function styleLayerDefaults() {
  const layers = {}
  for (const def of getRuntimeLayers()) {
    layers[def.code] = {
      visible: true,
      locked: false,
      color: def.color || '#111827',
      opacity: def.opacity ?? 1,
      line_width: def.line_width ?? 2,
      line_type: def.line_type || 'solid',
      label_font_size: def.label_font_size ?? 10,
      label_line_width: def.label_line_width ?? 0.75,
    }
  }
  return { order: getLayerOrder(), layers }
}

function styleLayerFallback(code) {
  const def = getLayerDefinition(code)
  if (def) {
    return {
      visible: true,
      locked: false,
      color: def.color || '#111827',
      opacity: def.opacity ?? 1,
      line_width: def.line_width ?? 2,
      line_type: def.line_type || 'solid',
      label_font_size: def.label_font_size ?? 10,
      label_line_width: def.label_line_width ?? 0.75,
    }
  }
  return {
    visible: true,
    locked: false,
    color: '#111827',
    opacity: 1,
    line_width: 2,
    line_type: 'solid',
    label_font_size: 10,
    label_line_width: 0.75,
  }
}

export function defaultChartStyle() {
  return {
    version: 1,
    canvas: {
      chart_height: 0, // 0 = авто (как в редакторе)
      background: '#ffffff',
      background_opacity: 1,
    },
    typography: {
      font_family: DEFAULT_FONT_FAMILY,
      axis_label_size: 12,
      tick_font_size: 10,
      curve_label_size: 10,
      annotation_font_size: 11,
    },
    axes: {
      line_width: 1,
      tick_size: 4,
      tick_width: 1,
      show_arrows: true,
      arrow_length: 8,
      arrow_width: 7,
      color: '',
      label_color: '',
      tick_color: '',
      per_axis: {},
      axis_spacing_x: 44,
      axis_spacing_y: 52,
      show_minor_ticks: true,
      minor_tick_size: 2,
    },
    grid: {
      major_width: 1,
      minor_width: 0.5,
      color: '#d1d5db',
      minor_color: '#e5e7eb',
      opacity: 1,
      line_type: 'dashed',
      major_line_type: null,
      minor_line_type: null,
      show_minor_grid: true,
    },
    layers: styleLayerDefaults(),
    annotations: {
      show_annotations: true,
      show_curve_labels: true,
      show_leader: true,
      show_leader_point: false,
      leader_point: {
        size: 3,
        color: '',
        shape: 'circle',
      },
      color: '#111827',
      font_size: 11,
      line_width: 0.75,
      label_background: '#ffffff',
      label_background_opacity: 0.95,
      label_border_color: '',
      label_border_width: 1,
      label_border_opacity: 0.35,
      label_backdrop_blur: 4,
    },
    efficiency_zone: {
      enabled: true,
      threshold: 0.75,
      fill: '#10B981',
      opacity: 0.12,
    },
    export: {
      background: '#ffffff',
      padding: 12,
      dpi: 300,
    },
  }
}

function num(value, fallback, min = -Infinity, max = Infinity) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function bool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

function color(value, fallback) {
  return typeof value === 'string' ? value : fallback
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function sameStyleValue(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((item, index) => sameStyleValue(item, b[index]))
  }
  if (isPlainObject(a) || isPlainObject(b)) {
    if (!isPlainObject(a) || !isPlainObject(b)) return false
    const keysA = Object.keys(a)
    const keysB = Object.keys(b)
    if (keysA.length !== keysB.length) return false
    return keysA.every(key => sameStyleValue(a[key], b[key]))
  }
  return Object.is(a, b)
}

// Рекурсивный мерж объекта-переопределения (тема dark) поверх базовой темы.
// Массивы заменяются целиком, вложенные объекты мержатся по ключам.
export function mergeChartStyleOverrides(base, override) {
  if (!isPlainObject(override)) return override === undefined ? base : override
  const out = isPlainObject(base) ? { ...base } : {}
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue
    out[key] = isPlainObject(value) && isPlainObject(out[key])
      ? mergeChartStyleOverrides(out[key], value)
      : value
  }
  return out
}

// Разница между полной темой и светлой базой: только изменённые поля,
// массивы уходят целиком (их нельзя мержить по индексам).
function styleOverridesDiff(base, next) {
  if (!isPlainObject(next) || !isPlainObject(base)) return next
  const out = {}
  for (const [key, value] of Object.entries(next)) {
    if (key === 'dark') continue
    const baseValue = base[key]
    if (isPlainObject(value) && isPlainObject(baseValue)) {
      const diff = styleOverridesDiff(baseValue, value)
      if (isPlainObject(diff) && Object.keys(diff).length) out[key] = diff
    } else if (!sameStyleValue(baseValue, value)) {
      out[key] = value
    }
  }
  return out
}

function lineType(value, fallback) {
  return LAYER_LINE_TYPES.includes(value) ? value : fallback
}

function optionalDistance(value, fallback = null) {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(0, Math.min(500, n))
}

function optionalOffset(value, fallback = null) {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(-1000, Math.min(1000, n))
}

function normalizePerAxis(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out = {}
  for (const [axisId, value] of Object.entries(raw)) {
    if (typeof axisId !== 'string' || !axisId) continue
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const entry = {}
    if (value.label_distance !== undefined && value.label_distance !== null && value.label_distance !== '') {
      const d = optionalDistance(value.label_distance, null)
      if (d != null) entry.label_distance = d
    }
    if (value.sublabel_distance !== undefined && value.sublabel_distance !== null && value.sublabel_distance !== '') {
      const d = optionalDistance(value.sublabel_distance, null)
      if (d != null) entry.sublabel_distance = d
    }
    if (typeof value.hide_ticks_under_label === 'boolean') {
      entry.hide_ticks_under_label = value.hide_ticks_under_label
    }
    if (typeof value.hide_ticks_under_sublabel === 'boolean') {
      entry.hide_ticks_under_sublabel = value.hide_ticks_under_sublabel
    }
    if (value.axis_offset !== undefined && value.axis_offset !== null && value.axis_offset !== '') {
      const offset = optionalDistance(value.axis_offset, null)
      if (offset != null) entry.axis_offset = offset
    }
    if (value.label_rotation !== undefined && value.label_rotation !== null && value.label_rotation !== '') {
      const rot = Number(value.label_rotation)
      if (rot === 0 || rot === 90) entry.label_rotation = rot
    }
    if (value.label_offset_x !== undefined && value.label_offset_x !== null && value.label_offset_x !== '') {
      const dx = optionalOffset(value.label_offset_x, null)
      if (dx != null) entry.label_offset_x = dx
    }
    if (value.label_offset_y !== undefined && value.label_offset_y !== null && value.label_offset_y !== '') {
      const dy = optionalOffset(value.label_offset_y, null)
      if (dy != null) entry.label_offset_y = dy
    }
    if (Object.keys(entry).length) out[axisId] = entry
  }
  return out
}

// Приводит произвольный settings пресета к полной схеме v1.
// Используется в редакторе стилей и при рендере сохранённых пресетов.
function normalizeBaseChartStyle(raw) {
  const base = defaultChartStyle()
  const src = raw && typeof raw === 'object' ? raw : {}
  const srcRest = { ...src }
  delete srcRest.dark
  const canvasSrc = src.canvas && typeof src.canvas === 'object' ? src.canvas : {}
  const typoSrc = src.typography && typeof src.typography === 'object' ? src.typography : {}
  const axesSrc = { ...(src.axes && typeof src.axes === 'object' ? src.axes : {}) }
  // Глобальные настройки подписей осей устарели: настраиваем только per-axis.
  delete axesSrc.label_distance
  delete axesSrc.sublabel_distance
  delete axesSrc.hide_ticks_under_label
  delete axesSrc.hide_ticks_under_sublabel
  const gridSrc = src.grid && typeof src.grid === 'object' ? src.grid : {}
  const layersSrc = src.layers && typeof src.layers === 'object' ? src.layers : {}
  const annSrc = src.annotations && typeof src.annotations === 'object' ? src.annotations : {}
  const pointSrc = annSrc.leader_point && typeof annSrc.leader_point === 'object'
    ? annSrc.leader_point
    : {}
  const exportSrc = src.export && typeof src.export === 'object' ? src.export : {}
  const zoneSrc = src.efficiency_zone && typeof src.efficiency_zone === 'object'
    ? src.efficiency_zone
    : {}

  const layers = styleLayerDefaults()
  const rawLayers = layersSrc.layers && typeof layersSrc.layers === 'object' ? layersSrc.layers : {}
  const registryCodes = getLayerOrder()
  const loaded = isRuntimeLayersLoaded()
  const allCodes = loaded
    ? [...new Set([
      ...(Array.isArray(layersSrc.order)
        ? layersSrc.order.filter(t => registryCodes.includes(t))
        : []),
      ...Object.keys(rawLayers).filter(t => registryCodes.includes(t)),
      ...registryCodes,
    ])]
    : [...new Set([
      ...(Array.isArray(layersSrc.order) ? layersSrc.order.filter(t => typeof t === 'string') : []),
      ...Object.keys(rawLayers),
      ...registryCodes,
    ])]
  if (Array.isArray(layersSrc.order) || allCodes.length) {
    const order = (Array.isArray(layersSrc.order) ? layersSrc.order : [])
      .filter(t => allCodes.includes(t))
    layers.order = [...new Set([...order, ...allCodes])]
  }
  for (const type of allCodes) {
    const lsrc = rawLayers[type] && typeof rawLayers[type] === 'object' ? rawLayers[type] : null
    const baseLayer = layers.layers[type] || styleLayerFallback(type)
    const target = { ...baseLayer, ...(lsrc || {}) }
    target.visible = bool(lsrc?.visible, baseLayer.visible)
    target.locked = bool(lsrc?.locked, baseLayer.locked)
    target.color = color(lsrc?.color, baseLayer.color) || baseLayer.color
    target.opacity = num(lsrc?.opacity, baseLayer.opacity, 0, 1)
    target.line_width = num(lsrc?.line_width, baseLayer.line_width, 0.2, 24)
    target.line_type = normalizeLineType(lsrc?.line_type ?? baseLayer.line_type)
    target.label_font_size = num(lsrc?.label_font_size, baseLayer.label_font_size, 5, 72)
    target.label_line_width = num(lsrc?.label_line_width, baseLayer.label_line_width, 0.1, 6)
    if (typeof lsrc?.prefix === 'string') target.prefix = lsrc.prefix
    if (typeof lsrc?.suffix === 'string') target.suffix = lsrc.suffix
    layers.layers[type] = target
  }

  const gridLineType = lineType(gridSrc.line_type, base.grid.line_type)

  return {
    ...srcRest,
    version: 1,
    canvas: {
      ...canvasSrc,
      chart_height: num(canvasSrc.chart_height, base.canvas.chart_height, 0, 4000),
      background: color(canvasSrc.background, base.canvas.background),
      background_opacity: num(canvasSrc.background_opacity, base.canvas.background_opacity, 0, 1),
    },
    typography: {
      ...typoSrc,
      font_family: typeof typoSrc.font_family === 'string' && typoSrc.font_family.trim()
        ? typoSrc.font_family.trim()
        : base.typography.font_family,
      axis_label_size: num(typoSrc.axis_label_size, base.typography.axis_label_size, 5, 72),
      tick_font_size: num(typoSrc.tick_font_size, base.typography.tick_font_size, 5, 72),
      curve_label_size: num(typoSrc.curve_label_size, base.typography.curve_label_size, 5, 72),
      annotation_font_size: num(typoSrc.annotation_font_size, base.typography.annotation_font_size, 5, 72),
    },
    axes: {
      ...axesSrc,
      line_width: num(axesSrc.line_width, base.axes.line_width, 0.2, 12),
      tick_size: num(axesSrc.tick_size, base.axes.tick_size, 0, 40),
      tick_width: num(axesSrc.tick_width, base.axes.tick_width, 0.1, 12),
      show_arrows: bool(axesSrc.show_arrows, base.axes.show_arrows),
      arrow_length: num(axesSrc.arrow_length, base.axes.arrow_length, 0, 40),
      arrow_width: num(axesSrc.arrow_width, base.axes.arrow_width, 0, 40),
      color: color(axesSrc.color, base.axes.color),
      label_color: color(axesSrc.label_color, base.axes.label_color),
      tick_color: color(axesSrc.tick_color, base.axes.tick_color),
      per_axis: normalizePerAxis(axesSrc.per_axis),
      axis_spacing_x: num(axesSrc.axis_spacing_x, base.axes.axis_spacing_x, 0, 500),
      axis_spacing_y: num(axesSrc.axis_spacing_y, base.axes.axis_spacing_y, 0, 500),
      show_minor_ticks: bool(axesSrc.show_minor_ticks, base.axes.show_minor_ticks),
      minor_tick_size: num(axesSrc.minor_tick_size, base.axes.minor_tick_size, 0, 40),
    },
    grid: {
      ...gridSrc,
      major_width: num(gridSrc.major_width, base.grid.major_width, 0.1, 12),
      minor_width: num(gridSrc.minor_width, base.grid.minor_width, 0.1, 12),
      color: color(gridSrc.color, base.grid.color),
      minor_color: color(gridSrc.minor_color, base.grid.minor_color),
      opacity: num(gridSrc.opacity, base.grid.opacity, 0, 1),
      line_type: gridLineType,
      major_line_type: gridSrc.major_line_type == null
        ? base.grid.major_line_type
        : lineType(gridSrc.major_line_type, gridLineType),
      minor_line_type: gridSrc.minor_line_type == null
        ? base.grid.minor_line_type
        : lineType(gridSrc.minor_line_type, gridLineType),
      show_minor_grid: bool(gridSrc.show_minor_grid, base.grid.show_minor_grid),
    },
    layers: {
      ...layersSrc,
      order: layers.order,
      layers: layers.layers,
    },
    annotations: {
      ...annSrc,
      show_annotations: bool(annSrc.show_annotations, base.annotations.show_annotations),
      show_curve_labels: bool(annSrc.show_curve_labels, base.annotations.show_curve_labels),
      show_leader: bool(annSrc.show_leader, base.annotations.show_leader),
      show_leader_point: bool(annSrc.show_leader_point, base.annotations.show_leader_point),
      leader_point: {
        size: num(pointSrc.size, base.annotations.leader_point.size, 0, 20),
        color: color(pointSrc.color, base.annotations.leader_point.color),
        shape: ANNOTATION_POINT_SHAPES.includes(pointSrc.shape)
          ? pointSrc.shape
          : base.annotations.leader_point.shape,
      },
      color: color(annSrc.color, base.annotations.color),
      font_size: num(annSrc.font_size, base.annotations.font_size, 5, 72),
      line_width: num(annSrc.line_width, base.annotations.line_width, 0.1, 12),
      label_background: color(annSrc.label_background, base.annotations.label_background),
      label_background_opacity: num(
        annSrc.label_background_opacity,
        base.annotations.label_background_opacity,
        0,
        1,
      ),
      label_border_color: color(
        annSrc.label_border_color,
        base.annotations.label_border_color,
      ),
      label_border_width: num(
        annSrc.label_border_width,
        base.annotations.label_border_width,
        0,
        10,
      ),
      label_border_opacity: num(
        annSrc.label_border_opacity,
        base.annotations.label_border_opacity,
        0,
        1,
      ),
      label_backdrop_blur: num(
        annSrc.label_backdrop_blur,
        base.annotations.label_backdrop_blur,
        0,
        20,
      ),
    },
    efficiency_zone: {
      enabled: bool(zoneSrc.enabled, base.efficiency_zone.enabled),
      threshold: num(zoneSrc.threshold, base.efficiency_zone.threshold, 0, 1),
      fill: color(zoneSrc.fill, base.efficiency_zone.fill),
      opacity: num(zoneSrc.opacity, base.efficiency_zone.opacity, 0, 1),
    },
    export: {
      ...exportSrc,
      background: color(exportSrc.background, base.export.background),
      padding: num(exportSrc.padding, base.export.padding, 0, 200),
      dpi: num(exportSrc.dpi, base.export.dpi, 72, 1200),
    },
  }
}

// Приводит settings пресета к полной светлой схеме и, если задана, к
// dark-теме. В dark храним только отличия от светлой, поэтому после
// нормализации обеих тем сохраняем разницу (массивы — целиком).
export function normalizeChartStyle(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const light = normalizeBaseChartStyle(src)
  if (!ANNOTATION_LABEL_VARIANTS.includes(light.annotations.label_variant)) {
    delete light.annotations.label_variant
  }
  const darkRaw = src.dark
  if (!isPlainObject(darkRaw) || !Object.keys(darkRaw).length) return light
  // Некорректный label_variant в dark игнорируем: он не должен перетирать
  // валидное значение из светлой темы или попадать в сохранённые отличия.
  let darkOverride = darkRaw
  if (isPlainObject(darkRaw.annotations)
    && !ANNOTATION_LABEL_VARIANTS.includes(darkRaw.annotations.label_variant)) {
    const annotations = { ...darkRaw.annotations }
    delete annotations.label_variant
    darkOverride = { ...darkRaw, annotations }
  }
  const darkFull = normalizeBaseChartStyle(mergeChartStyleOverrides(light, darkOverride))
  if (!ANNOTATION_LABEL_VARIANTS.includes(darkFull.annotations.label_variant)) {
    delete darkFull.annotations.label_variant
  }
  const dark = styleOverridesDiff(light, darkFull)
  if (!isPlainObject(dark) || !Object.keys(dark).length) return light
  return { ...light, dark }
}

// Пресет и стиль для назначения: link(purpose) -> link(universal) -> null.
export function resolveStyleForPurpose(presets, styleLinks, purpose) {
  const links = styleLinks && typeof styleLinks === 'object' ? styleLinks : {}
  const list = Array.isArray(presets) ? presets : []
  const pick = (key) => {
    const id = links[key]
    if (id == null) return null
    return list.find(p => String(p.id) === String(id)) || null
  }
  const preset = pick(purpose) || (purpose !== 'universal' ? pick('universal') : null)
  if (!preset) return null
  return { preset, style: normalizeChartStyle(preset.settings) }
}

// Маппинг settings v1 -> плоские ключи axes.style (совпадает с резолвером
// drf_catalog_service для site).
export function styleToAxesStyle(style) {
  if (!style) return {}
  const out = {}
  const typography = style.typography || {}
  const axes = style.axes || {}
  const grid = style.grid || {}
  out.axis_line_width = axes.line_width
  out.axis_arrow_length = axes.arrow_length
  out.axis_arrow_width = axes.arrow_width
  out.axis_show_arrows = axes.show_arrows
  out.axis_tick_size = axes.tick_size
  out.axis_tick_width = axes.tick_width
  out.grid_major_width = grid.major_width
  out.grid_minor_width = grid.minor_width
  out.axis_label_font_size = typography.axis_label_size
  out.axis_tick_font_size = typography.tick_font_size
  out.font_family = typography.font_family
  const gridLineType = grid.line_type || 'dashed'
  out.grid_major_color = grid.color
  out.grid_minor_color = grid.minor_color || grid.color
  out.grid_opacity = grid.opacity
  out.grid_line_type = gridLineType
  out.grid_major_line_type = grid.major_line_type || gridLineType
  out.grid_minor_line_type = grid.minor_line_type || gridLineType
  out.grid_show_minor = grid.show_minor_grid !== false
  if (axes.color) out.axis_color = axes.color
  if (axes.label_color) out.axis_label_color = axes.label_color
  if (axes.tick_color) out.axis_tick_color = axes.tick_color
  out.axis_spacing_x = axes.axis_spacing_x
  out.axis_spacing_y = axes.axis_spacing_y
  out.axis_show_minor_ticks = axes.show_minor_ticks
  out.axis_minor_tick_size = axes.minor_tick_size
  if (axes.per_axis && typeof axes.per_axis === 'object' && Object.keys(axes.per_axis).length) {
    out.axis_label_overrides = axes.per_axis
  }
  return out
}

export function applyStyleToAxes(axes, style) {
  if (!axes || !style) return axes
  return {
    ...axes,
    style: {
      ...(axes.style || {}),
      ...styleToAxesStyle(style),
    },
  }
}

// Объединяет стилевое оформление слоёв пресета с настройками графика.
// Слой из пресета перекрывает оформление, prefix/suffix и прочие поля графика
// сохраняются, если пресет их не задаёт.
export function applyStyleToLayers(baseLayerSettings, style) {
  const base = normalizeLayerSettings(baseLayerSettings)
  if (!style) return base
  const styleLayers = style.layers || {}
  const layers = { ...base.layers }
  const loaded = isRuntimeLayersLoaded()
  const registered = new Set(getLayerOrder())
  for (const [type, src] of Object.entries(styleLayers.layers || {})) {
    if (!src || typeof src !== 'object') continue
    if (loaded && !registered.has(type)) continue
    const prev = layers[type] || styleLayerFallback(type)
    layers[type] = {
      ...prev,
      visible: src.visible !== false,
      locked: src.locked === true,
      color: src.color || prev.color,
      opacity: src.opacity ?? prev.opacity,
      line_width: src.line_width ?? prev.line_width,
      line_type: normalizeLineType(src.line_type ?? prev.line_type),
      label_font_size: src.label_font_size ?? prev.label_font_size,
      label_line_width: src.label_line_width ?? prev.label_line_width,
      ...(typeof src.prefix === 'string' ? { prefix: src.prefix } : {}),
      ...(typeof src.suffix === 'string' ? { suffix: src.suffix } : {}),
    }
  }
  const allCodes = [...new Set([...Object.keys(layers), ...getLayerOrder()])]
  const order = Array.isArray(styleLayers.order) && styleLayers.order.length
    ? [...new Set([
      ...styleLayers.order.filter(t => allCodes.includes(t)),
      ...allCodes.filter(t => !styleLayers.order.includes(t)),
    ])]
    : (base.order?.length
      ? [...new Set([...base.order.filter(t => allCodes.includes(t)), ...allCodes])]
      : allCodes)
  return { order, layers }
}

export function getStyleAnnotationConfig(style, purpose = 'editor') {
  if (!style) return null
  const ann = style.annotations || {}
  const point = ann.leader_point || {}
  const labelVariant = ANNOTATION_LABEL_VARIANTS.includes(ann.label_variant)
    ? ann.label_variant
    : (purpose === 'site' ? 'badge' : 'shelf')
  return {
    showAnnotations: ann.show_annotations !== false,
    showCurveLabels: ann.show_curve_labels !== false,
    showLeader: ann.show_leader !== false,
    showLeaderPoint: ann.show_leader_point === true,
    leaderPoint: {
      size: num(point.size, 3, 0, 20),
      color: typeof point.color === 'string' && point.color ? point.color : (ann.color || '#111827'),
      shape: ANNOTATION_POINT_SHAPES.includes(point.shape) ? point.shape : 'circle',
    },
    color: ann.color || '#111827',
    fontSize: num(ann.font_size, 11, 5, 72),
    lineWidth: num(ann.line_width, 0.75, 0.1, 12),
    fontFamily: style.typography?.font_family || DEFAULT_FONT_FAMILY,
    labelBackground: ann.label_background || '#ffffff',
    labelBackgroundOpacity: num(ann.label_background_opacity, 0.95, 0, 1),
    labelVariant,
    labelBorderColor: typeof ann.label_border_color === 'string' ? ann.label_border_color : '',
    labelBorderWidth: num(ann.label_border_width, 1, 0, 10),
    labelBorderOpacity: num(ann.label_border_opacity, 0.35, 0, 1),
    labelBackdropBlur: num(ann.label_backdrop_blur, 4, 0, 20),
  }
}

export function getStyleFontFamily(style) {
  return style?.typography?.font_family || ''
}

export function getStyleChartHeight(style) {
  const h = Number(style?.canvas?.chart_height)
  return Number.isFinite(h) && h > 0 ? h : null
}

// Эффективный стиль темы: light — normalized settings без dark, dark —
// рекурсивный мерж light + settings.dark. Для детерминированного результата
// нормализуем вход (в редакторе сюда приходит ещё не сохранённый draft).
export function resolveChartThemeStyle(style, theme = 'light') {
  if (!style) return null
  const normalized = normalizeChartStyle(style)
  const light = { ...normalized }
  delete light.dark
  if (theme !== 'dark' || !isPlainObject(normalized.dark)) return light
  return mergeChartStyleOverrides(light, normalized.dark)
}

export function styleLineDasharray(lineType) {
  return GRID_LINE_DASHARRAYS[lineType] ?? null
}

// Сериализация настроек для сохранения: полная схема v1.
export function serializeChartStyle(style) {
  return normalizeChartStyle(style)
}
