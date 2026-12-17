import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import FanChartEditor from '../FanChartEditor'
import { normalizeAxes, normalizeLayerSettings } from '../../../pages/fanchart/chartConfig'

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
    const { getByText } = setup()
    expect(getByText('Q')).toBeInTheDocument()
    expect(getByText('Pv')).toBeInTheDocument()
    expect(getByText('КПД')).toBeInTheDocument()
    expect(document.querySelectorAll('path.visx-linepath')).toHaveLength(2)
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

  it('толщина линии кривой берётся из настроек слоя', () => {
    const layerSettings = normalizeLayerSettings({
      layers: { PRESSURE: { line_width: 4 } },
    })
    const { container } = setup({ curves: [pressure], layerSettings })
    expect(container.querySelector('path.visx-linepath').getAttribute('stroke-width')).toBe('4')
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

  it('в режиме трассировки кривые не перехватывают мышь: нет выделения и перетаскивания', () => {
    const onDuplicateCurve = vi.fn()
    const onCurveTranslated = vi.fn()
    const onCurveClick = vi.fn()
    const { container } = setup({
      traceMode: true,
      traceAnchors: [],
      onDuplicateCurve,
      onCurveTranslated,
      onCurveClick,
    })
    const content = container.querySelector('[data-chart-content]')
    expect(content.getAttribute('pointer-events')).toBe('none')

    // Широкий невидимый контур тоже должен отключаться — раньше он перехватывал
    // клик по кривой даже при pointer-events: none у родительской группы.
    const hitAreas = container.querySelectorAll('[data-curve-hit-area]')
    expect(hitAreas.length).toBeGreaterThan(0)
    hitAreas.forEach(el => {
      expect(el.getAttribute('pointer-events')).toBe('none')
    })
    fireEvent.click(hitAreas[0], { clientX: 100, clientY: 100 })
    expect(onCurveClick).not.toHaveBeenCalled()

    const path = container.querySelector('path.visx-linepath')
    expect(path.getAttribute('pointer-events')).toBe('none')
    fireEvent.mouseDown(path, { button: 0, ctrlKey: true, clientX: 100, clientY: 100 })
    expect(onDuplicateCurve).not.toHaveBeenCalled()

    fireEvent.mouseDown(path, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.mouseMove(window, { clientX: 140, clientY: 120 })
    fireEvent.mouseUp(window, { clientX: 140, clientY: 120 })
    expect(onCurveTranslated).not.toHaveBeenCalled()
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
    fireEvent.mouseDown(g, { clientX: 100, clientY: 100 })
    fireEvent.mouseMove(window, { clientX: 120, clientY: 130 })
    fireEvent.mouseUp(window)
    expect(onUpdateAnnotation).toHaveBeenCalled()
    const [id, patch] = onUpdateAnnotation.mock.calls[0]
    expect(id).toBe('a1')
    expect(patch.label.x).not.toBe(4)
  })
})
