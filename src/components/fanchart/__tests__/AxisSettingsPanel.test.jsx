import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import AxisSettingsPanel from '../AxisSettingsPanel'
import { normalizeAxes } from '../../../pages/fanchart/chartConfig'

const chart = {
  id: 1, x_min: 0, x_max: 10, y_min: 60, y_max: 1000,
  scale_type: 'log', x_label: 'Q', y_label: 'Pv',
  x_scale_factor: 1, y_scale_factor: 1,
  display_factor_x: 1, display_factor_y: 1,
}

const baseAxes = normalizeAxes({
  primary_x: 'x', primary_y: 'y',
  items: [
    { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10, temperature: 20 },
    { id: 'y', orientation: 'left', scale_type: 'log', min: 60, max: 1000, temperature: 20 },
  ],
})

describe('AxisSettingsPanel — «Применить ко всем»', () => {
  it('фиксирует текущий масштаб поля в осях при применении новых границ', () => {
    const onApply = vi.fn()
    const { getByText, container } = render(
      <AxisSettingsPanel
        chart={chart} axes={baseAxes} layerSettings={null}
        onApply={onApply} plotScale={{ x: 120, y: 35 }}
      />,
    )
    const inputs = container.querySelectorAll('input')
    fireEvent.change(inputs[1], { target: { value: '20' } })
    fireEvent.click(getByText('Применить'))
    const payload = onApply.mock.calls[0][0]
    expect(payload.axes.items.find(a => a.id === 'x').px_per_unit).toBe(120)
    expect(payload.axes.items.find(a => a.id === 'y').px_per_unit).toBe(35)
  })

  it('не перезаписывает уже сохранённый масштаб осей при изменении границ', () => {
    const onApply = vi.fn()
    const scaledAxes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10, px_per_unit: 77 },
        { id: 'y', orientation: 'left', scale_type: 'log', min: 60, max: 1000, px_per_unit: 33 },
      ],
    })
    const { getByText, container } = render(
      <AxisSettingsPanel
        chart={chart} axes={scaledAxes} layerSettings={null}
        onApply={onApply} plotScale={{ x: 120, y: 35 }}
      />,
    )
    const inputs = container.querySelectorAll('input')
    fireEvent.change(inputs[3], { target: { value: '2000' } })
    fireEvent.click(getByText('Применить'))
    const payload = onApply.mock.calls[0][0]
    expect(payload.axes.items.find(a => a.id === 'x').px_per_unit).toBe(77)
    expect(payload.axes.items.find(a => a.id === 'y').px_per_unit).toBe(33)
  })

  it('показывает текущее соотношение X:Y и меняет масштаб X по полю', () => {
    const onApply = vi.fn()
    const scaledAxes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10, px_per_unit: 200 },
        { id: 'y', orientation: 'left', scale_type: 'log', min: 60, max: 1000, px_per_unit: 100 },
      ],
    })
    const { getByText, getByPlaceholderText } = render(
      <AxisSettingsPanel
        chart={chart} axes={scaledAxes} layerSettings={null}
        onApply={onApply} plotScale={{ x: 200, y: 100 }}
      />,
    )
    const ratioInput = getByPlaceholderText('напр. 1.5')
    expect(ratioInput.value).toBe('2')
    fireEvent.change(ratioInput, { target: { value: '1.5' } })
    fireEvent.click(getByText('Применить'))
    const payload = onApply.mock.calls[0][0]
    expect(payload.scale_ratio).toBe(1.5)
    expect(payload.axes.items.find(a => a.id === 'x').px_per_unit).toBe(150)
    expect(payload.axes.items.find(a => a.id === 'y').px_per_unit).toBe(100)
  })

  it('не принимает некорректное соотношение масштабов', () => {
    const onApply = vi.fn()
    const { getByText, getByPlaceholderText } = render(
      <AxisSettingsPanel chart={chart} axes={baseAxes} layerSettings={null} onApply={onApply} />,
    )
    fireEvent.change(getByPlaceholderText('напр. 1.5'), { target: { value: '0' } })
    fireEvent.click(getByText('Применить'))
    expect(onApply).not.toHaveBeenCalled()
  })

  it('спрашивает подтверждение и не меняет все графики до него', () => {
    const onApplyAll = vi.fn()
    const { getByText, queryByText } = render(
      <AxisSettingsPanel
        chart={chart} axes={baseAxes} layerSettings={null}
        onApply={vi.fn()} onApplyAll={onApplyAll} applyAllCount={3}
      />,
    )
    fireEvent.click(getByText('Применить ко всем'))
    expect(onApplyAll).not.toHaveBeenCalled()
    expect(queryByText(/затронут работу других пользователей/)).toBeTruthy()
    expect(queryByText(/3 шт\./)).toBeTruthy()

    fireEvent.click(getByText('Отмена'))
    expect(onApplyAll).not.toHaveBeenCalled()

    fireEvent.click(getByText('Применить ко всем'))
    fireEvent.click(getByText('Подтвердить'))
    expect(onApplyAll).toHaveBeenCalledTimes(1)
    const payload = onApplyAll.mock.calls[0][0]
    expect(payload.axesStyle).toMatchObject({
      axis_line_width: 1,
      grid_major_width: 1,
      grid_minor_width: 0.5,
      axis_arrow_length: 8,
      axis_arrow_width: 7,
      axis_label_font_size: 12,
      axis_tick_font_size: 10,
    })
    expect(payload.axes).toBeUndefined()
    expect(payload.x_min).toBeUndefined()
    expect(payload.scale_ratio).toBeUndefined()
    expect(queryByText(/затронут работу других пользователей/)).toBeNull()
  })
})

describe('AxisSettingsPanel — пересчёт осей', () => {
  it('позволяет включить пересчёт дополнительной оси и применяет формулу', () => {
    const onApply = vi.fn()
    const { getByText, getByPlaceholderText, getByLabelText, container } = render(
      <AxisSettingsPanel chart={chart} axes={baseAxes} layerSettings={null} onApply={onApply} />,
    )
    fireEvent.click(getByText('+ Ось Y'))
    fireEvent.click(getByLabelText('пересчет'))
    const formulaInput = getByPlaceholderText('x * (273.15 + t0) / (273.15 + t)')
    expect(formulaInput.value).toBe('x')
    fireEvent.change(formulaInput, { target: { value: 'x * (273.15 + t0) / (273.15 + t)' } })
    const tempInputs = container.querySelectorAll('[data-axis-temperature]')
    fireEvent.change(tempInputs[tempInputs.length - 1], { target: { value: '400' } })
    fireEvent.click(getByText('Применить'))

    expect(onApply).toHaveBeenCalledTimes(1)
    const payload = onApply.mock.calls[0][0]
    const derived = payload.axes.items.find(a => a.derived)
    expect(derived).toBeTruthy()
    expect(derived.derived).toMatchObject({
      base_axis: 'y',
      formula: 'x * (273.15 + t0) / (273.15 + t)',
    })
    expect(derived.temperature).toBe(400)
    expect(derived.scale_type).toBe('log')
    expect(derived.min).toBeCloseTo(60 * 293.15 / 673.15, 5)
    expect(derived.max).toBeCloseTo(1000 * 293.15 / 673.15, 5)
  })

  it('не применяет некорректную формулу и показывает ошибку', () => {
    const onApply = vi.fn()
    const { getByText, getByPlaceholderText, getByLabelText, container } = render(
      <AxisSettingsPanel chart={chart} axes={baseAxes} layerSettings={null} onApply={onApply} />,
    )
    fireEvent.click(getByText('+ Ось Y'))
    fireEvent.click(getByLabelText('пересчет'))
    fireEvent.change(getByPlaceholderText('x * (273.15 + t0) / (273.15 + t)'), {
      target: { value: 'x +' },
    })
    fireEvent.click(getByText('Применить'))
    expect(onApply).not.toHaveBeenCalled()
    expect(container.textContent).toMatch(/Ожидается выражение/)
  })
})
