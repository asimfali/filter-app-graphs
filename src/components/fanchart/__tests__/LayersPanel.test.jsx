import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import LayersPanel from '../LayersPanel'
import { defaultLayerSettings } from '../../../pages/fanchart/chartConfig'

describe('LayersPanel — настройки префикса, суффикса и толщины линий', () => {
  it('показывает и сохраняет префикс, суффикс и толщину слоя', () => {
    const onChange = vi.fn()
    render(
      <LayersPanel
        layerSettings={defaultLayerSettings()}
        activeLayer="POWER"
        curves={[]}
        onChange={onChange}
      />,
    )
    const prefixInputs = screen.getAllByTitle(/Префикс меток/)
    const suffixInputs = screen.getAllByTitle(/Суффикс\/единицы/)
    const widthInputs = screen.getAllByTitle(/Толщина линий слоя/)
    const fontInputs = screen.getAllByTitle(/Высота шрифта меток/)
    const labelWidthInputs = screen.getAllByTitle(/Толщина линий выносок/)
    const lineTypeSelects = screen.getAllByTitle('Тип линии слоя')

    // POWER — третий слой в порядке CURVE_TYPE_ORDER
    expect(prefixInputs[2].value).toBe('Nу=')
    expect(suffixInputs[2].value).toBe('кВт')
    expect(Number(widthInputs[2].value)).toBe(2.5)
    expect(lineTypeSelects[2].value).toBe('solid')
    expect(Number(fontInputs[2].value)).toBe(10)
    expect(Number(labelWidthInputs[2].value)).toBe(0.75)

    fireEvent.change(suffixInputs[2], { target: { value: ' Вт' } })
    expect(onChange).toHaveBeenCalled()
    const next = onChange.mock.calls.at(-1)[0]
    expect(next.layers.POWER.suffix).toBe(' Вт')

    fireEvent.change(widthInputs[2], { target: { value: '5' } })
    expect(onChange.mock.calls.at(-1)[0].layers.POWER.line_width).toBe(5)

    fireEvent.change(lineTypeSelects[2], { target: { value: 'dashed' } })
    expect(onChange.mock.calls.at(-1)[0].layers.POWER.line_type).toBe('dashed')

    fireEvent.change(fontInputs[2], { target: { value: '16' } })
    expect(onChange.mock.calls.at(-1)[0].layers.POWER.label_font_size).toBe(16)

    fireEvent.change(labelWidthInputs[2], { target: { value: '1.5' } })
    expect(onChange.mock.calls.at(-1)[0].layers.POWER.label_line_width).toBe(1.5)
  })
})
