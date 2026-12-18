import { describe, it, expect } from 'vitest'
import { parseIntLocale, parseLocaleNumber } from '../localeNumber'

describe('parseLocaleNumber', () => {
  it('принимает точку и запятую как десятичный разделитель', () => {
    expect(parseLocaleNumber('0.1')).toBe(0.1)
    expect(parseLocaleNumber('0,1')).toBe(0.1)
    expect(parseLocaleNumber(' 2,5 ')).toBe(2.5)
    expect(parseLocaleNumber(3)).toBe(3)
    expect(Number.isNaN(parseLocaleNumber(''))).toBe(true)
    expect(Number.isNaN(parseLocaleNumber('abc'))).toBe(true)
  })

  it('целые значения тоже понимают запятую', () => {
    expect(parseIntLocale('12')).toBe(12)
    expect(parseIntLocale('12,0')).toBe(12)
    expect(Number.isNaN(parseIntLocale(''))).toBe(true)
  })
})
