// Полуавтоматическая трассировка кривой по растровой подложке.
// Пользователь задаёт якорные точки (в пикселях исходного изображения),
// алгоритм ищет путь по тёмным пикселям в коридоре между якорями.

import { apiFetch } from 'portal-core'
import { imagePixelToData } from './chartMath'

function luminanceAt(imageData, x, y) {
  const { width, height, data } = imageData
  const cx = Math.max(0, Math.min(width - 1, Math.round(x)))
  const cy = Math.max(0, Math.min(height - 1, Math.round(y)))
  const idx = (cy * width + cx) * 4
  const a = data[idx + 3]
  if (a < 32) return 255
  return 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]
}

class MinHeap {
  constructor() {
    this.items = []
  }
  push(item) {
    const a = this.items
    a.push(item)
    let i = a.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (a[p][0] <= a[i][0]) break
      ;[a[p], a[i]] = [a[i], a[p]]
      i = p
    }
  }
  pop() {
    const a = this.items
    if (a.length === 0) return null
    const top = a[0]
    const last = a.pop()
    if (a.length > 0) {
      a[0] = last
      let i = 0
      for (;;) {
        const l = i * 2 + 1
        const r = l + 1
        let smallest = i
        if (l < a.length && a[l][0] < a[smallest][0]) smallest = l
        if (r < a.length && a[r][0] < a[smallest][0]) smallest = r
        if (smallest === i) break
        ;[a[smallest], a[i]] = [a[i], a[smallest]]
        i = smallest
      }
    }
    return top
  }
  get size() {
    return this.items.length
  }
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return Math.hypot(px - ax, py - ay)
  let t = ((px - ax) * dx + (py - ay) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

function traceSegment(imageData, start, end, options = {}) {
  const {
    corridor = 14,
    sensitivity = 0.75,
  } = options
  const { width, height } = imageData
  const step = Math.max(1, Math.ceil(Math.max(width, height) / 800))
  const gw = Math.ceil(width / step)
  const gh = Math.ceil(height / step)

  const startX = Math.max(0, Math.min(gw - 1, Math.round(start.x / step)))
  const startY = Math.max(0, Math.min(gh - 1, Math.round(start.y / step)))
  const endX = Math.max(0, Math.min(gw - 1, Math.round(end.x / step)))
  const endY = Math.max(0, Math.min(gh - 1, Math.round(end.y / step)))
  const corridorCells = Math.max(2, Math.ceil(corridor / step))

  const minX = Math.max(0, Math.min(startX, endX) - corridorCells - 2)
  const maxX = Math.min(gw - 1, Math.max(startX, endX) + corridorCells + 2)
  const minY = Math.max(0, Math.min(startY, endY) - corridorCells - 2)
  const maxY = Math.min(gh - 1, Math.max(startY, endY) + corridorCells + 2)
  const bw = maxX - minX + 1
  const bh = maxY - minY + 1
  if (bw <= 0 || bh <= 0) return [start, end]

  const total = bw * bh
  const localStart = (startY - minY) * bw + (startX - minX)
  const localEnd = (endY - minY) * bw + (endX - minX)

  const costCache = new Float32Array(total)
  const costReady = new Uint8Array(total)
  const cellCost = (ix, iy) => {
    const li = iy * bw + ix
    if (costReady[li]) return costCache[li]
    const gx = minX + ix
    const gy = minY + iy
    const sx = gx * step + step / 2
    const sy = gy * step + step / 2
    const d = distToSegment(sx, sy, start.x, start.y, end.x, end.y)
    if (d > corridor + step) {
      costReady[li] = 1
      costCache[li] = Infinity
      return Infinity
    }
    const lum = luminanceAt(imageData, sx, sy)
    const darkness = (255 - lum) / 255
    const cost = 0.08 + Math.max(0.02, 1 - darkness * Math.max(0.05, sensitivity)) * 8
    costReady[li] = 1
    costCache[li] = cost
    return cost
  }

  const gScore = new Float64Array(total)
  gScore.fill(Infinity)
  const cameFrom = new Int32Array(total)
  cameFrom.fill(-1)
  const closed = new Uint8Array(total)
  const heap = new MinHeap()
  const heuristic = (li) => {
    const ix = li % bw
    const iy = Math.floor(li / bw)
    const ex = endX - minX
    const ey = endY - minY
    return Math.hypot(ix - ex, iy - ey) * 0.5
  }
  gScore[localStart] = 0
  heap.push([heuristic(localStart), localStart])

  const dirs = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
  ]

  let found = false
  while (heap.size > 0) {
    const top = heap.pop()
    if (!top) break
    const li = top[1]
    if (closed[li]) continue
    if (li === localEnd) { found = true; break }
    closed[li] = 1
    const ix = li % bw
    const iy = Math.floor(li / bw)
    const baseCost = cellCost(ix, iy)
    if (!Number.isFinite(baseCost)) continue
    for (const [dx, dy, mult] of dirs) {
      const nx = ix + dx
      const ny = iy + dy
      if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue
      const nli = ny * bw + nx
      if (closed[nli]) continue
      const nc = cellCost(nx, ny)
      if (!Number.isFinite(nc)) continue
      const tentative = gScore[li] + ((baseCost + nc) / 2) * mult
      if (tentative < gScore[nli]) {
        gScore[nli] = tentative
        cameFrom[nli] = li
        heap.push([tentative + heuristic(nli), nli])
      }
    }
  }

  const path = []
  if (found) {
    let cur = localEnd
    let guard = total + 5
    while (cur !== -1 && guard-- > 0) {
      const ix = cur % bw
      const iy = Math.floor(cur / bw)
      path.push({
        x: (minX + ix) * step + step / 2,
        y: (minY + iy) * step + step / 2,
      })
      if (cur === localStart) break
      cur = cameFrom[cur]
    }
    path.reverse()
  }
  if (path.length === 0) return [start, end]
  // Гарантируем точное попадание в якоря
  path[0] = { x: start.x, y: start.y }
  path[path.length - 1] = { x: end.x, y: end.y }
  return path
}

export function simplifyPolyline(points, tolerance = 1.5) {
  if (!points || points.length <= 2) return points ? [...points] : []
  const sqTol = tolerance * tolerance
  const sqDistToSegment = (p, a, b) => {
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len2 = dx * dx + dy * dy
    if (len2 === 0) return (p.x - a.x) ** 2 + (p.y - a.y) ** 2
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2
    t = Math.max(0, Math.min(1, t))
    const px = a.x + t * dx
    const py = a.y + t * dy
    return (p.x - px) ** 2 + (p.y - py) ** 2
  }
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()
    if (last <= first + 1) continue
    let maxDist = -1
    let idx = -1
    for (let i = first + 1; i < last; i++) {
      const d = sqDistToSegment(points[i], points[first], points[last])
      if (d > maxDist) { maxDist = d; idx = i }
    }
    if (maxDist > sqTol && idx !== -1) {
      keep[idx] = 1
      stack.push([first, idx], [idx, last])
    }
  }
  return points.filter((_, i) => keep[i])
}

/**
 * Трассировка по якорям (в пикселях исходного изображения) с переводом в данные.
 * anchors — [{x, y}] в пикселях калибровки (исходного изображения).
 * imageData — {width,height,data, originalWidth?, originalHeight?}
 */
function lineSnapScore(imageData, axis, fixed, from, to, step) {
  let sum = 0
  let count = 0
  for (let p = from; p <= to; p += step) {
    const lum = axis === 'vertical'
      ? luminanceAt(imageData, fixed, p)
      : luminanceAt(imageData, p, fixed)
    // Тёмная линия = высокий вклад; светлый фон и «почти белое» — ноль.
    if (lum < 205) {
      sum += (205 - lum) / 205
    }
    count++
  }
  return count > 0 ? sum / count : 0
}

function findLineCenter(imageData, axis, targetOriginal, originalWidth, originalHeight, options = {}) {
  if (!imageData) return null
  const { radius = 14, minScore = 0.06 } = options
  const scaleX = imageData.width / Math.max(1, originalWidth)
  const scaleY = imageData.height / Math.max(1, originalHeight)
  const scale = axis === 'vertical' ? scaleX : scaleY
  const target = targetOriginal * scale
  const windowPx = Math.max(1, Math.round(radius * scale))
  const lo = Math.max(0, Math.floor(target - windowPx))
  const hi = Math.min(
    (axis === 'vertical' ? imageData.width : imageData.height) - 1,
    Math.ceil(target + windowPx),
  )
  if (lo > hi) return null

  const length = axis === 'vertical' ? imageData.height : imageData.width
  const from = Math.max(0, Math.floor(length * 0.02))
  const to = Math.min(length - 1, Math.ceil(length * 0.98))
  const step = Math.max(1, Math.floor((to - from + 1) / 220))

  const scores = new Map()
  let maxScore = 0
  let best = -1
  for (let p = lo; p <= hi; p++) {
    const score = lineSnapScore(imageData, axis, p, from, to, step)
    scores.set(p, score)
    if (score > maxScore) { maxScore = score; best = p }
  }
  if (best < 0 || maxScore < minScore) return null

  // Уточняем центр линии по соседним пикселям (линия может быть 1–3 px).
  let weightSum = 0
  let weighted = 0
  const half = Math.max(2, Math.round(4 * scale))
  for (let p = Math.max(lo, best - half); p <= Math.min(hi, best + half); p++) {
    const s = scores.get(p) ?? 0
    const w = Math.max(0, s - maxScore * 0.45)
    weighted += p * w
    weightSum += w
  }
  const center = weightSum > 0 ? weighted / weightSum : best
  return center / scale
}

export function findNearestVerticalLine(imageData, targetPx, originalWidth, originalHeight, options = {}) {
  return findLineCenter(imageData, 'vertical', targetPx, originalWidth, originalHeight, options)
}

export function findNearestHorizontalLine(imageData, targetPy, originalWidth, originalHeight, options = {}) {
  return findLineCenter(imageData, 'horizontal', targetPy, originalWidth, originalHeight, options)
}

export function traceCurvePoints(imageData, anchorsOriginalPx, calibration, options = {}) {
  if (!imageData || !calibration || !anchorsOriginalPx || anchorsOriginalPx.length < 2) {
    return []
  }
  const origW = imageData.originalWidth || imageData.width
  const origH = imageData.originalHeight || imageData.height
  const scaleX = imageData.width / origW
  const scaleY = imageData.height / origH
  const anchors = anchorsOriginalPx.map(a => ({ x: a.x * scaleX, y: a.y * scaleY }))

  const { tolerance = 2, pixelToData: mapPixel, ...segOptions } = options
  const fullPath = []
  for (let i = 0; i < anchors.length - 1; i++) {
    const seg = traceSegment(imageData, anchors[i], anchors[i + 1], segOptions)
    if (i > 0 && seg.length) seg.shift()
    fullPath.push(...seg)
  }
  if (fullPath.length < 2) return []
  const simplified = simplifyPolyline(fullPath, tolerance)
  const invX = 1 / scaleX
  const invY = 1 / scaleY
  const result = []
  for (const p of simplified) {
    const origPx = p.x * invX
    const origPy = p.y * invY
    const dataPoint = typeof mapPixel === 'function'
      ? mapPixel(origPx, origPy)
      : imagePixelToData(origPx, origPy, calibration)
    if (dataPoint && Number.isFinite(dataPoint.x) && Number.isFinite(dataPoint.y)) {
      result.push({ x: +dataPoint.x.toFixed(4), y: +dataPoint.y.toFixed(2) })
    }
  }
  return result
}

function loadImageElement(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Не удалось загрузить изображение подложки'))
    img.src = url
  })
}

export async function loadImagePixels(url) {
  const res = await apiFetch(url)
  if (!res.ok) throw new Error('Не удалось загрузить файл подложки')
  const blob = await res.blob()
  const objectUrl = URL.createObjectURL(blob)
  try {
    const img = await loadImageElement(objectUrl)
    const origW = img.naturalWidth || img.width
    const origH = img.naturalHeight || img.height
    const maxDim = 1800
    const scale = Math.min(1, maxDim / Math.max(origW, origH))
    const w = Math.max(1, Math.round(origW * scale))
    const h = Math.max(1, Math.round(origH * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0, w, h)
    const imageData = ctx.getImageData(0, 0, w, h)
    return {
      width: w,
      height: h,
      data: imageData.data,
      originalWidth: origW,
      originalHeight: origH,
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
