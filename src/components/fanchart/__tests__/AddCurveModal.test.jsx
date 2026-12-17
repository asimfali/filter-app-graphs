import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import AddCurveModal from '../AddCurveModal'

describe('AddCurveModal — префикс метки по слою', () => {
  it('для давления поле начинается с n=, для мощности переключается на Nу=', () => {
    const onAdd = vi.fn()
    render(
      <AddCurveModal
        defaultCurveType="PRESSURE"
        onAdd={onAdd}
        onClose={vi.fn()}
      />,
    )
    const select = screen.getAllByRole('combobox')[0]
    let labelInput = screen.getByPlaceholderText('n=2750 об/мин')
    expect(labelInput.value).toBe('n=')

    fireEvent.change(select, { target: { value: 'POWER' } })
    labelInput = screen.getByPlaceholderText('Nу=0,55 кВт')
    expect(labelInput.value).toBe('Nу=')

    fireEvent.change(labelInput, { target: { value: '2900' } })
    fireEvent.keyDown(labelInput, { key: 'Enter' })
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({
      curve_type: 'POWER',
      label: 'Nу=2900 кВт',
    }))
  })

  it('Enter добавляет кривую с применённым префиксом', () => {
    const onAdd = vi.fn()
    render(
      <AddCurveModal
        defaultCurveType="POWER"
        onAdd={onAdd}
        onClose={vi.fn()}
      />,
    )
    const labelInput = screen.getByPlaceholderText('Nу=0,55 кВт')
    fireEvent.change(labelInput, { target: { value: '0,55 кВт' } })
    fireEvent.keyDown(labelInput, { key: 'Enter' })
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({
      curve_type: 'POWER',
      label: 'Nу=0,55 кВт',
    }))
  })
})
