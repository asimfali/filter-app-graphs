import { describe, it, expect, beforeEach } from 'vitest'
import { getCachedOcr, setCachedOcr, mergeOcrItems, uniqueOcrLabels } from '../ocrCache'

beforeEach(() => {
  localStorage.clear()
})

describe('ocrCache', () => {
  it('сохраняет и читает OCR по URL изображения', () => {
    const items = [{ text: '0,25', number: 0.25, bbox: [1, 2, 10, 12] }]
    setCachedOcr('/media/bg.png', items)
    expect(getCachedOcr('/media/bg.png')).toEqual(items)
    expect(getCachedOcr('/media/other.png')).toEqual([])
  })

  it('мержит region-результаты без дублей и отдаёт уникальные подписи', () => {
    const base = [{ text: '0,25', bbox: [10, 10, 40, 30] }, { text: 'n=1350', bbox: [50, 50, 90, 70] }]
    const merged = mergeOcrItems(base, [{ text: '0,25', bbox: [11, 10, 40, 30] }, { text: '0,55', bbox: [100, 100, 130, 120] }])
    expect(merged).toHaveLength(3)
    expect(uniqueOcrLabels(merged)).toEqual(['0,25', 'n=1350', '0,55'])
  })
})
