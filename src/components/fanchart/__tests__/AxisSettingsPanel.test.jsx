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
