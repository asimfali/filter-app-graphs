import { describe, it, expect } from 'vitest'
import { normalizeAxes } from '../chartConfig'
import { mergeAxesStructure } from '../axisStructure'

const primary = (id, orientation, label, min, max) => ({
  id, orientation, position: 0, label, unit: '', scale_type: 'log',
  min, max, show_ticks: true,
})

describe('mergeAxesStructure — применение осей ко всем', () => {
  it('копирует доп. оси и формулы пересчёта, сохраняя первичные оси целиком', () => {
    const source = normalizeAxes({
      items: [
        primary('x', 'bottom', 'Q, тыс.м³/ч', 0.9, 10),
        primary('y', 'left', 'Pv, Па', 60, 1000),
        { ...primary('y2', 'right', 'Доп. ось Y', 1, 100), derived: { base_axis: 'y', formula: 'x * 2' } },
        { ...primary('y3', 'left', 'Ещё ось', 10, 500), derived: { base_axis: 'y2', formula: 'x' } },
        primary('y_extra', 'right', 'Независимая', 1, 10),
      ],
      layer_axes: {
        PRESSURE: { x_axis: 'x', y_axis: 'y' },
        EFFICIENCY: { x_axis: 'x', y_axis: 'y_extra' },
      },
    })
    const target = normalizeAxes({
      items: [
        primary('x', 'bottom', 'Q, м³/ч', 100, 20000),
        primary('y', 'left', 'Pv, кПа', 0.5, 12),
        { ...primary('old_extra', 'right', 'Старая', 1, 2) },
      ],
      layer_axes: {
        PRESSURE: { x_axis: 'x', y_axis: 'y' },
        EFFICIENCY: { x_axis: 'x', y_axis: 'y' },
      },
    })
    const merged = mergeAxesStructure(target, source, {
      xDomain: [100, 20000], yDomain: [0.5, 12], scaleType: 'log', xLabel: 'Q, м³/ч', yLabel: 'Pv, кПа',
    })
    expect(merged.items.map(a => a.id)).toEqual(['x', 'y', 'y2', 'y3', 'y_extra'])
    expect(merged.items[0]).toMatchObject({ label: 'Q, м³/ч', min: 100, max: 20000 })
    expect(merged.items[1]).toMatchObject({ label: 'Pv, кПа', min: 0.5, max: 12 })
    const y2 = merged.items.find(a => a.id === 'y2')
    const y3 = merged.items.find(a => a.id === 'y3')
    expect(y2.derived).toEqual({ base_axis: 'y', formula: 'x * 2' })
    expect(y3.derived).toEqual({ base_axis: 'y', formula: 'x' })
    expect(merged.layer_axes.EFFICIENCY).toEqual({ x_axis: 'x', y_axis: 'y_extra' })
    expect(merged.layer_axes.PRESSURE).toEqual({ x_axis: 'x', y_axis: 'y' })
  })

  it('применяет к графику с теми же осями все доп. оси и вычищает лишние', () => {
    const source = normalizeAxes({
      items: [
        primary('x', 'bottom', 'Q', 0.3, 2),
        primary('y', 'left', 'Pv', 60, 1000),
        { ...primary('y2', 'right', 'N', 1, 10), derived: { base_axis: 'y', formula: 'x' } },
      ],
    })
    const target = normalizeAxes({
      items: [
        primary('x', 'bottom', 'Q2', 0.5, 5),
        primary('y', 'left', 'Pv2', 80, 2000),
        { ...primary('z', 'right', 'Z', 1, 2) },
      ],
    })
    const merged = mergeAxesStructure(target, source, { xDomain: [0.5, 5], yDomain: [80, 2000] })
    expect(merged.items.map(a => a.id)).toEqual(['x', 'y', 'y2'])
    expect(merged.items[0]).toMatchObject({ id: 'x', min: 0.5, max: 5, label: 'Q2' })
    expect(merged.items[1]).toMatchObject({ id: 'y', min: 80, max: 2000, label: 'Pv2' })
  })
})
