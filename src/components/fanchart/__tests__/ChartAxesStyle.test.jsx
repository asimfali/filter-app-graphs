import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import ChartAxes from '../ChartAxes'
import LeaderLabel from '../LeaderLabel'
import { DEFAULT_AXIS_GRID_STYLE, defaultPrimaryAxes } from '../../../pages/fanchart/chartConfig'
import { computeLabelGeometry } from '../../../pages/fanchart/labelLayout'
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

  it('поворачивает подпись оси (0/90) и смещает её по X/Y из стиля', () => {
    const props = makeAxisProps({
      axis_label_overrides: {
        x: { label_rotation: 90, label_offset_x: 10, label_offset_y: -5 },
        y: { label_rotation: 0, label_offset_x: -7, label_offset_y: 8 },
      },
    })
    props.axes = {
      ...props.axes,
      items: props.axes.items.map(item => (
        item.id === 'x' ? { ...item, label: 'Q' } : { ...item, label: 'Pv' }
      )),
    }
    const { container } = render(<ChartAxes {...props} />)
    const texts = [...container.querySelectorAll('text')]
    const qLabel = texts.find(t => t.textContent === 'Q')
    const pvLabel = texts.find(t => t.textContent === 'Pv')
    expect(qLabel.getAttribute('x')).toBe('210')
    expect(qLabel.getAttribute('y')).toBe('123')
    expect(qLabel.getAttribute('transform')).toBe('rotate(-90 210 123)')
    expect(pvLabel.getAttribute('x')).toBe('-21')
    expect(pvLabel.getAttribute('y')).toBe('0')
    expect(pvLabel.getAttribute('transform')).toBeNull()
  })

  it('рисует промежуточную сетку (тики) и отключает её по стилю', () => {
    const countXTicks = (props) => {
      const { container } = render(<ChartAxes {...props} />)
      return [...container.querySelectorAll('line')].filter(
        l => l.getAttribute('x1') === l.getAttribute('x2')
          && l.getAttribute('y1') === '100',
      ).length
    }
    const withMinor = countXTicks(makeAxisProps({
      axis_show_minor_ticks: true,
      axis_minor_tick_size: 9,
      axis_tick_size: 4,
    }))
    const withoutMinor = countXTicks(makeAxisProps({
      axis_show_minor_ticks: false,
      axis_tick_size: 4,
    }))
    expect(withMinor).toBeGreaterThan(withoutMinor)
    expect(withoutMinor).toBeGreaterThan(0)
  })

  it('задаёт расстояние между осями в стиле и сдвиг отдельной оси', () => {
    const build = (stylePatch) => {
      const props = makeAxisProps(stylePatch)
      props.axes = {
        ...props.axes,
        items: [
          ...props.axes.items,
          { id: 'x2', orientation: 'bottom', label: 'Доп X', min: 0, max: 10, scale_type: 'linear', position: 1 },
          { id: 'y2', orientation: 'left', label: 'Доп Y', min: 0, max: 100, scale_type: 'linear', position: 1 },
        ],
      }
      props.scales = {
        ...props.scales,
        x2: scaleLinear({ domain: [0, 10], range: [0, 200] }),
        y2: scaleLinear({ domain: [0, 100], range: [100, 0] }),
      }
      props.domains = { ...props.domains, x2: [0, 10], y2: [0, 100] }
      return props
    }
    const { container: c1 } = render(<ChartAxes {...build({ axis_spacing_x: 70, axis_spacing_y: 80 })} />)
    // Оси X: основная y=innerH(100), доп. y=100+70
    expect([...c1.querySelectorAll('line')].some(l => l.getAttribute('x1') === '0' && l.getAttribute('y1') === '170')).toBe(true)
    // Оси Y: основная x=0, доп. x=-80
    expect([...c1.querySelectorAll('line')].some(l => l.getAttribute('x1') === '-80' && l.getAttribute('y1') === '100')).toBe(true)

    const { container: c2 } = render(
      <ChartAxes {...build({
        axis_spacing_x: 70,
        axis_spacing_y: 80,
        axis_label_overrides: { x2: { axis_offset: 33 }, y2: { axis_offset: 120 } },
      })} />,
    )
    expect([...c2.querySelectorAll('line')].some(l => l.getAttribute('x1') === '0' && l.getAttribute('y1') === '133')).toBe(true)
    expect([...c2.querySelectorAll('line')].some(l => l.getAttribute('x1') === '-120' && l.getAttribute('y1') === '100')).toBe(true)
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

  it('LeaderLabel рисует текст от alphabetic baseline, рассчитанной по метрикам шрифта', () => {
    const measureText = (text, fontSize) => text.length * fontSize * 0.55
    measureText.getVerticalMetrics = () => ({ ascent: 17, descent: 5 })
    const geometry = computeLabelGeometry({
      text: 'n=1380 об/мин',
      fontSize: 20,
      labelX: 100,
      labelY: 80,
      anchorX: 40,
      anchorY: 110,
      showLeader: true,
      measureText,
    })
    const { container } = render(
      <svg><LeaderLabel
        text="n=1380 об/мин"
        fontSize={20}
        labelX={geometry.labelX}
        labelY={geometry.labelY}
        anchorX={geometry.anchor.x}
        anchorY={geometry.anchor.y}
        geometry={geometry}
        measureText={measureText}
      /></svg>,
    )
    const text = container.querySelector('text')
    expect(text.getAttribute('y')).toBe('86')
    expect(text.getAttribute('dominant-baseline')).toBe('alphabetic')
    // Верх/низ текста не выходят за подложку: 86−17=69, 86+5=91;
    // rect: y=69−2=67 … 69−2+29=96, полка y=93.
    expect(geometry.boxY).toBeCloseTo(67)
    expect(geometry.shelf.y1).toBeCloseTo(93)
    expect(geometry.boxY).toBeLessThan(86 - 17)
    expect(geometry.boxY + geometry.boxH).toBeGreaterThan(86 + 5)
  })

  it('LeaderLabel в badge-режиме рисует скруглённую плашку с рамкой и размытием, без полки', () => {
    const geometry = computeLabelGeometry({
      text: 'n=1380 об/мин',
      fontSize: 20,
      labelX: 100,
      labelY: 80,
      anchorX: 100,
      anchorY: 150,
      showLeader: true,
      variant: 'badge',
    })
    const { container } = render(
      <svg>
        <LeaderLabel
          text="n=1380 об/мин"
          fontSize={20}
          labelX={geometry.labelX}
          labelY={geometry.labelY}
          anchorX={geometry.anchor.x}
          anchorY={geometry.anchor.y}
          geometry={geometry}
          variant="badge"
          borderColor="#38BDF8"
          borderWidth={2}
          borderOpacity={0.5}
          backdropBlur={8}
          backingFill="rgba(15,23,42,0.82)"
          backingOpacity={0.8}
        />
      </svg>,
    )
    const rect = container.querySelector('rect[data-label-variant="badge"]')
    expect(rect).toBeTruthy()
    expect(rect.getAttribute('rx')).toBe('6')
    expect(rect.getAttribute('stroke')).toBe('#38BDF8')
    expect(rect.getAttribute('stroke-width')).toBe('2')
    expect(rect.getAttribute('stroke-opacity')).toBe('0.5')
    expect(rect.getAttribute('fill')).toBe('rgba(15,23,42,0.82)')
    expect(rect.style.backdropFilter || rect.style.webkitBackdropFilter).toContain('blur(8px)')
    // В badge нет горизонтальной полки, но лидер и текст на месте.
    expect(container.querySelector('[data-leader-shelf="true"]')).toBeNull()
    expect(container.querySelector('[data-leader="true"]')).toBeTruthy()
    expect(container.querySelector('text')).toBeTruthy()
  })

  it('подписи осей X/Y рисуют технические обозначения нижним индексом через tspan', () => {
    const props = makeAxisProps({ axis_label_font_size: 20 })
    props.axes = {
      ...props.axes,
      items: props.axes.items.map(item => (
        item.id === 'x'
          ? { ...item, label: 'Q, тыс.м³/ч' }
          : { ...item, label: 'Pdv, Па' }
      )),
    }
    const { container } = render(<ChartAxes {...props} />)
    const yText = [...container.querySelectorAll('text')]
      .find(node => node.textContent === 'Pdv, Па')
    expect(yText).toBeTruthy()
    const sub = [...yText.querySelectorAll('tspan')]
      .find(node => Number(node.getAttribute('dy')) > 0)
    expect(sub).toBeTruthy()
    expect(sub.textContent).toBe('dv')
    expect(Number(sub.getAttribute('font-size'))).toBeCloseTo(20 * 0.72)
    // Текст без обозначений не оборачивается в лишние tspan.
    const xText = [...container.querySelectorAll('text')]
      .find(node => node.textContent === 'Q, тыс.м³/ч')
    expect(xText).toBeTruthy()
    expect(xText.querySelectorAll('tspan')).toHaveLength(0)
  })

  it('LeaderLabel рисует Nвал/аннотацию с индексом, а текст без обозначений — без tspan', () => {
    const { container } = render(
      <svg>
        <LeaderLabel text="Nвал, кВт" fontSize={16} labelX={10} labelY={30} anchorX={0} anchorY={40} />
        <LeaderLabel text="P=500 Па" fontSize={16} labelX={10} labelY={60} anchorX={0} anchorY={70} />
      </svg>,
    )
    const texts = [...container.querySelectorAll('text')]
    const power = texts.find(node => node.textContent === 'Nвал, кВт')
    expect(power).toBeTruthy()
    const sub = [...power.querySelectorAll('tspan')]
      .find(node => Number(node.getAttribute('dy')) > 0)
    expect(sub.textContent).toBe('вал')
    expect(Number(sub.getAttribute('font-size'))).toBeCloseTo(16 * 0.72)
    const plain = texts.find(node => node.textContent === 'P=500 Па')
    expect(plain).toBeTruthy()
    expect(plain.querySelectorAll('tspan')).toHaveLength(0)
  })
})
