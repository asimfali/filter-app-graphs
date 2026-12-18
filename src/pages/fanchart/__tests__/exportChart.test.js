import { describe, it, expect, beforeEach } from 'vitest'
import { prepareSvgClone, safeExportFileName } from '../exportChart'

describe('exportChart', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('готовит чистый SVG: убирает служебные элементы, восстанавливает opacity, добавляет фон и viewBox', () => {
    document.body.innerHTML = `
      <svg width="400" height="300" xmlns="http://www.w3.org/2000/svg">
        <g data-export-ignore="true"><circle cx="10" cy="10" r="5" /></g>
        <g id="curve" data-export-opacity="0.8" opacity="0.35"><line x1="0" y1="0" x2="10" y2="10" /></g>
        <text class="font-gost">n=2750</text>
      </svg>
    `
    const svg = document.querySelector('svg')
    const { clone, width, height } = prepareSvgClone(svg)
    expect(width).toBe(400)
    expect(height).toBe(300)
    expect(clone.getAttribute('viewBox')).toBe('0 0 400 300')
    expect(clone.getAttribute('xmlns')).toBe('http://www.w3.org/2000/svg')
    expect(clone.querySelector('[data-export-ignore]')).toBeNull()
    expect(clone.querySelector('#curve').getAttribute('opacity')).toBe('0.8')
    expect(clone.firstChild.tagName.toLowerCase()).toBe('rect')
    expect(clone.firstChild.getAttribute('fill')).toBe('#ffffff')
    expect(clone.textContent).toContain('n=2750')
  })

  it('безопасно формирует имя файла', () => {
    expect(safeExportFileName('ВЦ 14-46-5')).toBe('ВЦ 14-46-5')
    expect(safeExportFileName('a/b:c?')).toBe('a_b_c_')
    expect(safeExportFileName('   ', 'graph')).toBe('graph')
    expect(safeExportFileName(null)).toBe('graph')
  })
})
