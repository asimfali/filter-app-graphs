// Нормализация и значения по умолчанию для расширенной конфигурации графика:
// оси, слои, выноски, подложка и калибровка. Старые графики без этих полей
// должны открываться как раньше — через значения по умолчанию.

import { createDerivedTransform } from './axisTransform'
import {
  defaultLayerSettingsFromRegistry,
  getLayerDefinition,
  getLayerOrder,
  isRuntimeLayersLoaded,
} from './layerRegistry'

export const CURVE_TYPE_ORDER = ['PRESSURE', 'EFFICIENCY', 'POWER', 'TIP_SPEED', 'NETWORK']

export const LAYER_LABELS = {
  PRESSURE: 'Давление Pv(Q)',
  EFFICIENCY: 'КПД η(Q)',
  POWER: 'Мощность Nu(Q)',
  TIP_SPEED: 'Окружная скорость u(Q)',
  NETWORK: 'Сеть',
}

export const DEFAULT_LAYER_COLORS = {
  PRESSURE: '#111827',
  EFFICIENCY: '#16a34a',
  POWER: '#0072b6',
  TIP_SPEED: '#9333ea',
  NETWORK: '#6b7280',
}

// Дефолтные префиксы меток кривых по слоям. Метка хранит их как обычный
// текст (например, «Nу=0,55 кВт»), на графике «у» рисуется нижним индексом.
export const DEFAULT_LAYER_PREFIXES = {
  PRESSURE: 'n=',
  EFFICIENCY: 'η=',
  POWER: 'Nу=',
  TIP_SPEED: 'u=',
  NETWORK: '',
}

// Дефолтные суффиксы (единицы) меток по слоям; в поле метки дописываются
// через пробел, если их там ещё нет. Настраиваются в панели слоёв.
export const DEFAULT_LAYER_SUFFIXES = {
  PRESSURE: 'об/мин',
  EFFICIENCY: '',
  POWER: 'кВт',
  TIP_SPEED: 'м/с',
  NETWORK: '',
}

// Толщина линий слоя по умолчанию (px), настраивается в панели слоёв.
export const DEFAULT_LAYER_LINE_WIDTHS = {
  PRESSURE: 3,
  EFFICIENCY: 1.5,
  POWER: 2.5,
  TIP_SPEED: 2,
  NETWORK: 2,
}

export const DEFAULT_LAYER_LABEL_LINE_WIDTHS = {
  PRESSURE: 0.75,
  EFFICIENCY: 0.75,
  POWER: 0.75,
  TIP_SPEED: 0.75,
  NETWORK: 0.75,
}

export const DEFAULT_LAYER_LABEL_FONT_SIZES = {
  PRESSURE: 10,
  EFFICIENCY: 10,
  POWER: 10,
  TIP_SPEED: 10,
  NETWORK: 10,
}

// Тип линии (штриховка) кривых слоя; настраивается в панели слоёв и
// сохраняется в layer_settings графика (layer_settings.layers[type].line_type).
export const LAYER_LINE_TYPES = ['solid', 'dashed', 'dotted', 'dashdot']

export const LAYER_LINE_TYPE_LABELS = {
  solid: 'Сплошная',
  dashed: 'Штриховая',
  dotted: 'Пунктирная',
  dashdot: 'Штрихпунктирная',
}

export const DEFAULT_LAYER_LINE_TYPES = {
  PRESSURE: 'solid',
  EFFICIENCY: 'solid',
  POWER: 'solid',
  TIP_SPEED: 'solid',
  NETWORK: 'solid',
}

// SVG stroke-dasharray для каждого типа линии (null — сплошная).
export const LAYER_LINE_TYPE_DASHARRAYS = {
  solid: null,
  dashed: '8 5',
  dotted: '2 4',
  dashdot: '10 4 2 4',
}

export const DEFAULT_AXIS_GRID_STYLE = {
  axis_line_width: 1,
  grid_major_width: 1,
  grid_minor_width: 0.5,
  axis_arrow_length: 8,
  axis_arrow_width: 7,
  axis_label_font_size: 12,
  axis_tick_font_size: 10,
  axis_show_arrows: true,
  axis_tick_size: 4,
  axis_tick_width: 1,
  axis_color: '',
  axis_label_color: '',
  axis_tick_color: '',
  grid_major_color: '#d1d5db',
  grid_minor_color: '#e5e7eb',
  grid_opacity: 1,
  grid_major_line_type: 'dashed',
  grid_minor_line_type: 'dashed',
  font_family: '',
  axis_label_distance: null,
  axis_sublabel_distance: null,
  hide_ticks_under_axis_label: false,
  hide_ticks_under_axis_sublabel: false,
  axis_label_overrides: {},
  axis_spacing_x: 44,
  axis_spacing_y: 52,
  axis_show_minor_ticks: true,
  axis_minor_tick_size: 2,
  grid_show_minor: true,
}

function normalizeAxisGridStyle(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const clampValue = (value, fallback, min = 0.2, max = 12) => {
    const n = Number(value)
    return Number.isFinite(n) && n > 0 ? Math.max(min, Math.min(max, n)) : fallback
  }
  const clampRange = (value, fallback, min, max) => {
    const n = Number(value)
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback
  }
  const pickString = (value, fallback) => (typeof value === 'string' ? value : fallback)
  const pickLineType = (value, fallback) => (
    LAYER_LINE_TYPES.includes(value) ? value : fallback
  )
  return {
    axis_line_width: clampValue(src.axis_line_width, DEFAULT_AXIS_GRID_STYLE.axis_line_width),
    grid_major_width: clampValue(src.grid_major_width, DEFAULT_AXIS_GRID_STYLE.grid_major_width),
    grid_minor_width: clampValue(src.grid_minor_width, DEFAULT_AXIS_GRID_STYLE.grid_minor_width),
    axis_arrow_length: clampRange(
      src.axis_arrow_length, DEFAULT_AXIS_GRID_STYLE.axis_arrow_length, 0, 40,
    ),
    axis_arrow_width: clampRange(
      src.axis_arrow_width, DEFAULT_AXIS_GRID_STYLE.axis_arrow_width, 0, 40,
    ),
    axis_label_font_size: clampValue(
      src.axis_label_font_size, DEFAULT_AXIS_GRID_STYLE.axis_label_font_size, 5, 72,
    ),
    axis_tick_font_size: clampValue(
      src.axis_tick_font_size, DEFAULT_AXIS_GRID_STYLE.axis_tick_font_size, 5, 72,
    ),
    axis_show_arrows: typeof src.axis_show_arrows === 'boolean'
      ? src.axis_show_arrows
      : DEFAULT_AXIS_GRID_STYLE.axis_show_arrows,
    axis_tick_size: clampRange(
      src.axis_tick_size, DEFAULT_AXIS_GRID_STYLE.axis_tick_size, 0, 40,
    ),
    axis_tick_width: clampValue(
      src.axis_tick_width, DEFAULT_AXIS_GRID_STYLE.axis_tick_width, 0.1, 12,
    ),
    axis_color: pickString(src.axis_color, DEFAULT_AXIS_GRID_STYLE.axis_color),
    axis_label_color: pickString(src.axis_label_color, DEFAULT_AXIS_GRID_STYLE.axis_label_color),
    axis_tick_color: pickString(src.axis_tick_color, DEFAULT_AXIS_GRID_STYLE.axis_tick_color),
    grid_major_color: pickString(src.grid_major_color, DEFAULT_AXIS_GRID_STYLE.grid_major_color)
      || DEFAULT_AXIS_GRID_STYLE.grid_major_color,
    grid_minor_color: pickString(src.grid_minor_color, DEFAULT_AXIS_GRID_STYLE.grid_minor_color)
      || DEFAULT_AXIS_GRID_STYLE.grid_minor_color,
    grid_opacity: clampRange(src.grid_opacity, DEFAULT_AXIS_GRID_STYLE.grid_opacity, 0, 1),
    grid_major_line_type: pickLineType(
      src.grid_major_line_type, DEFAULT_AXIS_GRID_STYLE.grid_major_line_type,
    ),
    grid_minor_line_type: pickLineType(
      src.grid_minor_line_type, DEFAULT_AXIS_GRID_STYLE.grid_minor_line_type,
    ),
    font_family: pickString(src.font_family, DEFAULT_AXIS_GRID_STYLE.font_family),
    axis_label_distance: normalizeOptionalDistance(
      src.axis_label_distance, DEFAULT_AXIS_GRID_STYLE.axis_label_distance,
    ),
    axis_sublabel_distance: normalizeOptionalDistance(
      src.axis_sublabel_distance, DEFAULT_AXIS_GRID_STYLE.axis_sublabel_distance,
    ),
    hide_ticks_under_axis_label: typeof src.hide_ticks_under_axis_label === 'boolean'
      ? src.hide_ticks_under_axis_label
      : DEFAULT_AXIS_GRID_STYLE.hide_ticks_under_axis_label,
    hide_ticks_under_axis_sublabel: typeof src.hide_ticks_under_axis_sublabel === 'boolean'
      ? src.hide_ticks_under_axis_sublabel
      : DEFAULT_AXIS_GRID_STYLE.hide_ticks_under_axis_sublabel,
    axis_label_overrides: normalizeAxisLabelOverrides(src.axis_label_overrides),
    axis_spacing_x: clampRange(src.axis_spacing_x, DEFAULT_AXIS_GRID_STYLE.axis_spacing_x, 0, 500),
    axis_spacing_y: clampRange(src.axis_spacing_y, DEFAULT_AXIS_GRID_STYLE.axis_spacing_y, 0, 500),
    axis_show_minor_ticks: typeof src.axis_show_minor_ticks === 'boolean'
      ? src.axis_show_minor_ticks
      : DEFAULT_AXIS_GRID_STYLE.axis_show_minor_ticks,
    axis_minor_tick_size: clampRange(
      src.axis_minor_tick_size, DEFAULT_AXIS_GRID_STYLE.axis_minor_tick_size, 0, 40,
    ),
    grid_show_minor: typeof src.grid_show_minor === 'boolean'
      ? src.grid_show_minor
      : DEFAULT_AXIS_GRID_STYLE.grid_show_minor,
  }
}

function normalizeOptionalDistance(value, fallback = null) {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(0, Math.min(500, n))
}

function normalizeAxisLabelOverrides(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out = {}
  for (const [axisId, value] of Object.entries(raw)) {
    if (typeof axisId !== 'string' || !axisId) continue
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const entry = {}
    if (value.label_distance !== undefined && value.label_distance !== null && value.label_distance !== '') {
      const d = normalizeOptionalDistance(value.label_distance, null)
      if (d != null) entry.label_distance = d
    }
    if (value.sublabel_distance !== undefined && value.sublabel_distance !== null && value.sublabel_distance !== '') {
      const d = normalizeOptionalDistance(value.sublabel_distance, null)
      if (d != null) entry.sublabel_distance = d
    }
    if (typeof value.hide_ticks_under_label === 'boolean') {
      entry.hide_ticks_under_label = value.hide_ticks_under_label
    }
    if (typeof value.hide_ticks_under_sublabel === 'boolean') {
      entry.hide_ticks_under_sublabel = value.hide_ticks_under_sublabel
    }
    if (value.axis_offset !== undefined && value.axis_offset !== null && value.axis_offset !== '') {
      const offset = normalizeOptionalDistance(value.axis_offset, null)
      if (offset != null) entry.axis_offset = offset
    }
    if (value.label_rotation !== undefined && value.label_rotation !== null && value.label_rotation !== '') {
      const rot = Number(value.label_rotation)
      if (rot === 0 || rot === 90) entry.label_rotation = rot
    }
    for (const key of ['label_offset_x', 'label_offset_y']) {
      if (value[key] !== undefined && value[key] !== null && value[key] !== '') {
        const n = Number(value[key])
        if (Number.isFinite(n)) entry[key] = Math.max(-1000, Math.min(1000, n))
      }
    }
    if (Object.keys(entry).length) out[axisId] = entry
  }
  return out
}

export const DEFAULT_LAYER_PLACEHOLDERS = {
  PRESSURE: 'n=2750 об/мин',
  EFFICIENCY: 'η=0,7',
  POWER: 'Nу=0,55 кВт',
  TIP_SPEED: 'u=36 м/с',
  NETWORK: 'Метка кривой',
}

export function getLayerPrefix(curveType, layerSettings = null) {
  const configured = layerSettings?.layers?.[curveType]?.prefix
  if (typeof configured === 'string') return configured
  const def = getLayerDefinition(curveType)
  if (def) return def.prefix ?? ''
  return DEFAULT_LAYER_PREFIXES[curveType] ?? ''
}

export function getLayerSuffix(curveType, layerSettings = null) {
  const configured = layerSettings?.layers?.[curveType]?.suffix
  if (typeof configured === 'string') return configured.trim()
  const def = getLayerDefinition(curveType)
  if (def) return (def.suffix ?? '').trim()
  return DEFAULT_LAYER_SUFFIXES[curveType] ?? ''
}

export function getLayerLineWidth(curveType, layerSettings = null) {
  const configured = Number(layerSettings?.layers?.[curveType]?.line_width)
  if (Number.isFinite(configured) && configured > 0) {
    return Math.max(0.2, Math.min(24, configured))
  }
  const def = getLayerDefinition(curveType)
  if (def) return Math.max(0.2, Math.min(24, def.line_width))
  return DEFAULT_LAYER_LINE_WIDTHS[curveType] ?? 2
}

export function getLayerLabelFontSize(curveType, layerSettings = null) {
  const configured = Number(layerSettings?.layers?.[curveType]?.label_font_size)
  if (Number.isFinite(configured) && configured > 0) {
    return Math.max(5, Math.min(72, configured))
  }
  const def = getLayerDefinition(curveType)
  if (def) return Math.max(5, Math.min(72, def.label_font_size))
  return DEFAULT_LAYER_LABEL_FONT_SIZES[curveType] ?? 10
}

export function getLayerLabelLineWidth(curveType, layerSettings = null) {
  const configured = Number(layerSettings?.layers?.[curveType]?.label_line_width)
  if (Number.isFinite(configured) && configured > 0) {
    return Math.max(0.1, Math.min(6, configured))
  }
  const def = getLayerDefinition(curveType)
  if (def) return Math.max(0.1, Math.min(12, def.label_line_width))
  return DEFAULT_LAYER_LABEL_LINE_WIDTHS[curveType] ?? 0.75
}

export function normalizeLineType(value) {
  return LAYER_LINE_TYPES.includes(value) ? value : 'solid'
}

export function getLayerLineType(curveType, layerSettings = null) {
  const configured = layerSettings?.layers?.[curveType]?.line_type
  if (LAYER_LINE_TYPES.includes(configured)) return configured
  const def = getLayerDefinition(curveType)
  if (def && LAYER_LINE_TYPES.includes(def.line_type)) return def.line_type
  return DEFAULT_LAYER_LINE_TYPES[curveType] ?? 'solid'
}

export function getLineTypeDasharray(lineType) {
  return LAYER_LINE_TYPE_DASHARRAYS[normalizeLineType(lineType)] ?? null
}

export function getCurveLabelPlaceholder(curveType) {
  const def = getLayerDefinition(curveType)
  if (!def) return DEFAULT_LAYER_PLACEHOLDERS[curveType] ?? 'Метка кривой'
  if (DEFAULT_LAYER_PLACEHOLDERS[curveType]) return DEFAULT_LAYER_PLACEHOLDERS[curveType]
  const prefix = def.prefix || ''
  const suffix = def.suffix || ''
  if (!prefix && !suffix) return 'Метка кривой'
  return `${prefix}значение${suffix ? ` ${suffix}` : ''}`
}

export function ensureCurvePrefix(label, curveType, layerSettings = null) {
  const prefix = getLayerPrefix(curveType, layerSettings)
  const text = String(label ?? '').trim()
  if (!prefix) return text
  if (!text) return prefix
  if (text.startsWith(prefix)) return text
  // Старые подписи мощности вида N=... переводим в Nу=...
  if (curveType === 'POWER' && /^N[yу]?=/.test(text)) {
    return `${prefix}${text.slice(text.indexOf('=') + 1)}`
  }
  // Значение без префикса (начинается с цифры/минуса) — дописываем префикс.
  if (/^[-+]?\d/.test(text)) return `${prefix}${text}`
  return text
}

export function ensureCurveLabel(label, curveType, layerSettings = null) {
  const prefix = getLayerPrefix(curveType, layerSettings)
  const suffix = getLayerSuffix(curveType, layerSettings)
  let text = ensureCurvePrefix(label, curveType, layerSettings)
  if (!suffix || !text || text === prefix) return text
  if (text.toLowerCase().endsWith(suffix.toLowerCase())) return text
  return `${text} ${suffix}`
}

const VALID_SCALES = ['log', 'linear']
const X_ORIENTATIONS = ['bottom', 'top']
const Y_ORIENTATIONS = ['left', 'right']
const LABEL_POSITIONS = ['start', 'middle', 'end']

function numOr(value, fallback) {
  const n = typeof value === 'string' ? parseFloat(value.replace(',', '.')) : Number(value)
  return Number.isFinite(n) ? n : fallback
}

function normalizeDomain(min, max, scaleType, fallbackMin, fallbackMax) {
  let a = numOr(min, fallbackMin)
  let b = numOr(max, fallbackMax)
  const isLog = scaleType === 'log'
  if (isLog) {
    // Логарифмическая шкала определена только на положительных значениях:
    // битые старые данные (min/max <= 0) подменяем безопасным положительным
    // диапазоном, чтобы график не схлопывался в вертикальную линию/NaN.
    if (!(Number.isFinite(a) && a > 0)) {
      a = Number.isFinite(fallbackMin) && fallbackMin > 0 ? fallbackMin : 0.01
    }
    if (!(Number.isFinite(b) && b > 0)) {
      b = Number.isFinite(fallbackMax) && fallbackMax > 0 ? fallbackMax : a * 10
    }
    if (!(a < b)) b = a * 10
    return [a, b]
  }
  if (!(Number.isFinite(a) && Number.isFinite(b) && a < b)) {
    a = Number.isFinite(fallbackMin) ? fallbackMin : 0
    b = Number.isFinite(fallbackMax) && fallbackMax > a ? fallbackMax : a + 1
  }
  return [a, b]
}

function normalizeScaleType(value, fallback = 'log') {
  return VALID_SCALES.includes(value) ? value : fallback
}

function layerFallbackShape(type) {
  const def = getLayerDefinition(type)
  if (def) {
    return {
      visible: true,
      locked: false,
      opacity: def.opacity,
      color: def.color,
      prefix: def.prefix,
      suffix: def.suffix,
      line_width: def.line_width,
      line_type: def.line_type,
      label_font_size: def.label_font_size,
      label_line_width: def.label_line_width,
    }
  }
  return {
    visible: true,
    locked: false,
    opacity: 1,
    color: DEFAULT_LAYER_COLORS[type] ?? '#374151',
    prefix: DEFAULT_LAYER_PREFIXES[type] ?? '',
    suffix: DEFAULT_LAYER_SUFFIXES[type] ?? '',
    line_width: DEFAULT_LAYER_LINE_WIDTHS[type] ?? 2,
    line_type: DEFAULT_LAYER_LINE_TYPES[type] ?? 'solid',
    label_font_size: DEFAULT_LAYER_LABEL_FONT_SIZES[type] ?? 10,
    label_line_width: DEFAULT_LAYER_LABEL_LINE_WIDTHS[type] ?? 0.75,
  }
}

export function defaultLayerSettings() {
  return defaultLayerSettingsFromRegistry()
}

export function normalizeLayerSettings(raw) {
  if (!raw || typeof raw !== 'object') return defaultLayerSettings()
  const rawLayers = raw.layers && typeof raw.layers === 'object' ? raw.layers : {}
  const rawOrder = Array.isArray(raw.order)
    ? raw.order.filter(t => typeof t === 'string' && t)
    : []
  const registryOrder = getLayerOrder()
  const loaded = isRuntimeLayersLoaded()
  const order = loaded
    ? [...new Set([
      ...rawOrder.filter(t => registryOrder.includes(t)),
      ...registryOrder.filter(t => !rawOrder.includes(t)),
    ])]
    : [...new Set([
      ...rawOrder,
      ...registryOrder.filter(t => !rawOrder.includes(t)),
      ...Object.keys(rawLayers).filter(t => !rawOrder.includes(t) && !registryOrder.includes(t)),
    ])]
  const layers = {}
  for (const type of order) {
    const base = layerFallbackShape(type)
    const src = rawLayers[type] && typeof rawLayers[type] === 'object' ? rawLayers[type] : {}
    layers[type] = {
      ...base,
      visible: src.visible !== false,
      locked: src.locked === true,
      opacity: Number.isFinite(Number(src.opacity))
        ? Math.max(0, Math.min(1, Number(src.opacity)))
        : base.opacity,
      color: typeof src.color === 'string' && src.color ? src.color : base.color,
      prefix: typeof src.prefix === 'string' ? src.prefix : base.prefix,
      suffix: typeof src.suffix === 'string' ? src.suffix : base.suffix,
      line_width: Number.isFinite(Number(src.line_width)) && Number(src.line_width) > 0
        ? Math.max(0.2, Math.min(24, Number(src.line_width)))
        : base.line_width,
      line_type: LAYER_LINE_TYPES.includes(src.line_type)
        ? src.line_type
        : base.line_type,
      label_font_size: Number.isFinite(Number(src.label_font_size)) && Number(src.label_font_size) > 0
        ? Math.max(5, Math.min(72, Number(src.label_font_size)))
        : base.label_font_size,
      label_line_width: Number.isFinite(Number(src.label_line_width)) && Number(src.label_line_width) > 0
        ? Math.max(0.1, Math.min(6, Number(src.label_line_width)))
        : base.label_line_width,
    }
  }
  return { order, layers }
}

export function defaultPrimaryAxes({
  xDomain = [0.3, 2],
  yDomain = [60, 1000],
  scaleType = 'log',
  xScaleType,
  yScaleType,
  xLabel = 'Q, тыс.м³/ч',
  yLabel = 'Pv, Па',
  xUnit = 'тыс.м³/ч',
  yUnit = 'Па',
} = {}) {
  const sx = normalizeScaleType(xScaleType ?? scaleType)
  const sy = normalizeScaleType(yScaleType ?? scaleType)
  const [xMin, xMax] = normalizeDomain(xDomain[0], xDomain[1], sx, 0.3, 2)
  const [yMin, yMax] = normalizeDomain(yDomain[0], yDomain[1], sy, 60, 1000)
  return {
    primary_x: 'x',
    primary_y: 'y',
    items: [
      {
        id: 'x', orientation: 'bottom', position: 0, label: xLabel, unit: xUnit,
        scale_type: sx, min: xMin, max: xMax, show_ticks: true, temperature: null,
      },
      {
        id: 'y', orientation: 'left', position: 0, label: yLabel, unit: yUnit,
        scale_type: sy, min: yMin, max: yMax, show_ticks: true, temperature: null,
      },
    ],
    layer_axes: Object.fromEntries(
      getLayerOrder().map(type => [type, { x_axis: 'x', y_axis: 'y' }]),
    ),
    style: { ...DEFAULT_AXIS_GRID_STYLE },
  }
}

export function normalizeAxes(raw, fallback = {}) {
  const base = defaultPrimaryAxes(fallback)
  const formulaVars = fallback?.formulaVars || fallback?.vars || {}
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items) || raw.items.length === 0) {
    return base
  }

  const usedIds = new Set()
  const items = []
  for (const item of raw.items) {
    if (!item || typeof item !== 'object') continue
    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : null
    if (!id || usedIds.has(id)) id = `axis_${items.length + 1}`
    while (usedIds.has(id)) id = `${id}_1`
    usedIds.add(id)

    const orientation = [...X_ORIENTATIONS, ...Y_ORIENTATIONS].includes(item.orientation)
      ? item.orientation
      : 'left'
    const isX = X_ORIENTATIONS.includes(orientation)
    const fallbackAxis = isX ? base.items[0] : base.items[1]
    const piecewiseRaw = item.piecewise && typeof item.piecewise === 'object' ? item.piecewise : null
    const wantsPiecewise = item.scale_type === 'piecewise' || Boolean(piecewiseRaw)
    let rawScaleType = normalizeScaleType(item.scale_type, fallbackAxis.scale_type)
    let min
    let max
    let piecewise = null
    if (wantsPiecewise && piecewiseRaw) {
      const lowScaleType = normalizeScaleType(piecewiseRaw.low_scale_type, 'linear')
      const highScaleType = normalizeScaleType(piecewiseRaw.high_scale_type, fallbackAxis.scale_type)
      const breakValue = Number(piecewiseRaw.break_value)
      const breakFraction = Number(piecewiseRaw.break_fraction)
      // Границы кусочной шкалы могут начинаться с 0 (нижний участок linear),
      // поэтому сначала нормализуем как linear, затем проверяем лог-участки.
      ;[min, max] = normalizeDomain(item.min, item.max, 'linear', fallbackAxis.min, fallbackAxis.max)
      const validLower = lowScaleType !== 'log' || (min > 0 && breakValue > 0)
      const validUpper = highScaleType !== 'log' || (breakValue > 0 && max > 0)
      if (
        Number.isFinite(breakValue) && Number.isFinite(breakFraction)
        && breakFraction > 0 && breakFraction < 1
        && breakValue > min && breakValue < max
        && validLower && validUpper
      ) {
        piecewise = {
          break_value: breakValue,
          break_fraction: breakFraction,
          low_scale_type: lowScaleType,
          high_scale_type: highScaleType,
        }
        rawScaleType = highScaleType
      } else {
        rawScaleType = highScaleType
        ;[min, max] = normalizeDomain(item.min, item.max, rawScaleType, fallbackAxis.min, fallbackAxis.max)
      }
    } else if (wantsPiecewise) {
      rawScaleType = normalizeScaleType(item.scale_type, fallbackAxis.scale_type)
      ;[min, max] = normalizeDomain(item.min, item.max, rawScaleType, fallbackAxis.min, fallbackAxis.max)
    } else {
      ;[min, max] = normalizeDomain(item.min, item.max, rawScaleType, fallbackAxis.min, fallbackAxis.max)
    }
    const scaleType = piecewise ? 'piecewise' : rawScaleType
    const derivedRaw = item.derived && typeof item.derived === 'object' ? item.derived : null
    let derived = null
    if (derivedRaw && typeof derivedRaw.formula === 'string' && derivedRaw.formula.trim()) {
      derived = {
        base_axis: typeof derivedRaw.base_axis === 'string' ? derivedRaw.base_axis : '',
        formula: derivedRaw.formula.trim(),
      }
    }
    const toNumberOrNull = (value) => {
      if (value === null || value === undefined || value === '') return null
      const n = Number(value)
      return Number.isFinite(n) ? n : null
    }
    const temperature = toNumberOrNull(item.temperature)
      ?? toNumberOrNull(derivedRaw?.params?.t)
    const stepValueRaw = toNumberOrNull(item.step_value)
    const labelOffsetRaw = toNumberOrNull(item.label_offset)
    const tickLabelMinRaw = toNumberOrNull(item.tick_label_min)
    const tickLabelMaxRaw = toNumberOrNull(item.tick_label_max)
    const normalizedItem = {
      id,
      orientation,
      position: Number.isFinite(Number(item.position)) ? Number(item.position) : 0,
      label: typeof item.label === 'string' ? item.label : fallbackAxis.label,
      unit: typeof item.unit === 'string' ? item.unit : fallbackAxis.unit,
      scale_type: scaleType,
      min,
      max,
      show_ticks: item.show_ticks !== false,
      // Положение подписи оси вдоль оси: начало / середина / конец (по умолчанию
      // как раньше — у конца/стрелки) + настраиваемый сдвиг в px.
      label_pos: LABEL_POSITIONS.includes(item.label_pos) ? item.label_pos : 'end',
      label_offset: labelOffsetRaw != null && Number.isFinite(labelOffsetRaw) ? labelOffsetRaw : 0,
      // Настраиваемый диапазон значений, для которых показываются числовые
      // подписи шкалы (null/undefined — авто: для двух разнесённых Y-осей
      // левая подписывает нижнюю половину, правая — верхнюю).
      tick_label_min: tickLabelMinRaw != null && Number.isFinite(tickLabelMinRaw) ? tickLabelMinRaw : null,
      tick_label_max: tickLabelMaxRaw != null && Number.isFinite(tickLabelMaxRaw) ? tickLabelMaxRaw : null,
      temperature,
      color: typeof item.color === 'string' ? item.color : undefined,
    }
    if (derived) normalizedItem.derived = derived
    if (piecewise) normalizedItem.piecewise = piecewise
    if (!piecewise && stepValueRaw != null && stepValueRaw > 0) {
      normalizedItem.step_value = stepValueRaw
    }
    const pxPerUnit = Number(item.px_per_unit)
    if (!derived && Number.isFinite(pxPerUnit) && pxPerUnit > 0) {
      normalizedItem.px_per_unit = pxPerUnit
    }
    items.push(normalizedItem)
  }

  // Гарантируем наличие базовых X и Y осей.
  if (!items.some(a => X_ORIENTATIONS.includes(a.orientation))) {
    items.push(base.items[0])
    usedIds.add('x')
  }
  if (!items.some(a => Y_ORIENTATIONS.includes(a.orientation))) {
    items.push(base.items[1])
    usedIds.add('y')
  }

  let primaryX = raw.primary_x
  if (!items.some(a => a.id === primaryX && X_ORIENTATIONS.includes(a.orientation))) {
    primaryX = items.find(a => X_ORIENTATIONS.includes(a.orientation)).id
  }
  let primaryY = raw.primary_y
  if (!items.some(a => a.id === primaryY && Y_ORIENTATIONS.includes(a.orientation))) {
    primaryY = items.find(a => a.orientation === 'left' || a.orientation === 'right').id
  }

  // Производная ось считается только от первичной оси того же направления;
  // у первичной оси пересчёта быть не может.
  for (const axis of items) {
    if (!axis.derived) continue
    const isX = X_ORIENTATIONS.includes(axis.orientation)
    const baseId = isX ? primaryX : primaryY
    const baseAxis = items.find(a => a.id === baseId)
    if (axis.id === baseId || !baseAxis || baseAxis.derived) {
      delete axis.derived
      continue
    }
    axis.derived.base_axis = baseId
    const derivedScaleType = baseAxis.scale_type === 'piecewise'
      ? (baseAxis.piecewise?.high_scale_type ?? 'log')
      : baseAxis.scale_type
    // Проверяем пересчёт до подмены типа шкалы: при ошибке (в т.ч. min<=0
    // у лог-оси) отбрасываем derived и оставляем собственную безопасную шкалу.
    const transform = createDerivedTransform({ ...axis, scale_type: derivedScaleType }, baseAxis, formulaVars)
    if (transform && !transform.error) {
      axis.scale_type = derivedScaleType
      axis.min = transform.min
      axis.max = transform.max
    } else {
      delete axis.derived
    }
  }

  // Слои привязываются только к независимым осям (производные — только шкалы).
  const xIds = items.filter(a => X_ORIENTATIONS.includes(a.orientation) && !a.derived).map(a => a.id)
  const yIds = items.filter(a => Y_ORIENTATIONS.includes(a.orientation) && !a.derived).map(a => a.id)
  const layerAxesRaw = raw.layer_axes && typeof raw.layer_axes === 'object' ? raw.layer_axes : {}
  const layerCodes = isRuntimeLayersLoaded()
    ? getLayerOrder()
    : [...new Set([...getLayerOrder(), ...Object.keys(layerAxesRaw)])]
  const layer_axes = {}
  for (const type of layerCodes) {
    const src = layerAxesRaw[type] && typeof layerAxesRaw[type] === 'object' ? layerAxesRaw[type] : {}
    layer_axes[type] = {
      x_axis: xIds.includes(src.x_axis) ? src.x_axis : primaryX,
      y_axis: yIds.includes(src.y_axis) ? src.y_axis : primaryY,
    }
  }

  return {
    primary_x: primaryX,
    primary_y: primaryY,
    items,
    layer_axes,
    style: normalizeAxisGridStyle(raw.style ?? base.style),
  }
}

export function isCurveLabelPlacement(annotation) {
  return annotation?.kind === 'curve_label'
}

export function normalizeAnnotations(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(a => a && typeof a === 'object')
    .map((a, i) => {
      const kind = typeof a.kind === 'string' ? a.kind : null
      const hasAnchorObject = Boolean(a.anchor && typeof a.anchor === 'object')
      const rawAnchorX = hasAnchorObject ? numOr(a.anchor.x, NaN) : NaN
      const rawAnchorY = hasAnchorObject ? numOr(a.anchor.y, NaN) : NaN
      const hasAnchor = Number.isFinite(rawAnchorX) && Number.isFinite(rawAnchorY)
      const labelX = numOr(a.label?.x, hasAnchor ? rawAnchorX : 0)
      const labelY = numOr(a.label?.y, hasAnchor ? rawAnchorY : 0)
      return {
        id: typeof a.id === 'string' && a.id ? a.id : `ann_${i}_${Date.now()}`,
        kind,
        text: typeof a.text === 'string' ? a.text : '',
        curve_id: a.curve_id ?? null,
        point_index: Number.isInteger(a.point_index) ? a.point_index : null,
        // У служебной записи позиции метки кривой якорь может отсутствовать:
        // тогда он продолжает вычисляться по самой кривой.
        anchor: kind === 'curve_label'
          ? (hasAnchor ? { x: rawAnchorX, y: rawAnchorY } : null)
          : {
            x: hasAnchor ? rawAnchorX : labelX,
            y: hasAnchor ? rawAnchorY : labelY,
          },
        label: { x: labelX, y: labelY },
        color: typeof a.color === 'string' && a.color ? a.color : '#111827',
        font_size: Number.isFinite(Number(a.font_size)) ? Number(a.font_size) : 11,
        show_leader: a.show_leader !== false,
        layer_type: typeof a.layer_type === 'string' ? a.layer_type : null,
        // Старые записи без флага считаем ручными: так автораскладка не
        // сдвинет то, что пользователь уже расставил вручную.
        manual: typeof a.manual === 'boolean' ? a.manual : true,
      }
    })
}

function pixelToDataRaw(px, refs, scaleType) {
  const [r1, r2] = refs
  if (!r1 || !r2 || r1.px === r2.px) return null
  const t = (px - r1.px) / (r2.px - r1.px)
  if (scaleType === 'log') {
    if (r1.value <= 0 || r2.value <= 0) return null
    const v = 10 ** (Math.log10(r1.value) + t * (Math.log10(r2.value) - Math.log10(r1.value)))
    return Number.isFinite(v) ? v : null
  }
  const v = r1.value + t * (r2.value - r1.value)
  return Number.isFinite(v) ? v : null
}

function midValue(a, b, scaleType) {
  if (scaleType === 'log' && a > 0 && b > 0) return Math.sqrt(a * b)
  return (a + b) / 2
}

function normalizePlotPx(rawPlot, imageWidth, imageHeight, fallback) {
  const src = rawPlot && typeof rawPlot === 'object' ? rawPlot : null
  let left = numOr(src?.left, fallback.left)
  let right = numOr(src?.right, fallback.right)
  let top = numOr(src?.top, fallback.top)
  let bottom = numOr(src?.bottom, fallback.bottom)
  left = Math.max(0, Math.min(imageWidth, left))
  right = Math.max(0, Math.min(imageWidth, right))
  top = Math.max(0, Math.min(imageHeight, top))
  bottom = Math.max(0, Math.min(imageHeight, bottom))
  if (!(left < right)) { left = fallback.left; right = fallback.right }
  if (!(top < bottom)) { top = fallback.top; bottom = fallback.bottom }
  return { left, right, top, bottom }
}

function pixelToDataAxis(px, axis) {
  if (!axis) return null
  if (axis.scale_type === 'piecewise' && Array.isArray(axis.segments) && axis.segments.length === 2) {
    const low = axis.segments[0]
    const breakPx = low.refs[1].px
    const lowStartPx = low.refs[0].px
    const useLow = breakPx >= lowStartPx ? px <= breakPx : px >= breakPx
    const seg = useLow ? low : axis.segments[1]
    return pixelToDataRaw(px, seg.refs, seg.scale_type)
  }
  return pixelToDataRaw(px, axis.refs, axis.scale_type)
}

function parsePiecewiseAxis(rawAxis, axisName, plot) {
  const lower = numOr(rawAxis.lower_value, NaN)
  const breakValue = numOr(rawAxis.break_value, NaN)
  const breakPx = numOr(rawAxis.break_px, NaN)
  const next = numOr(rawAxis.next_value, NaN)
  const nextPx = numOr(rawAxis.next_px, NaN)
  if ([lower, breakValue, breakPx, next, nextPx].some(v => !Number.isFinite(v))) return null
  if (!(lower < breakValue && breakValue < next)) return null
  const lowType = normalizeScaleType(rawAxis.low_scale_type, 'linear')
  const highType = normalizeScaleType(rawAxis.high_scale_type, 'log')
  if (lowType === 'log' && (lower <= 0 || breakValue <= 0)) return null
  if (highType === 'log' && (breakValue <= 0 || next <= 0)) return null
  const isX = axisName === 'x'
  if (isX) {
    if (!(plot.left < breakPx && breakPx < nextPx && nextPx < plot.right)) return null
  } else if (!(plot.top < nextPx && nextPx < breakPx && breakPx < plot.bottom)) {
    return null
  }
  const lowRefs = isX
    ? [
      { px: plot.left, value: lower },
      { px: breakPx, value: breakValue },
    ]
    : [
      { px: plot.bottom, value: lower },
      { px: breakPx, value: breakValue },
    ]
  const highRefs = [
    { px: breakPx, value: breakValue },
    { px: nextPx, value: next },
  ]
  return {
    scale_type: 'piecewise',
    lower_value: lower,
    break_value: breakValue,
    break_px: breakPx,
    next_value: next,
    next_px: nextPx,
    low_scale_type: lowType,
    high_scale_type: highType,
    segments: [
      { scale_type: lowType, refs: lowRefs },
      { scale_type: highType, refs: highRefs },
    ],
  }
}

function parseManualAxis(rawAxis, axisName, plot) {
  const scaleType = normalizeScaleType(rawAxis.scale_type, 'log')
  const lower = numOr(rawAxis.lower_value, NaN)
  const upper = numOr(rawAxis.upper_value, NaN)
  const step = numOr(rawAxis.step_value, NaN)
  if (!Number.isFinite(lower) || !Number.isFinite(upper) || !Number.isFinite(step)) return null
  if (!(lower < upper) || !(step > 0)) return null
  if (scaleType === 'log' && (lower <= 0 || upper <= 0 || step <= 1)) return null
  const refs = axisName === 'x'
    ? [
      { px: plot.left, value: lower },
      { px: plot.right, value: upper },
    ]
    : [
      { px: plot.top, value: upper },
      { px: plot.bottom, value: lower },
    ]
  return {
    manual: true,
    scale_type: scaleType,
    lower_value: lower,
    upper_value: upper,
    step_value: step,
    refs,
  }
}

function parseV2Axis(rawAxis, axisName, plot, fallbackScale = 'log') {
  if (!rawAxis || typeof rawAxis !== 'object') return null
  if (rawAxis.manual) return parseManualAxis(rawAxis, axisName, plot)
  if (rawAxis.scale_type === 'piecewise') return parsePiecewiseAxis(rawAxis, axisName, plot)
  const scaleType = normalizeScaleType(rawAxis.scale_type, fallbackScale)
  let lower = numOr(rawAxis.lower_value, NaN)
  let next = numOr(rawAxis.next_value, NaN)
  const nextPx = numOr(rawAxis.next_px, NaN)
  if (!Number.isFinite(lower) || !Number.isFinite(next) || !Number.isFinite(nextPx)) return null
  if (lower === next) return null
  if (lower > next) {
    const tmp = lower
    lower = next
    next = tmp
  }
  if (scaleType === 'log' && (lower <= 0 || next <= 0)) return null
  if (axisName === 'x') {
    if (!(nextPx > plot.left && nextPx < plot.right)) return null
    return {
      scale_type: scaleType,
      lower_value: lower,
      next_value: next,
      next_px: nextPx,
      refs: [
        { px: plot.left, value: lower },
        { px: nextPx, value: next },
      ],
    }
  }
  if (!(nextPx > plot.top && nextPx < plot.bottom)) return null
  return {
    scale_type: scaleType,
    lower_value: lower,
    next_value: next,
    next_px: nextPx,
    refs: [
      { px: nextPx, value: next },
      { px: plot.bottom, value: lower },
    ],
  }
}

function parseLegacyAxis(rawAxis, isY, fallbackScale = 'log') {
  if (!rawAxis || typeof rawAxis !== 'object') return null
  const scaleType = normalizeScaleType(rawAxis.scale_type, fallbackScale)
  const refsRaw = Array.isArray(rawAxis.refs) ? rawAxis.refs : []
  const refs = refsRaw
    .filter(r => r && Number.isFinite(Number(r.px)) && Number.isFinite(Number(r.value)))
    .map(r => ({ px: Number(r.px), value: Number(r.value) }))
    .sort((a, b) => a.px - b.px)
  if (refs.length < 2) return null
  if (refs[0].px === refs[1].px || refs[0].value === refs[1].value) return null
  if (scaleType === 'log' && (refs[0].value <= 0 || refs[1].value <= 0)) return null
  // Ось X растёт слева направо, ось Y — сверху вниз убывает.
  if (isY) {
    if (refs[0].value < refs[1].value) {
      const tmp = refs[0].value
      refs[0] = { ...refs[0], value: refs[1].value }
      refs[1] = { ...refs[1], value: tmp }
    }
  } else if (refs[0].value > refs[1].value) {
    const tmp = refs[0].value
    refs[0] = { ...refs[0], value: refs[1].value }
    refs[1] = { ...refs[1], value: tmp }
  }
  return { scale_type: scaleType, refs: [refs[0], refs[1]] }
}

export function normalizeCalibration(raw) {
  if (!raw || typeof raw !== 'object') return null
  const imageWidth = numOr(raw.image_width, 0)
  const imageHeight = numOr(raw.image_height, 0)
  if (!(imageWidth > 0 && imageHeight > 0)) return null

  const isV2 = raw.version === 2
    || (raw.x && typeof raw.x === 'object' && Number.isFinite(Number(raw.x.lower_value)))
  if (isV2) {
    const fullFallback = { left: 0, right: imageWidth, top: 0, bottom: imageHeight }
    const plot_px = normalizePlotPx(raw.plot_px, imageWidth, imageHeight, fullFallback)
    const x = parseV2Axis(raw.x, 'x', plot_px)
    const y = parseV2Axis(raw.y, 'y', plot_px)
    if (!x || !y) return null
    const xMax = pixelToDataAxis(plot_px.right, x)
    const yMax = pixelToDataAxis(plot_px.top, y)
    if (!Number.isFinite(xMax) || !Number.isFinite(yMax) || xMax <= x.lower_value || yMax <= y.lower_value) {
      return null
    }
    return {
      version: 2,
      image_width: imageWidth,
      image_height: imageHeight,
      x,
      y,
      plot_px,
      rotation: numOr(raw.rotation, 0),
    }
  }

  // Legacy v1 (две опорные точки): переводим в v2, сохраняя прежнее отображение.
  const legacyX = parseLegacyAxis(raw.x, false)
  const legacyY = parseLegacyAxis(raw.y, true)
  if (!legacyX || !legacyY) return null
  const refBounds = {
    left: Math.min(legacyX.refs[0].px, legacyX.refs[1].px),
    right: Math.max(legacyX.refs[0].px, legacyX.refs[1].px),
    top: Math.min(legacyY.refs[0].px, legacyY.refs[1].px),
    bottom: Math.max(legacyY.refs[0].px, legacyY.refs[1].px),
  }
  const plot_px = normalizePlotPx(raw.plot_px, imageWidth, imageHeight, refBounds)

  const xLower = pixelToDataRaw(plot_px.left, legacyX.refs, legacyX.scale_type)
  const xNextPx = (plot_px.left + plot_px.right) / 2
  const xNext = pixelToDataRaw(xNextPx, legacyX.refs, legacyX.scale_type)
  const yLower = pixelToDataRaw(plot_px.bottom, legacyY.refs, legacyY.scale_type)
  const yNextPx = (plot_px.top + plot_px.bottom) / 2
  const yNext = pixelToDataRaw(yNextPx, legacyY.refs, legacyY.scale_type)
  if ([xLower, xNext, yLower, yNext].some(v => !Number.isFinite(v))) return null
  return normalizeCalibration({
    version: 2,
    image_width: imageWidth,
    image_height: imageHeight,
    plot_px,
    x: {
      scale_type: legacyX.scale_type,
      lower_value: xLower,
      next_value: xNext,
      next_px: xNextPx,
    },
    y: {
      scale_type: legacyY.scale_type,
      lower_value: yLower,
      next_value: yNext,
      next_px: yNextPx,
    },
    rotation: numOr(raw.rotation, 0),
  })
}

export function createDefaultCalibration(imageWidth, imageHeight, axes) {
  if (!(imageWidth > 0 && imageHeight > 0)) return null
  const xAxis = axes?.items?.find(a => a.id === axes.primary_x)
    ?? axes?.items?.find(a => a.orientation === 'bottom' || a.orientation === 'top')
  const yAxis = axes?.items?.find(a => a.id === axes.primary_y)
    ?? axes?.items?.find(a => a.orientation === 'left' || a.orientation === 'right')
  if (!xAxis || !yAxis) return null

  const lower = 0
  const right = imageWidth
  const top = 0
  const bottom = imageHeight
  const buildAxis = (axis, isX) => {
    const size = isX ? imageWidth : imageHeight
    const min = axis.min
    const max = axis.max
    if (axis.scale_type === 'piecewise' && axis.piecewise) {
      const fraction = Number(axis.piecewise.break_fraction)
      const breakValue = Number(axis.piecewise.break_value)
      if (fraction > 0 && fraction < 1 && breakValue > min && breakValue < max) {
        const breakPx = isX ? fraction * size : size * (1 - fraction)
        const nextPx = isX ? (breakPx + size) / 2 : breakPx / 2
        const highType = axis.piecewise.high_scale_type === 'log' ? 'log' : 'linear'
        return {
          scale_type: 'piecewise',
          lower_value: min,
          break_value: breakValue,
          break_px: breakPx,
          next_value: midValue(breakValue, max, highType),
          next_px: nextPx,
          low_scale_type: axis.piecewise.low_scale_type === 'log' ? 'log' : 'linear',
          high_scale_type: highType,
        }
      }
    }
    const scaleType = axis.scale_type === 'log' ? 'log' : 'linear'
    const step = Number(axis.step_value)
    if (Number.isFinite(step) && step > 0 && !(scaleType === 'log' && step <= 1)) {
      return {
        manual: true,
        scale_type: scaleType,
        lower_value: min,
        upper_value: max,
        step_value: step,
      }
    }
    return {
      scale_type: scaleType,
      lower_value: min,
      next_value: midValue(min, max, scaleType),
      next_px: size / 2,
    }
  }
  return normalizeCalibration({
    version: 2,
    image_width: imageWidth,
    image_height: imageHeight,
    plot_px: { left: lower, right, top, bottom },
    x: buildAxis(xAxis, true),
    y: buildAxis(yAxis, false),
    rotation: 0,
  })
}

export function formatCurveLabel(curve) {
  if (!curve) return 'Подпись'
  if (curve.label) return curve.label
  if (curve.param_value != null) {
    const value = String(curve.param_value).replace('.', ',')
    const def = getLayerDefinition(curve.curve_type)
    if (def && (def.prefix || def.suffix)) {
      const unit = curve.param_unit || def.suffix || ''
      return `${def.prefix || ''}${value}${unit ? ` ${unit}` : ''}`
    }
  }
  return curve.curve_type || 'Подпись'
}

export function normalizeBackgroundUrl(value) {
  if (!value) return null
  const raw = typeof value === 'string'
    ? value
    : (typeof value === 'object' && typeof value.url === 'string' ? value.url : null)
  if (!raw) return null
  // DRF может вернуть абсолютный URL (http://localhost:8000/media/...) — для
  // dev-прокси и запросов пикселей удобнее хранить относительный путь.
  try {
    const base = typeof window !== 'undefined' && window.location
      ? window.location.origin
      : 'http://localhost'
    const parsed = new URL(raw, base)
    if (parsed.pathname.startsWith('/media/')) return `${parsed.pathname}${parsed.search}`
    return raw
  } catch {
    return raw
  }
}
