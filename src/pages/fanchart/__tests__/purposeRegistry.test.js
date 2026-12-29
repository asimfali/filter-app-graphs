import { describe, it, expect, afterEach } from 'vitest'
import {
  DEFAULT_STYLE_PURPOSES,
  getRuntimeStylePurposes,
  getStylePurposeLabel,
  normalizeStylePurposes,
  purposeDefinitionsFromApi,
  resetRuntimeStylePurposes,
  setRuntimeStylePurposes,
} from '../purposeRegistry'

afterEach(() => {
  resetRuntimeStylePurposes()
})

describe('purposeRegistry — назначения стилей', () => {
  it('по умолчанию отдаёт 5 встроенных назначений', () => {
    expect(getRuntimeStylePurposes().map(p => p.code)).toEqual(DEFAULT_STYLE_PURPOSES.map(p => p.code))
    expect(getStylePurposeLabel('print')).toBe('Печать')
  })

  it('загруженный справочник заменяет названия и добавляет пользовательские назначения', () => {
    setRuntimeStylePurposes([
      { id: 1, code: 'print', name: 'Печать A4', sort_order: 2 },
      { id: 2, code: 'presentation', name: 'Презентация', sort_order: 0 },
    ])
    expect(getRuntimeStylePurposes().map(p => p.code)).toEqual(['presentation', 'print'])
    expect(getStylePurposeLabel('print')).toBe('Печать A4')
    expect(getStylePurposeLabel('presentation')).toBe('Презентация')
    expect(getStylePurposeLabel('missing', 'fallback')).toBe('fallback')
  })

  it('нормализация сортирует, отсеивает дубли и пустой список заменяет fallback', () => {
    const list = normalizeStylePurposes([
      { code: 'b', name: 'B', sort_order: 5 },
      { code: 'a', name: 'A', sort_order: 1 },
      { code: 'a', name: 'Dup', sort_order: 2 },
      { code: '', name: 'Bad' },
    ])
    expect(list.map(p => p.code)).toEqual(['a', 'b'])
    expect(purposeDefinitionsFromApi([]).map(p => p.code)).toEqual(DEFAULT_STYLE_PURPOSES.map(p => p.code))
  })
})
