import { describe, it, expect } from 'vitest'
import {
  findNearestHorizontalLine,
  findNearestVerticalLine,
  simplifyPolyline,
  traceCurvePoints,
} from '../imageTracing'

function makeImage(width, height, drawLine) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255
    data[i + 1] = 255
    data[i + 2] = 255
    data[i + 3] = 255
  }
  drawLine(width, height, (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const xx = Math.round(x) + dx
        const yy = Math.round(y) + dy
        if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue
        const idx = (yy * width + xx) * 4
        data[idx] = 20
        data[idx + 1] = 20
        data[idx + 2] = 20
      }
    }
  })
  return { width, height, data, originalWidth: width, originalHeight: height }
}

describe('simplifyPolyline', () => {
  it('убирает промежуточные точки на прямой и оставляет излом', () => {
    const pts = [
      { x: 0, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 10 },
      { x: 10, y: 20 }, { x: 10, y: 30 },
    ]
    const simplified = simplifyPolyline(pts, 1)
    expect(simplified).toEqual([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 30 }])
  })
})

describe('привязка к линиям изображения', () => {
  const img = makeImage(100, 100, (w, h, put) => {
    for (let y = 5; y < 95; y++) put(30, y)
    for (let x = 5; x < 95; x++) put(x, 60)
  })

  it('находит ближайшую вертикальную линию в пределах радиуса', () => {
    const x = findNearestVerticalLine(img, 35, 100, 100, { radius: 12 })
    expect(x).toBeCloseTo(30, 0)
  })

  it('находит ближайшую горизонтальную линию', () => {
    const y = findNearestHorizontalLine(img, 56, 100, 100, { radius: 12 })
    expect(y).toBeCloseTo(60, 0)
  })

  it('возвращает null, если рядом нет тёмной линии', () => {
    expect(findNearestVerticalLine(img, 70, 100, 100, { radius: 8 })).toBeNull()
    expect(findNearestHorizontalLine(img, 20, 100, 100, { radius: 8 })).toBeNull()
  })
})

describe('traceCurvePoints', () => {
  it('ведёт путь по тёмной линии подложки и переводит в данные по калибровке', () => {
    const img = makeImage(120, 100, (w, h, put) => {
      for (let x = 5; x <= 115; x++) {
        const y = 50 + 8 * Math.sin((x - 5) / 110 * Math.PI)
        put(x, y)
      }
    })
    const calibration = {
      version: 1, image_width: 120, image_height: 100,
      x: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: 120, value: 12 }] },
      y: { scale_type: 'linear', refs: [{ px: 0, value: 10 }, { px: 100, value: 0 }] },
    }
    const points = traceCurvePoints(
      img,
      [{ x: 10, y: 55 }, { x: 110, y: 55 }],
      calibration,
      { corridor: 24, sensitivity: 0.8, tolerance: 1 },
    )
    expect(points.length).toBeGreaterThan(2)
    expect(points[0].x).toBeGreaterThan(0.5)
    expect(points[points.length - 1].x).toBeLessThan(11.5)
    // линия идёт около y=45 (px), то есть данных ~5.5 — путь не уходит на белую границу
    const avgY = points.reduce((s, p) => s + p.y, 0) / points.length
    expect(avgY).toBeGreaterThan(4)
    expect(avgY).toBeLessThan(6.5)
  })

  it('возвращает пустой список без двух якорей', () => {
    const img = makeImage(10, 10, () => {})
    expect(traceCurvePoints(img, [], null)).toEqual([])
  })
})
