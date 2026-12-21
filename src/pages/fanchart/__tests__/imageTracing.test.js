import { describe, it, expect } from 'vitest'
import {
  findNearestHorizontalLine,
  findNearestVerticalLine,
  simplifyPolyline,
  traceCurvePoints,
  traceCurvePointsBatch,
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

function makeCanvas(width, height) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255
    data[i + 1] = 255
    data[i + 2] = 255
    data[i + 3] = 255
  }
  const setPixel = (x, y, rgb) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const idx = (Math.round(y) * width + Math.round(x)) * 4
    data[idx] = rgb[0]
    data[idx + 1] = rgb[1]
    data[idx + 2] = rgb[2]
    data[idx + 3] = 255
  }
  const drawLine = (x0, y0, x1, y1, rgb, thickness = 1) => {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
    const half = Math.floor(thickness / 2)
    for (let i = 0; i <= steps; i++) {
      const x = x0 + (x1 - x0) * i / steps
      const y = y0 + (y1 - y0) * i / steps
      for (let dy = -half; dy <= half; dy++) {
        for (let dx = -half; dx <= half; dx++) setPixel(x + dx, y + dy, rgb)
      }
    }
  }
  const drawPath = (points, rgb, thickness = 1) => {
    for (let i = 0; i < points.length - 1; i++) {
      drawLine(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y, rgb, thickness)
    }
  }
  return {
    image: { width, height, data, originalWidth: width, originalHeight: height },
    drawLine, drawPath, setPixel,
  }
}

describe('removeGridLines', () => {
  it('убирает длинные линии сетки, сохраняя кривую', async () => {
    const { removeGridLines } = await import('../imageTracing')
    const { image, drawLine, drawPath } = makeCanvas(160, 120)
    const grid = [120, 120, 120]
    for (let y = 20; y < 120; y += 20) drawLine(5, y, 154, y, grid, 1)
    for (let x = 20; x < 160; x += 20) drawLine(x, 5, x, 114, grid, 1)
    const curvePts = []
    for (let x = 10; x <= 150; x += 2) {
      curvePts.push({ x, y: 60 + 25 * Math.sin((x - 10) / 140 * Math.PI) })
    }
    drawPath(curvePts, [20, 20, 20], 3)
    const clean = removeGridLines(image, null)
    // Горизонтальная линия сетки вне кривой стала светлой.
    const idx = (20 * 160 + 100) * 4
    expect(clean.data[idx]).toBeGreaterThan(230)
    // Кривая осталась тёмной.
    const curveY = Math.round(60 + 25 * Math.sin((100 - 10) / 140 * Math.PI))
    const cidx = (curveY * 160 + 100) * 4
    expect(clean.data[cidx]).toBeLessThan(80)
  })
})

describe('smoothPath', () => {
  it('сглаживает пиксельную лесенку, сохраняя концы', async () => {
    const { smoothPath } = await import('../imageTracing')
    const pts = []
    for (let i = 0; i <= 20; i++) {
      pts.push({ x: i, y: (i % 2 === 0 ? 0 : 3) })
    }
    const smoothed = smoothPath(pts, 3)
    expect(smoothed[0]).toEqual(pts[0])
    expect(smoothed[smoothed.length - 1]).toEqual(pts[pts.length - 1])
    const mid = smoothed[10]
    expect(Math.abs(mid.y - 1.5)).toBeLessThan(1.4)
  })
})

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

  it('ограничивает число опорных точек результата трассировки (maxPoints)', () => {
    const img = makeImage(160, 100, (w, h, put) => {
      for (let x = 5; x <= 155; x++) {
        const y = 50 + 12 * Math.sin((x - 5) / 150 * Math.PI)
        put(x, y)
      }
    })
    const calibration = {
      version: 1, image_width: 160, image_height: 100,
      x: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: 160, value: 16 }] },
      y: { scale_type: 'linear', refs: [{ px: 0, value: 10 }, { px: 100, value: 0 }] },
    }
    const points = traceCurvePoints(
      img,
      [{ x: 10, y: 51 }, { x: 150, y: 51 }],
      calibration,
      { corridor: 24, sensitivity: 0.8, tolerance: 1, maxPoints: 3 },
    )
    expect(points.length).toBeGreaterThanOrEqual(2)
    expect(points.length).toBeLessThanOrEqual(3)
    expect(points.map(p => p.x)).toEqual([...points.map(p => p.x)].sort((a, b) => a - b))
  })

  it('идёт по синей линии, а не по более тёмной серой сетке', () => {
    const width = 200
    const height = 140
    const { image, drawLine, drawPath } = makeCanvas(width, height)
    const gridColor = [40, 40, 40]
    for (let x = 20; x < width; x += 20) drawLine(x, 0, x, height - 1, gridColor, 1)
    for (let y = 20; y < height; y += 20) drawLine(0, y, width - 1, y, gridColor, 1)
    const curveY = x => 75 + 18 * Math.sin((x - 10) / 180 * Math.PI)
    const curvePts = []
    for (let x = 10; x <= 190; x += 2) curvePts.push({ x, y: curveY(x) })
    drawPath(curvePts, [70, 150, 215], 4)

    const calibration = {
      version: 1, image_width: width, image_height: height,
      x: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: width, value: width }] },
      y: { scale_type: 'linear', refs: [{ px: 0, value: height }, { px: height, value: 0 }] },
    }
    const points = traceCurvePoints(
      image,
      [{ x: 15, y: curveY(15) }, { x: 185, y: curveY(185) }],
      calibration,
      { corridor: 32, sensitivity: 0.8, tolerance: 1.5 },
    )
    expect(points.length).toBeGreaterThan(2)
    for (const p of points) {
      expect(Math.abs((height - p.y) - curveY(p.x))).toBeLessThan(5)
    }
  })

  it('предпочитает толстую серую линию тонкой линии того же цвета', () => {
    const width = 200
    const height = 140
    const { image, drawLine, drawPath } = makeCanvas(width, height)
    const color = [75, 75, 75]
    // Хорда — тонкая прямая того же цвета, кратчайший путь между якорями.
    drawLine(15, 60, 185, 60, color, 1)
    // Целевая — толстая дуга, чуть длиннее хорды.
    const arcY = x => 60 + 24 * Math.sin((x - 15) / 170 * Math.PI)
    const arcPts = []
    for (let x = 15; x <= 185; x += 2) arcPts.push({ x, y: arcY(x) })
    drawPath(arcPts, color, 5)

    const calibration = {
      version: 1, image_width: width, image_height: height,
      x: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: width, value: width }] },
      y: { scale_type: 'linear', refs: [{ px: 0, value: height }, { px: height, value: 0 }] },
    }
    const points = traceCurvePoints(
      image,
      [{ x: 15, y: 60 }, { x: 185, y: 60 }],
      calibration,
      { corridor: 40, sensitivity: 0.75, tolerance: 1.5 },
    )
    expect(points.length).toBeGreaterThan(2)
    expect(points.some(p => height - p.y > 76)).toBe(true)
    for (const p of points) {
      expect(Math.abs((height - p.y) - arcY(p.x))).toBeLessThan(6)
    }
  })

  it('перешагивает разрыв под подписью и сглаживает его по касательным', () => {
    const width = 220
    const height = 140
    const { image, drawPath, setPixel } = makeCanvas(width, height)
    const arcY = x => 95 - 32 * Math.exp(-(((x - 110) / 28) ** 2))
    const pts = []
    for (let x = 10; x <= 210; x += 2) {
      if (x >= 92 && x <= 128) continue
      pts.push({ x, y: arcY(x) })
    }
    drawPath(pts, [70, 150, 215], 3)
    // Чёрная подпись/ореол поверх линии в разрыве.
    for (let x = 92; x <= 128; x++) {
      for (let y = 55; y <= 80; y++) setPixel(x, y, [20, 20, 20])
    }
    const calibration = {
      version: 1, image_width: width, image_height: height,
      x: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: width, value: width }] },
      y: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: height, value: height }] },
    }
    const points = traceCurvePoints(
      image,
      [{ x: 15, y: arcY(15) }, { x: 205, y: arcY(205) }],
      calibration,
      { corridor: 40, sensitivity: 0.8, tolerance: 1, maxGap: 70 },
    )
    const bridge = points.filter(p => p.x > 96 && p.x < 124)
    expect(bridge.length).toBeGreaterThan(0)
    // Без моста прямой отрезок между краями разрыва был бы на y≈74;
    // мост по касательным прогибается вниз к дуге.
    expect(Math.min(...bridge.map(p => p.y))).toBeLessThan(70)
  })

  it('идёт по выгнутой толстой линии, даже если она выходит за «коридор» прямого отрезка', () => {
    const width = 240
    const height = 180
    const { image, drawPath } = makeCanvas(width, height)
    const arcY = x => 40 + 55 * Math.sin((x - 20) / 200 * Math.PI)
    const pts = []
    for (let x = 20; x <= 220; x += 2) pts.push({ x, y: arcY(x) })
    drawPath(pts, [95, 95, 95], 5)
    // Более тёмная тонкая сетка внутри области.
    const calibration = {
      version: 1, image_width: width, image_height: height,
      x: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: width, value: width }] },
      y: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: height, value: height }] },
    }
    const points = traceCurvePoints(
      image,
      [{ x: 20, y: arcY(20) }, { x: 220, y: arcY(220) }],
      calibration,
      { corridor: 8, sensitivity: 0.75, tolerance: 1.5, maxGap: 0 },
    )
    // Верхняя точка дуги ~y=95, середина должна следовать дуге, а не прямой y=40.
    expect(points.some(p => p.x > 90 && p.x < 150 && p.y > 75)).toBe(true)
    const mid = points.filter(p => p.x > 60 && p.x < 180)
    expect(mid.length).toBeGreaterThan(0)
    for (const p of points) {
      expect(Math.abs(p.y - arcY(p.x))).toBeLessThan(15)
    }
  })

  it('возвращает пустой список без двух якорей', () => {
    const img = makeImage(10, 10, () => {})
    expect(traceCurvePoints(img, [], null)).toEqual([])
  })
})

describe('traceCurvePointsBatch', () => {
  const makeTwoCurvesImage = () => {
    const width = 200
    const height = 140
    const { image, drawPath } = makeCanvas(width, height)
    const topY = x => 40 + 10 * Math.sin((x - 10) / 180 * Math.PI)
    const bottomY = x => 95 - 12 * Math.sin((x - 10) / 180 * Math.PI)
    const drawCurve = (fn, color) => {
      const pts = []
      for (let x = 10; x <= 190; x += 2) pts.push({ x, y: fn(x) })
      drawPath(pts, color, 4)
    }
    drawCurve(topY, [60, 60, 60])
    drawCurve(bottomY, [70, 150, 215])
    const calibration = {
      version: 1, image_width: width, image_height: height,
      x: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: width, value: width }] },
      y: { scale_type: 'linear', refs: [{ px: 0, value: height }, { px: height, value: 0 }] },
    }
    return { image, calibration, topY, bottomY }
  }

  it('трассирует несколько кривых независимо по одной подложке', () => {
    const { image, calibration, topY, bottomY } = makeTwoCurvesImage()
    const results = traceCurvePointsBatch(image, [
      [{ x: 15, y: topY(15) }, { x: 185, y: topY(185) }],
      [{ x: 15, y: bottomY(15) }, { x: 185, y: bottomY(185) }],
    ], calibration, { corridor: 24, sensitivity: 0.8, tolerance: 1.5, maxGap: 0 })
    expect(results).toHaveLength(2)
    expect(results[0].error).toBeNull()
    expect(results[1].error).toBeNull()
    for (const p of results[0].points) {
      expect(Math.abs((140 - p.y) - topY(p.x))).toBeLessThan(5)
    }
    for (const p of results[1].points) {
      expect(Math.abs((140 - p.y) - bottomY(p.x))).toBeLessThan(5)
    }
  })

  it('не роняет остальные пары, если одна пара неполная', () => {
    const { image, calibration, topY } = makeTwoCurvesImage()
    const results = traceCurvePointsBatch(image, [
      [{ x: 15, y: topY(15) }, { x: 185, y: topY(185) }],
      [{ x: 15, y: topY(15) }],
    ], calibration, { corridor: 24, sensitivity: 0.8, tolerance: 1.5, maxGap: 0 })
    expect(results[0].points.length).toBeGreaterThan(2)
    expect(results[0].error).toBeNull()
    expect(results[1].error).toBeTruthy()
  })
})
