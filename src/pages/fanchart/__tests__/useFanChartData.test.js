import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, fireEvent } from '@testing-library/react'
import useFanChartData from '../useFanChartData'
import { selectionApi } from '../../../api/selection'

vi.mock('../../../api/selection', () => ({
  selectionApi: {
    fanCharts: vi.fn(),
    fanChartDetail: vi.fn(),
    fanChartCreate: vi.fn(),
    fanChartSave: vi.fn(),
    fanChartOperatingPoint: vi.fn(),
    fanChartCombined: vi.fn(),
    fanChartSelect: vi.fn(),
    fanChartDuplicate: vi.fn(),
    fanChartUploadBackground: vi.fn(),
    fanChartDeleteBackground: vi.fn(),
    fanChartFilterOptions: vi.fn(),
    fanChartAddFilter: vi.fn(),
    fanChartRemoveFilter: vi.fn(),
    fanChartFilters: vi.fn(),
    autoBindChartFilters: vi.fn(),
    autoBindAllChartFilters: vi.fn(),
  },
}))

const ok = (data) => ({ ok: true, data })

const chart1 = {
  id: 1, product_external_id: 'P1', d_ratio: 1, temperature: 20,
  x_min: 0.3, x_max: 2, y_min: 60, y_max: 1000, scale_type: 'log',
  x_scale_factor: 1, y_scale_factor: 1, display_factor_x: 1, display_factor_y: 1,
  curves: [{
    id: 10, curve_type: 'PRESSURE', label: 'n=100', interpolation: 'spline',
    points: [{ x: 0.5, y: 200 }, { x: 1, y: 150 }],
  }],
  annotations: [{
    id: 'a1', text: 'n=100', curve_id: 10, point_index: 0,
    anchor: { x: 0.5, y: 200 }, label: { x: 0.6, y: 220 },
  }],
}

const chart2 = {
  ...chart1, id: 2, curves: [], annotations: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

describe('useFanChartData — кривые и выноски', () => {
  it('при открытии показывает последние 10 сохранённых графиков', async () => {
    const list = Array.from({ length: 12 }, (_, i) => ({
      ...chart1,
      id: i + 1,
      updated_at: new Date(Date.UTC(2026, 0, i + 1)).toISOString(),
    })).reverse()
    selectionApi.fanCharts.mockResolvedValueOnce(ok({ success: true, results: list }))
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await Promise.resolve() })
    expect(selectionApi.fanCharts).toHaveBeenCalledWith()
    expect(result.current.charts).toHaveLength(10)
    expect(result.current.charts.map(c => c.id)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3])
    expect(result.current.isRecentList).toBe(true)
  })

  it('копирует кривую с выноской между графиками и вставляет с новым id', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    expect(result.current.chartData).toHaveLength(1)
    expect(result.current.annotations).toHaveLength(1)

    act(() => { result.current.handleCopyCurve(10) })
    await act(async () => { await result.current.handleSelectChart(chart2) })
    act(() => { result.current.pasteCurveFromClipboard() })

    expect(result.current.chartData).toHaveLength(1)
    const pasted = result.current.chartData[0]
    expect(String(pasted.id)).toMatch(/^curve_/)
    expect(pasted.points).toEqual(chart1.curves[0].points)
    expect(result.current.annotations).toHaveLength(1)
    expect(String(result.current.annotations[0].curve_id)).toBe(String(pasted.id))
    expect(result.current.annotations[0].text).toBe('n=100')
  })

  it('добавляет/меняет/удаляет точку и добавляет выноску к выбранной точке', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.handleSelectPoint(10, 1) })
    act(() => { result.current.handleAddPoint(10, { x: 1.5, y: 120 }) })
    expect(result.current.chartData[0].points).toHaveLength(3)
    expect(result.current.selectedPoint).toEqual({ curveId: 10, pointIndex: 2 })

    act(() => { result.current.handleUpdatePoint(10, 2, { x: 1.2, y: 130 }) })
    expect(result.current.chartData[0].points[2]).toMatchObject({ x: 1.2, y: 130 })

    act(() => { result.current.handleSelectPoint(10, 1) })
    act(() => { result.current.addAnnotation() })
    expect(result.current.annotations).toHaveLength(2)
    expect(result.current.annotations[1].point_index).toBe(1)

    act(() => { result.current.handleDeletePoint(10, 1) })
    expect(result.current.chartData[0].points).toHaveLength(2)
    // выноска удалённой точки остаётся свободной, а не с битым индексом
    expect(result.current.annotations.find(a => a.point_index === 1)).toBeUndefined()

    act(() => { result.current.deleteAnnotation(result.current.annotations[0].id) })
    expect(result.current.annotations).toHaveLength(1)
  })

  it('undo/redo откатывает и повторяет изменение точек', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.handleAddPoint(10, { x: 1.5, y: 120 }) })
    expect(result.current.chartData[0].points).toHaveLength(3)
    expect(result.current.canUndo).toBe(true)
    act(() => { result.current.undo() })
    expect(result.current.chartData[0].points).toHaveLength(2)
    expect(result.current.canRedo).toBe(true)
    act(() => { result.current.redo() })
    expect(result.current.chartData[0].points).toHaveLength(3)
  })

  it('Ctrl+Z отменяет действие в редакторе, Ctrl+Shift+Z повторяет, в input не перехватывает', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.setMode('edit') })
    act(() => { result.current.handleAddPoint(10, { x: 1.5, y: 120 }) })
    expect(result.current.chartData[0].points).toHaveLength(3)

    // Русская раскладка: key='я', но code='KeyZ'
    fireEvent.keyDown(window, { key: 'я', code: 'KeyZ', ctrlKey: true })
    expect(result.current.chartData[0].points).toHaveLength(2)

    fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: true })
    expect(result.current.chartData[0].points).toHaveLength(3)

    const input = document.createElement('input')
    document.body.appendChild(input)
    fireEvent.keyDown(input, { key: 'z', code: 'KeyZ', ctrlKey: true })
    expect(result.current.chartData[0].points).toHaveLength(3)
    document.body.removeChild(input)

    // Фокус на чекбоксе не должен блокировать отмену
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    document.body.appendChild(checkbox)
    fireEvent.keyDown(checkbox, { key: 'z', code: 'KeyZ', ctrlKey: true })
    expect(result.current.chartData[0].points).toHaveLength(2)
    document.body.removeChild(checkbox)
  })

  it('Enter и Escape завершают ввод точек кривой (переключают в Двигать)', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.setMode('edit') })
    act(() => {
      result.current.handleCurveAdded({
        id: 'curve_2', curve_type: 'PRESSURE', label: 'n2', points: [],
      })
    })
    expect(result.current.editTool).toBe('add')
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(result.current.editTool).toBe('move')

    act(() => { result.current.setEditTool('add') })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(result.current.editTool).toBe('move')

    act(() => { result.current.setEditTool('add') })
    const input = document.createElement('input')
    document.body.appendChild(input)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(result.current.editTool).toBe('add')
    document.body.removeChild(input)
  })

  it('добавление кривой через модалку отменяется по Ctrl+Z', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.setMode('edit') })
    act(() => {
      result.current.handleCurveAdded({
        id: 'curve_1', curve_type: 'PRESSURE', label: 'n', points: [],
      })
    })
    expect(result.current.chartData).toHaveLength(2)
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(result.current.chartData).toHaveLength(1)
    expect(result.current.activeCurveId).toBeNull()
  })

  it('сохраняет новые поля и после маппинга client_id досохраняет выноски к новым кривым', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart({ ...chart2, id: 2 }) })
    act(() => { result.current.handleCopyCurve(10) })

    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.handleCopyCurve(10) })
    await act(async () => { await result.current.handleSelectChart(chart2) })
    act(() => { result.current.pasteCurveFromClipboard() })
    const tempId = result.current.chartData[0].id

    selectionApi.fanChartSave
      .mockResolvedValueOnce(ok({ success: true, data: { curves: [{ client_id: tempId, id: 555 }] } }))
      .mockResolvedValueOnce(ok({ success: true }))

    await act(async () => { await result.current.handleSave() })

    expect(selectionApi.fanChartSave).toHaveBeenCalledTimes(2)
    const firstPayload = selectionApi.fanChartSave.mock.calls[0][1]
    expect(firstPayload.product_external_id).toBe(chart1.product_external_id)
    expect(firstPayload.d_ratio).toBe(chart1.d_ratio)
    expect(firstPayload.temperature).toBe(chart1.temperature)
    expect(firstPayload.axes.items.length).toBeGreaterThanOrEqual(2)
    expect(firstPayload.layer_settings.layers.PRESSURE).toBeTruthy()
    expect(firstPayload.background_calibration).toEqual({})
    expect(firstPayload.curves[0].id).toBeNull()
    expect(firstPayload.curves[0].client_id).toBe(tempId)
    // выноска к новой кривой не уходит в первом запросе
    expect(firstPayload.annotations).toEqual([])

    const secondPayload = selectionApi.fanChartSave.mock.calls[1][1]
    expect(secondPayload.annotations).toHaveLength(1)
    expect(secondPayload.annotations[0].curve_id).toBe(555)
    expect(result.current.chartData[0].id).toBe(555)
  })

  it('отслеживает несохранённые изменения и откатывает dirty через undo', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    expect(result.current.isDirty).toBe(false)
    act(() => { result.current.handleCurveUpdate(10, { label: 'n=999' }) })
    expect(result.current.isDirty).toBe(true)
    act(() => { result.current.undo() })
    expect(result.current.isDirty).toBe(false)
  })

  it('при переходе на другой график с изменениями показывает отложенное действие, поддерживает «Оставить» и «Сохранить»', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.handleCurveUpdate(10, { label: 'n=999' }) })
    expect(result.current.isDirty).toBe(true)

    await act(async () => { await result.current.handleSelectChart(chart2) })
    expect(result.current.selectedChart.id).toBe(1)
    expect(result.current.pendingDirtyAction).toBeTruthy()
    act(() => { result.current.cancelDirtyAction() })
    expect(result.current.pendingDirtyAction).toBeNull()
    expect(result.current.selectedChart.id).toBe(1)
    expect(result.current.isDirty).toBe(true)

    await act(async () => { await result.current.handleSelectChart(chart2) })
    act(() => { result.current.leaveDirtyAction() })
    expect(result.current.selectedChart.id).toBe(2)
    expect(result.current.pendingDirtyAction).toBeNull()
    expect(result.current.isDirty).toBe(false)

    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.handleCurveUpdate(10, { label: 'n=777' }) })
    selectionApi.fanChartSave.mockResolvedValueOnce(ok({ success: true }))
    await act(async () => { await result.current.handleSelectChart(chart2) })
    expect(result.current.pendingDirtyAction).toBeTruthy()
    await act(async () => { await result.current.confirmDirtySave() })
    expect(selectionApi.fanChartSave).toHaveBeenCalledWith(1, expect.any(Object))
    expect(result.current.selectedChart.id).toBe(2)
    expect(result.current.pendingDirtyAction).toBeNull()
  })

  it('сохраняет позицию метки кривой в annotations служебной записью', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => {
      result.current.updateCurveLabelPosition(10, { x: 1.25, y: 180 })
    })
    const placement = result.current.annotations.find(a => a.kind === 'curve_label')
    expect(placement).toMatchObject({
      kind: 'curve_label', curve_id: 10, label: { x: 1.25, y: 180 }, manual: true,
    })
    selectionApi.fanChartSave.mockResolvedValue(ok({ success: true }))
    await act(async () => { await result.current.handleSave() })
    const payload = selectionApi.fanChartSave.mock.calls.at(-1)[1]
    const pos = payload.annotations.find(a => a.kind === 'curve_label')
    expect(pos).toMatchObject({ curve_id: 10, label: { x: 1.25, y: 180 }, manual: true })
  })

  it('новая выноска создаётся авто, ручное перетаскивание закрепляет её', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.addAnnotation({ text: 'Авто', curve_id: 10 }) })
    const created = result.current.annotations.find(a => a.text === 'Авто')
    expect(created.manual).toBe(false)
    // Новая выноска цепляется к внутренней точке кривой, а не к её концу,
    // даже если выбранная точка оказалась началом/концом.
    expect(created.point_index).toBeNull()
    act(() => {
      result.current.handleSelectPoint(10, 1)
      result.current.addAnnotation({ text: 'С конца' })
    })
    const fromEnd = result.current.annotations.find(a => a.text === 'С конца')
    expect(fromEnd.point_index).toBeNull()
    expect(fromEnd.anchor).toBeTruthy()
    expect(fromEnd.anchor).not.toEqual(chart1.curves[0].points[1])
    expect(created.anchor).toBeTruthy()
    expect(created.anchor).not.toEqual(chart1.curves[0].points[0])
    expect(created.anchor).not.toEqual(chart1.curves[0].points[1])
    expect(created.anchor.x).toBeGreaterThan(0.5)
    expect(created.anchor.x).toBeLessThan(1)
    expect(created.anchor.y).toBeGreaterThan(150)
    expect(created.anchor.y).toBeLessThan(200)
    act(() => { result.current.updateAnnotation(created.id, { text: 'Авто 2' }) })
    expect(result.current.annotations.find(a => a.id === created.id).manual).toBe(false)
    act(() => { result.current.updateAnnotation(created.id, { label: { x: 0.8, y: 210 } }) })
    expect(result.current.annotations.find(a => a.id === created.id).manual).toBe(true)
    act(() => { result.current.setAnnotationManual(created.id, false) })
    expect(result.current.annotations.find(a => a.id === created.id).manual).toBe(false)
  })

  it('сбрасывает ручные правки и откатывает сброс через undo', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => {
      result.current.updateCurveLabelPosition(10, { x: 1.25, y: 180 })
    })
    expect(result.current.annotations.every(a => a.manual !== false)).toBe(true)
    let resetResult
    act(() => { resetResult = result.current.resetManualAnnotations() })
    expect(resetResult).toBe(true)
    expect(result.current.annotations.every(a => a.manual === false)).toBe(true)
    act(() => { result.current.undo() })
    expect(result.current.annotations.find(a => a.id === 'a1').manual).toBe(true)
    expect(result.current.annotations.find(a => a.kind === 'curve_label').manual).toBe(true)
    act(() => { result.current.resetManualAnnotations() })
    let secondReset
    act(() => { secondReset = result.current.resetManualAnnotations() })
    expect(secondReset).toBe(false)
  })

  it('применяет автораскладку одной записью истории и откатывает её через undo', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.addAnnotation({ text: 'Авто', curve_id: 10 }) })
    const autoAnn = result.current.annotations.find(a => a.text === 'Авто')
    const before = result.current.annotations.length
    act(() => {
      result.current.applyLabelLayout([
        {
          kind: 'annotation', id: autoAnn.id,
          label: { x: 0.75, y: 210 },
          anchor: { x: 0.65, y: 190 },
        },
        {
          kind: 'curve', curveId: 10,
          label: { x: 1.3, y: 170 },
          anchor: { x: 0.9, y: 165 },
        },
      ])
    })
    const updatedAnn = result.current.annotations.find(a => a.id === autoAnn.id)
    expect(updatedAnn.label).toEqual({ x: 0.75, y: 210 })
    expect(updatedAnn.anchor).toEqual({ x: 0.65, y: 190 })
    expect(updatedAnn.point_index).toBeNull()
    expect(updatedAnn.manual).toBe(false)
    const placement = result.current.annotations.find(a => a.kind === 'curve_label')
    expect(placement).toMatchObject({
      curve_id: 10,
      anchor: { x: 0.9, y: 165 },
      label: { x: 1.3, y: 170 },
      manual: false,
    })
    expect(result.current.annotations).toHaveLength(before + 1)
    act(() => { result.current.undo() })
    expect(result.current.annotations).toHaveLength(before)
    expect(result.current.annotations.find(a => a.id === autoAnn.id).label)
      .toEqual(autoAnn.label)
  })

  it('после сохранения обновляет карточку в списке и следующий выбор грузит свежий detail', async () => {
    const { result } = renderHook(() => useFanChartData())
    const created = {
      id: 'new_100', product_external_id: 'P-new', d_ratio: 1, temperature: 20,
      source_page: null, xDomain: [0.3, 2], yDomain: [60, 1000], scaleType: 'log',
      curves: [],
    }
    act(() => { result.current.handleChartCreated(created) })
    act(() => {
      result.current.handleCurveAdded({
        id: 'curve_x', curve_type: 'PRESSURE', label: 'n=1',
        points: [{ x: 1, y: 2 }],
      })
    })
    selectionApi.fanChartCreate.mockResolvedValue(ok({ id: 500 }))
    selectionApi.fanChartSave.mockResolvedValue(ok({
      success: true,
      data: { curves: [{ id: 555, client_id: 'curve_x' }] },
    }))

    await act(async () => { await result.current.handleSave() })

    const entry = result.current.charts.find(c => String(c.id) === '500')
    expect(entry).toBeTruthy()
    expect(entry.product_external_id).toBe('P-new')
    // В списке не кэшируем кривые, иначе возврат к графику покажет старые данные.
    expect(entry.curves).toBeUndefined()

    const freshDetail = {
      ...chart1, id: 500, product_external_id: 'P-new',
      curves: [{ ...chart1.curves[0], label: 'n=2900' }],
    }
    selectionApi.fanChartDetail.mockResolvedValue(ok(freshDetail))
    await act(async () => { await result.current.handleSelectChart(entry) })
    expect(selectionApi.fanChartDetail).toHaveBeenCalledWith(500)
    expect(result.current.chartData[0].label).toBe('n=2900')
  })

  it('применение трёхлинейной калибровки вычисляет границы осей по нижней границе и шагу', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart2) })
    act(() => {
      result.current.applyCalibration({
        version: 2, image_width: 100, image_height: 100,
        plot_px: { left: 10, right: 90, top: 10, bottom: 90 },
        x: { scale_type: 'linear', lower_value: 5, next_value: 6, next_px: 30 },
        y: { scale_type: 'linear', lower_value: 400, next_value: 500, next_px: 50 },
      })
    })
    const xAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_x)
    const yAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_y)
    expect(xAxis.min).toBeCloseTo(5)
    expect(xAxis.max).toBeCloseTo(9)
    expect(yAxis.min).toBeCloseTo(400)
    expect(yAxis.max).toBeCloseTo(600)
    expect(xAxis.scale_type).toBe('linear')
    expect(yAxis.scale_type).toBe('linear')
  })

  it('подставляет температуру графика в первичные оси, если у осей она не задана', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    const xAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_x)
    const yAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_y)
    expect(xAxis.temperature).toBe(20)
    expect(yAxis.temperature).toBe(20)
  })

  it('кусочная калибровка синхронизирует первичную ось с изломом шкалы', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart2) })
    act(() => {
      result.current.applyCalibration({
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
    })
    const yAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_y)
    expect(yAxis.scale_type).toBe('piecewise')
    expect(yAxis.piecewise).toMatchObject({
      break_value: 400,
      break_fraction: 0.1,
      low_scale_type: 'linear',
      high_scale_type: 'log',
    })
    expect(yAxis.min).toBeCloseTo(200, 5)
    expect(yAxis.max).toBeCloseTo(400 * Math.pow(2.5, 1.8), 5)
  })

  it('ручная калибровка min/шаг/max синхронизирует первичные оси', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart2) })
    act(() => {
      result.current.applyCalibration({
        version: 2,
        image_width: 100,
        image_height: 100,
        plot_px: { left: 0, right: 100, top: 0, bottom: 100 },
        x: { manual: true, scale_type: 'linear', lower_value: 0, upper_value: 10, step_value: 2 },
        y: { manual: true, scale_type: 'log', lower_value: 200, upper_value: 2500, step_value: 2 },
      })
    })
    const xAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_x)
    const yAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_y)
    expect(xAxis).toMatchObject({ scale_type: 'linear', min: 0, max: 10, step_value: 2 })
    expect(yAxis).toMatchObject({ scale_type: 'log', min: 200, max: 2500, step_value: 2 })
    expect(yAxis.piecewise).toBeUndefined()
  })

  it('калибровка на графике с кривыми не затирает границы осей и сохраняет кривые в домене', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => {
      result.current.applyCalibration({
        version: 2, image_width: 100, image_height: 100,
        plot_px: { left: 10, right: 90, top: 10, bottom: 90 },
        x: { scale_type: 'log', lower_value: 5, next_value: 6, next_px: 30 },
        y: { scale_type: 'log', lower_value: 400, next_value: 500, next_px: 50 },
      })
    })
    const xAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_x)
    const yAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_y)
    expect(xAxis).toMatchObject({ min: 0.3, max: 2, scale_type: 'log' })
    expect(yAxis).toMatchObject({ min: 60, max: 1000, scale_type: 'log' })
    expect(result.current.backgroundCalibration).not.toBeNull()
    expect(result.current.chartData[0].points).toHaveLength(2)
  })

  it('загружает битые log-оси (min<=0) с безопасными границами и не сохраняет их', async () => {
    const { result } = renderHook(() => useFanChartData())
    const broken = {
      ...chart1, id: 1270, product_external_id: 'К-5-180', rpm: 1500,
      x_min: 0, x_max: 10, y_min: 0, y_max: 1000, scale_type: 'log',
      axes: {
        primary_x: 'x', primary_y: 'y',
        items: [
          { id: 'x', orientation: 'bottom', label: 'Q', scale_type: 'log', min: 0, max: 10 },
          { id: 'y', orientation: 'left', label: 'Pv', scale_type: 'log', min: 0, max: 1000 },
        ],
      },
    }
    await act(async () => { await result.current.handleSelectChart(broken) })
    const xAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_x)
    const yAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_y)
    expect(xAxis.scale_type).toBe('log')
    expect(xAxis.min).toBeGreaterThan(0)
    expect(xAxis.max).toBeGreaterThan(xAxis.min)
    expect(yAxis.scale_type).toBe('log')
    expect(yAxis.min).toBeGreaterThan(0)
    expect(yAxis.max).toBeGreaterThan(yAxis.min)
    expect(result.current.selectedChart.x_min).toBeGreaterThan(0)
    expect(result.current.selectedChart.y_min).toBeGreaterThan(0)

    selectionApi.fanChartSave.mockResolvedValue(ok({ success: true }))
    await act(async () => { await result.current.handleSave() })
    const payload = selectionApi.fanChartSave.mock.calls[0][1]
    const payloadX = payload.axes.items.find(a => a.id === payload.axes.primary_x)
    const payloadY = payload.axes.items.find(a => a.id === payload.axes.primary_y)
    expect(payloadX.min).toBeGreaterThan(0)
    expect(payloadY.min).toBeGreaterThan(0)
    expect(payload.x_min).toBeGreaterThan(0)
    expect(payload.y_min).toBeGreaterThan(0)
  })

  it('сохраняет корректные смешанные оси: X linear с min=0, Y log положительный', async () => {
    const { result } = renderHook(() => useFanChartData())
    const mixed = {
      ...chart1, id: 1271, x_min: 0, x_max: 10, y_min: 1, y_max: 100,
      scale_type: 'log',
      axes: {
        primary_x: 'x', primary_y: 'y',
        items: [
          { id: 'x', orientation: 'bottom', label: 'Q', scale_type: 'linear', min: 0, max: 10 },
          { id: 'y', orientation: 'left', label: 'Pv', scale_type: 'log', min: 1, max: 100 },
        ],
      },
    }
    await act(async () => { await result.current.handleSelectChart(mixed) })
    selectionApi.fanChartSave.mockResolvedValue(ok({ success: true }))
    await act(async () => { await result.current.handleSave() })
    const payload = selectionApi.fanChartSave.mock.calls[0][1]
    const payloadX = payload.axes.items.find(a => a.id === payload.axes.primary_x)
    const payloadY = payload.axes.items.find(a => a.id === payload.axes.primary_y)
    expect(payloadX).toMatchObject({ scale_type: 'linear', min: 0, max: 10 })
    expect(payloadY.scale_type).toBe('log')
    expect(payloadY.min).toBe(1)
    expect(payload.x_min).toBe(0)
  })

  it('трассировка без выбранной кривой создаёт новую кривую в активном слое', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart2) })
    act(() => { result.current.setActiveLayer('EFFICIENCY') })
    const pts = [{ x: 1, y: 2 }, { x: 2, y: 3 }]
    let createdId
    act(() => { createdId = result.current.handleApplyTracePoints(pts) })
    expect(createdId).toBeTruthy()
    expect(result.current.chartData).toHaveLength(1)
    expect(result.current.chartData[0]).toMatchObject({
      curve_type: 'EFFICIENCY',
      points: pts,
    })
    expect(String(result.current.activeCurveId)).toBe(String(createdId))
    expect(result.current.activeLayer).toBe('EFFICIENCY')
  })

  it('после применения трассировки показывает результат, при выходе из режима сбрасывает', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.setMode('edit'); result.current.setTraceMode(true) })
    expect(result.current.traceResultVisible).toBe(false)
    act(() => {
      result.current.handleApplyTracePoints([{ x: 1, y: 2 }, { x: 2, y: 3 }], { replace: true })
    })
    expect(result.current.traceResultVisible).toBe(true)
    act(() => { result.current.setTraceMode(false) })
    expect(result.current.traceResultVisible).toBe(false)
  })

  it('трассировка применяется с сортировкой по X и сплайном', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.handleSelectCurve(10) })
    act(() => {
      result.current.handleApplyTracePoints(
        [{ x: 2, y: 3 }, { x: 1, y: 2 }, { x: 1.5, y: 2.5 }],
        { replace: true },
      )
    })
    expect(result.current.chartData[0].interpolation).toBe('spline')
    expect(result.current.chartData[0].points.map(p => p.x)).toEqual([1, 1.5, 2])
  })

  it('трассировка без выбранной кривой создаёт кривую в переданном слое, даже если активен другой', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart2) })
    act(() => { result.current.setActiveLayer('PRESSURE') })
    const pts = [{ x: 1, y: 2 }, { x: 2, y: 3 }]
    let createdId
    act(() => {
      createdId = result.current.handleApplyTracePoints(pts, { curveType: 'POWER' })
    })
    expect(result.current.chartData).toHaveLength(1)
    expect(result.current.chartData[0].curve_type).toBe('POWER')
    expect(String(result.current.activeCurveId)).toBe(String(createdId))
    expect(result.current.activeLayer).toBe('POWER')
  })

  it('пакетная трассировка создаёт новые кривые в слое и сортирует точки', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart2) })
    act(() => { result.current.setActiveLayer('POWER') })
    let ids
    act(() => {
      ids = result.current.handleApplyTraceBatch([
        { points: [{ x: 2, y: 3 }, { x: 1, y: 2 }] },
        { points: [{ x: 4, y: 5 }, { x: 3, y: 4 }] },
        { points: [], error: 'Не удалось построить путь по подложке' },
      ])
    })
    expect(ids).toHaveLength(2)
    expect(result.current.chartData).toHaveLength(2)
    expect(result.current.chartData.every(c => c.curve_type === 'POWER')).toBe(true)
    expect(result.current.chartData.map(c => c.label)).toEqual(['Nу=1 кВт', 'Nу=2 кВт'])
    expect(result.current.chartData[0].points.map(p => p.x)).toEqual([1, 2])
    expect(result.current.chartData[1].interpolation).toBe('spline')
    expect(result.current.activeCurveId).toBeNull()
  })

  it('клики в пакетном режиме наполняют пакетные якоря, а не одиночные', async () => {
    const { result } = renderHook(() => useFanChartData())
    act(() => {
      result.current.setTraceMode(true)
      result.current.setTraceBatchMode(true)
    })
    act(() => {
      result.current.handleTraceClick({ x: 1, y: 2 })
      result.current.handleTraceClick({ x: 3, y: 4 })
    })
    expect(result.current.traceBatchAnchors).toEqual([{ x: 1, y: 2 }, { x: 3, y: 4 }])
    expect(result.current.traceAnchors).toEqual([])
    act(() => { result.current.setTraceMode(false) })
    expect(result.current.traceBatchMode).toBe(false)
    expect(result.current.traceBatchAnchors).toEqual([])
  })

  it('смена слоя сбрасывает активную кривую из другого слоя', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart(chart1) })
    act(() => { result.current.handleSelectCurve('10') })
    expect(String(result.current.activeCurveId)).toBe('10')
    expect(result.current.activeLayer).toBe('PRESSURE')
    act(() => { result.current.handleSelectLayer('EFFICIENCY') })
    expect(result.current.activeLayer).toBe('EFFICIENCY')
    expect(result.current.activeCurveId).toBeNull()
  })

  it('слои берутся из layer_settings графика с сервера, а сохранение отправляет актуальные настройки', async () => {
    // Старый глобальный черновик из прежней версии редактора не должен
    // перекрывать сохранённую конфигурацию графика.
    localStorage.setItem('fanchart_layer_settings_v1', JSON.stringify({
      order: ['POWER', 'PRESSURE'],
      layers: { POWER: { color: '#ff0000', line_width: 5, suffix: 'Вт', line_type: 'dotted' } },
    }))
    const { result } = renderHook(() => useFanChartData())
    // Новый/неоткрытый график — дефолтные настройки, не старые глобальные.
    expect(result.current.layerSettings.layers.POWER.color).toBe('#0072b6')
    expect(result.current.layerSettings.layers.POWER.line_width).toBe(2.5)
    expect(result.current.layerSettings.layers.POWER.line_type).toBe('solid')

    const savedLayers = {
      PRESSURE: { visible: true, color: '#1f4fbf', opacity: 0.9, line_width: 3 },
      POWER: {
        visible: false,
        color: '#c2410c',
        opacity: 0.7,
        line_width: 4,
        suffix: 'кВт',
        line_type: 'dashed',
      },
    }
    await act(async () => {
      await result.current.handleSelectChart({
        ...chart1,
        layer_settings: { order: ['POWER', 'PRESSURE'], layers: savedLayers },
      })
    })

    expect(result.current.layerSettings.order.slice(0, 2)).toEqual(['POWER', 'PRESSURE'])
    expect(result.current.layerSettings.layers.POWER).toMatchObject(savedLayers.POWER)
    expect(result.current.layerSettings.layers.PRESSURE).toMatchObject(savedLayers.PRESSURE)
    expect(result.current.layerSettings.layers.POWER.line_type).toBe('dashed')

    act(() => {
      result.current.setLayerSettings(prev => ({
        ...prev,
        layers: {
          ...prev.layers,
          POWER: {
            ...prev.layers.POWER,
            color: '#0f766e',
            line_width: 6,
            visible: true,
            line_type: 'dashdot',
          },
        },
      }))
    })
    expect(result.current.layerSettings.layers.POWER.line_type).toBe('dashdot')
    selectionApi.fanChartSave.mockResolvedValue(ok({ success: true, data: { curves: [] } }))
    await act(async () => { await result.current.handleSave() })

    expect(selectionApi.fanChartSave).toHaveBeenCalledTimes(1)
    const payload = selectionApi.fanChartSave.mock.calls[0][1]
    expect(payload.layer_settings.layers.POWER).toMatchObject({
      color: '#0f766e', line_width: 6, visible: true, opacity: 0.7, line_type: 'dashdot',
    })
    expect(payload.layer_settings.layers.PRESSURE).toMatchObject({
      color: '#1f4fbf', opacity: 0.9, line_width: 3,
    })
    // localStorage — не место для публикуемых настроек слоёв и не черновик,
    // который редактор подставляет при следующей загрузке.
    expect(JSON.parse(localStorage.getItem('fanchart_layer_settings_v1')).layers.POWER.color)
      .toBe('#ff0000')
    expect(JSON.parse(localStorage.getItem('fanchart_layer_settings_v1')).layers.POWER.line_type)
      .toBe('dotted')
  })

  it('новый график без серверных layer_settings получает обычные дефолты, а не localStorage', () => {
    localStorage.setItem('fanchart_layer_settings_v1', JSON.stringify({
      layers: { POWER: { color: '#ff0000', line_width: 5, suffix: 'Вт' } },
    }))
    const { result } = renderHook(() => useFanChartData())
    act(() => {
      result.current.handleChartCreated({
        id: 'new_200', product_external_id: 'P-new', d_ratio: 1, temperature: 20,
        source_page: null, xDomain: [0.3, 2], yDomain: [60, 1000], scaleType: 'log',
        curves: [],
      })
    })
    expect(result.current.layerSettings.layers.POWER).toMatchObject({
      color: '#0072b6', line_width: 2.5, suffix: 'кВт',
    })
    expect(result.current.layerSettings.layers.PRESSURE).toMatchObject({
      color: '#111827', visible: true, line_width: 3,
    })
  })

  it('ширина графика не раздувается legacy scale_ratio сверх области редактора', async () => {
    const { result } = renderHook(() => useFanChartData())
    act(() => { result.current.setCharts([chart1]) })
    await act(async () => {
      await result.current.handleSelectChart({ ...chart1, scale_ratio: 0.4 })
    })
    const available = Math.min(window.innerWidth, 1536) - 48 - 248 - 18
    expect(result.current.chartWidth).toBeLessThanOrEqual(available)
    expect(result.current.chartWidth).toBeGreaterThan(0)
  })

  it('legacy scale_ratio не сжимает поле: используется вся доступная ширина', async () => {
    const { result } = renderHook(() => useFanChartData())
    act(() => { result.current.setCharts([chart1]) })
    await act(async () => {
      await result.current.handleSelectChart({ ...chart1, scale_ratio: 2.476 })
    })
    const available = Math.min(window.innerWidth, 1536) - 48 - 248 - 18
    expect(result.current.chartWidth).toBe(available)
  })

  it('при загрузке графика сразу фиксирует стартовый масштаб в осях', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => {
      await result.current.handleSelectChart({ ...chart1, id: 1 })
    })
    const xAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_x)
    const yAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_y)
    expect(xAxis.px_per_unit).toBeGreaterThan(0)
    expect(yAxis.px_per_unit).toBeGreaterThan(0)
  })

  it('при загрузке учитывает сохранённое соотношение масштабов X:Y', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => {
      await result.current.handleSelectChart({ ...chart1, id: 1, scale_ratio: 2 })
    })
    const xAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_x)
    const yAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_y)
    expect(xAxis.px_per_unit / yAxis.px_per_unit).toBeCloseTo(2, 5)
  })

  it('не сжимает импортированный линейный график в полоску при scale_ratio=1', async () => {
    const { result } = renderHook(() => useFanChartData())
    const imported = {
      ...chart1,
      id: 1272,
      product_external_id: 'К-6,3-180',
      rpm: 1000,
      x_min: 3.40783,
      x_max: 11.780597,
      y_min: 145.8,
      y_max: 616.8,
      scale_type: 'linear',
      scale_ratio: 1,
      axes: {},
      curves: [{
        id: 11, curve_type: 'PRESSURE', label: 'n=1000 об/мин', points: [],
      }],
    }
    await act(async () => { await result.current.handleSelectChart(imported) })
    const xAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_x)
    const yAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_y)
    expect(xAxis.scale_type).toBe('linear')
    expect(yAxis.scale_type).toBe('linear')
    const ratio = xAxis.px_per_unit / yAxis.px_per_unit
    // fit-соотношение для таких единиц ~80-100, а не дефолтная единица импорта.
    expect(ratio).toBeGreaterThan(10)
    const plotWidth = (imported.x_max - imported.x_min) * xAxis.px_per_unit
    expect(plotWidth).toBeGreaterThan(300)
  })

  it('XLSX-контракт xSF=1/display_factor_x=1000: оси и точки в м³/ч, сохраняются канонические тыс.м³/ч', async () => {
    const { result } = renderHook(() => useFanChartData())
    const imported = {
      ...chart1,
      id: 1378,
      product_external_id: 'ВПК-2,5',
      rpm: 3000,
      x_min: 0,
      x_max: 2.5,
      y_min: 0,
      y_max: 2000,
      scale_type: 'linear',
      scale_ratio: null,
      x_scale_factor: 1,
      display_factor_x: 1000,
      y_scale_factor: 1,
      display_factor_y: 1,
      x_label: 'Q, м³/ч',
      y_label: 'Pst, Па',
      axes: {
        primary_x: 'x', primary_y: 'y',
        items: [
          { id: 'x', orientation: 'bottom', label: 'Q, м³/ч', unit: 'м³/ч', scale_type: 'linear', min: 0, max: 2500 },
          { id: 'y', orientation: 'left', label: 'Pst, Па', unit: 'Па', scale_type: 'linear', min: 0, max: 2000 },
          { id: 'y2', orientation: 'right', label: 'N, кВт', unit: 'кВт', scale_type: 'linear', min: 0.22, max: 0.42 },
        ],
        layer_axes: {
          PRESSURE: { x_axis: 'x', y_axis: 'y' },
          POWER: { x_axis: 'x', y_axis: 'y2' },
        },
      },
      curves: [
        { id: 1, curve_type: 'PRESSURE', label: 'n=3000 об/мин', points: [{ x: 0.746445, y: 736.06 }] },
        { id: 2, curve_type: 'POWER', label: 'Nвал, кВт', points: [{ x: 0.746445, y: 0.3386 }] },
      ],
    }
    await act(async () => { await result.current.handleSelectChart(imported) })
    const xAxis = result.current.axes.items.find(a => a.id === 'x')
    const y2 = result.current.axes.items.find(a => a.id === 'y2')
    expect(xAxis.min).toBe(0)
    expect(xAxis.max).toBe(2500)
    expect(y2.min).toBe(0.22)
    expect(y2.max).toBe(0.42)
    expect(result.current.axes.layer_axes.POWER.y_axis).toBe('y2')
    expect(result.current.chartData[0].points[0].x).toBeCloseTo(746.445, 4)
    expect(result.current.selectedChart.x_min).toBe(0)
    expect(result.current.selectedChart.x_max).toBe(2.5)
    expect(result.current.xDomain).toEqual([0, 2500])

    selectionApi.fanChartSave.mockResolvedValue(ok({ success: true }))
    await act(async () => { await result.current.handleSave() })
    const payload = selectionApi.fanChartSave.mock.calls[0][1]
    expect(payload.x_min).toBe(0)
    expect(payload.x_max).toBe(2.5)
    const payloadX = payload.axes.items.find(a => a.id === 'x')
    expect(payloadX.min).toBe(0)
    expect(payloadX.max).toBe(2500)
    expect(payload.axes.layer_axes.POWER.y_axis).toBe('y2')
  })

  it('пересчитывает вырожденный сохранённый px_per_unit, превращающий поле в полоску', async () => {
    const { result } = renderHook(() => useFanChartData())
    const imported = {
      ...chart1,
      id: 1273,
      product_external_id: 'К-6,3-180',
      x_min: 3.40783,
      x_max: 11.780597,
      y_min: 145.8,
      y_max: 616.8,
      scale_type: 'linear',
      scale_ratio: 1,
      axes: {
        primary_x: 'x', primary_y: 'y',
        items: [
          { id: 'x', orientation: 'bottom', label: 'Q', scale_type: 'linear', min: 3.40783, max: 11.780597, px_per_unit: 1 },
          { id: 'y', orientation: 'left', label: 'Pst', scale_type: 'linear', min: 145.8, max: 616.8, px_per_unit: 1 },
        ],
      },
      curves: [{ id: 12, curve_type: 'PRESSURE', label: 'n=1000 об/мин', points: [] }],
    }
    await act(async () => { await result.current.handleSelectChart(imported) })
    const xAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_x)
    const yAxis = result.current.axes.items.find(a => a.id === result.current.axes.primary_y)
    expect(xAxis.px_per_unit / yAxis.px_per_unit).toBeGreaterThan(10)
    expect((imported.x_max - imported.x_min) * xAxis.px_per_unit).toBeGreaterThan(300)
  })

  it('хранит масштаб поля для фиксации в осях и сбрасывает его при смене графика', async () => {
    const { result } = renderHook(() => useFanChartData())
    act(() => { result.current.handlePlotScaleChange({ chartKey: 1, x: 100, y: 50 }) })
    expect(result.current.plotScale).toEqual({ chartKey: 1, x: 100, y: 50 })
    act(() => { result.current.setCharts([chart1]) })
    await act(async () => {
      await result.current.handleSelectChart({ ...chart1, id: 1 })
    })
    expect(result.current.plotScale).toBeNull()
  })

  it('загружает сохранённые оси/слои/подложку и позволяет дублировать график', async () => {
    const { result } = renderHook(() => useFanChartData())
    const extended = {
      ...chart1,
      background_image: '/media/bg.png',
      background_calibration: {
        version: 1, image_width: 100, image_height: 100,
        x: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: 100, value: 10 }] },
        y: { scale_type: 'log', refs: [{ px: 0, value: 100 }, { px: 100, value: 1 }] },
      },
      axes: {
        primary_x: 'x', primary_y: 'y',
        items: [
          { id: 'x', orientation: 'bottom', label: 'Q', scale_type: 'linear', min: 0, max: 10 },
          { id: 'y', orientation: 'left', label: 'Pv', scale_type: 'log', min: 1, max: 100 },
        ],
        layer_axes: {},
      },
      layer_settings: { layers: { PRESSURE: { visible: false } } },
    }
    await act(async () => { await result.current.handleSelectChart(extended) })
    expect(result.current.backgroundImage).toBe('/media/bg.png')
    expect(result.current.axes.items.find(a => a.id === 'x').scale_type).toBe('linear')
    expect(result.current.layerSettings.layers.PRESSURE.visible).toBe(false)

    selectionApi.fanChartDuplicate.mockResolvedValue(ok({
      success: true, data: { ...chart1, id: 77 },
    }))
    selectionApi.fanChartSave.mockResolvedValue(ok({ success: true, data: { curves: [] } }))
    selectionApi.fanChartDetail.mockResolvedValue(ok({ ...chart1, id: 77, product_external_id: '' }))
    let res
    await act(async () => { res = await result.current.handleDuplicateChart({ product_external_id: '' }) })
    expect(res.ok).toBe(true)
    expect(selectionApi.fanChartDuplicate).toHaveBeenCalledWith(1, { product_external_id: '' })
    expect(result.current.selectedChart.id).toBe(77)
    // «Сохранить как копию» переносит в копию текущее состояние редактора:
    // все кривые создаются заново (id=null + client_id), сохраняются слои/выноски.
    const saveCall = selectionApi.fanChartSave.mock.calls.find(([id]) => id === 77)
    expect(saveCall).toBeTruthy()
    expect(saveCall[1].curves[0].id).toBeNull()
    expect(saveCall[1].curves[0].client_id).toBeTruthy()
    expect(saveCall[1].layer_settings).toBeTruthy()
    // Копия в списке тоже без кэша кривых — при повторном выборе подтянется detail.
    expect(result.current.charts.find(c => String(c.id) === '77')?.curves).toBeUndefined()
  })
})

describe('useFanChartData — фильтры-теги графика', () => {
  const tag = {
    id: 5,
    axis: { id: 1, name: 'Серия', code: 'TYPE' },
    values: [{ id: 10, value: 'ВКП' }],
    is_exclude: false,
    label: 'Серия ∈ [ВКП]',
  }

  it('привязывает и убирает фильтр, обновляя selectedChart и список', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart({ ...chart1, filters: [] }) })
    selectionApi.fanChartAddFilter.mockResolvedValue(ok({ success: true, filter: tag }))
    let res
    await act(async () => { res = await result.current.handleAttachFilter(tag) })
    expect(res.ok).toBe(true)
    expect(result.current.selectedChart.filters).toHaveLength(1)
    expect(result.current.selectedChart.filters[0].id).toBe(5)

    selectionApi.fanChartRemoveFilter.mockResolvedValue(ok({ success: true }))
    await act(async () => { res = await result.current.handleRemoveFilter(5) })
    expect(res.ok).toBe(true)
    expect(result.current.selectedChart.filters).toEqual([])
  })

  it('не привязывает фильтр к несохранённому графику', async () => {
    const { result } = renderHook(() => useFanChartData())
    await act(async () => { await result.current.handleSelectChart({ ...chart1, id: 'new_1' }) })
    let res
    await act(async () => { res = await result.current.handleAttachFilter(tag) })
    expect(res.ok).toBe(false)
    expect(selectionApi.fanChartAddFilter).not.toHaveBeenCalled()
  })

  it('applyFilterValueIds ищет графики с value_ids и сбрасывает выбранный график', async () => {
    const { result } = renderHook(() => useFanChartData())
    selectionApi.fanCharts.mockResolvedValue(ok({ success: true, results: [{ ...chart2, filters: [] }] }))
    await act(async () => { await result.current.applyFilterValueIds([10]) })
    expect(selectionApi.fanCharts).toHaveBeenCalledWith('', [10])
    expect(result.current.filterValueIds).toEqual([10])
    expect(result.current.isRecentList).toBe(false)
    expect(result.current.selectedChart).toBeNull()
  })

  it('handleAutoBindFilters обновляет фильтры выбранного графика и списка', async () => {
    selectionApi.fanCharts.mockResolvedValue(ok({ success: true, results: [] }))
    const { result } = renderHook(() => useFanChartData())
    await act(async () => {})
    const chart = { ...chart1, filters: [] }
    act(() => { result.current.setCharts([chart]) })
    await act(async () => { await result.current.handleSelectChart(chart) })
    selectionApi.autoBindChartFilters.mockResolvedValue(ok({
      success: true,
      data: { changed: true, filters: [tag], added: [tag], matched: [], skipped_reason: null },
    }))
    let res
    await act(async () => { res = await result.current.handleAutoBindFilters({}) })
    expect(res.ok).toBe(true)
    expect(selectionApi.autoBindChartFilters).toHaveBeenCalledWith(1, {})
    expect(result.current.selectedChart.filters).toHaveLength(1)
    expect(result.current.charts[0].filters).toHaveLength(1)
  })

  it('handleAutoBindAllFilters обновляет список графиков и фильтры выбранного графика', async () => {
    selectionApi.fanCharts.mockResolvedValue(ok({ success: true, results: [] }))
    const { result } = renderHook(() => useFanChartData())
    await act(async () => {})
    const chart = { ...chart1, filters: [] }
    act(() => { result.current.setCharts([chart]) })
    await act(async () => { await result.current.handleSelectChart(chart) })
    selectionApi.autoBindAllChartFilters.mockResolvedValue(ok({
      success: true,
      data: { updated: 1, skipped: 0, total: 1, unmatched: [] },
    }))
    selectionApi.fanChartFilters.mockResolvedValue(ok({ success: true, filters: [tag] }))
    selectionApi.fanCharts.mockResolvedValue(ok({
      success: true,
      results: [{ ...chart2, filters: [tag] }],
    }))
    let res
    await act(async () => { res = await result.current.handleAutoBindAllFilters({}) })
    expect(res.ok).toBe(true)
    expect(selectionApi.autoBindAllChartFilters).toHaveBeenCalledWith({})
    expect(result.current.selectedChart.filters).toHaveLength(1)
    expect(result.current.charts).toHaveLength(1)
    expect(String(result.current.charts[0].id)).toBe('2')
    expect(result.current.charts[0].filters).toHaveLength(1)
  })

})
