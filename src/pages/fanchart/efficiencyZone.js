// Зона КПД: полигон области η >= threshold по кривым EFFICIENCY.
//
// Контракт (должен совпадать с backend и сайтом):
//   1. Берём только кривые EFFICIENCY с числовым значением КПД в label
//      (например, «η=0,75», «0.75», «75%»). Значение — доля 0..1; проценты
//      приводятся к доле.
//   2. В полигон попадают точки только тех кривых, у которых η >= threshold.
//      Интерполяции между соседними контурами нет: порог выбирает контуры,
//      а не строит новый. Точки кривых должны быть в координатах данных
//      primary X/Y графика.
//   3. Строится выпуклая оболочка (monotone chain) всех отобранных точек.
//      Дубли и промежуточные коллинеарные вершины отбрасываются. Порядок
//      обхода — против часовой стрелки в координатах данных (x вправо,
//      y вверх), старт — лексикографически минимальная точка (min x, затем
//      min y). Первая точка в конце не повторяется. Меньше 3 вершин или
//      нулевая площадь — null.
//
// ТЗ: docs/TZ_FANCHART_THEMES_BADGES.md, backend/docs/TZ_FANCHART_THEMES_BADGES.md.

const EPSILON = 1e-9

function curveType(curve) {
  return String(curve?.curve_type ?? curve?.curveType ?? curve?.type ?? '').toUpperCase()
}

// Числовое значение КПД из подписи. Возвращает долю 0..1 или null.
export function parseEfficiencyLabel(label) {
  if (typeof label === 'number') {
    if (!Number.isFinite(label)) return null
    const value = label > 1 ? label / 100 : label
    return value >= 0 ? value : null
  }
  const text = String(label ?? '').trim()
  if (!text) return null
  const match = text.replace(/\s+/g, '').replace(',', '.').match(/[-+]?\d*\.?\d+/)
  if (!match) return null
  const raw = Number(match[0])
  if (!Number.isFinite(raw)) return null
  const value = text.includes('%') || raw > 1 ? raw / 100 : raw
  return value >= 0 ? value : null
}

function readPoint(point) {
  if (Array.isArray(point)) {
    const x = Number(point[0])
    const y = Number(point[1])
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null
  }
  const x = Number(point?.x)
  const y = Number(point?.y)
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null
}

function cross(o, a, b) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
}

function convexHull(points) {
  if (points.length < 3) return []
  const sorted = [...points].sort((a, b) => (a.x - b.x) || (a.y - b.y))
  const lower = []
  for (const point of sorted) {
    while (lower.length >= 2
      && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= EPSILON) {
      lower.pop()
    }
    lower.push(point)
  }
  const upper = []
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const point = sorted[i]
    while (upper.length >= 2
      && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= EPSILON) {
      upper.pop()
    }
    upper.push(point)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

function polygonArea(points) {
  let sum = 0
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    sum += a.x * b.y - b.x * a.y
  }
  return Math.abs(sum) / 2
}

/**
 * Строит полигон зоны КПД в координатах данных primary X/Y.
 *
 * @param {Array<{curve_type?: string, label?: string, points?: Array<{x:number,y:number}>}>} curves
 * @param {number} threshold порог η (доля 0..1)
 * @returns {Array<[number, number]> | null} вершины без повтора первой точки
 */
export function buildEfficiencyZonePolygon(curves, threshold) {
  const limit = Number(threshold)
  if (!Number.isFinite(limit)) return null
  const list = Array.isArray(curves) ? curves : []
  const seen = new Set()
  const points = []
  for (const curve of list) {
    if (!curve || curveType(curve) !== 'EFFICIENCY') continue
    const value = parseEfficiencyLabel(curve.label)
    if (value === null || value + EPSILON < limit) continue
    const rawPoints = Array.isArray(curve.points) ? curve.points : []
    for (const rawPoint of rawPoints) {
      const point = readPoint(rawPoint)
      if (!point) continue
      const key = `${point.x}:${point.y}`
      if (seen.has(key)) continue
      seen.add(key)
      points.push(point)
    }
  }
  const hull = convexHull(points)
  if (hull.length < 3 || polygonArea(hull) <= EPSILON) return null
  return hull.map(point => [point.x, point.y])
}
