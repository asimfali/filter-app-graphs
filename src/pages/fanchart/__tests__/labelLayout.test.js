import { describe, it, expect } from 'vitest'
import {
  computeLabelGeometry,
  layoutLabels,
  MIN_LEADER_LENGTH_PX,
} from '../labelLayout'

function boxesOverlap(a, b, gap = 0) {
  return a.x < b.x + b.width + gap
    && a.x + a.width + gap > b.x
    && a.y < b.y + b.height + gap
    && a.y + a.height + gap > b.y
}

const overlapCheck = boxesOverlap

describe('labelLayout — полка выноски', () => {
  it('ведёт лидер под 45° и достраивает полку под текстом', () => {
    const left = computeLabelGeometry({
      text: 'η=0,62', fontSize: 10,
      labelX: 100, labelY: 50, anchorX: 70, anchorY: 100,
      showLeader: true,
    })
    expect(left.shelf).toBeTruthy()
    expect(left.leader).toBeTruthy()
    expect(left.shelf.y1).toBeGreaterThan(left.labelY)
    expect(left.shelf.x1).toBeLessThanOrEqual(left.labelX)
    expect(left.shelf.x2).toBeGreaterThanOrEqual(left.labelX)
    expect(left.leader.y2).toBe(left.shelf.y1)
    expect(left.leader.x2).toBeGreaterThanOrEqual(left.shelf.x1)
    expect(left.leader.x2).toBeLessThanOrEqual(left.shelf.x2)
    // Лидер строго под 45°: |dx| = |dy|.
    expect(Math.abs(left.leader.x2 - left.leader.x1))
      .toBeCloseTo(Math.abs(left.leader.y2 - left.leader.y1), 5)

    const right = computeLabelGeometry({
      text: 'η=0,62', fontSize: 10,
      labelX: 100, labelY: 50, anchorX: 230, anchorY: 100,
      showLeader: true,
    })
    expect(Math.abs(right.leader.x2 - right.leader.x1))
      .toBeCloseTo(Math.abs(right.leader.y2 - right.leader.y1), 5)
  })

  it('без линии-указателя не рисует ни лидера, ни полки', () => {
    const hidden = computeLabelGeometry({
      text: 'η=0,62', fontSize: 10,
      labelX: 100, labelY: 50, anchorX: 70, anchorY: 100,
      showLeader: false,
    })
    expect(hidden.shelf).toBeNull()
    expect(hidden.leader).toBeNull()
    expect(hidden.boxH).toBeLessThan(leftBoxHeight())
  })
})

describe('labelLayout — высота по метрикам шрифта', () => {
  const makeMetrickedMeasurer = (fontSizeFactor = 1) => {
    const measure = (text, fontSize) => text.length * fontSize * 0.55 * fontSizeFactor
    measure.getVerticalMetrics = (text, fontSize) => ({
      ascent: fontSize * 0.85,
      descent: fontSize * 0.25,
    })
    return measure
  }

  it('строит высоту подложки по fontBoundingBox и ставит alphabetic baseline по центру', () => {
    const measureText = makeMetrickedMeasurer()
    const fontSize = 20
    const labelY = 80
    const geometry = computeLabelGeometry({
      text: 'n=1380 об/мин',
      fontSize,
      labelX: 100,
      labelY,
      anchorX: 50,
      anchorY: 120,
      showLeader: true,
      measureText,
    })
    expect(geometry.fontHeight).toBeCloseTo(fontSize * 1.1)
    expect(geometry.boxY).toBeCloseTo(labelY - fontSize * 1.1 / 2 - 2)
    expect(geometry.boxH).toBeCloseTo(fontSize * 1.1 + 4 + 3)
    expect(geometry.shelf.y1).toBeCloseTo(labelY + fontSize * 1.1 / 2 + 2)
    expect(geometry.dominantBaseline).toBe('alphabetic')
    expect(geometry.textBaselineY).toBeCloseTo(labelY + (fontSize * 0.85 - fontSize * 0.25) / 2)
    // Верх/низ метрического бокса отстоят от границ подложки/полки ровно на padding.
    expect(geometry.textBaselineY - fontSize * 0.85).toBeCloseTo(geometry.boxY + 2)
    expect(geometry.shelf.y1 - (geometry.textBaselineY + fontSize * 0.25)).toBeCloseTo(2)
  })

  it('без вертикальных метрик сохраняет прежний fallback 1.15em и middle baseline', () => {
    const geometry = computeLabelGeometry({
      text: 'n=1380 об/мин', fontSize: 20, labelX: 100, labelY: 80,
    })
    expect(geometry.fontHeight).toBeCloseTo(23)
    expect(geometry.dominantBaseline).toBe('middle')
    expect(geometry.textBaselineY).toBe(80)
  })

  it('передаёт метрики в автораскладку: высота бокса отличается от 1.15em', () => {
    const measureText = makeMetrickedMeasurer()
    const result = layoutLabels({
      items: [{
        id: 'a', text: 'n=1380 об/мин', fontSize: 20,
        anchorX: 100, anchorY: 100, manual: false, showLeader: true,
      }],
      bounds: { left: 0, top: 0, right: 500, bottom: 400 },
      measureText,
    })
    expect(result).toHaveLength(1)
    expect(result[0].geometry.fontHeight).toBeCloseTo(22)
    expect(result[0].geometry.boxH).toBeCloseTo(29)
    expect(result[0].geometry.box.y + result[0].geometry.box.height)
      .toBeLessThanOrEqual(400)
  })
})

function leftBoxHeight() {
  return computeLabelGeometry({
    text: 'η=0,62', fontSize: 10,
    labelX: 100, labelY: 50, anchorX: 70, anchorY: 100,
    showLeader: true,
  }).boxH
}

describe('labelLayout — автоматическая раскладка', () => {
  const bounds = { left: 0, top: 0, right: 500, bottom: 320 }

  it('разводит подписи с одинаковым якорем без наложений и в пределах поля', () => {
    const items = [
      { id: 'a', text: 'η=0,62', fontSize: 10, anchorX: 120, anchorY: 100, manual: false, showLeader: true },
      { id: 'b', text: 'η=0,7', fontSize: 10, anchorX: 120, anchorY: 100, manual: false, showLeader: true },
      { id: 'c', text: 'η=0,66', fontSize: 10, anchorX: 140, anchorY: 110, manual: false, showLeader: true },
    ]
    const result = layoutLabels({ items, bounds, gap: 4 })
    expect(result).toHaveLength(3)
    for (const r of result) {
      expect(r.fixed).toBe(false)
      expect(r.geometry.box.x).toBeGreaterThanOrEqual(bounds.left)
      expect(r.geometry.box.y).toBeGreaterThanOrEqual(bounds.top)
      expect(r.geometry.box.x + r.geometry.box.width).toBeLessThanOrEqual(bounds.right)
      expect(r.geometry.box.y + r.geometry.box.height).toBeLessThanOrEqual(bounds.bottom)
    }
    for (let i = 0; i < result.length; i++) {
      for (let j = i + 1; j < result.length; j++) {
        expect(boxesOverlap(result[i].geometry.box, result[j].geometry.box)).toBe(false)
      }
    }
  })

  it('ручная подпись остаётся на месте и служит препятствием для авто', () => {
    const items = [
      {
        id: 'manual', text: 'ручная', fontSize: 10,
        anchorX: 100, anchorY: 100, labelX: 150, labelY: 90,
        manual: true, showLeader: true,
      },
      {
        id: 'auto', text: 'авто', fontSize: 10,
        anchorX: 100, anchorY: 100, manual: false, showLeader: true,
      },
    ]
    const result = layoutLabels({ items, bounds, gap: 4 })
    const manual = result.find(r => r.id === 'manual')
    const auto = result.find(r => r.id === 'auto')
    expect(manual.fixed).toBe(true)
    expect(manual.labelX).toBe(150)
    expect(manual.labelY).toBe(90)
    expect(auto.fixed).toBe(false)
    expect(boxesOverlap(manual.geometry.box, auto.geometry.box)).toBe(false)
  })

  it('обходит препятствия (оси) и находит свободное место', () => {
    const items = [{
      id: 'a', text: 'η=0,7', fontSize: 10,
      anchorX: 50, anchorY: 50, manual: false, showLeader: true,
    }]
    const obstacles = [
      { x: 0, y: 0, width: 500, height: 45 },
      { x: 0, y: 0, width: 70, height: 320 },
    ]
    const result = layoutLabels({ items, bounds, obstacles, gap: 4 })
    const box = result[0].geometry.box
    expect(obstacles.some(o => boxesOverlap(box, o, 4))).toBe(false)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
  })

  it('скользит якорем по кандидатам на кривой и выбирает лучший', () => {
    const items = [{
      id: 'a', text: 'η=0,7', fontSize: 10,
      anchorX: 100, anchorY: 100,
      anchorCandidates: [
        { x: 100, y: 100, penalty: 1000 },
        { x: 300, y: 100, penalty: 0 },
      ],
      manual: false, showLeader: true,
    }]
    const result = layoutLabels({ items, bounds, gap: 4 })
    expect(result).toHaveLength(1)
    expect(result[0].anchorX).toBe(300)
    expect(result[0].anchorY).toBe(100)
    expect(result[0].geometry.anchor).toEqual({ x: 300, y: 100 })
  })

  it('обязательно оставляет видимый лидер-выноску у каждой подписи', () => {
    const items = Array.from({ length: 5 }, (_, i) => ({
      id: `l${i}`,
      text: `η=0,6${i}`,
      fontSize: 10,
      anchorX: 100,
      anchorY: 100,
      manual: false,
      showLeader: true,
    }))
    const result = layoutLabels({ items, bounds, gap: 4 })
    for (const r of result) {
      const leader = r.geometry.leader
      expect(leader).toBeTruthy()
      const length = Math.hypot(leader.x2 - leader.x1, leader.y2 - leader.y1)
      expect(length).toBeGreaterThanOrEqual(MIN_LEADER_LENGTH_PX - 1e-6)
      expect(Math.abs(leader.y2 - leader.y1)).toBeGreaterThanOrEqual(4 - 1e-6)
      expect(Math.abs(leader.x2 - leader.x1))
        .toBeCloseTo(Math.abs(leader.y2 - leader.y1), 5)
    }
  })

  it('избегает пересечений лидера/полки с линиями, если есть альтернатива', () => {
    const items = [{
      id: 'a', text: 'η=0,7', fontSize: 10,
      anchorX: 200, anchorY: 150, manual: false, showLeader: true,
    }]
    // Вертикальная линия справа перекрывает правую полку — выбираем левую сторону.
    const avoidRight = [{
      id: 'line',
      segments: [{ a: { x: 230, y: 0 }, b: { x: 230, y: 300 } }],
    }]
    const leftResult = layoutLabels({
      items,
      bounds: { left: 0, top: 0, right: 500, bottom: 320 },
      avoidLines: avoidRight,
      gap: 4,
    })[0]
    const leftCenter = leftResult.geometry.box.x + leftResult.geometry.box.width / 2
    expect(leftCenter).toBeLessThan(200)
    expect(leftResult.geometry.shelf.x2).toBeLessThan(230)

    // Линия слева пересекает левый лидер — выбираем правую сторону.
    const avoidLeft = [{
      id: 'line',
      segments: [{ a: { x: 195, y: 0 }, b: { x: 195, y: 300 } }],
    }]
    const rightResult = layoutLabels({
      items,
      bounds: { left: 0, top: 0, right: 500, bottom: 320 },
      avoidLines: avoidLeft,
      gap: 4,
    })[0]
    const rightCenter = rightResult.geometry.box.x + rightResult.geometry.box.width / 2
    expect(rightCenter).toBeGreaterThan(200)
    expect(rightResult.geometry.leader.x2).toBeGreaterThan(195)
  })

  it('контекстно направляет выноску: верхние подписи вверх, нижние — вниз', () => {
    const items = [
      {
        id: 'top', text: 'η=0,72', fontSize: 10,
        anchorX: 200, anchorY: 50, manual: false, showLeader: true,
      },
      {
        id: 'bottom', text: 'n=1350', fontSize: 10,
        anchorX: 200, anchorY: 280, manual: false, showLeader: true,
      },
    ]
    const result = layoutLabels({
      items,
      bounds: { left: 0, top: 0, right: 500, bottom: 320 },
      gap: 4,
    })
    const top = result.find(r => r.id === 'top')
    const bottom = result.find(r => r.id === 'bottom')
    const topCenterY = top.geometry.box.y + top.geometry.box.height / 2
    const bottomCenterY = bottom.geometry.box.y + bottom.geometry.box.height / 2
    expect(topCenterY).toBeLessThan(top.anchorY)
    expect(bottomCenterY).toBeGreaterThan(bottom.anchorY)
    expect(bottom.geometry.leader.y2).toBeGreaterThan(bottom.anchorY)
    expect(Math.abs(bottom.geometry.leader.x2 - bottom.geometry.leader.x1))
      .toBeCloseTo(Math.abs(bottom.geometry.leader.y2 - bottom.geometry.leader.y1), 5)
  })

  it('предпочитает выносить подпись наружу от пучка, если это не длиннее', () => {
    const items = [
      {
        id: 'left', text: 'η=0,61', fontSize: 10,
        anchorX: 100, anchorY: 150, manual: false, showLeader: true,
      },
      {
        id: 'right', text: 'η=0,72', fontSize: 10,
        anchorX: 300, anchorY: 150, manual: false, showLeader: true,
      },
    ]
    const result = layoutLabels({ items, bounds, gap: 4 })
    const left = result.find(r => r.id === 'left')
    const right = result.find(r => r.id === 'right')
    const leftCenterX = left.geometry.box.x + left.geometry.box.width / 2
    const rightCenterX = right.geometry.box.x + right.geometry.box.width / 2
    expect(leftCenterX).toBeLessThan(left.anchorX)
    expect(rightCenterX).toBeGreaterThan(right.anchorX)
  })

  it('не выстраивает плотный пучок подписей в одну линию', () => {
    const items = Array.from({ length: 8 }, (_, i) => ({
      id: `l${i}`,
      text: `η=0,6${i}`,
      fontSize: 10,
      anchorX: 100 + i * 8,
      anchorY: 100 + (i % 2) * 4,
      manual: false,
      showLeader: true,
    }))
    const result = layoutLabels({
      items,
      bounds: { left: 0, top: 0, right: 500, bottom: 320 },
      gap: 4,
    })
    const centersY = result.map(r => r.geometry.box.y + r.geometry.box.height / 2)
    const rows = new Set(centersY.map(y => Math.round(y / 4)))
    expect(rows.size).toBeGreaterThanOrEqual(3)
    const centersX = result.map(r => r.geometry.box.x + r.geometry.box.width / 2)
    const cols = new Set(centersX.map(x => Math.round(x / 6)))
    expect(cols.size).toBeGreaterThanOrEqual(3)
  })

  it('не ставит якорь внутрь собственной подписи или чужой', () => {
    const items = [
      {
        id: 'fixed', text: 'ручная', fontSize: 10,
        anchorX: 100, anchorY: 120, labelX: 120, labelY: 100,
        manual: true, showLeader: true,
      },
      {
        id: 'auto', text: 'авто', fontSize: 10,
        anchorX: 150, anchorY: 100,
        anchorCandidates: [
          { x: 140, y: 92 },
          { x: 300, y: 200 },
        ],
        manual: false, showLeader: true,
      },
    ]
    const result = layoutLabels({ items, bounds, gap: 4 })
    const fixed = result.find(r => r.id === 'fixed')
    const auto = result.find(r => r.id === 'auto')
    // Кандидат 140,92 попадает в ручную подпись — выбирается свободный.
    expect(auto.anchorX).toBe(300)
    expect(auto.anchorY).toBe(200)
    expect(overlapCheck(fixed.geometry.box, auto.geometry.box)).toBe(false)
  })

  it('использует переданный замер текста', () => {
    const short = layoutLabels({
      items: [{ id: 'a', text: 'η=0,7', fontSize: 10, anchorX: 100, anchorY: 100, manual: false, showLeader: true }],
      bounds,
      measureText: () => 20,
    })[0]
    const wide = layoutLabels({
      items: [{ id: 'a', text: 'η=0,7', fontSize: 10, anchorX: 100, anchorY: 100, manual: false, showLeader: true }],
      bounds,
      measureText: () => 120,
    })[0]
    expect(short.geometry.boxW).toBeLessThan(wide.geometry.boxW)
  })
})

describe('labelLayout — badge-плашка', () => {
  const common = {
    text: 'n=1380 об/мин',
    fontSize: 20,
    labelX: 100,
    labelY: 80,
    anchorX: 100,
    anchorY: 150,
    showLeader: true,
  }

  it('badge: поля 6/3, без полки, лидер к ближайшей точке края плашки', () => {
    const geometry = computeLabelGeometry({ ...common, variant: 'badge' })
    expect(geometry.variant).toBe('badge')
    expect(geometry.shelf).toBeNull()
    expect(geometry.boxX).toBe(94)
    expect(geometry.boxW).toBe(geometry.textWidth + 12)
    expect(geometry.boxH).toBeCloseTo(geometry.fontHeight + 6)
    expect(geometry.boxY).toBeCloseTo(80 - geometry.fontHeight / 2 - 3)
    // Якорь строго под плашкой — лидер приходит в середину нижнего края.
    expect(geometry.leader).toEqual({
      x1: 100,
      y1: 150,
      x2: 100,
      y2: geometry.boxY + geometry.boxH,
    })
  })

  it('shelf сохраняет прежнюю геометрию с полкой', () => {
    const geometry = computeLabelGeometry({ ...common, variant: 'shelf' })
    expect(geometry.variant).toBe('shelf')
    expect(geometry.shelf).toBeTruthy()
    expect(geometry.boxX).toBe(97)
    expect(geometry.boxW).toBe(geometry.textWidth + 6)
    expect(geometry.boxH).toBeCloseTo(geometry.fontHeight + 4 + 3)
    expect(geometry.shelf.y1).toBeCloseTo(80 + geometry.fontHeight / 2 + 2)
  })

  it('автораскладка badge использует увеличенные боковые поля и не резервирует полку', () => {
    const items = [{
      id: 'a',
      text: 'η=0,75',
      fontSize: 10,
      anchorX: 120,
      anchorY: 120,
      showLeader: true,
    }]
    const bounds = { left: 0, top: 0, right: 600, bottom: 400 }
    const badge = layoutLabels({ items, bounds, variant: 'badge' })[0]
    const shelf = layoutLabels({ items, bounds, variant: 'shelf' })[0]
    expect(badge.geometry.variant).toBe('badge')
    expect(badge.geometry.shelf).toBeNull()
    expect(badge.geometry.boxW).toBeCloseTo(shelf.geometry.boxW + 6)
    expect(badge.geometry.boxH).toBeCloseTo(shelf.geometry.boxH - 1)
    expect(badge.geometry.textBaselineY).toBeCloseTo(badge.labelY)
  })
})
