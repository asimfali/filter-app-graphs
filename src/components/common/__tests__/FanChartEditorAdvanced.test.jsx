import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import FanChartEditor from '../FanChartEditor'
import { normalizeAxes, normalizeCalibration, normalizeLayerSettings } from '../../../pages/fanchart/chartConfig'
import { normalizeChartStyle } from '../../../pages/fanchart/stylePresets'
import { prepareSvgClone } from '../../../pages/fanchart/exportChart'

const axes = normalizeAxes({
  primary_x: 'x', primary_y: 'y',
  items: [
    { id: 'x', orientation: 'bottom', label: 'Q', unit: 'м³/ч', scale_type: 'linear', min: 0, max: 10 },
    { id: 'y', orientation: 'left', label: 'Pv', unit: 'Па', scale_type: 'log', min: 1, max: 100 },
    { id: 'eta', orientation: 'right', label: 'КПД', unit: '', scale_type: 'linear', min: 0, max: 1 },
  ],
  layer_axes: {
    PRESSURE: { x_axis: 'x', y_axis: 'y' },
    EFFICIENCY: { x_axis: 'x', y_axis: 'eta' },
  },
})

const pressure = {
  id: 'p1', curve_type: 'PRESSURE', label: 'n=100',
  points: [{ x: 2, y: 10 }, { x: 5, y: 30 }, { x: 8, y: 60 }],
}
const efficiency = {
  id: 'e1', curve_type: 'EFFICIENCY', label: 'η=0.7',
  points: [{ x: 2, y: 0.5 }, { x: 5, y: 0.7 }],
}

function setup(props = {}) {
  return render(
    <FanChartEditor
      width={700} height={500}
      curves={[pressure, efficiency]}
      axes={axes}
      editable
      {...props}
    />,
  )
}

describe('FanChartEditor — многоосевой рендер и слои', () => {
  it('рисует дополнительные оси и их подписи', () => {
    const { container, getByText, queryByText } = setup()
    const findText = value => [...container.querySelectorAll('text')]
      .find(el => el.textContent === value)
    const qLabel = findText('Q')
    const pvLabel = findText('Pv')
    expect(qLabel).toBeInTheDocument()
    expect(pvLabel).toBeInTheDocument()
    expect(getByText('КПД')).toBeInTheDocument()
    // Подпись оси Y вертикальная (повёрнута на -90°) и стоит у оси; верхняя
    // числовая подпись (100) скрыта — на её месте подпись оси.
    expect(pvLabel.getAttribute('transform')).toContain('rotate(-90')
    expect(Number(pvLabel.getAttribute('y'))).toBeLessThanOrEqual(0)
    expect(pvLabel.getAttribute('text-anchor')).toBe('end')
    expect(Number(pvLabel.getAttribute('x'))).toBeGreaterThan(-30)
    expect(queryByText('100')).toBeNull()
    expect(qLabel.getAttribute('transform')).toBeNull()
    expect(qLabel.getAttribute('text-anchor')).toBe('end')
    expect(Number(qLabel.getAttribute('x'))).toBeGreaterThan(0)
    expect(document.querySelectorAll('path.visx-linepath')).toHaveLength(2)
  })

  it('рисует кривые слоя выбранным типом линии (сплошная/штрих/пунктир)', () => {
    const dashed = normalizeLayerSettings({
      layers: { PRESSURE: { line_type: 'dashed' }, EFFICIENCY: { line_type: 'dotted' } },
    })
    const { container } = setup({ layerSettings: dashed })
    const paths = [...container.querySelectorAll('path.visx-linepath')]
    expect(paths).toHaveLength(2)
    expect(paths[0].getAttribute('stroke-dasharray')).toBe('8 5')
    expect(paths[1].getAttribute('stroke-dasharray')).toBe('2 4')

    const solid = setup()
    expect(solid.container.querySelector('path.visx-linepath').getAttribute('stroke-dasharray')).toBeNull()
  })

  it('метка мощности Nу= рисует «у» нижним индексом', () => {
    const powerCurve = {
      id: 'w1', curve_type: 'POWER', label: 'Nу=0,55 кВт',
      points: [{ x: 2, y: 10 }, { x: 5, y: 30 }, { x: 8, y: 60 }],
    }
    const { container } = setup({ curves: [pressure, powerCurve] })
    const tspans = [...container.querySelectorAll('text tspan')]
    expect(tspans.some(el => el.textContent === 'у')).toBe(true)
    expect(container.textContent).toContain('Nу=0,55 кВт')
  })

  it('скрытый слой не рисует кривые и точки', () => {
    const layerSettings = normalizeLayerSettings({
      layers: { PRESSURE: { visible: false } },
    })
    const { container, queryByText } = setup({ layerSettings })
    expect(container.querySelectorAll('path.visx-linepath')).toHaveLength(1)
    expect(queryByText('n=100')).not.toBeInTheDocument()
    expect(queryByText('η=0.7')).toBeInTheDocument()
  })

  it('заблокированный слой не показывает редактируемые точки', () => {
    const layerSettings = normalizeLayerSettings({
      layers: { EFFICIENCY: { locked: true } },
    })
    const { container } = setup({ layerSettings })
    // остаются 3 точки кривой давления; у КПД 2 точки, но слой заблокирован
    expect(container.querySelectorAll('circle')).toHaveLength(3)
  })

  it('высота шрифта метки кривой берётся из настроек слоя', () => {
    const layerSettings = normalizeLayerSettings({
      layers: { PRESSURE: { label_font_size: 18 } },
    })
    const { container } = setup({ curves: [pressure], layerSettings })
    const labelGroup = [...container.querySelectorAll('[data-chart-labels] > g')]
      .find(g => g.textContent.includes('n=100'))
    expect(labelGroup.querySelector('text').getAttribute('font-size')).toBe('18')
  })

  it('рисует стрелки осей и использует размеры/шрифты из axes.style', () => {
    const styledAxes = normalizeAxes({
      ...axes,
      style: {
        axis_line_width: 2, grid_major_width: 1.5, grid_minor_width: 1.2,
        axis_arrow_length: 12, axis_arrow_width: 9,
        axis_label_font_size: 16, axis_tick_font_size: 14,
      },
    })
    const { container } = setup({ axes: styledAxes })
    const polygons = container.querySelectorAll('polygon')
    expect(polygons.length).toBeGreaterThanOrEqual(2)
    expect(polygons[0].getAttribute('fill')).toBeTruthy()
    // Длина стрелки 12: вершина X-оси на 12px правее внутреннего поля.
    const xArrow = [...polygons].find(p => p.getAttribute('points')?.includes(',0 '))
      ?? polygons[0]
    expect(xArrow.getAttribute('points')).toContain('12')
    const majorGrid = [...container.querySelectorAll('line')]
      .find(el => el.getAttribute('stroke') === '#d1d5db')
    expect(majorGrid?.getAttribute('stroke-width')).toBe('1.5')
    const minorGrid = [...container.querySelectorAll('line')]
      .find(el => el.getAttribute('stroke') === '#e5e7eb')
    expect(minorGrid?.getAttribute('stroke-width')).toBe('1.2')
    const texts = [...container.querySelectorAll('text')]
    expect(texts.some(el => el.getAttribute('font-size') === '16')).toBe(true)
    expect(texts.some(el => el.getAttribute('font-size') === '14')).toBe(true)
  })

  it('толщина линии кривой берётся из настроек слоя', () => {
    const layerSettings = normalizeLayerSettings({
      layers: { PRESSURE: { line_width: 4 } },
    })
    const { container } = setup({ curves: [pressure], layerSettings })
    expect(container.querySelector('path.visx-linepath').getAttribute('stroke-width')).toBe('4')
  })

  it('автоматическую метку кривой можно перетаскивать в режиме просмотра', () => {
    const onCurveLabelMove = vi.fn()
    const onBeforeEdit = vi.fn()
    const { container } = setup({
      editable: false,
      onCurveLabelMove,
      onBeforeEdit,
    })
    const hit = container.querySelector('[data-curve-label-hit="p1"]')
    expect(hit).toBeTruthy()
    fireEvent.mouseDown(hit, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.mouseMove(window, { clientX: 140, clientY: 120 })
    fireEvent.mouseUp(window, { clientX: 140, clientY: 120 })
    expect(onBeforeEdit).toHaveBeenCalledTimes(1)
    expect(onCurveLabelMove).toHaveBeenCalledTimes(1)
    const [curveId, patch] = onCurveLabelMove.mock.calls[0]
    expect(curveId).toBe('p1')
    expect(Number.isFinite(patch.label.x)).toBe(true)
    expect(Number.isFinite(patch.label.y)).toBe(true)
    expect(Number.isFinite(patch.anchor.x)).toBe(true)
    expect(patch.manual).toBe(true)
  })

  it('точку привязки метки кривой можно перетаскивать отдельно от подписи', () => {
    const onCurveLabelMove = vi.fn()
    const { container } = setup({
      editable: false,
      onCurveLabelMove,
    })
    const anchorHit = container.querySelector('[data-curve-label-anchor-hit="p1"]')
    expect(anchorHit).toBeTruthy()
    fireEvent.mouseDown(anchorHit, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.mouseMove(window, { clientX: 130, clientY: 125 })
    fireEvent.mouseUp(window, { clientX: 130, clientY: 125 })
    expect(onCurveLabelMove).toHaveBeenCalled()
    const [curveId, patch] = onCurveLabelMove.mock.calls[0]
    expect(curveId).toBe('p1')
    expect(patch.anchor).toBeTruthy()
    expect(patch.label).toBeTruthy()
    expect(patch.anchor.x).not.toBeCloseTo(patch.label.x, 1)
    expect(patch.manual).toBe(true)
    // Якорь скользит по кривой и не уезжает на её конец.
    expect(patch.anchor.x).toBeGreaterThan(2)
    expect(patch.anchor.x).toBeLessThan(8)
  })

  it('сохранённая позиция метки кривой применяется и не рисуется как выноска', () => {
    const { container } = setup({
      editable: false,
      onCurveLabelMove: vi.fn(),
      annotations: [{
        id: 'lp1', kind: 'curve_label', curve_id: 'p1',
        anchor: { x: 5, y: 30 }, label: { x: 5, y: 30 },
        text: '', color: '#111827', font_size: 11, show_leader: false,
        layer_type: null,
      }],
    })
    expect(container.querySelector('.fan-chart-annotation')).toBeNull()
    const labelGroup = [...container.querySelectorAll('[data-chart-labels] > g')]
      .find(g => g.textContent.includes('n=100'))
    expect(labelGroup).toBeTruthy()
    // linear X 0..10, innerW=571 (left=65, right=64) => x=5 -> 285.5
    expect(Number(labelGroup.querySelector('text').getAttribute('x'))).toBeCloseTo(285.5, 1)
  })

  it('метки кривых рендерятся вне clipPath сетки и не перехватывают мышь', () => {
    const { container } = setup()
    const labels = container.querySelector('[data-chart-labels]')
    expect(labels).not.toBeNull()
    expect(labels.getAttribute('pointer-events')).toBe('none')
    expect(labels.closest('[clip-path]')).toBeNull()
    expect(labels.textContent).toContain('n=100')
    expect(labels.textContent).toContain('η=0.7')
  })

  it('пропорции поля по калибровке подложки сохраняются при скрытой подложке/в просмотре', () => {
    const calibration = {
      version: 1,
      image_width: 200,
      image_height: 200,
      x: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: 200, value: 10 }] },
      y: { scale_type: 'log', refs: [{ px: 0, value: 1 }, { px: 200, value: 100 }] },
    }
    const base = {
      width: 700,
      height: 500,
      axes,
      backgroundImage: '/media/bg.png',
      backgroundCalibration: calibration,
    }
    const visible = render(<FanChartEditor {...base} backgroundVisible />)
    const hidden = render(<FanChartEditor {...base} backgroundVisible={false} editable={false} />)
    const plotWidth = (result) => Number(
      result.container.querySelector('g[clip-path] rect[fill="transparent"]')?.getAttribute('width')
      ?? result.container.querySelector('rect[fill="transparent"]')?.getAttribute('width'),
    )
    // У подложки 200x200 при данных 10x2 декады targetAspect=1:
    // поле сужается с 595 до 420 и остаётся таким же без показа подложки.
    expect(plotWidth(visible)).toBe(420)
    expect(plotWidth(hidden)).toBe(420)
    expect(hidden.container.querySelector('image')).toBeNull()
  })

  it('поле занимает всю ширину, высота SVG подстраивается под калибровку и не зависит от границ осей', () => {
    const calibration = normalizeCalibration({
      version: 2,
      image_width: 300,
      image_height: 200,
      plot_px: { left: 0, right: 300, top: 0, bottom: 200 },
      x: { scale_type: 'log', lower_value: 1, next_value: 10, next_px: 150 },
      y: { scale_type: 'log', lower_value: 100, next_value: 1000, next_px: 100 },
    })
    const base = {
      width: 700,
      height: 500,
      curves: [pressure, efficiency],
      backgroundImage: '/media/bg.png',
      backgroundCalibration: calibration,
    }
    const plotWidth = (result) => Number(
      result.container.querySelector('rect[fill="transparent"]')?.getAttribute('width'),
    )
    const first = render(<FanChartEditor {...base} axes={axes} />)
    // aspect = 300/200 = 1.5; доступно 571px по ширине и 420px по высоте:
    // поле 571 x 380.67, высота SVG = 20 + 380.67 + 60 < 500.
    expect(plotWidth(first)).toBeCloseTo(571, 0)
    expect(Number(first.container.querySelector('svg').getAttribute('height'))).toBeCloseTo(460.67, 1)

    const wideAxes = normalizeAxes({
      ...axes,
      items: axes.items.map(a => (
        a.id === 'x' ? { ...a, min: 0, max: 100 } : a
      )),
    })
    const second = render(<FanChartEditor {...base} axes={wideAxes} />)
    expect(plotWidth(second)).toBeCloseTo(571, 0)
    expect(Number(second.container.querySelector('svg').getAttribute('height'))).toBeCloseTo(460.67, 1)
  })

  it('в режиме трассировки скрыты наши кривые и метки — видна только подложка', () => {
    const { container } = setup({
      traceMode: true,
      traceAnchors: [],
      annotations: [{
        id: 'a1', text: 'Выноска A1', curve_id: 'p1', point_index: 0,
        anchor: { x: 2, y: 10 }, label: { x: 4, y: 20 },
        color: '#111827', font_size: 11, show_leader: true, layer_type: 'PRESSURE',
      }],
    })
    const content = container.querySelector('[data-chart-content]')
    expect(content.getAttribute('pointer-events')).toBe('none')
    // Нарисованные кривые, их точки/контуры, автоматические метки и выноски
    // не показываем и не даём им перехватывать клики при трассировке.
    expect(container.querySelectorAll('[data-curve-hit-area]')).toHaveLength(0)
    expect(container.querySelectorAll('path.visx-linepath')).toHaveLength(0)
    expect(container.querySelector('[data-chart-labels]')).toBeNull()
    expect(container.querySelector('.fan-chart-annotation')).toBeNull()
  })

  it('после применения трассировки показывает результат в режиме трассировки', () => {
    const { container } = setup({
      traceMode: true,
      traceShowCurves: true,
      traceAnchors: [],
    })
    expect(container.querySelectorAll('path.visx-linepath').length).toBeGreaterThan(0)
    expect(container.querySelector('[data-chart-labels]')).toBeNull()
  })

  it('click в режиме трассировки отдаёт координаты по первичным осям', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, right: 700, bottom: 500, width: 700, height: 500, x: 0, y: 0, toJSON() {},
    })
    const onTraceClick = vi.fn()
    const { container } = setup({ traceMode: true, traceAnchors: [], onTraceClick })
    // margin.left=65, margin.top=20; клик 165,120 => sx=100, sy=100
    fireEvent.click(container.querySelector('rect'), { clientX: 165, clientY: 120 })
    expect(onTraceClick).toHaveBeenCalledTimes(1)
    const pt = onTraceClick.mock.calls[0][0]
    expect(pt.x).toBeGreaterThan(0)
    expect(pt.y).toBeGreaterThan(0)
    vi.restoreAllMocks()
  })

  it('рисует все якоря и предпросмотры пакетной трассировки', () => {
    const { container } = setup({
      traceMode: true,
      traceAnchors: [],
      traceBatchAnchors: [
        { x: 2, y: 10 }, { x: 8, y: 60 },
        { x: 3, y: 15 }, { x: 7, y: 50 },
      ],
      traceBatchPreview: [
        { points: [{ x: 2, y: 10 }, { x: 5, y: 30 }, { x: 8, y: 60 }], error: null },
        { points: [{ x: 3, y: 15 }, { x: 7, y: 50 }], error: null },
      ],
    })
    expect(container.querySelectorAll('path.visx-linepath')).toHaveLength(2)
    const text = container.textContent
    expect(text).toContain('1н')
    expect(text).toContain('1к')
    expect(text).toContain('2н')
    expect(text).toContain('2к')
  })

  it('рисует производную ось с круглыми тиками в её единицах', () => {
    const derivedAxes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', label: 'Q', scale_type: 'linear', min: 0, max: 10, temperature: 20 },
        { id: 'y', orientation: 'left', label: 'Pv', scale_type: 'log', min: 1, max: 100, temperature: 20 },
        {
          id: 'y2', orientation: 'left', label: 'Pv²', scale_type: 'log', min: 1, max: 100,
          temperature: 400,
          derived: { base_axis: 'y', formula: 'x^2' },
        },
      ],
    })
    const { container } = setup({ axes: derivedAxes, curves: [] })
    expect(container.textContent).toContain('Pv²')
    expect(container.textContent).toContain('5000')
    expect(container.textContent).toContain('t=20°C')
    expect(container.textContent).toContain('t=400°C')
  })

  it('делит числовые подписи левой и правой осей по половинам и даёт задать диапазон', () => {
    const makeAxes = (extra = {}) => normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', label: 'Q', scale_type: 'linear', min: 0, max: 10, step_value: 1 },
        { id: 'y', orientation: 'left', label: 'Pst', unit: 'Па', scale_type: 'linear', min: 0, max: 2000, step_value: 200, ...extra.y },
        { id: 'y2', orientation: 'right', label: 'N', unit: 'кВт', scale_type: 'linear', min: 0.22, max: 0.42, step_value: 0.02, ...extra.y2 },
      ],
    })
    const labelsOf = (container) => [...container.querySelectorAll('.fan-chart-axes text')]
      .map(el => el.textContent)
    const { container } = setup({ axes: makeAxes(), curves: [] })
    let labels = labelsOf(container)
    // Левая ось 0..2000 — подписи только в нижней половине 0..1000.
    expect(labels).toContain('0')
    expect(labels).toContain('1000')
    expect(labels).not.toContain('1200')
    expect(labels).not.toContain('2000')
    // Правая ось 0.22..0.42 — подписи только в верхней половине 0.32..0.42.
    expect(labels).toContain('0.32')
    expect(labels).toContain('0.4')
    expect(labels).not.toContain('0.24')
    expect(labels).not.toContain('0.3')

    const explicit = setup({
      axes: makeAxes({
        y: { tick_label_min: 400, tick_label_max: 600 },
        y2: { tick_label_min: 0.3, tick_label_max: 0.36 },
      }),
      curves: [],
    })
    labels = labelsOf(explicit.container)
    expect(labels).toContain('400')
    expect(labels).toContain('600')
    expect(labels).not.toContain('200')
    expect(labels).not.toContain('800')
    expect(labels).toContain('0.3')
    expect(labels).toContain('0.36')
    expect(labels).not.toContain('0.28')
    expect(labels).not.toContain('0.4')
  })

  it('рисует подпись оси в начале/середине/конце и учитывает сдвиг в px', () => {
    const axes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', label: 'Q', scale_type: 'linear', min: 0, max: 10, label_pos: 'start', label_offset: 5 },
        { id: 'y', orientation: 'left', label: 'Pv', scale_type: 'linear', min: 0, max: 10, label_pos: 'middle', label_offset: 10 },
        { id: 'y2', orientation: 'right', label: 'N', scale_type: 'linear', min: 0, max: 10, label_pos: 'start', label_offset: 0 },
      ],
    })
    const { container } = setup({ axes, curves: [] })
    const findText = value => [...container.querySelectorAll('text')]
      .find(el => el.textContent === value)
    const q = findText('Q')
    expect(q.getAttribute('text-anchor')).toBe('start')
    expect(Number(q.getAttribute('x'))).toBeCloseTo(5, 5)
    const pv = findText('Pv')
    expect(pv.getAttribute('text-anchor')).toBe('middle')
    expect(Number(pv.getAttribute('transform').match(/rotate\(-90 [^ ]+ ([^)]+)\)/)[1])).toBeLessThan(700)
    expect(pv.getAttribute('transform')).toContain('rotate(-90')
    const n = findText('N')
    expect(n.getAttribute('text-anchor')).toBe('start')
    expect(n.getAttribute('transform')).toContain('rotate(-90')
  })

  it('рисует подложку с кусочной шкалой двумя фрагментами', () => {
    const cal = normalizeCalibration({
      version: 2,
      image_width: 100,
      image_height: 100,
      plot_px: { left: 0, right: 100, top: 0, bottom: 100 },
      x: { scale_type: 'linear', lower_value: 0, next_value: 10, next_px: 50 },
      y: {
        scale_type: 'piecewise',
        lower_value: 200,
        break_value: 400,
        break_px: 90,
        next_value: 1000,
        next_px: 40,
        low_scale_type: 'linear',
        high_scale_type: 'log',
      },
    })
    const piecewiseAxes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', label: 'Q', scale_type: 'linear', min: 0, max: 10 },
        {
          id: 'y', orientation: 'left', label: 'Pv', scale_type: 'piecewise', min: 200,
          max: 400 * Math.pow(2.5, 1.8),
          piecewise: {
            break_value: 400,
            break_fraction: 0.1,
            low_scale_type: 'linear',
            high_scale_type: 'log',
          },
        },
      ],
    })
    const { container } = setup({
      axes: piecewiseAxes,
      curves: [],
      backgroundImage: '/media/bg.png',
      backgroundCalibration: cal,
    })
    expect(container.querySelectorAll('image')).toHaveLength(2)
  })
})

describe('FanChartEditor — привязка к сетке', () => {
  it('snapEnabled привязывает точку при клике к ближайшему тику сетки', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, right: 700, bottom: 500, width: 700, height: 500, x: 0, y: 0, toJSON() {},
    })
    const onAddPoint = vi.fn()
    const linearAxes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10 },
        { id: 'y', orientation: 'left', scale_type: 'linear', min: 0, max: 10 },
      ],
    })
    const { container } = setup({
      axes: linearAxes,
      curves: [{ id: 'c1', curve_type: 'PRESSURE', label: '', points: [] }],
      activeCurveId: 'c1',
      editTool: 'add',
      snapEnabled: true,
      onAddPoint,
    })
    // margin: left=65, top=20, right=40, bottom=60 => innerW=595, innerH=420
    // x=5 -> 297.5px + 65 = 362.5; y=4 -> 252px + 20 = 272
    fireEvent.click(container.querySelector('rect'), { clientX: 361, clientY: 271 })
    expect(onAddPoint).toHaveBeenCalledTimes(1)
    const [, point] = onAddPoint.mock.calls[0]
    expect(point.x).toBeCloseTo(5, 3)
    expect(point.y).toBeCloseTo(4, 1)
    vi.restoreAllMocks()
  })
})

describe('FanChartEditor — Ctrl+drag копирование кривой', () => {
  it('по Ctrl+mousedown дублирует кривую и после drag сдвигает точки копии', () => {
    const copy = {
      id: 'p1_copy', curve_type: 'PRESSURE', label: 'n=100',
      points: [{ x: 2, y: 10 }, { x: 5, y: 30 }, { x: 8, y: 60 }],
    }
    const onDuplicateCurve = vi.fn(() => copy)
    const onCurveTranslated = vi.fn()
    const onCurveCopied = vi.fn()
    const { container } = setup({ onDuplicateCurve, onCurveTranslated, onCurveCopied })
    const path = container.querySelector('path.visx-linepath')
    fireEvent.mouseDown(path, { button: 0, ctrlKey: true, clientX: 100, clientY: 100 })
    expect(onDuplicateCurve).toHaveBeenCalledWith('p1')
    fireEvent.mouseMove(window, { clientX: 140, clientY: 120 })
    fireEvent.mouseUp(window, { clientX: 140, clientY: 120 })
    expect(onCurveTranslated).toHaveBeenCalledTimes(1)
    expect(onCurveCopied).toHaveBeenCalledWith(copy)
    const [id, points] = onCurveTranslated.mock.calls[0]
    expect(id).toBe('p1_copy')
    expect(points).toHaveLength(3)
    // Сдвиг по экрану вправо увеличивает X, вниз по лог-оси Y — уменьшает Y.
    expect(points[1].x).toBeGreaterThan(copy.points[1].x)
    expect(points[1].y).toBeLessThan(copy.points[1].y)
    vi.restoreAllMocks()
  })

  it('drag выделенной кривой без Ctrl переносит её и записывает историю один раз', () => {
    const onDuplicateCurve = vi.fn()
    const onCurveTranslated = vi.fn()
    const onBeforeEdit = vi.fn()
    const onCurveClick = vi.fn()
    const { container } = setup({
      activeCurveId: 'p1',
      onDuplicateCurve,
      onCurveTranslated,
      onBeforeEdit,
      onCurveClick,
    })
    const path = container.querySelector('path.visx-linepath')
    fireEvent.mouseDown(path, { button: 0, clientX: 100, clientY: 100 })
    expect(onDuplicateCurve).not.toHaveBeenCalled()
    fireEvent.mouseMove(window, { clientX: 110, clientY: 105 })
    fireEvent.mouseMove(window, { clientX: 140, clientY: 120 })
    expect(onBeforeEdit).toHaveBeenCalledTimes(1)
    expect(onCurveClick).toHaveBeenCalledWith('p1')
    fireEvent.mouseUp(window, { clientX: 140, clientY: 120 })
    expect(onCurveTranslated).toHaveBeenCalledTimes(1)
    const [id, points] = onCurveTranslated.mock.calls[0]
    expect(id).toBe('p1')
    expect(points).toHaveLength(3)
    expect(points[1].x).toBeGreaterThan(pressure.points[1].x)
    expect(points[1].y).toBeLessThan(pressure.points[1].y)
  })

  it('в режиме добавления точки drag по кривой не переносит её', () => {
    const onCurveTranslated = vi.fn()
    const { container } = setup({
      activeCurveId: 'p1',
      editTool: 'add',
      onCurveTranslated,
    })
    const path = container.querySelector('path.visx-linepath')
    fireEvent.mouseDown(path, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.mouseMove(window, { clientX: 140, clientY: 120 })
    fireEvent.mouseUp(window, { clientX: 140, clientY: 120 })
    expect(onCurveTranslated).not.toHaveBeenCalled()
  })

  it('у каждой кривой есть широкий невидимый контур для Ctrl+drag', () => {
    const copy = {
      id: 'p1_copy', curve_type: 'PRESSURE', label: 'n=100',
      points: [{ x: 2, y: 10 }, { x: 5, y: 30 }, { x: 8, y: 60 }],
    }
    const onDuplicateCurve = vi.fn(() => copy)
    const onCurveTranslated = vi.fn()
    const { container } = setup({ onDuplicateCurve, onCurveTranslated })
    const hitAreas = container.querySelectorAll('[data-curve-hit-area]')
    expect(hitAreas).toHaveLength(2)
    hitAreas.forEach(el => {
      expect(Number(el.getAttribute('stroke-width'))).toBeGreaterThanOrEqual(12)
      expect(el.getAttribute('pointer-events')).toBe('stroke')
      expect(el.getAttribute('stroke')).toBe('transparent')
    })
    fireEvent.mouseDown(hitAreas[0], { button: 0, ctrlKey: true, clientX: 100, clientY: 100 })
    expect(onDuplicateCurve).toHaveBeenCalledWith('p1')
    fireEvent.mouseUp(window, { clientX: 100, clientY: 100 })
  })
})

describe('FanChartEditor — удаление точки клавишей Del', () => {
  it('удаляет выбранную точку по Delete, но не при вводе в input', () => {
    const onDeletePoint = vi.fn()
    const { container } = setup({
      selectedPoint: { curveId: 'p1', pointIndex: 1 },
      onDeletePoint,
    })
    const input = container.querySelector('input')
    if (input) {
      fireEvent.keyDown(input, { key: 'Delete' })
      expect(onDeletePoint).not.toHaveBeenCalled()
    }
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(onDeletePoint).toHaveBeenCalledWith('p1', 1)
    onDeletePoint.mockClear()
    fireEvent.keyDown(window, { key: 'Backspace' })
    expect(onDeletePoint).toHaveBeenCalledWith('p1', 1)
  })
})

describe('FanChartEditor — выноски', () => {
  it('рисует текст выноски и двигает подпись мышью', () => {
    const onUpdateAnnotation = vi.fn()
    const annotation = {
      id: 'a1', text: 'Выноска A1', curve_id: 'p1', point_index: 0,
      anchor: { x: 2, y: 10 }, label: { x: 4, y: 20 },
      color: '#111827', font_size: 11, show_leader: true, layer_type: 'PRESSURE',
    }
    const { getByText, container } = setup({
      annotations: [annotation],
      onUpdateAnnotation,
    })
    expect(getByText('Выноска A1')).toBeInTheDocument()
    const g = container.querySelector('[data-annotation-id="a1"]')
    const hit = g.querySelector('[data-annotation-hit="true"]')
    fireEvent.mouseDown(hit, { clientX: 100, clientY: 100 })
    fireEvent.mouseMove(window, { clientX: 120, clientY: 130 })
    fireEvent.mouseUp(window)
    expect(onUpdateAnnotation).toHaveBeenCalled()
    const [id, patch] = onUpdateAnnotation.mock.calls[0]
    expect(id).toBe('a1')
    expect(patch.label.x).not.toBe(4)
    expect(patch.manual).toBe(true)
  })

  it('выноску можно перетаскивать и в режиме просмотра', () => {
    const onUpdateAnnotation = vi.fn()
    const annotation = {
      id: 'a1', text: 'Выноска A1', curve_id: 'p1', point_index: 0,
      anchor: { x: 2, y: 10 }, label: { x: 4, y: 20 },
      color: '#111827', font_size: 11, show_leader: true, layer_type: 'PRESSURE',
    }
    const { container } = setup({
      editable: false,
      annotationsEditable: true,
      annotations: [annotation],
      onUpdateAnnotation,
    })
    const hit = container.querySelector('[data-annotation-id="a1"] [data-annotation-hit="true"]')
    expect(hit).toBeTruthy()
    fireEvent.mouseDown(hit, { clientX: 100, clientY: 100 })
    fireEvent.mouseMove(window, { clientX: 140, clientY: 120 })
    fireEvent.mouseUp(window)
    expect(onUpdateAnnotation).toHaveBeenCalled()
    expect(onUpdateAnnotation.mock.calls[0][1].label.x).not.toBe(4)
  })

  it('точку привязки выноски можно перетащить на нужную линию', () => {
    const onUpdateAnnotation = vi.fn()
    const annotation = {
      id: 'a1', text: 'Выноска A1', curve_id: 'p1', point_index: 0,
      anchor: { x: 2, y: 10 }, label: { x: 4, y: 20 },
      color: '#111827', font_size: 11, show_leader: true, layer_type: 'PRESSURE',
    }
    const { container } = setup({
      annotations: [annotation],
      onUpdateAnnotation,
    })
    const anchorHit = container.querySelector('[data-annotation-anchor="a1"]')
    expect(anchorHit).toBeTruthy()
    fireEvent.mouseDown(anchorHit, { clientX: 100, clientY: 100 })
    fireEvent.mouseMove(window, { clientX: 130, clientY: 125 })
    fireEvent.mouseUp(window)
    expect(onUpdateAnnotation).toHaveBeenCalled()
    const [id, patch] = onUpdateAnnotation.mock.calls.at(-1)
    expect(id).toBe('a1')
    expect(patch.point_index).toBeNull()
    expect(patch.manual).toBe(true)
    expect(patch.anchor).toBeTruthy()
    expect(patch.anchor.x).toBeGreaterThan(2)
    expect(patch.anchor.x).toBeLessThan(8)
    expect(patch.anchor.y).toBeGreaterThan(10)
    expect(patch.anchor.y).toBeLessThan(60)
  })

  it('при show_leader=false подписи остаются без линий-выносок и полок', () => {
    const chartStyle = {
      annotations: {
        show_annotations: true,
        show_curve_labels: true,
        show_leader: false,
        show_leader_point: true,
        color: '#111827',
        font_size: 11,
        line_width: 0.75,
      },
    }
    const annotation = {
      id: 'a1', text: 'Выноска A1', curve_id: 'p1', point_index: 0,
      anchor: { x: 2, y: 10 }, label: { x: 4, y: 20 },
      color: '#111827', font_size: 11, show_leader: true, layer_type: 'PRESSURE',
    }
    const { container } = setup({
      chartStyle,
      annotations: [annotation],
      onUpdateAnnotation: vi.fn(),
    })
    const labelGroup = [...container.querySelectorAll('[data-chart-labels] > g')]
      .find(g => g.textContent.includes('n=100'))
    expect(labelGroup).toBeTruthy()
    expect(labelGroup.querySelector('[data-leader="true"]')).toBeNull()
    expect(labelGroup.querySelector('[data-leader-shelf="true"]')).toBeNull()
    expect(labelGroup.querySelector('[data-leader-point="true"]')).toBeNull()
    const annGroup = container.querySelector('[data-annotation-id="a1"]')
    expect(annGroup).toBeTruthy()
    expect(annGroup.querySelector('[data-leader="true"]')).toBeNull()
    expect(annGroup.querySelector('[data-leader-shelf="true"]')).toBeNull()
  })

  it('show_curve_labels=false скрывает автоматические подписи кривых', () => {
    const chartStyle = {
      annotations: {
        show_annotations: true,
        show_curve_labels: false,
        show_leader: true,
      },
    }
    const { container } = setup({ chartStyle })
    expect(container.querySelector('[data-chart-labels]')).toBeNull()
  })

  it('автометка кривой рисуется с полкой выноски', () => {
    const { container } = setup()
    const labelGroup = [...container.querySelectorAll('[data-chart-labels] > g')]
      .find(g => g.textContent.includes('n=100'))
    expect(labelGroup.querySelector('[data-leader="true"]')).toBeTruthy()
    expect(labelGroup.querySelector('[data-leader-shelf="true"]')).toBeTruthy()
  })

  it('без нового запроса автораскладка не запускается сама', () => {
    const onLayoutApply = vi.fn()
    setup({
      layoutRequest: { id: null, scope: 'all', includeManual: false },
      onLayoutApply,
    })
    expect(onLayoutApply).not.toHaveBeenCalled()
  })

  it('запрос автораскладки отдаёт позиции подписей и не двигает ручные', () => {
    const onLayoutApply = vi.fn()
    const annotations = [
      {
        id: 'autoAnn', text: 'Авто', curve_id: 'p1', point_index: 0,
        anchor: { x: 2, y: 10 }, label: { x: 4, y: 20 },
        color: '#111827', font_size: 11, show_leader: true,
        layer_type: 'PRESSURE', manual: false,
      },
      {
        id: 'manualAnn', text: 'Ручная', curve_id: 'p1', point_index: 0,
        anchor: { x: 2, y: 10 }, label: { x: 6, y: 30 },
        color: '#111827', font_size: 11, show_leader: true,
        layer_type: 'PRESSURE', manual: true,
      },
    ]
    setup({
      annotations,
      layoutRequest: { id: 1, scope: 'all', includeManual: false },
      onLayoutApply,
    })
    expect(onLayoutApply).toHaveBeenCalledTimes(1)
    const placements = onLayoutApply.mock.calls[0][0]
    expect(onLayoutApply.mock.calls[0][1]).toEqual({ recordHistory: true })
    expect(placements.some(p => p.kind === 'annotation' && p.id === 'autoAnn')).toBe(true)
    expect(placements.some(p => p.kind === 'annotation' && p.id === 'manualAnn')).toBe(false)
    expect(placements.filter(p => p.kind === 'curve').map(p => p.curveId))
      .toEqual(expect.arrayContaining(['p1', 'e1']))
    for (const p of placements) {
      expect(Number.isFinite(p.label.x)).toBe(true)
      expect(Number.isFinite(p.label.y)).toBe(true)
      expect(p.anchor).toBeTruthy()
      expect(Number.isFinite(p.anchor.x)).toBe(true)
      expect(Number.isFinite(p.anchor.y)).toBe(true)
    }
    const p1Placement = placements.find(p => p.kind === 'curve' && p.curveId === 'p1')
    expect(p1Placement.anchor.x).toBeGreaterThan(2)
    expect(p1Placement.anchor.x).toBeLessThan(8)
    expect(p1Placement.anchor.y).toBeGreaterThan(10)
    expect(p1Placement.anchor.y).toBeLessThan(60)
    const autoAnnPlacement = placements.find(
      p => p.kind === 'annotation' && p.id === 'autoAnn',
    )
    expect(autoAnnPlacement.anchor).toBeTruthy()
    expect(autoAnnPlacement.anchor).not.toEqual({ x: 2, y: 10 })
    expect(autoAnnPlacement.anchor).not.toEqual({ x: 8, y: 60 })
  })

  it('полка выноски и метки кривой сохраняются при экспорте SVG', () => {
    const { container } = setup({
      annotations: [{
        id: 'a1', text: 'Выноска A1', curve_id: 'p1', point_index: 0,
        anchor: { x: 2, y: 10 }, label: { x: 4, y: 20 },
        color: '#111827', font_size: 11, show_leader: true, layer_type: 'PRESSURE',
      }],
      onUpdateAnnotation: vi.fn(),
    })
    const { clone } = prepareSvgClone(container.querySelector('svg'))
    expect(clone.querySelector('[data-annotation-id="a1"] [data-leader-shelf="true"]')).toBeTruthy()
    expect(clone.querySelectorAll('[data-chart-labels] [data-leader-shelf="true"]').length)
      .toBeGreaterThan(0)
    expect(clone.querySelector('[data-curve-label-hit]')).toBeNull()
    expect(clone.querySelector('[data-annotation-hit]')).toBeNull()
  })

  it('фильтр «активный слой» раскладывает только метки активного слоя', () => {
    const onLayoutApply = vi.fn()
    setup({
      activeLayer: 'EFFICIENCY',
      layoutRequest: { id: 1, scope: 'active', includeManual: false },
      onLayoutApply,
    })
    expect(onLayoutApply).toHaveBeenCalledTimes(1)
    const placements = onLayoutApply.mock.calls[0][0]
    expect(placements.filter(p => p.kind === 'curve').map(p => p.curveId)).toEqual(['e1'])
  })

  it('толщина линий выноски берётся из настроек слоя', () => {
    const layerSettings = normalizeLayerSettings({
      layers: {
        PRESSURE: { label_line_width: 2.5 },
        EFFICIENCY: { label_line_width: 1.2 },
      },
    })
    const { container } = setup({
      layerSettings,
      annotations: [{
        id: 'a1', text: 'Выноска A1', curve_id: 'p1', point_index: 0,
        anchor: { x: 2, y: 10 }, label: { x: 4, y: 20 },
        color: '#111827', font_size: 11, show_leader: true, layer_type: 'PRESSURE',
      }],
      onUpdateAnnotation: vi.fn(),
    })
    const annLeader = container.querySelector(
      '[data-annotation-id="a1"] [data-leader="true"]',
    )
    expect(annLeader.getAttribute('stroke-width')).toBe('2.5')
    const pressureLabel = [...container.querySelectorAll('[data-chart-labels] > g')]
      .find(g => g.textContent.includes('n=100'))
    expect(pressureLabel.querySelector('[data-leader="true"]').getAttribute('stroke-width'))
      .toBe('2.5')
    expect(pressureLabel.querySelector('[data-leader-shelf="true"]').getAttribute('stroke-width'))
      .toBe('2.5')
    const efficiencyLabel = [...container.querySelectorAll('[data-chart-labels] > g')]
      .find(g => g.textContent.includes('η=0.7'))
    expect(efficiencyLabel.querySelector('[data-leader="true"]').getAttribute('stroke-width'))
      .toBe('1.2')
  })

  it('оформляет выноску как подпись на белой подложке вне clipPath сетки', () => {
    const annotation = {
      id: 'a1', text: 'Выноска A1', curve_id: 'p1', point_index: 0,
      anchor: { x: 2, y: 10 }, label: { x: 4, y: 20 },
      color: '#111827', font_size: 11, show_leader: true, layer_type: 'PRESSURE',
    }
    const { container } = setup({
      annotations: [annotation],
      onUpdateAnnotation: vi.fn(),
    })
    const g = container.querySelector('[data-annotation-id="a1"]')
    expect(g.closest('[clip-path]')).toBeNull()
    expect(g.querySelectorAll('line')).toHaveLength(2)
    expect(g.querySelector('[data-leader="true"]')).toBeTruthy()
    expect(g.querySelector('[data-leader-shelf="true"]')).toBeTruthy()
    const whiteRect = [...g.querySelectorAll('rect')].find(el => el.getAttribute('fill') === 'white')
    expect(whiteRect).toBeTruthy()
    expect(whiteRect.getAttribute('class') || '').not.toContain('dark:fill-neutral-900')
  })

  it('при масштабировании выноска, чья стрелка/подпись выходит за поле, исчезает', () => {
    const annotation = {
      id: 'a1', text: 'У края', curve_id: null, point_index: null,
      anchor: { x: 5, y: 10 }, label: { x: 1, y: 10 },
      color: '#111827', font_size: 11, show_leader: true, layer_type: 'PRESSURE',
    }
    const { container, getByTitle } = setup({
      annotations: [annotation],
      onUpdateAnnotation: vi.fn(),
    })
    expect(container.querySelector('[data-annotation-id="a1"]')).toBeTruthy()
    for (let i = 0; i < 10; i++) fireEvent.click(getByTitle('Приблизить'))
    expect(container.querySelector('[data-annotation-id="a1"]')).toBeNull()
  })

  it('при масштабировании выноска с якорем вне поля исчезает', () => {
    const annotation = {
      id: 'a1', text: 'Снаружи', curve_id: null, point_index: null,
      anchor: { x: 20, y: 10 }, label: { x: 20, y: 10 },
      color: '#111827', font_size: 11, show_leader: true, layer_type: 'PRESSURE',
    }
    const { container } = setup({
      annotations: [annotation],
      onUpdateAnnotation: vi.fn(),
    })
    expect(container.querySelector('[data-annotation-id="a1"]')).toBeNull()
  })

  it('при зафиксированном масштабе расширение границ увеличивает поле, не сжимая кривые', () => {
    const lockedAxes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', label: 'Q', scale_type: 'linear', min: 0, max: 10, px_per_unit: 20 },
        { id: 'y', orientation: 'left', label: 'Pv', scale_type: 'log', min: 1, max: 100, px_per_unit: 50 },
      ],
    })
    const plotSize = (result) => {
      const rect = result.container.querySelector('rect[fill="transparent"]')
      return {
        w: Number(rect.getAttribute('width')),
        h: Number(rect.getAttribute('height')),
        svgW: Number(result.container.querySelector('svg').getAttribute('width')),
        svgH: Number(result.container.querySelector('svg').getAttribute('height')),
      }
    }
    const base = { width: 700, height: 500, curves: [pressure] }
    const first = render(<FanChartEditor {...base} axes={lockedAxes} />)
    // 10 * 20 = 200 px по X; log10(100) = 2 декады * 50 = 100 px по Y.
    expect(plotSize(first).w).toBe(200)
    expect(plotSize(first).h).toBe(100)

    const expandedAxes = normalizeAxes({
      ...lockedAxes,
      items: lockedAxes.items.map(a => (
        a.id === 'x' ? { ...a, min: -10, max: 10 }
          : a.id === 'y' ? { ...a, min: 0.1, max: 1000 }
            : a
      )),
    })
    const second = render(<FanChartEditor {...base} axes={expandedAxes} />)
    // Диапазон X вырос в 2 раза, Y — в 2 декады: поле 400x200, масштаб тот же.
    expect(plotSize(second).w).toBe(400)
    expect(plotSize(second).h).toBe(200)
    // Поле стало шире доступной области и не обрезается: SVG сам расширился.
    expect(plotSize(second).svgW).toBeGreaterThan(plotSize(first).svgW)
    expect(second.container.firstChild.style.width).toBe(`${plotSize(second).svgW + 18}px`)
  })

  it('сообщает текущий масштаб поля для фиксации при изменении границ', () => {
    const onPlotScaleChange = vi.fn()
    setup({ onPlotScaleChange })
    expect(onPlotScaleChange).toHaveBeenCalled()
    const last = onPlotScaleChange.mock.calls.at(-1)[0]
    // axes: X линейная 0..10, Y лог 1..100; innerW=571, innerH=420.
    expect(last.x).toBeCloseTo(57.1, 1)
    expect(last.y).toBeCloseTo(210, 1)
  })

  it('автометка кривой вне видимого поля не рисуется', () => {
    const outsideCurve = {
      id: 'out', curve_type: 'PRESSURE', label: 'n=999',
      points: [{ x: 20, y: 10 }, { x: 25, y: 20 }, { x: 30, y: 30 }],
    }
    const { container } = setup({ curves: [outsideCurve] })
    expect(container.textContent).not.toContain('n=999')
  })

  it('рисует зону КПД из efficiency_zone и кривых EFFICIENCY в данных primary X/Y', () => {
    const zoneAxes = normalizeAxes({
      primary_x: 'x',
      primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', label: 'Q', unit: '', scale_type: 'linear', min: 0, max: 10 },
        { id: 'y', orientation: 'left', label: 'Pv', unit: 'Па', scale_type: 'linear', min: 0, max: 100 },
      ],
      layer_axes: {
        PRESSURE: { x_axis: 'x', y_axis: 'y' },
        EFFICIENCY: { x_axis: 'x', y_axis: 'y' },
      },
    })
    const zoneCurves = [
      {
        id: 'e1',
        curve_type: 'EFFICIENCY',
        label: 'η=0,8',
        points: [{ x: 2, y: 10 }, { x: 8, y: 10 }, { x: 8, y: 90 }, { x: 2, y: 90 }],
      },
      {
        id: 'e2',
        curve_type: 'EFFICIENCY',
        label: 'η=0,7',
        points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
      },
    ]
    const style = normalizeChartStyle({
      annotations: { show_curve_labels: false, show_annotations: false },
      efficiency_zone: { enabled: true, threshold: 0.75, fill: '#10B981', opacity: 0.2 },
    })
    const { container } = setup({ axes: zoneAxes, curves: zoneCurves, chartStyle: style })
    const zone = container.querySelector('[data-efficiency-zone="true"]')
    expect(zone).toBeTruthy()
    expect(zone.getAttribute('fill')).toBe('#10B981')
    expect(zone.getAttribute('fill-opacity')).toBe('0.2')
    const d = zone.getAttribute('d')
    expect(d.startsWith('M')).toBe(true)
    expect(d.endsWith(' Z')).toBe(true)
    // Кривая η=0,7 отсечена порогом: в полигоне 4 вершины кривой η=0,8.
    expect((d.match(/[ML]/g) || [])).toHaveLength(4)
    expect(d).not.toContain('NaN')
  })

  it('не рисует зону КПД при enabled=false', () => {
    const style = normalizeChartStyle({
      annotations: { show_curve_labels: false, show_annotations: false },
      efficiency_zone: { enabled: false, threshold: 0.75 },
    })
    const { container } = setup({ chartStyle: style })
    expect(container.querySelector('[data-efficiency-zone="true"]')).toBeNull()
  })

  it('предпросмотр рисует badge-плашку, если вариант задан в стиле', () => {
    const style = normalizeChartStyle({
      annotations: {
        label_variant: 'badge',
        label_border_color: '#38BDF8',
        label_border_width: 2,
        label_border_opacity: 0.5,
        label_backdrop_blur: 8,
        show_leader: true,
      },
      layers: { layers: { PRESSURE: { label_font_size: 20 } } },
    })
    const { container } = setup({ curves: [pressure], chartStyle: style })
    const rect = [...container.querySelectorAll('rect')]
      .find(el => el.getAttribute('data-label-variant') === 'badge')
    expect(rect).toBeTruthy()
    expect(rect.getAttribute('rx')).toBe('6')
    expect(rect.getAttribute('stroke')).toBe('#38BDF8')
    expect(rect.getAttribute('stroke-width')).toBe('2')
    expect(container.querySelector('[data-leader-shelf="true"]')).toBeNull()
    expect(container.querySelector('[data-leader="true"]')).toBeTruthy()
  })

  it('применяет фон и прозрачность холста отдельным слоем, не затрагивая SVG', () => {
    const style = normalizeChartStyle({
      canvas: { background: '#123456', background_opacity: 0.35 },
    })
    const { container } = setup({ chartStyle: style })
    const background = container.querySelector('[data-chart-background="true"]')
    expect(background).toBeTruthy()
    expect(background.style.backgroundColor).not.toBe('')
    expect(background.style.opacity).toBe('0.35')
    // Прозрачность живёт только на слое фона: контейнер и SVG непрозрачны.
    expect(container.firstElementChild.style.opacity).toBe('')
    expect(container.firstElementChild.style.backgroundColor).toBe('')
    expect(container.querySelector('svg').style.opacity).toBe('')
  })

  it('фон холста с прозрачностью 0 полностью скрыт, но SVG остаётся', () => {
    const style = normalizeChartStyle({
      canvas: { background: '#123456', background_opacity: 0 },
    })
    const { container } = setup({ chartStyle: style })
    const background = container.querySelector('[data-chart-background="true"]')
    expect(background.style.opacity).toBe('0')
    expect(container.querySelector('svg')).toBeTruthy()
  })

  it('без стиля фон холста остаётся белым и непрозрачным', () => {
    const { container } = setup()
    const background = container.querySelector('[data-chart-background="true"]')
    expect(background.style.opacity).toBe('1')
    expect(background.style.backgroundColor).not.toBe('')
  })
})
