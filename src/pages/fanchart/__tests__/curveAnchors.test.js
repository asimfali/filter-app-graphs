import { describe, it, expect } from 'vitest'
import { buildScale } from '../chartMath'
import {
  defaultCurveAnchorPoint,
  projectPointToCurve,
  sampleCurveOnScreen,
  sampleInteriorCurveAnchors,
} from '../curveAnchors'

const xScale = buildScale('linear', [0, 10], [0, 400])
const yScale = buildScale('linear', [0, 100], [300, 0])
const linePoints = [
  { x: 1, y: 20 },
  { x: 5, y: 50 },
  { x: 9, y: 80 },
]

describe('curveAnchors — якорь скользит по кривой', () => {
  it('сэмплирует кривую и исключает её концы из кандидатов', () => {
    const samples = sampleCurveOnScreen(linePoints, xScale, yScale, 'linear')
    expect(samples.length).toBeGreaterThan(2)
    expect(samples[0].px).toBeCloseTo(xScale(1))
    expect(samples.at(-1).px).toBeCloseTo(xScale(9))

    const anchors = sampleInteriorCurveAnchors(
      linePoints, xScale, yScale, 'linear',
      { marginPx: 12, stepPx: 16 },
    )
    expect(anchors.length).toBeGreaterThan(2)
    for (const a of anchors) {
      expect(a.arc).toBeGreaterThanOrEqual(12 - 1e-6)
      expect(a.arc).toBeLessThanOrEqual(samples.at(-1).s - 12 + 1e-6)
      // Все точки на линейной кривой (в экранных координатах).
      const expectedPy = 240 - (a.px - 40) * 90 / 160
      expect(Math.abs(a.py - expectedPy)).toBeLessThan(1)
    }
    const endpoints = [
      { px: xScale(1), py: yScale(20) },
      { px: xScale(9), py: yScale(80) },
    ]
    for (const a of anchors) {
      for (const end of endpoints) {
        expect(Math.hypot(a.px - end.px, a.py - end.py)).toBeGreaterThan(4)
      }
    }
  })

  it('якорь по умолчанию не попадает на концы кривой', () => {
    const pt = defaultCurveAnchorPoint(linePoints, xScale, yScale, 'linear')
    expect(pt).toBeTruthy()
    expect(pt.px).toBeGreaterThan(xScale(1))
    expect(pt.px).toBeLessThan(xScale(9))
    expect(pt.py).toBeGreaterThan(yScale(80))
    expect(pt.py).toBeLessThan(yScale(20))
  })

  it('проецирует курсор на кривую и не даёт утащить якорь на конец', () => {
    // Курсор рядом с серединой кривой — проекция попадает на линию внутри.
    const mid = projectPointToCurve(
      linePoints,
      xScale(5), yScale(50) - 20,
      xScale, yScale,
      'linear',
    )
    expect(mid).toBeTruthy()
    expect(mid.x).toBeGreaterThan(1)
    expect(mid.x).toBeLessThan(9)
    expect(mid.px).toBeCloseTo(xScale(mid.x), 3)
    expect(mid.py).toBeCloseTo(yScale(mid.y), 3)

    // Курсор далеко за концом — проекция всё равно не на конце.
    const nearStart = projectPointToCurve(
      linePoints,
      xScale(1) - 100, yScale(20) + 100,
      xScale, yScale,
      'linear',
      { marginPx: 12 },
    )
    expect(Math.hypot(
      nearStart.px - xScale(1),
      nearStart.py - yScale(20),
    )).toBeGreaterThan(2)
    expect(nearStart.px).toBeGreaterThan(xScale(1))
  })
})
