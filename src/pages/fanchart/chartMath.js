import { scaleLog, scaleLinear } from '@visx/scale'
import { createDerivedTransform } from './axisTransform'

const MIN_LOG_DOMAIN = 0.0001

export function isXAxis(axis) {
  return axis?.orientation === 'bottom' || axis?.orientation === 'top'
}

export function isYAxis(axis) {
  return axis?.orientation === 'left' || axis?.orientation === 'right'
}

export function getAxisById(axes, id) {
  return axes?.items?.find(a => a.id === id) ?? null
}

export function getPrimaryAxes(axes) {
  const xAxis = getAxisById(axes, axes?.primary_x)
    ?? axes?.items?.find(isXAxis)
  const yAxis = getAxisById(axes, axes?.primary_y)
    ?? axes?.items?.find(isYAxis)
  return { xAxis, yAxis }
}

export function getLayerAxes(axes, layerType) {
  const xAxis = getAxisById(axes, axes?.layer_axes?.[layerType]?.x_axis)
    ?? getPrimaryAxes(axes).xAxis
  const yAxis = getAxisById(axes, axes?.layer_axes?.[layerType]?.y_axis)
    ?? getPrimaryAxes(axes).yAxis
  return { xAxis, yAxis }
}

export function axisScaleSpan(axis) {
  const min = Number(axis?.min)
  const max = Number(axis?.max)
  if (!Number.isFinite(min) || !Number.isFinite(max)) return 1
  if (axis?.scale_type === 'piecewise') return 1
  if (axis?.scale_type === 'log') {
    // Защита от битых старых данных: лог-диапазон всегда положительный.
    const low = min > 0 ? min : MIN_LOG_DOMAIN
    const high = max > low ? max : low * 10
    const span = Math.log10(high / low)
    return span > 0 ? span : 1
  }
  return max > min ? max - min : 1
}

export function buildScale(scaleType, domain, range, { clamp = true } = {}) {
  let [a, b] = Array.isArray(domain) ? domain : []
  const isLog = scaleType === 'log'
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    a = isLog ? 0.3 : 0
    b = isLog ? 2 : 1
  }
  if (isLog) {
    // Лог-шкала не определена при min/max <= 0: подменяем безопасным
    // положительным доменом, чтобы не получить NaN/прямую вместо графика.
    if (!(Number.isFinite(a) && a > 0)) {
      const positiveB = Number.isFinite(b) && b > 0 ? b : 10
      a = Math.min(MIN_LOG_DOMAIN, positiveB * 0.01)
      if (!(a > 0)) a = MIN_LOG_DOMAIN
    }
    if (!(Number.isFinite(b) && b > 0)) b = a * 10
    if (!(a < b)) b = a * 10
  } else if (!(a < b)) {
    b = a + 1
  }
  return isLog
    ? scaleLog({ domain: [a, b], range, base: 10, clamp })
    : scaleLinear({ domain: [a, b], range, clamp })
}

function uniformAxisScaleType(axis) {
  if (axis?.scale_type !== 'piecewise') return axis?.scale_type ?? 'log'
  return axis?.piecewise?.high_scale_type === 'log' ? 'log' : 'linear'
}

export function isPiecewiseAxis(axis) {
  if (!axis || axis.scale_type !== 'piecewise') return false
  const p = axis.piecewise
  if (!p) return false
  const min = Number(axis.min)
  const max = Number(axis.max)
  const br = Number(p.break_value)
  const f = Number(p.break_fraction)
  if (![min, max, br, f].every(Number.isFinite)) return false
  if (!(min < br && br < max) || !(f > 0 && f < 1)) return false
  if (p.low_scale_type === 'log' && (min <= 0 || br <= 0)) return false
  if (p.high_scale_type === 'log' && (br <= 0 || max <= 0)) return false
  return true
}

function buildPiecewiseAxisScale(axis, innerW, innerH, view) {
  const isX = isXAxis(axis)
  const p = axis.piecewise
  const min = Number(axis.min)
  const max = Number(axis.max)
  const br = Number(p.break_value)
  const f = Number(p.break_fraction)
  const lowType = p.low_scale_type === 'log' ? 'log' : 'linear'
  const highType = p.high_scale_type === 'log' ? 'log' : 'linear'
  const toS = (value) => {
    if (!Number.isFinite(value)) return NaN
    if (value <= br) {
      if (lowType === 'log') {
        return ((Math.log10(value) - Math.log10(min)) / (Math.log10(br) - Math.log10(min))) * f
      }
      return ((value - min) / (br - min)) * f
    }
    if (highType === 'log') {
      return f + ((Math.log10(value) - Math.log10(br)) / (Math.log10(max) - Math.log10(br))) * (1 - f)
    }
    return f + ((value - br) / (max - br)) * (1 - f)
  }
  const fromS = (s) => {
    if (s <= f) {
      const t = s / f
      if (lowType === 'log') {
        return 10 ** (Math.log10(min) + t * (Math.log10(br) - Math.log10(min)))
      }
      return min + t * (br - min)
    }
    const t = (s - f) / (1 - f)
    if (highType === 'log') {
      return 10 ** (Math.log10(br) + t * (Math.log10(max) - Math.log10(br)))
    }
    return br + t * (max - br)
  }
  const v = clampView(view, innerW, innerH)
  const origin = isX ? v.x0 : v.y0
  const basePixel = s => (isX ? s * innerW : (1 - s) * innerH)
  const scale = (value) => {
    const s = toS(value)
    if (!Number.isFinite(s)) return NaN
    return (basePixel(s) - origin) * v.k
  }
  scale.invert = (pixel) => {
    const basePx = origin + pixel / v.k
    const s = isX ? basePx / innerW : 1 - basePx / innerH
    return fromS(s)
  }
  return scale
}

export function createBaseScales(axes, innerW, innerH, formulaVars = {}) {
  const scales = {}
  const items = axes?.items ?? []
  const derivedAxes = []
  for (const axis of items) {
    if (axis.derived) {
      derivedAxes.push(axis)
      continue
    }
    if (isPiecewiseAxis(axis)) {
      scales[axis.id] = buildPiecewiseAxisScale(axis, innerW, innerH, { k: 1, x0: 0, y0: 0 })
      continue
    }
    const range = isXAxis(axis) ? [0, innerW] : [innerH, 0]
    scales[axis.id] = buildScale(
      uniformAxisScaleType(axis), [axis.min, axis.max], range,
    )
  }
  // Производная ось использует ту же физическую шкалу, что и первичная:
  // пиксель значения v = baseScale(обратный_пересчёт(v)).
  for (const axis of derivedAxes) {
    const baseAxis = getAxisById(axes, axis.derived?.base_axis)
    const baseScale = baseAxis ? scales[baseAxis.id] : null
    const transform = baseScale ? createDerivedTransform(axis, baseAxis, formulaVars) : null
    const range = isXAxis(axis) ? [0, innerW] : [innerH, 0]
    if (baseScale && transform && !transform.error) {
      const scale = value => baseScale(transform.inverse(value))
      scale.invert = pixel => transform.evaluate(baseScale.invert(pixel))
      scales[axis.id] = scale
    } else {
      scales[axis.id] = buildScale(
        uniformAxisScaleType(axis), [axis.min, axis.max], range,
      )
    }
  }
  return scales
}

export function clampView(view, innerW, innerH) {
  const maxK = 40
  const k = Math.max(1, Math.min(maxK, Number(view?.k) || 1))
  if (innerW <= 0 || innerH <= 0) return { k: 1, x0: 0, y0: 0 }
  const w = innerW / k
  const h = innerH / k
  const maxX0 = Math.max(0, innerW - w)
  const maxY0 = Math.max(0, innerH - h)
  const x0 = Math.max(0, Math.min(maxX0, Number(view?.x0) || 0))
  const y0 = Math.max(0, Math.min(maxY0, Number(view?.y0) || 0))
  return { k, x0: k === 1 ? 0 : x0, y0: k === 1 ? 0 : y0 }
}

export function zoomAtPoint(view, innerW, innerH, screenX, screenY, factor) {
  const cur = clampView(view, innerW, innerH)
  const baseX = cur.x0 + screenX / cur.k
  const baseY = cur.y0 + screenY / cur.k
  const k = Math.max(1, Math.min(40, cur.k * factor))
  if (k === 1) return { k: 1, x0: 0, y0: 0 }
  return clampView({
    k,
    x0: baseX - screenX / k,
    y0: baseY - screenY / k,
  }, innerW, innerH)
}

export function panView(view, innerW, innerH, dxScreen, dyScreen) {
  const cur = clampView(view, innerW, innerH)
  return clampView({
    k: cur.k,
    x0: cur.x0 - dxScreen / cur.k,
    y0: cur.y0 - dyScreen / cur.k,
  }, innerW, innerH)
}

/**
 * Строит видимые шкалы для осей с учётом zoom/pan.
 * Возвращает { scales, baseScales, domains } где scales[id] — функция с .invert.
 */
export function createViewScales(axes, innerW, innerH, view, formulaVars = {}) {
  const baseScales = createBaseScales(axes, innerW, innerH, formulaVars)
  const v = clampView(view, innerW, innerH)
  const w = innerW / v.k
  const h = innerH / v.k
  const scales = {}
  const domains = {}
  const items = axes?.items ?? []
  const derivedAxes = []

  for (const axis of items) {
    if (axis.derived) {
      derivedAxes.push(axis)
      continue
    }
    if (isPiecewiseAxis(axis)) {
      const scale = buildPiecewiseAxisScale(axis, innerW, innerH, v)
      scales[axis.id] = scale
      domains[axis.id] = isXAxis(axis)
        ? [scale.invert(0), scale.invert(innerW)]
        : [scale.invert(innerH), scale.invert(0)]
      continue
    }
    const base = baseScales[axis.id]
    if (!base) continue
    const axisType = uniformAxisScaleType(axis)
    if (isXAxis(axis)) {
      const min = base.invert(v.x0)
      const max = base.invert(v.x0 + w)
      domains[axis.id] = [min, max]
      // clamp:false — точки вне видимой области уходят за границы поля
      // и обрезаются clipPath, а не «прилипают» к краю и не ломают кривые.
      scales[axis.id] = buildScale(axisType, [min, max], [0, innerW], { clamp: false })
    } else {
      const topVal = base.invert(v.y0)
      const bottomVal = base.invert(v.y0 + h)
      domains[axis.id] = [bottomVal, topVal]
      scales[axis.id] = buildScale(axisType, [bottomVal, topVal], [innerH, 0], { clamp: false })
    }
  }

  for (const axis of derivedAxes) {
    const baseAxis = getAxisById(axes, axis.derived?.base_axis)
    const baseVisible = baseAxis ? scales[baseAxis.id] : null
    const baseDomain = baseAxis ? domains[baseAxis.id] : null
    const transform = baseAxis ? createDerivedTransform(axis, baseAxis, formulaVars) : null
    if (baseVisible && baseDomain && transform && !transform.error) {
      const min = transform.evaluate(baseDomain[0])
      const max = transform.evaluate(baseDomain[1])
      domains[axis.id] = [min, max]
      const scale = value => baseVisible(transform.inverse(value))
      scale.invert = pixel => transform.evaluate(baseVisible.invert(pixel))
      scales[axis.id] = scale
      continue
    }
    // Некорректная производная ось ведёт себя как независимая.
    const range = isXAxis(axis) ? [0, innerW] : [innerH, 0]
    const axisType = uniformAxisScaleType(axis)
    const fallback = buildScale(axisType, [axis.min, axis.max], range)
    if (isXAxis(axis)) {
      const min = fallback.invert(v.x0)
      const max = fallback.invert(v.x0 + w)
      domains[axis.id] = [min, max]
      scales[axis.id] = buildScale(axisType, [min, max], [0, innerW], { clamp: false })
    } else {
      const topVal = fallback.invert(v.y0)
      const bottomVal = fallback.invert(v.y0 + h)
      domains[axis.id] = [bottomVal, topVal]
      scales[axis.id] = buildScale(axisType, [bottomVal, topVal], [innerH, 0], { clamp: false })
    }
  }
  return { scales, baseScales, domains, view: v }
}

export function scaleToView(axis, visibleScale, innerW, innerH) {
  return {
    scale: visibleScale,
    range: isXAxis(axis) ? [0, innerW] : [innerH, 0],
  }
}

export function clampToDomain(value, axis) {
  if (!axis) return value
  return Math.max(axis.min, Math.min(axis.max, value))
}

export function generateTicks(min, max, scaleType, targetCount = 8) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || !(min < max)) return []
  if (scaleType !== 'log') {
    const stepRaw = (max - min) / Math.max(1, targetCount)
    const magnitude = Math.pow(10, Math.floor(Math.log10(stepRaw || 1)))
    const niceStep = Math.ceil(stepRaw / magnitude) * magnitude || niceStepFallback(stepRaw)
    const ticks = []
    const start = Math.ceil(min / niceStep) * niceStep
    for (let v = start; v <= max + niceStep * 0.01 && ticks.length < 200; v += niceStep) {
      ticks.push(parseFloat(v.toPrecision(10)))
    }
    if (!ticks.includes(min) && ticks.length < 200) ticks.unshift(min)
    return ticks
  }
  if (min <= 0 || max <= 0) return []
  const ticks = []
  const minExp = Math.floor(Math.log10(min))
  const maxExp = Math.ceil(Math.log10(max))
  for (let exp = minExp; exp <= maxExp; exp++) {
    for (const mult of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      const v = parseFloat((mult * 10 ** exp).toPrecision(10))
      if (v >= min * 0.999 && v <= max * 1.001) ticks.push(v)
    }
  }
  if (ticks.length === 0) ticks.push(min, max)
  return ticks
}

function niceStepFallback(stepRaw) {
  return stepRaw > 0 ? stepRaw : 1
}

// Делит тики на основные и промежуточные для раздельной толщины линий сетки.
export function splitGridTicks(ticks, scaleType) {
  if (!Array.isArray(ticks) || !ticks.length) return { major: [], minor: [] }
  if (scaleType === 'log') {
    const major = []
    const minor = []
    for (const t of ticks) {
      if (!(t > 0)) continue
      const exp = Math.log10(t)
      if (Math.abs(exp - Math.round(exp)) < 1e-6) major.push(t)
      else minor.push(t)
    }
    return { major, minor }
  }
  const sorted = [...ticks].sort((a, b) => a - b)
  const minor = []
  for (let i = 0; i < sorted.length - 1; i++) {
    const mid = (sorted[i] + sorted[i + 1]) / 2
    if (Number.isFinite(mid)) minor.push(mid)
  }
  return { major: sorted, minor }
}

export function generateManualStepTicks(min, max, scaleType, stepValue) {
  if (!(Number.isFinite(min) && Number.isFinite(max) && min < max)) return []
  const step = Number(stepValue)
  if (!(step > 0)) return []
  const ticks = []
  let guard = 0
  if (scaleType === 'log') {
    if (!(min > 0 && max > 0 && step > 1)) return []
    let v = min
    while (v <= max * 1.000001 && guard++ < 200) {
      ticks.push(+v.toPrecision(10))
      v *= step
    }
    return ticks
  }
  let v = min
  while (v <= max + step * 1e-9 && guard++ < 200) {
    ticks.push(+v.toPrecision(10))
    v += step
  }
  return ticks
}

export function generateAxisTicks(axis, min, max, targetCount = 8) {
  if (!axis || !(min < max)) return generateTicks(min, max, axis?.scale_type ?? 'log', targetCount)
  if (!isPiecewiseAxis(axis)) {
    const axisType = uniformAxisScaleType(axis)
    const step = Number(axis.step_value)
    if (Number.isFinite(step) && step > 0) {
      const manualTicks = generateManualStepTicks(min, max, axisType, step)
      if (manualTicks.length) return manualTicks
    }
    return generateTicks(min, max, axisType, targetCount)
  }
  const p = axis.piecewise
  const br = Number(p.break_value)
  const ticks = []
  if (min < br) {
    const end = Math.min(max, br)
    const count = Math.max(2, Math.round(targetCount * Math.max(0.15, Math.min(0.85, p.break_fraction))))
    ticks.push(...generateTicks(min, end, p.low_scale_type, count))
  }
  if (max > br) {
    const start = Math.max(min, br)
    const count = Math.max(2, Math.round(targetCount * Math.max(0.15, Math.min(0.85, 1 - p.break_fraction))))
    ticks.push(...generateTicks(start, max, p.high_scale_type, count))
  }
  return [...new Set(ticks.map(v => +v.toPrecision(10)))].sort((a, b) => a - b)
}

export function splitAxisGridTicks(ticks, axis) {
  if (!isPiecewiseAxis(axis)) {
    const step = Number(axis?.step_value)
    if (Number.isFinite(step) && step > 0) {
      return { major: [...(ticks || [])], minor: [] }
    }
    return splitGridTicks(ticks, uniformAxisScaleType(axis))
  }
  const p = axis.piecewise
  const br = Number(p.break_value)
  const major = []
  const minor = []
  for (const t of ticks || []) {
    if (!Number.isFinite(t)) continue
    if (t <= br && p.low_scale_type !== 'log') {
      major.push(t)
    } else if (t >= br && p.high_scale_type !== 'log') {
      major.push(t)
    } else if (t > 0) {
      const exp = Math.log10(t)
      if (Math.abs(exp - Math.round(exp)) < 1e-6) major.push(t)
      else minor.push(t)
    }
  }
  return { major, minor }
}

export function filterTicks(ticks, scale, minPx) {
  if (!ticks?.length) return ticks ?? []
  const result = [ticks[0]]
  for (let i = 1; i < ticks.length; i++) {
    const prev = result[result.length - 1]
    const dist = Math.abs(scale(ticks[i]) - scale(prev))
    if (dist >= minPx) result.push(ticks[i])
  }
  return result
}

export function formatTick(value) {
  if (!Number.isFinite(value)) return ''
  if (Math.abs(value) >= 1000) return String(Math.round(value))
  if (Math.abs(value) >= 1) return String(parseFloat(value.toPrecision(6)))
  if (Math.abs(value) >= 0.01) return String(parseFloat(value.toPrecision(3)))
  return String(parseFloat(value.toPrecision(2)))
}

// ── Калибровка подложки ──────────────────────────────────────────────

export function toScaleSpace(value, scaleType) {
  return scaleType === 'log' ? Math.log10(value) : value
}

export function fromScaleSpace(value, scaleType) {
  return scaleType === 'log' ? 10 ** value : value
}

function calibrationSegments(calAxis) {
  if (!calAxis) return []
  if (calAxis.scale_type === 'piecewise'
    && Array.isArray(calAxis.segments) && calAxis.segments.length === 2) {
    return calAxis.segments
  }
  return [{ scale_type: calAxis.scale_type, refs: calAxis.refs }]
}

function pixelToDataSegment(px, segment) {
  if (!segment) return null
  const [r1, r2] = segment.refs ?? []
  if (!r1 || !r2 || r1.px === r2.px) return null
  const t = (px - r1.px) / (r2.px - r1.px)
  if (segment.scale_type === 'log') {
    if (r1.value <= 0 || r2.value <= 0) return null
    const v = 10 ** (Math.log10(r1.value) + t * (Math.log10(r2.value) - Math.log10(r1.value)))
    return Number.isFinite(v) ? v : null
  }
  const v = r1.value + t * (r2.value - r1.value)
  return Number.isFinite(v) ? v : null
}

function dataToPixelSegment(value, segment) {
  if (!segment) return null
  const [r1, r2] = segment.refs ?? []
  if (!r1 || !r2 || r1.value === r2.value) return null
  if (segment.scale_type === 'log' && (r1.value <= 0 || r2.value <= 0 || value <= 0)) return null
  const v1 = toScaleSpace(r1.value, segment.scale_type)
  const v2 = toScaleSpace(r2.value, segment.scale_type)
  const v = toScaleSpace(value, segment.scale_type)
  const t = (v - v1) / (v2 - v1)
  const px = r1.px + t * (r2.px - r1.px)
  return Number.isFinite(px) ? px : null
}

export function pixelToData(px, calAxis) {
  if (!calAxis) return null
  const segments = calibrationSegments(calAxis)
  if (!segments.length) return null
  if (segments.length === 1) return pixelToDataSegment(px, segments[0])
  const low = segments[0]
  const breakPx = low.refs[1].px
  const lowStartPx = low.refs[0].px
  const useLow = breakPx >= lowStartPx ? px <= breakPx : px >= breakPx
  return pixelToDataSegment(px, useLow ? low : segments[1])
}

export function dataToPixel(value, calAxis) {
  if (!calAxis) return null
  const segments = calibrationSegments(calAxis)
  if (!segments.length) return null
  if (segments.length === 1) return dataToPixelSegment(value, segments[0])
  const breakValue = segments[0].refs[1].value
  return dataToPixelSegment(value, value <= breakValue ? segments[0] : segments[1])
}

/**
 * Аффинное преобразование изображения из пикселей исходника в координаты
 * SVG-поля (при совпадающих типах шкал калибровки и осей).
 * Возвращает matrix(sx 0 0 sy tx ty).
 */
function buildCalibrationAxisMap(calAxis, axisScale, isX, imageSize) {
  const segments = calibrationSegments(calAxis)
  if (!segments.length) return null
  const maps = []
  for (const seg of segments) {
    const [r1, r2] = seg.refs ?? []
    if (!r1 || !r2 || r1.px === r2.px) return null
    const s1 = axisScale(r1.value)
    const s2 = axisScale(r2.value)
    if (![s1, s2].every(Number.isFinite)) return null
    const slope = (s2 - s1) / (r2.px - r1.px)
    const offset = s1 - slope * r1.px
    if (![slope, offset].every(Number.isFinite)) return null
    maps.push({ slope, offset })
  }
  let pxRanges
  if (segments.length > 1) {
    const breakPx = segments[0].refs[1].px
    const b = Math.max(0, Math.min(imageSize, breakPx))
    pxRanges = isX ? [[0, b], [b, imageSize]] : [[b, imageSize], [0, b]]
  } else {
    pxRanges = [[0, imageSize]]
  }
  return { maps, pxRanges }
}

function mapRange(range, map) {
  const a = map.slope * range[0] + map.offset
  const b = map.slope * range[1] + map.offset
  return [Math.min(a, b), Math.max(a, b)]
}

export function calibrationImageTransform(calibration, xScale, yScale) {
  if (!calibration || !xScale || !yScale) return null
  const { x, y, image_width: imgW, image_height: imgH } = calibration
  const xMap = buildCalibrationAxisMap(x, xScale, true, imgW)
  const yMap = buildCalibrationAxisMap(y, yScale, false, imgH)
  if (!xMap || !yMap) return null
  if (xMap.maps.length === 1 && yMap.maps.length === 1) {
    const sx = xMap.maps[0].slope
    const sy = yMap.maps[0].slope
    const tx = xMap.maps[0].offset
    const ty = yMap.maps[0].offset
    return {
      matrix: `matrix(${sx} 0 0 ${sy} ${tx} ${ty})`,
      slopeX: sx, slopeY: sy, tx, ty,
      width: imgW, height: imgH,
    }
  }
  const segments = []
  xMap.maps.forEach((xm, xi) => {
    const xr = mapRange(xMap.pxRanges[xi], xm)
    yMap.maps.forEach((ym, yi) => {
      const yr = mapRange(yMap.pxRanges[yi], ym)
      const w = xr[1] - xr[0]
      const h = yr[1] - yr[0]
      if (!(w > 0 && h > 0)) return
      segments.push({
        matrix: `matrix(${xm.slope} 0 0 ${ym.slope} ${xm.offset} ${ym.offset})`,
        clip: { x: xr[0], y: yr[0], w, h },
        slopeX: xm.slope, slopeY: ym.slope, tx: xm.offset, ty: ym.offset,
      })
    })
  })
  return { segments, width: imgW, height: imgH }
}

function logOrLinSpan(a, b, scaleType) {
  const v1 = scaleType === 'log' ? (a > 0 ? Math.log10(a) : NaN) : a
  const v2 = scaleType === 'log' ? (b > 0 ? Math.log10(b) : NaN) : b
  const span = Math.abs(v2 - v1)
  return Number.isFinite(span) ? span : 0
}

/**
 * Пропорции поля графика по откалиброванной подложке. База — размеры
 * области plot_px в пикселях изображения; они не зависят от текущих min/max
 * осей, поэтому правка диапазона одной оси не меняет масштаб другой.
 */
export function calibrationAspectRatio(calibration, xAxis, yAxis) {
  if (!calibration) return null
  // Пропорции поля привязаны к области подложки (plot_px), а не к текущим
  // min/max осей. Иначе расширение диапазона одной оси сжимало/растягивало
  // всё поле целиком и «масштаб» картинки зависел от правок границ.
  const plot = calibration.plot_px
  if (plot && plot.right > plot.left && plot.bottom > plot.top) {
    const aspect = (plot.right - plot.left) / (plot.bottom - plot.top)
    return Number.isFinite(aspect) && aspect > 0 ? aspect : null
  }
  if (!xAxis || !yAxis) return null
  const hasPiecewise = Boolean(
    xAxis.piecewise || yAxis.piecewise
    || calibration.x?.scale_type === 'piecewise'
    || calibration.y?.scale_type === 'piecewise',
  )
  if (hasPiecewise) return null
  const spanX = logOrLinSpan(xAxis.min, xAxis.max, xAxis.scale_type)
  const spanY = logOrLinSpan(yAxis.min, yAxis.max, yAxis.scale_type)
  const refSpanX = logOrLinSpan(
    calibration.x.refs[0].value, calibration.x.refs[1].value, calibration.x.scale_type,
  )
  const refSpanY = logOrLinSpan(
    calibration.y.refs[0].value, calibration.y.refs[1].value, calibration.y.scale_type,
  )
  const pxSpanX = Math.abs(calibration.x.refs[1].px - calibration.x.refs[0].px)
  const pxSpanY = Math.abs(calibration.y.refs[1].px - calibration.y.refs[0].px)
  if (!(spanX > 0 && spanY > 0 && refSpanX > 0 && refSpanY > 0 && pxSpanX > 0 && pxSpanY > 0)) {
    return null
  }
  const ratioX = refSpanX / pxSpanX
  const ratioY = refSpanY / pxSpanY
  const aspect = (spanX * ratioY) / (spanY * ratioX)
  return Number.isFinite(aspect) && aspect > 0 ? aspect : null
}

export function dataToImagePixel(data, calibration) {
  if (!calibration) return null
  const px = dataToPixel(data.x, calibration.x)
  const py = dataToPixel(data.y, calibration.y)
  if (px == null || py == null) return null
  return { px, py }
}

export function imagePixelToData(px, py, calibration) {
  if (!calibration) return null
  const x = pixelToData(px, calibration.x)
  const y = pixelToData(py, calibration.y)
  if (x == null || y == null) return null
  return { x, y }
}

/**
 * Границы осей, вычисленные из трёхлинейной калибровки:
 * нижняя граница задана значением, верхняя — экстраполяцией по внешней
 * границе поля графика.
 */
export function getCalibrationAxisValues(calibration) {
  if (!calibration?.x || !calibration?.y || !calibration?.plot_px) return null
  if (calibration.x.lower_value === undefined || calibration.y.lower_value === undefined) return null
  const xMin = calibration.x.lower_value
  const xMax = calibration.x.manual
    ? calibration.x.upper_value
    : pixelToData(calibration.plot_px.right, calibration.x)
  const yMin = calibration.y.lower_value
  const yMax = calibration.y.manual
    ? calibration.y.upper_value
    : pixelToData(calibration.plot_px.top, calibration.y)
  if (![xMin, xMax, yMin, yMax].every(Number.isFinite)) return null
  if (!(xMax > xMin && yMax > yMin)) return null
  return { xMin, xMax, yMin, yMax }
}

/**
 * Переводит пиксель подложки в координаты данных слоя layerType.
 * Калибровка задаёт значения первичных осей; доля поля графика переводится
 * в значение соответствующей оси слоя (важно для КПД/мощности со своими осями).
 */
export function imagePixelToLayerData(px, py, calibration, axes, layerType = 'PRESSURE') {
  if (!calibration || !axes) return null
  const primary = getPrimaryAxes(axes)
  if (!primary.xAxis || !primary.yAxis) return null
  const base = createBaseScales(axes, 1, 1)
  const primaryX = base[primary.xAxis.id]
  const primaryY = base[primary.yAxis.id]
  if (!primaryX || !primaryY) return null
  const pxDataX = pixelToData(px, calibration.x)
  const pxDataY = pixelToData(py, calibration.y)
  if (pxDataX == null || pxDataY == null) return null
  const fracX = primaryX(pxDataX)
  const fracY = primaryY(pxDataY)
  if (!Number.isFinite(fracX) || !Number.isFinite(fracY)) return null
  const layer = getLayerAxes(axes, layerType)
  const layerX = base[layer.xAxis?.id]
  const layerY = base[layer.yAxis?.id]
  if (!layerX || !layerY) return null
  const x = layerX.invert(fracX)
  const y = layerY.invert(fracY)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return { x, y }
}

export function resolveAnnotationAnchor(annotation, curves) {
  const curve = curves.find(c => c.id != null && String(c.id) === String(annotation.curve_id))
  if (curve && annotation.point_index != null && curve.points?.[annotation.point_index]) {
    const p = curve.points[annotation.point_index]
    return { x: p.x, y: p.y, curve, layerType: curve.curve_type }
  }
  return {
    x: annotation.anchor?.x ?? annotation.label?.x ?? 0,
    y: annotation.anchor?.y ?? annotation.label?.y ?? 0,
    curve,
    layerType: curve?.curve_type ?? annotation.layer_type ?? 'PRESSURE',
  }
}
