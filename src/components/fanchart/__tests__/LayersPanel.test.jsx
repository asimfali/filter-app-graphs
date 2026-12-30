import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import LayersPanel from '../LayersPanel'
import { defaultLayerSettings } from '../../../pages/fanchart/chartConfig'
import { resetRuntimeLayers, setRuntimeLayers } from '../../../pages/fanchart/layerRegistry'

afterEach(() => {
  resetRuntimeLayers()
})

describe('LayersPanel — видимость, блокировка и порядок слоёв', () => {
  it('показывает слои из настроек и меняет видимость/блокировку/порядок', () => {
    const onChange = vi.fn()
    render(
      <LayersPanel
        layerSettings={defaultLayerSettings()}
        activeLayer="POWER"
        curves={[{ id: 1, curve_type: 'POWER' }]}
        onChange={onChange}
        onSelectLayer={vi.fn()}
      />,
    )

    expect(screen.getByText(/Мощность Nu\(Q\)/)).toBeTruthy()
    expect(screen.getByText(/Давление Pv\(Q\)/)).toBeTruthy()

    // Видимость POWER: кнопка «Скрыть слой» → visible=false
    const hideButtons = screen.getAllByTitle('Скрыть слой')
    fireEvent.click(hideButtons[2])
    const hiddenPayload = onChange.mock.calls.at(-1)[0]
    expect(hiddenPayload.layers.POWER.visible).toBe(false)

    const lockButtons = screen.getAllByTitle('Заблокировать слой')
    fireEvent.click(lockButtons[2])
    expect(onChange.mock.calls.at(-1)[0].layers.POWER.locked).toBe(true)

    const downButtons = screen.getAllByTitle('Ниже')
    fireEvent.click(downButtons[2])
    const reordered = onChange.mock.calls.at(-1)[0]
    expect(reordered.order[3]).toBe('POWER')
    expect(reordered.order[2]).toBe('TIP_SPEED')
  })

  it('показывает только слои из справочника БД, даже если в layer_settings остались старые коды', () => {
    setRuntimeLayers([
      { id: 1, code: 'PRESSURE', name: 'Давление Pv(Q)', color: '#111827', sort_order: 0 },
      { id: 2, code: 'EFFICIENCY', name: 'КПД η(Q)', color: '#16a34a', sort_order: 1 },
      { id: 3, code: 'POWER', name: 'Мощность Nu(Q)', color: '#0072b6', sort_order: 2 },
    ])
    render(
      <LayersPanel
        layerSettings={defaultLayerSettings()}
        activeLayer="PRESSURE"
        curves={[]}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByText(/Давление Pv\(Q\)/)).toBeTruthy()
    expect(screen.getByText(/КПД η\(Q\)/)).toBeTruthy()
    expect(screen.getByText(/Мощность Nu\(Q\)/)).toBeTruthy()
    expect(screen.queryByText(/Окружная скорость/)).toBeNull()
    expect(screen.queryByText(/^Сеть/)).toBeNull()
  })
})
