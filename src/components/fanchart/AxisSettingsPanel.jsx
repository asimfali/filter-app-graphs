/* eslint-disable react/prop-types */
import { useState, useEffect, useMemo } from 'react'
import { X_UNITS, Y_UNITS } from '../../pages/fanchart/constants'
import {
  normalizeAxes,
} from '../../pages/fanchart/chartConfig'
import { getLayerLabel, getLayerOrder } from '../../pages/fanchart/layerRegistry'
import { axisScaleSpan, getPrimaryAxes, isXAxis, isYAxis, formatTick } from '../../pages/fanchart/chartMath'
import { createDerivedTransform } from '../../pages/fanchart/axisTransform'
import Field from './Field'
import ExactNumberInput from '../common/ExactNumberInput'
import ConfirmModal from '../common/ConfirmModal'
import Modal from '../common/Modal'
import { parseLocaleNumber } from '../../utils/localeNumber'

const EMPTY_FORMULA_VARS = {}

const APPLY_ALL_OPTIONS = [
  { key: 'axesStyle', label: 'Оформление осей (цвета, толщины, шрифты, тики, подписи)' },
  { key: 'xAxes', label: 'Доп. оси и формулы пересчёта X' },
  { key: 'yAxes', label: 'Доп. оси и формулы пересчёта Y' },
  { key: 'layerAxes', label: 'Привязка слоёв к осям' },
  { key: 'layerStyles', label: 'Оформление слоёв (цвета, толщины, линии, шрифты)' },
  { key: 'annotationStyles', label: 'Оформление выносок' },
  { key: 'scales', label: 'Масштабы (соотношение X:Y и общий масштаб)' },
]

function axisLabel(axis) {
  if (!axis) return ''
  return axis.label || axis.id
}

// Отображаемое значение = сохранённое * display_factor / x_scale_factor
// (см. help_text полей FanChart: display — в каких единицах показывать,
// x_scale_factor — в каких единицах хранятся данные).
function displayScaleRatio(displayFactor, scaleFactor) {
  const d = Number(displayFactor)
  const s = Number(scaleFactor)
  return Number.isFinite(d) && d > 0 && Number.isFinite(s) && s > 0 ? d / s : 1
}

function chartDisplayDomains(chart) {
  const xRatio = displayScaleRatio(chart?.display_factor_x, chart?.x_scale_factor)
  const yRatio = displayScaleRatio(chart?.display_factor_y, chart?.y_scale_factor)
  return {
    xRatio,
    yRatio,
    xDomain: Array.isArray(chart?.xDomain)
      ? chart.xDomain
      : [(chart?.x_min ?? 0.3) * xRatio, (chart?.x_max ?? 2) * xRatio],
    yDomain: Array.isArray(chart?.yDomain)
      ? chart.yDomain
      : [(chart?.y_min ?? 60) * yRatio, (chart?.y_max ?? 1000) * yRatio],
  }
}

function formatOverallPercent(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return '100'
  return String(Number(n.toFixed(2)))
}

// Текущий общий масштаб в процентах от «вписать в экран» при текущем
// соотношении pxX/pxY. 100% — график целиком помещается в доступной области.
function overallPercentFromPlot(primary, plotScale) {
  const pxX = Number(plotScale?.x)
  const pxY = Number(plotScale?.y)
  const availW = Number(plotScale?.availW)
  const availH = Number(plotScale?.availH)
  if (!(pxX > 0 && pxY > 0 && availW > 0 && availH > 0)) return 100
  const spanX = axisScaleSpan(primary?.xAxis)
  const spanY = axisScaleSpan(primary?.yAxis)
  if (!(spanX > 0 && spanY > 0)) return 100
  const ratio = pxX / pxY
  const fitY = Math.min(availW / (spanX * ratio), availH / spanY)
  if (!(fitY > 0)) return 100
  return (pxY / fitY) * 100
}

function formatScaleRatio(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return ''
  return String(Number(n.toFixed(6)))
}

function effectiveScaleRatio(primaryAxes, chart) {
  const pxX = Number(primaryAxes?.xAxis?.px_per_unit)
  const pxY = Number(primaryAxes?.yAxis?.px_per_unit)
  if (pxX > 0 && pxY > 0) return formatScaleRatio(pxX / pxY)
  return formatScaleRatio(chart?.scale_ratio)
}

export default function AxisSettingsPanel({
  chart, axes, layerSettings, onApply, onApplyAll, applyAllCount = null, plotScale = null,
  formulaVars = EMPTY_FORMULA_VARS,
}) {
  const displayDomains = useMemo(() => chartDisplayDomains(chart), [chart])
  const resolvedAxesProp = useMemo(() => normalizeAxes(
    axes?.items?.length ? axes : chart?.axes,
    {
      xDomain: displayDomains.xDomain,
      yDomain: displayDomains.yDomain,
      scaleType: chart?.scale_type ?? chart?.scaleType ?? 'log',
      xLabel: chart?.x_label,
      yLabel: chart?.y_label,
      formulaVars,
    },
  ), [axes, chart, displayDomains, formulaVars])

  const primary = useMemo(() => getPrimaryAxes(resolvedAxesProp), [resolvedAxesProp])
  const boundsFromPrimary = (prim = primary, domains = displayDomains) => ({
    xMin: String(prim.xAxis?.min ?? domains.xDomain[0] ?? 0.3),
    xMax: String(prim.xAxis?.max ?? domains.xDomain[1] ?? 2),
    yMin: String(prim.yAxis?.min ?? domains.yDomain[0] ?? 60),
    yMax: String(prim.yAxis?.max ?? domains.yDomain[1] ?? 1000),
  })
  const [axesConfig, setAxesConfig] = useState(resolvedAxesProp)
  const [axesError, setAxesError] = useState(null)
  const [pendingApplyAll, setPendingApplyAll] = useState(null)
  const [applyAllOptions, setApplyAllOptions] = useState(() => (
    Object.fromEntries(APPLY_ALL_OPTIONS.map(item => [item.key, true]))
  ))

  const [form, setForm] = useState(() => ({
    ...boundsFromPrimary(),
    xScaleType: primary.xAxis?.scale_type ?? chart.scale_type ?? chart.scaleType ?? 'log',
    yScaleType: primary.yAxis?.scale_type ?? chart.scale_type ?? chart.scaleType ?? 'log',
    scaleRatio: effectiveScaleRatio(primary, chart),
    overallScale: formatOverallPercent(overallPercentFromPlot(primary, plotScale)),
    xLabel: chart.x_label ?? primary.xAxis?.label ?? 'Q, тыс.м³/ч',
    yLabel: chart.y_label ?? primary.yAxis?.label ?? 'Pv, Па',
    xScaleFactor: chart.x_scale_factor ?? 1.0,
    yScaleFactor: chart.y_scale_factor ?? 1.0,
    displayFactorX: chart.display_factor_x ?? 1.0,
    displayFactorY: chart.display_factor_y ?? 1.0,
    axisWidth: String(resolvedAxesProp.style?.axis_line_width ?? 1),
    gridMajorWidth: String(resolvedAxesProp.style?.grid_major_width ?? 1),
    gridMinorWidth: String(resolvedAxesProp.style?.grid_minor_width ?? 0.5),
    arrowLength: String(resolvedAxesProp.style?.axis_arrow_length ?? 8),
    arrowWidth: String(resolvedAxesProp.style?.axis_arrow_width ?? 7),
    axisLabelFont: String(resolvedAxesProp.style?.axis_label_font_size ?? 12),
    axisTickFont: String(resolvedAxesProp.style?.axis_tick_font_size ?? 10),
  }))

  // Синхронизируем если снаружи поменяли chart
  useEffect(() => {
    setForm({
      ...boundsFromPrimary(),
      xScaleType: primary.xAxis?.scale_type ?? chart.scale_type ?? chart.scaleType ?? 'log',
      yScaleType: primary.yAxis?.scale_type ?? chart.scale_type ?? chart.scaleType ?? 'log',
      scaleRatio: effectiveScaleRatio(primary, chart),
      overallScale: formatOverallPercent(overallPercentFromPlot(primary, plotScale)),
      xLabel: chart.x_label ?? primary.xAxis?.label ?? 'Q, тыс.м³/ч',
      yLabel: chart.y_label ?? primary.yAxis?.label ?? 'Pv, Па',
      xScaleFactor: chart.x_scale_factor ?? 1.0,
      yScaleFactor: chart.y_scale_factor ?? 1.0,
      displayFactorX: chart.display_factor_x ?? 1.0,
      displayFactorY: chart.display_factor_y ?? 1.0,
      axisWidth: String(resolvedAxesProp.style?.axis_line_width ?? 1),
      gridMajorWidth: String(resolvedAxesProp.style?.grid_major_width ?? 1),
      gridMinorWidth: String(resolvedAxesProp.style?.grid_minor_width ?? 0.5),
      arrowLength: String(resolvedAxesProp.style?.axis_arrow_length ?? 8),
      arrowWidth: String(resolvedAxesProp.style?.axis_arrow_width ?? 7),
      axisLabelFont: String(resolvedAxesProp.style?.axis_label_font_size ?? 12),
      axisTickFont: String(resolvedAxesProp.style?.axis_tick_font_size ?? 10),
    })
    setAxesConfig(resolvedAxesProp)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart.id, chart.x_scale_factor, chart.y_scale_factor,
    chart.x_label, chart.y_label,
    chart.display_factor_x, chart.display_factor_y,
    chart.scale_type, chart.x_min, chart.x_max, chart.y_min, chart.y_max,
    axes?.items?.length, resolvedAxesProp,
    plotScale?.x, plotScale?.y, plotScale?.availW, plotScale?.availH])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const updateAxis = (id, patch) => {
    setAxesConfig(prev => ({
      ...prev,
      items: prev.items.map(a => (a.id === id ? { ...a, ...patch } : a)),
    }))
  }

  const setAxisScaleType = (id, scaleType) => {
    setAxesConfig(prev => {
      const target = prev.items.find(a => a.id === id)
      const resetPrimaryScales = target?.scale_type !== scaleType
        && (id === prev.primary_x || id === prev.primary_y)
      return {
        ...prev,
        items: prev.items.map(a => {
          const base = resetPrimaryScales && (a.id === prev.primary_x || a.id === prev.primary_y)
            ? (() => {
              const rest = { ...a }
              delete rest.px_per_unit
              return rest
            })()
            : a
          if (base.id !== id) return base
          if (scaleType !== 'piecewise') {
            const next = { ...base, scale_type: scaleType }
            delete next.piecewise
            if (base.scale_type !== scaleType) delete next.px_per_unit
            return next
          }
          if (base.piecewise) return { ...base, scale_type: 'piecewise' }
          const min = Number(base.min)
          const max = Number(base.max)
          const mid = Number.isFinite(min) && Number.isFinite(max) && min < max
            ? (scaleType === 'log' && min > 0 && max > 0 ? Math.sqrt(min * max) : (min + max) / 2)
            : max
          const next = {
            ...base,
            scale_type: 'piecewise',
            piecewise: {
              break_value: mid,
              break_fraction: 0.25,
              low_scale_type: 'linear',
              high_scale_type: 'log',
            },
          }
          delete next.step_value
          delete next.px_per_unit
          return next
        }),
      }
    })
  }

  const updatePiecewise = (id, patch) => {
    setAxesConfig(prev => ({
      ...prev,
      items: prev.items.map(a => {
        if (a.id !== id || !a.piecewise) return a
        return { ...a, piecewise: { ...a.piecewise, ...patch } }
      }),
    }))
  }

  const setAxisDerived = (id, enabled) => {
    setAxesConfig(prev => ({
      ...prev,
      items: prev.items.map(a => {
        if (a.id !== id) return a
        if (!enabled) {
          const baseAxis = prev.items.find(x => x.id === a.derived?.base_axis)
          const transform = a.derived && baseAxis
            ? createDerivedTransform(a, baseAxis, formulaVars)
            : null
          const rest = { ...a }
          delete rest.derived
          return transform && !transform.error
            ? { ...rest, min: transform.min, max: transform.max }
            : rest
        }
        const baseId = isXAxis(a) ? prev.primary_x : prev.primary_y
        const baseAxis = prev.items.find(x => x.id === baseId)
        const next = {
          ...a,
          scale_type: baseAxis?.scale_type === 'piecewise'
            ? (baseAxis.piecewise?.high_scale_type ?? 'log')
            : (baseAxis?.scale_type ?? a.scale_type),
          temperature: baseAxis?.temperature ?? a.temperature ?? null,
          derived: {
            base_axis: baseId,
            formula: 'x',
          },
        }
        delete next.piecewise
        delete next.step_value
        return next
      }),
    }))
  }

  const updateDerived = (id, patch) => {
    setAxesConfig(prev => ({
      ...prev,
      items: prev.items.map(a => {
        if (a.id !== id || !a.derived) return a
        return {
          ...a,
          derived: { ...a.derived, ...patch },
        }
      }),
    }))
  }

  const validateDerivedAxes = (nextAxes) => {
    for (const axis of nextAxes.items) {
      if (!axis.derived) continue
      const baseAxis = nextAxes.items.find(a => a.id === axis.derived.base_axis)
      if (!baseAxis) return `Ось «${axis.label || axis.id}»: не найдена основная ось`
      const derivedScaleType = baseAxis.scale_type === 'piecewise'
        ? (baseAxis.piecewise?.high_scale_type ?? 'log')
        : baseAxis.scale_type
      const transform = createDerivedTransform(
        { ...axis, scale_type: derivedScaleType },
        baseAxis,
        formulaVars,
      )
      if (!transform || transform.error) {
        return transform?.error || `Ошибка пересчёта оси «${axis.label || axis.id}»`
      }
    }
    return null
  }

  const removeAxis = (id) => {
    setAxesConfig(prev => {
      if (id === prev.primary_x || id === prev.primary_y) return prev
      const remaining = prev.items.filter(a => a.id !== id)
      if (!remaining.some(isXAxis) || !remaining.some(isYAxis)) return prev
      const primaryX = id === prev.primary_x
        ? remaining.find(isXAxis).id
        : prev.primary_x
      const primaryY = id === prev.primary_y
        ? remaining.find(isYAxis).id
        : prev.primary_y
      const layer_axes = Object.fromEntries(
        Object.entries(prev.layer_axes ?? {}).map(([layer, pair]) => [layer, {
          x_axis: pair.x_axis === id ? primaryX : pair.x_axis,
          y_axis: pair.y_axis === id ? primaryY : pair.y_axis,
        }]),
      )
      return { ...prev, primary_x: primaryX, primary_y: primaryY, items: remaining, layer_axes }
    })
  }

  const addAxis = (kind) => {
    setAxesConfig(prev => {
      const existing = prev.items.filter(a => (kind === 'x' ? isXAxis(a) : isYAxis(a)))
      const idx = existing.length + 1
      const primaryAxis = kind === 'x'
        ? prev.items.find(a => a.id === prev.primary_x)
        : prev.items.find(a => a.id === prev.primary_y)
      const newAxis = {
        id: `${kind}_${idx}_${Date.now().toString(36).slice(-4)}`,
        orientation: kind === 'x' ? 'bottom' : 'left',
        position: idx,
        label: kind === 'x' ? 'Доп. ось X' : 'Доп. ось Y',
        unit: primaryAxis?.unit ?? '',
        scale_type: primaryAxis?.scale_type ?? 'log',
        min: kind === 'x' ? primaryAxis?.min ?? 0.3 : primaryAxis?.min ?? 60,
        max: kind === 'x' ? primaryAxis?.max ?? 2 : primaryAxis?.max ?? 1000,
        show_ticks: true,
        temperature: null,
      }
      return { ...prev, items: [...prev.items, newAxis] }
    })
  }

  const setLayerAxis = (layerType, field, axisId) => {
    setAxesConfig(prev => ({
      ...prev,
      layer_axes: {
        ...(prev.layer_axes ?? {}),
        [layerType]: {
          ...(prev.layer_axes?.[layerType] ?? { x_axis: prev.primary_x, y_axis: prev.primary_y }),
          [field]: axisId,
        },
      },
    }))
  }

  const buildNextAxes = ({
    xMin, xMax, yMin, yMax, xScaleType, yScaleType, scaleRatio,
    overallScale, forceFit = false,
    axisWidth, gridMajorWidth, gridMinorWidth,
    arrowLength, arrowWidth, axisLabelFont, axisTickFont,
  }) => {
    const currentPrimaryX = axesConfig.items.find(axis => axis.id === axesConfig.primary_x)
    const currentPrimaryY = axesConfig.items.find(axis => axis.id === axesConfig.primary_y)
    const resetPrimaryScales = (currentPrimaryX && currentPrimaryX.scale_type !== xScaleType)
      || (currentPrimaryY && currentPrimaryY.scale_type !== yScaleType)
    const lockScale = (axis, fromPlot) => {
      if (resetPrimaryScales) return undefined
      const existing = Number(axis?.px_per_unit)
      if (Number.isFinite(existing) && existing > 0) return existing
      const current = Number(fromPlot)
      if (Number.isFinite(current) && current > 0) return current
      return undefined
    }
    let nextScaleX = lockScale(currentPrimaryX, plotScale?.x)
    let nextScaleY = lockScale(currentPrimaryY, plotScale?.y)
    // Общий масштаб: если пользователь изменил поле «Общий масштаб, %»,
    // масштабируем обе оси одинаково (соотношение X:Y не меняется).
    if (!forceFit) {
      const currentPct = overallPercentFromPlot(
        { xAxis: currentPrimaryX, yAxis: currentPrimaryY },
        plotScale,
      )
      const targetPct = Number(overallScale)
      if (Number.isFinite(targetPct) && targetPct > 0 && Number.isFinite(currentPct) && currentPct > 0) {
        const changed = Math.abs(targetPct - currentPct) > 1e-3 * Math.max(1, currentPct)
        if (changed) {
          const factor = targetPct / currentPct
          if (nextScaleX > 0) nextScaleX *= factor
          if (nextScaleY > 0) nextScaleY *= factor
        }
      }
    }
    const ratio = Number(scaleRatio)
    if (Number.isFinite(ratio) && ratio > 0) {
      const currentRatio = nextScaleX > 0 && nextScaleY > 0 ? nextScaleX / nextScaleY : null
      // Поле показывает текущее соотношение округлённым; если его не меняли,
      // не пересчитываем масштаб X, чтобы не копить дрейф округления.
      const ratioUnchanged = currentRatio != null
        && Math.abs(currentRatio - ratio) <= 1e-6 * Math.max(1, currentRatio)
      if (!ratioUnchanged) {
        if (nextScaleY > 0) nextScaleX = nextScaleY * ratio
        else if (nextScaleX > 0) nextScaleY = nextScaleX / ratio
      }
    }
    const next = {
      ...axesConfig,
      style: {
        ...(axesConfig.style ?? {}),
        axis_line_width: axisWidth,
        grid_major_width: gridMajorWidth,
        grid_minor_width: gridMinorWidth,
        axis_arrow_length: arrowLength,
        axis_arrow_width: arrowWidth,
        axis_label_font_size: axisLabelFont,
        axis_tick_font_size: axisTickFont,
      },
      items: axesConfig.items.map(axis => {
        if (axis.id === axesConfig.primary_x) {
          const nextAxis = {
            ...axis,
            min: xMin, max: xMax, scale_type: xScaleType,
            label: form.xLabel, unit: axis.unit,
          }
          if (xScaleType !== 'piecewise') delete nextAxis.piecewise
          if (nextScaleX > 0) nextAxis.px_per_unit = nextScaleX
          else delete nextAxis.px_per_unit
          return nextAxis
        }
        if (axis.id === axesConfig.primary_y) {
          const nextAxis = {
            ...axis,
            min: yMin, max: yMax, scale_type: yScaleType,
            label: form.yLabel, unit: axis.unit,
          }
          if (yScaleType !== 'piecewise') delete nextAxis.piecewise
          if (nextScaleY > 0) nextAxis.px_per_unit = nextScaleY
          else delete nextAxis.px_per_unit
          return nextAxis
        }
        return axis
      }),
    }
    let normalized = normalizeAxes(next, {
      xDomain: [xMin, xMax], yDomain: [yMin, yMax], scaleType: yScaleType,
      xLabel: form.xLabel, yLabel: form.yLabel,
      formulaVars,
    })
    if (forceFit) {
      const availW = Number(plotScale?.availW)
      const availH = Number(plotScale?.availH)
      if (availW > 0 && availH > 0) {
        const normPrimary = getPrimaryAxes(normalized)
        const spanX = axisScaleSpan(normPrimary.xAxis)
        const spanY = axisScaleSpan(normPrimary.yAxis)
        const wantedRatio = Number(scaleRatio)
        const currentRatio = nextScaleX > 0 && nextScaleY > 0 ? nextScaleX / nextScaleY : null
        const R = Number.isFinite(wantedRatio) && wantedRatio > 0
          ? wantedRatio
          : (currentRatio > 0 ? currentRatio : (availW / spanX) / (availH / spanY))
        const fitY = Math.min(availW / (spanX * R), availH / spanY)
        if (fitY > 0 && Number.isFinite(fitY)) {
          normalized = {
            ...normalized,
            items: normalized.items.map(axis => {
              if (axis.id === normalized.primary_x) return { ...axis, px_per_unit: fitY * R }
              if (axis.id === normalized.primary_y) return { ...axis, px_per_unit: fitY }
              return axis
            }),
          }
        }
      }
    }
    return { rawAxes: next, nextAxes: normalized }
  }

  const validateAxes = (nextAxes) => nextAxes.items.every(a => {
    if (!Number.isFinite(a.min) || !Number.isFinite(a.max) || !(a.min < a.max)) return false
    if (a.scale_type === 'log' && (a.min <= 0 || a.max <= 0)) return false
    if (a.step_value != null) {
      const step = Number(a.step_value)
      if (!(step > 0)) return false
      if (a.scale_type === 'log' && step <= 1) return false
    }
    if (a.scale_type === 'piecewise') {
      const p = a.piecewise
      if (!p) return false
      const br = Number(p.break_value)
      const f = Number(p.break_fraction)
      if (!(br > a.min && br < a.max)) return false
      if (!(f > 0 && f < 1)) return false
      if (p.low_scale_type === 'log' && (a.min <= 0 || br <= 0)) return false
      if (p.high_scale_type === 'log' && (br <= 0 || a.max <= 0)) return false
    }
    return true
  })

  const parseForm = () => {
    const xMin = parseLocaleNumber(form.xMin)
    const xMax = parseLocaleNumber(form.xMax)
    const yMin = parseLocaleNumber(form.yMin)
    const yMax = parseLocaleNumber(form.yMax)
    const axisWidth = parseLocaleNumber(form.axisWidth)
    const gridMajorWidth = parseLocaleNumber(form.gridMajorWidth)
    const gridMinorWidth = parseLocaleNumber(form.gridMinorWidth)
    const arrowLength = parseLocaleNumber(form.arrowLength)
    const arrowWidth = parseLocaleNumber(form.arrowWidth)
    const axisLabelFont = parseLocaleNumber(form.axisLabelFont)
    const axisTickFont = parseLocaleNumber(form.axisTickFont)
    if ([xMin, xMax, yMin, yMax].some(v => !Number.isFinite(v))) {
      return { error: 'Введите числовые границы осей (Q min/max, Pv min/max)' }
    }
    if (xMin >= xMax) return { error: 'Q min должен быть меньше Q max' }
    if (yMin >= yMax) return { error: 'Pv min должен быть меньше Pv max' }
    if ([axisWidth, gridMajorWidth, gridMinorWidth, arrowLength, arrowWidth, axisLabelFont, axisTickFont]
      .some(v => !Number.isFinite(v) || v <= 0)) {
      return { error: 'Толщины линий и шрифты должны быть положительными числами' }
    }
    if (form.xScaleType === 'log' && (xMin <= 0 || xMax <= 0)) {
      return {
        error: xMin <= 0 && xMax <= 0
          ? 'Для логарифмической шкалы Q min и Q max должны быть больше 0'
          : xMin <= 0
            ? 'Для логарифмической шкалы Q min должно быть больше 0'
            : 'Для логарифмической шкалы Q max должно быть больше 0',
      }
    }
    if (form.yScaleType === 'log' && (yMin <= 0 || yMax <= 0)) {
      return {
        error: yMin <= 0 && yMax <= 0
          ? 'Для логарифмической шкалы Pv min и Pv max должны быть больше 0'
          : yMin <= 0
            ? 'Для логарифмической шкалы Pv min должно быть больше 0'
            : 'Для логарифмической шкалы Pv max должно быть больше 0',
      }
    }
    const scaleRatio = String(form.scaleRatio ?? '').trim() !== ''
      ? parseLocaleNumber(form.scaleRatio)
      : null
    if (scaleRatio != null && !(Number.isFinite(scaleRatio) && scaleRatio > 0)) {
      return { error: 'Соотношение масштабов X : Y должно быть положительным числом' }
    }
    const xSF = parseLocaleNumber(form.xScaleFactor)
    const ySF = parseLocaleNumber(form.yScaleFactor)
    const dFX = parseLocaleNumber(form.displayFactorX)
    const dFY = parseLocaleNumber(form.displayFactorY)
    if ([xSF, ySF, dFX, dFY].some(v => !(Number.isFinite(v) && v > 0))) {
      return { error: 'Коэффициенты единиц X/Y должны быть положительными числами' }
    }
    const overallScale = parseLocaleNumber(form.overallScale)
    if (!(Number.isFinite(overallScale) && overallScale > 0)) {
      return { error: 'Общий масштаб должен быть положительным числом' }
    }
    return {
      values: {
        xMin, xMax, yMin, yMax,
        axisWidth, gridMajorWidth, gridMinorWidth,
        arrowLength, arrowWidth, axisLabelFont, axisTickFont,
        xScaleType: form.xScaleType,
        yScaleType: form.yScaleType,
        scaleRatio,
        overallScale,
        xSF,
        ySF,
        dFX,
        dFY,
      },
    }
  }

  const validateRawAxes = (rawAxes) => {
    for (const axis of rawAxes.items || []) {
      if (!axis || typeof axis !== 'object' || axis.derived) continue
      const name = axis.label || axis.id || 'ось'
      const min = Number(axis.min)
      const max = Number(axis.max)
      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        return `Ось «${name}»: укажите числовые min и max`
      }
      if (!(min < max)) return `Ось «${name}»: min должен быть меньше max`
      if (axis.scale_type === 'log' && !(min > 0 && max > 0)) {
        return `Ось «${name}»: для логарифмической шкалы min и max должны быть больше 0`
      }
      if (axis.scale_type === 'piecewise') {
        const p = axis.piecewise
        if (!p) return `Ось «${name}»: не заданы параметры кусочной шкалы`
        const br = Number(p.break_value)
        const f = Number(p.break_fraction)
        if (!Number.isFinite(br) || !(br > min && br < max)) {
          return `Ось «${name}»: излом должен быть между min и max`
        }
        if (!Number.isFinite(f) || !(f > 0 && f < 1)) {
          return `Ось «${name}»: доля нижнего участка должна быть от 0 до 1`
        }
        if (p.low_scale_type === 'log' && !(min > 0 && br > 0)) {
          return `Ось «${name}»: для логарифмического нижнего участка значения должны быть больше 0`
        }
        if (p.high_scale_type === 'log' && !(br > 0 && max > 0)) {
          return `Ось «${name}»: для логарифмического верхнего участка значения должны быть больше 0`
        }
      }
      if (axis.step_value != null) {
        const step = Number(axis.step_value)
        if (!(step > 0)) return `Ось «${name}»: шаг делений должен быть больше 0`
        if (axis.scale_type === 'log' && step <= 1) {
          return `Ось «${name}»: для логарифмической шкалы шаг должен быть больше 1`
        }
      }
      const labelMin = axis.tick_label_min
      const labelMax = axis.tick_label_max
      if (labelMin != null && !Number.isFinite(Number(labelMin))) {
        return `Ось «${name}»: начало шкалы подписей должно быть числом`
      }
      if (labelMax != null && !Number.isFinite(Number(labelMax))) {
        return `Ось «${name}»: конец шкалы подписей должен быть числом`
      }
      if (labelMin != null && labelMax != null && Number(labelMin) >= Number(labelMax)) {
        return `Ось «${name}»: начало шкалы подписей должно быть меньше конца`
      }
    }
    return null
  }

  const handleApply = (options = {}) => {
    const forceFit = Boolean(options?.forceFit)
    const parsed = parseForm()
    if (parsed.error) {
      setAxesError(parsed.error)
      return
    }
    const values = parsed.values
    const { rawAxes, nextAxes } = buildNextAxes({ ...values, forceFit })
    const rawError = validateRawAxes(rawAxes)
    if (rawError) {
      setAxesError(rawError)
      return
    }
    const derivedError = validateDerivedAxes(rawAxes)
    if (derivedError) {
      setAxesError(derivedError)
      return
    }
    if (!validateAxes(nextAxes)) {
      setAxesError('Проверьте границы и шкалы осей')
      return
    }
    setAxesError(null)
    if (forceFit) setForm(prev => ({ ...prev, overallScale: '100' }))

    onApply({
      x_min: values.xMin,
      x_max: values.xMax,
      y_min: values.yMin,
      y_max: values.yMax,
      scale_type: values.yScaleType,
      scale_ratio: values.scaleRatio,
      x_label: form.xLabel,
      y_label: form.yLabel,
      x_scale_factor: values.xSF,
      y_scale_factor: values.ySF,
      display_factor_x: values.dFX,
      display_factor_y: values.dFY,
      axes: nextAxes,
      xDomain: [nextAxes.items.find(a => a.id === nextAxes.primary_x).min, nextAxes.items.find(a => a.id === nextAxes.primary_x).max],
      yDomain: [nextAxes.items.find(a => a.id === nextAxes.primary_y).min, nextAxes.items.find(a => a.id === nextAxes.primary_y).max],
      scaleType: values.yScaleType,
    })
  }

  const buildAxisStyle = () => {
    const fallback = axesConfig.style ?? {}
    const num = (raw, fallbackValue) => {
      const n = parseLocaleNumber(raw)
      return Number.isFinite(n) && n > 0 ? n : fallbackValue
    }
    return {
      ...fallback,
      axis_line_width: num(form.axisWidth, fallback.axis_line_width ?? 1),
      grid_major_width: num(form.gridMajorWidth, fallback.grid_major_width ?? 1),
      grid_minor_width: num(form.gridMinorWidth, fallback.grid_minor_width ?? 0.5),
      axis_arrow_length: num(form.arrowLength, fallback.axis_arrow_length ?? 8),
      axis_arrow_width: num(form.arrowWidth, fallback.axis_arrow_width ?? 7),
      axis_label_font_size: num(form.axisLabelFont, fallback.axis_label_font_size ?? 12),
      axis_tick_font_size: num(form.axisTickFont, fallback.axis_tick_font_size ?? 10),
    }
  }

  const parseScaleFields = () => {
    const ratioRaw = String(form.scaleRatio ?? '').trim()
    const scaleRatio = ratioRaw !== '' ? parseLocaleNumber(ratioRaw) : null
    if (scaleRatio != null && !(Number.isFinite(scaleRatio) && scaleRatio > 0)) {
      return { error: 'Соотношение масштабов X : Y должно быть положительным числом' }
    }
    const overallScalePercent = parseLocaleNumber(form.overallScale)
    if (!(Number.isFinite(overallScalePercent) && overallScalePercent > 0)) {
      return { error: 'Общий масштаб должен быть положительным числом' }
    }
    return { scaleRatio, overallScalePercent }
  }

  const handleApplyAll = () => {
    // Массово копируем оформление (цвета, шрифты, толщины линий), структуру
    // осей (дополнительные оси и формулы пересчёта) и масштабы (соотношение
    // X:Y и общий масштаб). Диапазоны/подписи первичных осей, подложка,
    // калибровка и метаданные каждого графика остаются своими.
    setAxesError(null)
    const parsedScale = parseScaleFields()
    if (parsedScale.error) {
      setAxesError(parsedScale.error)
      return
    }
    const rawError = validateRawAxes(axesConfig)
    if (rawError) {
      setAxesError(rawError)
      return
    }
    const derivedError = validateDerivedAxes(axesConfig)
    if (derivedError) {
      setAxesError(derivedError)
      return
    }
    const availW = Number(plotScale?.availW)
    const availH = Number(plotScale?.availH)
    setPendingApplyAll({
      axesStyle: buildAxisStyle(),
      sourceAxes: axesConfig,
      layerSettings,
      applyOptions: { ...applyAllOptions },
      scaleSettings: {
        ratio: parsedScale.scaleRatio,
        overallPercent: parsedScale.overallScalePercent,
        viewport: availW > 0 && availH > 0 ? { availW, availH } : null,
      },
    })
  }

  const confirmApplyAll = () => {
    const payload = pendingApplyAll
    setPendingApplyAll(null)
    if (payload) {
      onApplyAll?.({ ...payload, applyOptions: { ...applyAllOptions } })
    }
  }

  const xAxes = axesConfig.items.filter(isXAxis)
  const yAxes = axesConfig.items.filter(isYAxis)
  const layerXAxes = xAxes.filter(a => !a.derived)
  const layerYAxes = yAxes.filter(a => !a.derived)
  const canFit = Number(plotScale?.availW) > 0 && Number(plotScale?.availH) > 0

  return (
    <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-700
                    bg-gray-50 dark:bg-neutral-800 space-y-3">
      <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
        Границы осей
      </div>

      {/* Строка 1: границы */}
      <div className="flex flex-wrap items-end gap-3">
        <Field label={`Q min, ${X_UNITS.find(u => u.factor === form.displayFactorX)?.label ?? 'тыс.м³/ч'}`} value={form.xMin} onChange={v => set('xMin', v)} />
        <Field label={`Q max, ${X_UNITS.find(u => u.factor === form.displayFactorX)?.label ?? 'тыс.м³/ч'}`} value={form.xMax} onChange={v => set('xMax', v)} />
        <Field label={`Pv min, ${Y_UNITS.find(u => u.factor === form.displayFactorY)?.label ?? 'Па'}`} value={form.yMin} onChange={v => set('yMin', v)} />
        <Field label={`Pv max, ${Y_UNITS.find(u => u.factor === form.displayFactorY)?.label ?? 'Па'}`} value={form.yMax} onChange={v => set('yMax', v)} />
        <Field label="Соотношение масштабов X : Y" value={form.scaleRatio} onChange={v => set('scaleRatio', v)} placeholder="напр. 1.5" />
        <Field label="Общий масштаб, %" value={form.overallScale} onChange={v => set('overallScale', v)} placeholder="100" />
      </div>

      {/* Строка 2: единицы данных */}
      <div className="flex flex-wrap items-end gap-6">
        <div className="space-y-1">
          <label className="text-xs text-gray-500 dark:text-gray-400">Данные хранятся X</label>
          <div className="flex gap-1">
            {X_UNITS.map(u => (
              <button key={u.label}
                onClick={() => { set('xScaleFactor', u.factor); set('xLabel', `Q, ${u.label}`) }}
                className={`text-xs px-3 py-2 rounded-lg border transition-colors
                                ${form.xScaleFactor === u.factor
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                    : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'
                  }`}>
                {u.label}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <label className="text-xs text-gray-500 dark:text-gray-400">Данные хранятся Y</label>
          <div className="flex gap-1">
            {Y_UNITS.map(u => (
              <button key={u.label}
                onClick={() => { set('yScaleFactor', u.factor); set('yLabel', `Pv, ${u.label}`) }}
                className={`text-xs px-3 py-2 rounded-lg border transition-colors
                                ${form.yScaleFactor === u.factor
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                    : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'
                  }`}>
                {u.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Строка 3: единицы отображения */}
      <div className="flex flex-wrap items-end gap-6">
        <div className="space-y-1">
          <label className="text-xs text-gray-500 dark:text-gray-400">Показывать X в</label>
          <div className="flex gap-1">
            {X_UNITS.map(u => (
              <button key={u.label}
                onClick={() => setForm(f => {
                  const prevFactor = Number(f.displayFactorX) || 1
                  const k = u.factor / prevFactor
                  const scaleBound = (raw) => {
                    const n = parseLocaleNumber(raw)
                    return Number.isFinite(n) ? String(Number((n * k).toFixed(8))) : raw
                  }
                  return {
                    ...f,
                    displayFactorX: u.factor,
                    xLabel: `Q, ${u.label}`,
                    xMin: scaleBound(f.xMin),
                    xMax: scaleBound(f.xMax),
                  }
                })}
                className={`text-xs px-3 py-2 rounded-lg border transition-colors
                                ${form.displayFactorX === u.factor
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300'
                    : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'
                  }`}>
                {u.label}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <label className="text-xs text-gray-500 dark:text-gray-400">Показывать Y в</label>
          <div className="flex gap-1">
            {Y_UNITS.map(u => (
              <button key={u.label}
                onClick={() => setForm(f => {
                  const prevFactor = Number(f.displayFactorY) || 1
                  const k = u.factor / prevFactor
                  const scaleBound = (raw) => {
                    const n = parseLocaleNumber(raw)
                    return Number.isFinite(n) ? String(Number((n * k).toFixed(8))) : raw
                  }
                  return {
                    ...f,
                    displayFactorY: u.factor,
                    yLabel: `Pv, ${u.label}`,
                    yMin: scaleBound(f.yMin),
                    yMax: scaleBound(f.yMax),
                  }
                })}
                className={`text-xs px-3 py-2 rounded-lg border transition-colors
                                ${form.displayFactorY === u.factor
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300'
                    : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'
                  }`}>
                {u.label}
              </button>
            ))}
          </div>
        </div>
        <Field label="Подпись оси X" value={form.xLabel} onChange={v => set('xLabel', v)} placeholder="Q, тыс.м³/ч" />
        <Field label="Подпись оси Y" value={form.yLabel} onChange={v => set('yLabel', v)} placeholder="Pv, Па" />
      </div>

      {/* Строка 4: независимые шкалы X/Y + кнопка */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label className="text-xs text-gray-500 dark:text-gray-400">Шкала X</label>
          <div className="flex gap-1">
            {form.xScaleType === 'piecewise' && (
              <span className="text-xs px-3 py-2 rounded-lg border border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300">
                Кусочно
              </span>
            )}
            {[['log', 'Лог'], ['linear', 'Линейная']].map(([val, label]) => (
              <button key={val} onClick={() => set('xScaleType', val)}
                className={`text-xs px-3 py-2 rounded-lg border transition-colors
                                ${form.xScaleType === val
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                    : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'
                  }`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <label className="text-xs text-gray-500 dark:text-gray-400">Шкала Y</label>
          <div className="flex gap-1">
            {form.yScaleType === 'piecewise' && (
              <span className="text-xs px-3 py-2 rounded-lg border border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300">
                Кусочно
              </span>
            )}
            {[['log', 'Лог'], ['linear', 'Линейная']].map(([val, label]) => (
              <button key={val} onClick={() => set('yScaleType', val)}
                className={`text-xs px-3 py-2 rounded-lg border transition-colors
                                ${form.yScaleType === val
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                    : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'
                  }`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <button onClick={handleApply}
          className="text-xs bg-blue-600 hover:bg-blue-700 text-white
                           px-4 py-2 rounded-lg transition-colors self-end">
          Применить
        </button>
        <button type="button"
          onClick={() => handleApply({ forceFit: true })}
          disabled={!canFit}
          title="Вписать график в доступную область экрана, сохранив соотношение X:Y"
          className="text-xs bg-white dark:bg-neutral-900 border border-blue-300 dark:border-blue-700
                     text-blue-700 dark:text-blue-300 px-4 py-2 rounded-lg transition-colors
                     hover:bg-blue-50 dark:hover:bg-blue-950/30 disabled:opacity-40 self-end">
          Вписать в экран
        </button>
        {onApplyAll && (
          <button onClick={handleApplyAll}
            className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white
                 px-4 py-2 rounded-lg transition-colors self-end">
            Применить ко всем
          </button>
        )}
      </div>
      {axesError && <div className="text-[11px] text-red-600">{axesError}</div>}

      {/* Толщина линий сетки и осей (точные значения) */}
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-[10px] text-gray-400 dark:text-gray-500">
          Толщина осей, px
          <ExactNumberInput
            value={form.axisWidth}
            min={0.2} max={12} step={0.1}
            data-axis-line-width="true"
            onCommit={v => set('axisWidth', String(v))}
            className="block w-20 text-xs bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-gray-700 dark:text-gray-300"
          />
        </label>
        <label className="space-y-1 text-[10px] text-gray-400 dark:text-gray-500">
          Основные линии сетки, px
          <ExactNumberInput
            value={form.gridMajorWidth}
            min={0.2} max={12} step={0.1}
            data-grid-major-width="true"
            onCommit={v => set('gridMajorWidth', String(v))}
            className="block w-20 text-xs bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-gray-700 dark:text-gray-300"
          />
        </label>
        <label className="space-y-1 text-[10px] text-gray-400 dark:text-gray-500">
          Промежуточные линии сетки, px
          <ExactNumberInput
            value={form.gridMinorWidth}
            min={0.2} max={12} step={0.1}
            data-grid-minor-width="true"
            onCommit={v => set('gridMinorWidth', String(v))}
            className="block w-20 text-xs bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-gray-700 dark:text-gray-300"
          />
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-[10px] text-gray-400 dark:text-gray-500">
          Длина стрелки, px
          <ExactNumberInput
            value={form.arrowLength}
            min={2} max={40} step={0.5}
            data-axis-arrow-length="true"
            onCommit={v => set('arrowLength', String(v))}
            className="block w-20 text-xs bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-gray-700 dark:text-gray-300"
          />
        </label>
        <label className="space-y-1 text-[10px] text-gray-400 dark:text-gray-500">
          Ширина стрелки, px
          <ExactNumberInput
            value={form.arrowWidth}
            min={2} max={40} step={0.5}
            data-axis-arrow-width="true"
            onCommit={v => set('arrowWidth', String(v))}
            className="block w-20 text-xs bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-gray-700 dark:text-gray-300"
          />
        </label>
        <label className="space-y-1 text-[10px] text-gray-400 dark:text-gray-500">
          Шрифт подписей осей, px
          <ExactNumberInput
            value={form.axisLabelFont}
            min={5} max={72} step={1}
            data-axis-label-font-size="true"
            onCommit={v => set('axisLabelFont', String(v))}
            className="block w-20 text-xs bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-gray-700 dark:text-gray-300"
          />
        </label>
        <label className="space-y-1 text-[10px] text-gray-400 dark:text-gray-500">
          Шрифт чисел осей, px
          <ExactNumberInput
            value={form.axisTickFont}
            min={5} max={72} step={1}
            data-axis-tick-font-size="true"
            onCommit={v => set('axisTickFont', String(v))}
            className="block w-20 text-xs bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-gray-700 dark:text-gray-300"
          />
        </label>
      </div>

      {/* Дополнительные оси */}
      <div className="pt-2 border-t border-gray-200 dark:border-gray-700 space-y-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            Оси графика
          </div>
          <div className="flex gap-1">
            <button onClick={() => addAxis('y')}
              className="text-xs px-2 py-1 rounded border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 hover:text-blue-600">
              + Ось Y
            </button>
            <button onClick={() => addAxis('x')}
              className="text-xs px-2 py-1 rounded border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 hover:text-blue-600">
              + Ось X
            </button>
          </div>
        </div>
        <div className="space-y-2">
          {axesConfig.items.map(axis => {
            const isPrimary = axis.id === axesConfig.primary_x || axis.id === axesConfig.primary_y
            const baseAxis = axis.derived
              ? axesConfig.items.find(a => a.id === axis.derived.base_axis)
              : null
            const derivedPreview = axis.derived && baseAxis
              ? createDerivedTransform({ ...axis, scale_type: baseAxis.scale_type }, baseAxis, formulaVars)
              : null
            return (
              <div key={axis.id} className="flex flex-wrap items-end gap-2 p-2 rounded-lg bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700">
                <div className="text-xs font-mono text-gray-400 w-20 truncate" title={axis.id}>
                  {axis.id}{isPrimary ? ' ★' : ''}
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-gray-400">Сторона</label>
                  <select
                    value={axis.orientation}
                    onChange={e => updateAxis(axis.id, { orientation: e.target.value })}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5"
                  >
                    <option value="bottom">Снизу</option>
                    <option value="top">Сверху</option>
                    <option value="left">Слева</option>
                    <option value="right">Справа</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-gray-400">Подпись</label>
                  <input
                    value={axis.label}
                    onChange={e => updateAxis(axis.id, { label: e.target.value })}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5 w-36"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-gray-400">Положение подписи</label>
                  <select
                    value={axis.label_pos ?? 'end'}
                    data-axis-label-pos={axis.id}
                    title="Где вдоль оси стоит подпись оси"
                    onChange={e => updateAxis(axis.id, { label_pos: e.target.value })}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5"
                  >
                    <option value="start">Начало</option>
                    <option value="middle">Середина</option>
                    <option value="end">Конец</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-gray-400">Сдвиг подписи, px</label>
                  <ExactNumberInput
                    value={Number.isFinite(Number(axis.label_offset)) ? Number(axis.label_offset) : 0}
                    step="any"
                    data-axis-label-offset={axis.id}
                    onCommit={v => updateAxis(axis.id, { label_offset: v })}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5 w-16"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-gray-400">t, °C</label>
                  <ExactNumberInput
                    value={axis.temperature != null && Number.isFinite(Number(axis.temperature))
                      ? Number(axis.temperature)
                      : ''}
                    allowEmpty
                    step="any"
                    data-axis-temperature={axis.id}
                    onCommit={v => updateAxis(axis.id, { temperature: v })}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5 w-16"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-gray-400">Шкала</label>
                  <select
                    value={axis.scale_type}
                    onChange={e => setAxisScaleType(axis.id, e.target.value)}
                    disabled={Boolean(axis.derived)}
                    title={axis.derived ? 'Шкала наследуется от основной оси' : undefined}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5 disabled:opacity-50"
                  >
                    <option value="log">Лог</option>
                    <option value="linear">Линейная</option>
                    {!axis.derived && <option value="piecewise">Кусочно</option>}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-gray-400">Мин</label>
                  {axis.derived ? (
                    <div className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-neutral-800 text-gray-500 px-2 py-1.5 w-20">
                      {derivedPreview && !derivedPreview.error ? formatTick(derivedPreview.min) : '—'}
                    </div>
                  ) : (
                    <ExactNumberInput
                      value={Number.isFinite(axis.min) ? axis.min : ''}
                      step="any"
                      data-axis-min={axis.id}
                      onCommit={v => updateAxis(axis.id, { min: v })}
                      className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5 w-20"
                    />
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-gray-400">Макс</label>
                  {axis.derived ? (
                    <div className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-neutral-800 text-gray-500 px-2 py-1.5 w-20">
                      {derivedPreview && !derivedPreview.error ? formatTick(derivedPreview.max) : '—'}
                    </div>
                  ) : (
                    <ExactNumberInput
                      value={Number.isFinite(axis.max) ? axis.max : ''}
                      step="any"
                      data-axis-max={axis.id}
                      onCommit={v => updateAxis(axis.id, { max: v })}
                      className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5 w-20"
                    />
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-gray-400">Шкала от</label>
                  <ExactNumberInput
                    value={axis.tick_label_min != null && Number.isFinite(Number(axis.tick_label_min))
                      ? Number(axis.tick_label_min)
                      : ''}
                    allowEmpty
                    step="any"
                    placeholder="авто"
                    data-axis-tick-label-min={axis.id}
                    title="С какого значения показывать числовые подписи шкалы (пусто — авто)"
                    onCommit={v => updateAxis(axis.id, { tick_label_min: v })}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5 w-20"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-gray-400">Шкала до</label>
                  <ExactNumberInput
                    value={axis.tick_label_max != null && Number.isFinite(Number(axis.tick_label_max))
                      ? Number(axis.tick_label_max)
                      : ''}
                    allowEmpty
                    step="any"
                    placeholder="авто"
                    data-axis-tick-label-max={axis.id}
                    title="До какого значения показывать числовые подписи шкалы (пусто — авто)"
                    onCommit={v => updateAxis(axis.id, { tick_label_max: v })}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5 w-20"
                  />
                </div>
                {!axis.derived && Number.isFinite(Number(axis.step_value)) && (
                  <div className="space-y-1">
                    <label className="text-[10px] text-gray-400">Шаг</label>
                    <ExactNumberInput
                      value={Number(axis.step_value)}
                      step="any"
                      onCommit={v => updateAxis(axis.id, { step_value: v })}
                      className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5 w-20"
                    />
                  </div>
                )}
                <label className="flex items-center gap-1 text-[10px] text-gray-500 pb-1.5">
                  <input
                    type="checkbox"
                    checked={axis.show_ticks !== false}
                    onChange={e => updateAxis(axis.id, { show_ticks: e.target.checked })}
                  />
                  тики
                </label>
                {!isPrimary && (
                  <label className="flex items-center gap-1 text-[10px] text-gray-500 pb-1.5"
                    title="Пересчитывать подписи этой оси из основной оси по формуле">
                    <input
                      type="checkbox"
                      checked={Boolean(axis.derived)}
                      onChange={e => setAxisDerived(axis.id, e.target.checked)}
                    />
                    пересчет
                  </label>
                )}
                {!isPrimary && (
                  <button
                    onClick={() => removeAxis(axis.id)}
                    className="text-xs text-red-500 hover:text-red-700 pb-1.5 ml-auto"
                    title="Удалить ось"
                  >
                    ✕
                  </button>
                )}
                {axis.derived && (
                  <div className="w-full flex flex-wrap items-end gap-2 pt-1 border-t border-gray-100 dark:border-neutral-800">
                    <div className="text-[10px] text-gray-400 pb-1.5">
                      из основной оси: {baseAxis?.label || baseAxis?.id || '—'} · x — значение основной оси, t — температура этой оси,
                      t0 — температура основной оси, D (Dрк) — диаметр РК графика, °C
                    </div>
                    <div className="space-y-1 flex-1 min-w-48">
                      <label className="text-[10px] text-gray-400">Формула y = f(x, t, t0)</label>
                      <input
                        value={axis.derived.formula ?? ''}
                        onChange={e => updateDerived(axis.id, { formula: e.target.value })}
                        placeholder="x * (273.15 + t0) / (273.15 + t)"
                        className="w-full text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5"
                      />
                    </div>
                    {derivedPreview?.error && (
                      <div className="text-[10px] text-red-600 pb-1.5">{derivedPreview.error}</div>
                    )}
                  </div>
                )}
                {axis.piecewise && (
                  <div className="w-full flex flex-wrap items-end gap-2 pt-1 border-t border-gray-100 dark:border-neutral-800">
                    <div className="space-y-1">
                      <label className="text-[10px] text-gray-400">Излом (значение)</label>
                      <ExactNumberInput
                        value={Number.isFinite(Number(axis.piecewise.break_value))
                          ? Number(axis.piecewise.break_value) : ''}
                        step="any"
                        onCommit={v => updatePiecewise(axis.id, { break_value: v })}
                        className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5 w-24"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-gray-400">Доля нижнего участка</label>
                      <ExactNumberInput
                        value={Number.isFinite(Number(axis.piecewise.break_fraction))
                          ? Number(axis.piecewise.break_fraction) : ''}
                        min={0.01} max={0.99} step="any"
                        onCommit={v => updatePiecewise(axis.id, { break_fraction: v })}
                        className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5 w-24"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-gray-400">Нижний участок</label>
                      <select
                        value={axis.piecewise.low_scale_type || 'linear'}
                        onChange={e => updatePiecewise(axis.id, { low_scale_type: e.target.value })}
                        className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5"
                      >
                        <option value="linear">Линейный</option>
                        <option value="log">Лог</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-gray-400">Верхний участок</label>
                      <select
                        value={axis.piecewise.high_scale_type || 'log'}
                        onChange={e => updatePiecewise(axis.id, { high_scale_type: e.target.value })}
                        className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5"
                      >
                        <option value="log">Лог</option>
                        <option value="linear">Линейный</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <div className="flex justify-end">
          <button onClick={handleApply}
            className="text-xs bg-blue-600 hover:bg-blue-700 text-white
              px-4 py-2 rounded-lg transition-colors">
            Применить оси
          </button>
        </div>

        {/* Привязка слоёв к осям */}
        <div className="pt-1 space-y-1">
          <div className="text-[10px] text-gray-400 uppercase tracking-wide">Привязка слоёв к осям</div>
          <div className="flex flex-wrap gap-3">
            {getLayerOrder().map(layerType => {
              const pair = axesConfig.layer_axes?.[layerType] ?? {
                x_axis: axesConfig.primary_x, y_axis: axesConfig.primary_y,
              }
              return (
                <div key={layerType} className="flex items-center gap-1 text-xs">
                  <span className="text-gray-500 dark:text-gray-400">
                    {getLayerLabel(layerType, layerType)}:
                  </span>
                  <select
                    value={pair.x_axis}
                    onChange={e => setLayerAxis(layerType, 'x_axis', e.target.value)}
                    className="text-[11px] rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-700 dark:text-gray-300 px-1 py-1"
                    title="Ось X слоя"
                  >
                    {layerXAxes.map(a => <option key={a.id} value={a.id}>X: {axisLabel(a)}</option>)}
                  </select>
                  <select
                    value={pair.y_axis}
                    onChange={e => setLayerAxis(layerType, 'y_axis', e.target.value)}
                    className="text-[11px] rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-700 dark:text-gray-300 px-1 py-1"
                    title="Ось Y слоя"
                  >
                    {layerYAxes.map(a => <option key={a.id} value={a.id}>Y: {axisLabel(a)}</option>)}
                  </select>
                </div>
              )
            })}
          </div>
        </div>
        {layerSettings && (
          <div className="text-[10px] text-gray-400">
            Настройки видимости/порядка слоёв сохраняются в панели слоёв.
          </div>
        )}
      </div>
      {pendingApplyAll && (
        <Modal
          title="Применить ко всем графикам"
          onClose={() => setPendingApplyAll(null)}
          maxWidth="md"
        >
          <div className="space-y-3">
            <div className="text-xs text-gray-600 dark:text-gray-300">
              Что применить ко всем графикам списка{applyAllCount != null ? ` (${applyAllCount} шт.)` : ''}?
            </div>
            <div className="space-y-1.5">
              {APPLY_ALL_OPTIONS.map(item => (
                <label
                  key={item.key}
                  className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={applyAllOptions[item.key] !== false}
                    onChange={e => setApplyAllOptions(prev => ({
                      ...prev,
                      [item.key]: e.target.checked,
                    }))}
                    className="mt-0.5"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400">
              Диапазоны и подписи первичных осей, подложка, калибровка и метаданные не изменятся.
              Изменения сразу сохранятся и затронут работу других пользователей.
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingApplyAll(null)}
                className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700
                  text-gray-600 dark:text-gray-400 hover:bg-neutral-50 dark:hover:bg-neutral-800"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={confirmApplyAll}
                disabled={!APPLY_ALL_OPTIONS.some(item => applyAllOptions[item.key] !== false)}
                className="px-4 py-2 text-sm rounded-lg bg-blue-600 hover:bg-blue-700
                  text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Подтвердить
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}