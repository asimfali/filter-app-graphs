import { describe, it, expect } from 'vitest'
import {
  buildEfficiencyZonePolygon,
  parseEfficiencyLabel,
} from '../efficiencyZone'

describe('efficiencyZone — полигон η >= threshold', () => {
  it('парсит подпись КПД: запятая, точка, проценты, число', () => {
    expect(parseEfficiencyLabel('η=0,75')).toBeCloseTo(0.75)
    expect(parseEfficiencyLabel('η=0.7')).toBeCloseTo(0.7)
    expect(parseEfficiencyLabel('75%')).toBeCloseTo(0.75)
    expect(parseEfficiencyLabel('0,66')).toBeCloseTo(0.66)
    expect(parseEfficiencyLabel(0.77)).toBeCloseTo(0.77)
    expect(parseEfficiencyLabel('η')).toBeNull()
    expect(parseEfficiencyLabel('')).toBeNull()
  })

  it('строит выпуклую оболочку по кривым с η >= порога, отбрасывая дубли и внутренние точки', () => {
    const curves = [
      // Ниже порога — не участвует, хотя точки лежат далеко снаружи.
      { curve_type: 'EFFICIENCY', label: 'η=0,70', points: [{ x: 100, y: 100 }, { x: 110, y: 110 }] },
      // Квадрат 0..4, точки намеренно в произвольном порядке.
      {
        curve_type: 'EFFICIENCY',
        label: 'η=0,75',
        points: [{ x: 0, y: 4 }, { x: 4, y: 4 }, { x: 0, y: 0 }, { x: 4, y: 0 }],
      },
      // Точки внутри квадрата и дубль (0,0) — не должны попасть в вершины.
      {
        curve_type: 'EFFICIENCY',
        label: 'η=0,80',
        points: [{ x: 1, y: 3 }, { x: 2, y: 2 }, { x: 3, y: 1 }, { x: 0, y: 0 }],
      },
      // Пустая кривая и не-EFFICIENCY игнорируются.
      { curve_type: 'EFFICIENCY', label: 'η=0,75', points: [] },
      { curve_type: 'PRESSURE', label: 'n=1380 об/мин', points: [{ x: -1, y: -1 }, { x: 9, y: 9 }] },
    ]
    const polygon = buildEfficiencyZonePolygon(curves, 0.75)
    // CCW в координатах данных, старт с (min x, min y), без повтора первой точки.
    expect(polygon).toEqual([[0, 0], [4, 0], [4, 4], [0, 4]])
  })

  it('порог между подписанными контурами выбирает только кривые с η >= порога', () => {
    const curves = [
      { curve_type: 'EFFICIENCY', label: 'η=0,75', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }] },
      { curve_type: 'EFFICIENCY', label: 'η=0,80', points: [{ x: 0, y: 0 }, { x: 3, y: 1 }, { x: 2, y: 2 }, { x: 1, y: 3 }] },
    ]
    const polygon = buildEfficiencyZonePolygon(curves, 0.76)
    expect(polygon).toEqual([[0, 0], [3, 1], [1, 3]])
    // При пороге выше максимального η зоны нет.
    expect(buildEfficiencyZonePolygon(curves, 0.81)).toBeNull()
  })

  it('фикстура с несколькими кривыми η: обход, отсутствие дублей, исключение η=0,70', () => {
    const curves = [
      {
        curve_type: 'EFFICIENCY',
        label: 'η=0,75',
        points: [{ x: 63.3933, y: 2454.4469 }, { x: 1.2205, y: 136.4901 }],
      },
      {
        curve_type: 'EFFICIENCY',
        label: 'η=0,77',
        points: [{ x: 82.7189, y: 2249.1826 }, { x: 1.607, y: 123.8571 }],
      },
      {
        curve_type: 'EFFICIENCY',
        label: 'η=0,70',
        points: [{ x: 179.4546, y: 1581.3781 }, { x: 3.2762, y: 84.473 }],
      },
    ]
    const polygon = buildEfficiencyZonePolygon(curves, 0.75)
    expect(polygon).toEqual([
      [1.2205, 136.4901],
      [1.607, 123.8571],
      [82.7189, 2249.1826],
      [63.3933, 2454.4469],
    ])
    const keys = polygon.map(([x, y]) => `${x}:${y}`)
    expect(new Set(keys).size).toBe(polygon.length)
    expect(keys[0]).not.toBe(keys[keys.length - 1])
    // Ни одна вершина не взята из кривой η=0,70.
    expect(polygon.some(([x, y]) => x === 179.4546 || y === 1581.3781)).toBe(false)
  })

  it('возвращает null для вырожденных случаев', () => {
    const twoPointCurve = {
      curve_type: 'EFFICIENCY',
      label: 'η=0,75',
      points: [{ x: 1, y: 2 }, { x: 3, y: 4 }],
    }
    expect(buildEfficiencyZonePolygon([twoPointCurve], 0.75)).toBeNull()
    expect(buildEfficiencyZonePolygon([{
      curve_type: 'EFFICIENCY',
      label: 'η=0,75',
      points: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }],
    }], 0.75)).toBeNull()
    expect(buildEfficiencyZonePolygon([], 0.75)).toBeNull()
    expect(buildEfficiencyZonePolygon([twoPointCurve], NaN)).toBeNull()
    // Некорректные точки игнорируются.
    expect(buildEfficiencyZonePolygon([{
      curve_type: 'EFFICIENCY',
      label: 'η=0,75',
      points: [{ x: 'bad', y: 1 }, { x: 1, y: 2 }],
    }], 0.75)).toBeNull()
  })
})
