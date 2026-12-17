import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import CurveNameModal from '../CurveNameModal'

describe('CurveNameModal', () => {
  it('показывает имя копии, сохраняет новое по Enter и закрывается', () => {
    const onSave = vi.fn()
    const onClose = vi.fn()
    render(
      <CurveNameModal
        initialName="n=100"
        onSave={onSave}
        onClose={onClose}
      />,
    )
    const input = screen.getByDisplayValue('n=100')
    fireEvent.change(input, { target: { value: 'n=200' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSave).toHaveBeenCalledWith('n=200')
    expect(onClose).toHaveBeenCalled()
  })

  it('Escape закрывает без сохранения, пустое имя не сохраняется', () => {
    const onSave = vi.fn()
    const onClose = vi.fn()
    render(
      <CurveNameModal
        initialName="n=100"
        onSave={onSave}
        onClose={onClose}
      />,
    )
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSave).not.toHaveBeenCalled()

    fireEvent.change(screen.getByDisplayValue('n=100'), { target: { value: '   ' } })
    const saveButton = screen.getByText('Сохранить')
    expect(saveButton).toBeDisabled()
  })
})
