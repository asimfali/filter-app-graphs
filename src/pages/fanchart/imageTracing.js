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

function rgbSat(r, g, b) {
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  return mx > 0 ? (mx - mn) / mx : 0
}

function median(values) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

function colorSim(r, g, b, profile) {
  if (!profile) return 0
  const dr = r - profile.r
  const dg = g - profile.g
  const db = b - profile.b
  const dist = Math.sqrt((dr * dr + dg * dg + db * db) / 3)
  let sim = Math.exp(-((dist / profile.sigma) ** 2))
  if (profile.sat > 0.12) {
    const s = rgbSat(r, g, b)
    const ratio = Math.min(1, s / profile.sat)
    if (s < profile.sat * 0.35) sim *= 0.12
    else sim *= 0.25 + 0.75 * ratio
  }
  return sim
}

/**
 * Оценивает цвет и толщину линии по окрестности якорей.
 * Цвет нужен, чтобы не уходить на серую сетку/другие линии, толщина —
 * чтобы отличать толстую кривую от тонкой сетки того же цвета.
 */
function estimateTargetProfile(imageData, anchors, sensitivity = 0.75) {
  const { width, height, data } = imageData
  const radius = 6
  const samples = []
  for (const anchor of anchors) {
    const cx = Math.round(anchor.x)
    const cy = Math.round(anchor.y)
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > radius * radius) continue
        const x = cx + dx
        const y = cy + dy
        if (x < 0 || y < 0 || x >= width || y >= height) continue
        const idx = (y * width + x) * 4
        if (data[idx + 3] < 64) continue
        const r = data[idx]
        const g = data[idx + 1]
        const b = data[idx + 2]
        const lum = 0.299 * r + 0.587 * g + 0.114 * b
        if (lum >= 242) continue
        samples.push({ r, g, b, lum, sat: rgbSat(r, g, b) })
      }
    }
  }
  if (!samples.length) return null

  const colored = samples.filter(s => s.sat > 0.14)
  let pool
  if (colored.length >= Math.max(3, samples.length * 0.12)) {
    const satP85 = [...colored].map(s => s.sat).sort((a, b) => a - b)[Math.floor(colored.length * 0.85)]
    pool = colored.filter(s => s.sat >= satP85 * 0.65)
    if (pool.length < 3) pool = colored
  } else {
    // Серую/чёрную линию ищем как самый частый цветовой кластер вокруг якорей:
    // он соответствует толстой линии, а не тонкой сетке/тексту.
    const buckets = new Map()
    for (const s of samples) {
      const key = `${s.r >> 5},${s.g >> 5},${s.b >> 5}`
      let bucket = buckets.get(key)
      if (!bucket) {
        bucket = { key, count: 0, r: 0, g: 0, b: 0 }
        buckets.set(key, bucket)
      }
      bucket.count++
      bucket.r += s.r
      bucket.g += s.g
      bucket.b += s.b
    }
    let best = null
    for (const bucket of buckets.values()) {
      if (!best || bucket.count > best.count) best = bucket
    }
    pool = samples.filter(s => `${s.r >> 5},${s.g >> 5},${s.b >> 5}` === best.key)
  }

  const r = median(pool.map(s => s.r))
  const g = median(pool.map(s => s.g))
  const b = median(pool.map(s => s.b))
  const sat = rgbSat(r, g, b)
  const sigma = 22 + 58 * Math.max(0.05, Math.min(1, sensitivity))
  const profile = { r, g, b, sat, sigma, patchRadius: 2 }

  // Оценка толщины: доля «своих» пикселей в диске вокруг якоря
  // примерно равна width / (2R) для полосы, проходящей через диск.
  const R = 8
  const widths = []
  for (const anchor of anchors) {
    const cx = Math.round(anchor.x)
    const cy = Math.round(anchor.y)
    let own = 0
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > R * R) continue
        const x = cx + dx
        const y = cy + dy
        if (x < 0 || y < 0 || x >= width || y >= height) continue
        const idx = (y * width + x) * 4
        if (data[idx + 3] < 64) continue
        if (colorSim(data[idx], data[idx + 1], data[idx + 2], profile) >= 0.45) own++
      }
    }
    widths.push(own / (2 * R))
  }
  const widthEst = Math.max(1, Math.min(10, median(widths)))
  profile.width = widthEst
  profile.patchRadius = Math.max(1, Math.min(4, Math.round(widthEst / 2 + 0.75)))
  return profile
}

function patchColorScore(imageData, sx, sy, radius, profile) {
  const { width, height, data } = imageData
  const cx = Math.round(sx)
  const cy = Math.round(sy)
  let best = 0
  let sum = 0
  let count = 0
  const r2 = radius * radius
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const d2 = dx * dx + dy * dy
      if (d2 > r2) continue
      const x = cx + dx
      const y = cy + dy
      count++
      if (x < 0 || y < 0 || x >= width || y >= height) continue
      const idx = (y * width + x) * 4
      if (data[idx + 3] < 32) continue
      const sim = colorSim(data[idx], data[idx + 1], data[idx + 2], profile)
      if (sim > best) best = sim
      sum += sim
    }
  }
  return { best, mean: count > 0 ? sum / count : 0 }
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

const DIR_DX = [1, 1, 0, -1, -1, -1, 0, 1]
const DIR_DY = [0, 1, 1, 1, 0, -1, -1, -1]
const DIR_MULT = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2]
const STATE_DIRS = 9 // 8 направлений + виртуальное стартовое состояние
// Штраф за смену направления: 45°, 90°, 135°, 180°
const TURN_COST = [0, 0.15, 0.4, 1.0, 3.0]

function pathPointStrength(imageData, point, profile) {
  const { best, mean } = patchColorScore(
    imageData, point.x, point.y, profile.patchRadius, profile,
  )
  return 0.65 * best + 0.35 * mean
}

function normalizeVec(dx, dy) {
  const len = Math.hypot(dx, dy)
  return len > 1e-6 ? { x: dx / len, y: dy / len } : { x: 0, y: 0 }
}

/**
 * Заменяет участки пути, где линия не совпадает с целевой (белый ореол подписи,
 * текст другого цвета, разрыв), плавной кривой Безье по касательным соседних
 * уверенных участков.
 */
function bridgePathGaps(imageData, path, profile, maxGapPx, step = 1) {
  const n = path.length
  if (n < 4) return path
  const threshold = profile.sat > 0.12 ? 0.22 : 0.3
  const strengths = new Array(n)
  for (let i = 0; i < n; i++) {
    strengths[i] = pathPointStrength(imageData, path[i], profile)
  }
  // Расширяем «слабую» зону на радиус патча: у края подписи патч ещё
  // захватывает пиксели линии, но путь там уже мог уйти с неё.
  const margin = Math.max(1, Math.ceil((profile.patchRadius + 1) / Math.max(1, step)))
  const weakRaw = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    if (strengths[i] < threshold) weakRaw[i] = 1
  }
  const weak = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    if (!weakRaw[i]) continue
    const lo = Math.max(0, i - margin)
    const hi = Math.min(n - 1, i + margin)
    for (let q = lo; q <= hi; q++) weak[q] = 1
  }
  const out = []
  let i = 0
  while (i < n) {
    if (!weak[i]) {
      out.push(path[i])
      i++
      continue
    }
    let j = i
    while (j < n && weak[j]) j++
    const runLen = j - i // слабые точки i .. j-1
    if (i > 0 && j < n && runLen >= 2) {
      const before = path[i - 1]
      const after = path[j]
      const gapX = after.x - before.x
      const gapY = after.y - before.y
      const gapDist = Math.hypot(gapX, gapY)
      if (gapDist > 0 && gapDist <= maxGapPx) {
        const k = 3
        const beforePrev = path[Math.max(0, i - 1 - k)]
        const afterNext = path[Math.min(n - 1, j + k)]
        let t0 = normalizeVec(before.x - beforePrev.x, before.y - beforePrev.y)
        let t1 = normalizeVec(afterNext.x - after.x, afterNext.y - after.y)
        const chord = normalizeVec(gapX, gapY)
        if (!(t0.x * chord.x + t0.y * chord.y > 0.2)) t0 = chord
        if (!(t1.x * chord.x + t1.y * chord.y > 0.2)) t1 = chord
        const c = gapDist / 3
        const p1 = { x: before.x + t0.x * c, y: before.y + t0.y * c }
        const p2 = { x: after.x - t1.x * c, y: after.y - t1.y * c }
        for (let s = 1; s <= runLen; s++) {
          const t = s / (runLen + 1)
          const mt = 1 - t
          const x = mt * mt * mt * before.x + 3 * mt * mt * t * p1.x
            + 3 * mt * t * t * p2.x + t * t * t * after.x
          const y = mt * mt * mt * before.y + 3 * mt * mt * t * p1.y
            + 3 * mt * t * t * p2.y + t * t * t * after.y
          out.push({ x, y })
        }
        i = j
        continue
      }
    }
    for (let q = i; q < j; q++) out.push(path[q])
    i = j
  }
  return out
}

function traceSegment(imageData, start, end, options = {}) {
  const {
    corridor = 14,
    sensitivity = 0.75,
    profile = null,
    maxGap = 0,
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
  // Мягкий коридор: кривая между якорями может заметно выгибаться за
  // пределы прямого отрезка. Позволяем пути отклониться дальше, но с
  // растущим штрафом, чтобы он всё равно предпочитал целевую линию.
  const segCellsLen = Math.hypot(endX - startX, endY - startY)
  const softCells = Math.max(corridorCells + 4, Math.ceil(segCellsLen * 0.4))
  const softPad = Math.min(120, softCells + 2)

  const minX = Math.max(0, Math.min(startX, endX) - softPad)
  const maxX = Math.min(gw - 1, Math.max(startX, endX) + softPad)
  const minY = Math.max(0, Math.min(startY, endY) - softPad)
  const maxY = Math.min(gh - 1, Math.max(startY, endY) + softPad)
  const bw = maxX - minX + 1
  const bh = maxY - minY + 1
  if (bw <= 0 || bh <= 0) return [start, end]

  const total = bw * bh
  const localStart = (startY - minY) * bw + (startX - minX)
  const localEnd = (endY - minY) * bw + (endX - minX)
  if (localStart === localEnd) return [start, end]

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
    const excess = Math.max(0, d - corridor)
    const corridorPenalty = excess * 0.15
    if (profile) {
      const { best, mean } = patchColorScore(imageData, sx, sy, profile.patchRadius, profile)
      // Цвет даёт основной вес, средняя заполненность окна отличает
      // толстую линию от тонкой сетки/края.
      const strength = 0.65 * best + 0.35 * mean
      // Базовая цена 0.5 — не ниже эвристики A* (0.5 на клетку пути).
      const cost = 0.5
        + Math.pow(1 - strength, 1.6) * (80 / Math.max(0.05, Math.min(1, sensitivity)))
        + corridorPenalty
      costReady[li] = 1
      costCache[li] = cost
      return cost
    }
    const lum = luminanceAt(imageData, sx, sy)
    const darkness = (255 - lum) / 255
    const cost = 0.5 + Math.max(0.02, 1 - darkness * Math.max(0.05, sensitivity)) * 8 + corridorPenalty
    costReady[li] = 1
    costCache[li] = cost
    return cost
  }

  const statesTotal = total * STATE_DIRS
  const gScore = new Float32Array(statesTotal)
  gScore.fill(Infinity)
  const cameFrom = new Int32Array(statesTotal)
  cameFrom.fill(-1)
  const closed = new Uint8Array(statesTotal)
  const heap = new MinHeap()
  const heuristicCell = (li) => {
    const ix = li % bw
    const iy = Math.floor(li / bw)
    return Math.hypot(ix - (endX - minX), iy - (endY - minY)) * 0.5
  }
  const startState = localStart * STATE_DIRS + 8
  gScore[startState] = 0
  heap.push([heuristicCell(localStart), startState])

  let endState = -1
  while (heap.size > 0) {
    const top = heap.pop()
    if (!top) break
    const state = top[1]
    if (closed[state]) continue
    const dir = state % STATE_DIRS
    const li = (state - dir) / STATE_DIRS
    if (li === localEnd) { endState = state; break }
    closed[state] = 1
    const ix = li % bw
    const iy = Math.floor(li / bw)
    const baseCost = cellCost(ix, iy)
    if (!Number.isFinite(baseCost)) continue
    const baseG = gScore[state]
    for (let d = 0; d < 8; d++) {
      const nx = ix + DIR_DX[d]
      const ny = iy + DIR_DY[d]
      if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue
      const nli = ny * bw + nx
      const nc = cellCost(nx, ny)
      if (!Number.isFinite(nc)) continue
      const state2 = nli * STATE_DIRS + d
      if (closed[state2]) continue
      let turn = 0
      if (dir < 8) {
        const diff = Math.abs(d - dir)
        const steps = Math.min(diff, 8 - diff)
        turn = TURN_COST[steps]
      }
      const tentative = baseG + ((baseCost + nc) / 2) * DIR_MULT[d] + turn
      if (tentative < gScore[state2]) {
        gScore[state2] = tentative
        cameFrom[state2] = state
        heap.push([tentative + heuristicCell(nli), state2])
      }
    }
  }

  const path = []
  if (endState >= 0) {
    let cur = endState
    let guard = statesTotal + 5
    while (cur !== -1 && guard-- > 0) {
      const dir = cur % STATE_DIRS
      const li = (cur - dir) / STATE_DIRS
      const ix = li % bw
      const iy = Math.floor(li / bw)
      path.push({
        x: (minX + ix) * step + step / 2,
        y: (minY + iy) * step + step / 2,
      })
      if (cur === startState) break
      cur = cameFrom[cur]
    }
    path.reverse()
  }
  if (path.length === 0) return [start, end]
  // Гарантируем точное попадание в якоря
  path[0] = { x: start.x, y: start.y }
  path[path.length - 1] = { x: end.x, y: end.y }
  if (profile && maxGap > 0 && path.length > 3) {
    return bridgePathGaps(imageData, path, profile, maxGap, step)
  }
  return path
}

// Сглаживает пиксельную «лесенку» пути A*: взвешенное скользящее среднее
// по соседним точкам, концы остаются точно в якорях.
export function smoothPath(points, radius = 4) {
  if (!Array.isArray(points) || points.length < 3 || radius < 1) return points || []
  const n = points.length
  const out = new Array(n)
  out[0] = { ...points[0] }
  out[n - 1] = { ...points[n - 1] }
  for (let i = 1; i < n - 1; i++) {
    const r = Math.min(radius, i, n - 1 - i)
    let sx = 0
    let sy = 0
    let wsum = 0
    for (let k = -r; k <= r; k++) {
      const w = r + 1 - Math.abs(k)
      sx += points[i + k].x * w
      sy += points[i + k].y * w
      wsum += w
    }
    out[i] = { x: sx / wsum, y: sy / wsum }
  }
  return out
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

function pixelsToClusters(indices) {
  if (!indices.length) return []
  const clusters = []
  let start = indices[0]
  let prev = indices[0]
  for (let i = 1; i < indices.length; i++) {
    if (indices[i] > prev + 1) {
      clusters.push([start, prev])
      start = indices[i]
    }
    prev = indices[i]
  }
  clusters.push([start, prev])
  return clusters
}

/**
 * Убирает длинные горизонтальные/вертикальные линии сетки с копии растра
 * для трассировки. Пиксели линии заменяются пикселями фона чуть выше/ниже
 * (или левее/правее) — тёмные пиксели кривой на пересечении сохраняются.
 */
export function removeGridLines(imageData, calibration = null) {
  if (!imageData?.data) return imageData
  const { width, height } = imageData
  const src = imageData.data
  const out = new Uint8ClampedArray(src)
  const origW = imageData.originalWidth || width
  const origH = imageData.originalHeight || height
  const scaleX = width / Math.max(1, origW)
  const scaleY = height / Math.max(1, origH)
  const plot = calibration?.plot_px
  let left = 0
  let right = width - 1
  let top = 0
  let bottom = height - 1
  if (plot && [plot.left, plot.right, plot.top, plot.bottom].every(Number.isFinite)) {
    left = Math.max(0, Math.min(width - 1, Math.floor(plot.left * scaleX)))
    right = Math.max(0, Math.min(width - 1, Math.ceil(plot.right * scaleX)))
    top = Math.max(0, Math.min(height - 1, Math.floor(plot.top * scaleY)))
    bottom = Math.max(0, Math.min(height - 1, Math.ceil(plot.bottom * scaleY)))
  }
  const plotW = right - left + 1
  const plotH = bottom - top + 1
  if (plotW < 4 || plotH < 4) return imageData

  const lum = (buf, x, y) => {
    const idx = (y * width + x) * 4
    return 0.299 * buf[idx] + 0.587 * buf[idx + 1] + 0.114 * buf[idx + 2]
  }
  const isDark = (x, y) => lum(src, x, y) < 225
  const minRowHits = Math.max(6, Math.round(plotW * 0.5))
  const minColHits = Math.max(6, Math.round(plotH * 0.5))
  const gridRows = []
  for (let y = top; y <= bottom; y++) {
    let hits = 0
    for (let x = left; x <= right; x++) if (isDark(x, y)) hits++
    if (hits >= minRowHits) gridRows.push(y)
  }
  const gridCols = []
  for (let x = left; x <= right; x++) {
    let hits = 0
    for (let y = top; y <= bottom; y++) if (isDark(x, y)) hits++
    if (hits >= minColHits) gridCols.push(x)
  }

  const copyPixel = (buf, sx, sy, dx, dy) => {
    const si = (sy * width + sx) * 4
    const di = (dy * width + dx) * 4
    buf[di] = buf[si]
    buf[di + 1] = buf[si + 1]
    buf[di + 2] = buf[si + 2]
    buf[di + 3] = buf[si + 3]
  }

  for (const [y0, y1] of pixelsToClusters(gridRows)) {
    const upY = y0 > top ? y0 - 1 : null
    const downY = y1 < bottom ? y1 + 1 : null
    if (upY == null && downY == null) continue
    for (let x = left; x <= right; x++) {
      const upLum = upY != null ? lum(out, x, upY) : Infinity
      const downLum = downY != null ? lum(out, x, downY) : Infinity
      const sourceY = upLum <= downLum ? upY : downY
      if (sourceY == null) continue
      for (let y = y0; y <= y1; y++) copyPixel(out, x, sourceY, x, y)
    }
  }
  for (const [x0, x1] of pixelsToClusters(gridCols)) {
    const leftX = x0 > left ? x0 - 1 : null
    const rightX = x1 < right ? x1 + 1 : null
    if (leftX == null && rightX == null) continue
    for (let y = top; y <= bottom; y++) {
      const leftLum = leftX != null ? lum(out, leftX, y) : Infinity
      const rightLum = rightX != null ? lum(out, rightX, y) : Infinity
      const sourceX = leftLum <= rightLum ? leftX : rightX
      if (sourceX == null) continue
      for (let x = x0; x <= x1; x++) copyPixel(out, sourceX, y, x, y)
    }
  }
  return { ...imageData, data: out }
}

export async function imageDataToObjectUrl(imageData) {
  if (!imageData?.data || typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = imageData.width
  canvas.height = imageData.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const frame = ctx.createImageData(imageData.width, imageData.height)
  frame.data.set(imageData.data)
  ctx.putImageData(frame, 0, 0)
  if (typeof canvas.toBlob !== 'function') return null
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  return blob ? URL.createObjectURL(blob) : null
}

function traceCurvePointsOnImage(cleanImage, anchorsOriginalPx, calibration, options = {}) {
  if (!cleanImage || !calibration || !anchorsOriginalPx || anchorsOriginalPx.length < 2) {
    return []
  }
  const origW = cleanImage.originalWidth || cleanImage.width
  const origH = cleanImage.originalHeight || cleanImage.height
  const scaleX = cleanImage.width / origW
  const scaleY = cleanImage.height / origH
  const anchors = anchorsOriginalPx.map(a => ({ x: a.x * scaleX, y: a.y * scaleY }))

  const {
    tolerance = 2,
    maxPoints = null,
    pixelToData: mapPixel,
    maxGap = 80,
    ...segOptions
  } = options
  const profile = estimateTargetProfile(
    cleanImage, anchors, segOptions.sensitivity ?? 0.75,
  )
  const scaleAvg = Math.max(0.0001, (scaleX + scaleY) / 2)
  const maxGapPx = Math.max(0, Number(maxGap) || 0) * scaleAvg
  const fullPath = []
  for (let i = 0; i < anchors.length - 1; i++) {
    const seg = traceSegment(cleanImage, anchors[i], anchors[i + 1], {
      ...segOptions,
      profile,
      maxGap: maxGapPx,
    })
    if (i > 0 && seg.length) seg.shift()
    fullPath.push(...seg)
  }
  if (fullPath.length < 2) return []
  const smoothedPath = smoothPath(fullPath, 6)
  let simplified = simplifyPolyline(smoothedPath, tolerance)
  if (Number.isFinite(maxPoints) && maxPoints >= 2) {
    // Для гладких кривых достаточно несколько опорных точек: мягко увеличиваем
    // допуск RDP, пока не уложимся в заданный лимит.
    let tol = Math.max(0.2, tolerance)
    const maxTol = Math.max(cleanImage.width, cleanImage.height) * 0.15
    let guard = 0
    while (simplified.length > maxPoints && tol < maxTol && guard++ < 20) {
      tol *= 1.5
      simplified = simplifyPolyline(smoothedPath, tol)
    }
  }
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
  // Кривая на графике строится как функция y(x) (точки сортируются по X),
  // поэтому и результат трассировки возвращаем в том же порядке — иначе
  // предпросмотр и сохранённая линия выглядят по-разному.
  result.sort((a, b) => a.x - b.x)
  return result
}

export function traceCurvePoints(imageData, anchorsOriginalPx, calibration, options = {}) {
  if (!imageData || !calibration || !anchorsOriginalPx || anchorsOriginalPx.length < 2) {
    return []
  }
  const cleanImage = removeGridLines(imageData, calibration)
  return traceCurvePointsOnImage(cleanImage, anchorsOriginalPx, calibration, options)
}

/**
 * Пакетная трассировка: несколько кривых по одной подготовленной подложке.
 * curvesAnchorsOriginalPx — массив пар [{x,y},{x,y}] (начало и конец кривой).
 * Подложка очищается от сетки один раз; каждая пара трассируется независимо
 * со своим цветовым профилем. Возвращает массив {points, error} в том же порядке.
 */
export function traceCurvePointsBatch(imageData, curvesAnchorsOriginalPx, calibration, options = {}) {
  const pairs = Array.isArray(curvesAnchorsOriginalPx) ? curvesAnchorsOriginalPx : []
  if (!pairs.length) return []
  if (!imageData || !calibration) {
    return pairs.map(() => ({ points: [], error: 'Нет подложки или калибровки' }))
  }
  const cleanImage = removeGridLines(imageData, calibration)
  return pairs.map((anchors) => {
    if (!Array.isArray(anchors) || anchors.length < 2) {
      return { points: [], error: 'Нужны точка начала и конца' }
    }
    const points = traceCurvePointsOnImage(cleanImage, anchors, calibration, options)
    if (!points || points.length < 2) {
      return { points: [], error: 'Не удалось построить путь по подложке' }
    }
    return { points, error: null }
  })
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
