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

  it('«Применить ко всем» передаёт масштабы (соотношение и общий масштаб) и область', () => {
    const onApplyAll = vi.fn()
    const { getByText, getByPlaceholderText } = render(
      <AxisSettingsPanel
        chart={chart} axes={baseAxes} layerSettings={null}
        onApply={vi.fn()} onApplyAll={onApplyAll}
        plotScale={{ chartKey: 1, x: 60, y: 30, availW: 600, availH: 350 }}
      />,
    )
    fireEvent.change(getByPlaceholderText('напр. 1.5'), { target: { value: '1.5' } })
    fireEvent.change(getByPlaceholderText('100'), { target: { value: '80' } })
    fireEvent.click(getByText('Применить ко всем'))
    fireEvent.click(getByText('Подтвердить'))
    expect(onApplyAll).toHaveBeenCalledTimes(1)
    expect(onApplyAll.mock.calls[0][0].scaleSettings).toEqual({
      ratio: 1.5,
      overallPercent: 80,
      viewport: { availW: 600, availH: 350 },
    })
  })

  it('«Применить ко всем» передаёт дополнительные оси и формулы пересчёта', () => {
    const onApplyAll = vi.fn()
    const axesWithDerived = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10, temperature: 20 },
        { id: 'y', orientation: 'left', scale_type: 'log', min: 60, max: 1000, temperature: 20 },
        {
          id: 'y2', orientation: 'right', label: 'Доп. ось Y', position: 1,
          scale_type: 'log', min: 60, max: 1000,
          derived: { base_axis: 'y', formula: 'x * 2' },
        },
      ],
    })
    const { getByText } = render(
      <AxisSettingsPanel
        chart={chart} axes={axesWithDerived} layerSettings={null}
        onApply={vi.fn()} onApplyAll={onApplyAll}
      />,
    )
    fireEvent.click(getByText('Применить ко всем'))
    fireEvent.click(getByText('Подтвердить'))
    expect(onApplyAll).toHaveBeenCalledTimes(1)
    const sourceAxes = onApplyAll.mock.calls[0][0].sourceAxes
    expect(sourceAxes.items.map(a => a.id)).toEqual(['x', 'y', 'y2'])
    const derived = sourceAxes.items.find(a => a.id === 'y2')
    expect(derived.derived).toEqual({ base_axis: 'y', formula: 'x * 2' })
  })

  it('«Применить ко всем» позволяет галочками отключить Y-формулы и масштабы', () => {
    const onApplyAll = vi.fn()
    const { getByText } = render(
      <AxisSettingsPanel
        chart={chart} axes={baseAxes} layerSettings={null}
        onApply={vi.fn()} onApplyAll={onApplyAll}
        plotScale={{ chartKey: 1, x: 60, y: 30, availW: 600, availH: 350 }}
      />,
    )
    fireEvent.click(getByText('Применить ко всем'))
    const yLabel = getByText('Доп. оси и формулы пересчёта Y').closest('label')
    fireEvent.click(yLabel.querySelector('input'))
    const scalesLabel = getByText('Масштабы (соотношение X:Y и общий масштаб)').closest('label')
    fireEvent.click(scalesLabel.querySelector('input'))
    fireEvent.click(getByText('Подтвердить'))
    expect(onApplyAll).toHaveBeenCalledTimes(1)
    const payload = onApplyAll.mock.calls[0][0]
    expect(payload.applyOptions.yAxes).toBe(false)
    expect(payload.applyOptions.scales).toBe(false)
    expect(payload.applyOptions.xAxes).toBe(true)
    expect(payload.sourceAxes).toBeTruthy()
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
    expect(payload.scaleSettings).toMatchObject({ ratio: null, overallPercent: 100 })
    expect(queryByText(/затронут работу других пользователей/)).toBeNull()
  })
})

describe('AxisSettingsPanel — валидация шкал', () => {
  it('применяет корректные смешанные оси (X linear min=0, Y log > 0)', () => {
    const onApply = vi.fn()
    const { getByText } = render(
      <AxisSettingsPanel chart={chart} axes={baseAxes} layerSettings={null} onApply={onApply} />,
    )
    fireEvent.click(getByText('Применить'))
    expect(onApply).toHaveBeenCalledTimes(1)
    const payload = onApply.mock.calls[0][0]
    expect(payload.axes.items.find(a => a.id === 'x')).toMatchObject({
      scale_type: 'linear', min: 0, max: 10,
    })
    expect(payload.axes.items.find(a => a.id === 'y').scale_type).toBe('log')
    expect(payload.axes.items.find(a => a.id === 'y').min).toBeGreaterThan(0)
  })

  it('переключение Q min=0 на лог показывает ошибку и не применяет, возврат на linear применяет', () => {
    const onApply = vi.fn()
    const { getByText, getAllByRole } = render(
      <AxisSettingsPanel chart={chart} axes={baseAxes} layerSettings={null} onApply={onApply} />,
    )
    fireEvent.click(getAllByRole('button', { name: 'Лог' })[0])
    fireEvent.click(getByText('Применить'))
    expect(onApply).not.toHaveBeenCalled()
    expect(getByText('Для логарифмической шкалы Q min должно быть больше 0')).toBeTruthy()

    fireEvent.click(getAllByRole('button', { name: 'Линейная' })[0])
    fireEvent.click(getByText('Применить'))
    expect(onApply).toHaveBeenCalledTimes(1)
    expect(onApply.mock.calls[0][0].axes.items.find(a => a.id === 'x')).toMatchObject({
      scale_type: 'linear', min: 0,
    })
  })

  it('при log-шкале Q min=0 показывает понятную ошибку и не применяет', () => {
    const onApply = vi.fn()
    const logAxes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'log', min: 1, max: 10 },
        { id: 'y', orientation: 'left', scale_type: 'log', min: 10, max: 100 },
      ],
    })
    const logChart = { ...chart, x_min: 1, x_max: 10, y_min: 10, y_max: 100, scale_type: 'log' }
    const { getByText, container } = render(
      <AxisSettingsPanel chart={logChart} axes={logAxes} layerSettings={null} onApply={onApply} />,
    )
    const inputs = container.querySelectorAll('input')
    fireEvent.change(inputs[0], { target: { value: '0' } })
    fireEvent.click(getByText('Применить'))
    expect(onApply).not.toHaveBeenCalled()
    expect(getByText('Для логарифмической шкалы Q min должно быть больше 0')).toBeTruthy()
  })

  it('не применяет дополнительную log-ось с min=0 и называет ось в ошибке', () => {
    const onApply = vi.fn()
    const { getByText, getByDisplayValue } = render(
      <AxisSettingsPanel chart={chart} axes={baseAxes} layerSettings={null} onApply={onApply} />,
    )
    fireEvent.click(getByText('+ Ось Y'))
    const row = getByDisplayValue('Доп. ось Y').closest('div.flex.flex-wrap')
    const axisId = row.querySelector('[data-axis-label-pos]').getAttribute('data-axis-label-pos')
    const minInput = row.querySelector(`[data-axis-min="${axisId}"]`)
    fireEvent.change(minInput, { target: { value: '0' } })
    fireEvent.click(getByText('Применить'))
    expect(onApply).not.toHaveBeenCalled()
    expect(getByText(/Ось «Доп\. ось Y»: для логарифмической шкалы min и max должны быть больше 0/)).toBeTruthy()
  })
})

describe('AxisSettingsPanel — единицы X и общий масштаб', () => {
  const importedAxesRaw = {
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
  }
  const importedChart = {
    id: 11, x_min: 0, x_max: 2.5, y_min: 0, y_max: 2000,
    scale_type: 'linear', scale_ratio: null,
    x_scale_factor: 1, display_factor_x: 1000,
    y_scale_factor: 1, display_factor_y: 1,
    x_label: 'Q, м³/ч', y_label: 'Pst, Па',
    xDomain: [0, 2500], yDomain: [0, 2000],
  }

  it('показывает границы в единицах отображения (м³/ч) и сохраняет отдельную ось y2', () => {
    const onApply = vi.fn()
    const importedAxes = normalizeAxes(importedAxesRaw)
    const { getByText, container } = render(
      <AxisSettingsPanel
        chart={importedChart} axes={importedAxes} layerSettings={null} onApply={onApply}
      />,
    )
    const inputs = container.querySelectorAll('input')
    expect(inputs[0].value).toBe('0')
    expect(inputs[1].value).toBe('2500')
    expect(inputs[2].value).toBe('0')
    expect(inputs[3].value).toBe('2000')
    expect(getByText('Q min, м³/ч')).toBeTruthy()
    expect(getByText('Q max, м³/ч')).toBeTruthy()

    fireEvent.click(getByText('Применить'))
    expect(onApply).toHaveBeenCalledTimes(1)
    const payload = onApply.mock.calls[0][0]
    expect(payload.x_min).toBe(0)
    expect(payload.x_max).toBe(2500)
    const xAxis = payload.axes.items.find(a => a.id === 'x')
    const y2 = payload.axes.items.find(a => a.id === 'y2')
    expect(xAxis).toMatchObject({ min: 0, max: 2500 })
    expect(y2).toMatchObject({ min: 0.22, max: 0.42 })
    expect(payload.axes.layer_axes.POWER.y_axis).toBe('y2')
  })

  it('кнопка «Вписать в экран» масштабирует поле в доступную область с сохранением X:Y', () => {
    const onApply = vi.fn()
    const { getByText } = render(
      <AxisSettingsPanel
        chart={chart} axes={baseAxes} layerSettings={null} onApply={onApply}
        plotScale={{ chartKey: 1, x: 60, y: 30, availW: 600, availH: 350 }}
      />,
    )
    fireEvent.click(getByText('Вписать в экран'))
    expect(onApply).toHaveBeenCalledTimes(1)
    const payload = onApply.mock.calls[0][0]
    const xAxis = payload.axes.items.find(a => a.id === 'x')
    const yAxis = payload.axes.items.find(a => a.id === 'y')
    // spans: x=10, y=log10(1000/60)≈1.22185; ratio=60/30=2
    expect(xAxis.px_per_unit / yAxis.px_per_unit).toBeCloseTo(2, 5)
    const fitY = Math.min(600 / (10 * 2), 350 / Math.log10(1000 / 60))
    expect(yAxis.px_per_unit).toBeCloseTo(fitY, 5)
    expect(xAxis.px_per_unit).toBeCloseTo(fitY * 2, 5)
  })

  it('позволяет настроить положение и сдвиг подписи оси', () => {
    const onApply = vi.fn()
    const { getByText, container } = render(
      <AxisSettingsPanel chart={chart} axes={baseAxes} layerSettings={null} onApply={onApply} />,
    )
    const posSelect = container.querySelector('[data-axis-label-pos="x"]')
    expect(posSelect.value).toBe('end')
    fireEvent.change(posSelect, { target: { value: 'middle' } })
    const offsetInput = container.querySelector('[data-axis-label-offset="x"]')
    fireEvent.change(offsetInput, { target: { value: '12' } })
    const labelMinInput = container.querySelector('[data-axis-tick-label-min="y"]')
    const labelMaxInput = container.querySelector('[data-axis-tick-label-max="y"]')
    fireEvent.change(labelMinInput, { target: { value: '0' } })
    fireEvent.change(labelMaxInput, { target: { value: '1000' } })
    fireEvent.click(getByText('Применить'))
    expect(onApply).toHaveBeenCalledTimes(1)
    const payload = onApply.mock.calls[0][0]
    const xAxis = payload.axes.items.find(a => a.id === 'x')
    const yAxis = payload.axes.items.find(a => a.id === 'y')
    expect(xAxis).toMatchObject({ label_pos: 'middle', label_offset: 12 })
    expect(yAxis).toMatchObject({ tick_label_min: 0, tick_label_max: 1000 })
  })

  it('поле «Общий масштаб, %» меняет общий размер, не меняя соотношение X:Y', () => {
    const onApply = vi.fn()
    const { getByText, getByPlaceholderText } = render(
      <AxisSettingsPanel
        chart={chart} axes={baseAxes} layerSettings={null} onApply={onApply}
        plotScale={{ chartKey: 1, x: 60, y: 30, availW: 600, availH: 350 }}
      />,
    )
    const overallInput = getByPlaceholderText('100')
    expect(Number(overallInput.value)).toBeCloseTo(100, 0)
    fireEvent.change(overallInput, { target: { value: '50' } })
    fireEvent.click(getByText('Применить'))
    expect(onApply).toHaveBeenCalledTimes(1)
    const payload = onApply.mock.calls[0][0]
    const xAxis = payload.axes.items.find(a => a.id === 'x')
    const yAxis = payload.axes.items.find(a => a.id === 'y')
    expect(yAxis.px_per_unit).toBeCloseTo(15, 5)
    expect(xAxis.px_per_unit).toBeCloseTo(30, 5)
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
