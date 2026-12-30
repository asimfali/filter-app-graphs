import { describe, it, expect } from 'vitest'
import { getChartFormulaVars, parseFormulaNumber } from '../chartFormulaVars'
import { normalizeAxes } from '../chartConfig'

describe('chartFormulaVars — Dрк для формул', () => {
  it('разбирает число из фильтра Диаметр РК', () => {
    const vars = getChartFormulaVars({
      product_external_id: 'ВРН-ДУ-3,15',
      filters: [{
        id: 1,
        axis: { code: 'diam_RK', name: 'Диаметр РК' },
        values: [{ id: 10, value: '3,15' }],
        is_exclude: false,
      }],
    })
    expect(vars).toEqual({ D: 3.15 })
  })

  it('берёт размер из названия изделия, если фильтра нет', () => {
    expect(getChartFormulaVars({ product_external_id: 'ВРН-ДУ-3,15', filters: [] }))
      .toEqual({ D: 3.15 })
    expect(getChartFormulaVars({ product_external_id: 'ВЦ 4-70-2,5' })).toEqual({ D: 2.5 })
  })

  it('игнорирует exclude-фильтр и возвращает пустой объект без данных', () => {
    expect(getChartFormulaVars({
      filters: [{
        id: 1, axis: { code: 'diam_RK', name: 'Диаметр РК' },
        values: [{ id: 10, value: '3,15' }], is_exclude: true,
      }],
    })).toEqual({})
    expect(getChartFormulaVars({})).toEqual({})
  })

  it('parseFormulaNumber понимает запятую и «4х2»', () => {
    expect(parseFormulaNumber('3,15')).toBe(3.15)
    expect(parseFormulaNumber('4х2')).toBe(4)
    expect(parseFormulaNumber('')).toBeNull()
  })

  it('normalizeAxes сохраняет производную ось с D при переданных formulaVars', () => {
    const axes = normalizeAxes({
      items: [
        { id: 'x', orientation: 'bottom', min: 0, max: 10, scale_type: 'linear' },
        { id: 'y', orientation: 'left', min: 80, max: 1000, scale_type: 'log' },
        { id: 'y2', orientation: 'right', label: 'Доп', derived: { base_axis: 'y', formula: 'x / D' } },
      ],
    }, { formulaVars: { D: 2 } })
    const y2 = axes.items.find(a => a.id === 'y2')
    expect(y2.derived).toEqual({ base_axis: 'y', formula: 'x / D' })
    expect(y2.min).toBeCloseTo(40, 6)
    expect(y2.max).toBeCloseTo(500, 6)
  })
})
