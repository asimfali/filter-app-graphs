// Точки привязки выносок к кривой: сэмплирование того же сплайна, что
// рисуется на графике, с исключением концов кривой (там лежат точки
// редактирования) и проекция курсора на кривую для перетаскивания якоря.
import { line as d3Line, curveLinear, curveMonotoneX } from 'd3-shape'

export const CURVE_ANCHOR_END_MARGIN_PX = 12
export const CURVE_ANCHOR_STEP_PX = 16
export const DEFAULT_CURVE_ANCHOR_FRACTION = 0.82

function cubicPoint(p0, c1, c2, p3, t) {
  const mt = 1 - t
  const a = mt * mt * mt
  const b = 3 * mt * mt * t
  const c = 3 * mt * t * t
  const d = t * t * t
  return {
    px: a * p0.px + b * c1.px + c * c2.px + d * p3.px,
    py: a * p0.py + b * c1.py + c * c2.py + d * p3.py,
  }
}

/**
 * Сэмплирует кривую в экранных пикселях (как её рисует LinePath/D3) и
 * возвращает точки с накопленной длиной дуги s. В data-координаты
 * переводит через invert переданных шкал.
 */
export function sampleCurveOnScreen(
  points,
  xScale,
  yScale,
  interpolation = 'spline',
  samplesPerSegment = 8,
) {
  if (!Array.isArray(points) || points.length === 0 || !xScale || !yScale) return []
  const sorted = [...points]
    .filter(p => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
    .sort((a, b) => a.x - b.x)
  if (!sorted.length) return []

  const pixels = sorted.map(p => ({
    px: xScale(p.x),
    py: yScale(p.y),
  })).filter(p => Number.isFinite(p.px) && Number.isFinite(p.py))
  if (!pixels.length) return []

  if (pixels.length === 1) {
    const p = pixels[0]
    const x = xScale.invert(p.px)
    const y = yScale.invert(p.py)
    return [{
      px: p.px, py: p.py, s: 0,
      x: Number.isFinite(x) ? x : sorted[0].x,
      y: Number.isFinite(y) ? y : sorted[0].y,
    }]
  }

  const raw = []
  const pushPoint = (px, py) => {
    if (!Number.isFinite(px) || !Number.isFinite(py)) return
    const prev = raw[raw.length - 1]
    if (prev) {
      const d = Math.hypot(px - prev.px, py - prev.py)
      if (d < 1e-6) return
      raw.push({ px, py, s: prev.s + d })
    } else {
      raw.push({ px, py, s: 0 })
    }
  }

  const curveFactory = interpolation === 'linear' ? curveLinear : curveMonotoneX
  const context = {
    moveTo(px, py) {
      raw.length = 0
      pushPoint(px, py)
    },
    lineTo(px, py) {
      pushPoint(px, py)
    },
    bezierCurveTo(c1x, c1y, c2x, c2y, px, py) {
      const p0 = raw[raw.length - 1] || { px: c1x, py: c1y }
      const c1 = { px: c1x, py: c1y }
      const c2 = { px: c2x, py: c2y }
      const p3 = { px, py }
      const steps = Math.max(2, samplesPerSegment)
      for (let i = 1; i <= steps; i++) {
        const pt = cubicPoint(p0, c1, c2, p3, i / steps)
        pushPoint(pt.px, pt.py)
      }
    },
    closePath() {},
  }

  try {
    d3Line()
      .x(d => d.px)
      .y(d => d.py)
      .curve(curveFactory)
      .context(context)(pixels)
  } catch {
    // На случай несовместимого контекста — хотя бы линейный скелет.
    raw.length = 0
    for (const p of pixels) pushPoint(p.px, p.py)
  }

  if (!raw.length) return []
  return raw.map(p => {
    const x = xScale.invert(p.px)
    const y = yScale.invert(p.py)
    return {
      px: p.px,
      py: p.py,
      s: p.s,
      x: Number.isFinite(x) ? x : sorted[0].x,
      y: Number.isFinite(y) ? y : sorted[0].y,
    }
  })
}

export function getCurveArcRange(samples, marginPx = CURVE_ANCHOR_END_MARGIN_PX) {
  if (!samples?.length) return { minArc: 0, maxArc: 0, total: 0 }
  const total = samples[samples.length - 1].s
  if (!(total > 0)) return { minArc: 0, maxArc: 0, total: 0 }
  const margin = Math.min(Math.max(0, marginPx), total / 4)
  return { minArc: margin, maxArc: total - margin, total }
}

export function curvePointAtArc(samples, arc, xScale, yScale) {
  if (!samples?.length || !xScale || !yScale) return null
  if (samples.length === 1) {
    const p = samples[0]
    const x = xScale.invert(p.px)
    const y = yScale.invert(p.py)
    return {
      px: p.px, py: p.py, arc: p.s,
      x: Number.isFinite(x) ? x : p.x,
      y: Number.isFinite(y) ? y : p.y,
    }
  }
  let hi = samples.length - 1
  if (arc <= samples[0].s) hi = 1
  else if (arc >= samples[hi].s) hi = samples.length - 1
  else {
    let lo = 0
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1
      if (samples[mid].s < arc) lo = mid
      else hi = mid
    }
  }
  const a = samples[Math.max(0, hi - 1)]
  const b = samples[hi]
  const span = b.s - a.s
  const t = span > 1e-9 ? Math.max(0, Math.min(1, (arc - a.s) / span)) : 0
  const px = a.px + (b.px - a.px) * t
  const py = a.py + (b.py - a.py) * t
  const x = xScale.invert(px)
  const y = yScale.invert(py)
  return {
    px,
    py,
    arc,
    x: Number.isFinite(x) ? x : a.x,
    y: Number.isFinite(y) ? y : a.y,
  }
}

/**
 * Кандидаты для якоря выноски: точки на кривой, кроме её концов.
 */
export function sampleInteriorCurveAnchors(
  points,
  xScale,
  yScale,
  interpolation = 'spline',
  {
    marginPx = CURVE_ANCHOR_END_MARGIN_PX,
    stepPx = CURVE_ANCHOR_STEP_PX,
    maxCount = 64,
  } = {},
) {
  const samples = sampleCurveOnScreen(points, xScale, yScale, interpolation)
  if (!samples.length) return []
  const { minArc, maxArc, total } = getCurveArcRange(samples, marginPx)
  if (!(total > 0)) {
    const p = samples[0]
    const x = xScale.invert(p.px)
    const y = yScale.invert(p.py)
    return [{
      px: p.px, py: p.py, arc: 0,
      x: Number.isFinite(x) ? x : p.x,
      y: Number.isFinite(y) ? y : p.y,
    }]
  }
  const span = maxArc - minArc
  const count = Math.max(
    2,
    Math.min(maxCount, Math.ceil(span / Math.max(4, stepPx)) + 1),
  )
  const result = []
  for (let i = 0; i < count; i++) {
    const arc = minArc + span * (i / (count - 1))
    const pt = curvePointAtArc(samples, arc, xScale, yScale)
    if (pt) result.push(pt)
  }
  return result
}

export function defaultCurveAnchorPoint(
  points,
  xScale,
  yScale,
  interpolation = 'spline',
  {
    marginPx = CURVE_ANCHOR_END_MARGIN_PX,
    fraction = DEFAULT_CURVE_ANCHOR_FRACTION,
  } = {},
) {
  const samples = sampleCurveOnScreen(points, xScale, yScale, interpolation)
  if (!samples.length) return null
  const { minArc, maxArc, total } = getCurveArcRange(samples, marginPx)
  if (!(total > 0)) {
    const p = samples[0]
    const x = xScale.invert(p.px)
    const y = yScale.invert(p.py)
    return {
      px: p.px, py: p.py,
      x: Number.isFinite(x) ? x : p.x,
      y: Number.isFinite(y) ? y : p.y,
    }
  }
  const arc = Math.max(minArc, Math.min(maxArc, total * fraction))
  return curvePointAtArc(samples, arc, xScale, yScale)
}

/**
 * Ближайшая точка кривой к курсору в экранных пикселях, но только внутри
 * допустимого интервала (без концов кривой).
 */
export function projectPointToCurve(
  points,
  px,
  py,
  xScale,
  yScale,
  interpolation = 'spline',
  { marginPx = CURVE_ANCHOR_END_MARGIN_PX } = {},
) {
  const samples = sampleCurveOnScreen(points, xScale, yScale, interpolation)
  if (!samples.length) return null
  const { minArc, maxArc } = getCurveArcRange(samples, marginPx)
  if (samples.length === 1) {
    const p = samples[0]
    const x = xScale.invert(p.px)
    const y = yScale.invert(p.py)
    return {
      px: p.px, py: p.py, arc: 0,
      x: Number.isFinite(x) ? x : p.x,
      y: Number.isFinite(y) ? y : p.y,
    }
  }

  let best = null
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]
    const b = samples[i]
    const spanArc = b.s - a.s
    if (!(spanArc > 1e-9)) continue
    const loArc = Math.max(a.s, minArc)
    const hiArc = Math.min(b.s, maxArc)
    if (loArc > hiArc + 1e-9) continue
    const loT = Math.max(0, Math.min(1, (loArc - a.s) / spanArc))
    const hiT = Math.max(0, Math.min(1, (hiArc - a.s) / spanArc))
    const dx = b.px - a.px
    const dy = b.py - a.py
    const len2 = dx * dx + dy * dy
    let t = len2 > 1e-9 ? ((px - a.px) * dx + (py - a.py) * dy) / len2 : loT
    t = Math.max(loT, Math.min(hiT, t))
    const qx = a.px + dx * t
    const qy = a.py + dy * t
    const dist = Math.hypot(px - qx, py - qy)
    if (!best || dist < best.dist) {
      const arc = a.s + spanArc * t
      const x = xScale.invert(qx)
      const y = yScale.invert(qy)
      best = {
        dist,
        px: qx,
        py: qy,
        arc,
        x: Number.isFinite(x) ? x : a.x,
        y: Number.isFinite(y) ? y : a.y,
      }
    }
  }
  return best
}
