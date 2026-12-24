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
