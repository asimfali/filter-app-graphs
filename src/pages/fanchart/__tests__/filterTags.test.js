import { describe, it, expect } from 'vitest'
import {
  filterChipLabel,
  filterLongLabel,
  mergeChartFilter,
  normalizeChartFilters,
  removeChartFilter,
} from '../filterTags'

describe('filterTags — нормализация и подписи фильтров графика', () => {
  it('нормализует фильтр и строит подписи с исключением', () => {
    const f = normalizeChartFilters([{
      id: 1,
      axis: { id: 2, name: 'Серия', code: 'TYPE' },
      values: [{ id: 3, value: 'ВКП' }, { id: 4, value: 'ВКК' }],
      is_exclude: true,
    }])[0]
    expect(f.values).toHaveLength(2)
    expect(filterChipLabel(f)).toBe('Серия: ≠ ВКП, ВКК')
    expect(filterLongLabel(f)).toBe('Серия ≠ [ВКП, ВКК]')
  })

  it('добавляет, заменяет и удаляет фильтр по id', () => {
    const first = { id: 1, axis: { id: 2, name: 'Серия' }, values: [{ id: 3, value: 'ВКП' }] }
    const second = { id: 2, axis: { id: 4, name: 'D/Dном' }, values: [{ id: 5, value: '1' }] }
    const merged = mergeChartFilter([first], second)
    expect(merged.map(f => f.id)).toEqual([1, 2])
    const replaced = mergeChartFilter(merged, { ...first, values: [{ id: 6, value: 'ВКК' }] })
    expect(replaced.find(f => f.id === 1).values[0].value).toBe('ВКК')
    expect(removeChartFilter(replaced, 2).map(f => f.id)).toEqual([1])
  })
})
