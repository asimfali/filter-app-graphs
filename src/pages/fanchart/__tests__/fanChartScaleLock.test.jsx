import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FanChartPage from '../FanChartPage'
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
    fanChartFilterOptions: vi.fn(),
    fanChartAddFilter: vi.fn(),
    fanChartRemoveFilter: vi.fn(),
    fanChartFilters: vi.fn(),
    autoBindChartFilters: vi.fn(),
    autoBindAllChartFilters: vi.fn(),
  },
}))

const ok = (data) => ({ ok: true, data })

const chart = {
  id: 1,
  product_external_id: 'X',
  d_ratio: 1,
  temperature: 20,
  source_page: 1,
  x_min: 0.3,
  x_max: 5,
  y_min: 80,
  y_max: 332.97,
  x_scale_factor: 1,
  y_scale_factor: 1,
  display_factor_x: 1,
  display_factor_y: 1,
  scale_type: 'log',
  curves: [{
    id: 10,
    curve_type: 'PRESSURE',
    label: 'n=1350',
    points: [{ x: 0.5, y: 150 }, { x: 2, y: 200 }],
  }],
}

const plotWidth = () => Number(
  document.querySelector('svg rect[fill="transparent"]')?.getAttribute('width'),
)

beforeEach(() => vi.clearAllMocks())

describe('FanChartPage — фиксация масштаба при изменении границ осей', () => {
  it('расширяет поле после Применить и сохраняет px_per_unit в осях', async () => {
    const user = userEvent.setup()
    selectionApi.fanCharts.mockResolvedValue(ok({ success: true, results: [chart] }))
    selectionApi.fanChartSave.mockResolvedValue(ok({ success: true }))
    render(<FanChartPage />)
    await user.type(screen.getByPlaceholderText(/Название изделия/), 'X')
    await user.click(screen.getByRole('button', { name: 'Найти' }))
    await user.click(await screen.findByText(/D = 1 D/))
    await waitFor(() => expect(screen.getByText('⚙ Оси')).toBeTruthy())

    const oldWidth = plotWidth()
    expect(oldWidth).toBeGreaterThan(0)

    await user.click(screen.getByText('⚙ Оси'))
    const aside = document.querySelector('aside')
    const qMin = Array.from(aside.querySelectorAll('input')).find(i => i.value === '0.3')
    fireEvent.change(qMin, { target: { value: '0.1' } })
    await user.click(screen.getByText('Применить'))

    await waitFor(() => expect(selectionApi.fanChartSave).toHaveBeenCalled())
    const payload = selectionApi.fanChartSave.mock.calls[0][1]
    const xAxis = payload.axes.items.find(a => a.id === payload.axes.primary_x)
    expect(xAxis.px_per_unit).toBeGreaterThan(0)
    // log(5/0.1) / log(5/0.3) ≈ 1.39 — поле расширилось, масштаб сохранён.
    await waitFor(() => expect(plotWidth()).toBeCloseTo(oldWidth * (Math.log10(5 / 0.1) / Math.log10(5 / 0.3)), 3))
  })

  it('XLSX-график: панель осей в м³/ч сохраняет канонические тыс.м³/ч и отдельную ось мощности y2', async () => {
    const user = userEvent.setup()
    const imported = {
      ...chart,
      id: 20,
      product_external_id: 'ВПК-2,5',
      rpm: 3000,
      scale_ratio: null,
      x_min: 0, x_max: 2.5, y_min: 0, y_max: 2000,
      scale_type: 'linear',
      x_scale_factor: 1, display_factor_x: 1000,
      y_scale_factor: 1, display_factor_y: 1,
      x_label: 'Q, м³/ч', y_label: 'Pst, Па',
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
        { id: 11, curve_type: 'PRESSURE', label: 'n=3000 об/мин', points: [{ x: 0.75, y: 736 }, { x: 2.2, y: 296 }] },
        { id: 12, curve_type: 'POWER', label: 'Nвал, кВт', points: [{ x: 0.75, y: 0.34 }, { x: 2.2, y: 0.35 }] },
      ],
    }
    selectionApi.fanCharts.mockResolvedValue(ok({ success: true, results: [imported] }))
    selectionApi.fanChartSave.mockResolvedValue(ok({ success: true }))
    render(<FanChartPage />)
    await user.type(screen.getByPlaceholderText(/Название изделия/), 'ВПК')
    await user.click(screen.getByRole('button', { name: 'Найти' }))
    await user.click(await screen.findByText(/D = 1 D/))
    await waitFor(() => expect(screen.getByText('⚙ Оси')).toBeTruthy())
    await user.click(screen.getByText('⚙ Оси'))
    const aside = document.querySelector('aside')
    const qMax = Array.from(aside.querySelectorAll('input')).find(i => i.value === '2500')
    expect(qMax).toBeTruthy()
    fireEvent.change(qMax, { target: { value: '3000' } })
    await user.click(screen.getByText('Применить'))

    await waitFor(() => expect(selectionApi.fanChartSave).toHaveBeenCalled())
    const payload = selectionApi.fanChartSave.mock.calls[0][1]
    expect(payload.x_min).toBe(0)
    expect(payload.x_max).toBeCloseTo(3, 6)
    const xAxis = payload.axes.items.find(a => a.id === 'x')
    const y2 = payload.axes.items.find(a => a.id === 'y2')
    expect(xAxis).toMatchObject({ min: 0, max: 3000 })
    expect(y2).toMatchObject({ min: 0.22, max: 0.42 })
    expect(payload.axes.layer_axes.POWER.y_axis).toBe('y2')
  })

  it('при переключении графиков сохраняет собственное соотношение X:Y каждого', async () => {
    const user = userEvent.setup()
    const second = {
      ...chart,
      id: 2,
      product_external_id: 'Y',
      scale_ratio: 1.5,
      curves: undefined,
    }
    const secondDetail = {
      ...chart,
      id: 2,
      product_external_id: 'Y',
      scale_ratio: 1.5,
      axes: {},
      background_calibration: {},
    }
    selectionApi.fanCharts.mockResolvedValue(ok({ success: true, results: [chart, second] }))
    selectionApi.fanChartSave.mockResolvedValue(ok({ success: true }))
    selectionApi.fanChartDetail.mockResolvedValue(ok(secondDetail))
    render(<FanChartPage />)
    await user.type(screen.getByPlaceholderText(/Название изделия/), 'X')
    await user.click(screen.getByRole('button', { name: 'Найти' }))
    await user.click((await screen.findAllByText(/D = 1 D/))[0])
    await waitFor(() => expect(screen.getByText('⚙ Оси')).toBeTruthy())
    await user.click(screen.getByText('⚙ Оси'))
    const ratioInput = () => screen.getByPlaceholderText('напр. 1.5')
    fireEvent.change(ratioInput(), { target: { value: '0.5' } })
    await user.click(screen.getByText('Применить'))
    await waitFor(() => expect(selectionApi.fanChartSave).toHaveBeenCalled())
    expect(selectionApi.fanChartSave.mock.calls[0][1].scale_ratio).toBe(0.5)

    await user.click(screen.getByText('Y'))
    const leave = screen.queryByText('Оставить')
    if (leave) await user.click(leave)
    await waitFor(() => expect(ratioInput().value).toBe('1.5'))
    expect(ratioInput().value).not.toBe('0.5')
  })
})
