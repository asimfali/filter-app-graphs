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

export function buildScale(scaleType, domain, range, { clamp = true } = {}) {
  let [a, b] = domain
  const isLog = scaleType === 'log'
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    a = isLog ? 0.3 : 0
    b = isLog ? 2 : 1
  }
  if (isLog) {
    if (a <= 0) a = Math.min(MIN_LOG_DOMAIN, Math.abs(b) * 0.01 || MIN_LOG_DOMAIN)
    if (a <= 0) a = MIN_LOG_DOMAIN
    if (b <= 0) b = a * 10
  }
  if (!(a < b)) {
    if (isLog) b = a * 10
    else b = a + 1
  }
  return isLog
    ? scaleLog({ domain: [a, b], range, base: 10, clamp })
    : scaleLinear({ domain: [a, b], range, clamp })
}

export function createBaseScales(axes, innerW, innerH) {
  const scales = {}
  const items = axes?.items ?? []
  const derivedAxes = []
  for (const axis of items) {
    if (axis.derived) {
      derivedAxes.push(axis)
      continue
    }
    const range = isXAxis(axis) ? [0, innerW] : [innerH, 0]
    scales[axis.id] = buildScale(axis.scale_type, [axis.min, axis.max], range)
  }
  // Производная ось использует ту же физическую шкалу, что и первичная:
  // пиксель значения v = baseScale(обратный_пересчёт(v)).
  for (const axis of derivedAxes) {
    const baseAxis = getAxisById(axes, axis.derived?.base_axis)
    const baseScale = baseAxis ? scales[baseAxis.id] : null
    const transform = baseScale ? createDerivedTransform(axis, baseAxis) : null
    const range = isXAxis(axis) ? [0, innerW] : [innerH, 0]
    if (baseScale && transform && !transform.error) {
      const scale = value => baseScale(transform.inverse(value))
      scale.invert = pixel => transform.evaluate(baseScale.invert(pixel))
      scales[axis.id] = scale
    } else {
      scales[axis.id] = buildScale(axis.scale_type, [axis.min, axis.max], range)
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
export function createViewScales(axes, innerW, innerH, view) {
  const baseScales = createBaseScales(axes, innerW, innerH)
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
    const base = baseScales[axis.id]
    if (!base) continue
    if (isXAxis(axis)) {
      const min = base.invert(v.x0)
      const max = base.invert(v.x0 + w)
      domains[axis.id] = [min, max]
      // clamp:false — точки вне видимой области уходят за границы поля
      // и обрезаются clipPath, а не «прилипают» к краю и не ломают кривые.
      scales[axis.id] = buildScale(axis.scale_type, [min, max], [0, innerW], { clamp: false })
    } else {
      const topVal = base.invert(v.y0)
      const bottomVal = base.invert(v.y0 + h)
      domains[axis.id] = [bottomVal, topVal]
      scales[axis.id] = buildScale(axis.scale_type, [bottomVal, topVal], [innerH, 0], { clamp: false })
    }
  }

  for (const axis of derivedAxes) {
    const baseAxis = getAxisById(axes, axis.derived?.base_axis)
    const baseVisible = baseAxis ? scales[baseAxis.id] : null
    const baseDomain = baseAxis ? domains[baseAxis.id] : null
    const transform = baseAxis ? createDerivedTransform(axis, baseAxis) : null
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
    const fallback = buildScale(axis.scale_type, [axis.min, axis.max], range)
    if (isXAxis(axis)) {
      const min = fallback.invert(v.x0)
      const max = fallback.invert(v.x0 + w)
      domains[axis.id] = [min, max]
      scales[axis.id] = buildScale(axis.scale_type, [min, max], [0, innerW], { clamp: false })
    } else {
      const topVal = fallback.invert(v.y0)
      const bottomVal = fallback.invert(v.y0 + h)
      domains[axis.id] = [bottomVal, topVal]
      scales[axis.id] = buildScale(axis.scale_type, [bottomVal, topVal], [innerH, 0], { clamp: false })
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

export function pixelToData(px, calAxis) {
  if (!calAxis) return null
  const [r1, r2] = calAxis.refs
  if (!r1 || !r2 || r1.px === r2.px) return null
  const t = (px - r1.px) / (r2.px - r1.px)
  if (calAxis.scale_type === 'log') {
    if (r1.value <= 0 || r2.value <= 0) return null
    const v = fromScaleSpace(toScaleSpace(r1.value, 'log') + t * (toScaleSpace(r2.value, 'log') - toScaleSpace(r1.value, 'log')), 'log')
    return Number.isFinite(v) ? v : null
  }
  const v = r1.value + t * (r2.value - r1.value)
  return Number.isFinite(v) ? v : null
}

export function dataToPixel(value, calAxis) {
  if (!calAxis) return null
  const [r1, r2] = calAxis.refs
  if (!r1 || !r2 || r1.value === r2.value) return null
  if (calAxis.scale_type === 'log' && (r1.value <= 0 || r2.value <= 0 || value <= 0)) return null
  const v1 = toScaleSpace(r1.value, calAxis.scale_type)
  const v2 = toScaleSpace(r2.value, calAxis.scale_type)
  const v = toScaleSpace(value, calAxis.scale_type)
  const t = (v - v1) / (v2 - v1)
  const px = r1.px + t * (r2.px - r1.px)
  return Number.isFinite(px) ? px : null
}

/**
 * Аффинное преобразование изображения из пикселей исходника в координаты
 * SVG-поля (при совпадающих типах шкал калибровки и осей).
 * Возвращает matrix(sx 0 0 sy tx ty).
 */
export function calibrationImageTransform(calibration, xScale, yScale) {
  if (!calibration || !xScale || !yScale) return null
  const { x, y, image_width: imgW, image_height: imgH } = calibration
  const [x1, x2] = x.refs
  const [y1, y2] = y.refs
  const sx1 = xScale(x1.value)
  const sx2 = xScale(x2.value)
  const sy1 = yScale(y1.value)
  const sy2 = yScale(y2.value)
  if (![sx1, sx2, sy1, sy2].every(Number.isFinite)) return null
  const slopeX = (sx2 - sx1) / (x2.px - x1.px)
  const tx = sx1 - slopeX * x1.px
  const slopeY = (sy2 - sy1) / (y2.px - y1.px)
  const ty = sy1 - slopeY * y1.px
  if (![slopeX, slopeY, tx, ty].every(Number.isFinite)) return null
  return {
    matrix: `matrix(${slopeX} 0 0 ${slopeY} ${tx} ${ty})`,
    slopeX, slopeY, tx, ty,
    width: imgW, height: imgH,
  }
}

function logOrLinSpan(a, b, scaleType) {
  const v1 = scaleType === 'log' ? (a > 0 ? Math.log10(a) : NaN) : a
  const v2 = scaleType === 'log' ? (b > 0 ? Math.log10(b) : NaN) : b
  const span = Math.abs(v2 - v1)
  return Number.isFinite(span) ? span : 0
}

/**
 * Желаемое соотношение сторон поля графика, при котором подложка
 * отображается без искажения пропорций (одинаковый масштаб по X и Y).
 */
export function calibrationAspectRatio(calibration, xAxis, yAxis) {
  if (!calibration || !xAxis || !yAxis) return null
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
  const xMax = pixelToData(calibration.plot_px.right, calibration.x)
  const yMin = calibration.y.lower_value
  const yMax = pixelToData(calibration.plot_px.top, calibration.y)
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
