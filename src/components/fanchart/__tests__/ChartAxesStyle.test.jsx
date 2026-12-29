import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import ChartAxes from '../ChartAxes'
import LeaderLabel from '../LeaderLabel'
import { DEFAULT_AXIS_GRID_STYLE, defaultPrimaryAxes } from '../../../pages/fanchart/chartConfig'
import { scaleLinear } from '@visx/scale'

function makeAxisProps(stylePatch = {}) {
  const axes = defaultPrimaryAxes({ xDomain: [0, 10], yDomain: [0, 100], scaleType: 'linear' })
  axes.items = axes.items.map(item => ({ ...item, min: 0, max: item.id === 'x' ? 10 : 100 }))
  axes.style = { ...DEFAULT_AXIS_GRID_STYLE, ...stylePatch }
  const scales = {
    x: scaleLinear({ domain: [0, 10], range: [0, 200] }),
    y: scaleLinear({ domain: [0, 100], range: [100, 0] }),
  }
  return {
    axes,
    scales,
    domains: { x: [0, 10], y: [0, 100] },
    innerW: 200,
    innerH: 100,
  }
}

describe('ChartAxes и LeaderLabel — стили', () => {
  it('скрывает стрелки осей при axis_show_arrows=false и показывает при true', () => {
    const withArrows = makeAxisProps({ axis_show_arrows: true })
    const { container: c1 } = render(<ChartAxes {...withArrows} />)
    expect(c1.querySelectorAll('polygon').length).toBeGreaterThan(0)

    const withoutArrows = makeAxisProps({ axis_show_arrows: false })
    const { container: c2 } = render(<ChartAxes {...withoutArrows} />)
    expect(c2.querySelectorAll('polygon').length).toBe(0)
  })

  it('применяет шрифт и размеры из style', () => {
    const props = makeAxisProps({
      font_family: 'Arial, sans-serif',
      axis_label_font_size: 18,
      axis_tick_font_size: 13,
      axis_tick_size: 9,
    })
    const { container } = render(<ChartAxes {...props} />)
    const texts = [...container.querySelectorAll('text')]
    expect(texts.length).toBeGreaterThan(0)
    expect(texts.some(t => t.getAttribute('style')?.includes('Arial'))).toBe(true)
    expect(texts.some(t => t.getAttribute('font-size') === '18')).toBe(true)
    expect(texts.some(t => t.getAttribute('font-size') === '13')).toBe(true)
    const lines = [...container.querySelectorAll('line')]
    expect(lines.some(l => l.getAttribute('y2') === '109')).toBe(true)
  })

  it('задаёт расстояние подписи и подподписи для каждой оси отдельно', () => {
    const base = makeAxisProps({
      axis_label_overrides: {
        x: { label_distance: 80, sublabel_distance: 60 },
        y: { label_distance: 50, sublabel_distance: 40 },
      },
    })
    base.axes = {
      ...base.axes,
      items: base.axes.items.map(item => (
        item.id === 'x' ? { ...item, label: 'Q', temperature: 20 }
          : { ...item, label: 'Pv', temperature: 20 }
      )),
    }
    const { container } = render(<ChartAxes {...base} />)
    const texts = [...container.querySelectorAll('text')]
    const qLabel = texts.find(t => t.textContent === 'Q')
    const pvLabel = texts.find(t => t.textContent === 'Pv')
    expect(qLabel.getAttribute('y')).toBe('180') // innerH 100 + 80
    expect(pvLabel.getAttribute('x')).toBe('-50') // override y
    const temps = texts.filter(t => t.textContent === 't=20°C')
    expect(temps.length).toBe(2)
    const xTemp = temps.find(t => t.getAttribute('x') === '0')
    const yTemp = temps.find(t => t.getAttribute('x') !== '0')
    expect(xTemp.getAttribute('y')).toBe('160') // innerH 100 + 60
    expect(yTemp.getAttribute('x')).toBe('-40') // override y sublabel
  })

  it('скрывает тики под подписью оси по per-axis настройке и игнорирует глобальные ключи', () => {
    const shown = makeAxisProps({})
    shown.axes = {
      ...shown.axes,
      style: { ...shown.axes.style, axis_label_overrides: { y: { hide_ticks_under_label: false } } },
      items: shown.axes.items.map(item => (
        item.id === 'y' ? { ...item, label: 'Очень длинная подпись оси Y' } : item
      )),
    }
    const { container: c1 } = render(<ChartAxes {...shown} />)
    const shownCount = c1.querySelectorAll('text').length

    const hiddenProps = makeAxisProps({})
    hiddenProps.axes = {
      ...shown.axes,
      style: { ...hiddenProps.axes.style, axis_label_overrides: { y: { hide_ticks_under_label: true } } },
    }
    const { container: c2 } = render(<ChartAxes {...hiddenProps} />)
    const hiddenCount = c2.querySelectorAll('text').length
    expect(hiddenCount).toBeLessThan(shownCount)
    expect(c2.textContent).toContain('Очень длинная подпись оси Y')

    // Старые глобальные ключи больше не двигают подписи: только per-axis
    const legacy = makeAxisProps({
      axis_label_distance: 80,
      axis_sublabel_distance: 60,
      hide_ticks_under_axis_label: true,
    })
    legacy.axes = {
      ...legacy.axes,
      items: legacy.axes.items.map(item => (
        item.id === 'x' ? { ...item, label: 'Q' } : { ...item, label: 'Pv' }
      )),
    }
    const { container: c3 } = render(<ChartAxes {...legacy} />)
    const qLabel = [...c3.querySelectorAll('text')].find(t => t.textContent === 'Q')
    const pvLabel = [...c3.querySelectorAll('text')].find(t => t.textContent === 'Pv')
    expect(qLabel.getAttribute('y')).not.toBe('180')
    expect(pvLabel.getAttribute('x')).not.toBe('-80')
  })

  it('скрывает вертикальные тики Y под подписью при крупных тиках и малом label_distance', () => {
    const props = makeAxisProps({
      axis_tick_font_size: 16,
      axis_label_font_size: 12,
      axis_show_arrows: false,
      axis_label_overrides: { y: { label_distance: 5, hide_ticks_under_label: true } },
    })
    props.axes = {
      ...props.axes,
      items: props.axes.items.map(item => (
        item.id === 'y' ? { ...item, label: 'Pv, Па' } : { ...item, label: 'Q' }
      )),
    }
    const { container } = render(<ChartAxes {...props} />)
    const texts = [...container.querySelectorAll('text')].map(t => t.textContent)
    expect(texts).toContain('Pv, Па')
    expect(texts).not.toContain('100')
    expect(texts).not.toContain('80')
  })

  it('LeaderLabel рисует/скрывает точку на конце выноски', () => {
    const base = {
      text: 'n=1000',
      labelX: 100,
      labelY: 40,
      anchorX: 40,
      anchorY: 80,
      showLeader: true,
      leaderPoint: { size: 4, color: '#ff0000', shape: 'circle' },
    }
    const { container: shown } = render(
      <svg><LeaderLabel {...base} showLeaderPoint /></svg>,
    )
    const point = shown.querySelector('[data-leader-point="true"]')
    expect(point).toBeTruthy()
    expect(point.getAttribute('r')).toBe('4')

    const { container: hidden } = render(
      <svg><LeaderLabel {...base} showLeaderPoint={false} /></svg>,
    )
    expect(hidden.querySelector('[data-leader-point="true"]')).toBeNull()
  })
})
