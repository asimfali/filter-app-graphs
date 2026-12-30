// Геометрия и автоматическая раскладка подписей (меток кривых и выносок).
// Модуль не зависит от React/DOM: размер текста можно передать замерщиком,
// а без него используется приближение по длине строки.

export const LABEL_PAD_X = 3
export const LABEL_PAD_Y = 2
export const LABEL_SHELF_GAP = 2
export const BADGE_PAD_X = 6
export const BADGE_PAD_Y = 3
export const BADGE_CORNER_RADIUS = 6
export const LABEL_FONT_HEIGHT_FACTOR = 1.15
export const MIN_LEADER_LENGTH_PX = 14
export const MIN_LEADER_SLOPE_PX = 4
export const MIN_LEADER_OFFSET_PX = Math.ceil(MIN_LEADER_LENGTH_PX / Math.SQRT2)

function finiteNumber(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function estimateTextWidth(text, fontSize = 10) {
  const length = String(text ?? '').length
  return Math.max(8, length * fontSize * 0.62)
}

// Замер текста через canvas. В jsdom/без canvas откатываемся на оценку.
export function createTextMeasurer(fontFamily = '"GOST Type B", sans-serif', fontWeight = 400) {
  let canvas = null
  let ctx = null
  try {
    const isJsdom = typeof navigator !== 'undefined'
      && /jsdom/i.test(String(navigator.userAgent || ''))
    if (!isJsdom && typeof document !== 'undefined') {
      canvas = document.createElement('canvas')
      ctx = canvas.getContext?.('2d') ?? null
    }
  } catch {
    ctx = null
  }
  const measure = (text, fontSize = 10) => {
    const fallback = estimateTextWidth(text, fontSize)
    if (!ctx) return fallback
    try {
      ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`
      const width = ctx.measureText(String(text ?? '')).width
      return Number.isFinite(width) && width > 0 ? width : fallback
    } catch {
      return fallback
    }
  }
  // Вертикальные метрики нужны, чтобы высота подложки/полки считалась по
  // фактическому шрифту, а не по фиксированному множителю 1.15 (он не
  // покрывает, например, Verdana/Segoe UI-подстановки).
  measure.getVerticalMetrics = (text, fontSize = 10) => {
    if (!ctx) return null
    try {
      ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`
      const metrics = ctx.measureText(String(text ?? ''))
      const ascent = Number(metrics.fontBoundingBoxAscent)
      const descent = Number(metrics.fontBoundingBoxDescent)
      if (Number.isFinite(ascent) && ascent > 0 && Number.isFinite(descent) && descent >= 0) {
        return { ascent, descent }
      }
      const actualAscent = Number(metrics.actualBoundingBoxAscent)
      const actualDescent = Number(metrics.actualBoundingBoxDescent)
      if (Number.isFinite(actualAscent) && actualAscent > 0
        && Number.isFinite(actualDescent) && actualDescent >= 0) {
        return { ascent: actualAscent, descent: actualDescent }
      }
    } catch {
      // Браузер без fontBoundingBox/actualBoundingBox — используем fallback.
    }
    return null
  }
  return measure
}

export function measureLabelWidth(text, fontSize = 10, measureText = null) {
  let width = null
  if (typeof measureText === 'function') {
    try {
      width = measureText(text, fontSize)
    } catch {
      width = null
    }
  }
  if (!Number.isFinite(width) || width <= 0) width = estimateTextWidth(text, fontSize)
  return width
}

function measureLabelVertical(text, fontSize, measureText) {
  if (typeof measureText?.getVerticalMetrics !== 'function') return null
  try {
    const metrics = measureText.getVerticalMetrics(text, fontSize)
    const ascent = Number(metrics?.ascent)
    const descent = Number(metrics?.descent)
    if (Number.isFinite(ascent) && ascent > 0 && Number.isFinite(descent) && descent >= 0) {
      return { ascent, descent }
    }
  } catch {
    // Не ломаем раскладку из-за нестандартного замерщика.
  }
  return null
}

function nearestPointOnRect(x, y, rect) {
  return {
    x: Math.max(rect.x, Math.min(x, rect.x + rect.width)),
    y: Math.max(rect.y, Math.min(y, rect.y + rect.height)),
  }
}

function getLabelSize(text, fontSize, showLeader, measureText, variant = 'shelf') {
  const isBadge = variant === 'badge'
  const padX = isBadge ? BADGE_PAD_X : LABEL_PAD_X
  const padY = isBadge ? BADGE_PAD_Y : LABEL_PAD_Y
  const textWidth = measureLabelWidth(text, fontSize, measureText)
  const vertical = measureLabelVertical(text, fontSize, measureText)
  const fontHeight = vertical
    ? vertical.ascent + vertical.descent
    : fontSize * LABEL_FONT_HEIGHT_FACTOR
  const width = textWidth + padX * 2
  // У badge нет полки, поэтому и резервировать под неё высоту не нужно.
  const height = fontHeight + padY * 2
    + (!isBadge && showLeader ? LABEL_SHELF_GAP + 1 : 0)
  return { textWidth, fontHeight, width, height, vertical, padX, padY }
}

/**
 * Строит геометрию подписи с полкой для заданной позиции текста (labelX/labelY —
 * левый край и вертикальная середина текста) и якоря.
 */
export function computeLabelGeometry({
  text = '',
  fontSize = 10,
  labelX = 0,
  labelY = 0,
  anchorX = labelX,
  anchorY = labelY,
  showLeader = true,
  measureText = null,
  variant = 'shelf',
}) {
  const isBadge = variant === 'badge'
  const size = getLabelSize(text, fontSize, showLeader !== false, measureText, variant)
  const lx = finiteNumber(labelX, 0)
  const ly = finiteNumber(labelY, 0)
  const ax = finiteNumber(anchorX, lx)
  const ay = finiteNumber(anchorY, ly)
  const boxX = lx - size.padX
  const boxY = ly - size.fontHeight / 2 - size.padY
  const boxW = size.width
  const boxH = size.height
  const shelfY = ly + size.fontHeight / 2 + LABEL_SHELF_GAP
  // При известных метриках шрифта центрируем именно межстрочный бокс шрифта
  // и рисуем от alphabetic baseline. Иначе прежний dominant-baseline="middle".
  const textBaselineY = size.vertical
    ? ly + (size.vertical.ascent - size.vertical.descent) / 2
    : ly
  const dominantBaseline = size.vertical ? 'alphabetic' : 'middle'
  const hasLeader = showLeader !== false

  let shelf = null
  let leader = null
  if (hasLeader) {
    if (isBadge) {
      // Плашка без полки: лидер идёт к ближайшей точке её края.
      const nearest = nearestPointOnRect(ax, ay, { x: boxX, y: boxY, width: boxW, height: boxH })
      leader = { x1: ax, y1: ay, x2: nearest.x, y2: nearest.y }
    } else {
      // Лидер строго под 45°: горизонтальный вынос равен вертикальному.
      // Полка под текстом продлевается до точки встречи с 45°-линией.
      const absDy = Math.abs(shelfY - ay)
      const centerX = boxX + boxW / 2
      const rightX = ax + absDy
      const leftX = ax - absDy
      const attachX = Math.abs(rightX - centerX) <= Math.abs(leftX - centerX)
        ? rightX
        : leftX
      shelf = {
        x1: Math.min(boxX, attachX),
        y1: shelfY,
        x2: Math.max(boxX + boxW, attachX),
        y2: shelfY,
      }
      leader = { x1: ax, y1: ay, x2: attachX, y2: shelfY }
    }
  }

  return {
    labelX: lx,
    labelY: ly,
    textBaselineY,
    dominantBaseline,
    variant: isBadge ? 'badge' : 'shelf',
    textWidth: size.textWidth,
    fontHeight: size.fontHeight,
    boxX,
    boxY,
    boxW,
    boxH,
    box: { x: boxX, y: boxY, width: boxW, height: boxH },
    anchor: { x: ax, y: ay },
    shelf,
    leader,
  }
}

function rectsOverlap(a, b, gap = 0) {
  return a.x < b.x + b.width + gap
    && a.x + a.width + gap > b.x
    && a.y < b.y + b.height + gap
    && a.y + a.height + gap > b.y
}

function pointInRect(p, rect, pad = 0) {
  return p.x >= rect.x - pad
    && p.x <= rect.x + rect.width + pad
    && p.y >= rect.y - pad
    && p.y <= rect.y + rect.height + pad
}

function orientation(a, b, c) {
  const value = (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y)
  if (Math.abs(value) < 1e-9) return 0
  return value > 0 ? 1 : 2
}

function onSegment(a, b, c) {
  return b.x <= Math.max(a.x, c.x) + 1e-9
    && b.x >= Math.min(a.x, c.x) - 1e-9
    && b.y <= Math.max(a.y, c.y) + 1e-9
    && b.y >= Math.min(a.y, c.y) - 1e-9
}

function segmentsIntersect(p1, q1, p2, q2) {
  const o1 = orientation(p1, q1, p2)
  const o2 = orientation(p1, q1, q2)
  const o3 = orientation(p2, q2, p1)
  const o4 = orientation(p2, q2, q1)
  if (o1 !== o2 && o3 !== o4) return true
  if (o1 === 0 && onSegment(p1, p2, q1)) return true
  if (o2 === 0 && onSegment(p1, q2, q1)) return true
  if (o3 === 0 && onSegment(p2, p1, q2)) return true
  if (o4 === 0 && onSegment(p2, q1, q2)) return true
  return false
}

function segmentIntersectsRect(a, b, rect, pad = 0) {
  const expanded = {
    x: rect.x - pad,
    y: rect.y - pad,
    width: rect.width + pad * 2,
    height: rect.height + pad * 2,
  }
  if (pointInRect(a, expanded) || pointInRect(b, expanded)) return true
  const p1 = { x: expanded.x, y: expanded.y }
  const p2 = { x: expanded.x + expanded.width, y: expanded.y }
  const p3 = { x: expanded.x + expanded.width, y: expanded.y + expanded.height }
  const p4 = { x: expanded.x, y: expanded.y + expanded.height }
  return segmentsIntersect(a, b, p1, p2)
    || segmentsIntersect(a, b, p2, p3)
    || segmentsIntersect(a, b, p3, p4)
    || segmentsIntersect(a, b, p4, p1)
}

function segmentFromGeometry(segment) {
  if (!segment) return null
  return {
    a: { x: segment.x1, y: segment.y1 },
    b: { x: segment.x2, y: segment.y2 },
  }
}

function countCurveCrossings(segment, avoidLines, skipLineId) {
  if (!segment || !Array.isArray(avoidLines) || !avoidLines.length) return 0
  let count = 0
  for (const line of avoidLines) {
    if (!line || !Array.isArray(line.segments) || !line.segments.length) continue
    if (skipLineId != null && line.id != null
      && String(line.id) === String(skipLineId)) continue
    let crossed = false
    for (const other of line.segments) {
      if (!other?.a || !other?.b) continue
      if (segmentsIntersect(segment.a, segment.b, other.a, other.b)) {
        crossed = true
        break
      }
    }
    if (crossed) count++
  }
  return count
}

function buildCandidates(anchor, size, gap, variant = 'shelf') {
  const w = size.width
  const h = size.height
  const anchorX = anchor.x
  const anchorY = anchor.y
  const candidates = []
  const seen = new Set()

  const add = (x, y, bonus = 0) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const key = `${Math.round(x * 2)}:${Math.round(y * 2)}`
    if (seen.has(key)) return
    seen.add(key)
    candidates.push({ x, y, bonus })
  }

  const dMin = Math.max(MIN_LEADER_OFFSET_PX, gap + 4)
  const ds = [
    dMin, dMin + 4, dMin + 10, dMin + 18, dMin + 28, dMin + 40,
    dMin + 56, dMin + 76, dMin + 100, dMin + 130, dMin + 165,
  ]
  if (variant === 'badge') {
    // Плашка без полки: ставим её по диагонали от якоря, лидер сам придёт
    // к ближайшей точке края прямоугольника.
    for (const d of ds) {
      add(anchorX + d, anchorY - d - h, 0)
      add(anchorX - d - w, anchorY - d - h, 0)
      add(anchorX + d, anchorY + d, 0)
      add(anchorX - d - w, anchorY + d, 0)
    }
    return candidates
  }
  // Смещение полки по вертикали для выноски под 45°: |dx| = |dy| = d.
  // boxY вычисляется из желаемой линии полки: shelfY = ay ± d.
  const boxYForShelf = (shelfY) => (
    shelfY - size.fontHeight - LABEL_PAD_Y - LABEL_SHELF_GAP
  )
  const belowMinD = Math.ceil(
    size.fontHeight + LABEL_PAD_Y + LABEL_SHELF_GAP + gap + 1,
  )

  for (const d of ds) {
    // Вверх-вправо и вверх-влево (основные направления выноски).
    const upShelfY = anchorY - d
    const upBoxY = boxYForShelf(upShelfY)
    add(anchorX + d, upBoxY, 0)
    add(anchorX - d - w, upBoxY, 0)

    // Вниз-вправо и вниз-влево — только если подпись не накрывает якорь.
    if (d >= belowMinD) {
      const downShelfY = anchorY + d
      const downBoxY = boxYForShelf(downShelfY)
      add(anchorX + d, downBoxY, 0)
      add(anchorX - d - w, downBoxY, 0)
    }
  }
  return candidates
}

/**
 * Раскладывает подписи по полю/полям графика.
 *
 * Каждый элемент items:
 *   { id, text, fontSize, anchorX, anchorY, labelX, labelY, manual, showLeader }
 * manual-элементы остаются на своих местах и служат препятствиями.
 * Возвращает массив { id, labelX, labelY, geometry, fixed } в том же порядке.
 */
export function layoutLabels({
  items = [],
  bounds,
  obstacles = [],
  avoidLines = [],
  gap = 4,
  measureText = null,
  variant = 'shelf',
}) {
  const safeBounds = {
    left: finiteNumber(bounds?.left, 0),
    top: finiteNumber(bounds?.top, 0),
    right: finiteNumber(bounds?.right, 10000),
    bottom: finiteNumber(bounds?.bottom, 10000),
  }
  const occupied = obstacles
    .filter(Boolean)
    .map(o => ({
      x: finiteNumber(o.x, 0),
      y: finiteNumber(o.y, 0),
      width: Math.max(0, finiteNumber(o.width, 0)),
      height: Math.max(0, finiteNumber(o.height, 0)),
    }))
    .filter(o => o.width > 0 && o.height > 0)

  const placedLabelBoxes = []
  const placedCenters = []
  const placedAnchors = []
  const placedLeaderSegments = []
  const placedShelfSegments = []
  const results = new Map()
  const movable = []

  // Центр пучка якорей — для мягкого предпочтения подписей «наружу».
  let clusterCenter = null
  const clusterPoints = items
    .filter(Boolean)
    .map(item => ({
      x: finiteNumber(item.anchorX, NaN),
      y: finiteNumber(item.anchorY, NaN),
    }))
    .filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
  if (clusterPoints.length) {
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const p of clusterPoints) {
      if (p.x < minX) minX = p.x
      if (p.x > maxX) maxX = p.x
      if (p.y < minY) minY = p.y
      if (p.y > maxY) maxY = p.y
    }
    clusterCenter = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
  }

  for (const item of items) {
    if (!item) continue
    const fontSize = normalizeFontSize(item.fontSize)
    const showLeader = item.showLeader !== false
    const size = getLabelSize(item.text, fontSize, showLeader, measureText, variant)
    const fixed = item.manual === true || item.fixed === true
    const ax = finiteNumber(item.anchorX, 0)
    const ay = finiteNumber(item.anchorY, 0)

    if (fixed) {
      const lx = finiteNumber(item.labelX, ax + 10)
      const ly = finiteNumber(item.labelY, ay)
      const geometry = computeLabelGeometry({
        text: item.text,
        fontSize,
        labelX: lx,
        labelY: ly,
        anchorX: ax,
        anchorY: ay,
        showLeader,
        measureText,
        variant,
      })
      occupied.push(geometry.box)
      placedLabelBoxes.push(geometry.box)
      placedCenters.push({
        x: geometry.box.x + geometry.box.width / 2,
        y: geometry.box.y + geometry.box.height / 2,
        width: geometry.box.width,
        height: geometry.box.height,
      })
      placedAnchors.push({ x: ax, y: ay })
      const leaderSegment = segmentFromGeometry(geometry.leader)
      const shelfSegment = segmentFromGeometry(geometry.shelf)
      if (leaderSegment) placedLeaderSegments.push(leaderSegment)
      if (shelfSegment) placedShelfSegments.push(shelfSegment)
      results.set(item.id, {
        id: item.id,
        labelX: lx,
        labelY: ly,
        anchorX: ax,
        anchorY: ay,
        geometry,
        fixed: true,
      })
      continue
    }

    movable.push({ item, fontSize, showLeader, size })
  }

  movable.sort((a, b) => {
    const ay = finiteNumber(a.item.anchorY, 0)
    const by = finiteNumber(b.item.anchorY, 0)
    if (ay !== by) return ay - by
    const ax = finiteNumber(a.item.anchorX, 0)
    const bx = finiteNumber(b.item.anchorX, 0)
    if (ax !== bx) return ax - bx
    return String(a.item.id).localeCompare(String(b.item.id))
  })

  for (const entry of movable) {
    const { item, fontSize, showLeader, size } = entry
    const defaultAx = finiteNumber(item.anchorX, 0)
    const defaultAy = finiteNumber(item.anchorY, 0)
    const w = size.width
    const h = size.height

    const rawAnchors = Array.isArray(item.anchorCandidates) && item.anchorCandidates.length
      ? item.anchorCandidates
      : [{ x: defaultAx, y: defaultAy }]
    const anchors = []
    const seenAnchors = new Set()
    for (const a of rawAnchors) {
      const x = finiteNumber(a?.x, defaultAx)
      const y = finiteNumber(a?.y, defaultAy)
      const key = `${Math.round(x * 2)}:${Math.round(y * 2)}`
      if (seenAnchors.has(key)) continue
      seenAnchors.add(key)
      anchors.push({ x, y, penalty: finiteNumber(a?.penalty, 0) })
    }
    if (!anchors.length) anchors.push({ x: defaultAx, y: defaultAy, penalty: 0 })

    const evaluated = []
    const evaluateBox = (bx, by, anchor, bonus = 0) => {
      const box = { x: bx, y: by, width: w, height: h }
      if (box.x < safeBounds.left - 0.5 || box.y < safeBounds.top - 0.5) return
      if (box.x + box.width > safeBounds.right + 0.5) return
      if (box.y + box.height > safeBounds.bottom + 0.5) return
      const anchorPoint = { x: anchor.x, y: anchor.y }
      if (pointInRect(anchorPoint, box, 1)) return
      if (placedAnchors.some(pa => pointInRect(pa, box, 2))) return
      if (occupied.some(o => rectsOverlap(box, o, gap))) return
      const labelX = box.x + size.padX
      const labelY = box.y + size.padY + size.fontHeight / 2
      const geometry = computeLabelGeometry({
        text: item.text,
        fontSize,
        labelX,
        labelY,
        anchorX: anchor.x,
        anchorY: anchor.y,
        showLeader,
        measureText,
        variant,
      })
      const end = geometry.leader
        ? { x: geometry.leader.x2, y: geometry.leader.y2 }
        : anchorPoint
      const leaderLength = Math.hypot(end.x - anchor.x, end.y - anchor.y)
      // Выноска обязательна: лидер должен быть заметной наклонной линией,
      // а не сливаться с полкой/точкой на кривой.
      if (showLeader && (
        leaderLength < MIN_LEADER_LENGTH_PX
        || Math.abs(end.y - anchor.y) < MIN_LEADER_SLOPE_PX
      )) {
        return
      }
      const centerX = box.x + w / 2
      const centerY = box.y + h / 2
      let cost = leaderLength
        + Math.abs(centerX - anchor.x) * 0.2
        + anchor.penalty
        + bonus
      // Контекстное направление выноски: в нижней половине поля подписи
      // смещаем вниз, в верхней — вверх (если мешают линии/границы, можно иначе).
      const boundsCenterY = safeBounds.top + (safeBounds.bottom - safeBounds.top) / 2
      const preferDown = anchor.y > boundsCenterY
      const labelIsDown = centerY > anchor.y + 2
      if (labelIsDown === preferDown) cost -= 20
      else cost += 60
      // Мягко предпочитаем выносить подпись наружу от пучка кривых,
      // если это не сильно удлиняет лидер.
      if (clusterCenter) {
        const outX = anchor.x - clusterCenter.x
        const outY = anchor.y - clusterCenter.y
        const outLen = Math.hypot(outX, outY)
        if (outLen > 1) {
          const vx = centerX - anchor.x
          const vy = centerY - anchor.y
          const proj = (vx * outX + vy * outY) / outLen
          if (proj < 0) cost += Math.min(45, -proj * 0.6)
          else cost -= Math.min(8, proj * 0.12)
        }
      }
      // Не выстраиваем плотный пучок подписей в одну горизонтальную или
      // вертикальную линию: за соседа в той же строке/колонке — штраф.
      for (const pc of placedCenters) {
        if (Math.abs(centerY - pc.y) < Math.max(4, Math.min(h, pc.height) * 0.35)) {
          cost += 34
        }
        if (Math.abs(centerX - pc.x) < Math.max(6, Math.min(w, pc.width) * 0.3)) {
          cost += 16
        }
      }
      evaluated.push({ box, labelX, labelY, geometry, end, anchor, cost })
    }

    // Локальные позиции вокруг каждого допустимого положения якоря на кривой.
    for (const anchor of anchors) {
      if (placedAnchors.some(pa => Math.hypot(pa.x - anchor.x, pa.y - anchor.y) < 6)) continue
      if (occupied.some(o => pointInRect(anchor, o, 1))) continue
      const local = buildCandidates(anchor, size, gap, variant)
      for (const candidate of local) {
        evaluateBox(candidate.x, candidate.y, anchor, candidate.bonus)
      }
    }

    // Если около кривых всё занято — свободное место по полю (кривые пересекать можно).
    if (!evaluated.length) {
      const minX = safeBounds.left
      const maxX = safeBounds.right - w
      const minY = safeBounds.top
      const maxY = safeBounds.bottom - h
      if (maxX >= minX && maxY >= minY) {
        const step = 20
        for (let y = minY; y <= maxY + 0.01; y += step) {
          for (let x = minX; x <= maxX + 0.01; x += step) {
            const center = { x: x + w / 2, y: y + h / 2 }
            let nearest = anchors[0]
            let bestDist = Infinity
            for (const anchor of anchors) {
              const d = Math.hypot(anchor.x - center.x, anchor.y - center.y)
              if (d < bestDist) { bestDist = d; nearest = anchor }
            }
            evaluateBox(x, y, nearest, 60)
          }
        }
      }
    }

    evaluated.sort((a, b) => a.cost - b.cost)
    let best = null
    const top = evaluated.slice(0, 300)
    for (const candidate of top) {
      let cost = candidate.cost
      const anchorPoint = { x: candidate.anchor.x, y: candidate.anchor.y }
      const leaderSegment = segmentFromGeometry(candidate.geometry.leader)
      const shelfSegment = segmentFromGeometry(candidate.geometry.shelf)
      for (const other of placedLabelBoxes) {
        if (segmentIntersectsRect(anchorPoint, candidate.end, other, 1)) {
          cost += 160
        }
      }
      for (const other of obstacles) {
        const rect = {
          x: finiteNumber(other.x, 0),
          y: finiteNumber(other.y, 0),
          width: Math.max(0, finiteNumber(other.width, 0)),
          height: Math.max(0, finiteNumber(other.height, 0)),
        }
        if (rect.width > 0 && rect.height > 0
          && segmentIntersectsRect(anchorPoint, candidate.end, rect, 0)) {
          cost += 25
        }
      }
      // Минимум пересечений: лидер/полка с другими выносками и линиями кривых.
      if (leaderSegment) {
        for (const other of placedLeaderSegments) {
          if (segmentsIntersect(leaderSegment.a, leaderSegment.b, other.a, other.b)) {
            cost += 120
          }
        }
        for (const other of placedShelfSegments) {
          if (segmentsIntersect(leaderSegment.a, leaderSegment.b, other.a, other.b)) {
            cost += 85
          }
        }
        cost += countCurveCrossings(leaderSegment, avoidLines, item.curveId) * 130
      }
      if (shelfSegment) {
        for (const other of placedLeaderSegments) {
          if (segmentsIntersect(shelfSegment.a, shelfSegment.b, other.a, other.b)) {
            cost += 70
          }
        }
        for (const other of placedShelfSegments) {
          if (segmentsIntersect(shelfSegment.a, shelfSegment.b, other.a, other.b)) {
            cost += 55
          }
        }
        cost += countCurveCrossings(shelfSegment, avoidLines, item.curveId) * 45
      }
      for (const otherAnchor of placedAnchors) {
        if (Math.hypot(anchorPoint.x - otherAnchor.x, anchorPoint.y - otherAnchor.y) < 10) {
          cost += 90
        }
      }
      if (!best || cost < best.cost) best = { ...candidate, cost }
    }

    if (!best) {
      const fallbackAnchor = anchors[0]
      const fallbackX = Math.max(
        safeBounds.left,
        Math.min(safeBounds.right - w, fallbackAnchor.x + gap),
      )
      const fallbackY = Math.max(
        safeBounds.top,
        Math.min(safeBounds.bottom - h, fallbackAnchor.y - h - gap),
      )
      const labelX = fallbackX + size.padX
      const labelY = fallbackY + size.padY + size.fontHeight / 2
      const geometry = computeLabelGeometry({
        text: item.text,
        fontSize,
        labelX,
        labelY,
        anchorX: fallbackAnchor.x,
        anchorY: fallbackAnchor.y,
        showLeader,
        measureText,
        variant,
      })
      best = {
        box: geometry.box,
        labelX,
        labelY,
        geometry,
        anchor: fallbackAnchor,
        end: geometry.leader
          ? { x: geometry.leader.x2, y: geometry.leader.y2 }
          : { x: fallbackAnchor.x, y: fallbackAnchor.y },
        cost: Infinity,
      }
    }

    occupied.push(best.box)
    placedLabelBoxes.push(best.box)
    placedCenters.push({
      x: best.box.x + best.box.width / 2,
      y: best.box.y + best.box.height / 2,
      width: best.box.width,
      height: best.box.height,
    })
    placedAnchors.push({ x: best.anchor.x, y: best.anchor.y })
    const bestLeaderSegment = segmentFromGeometry(best.geometry.leader)
    const bestShelfSegment = segmentFromGeometry(best.geometry.shelf)
    if (bestLeaderSegment) placedLeaderSegments.push(bestLeaderSegment)
    if (bestShelfSegment) placedShelfSegments.push(bestShelfSegment)
    results.set(item.id, {
      id: item.id,
      labelX: best.labelX,
      labelY: best.labelY,
      anchorX: best.anchor.x,
      anchorY: best.anchor.y,
      geometry: best.geometry,
      fixed: false,
    })
  }

  return items
    .filter(Boolean)
    .map(item => results.get(item.id))
    .filter(Boolean)
}

function normalizeFontSize(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 10
}
