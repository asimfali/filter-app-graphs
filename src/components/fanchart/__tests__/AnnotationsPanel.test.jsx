import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import AnnotationsPanel from '../AnnotationsPanel'

describe('AnnotationsPanel — позиция выноски', () => {
  it('позволяет задать координаты выноски вручную', () => {
    const onUpdate = vi.fn()
    render(
      <AnnotationsPanel
        annotations={[{
          id: 'a1', text: 'n=2750', curve_id: 10, color: '#111827',
          label: { x: 4, y: 20 }, show_leader: true,
        }]}
        curves={[{ id: 10, label: 'n=2750' }]}
        onUpdate={onUpdate}
      />,
    )
    const xInput = document.querySelector('[data-annotation-x="true"]')
    const yInput = document.querySelector('[data-annotation-y="true"]')
    const fontInput = document.querySelector('[data-annotation-font-size="true"]')
    expect(xInput).toBeTruthy()
    expect(yInput).toBeTruthy()
    expect(fontInput).toBeTruthy()
    fireEvent.change(xInput, { target: { value: '5.5' } })
    expect(onUpdate).toHaveBeenCalledWith('a1', { label: { x: 5.5, y: 20 } })
    fireEvent.change(xInput, { target: { value: '0,1' } })
    expect(onUpdate).toHaveBeenCalledWith('a1', { label: { x: 0.1, y: 20 } })
    fireEvent.change(yInput, { target: { value: '30' } })
    expect(onUpdate).toHaveBeenCalledWith('a1', { label: { x: 4, y: 30 } })
    fireEvent.change(fontInput, { target: { value: '16' } })
    expect(onUpdate).toHaveBeenCalledWith('a1', { font_size: 16 })
    fireEvent.change(fontInput, { target: { value: '100' } })
    fireEvent.blur(fontInput, { target: { value: '100' } })
    expect(onUpdate).toHaveBeenCalledWith('a1', { font_size: 48 })
  })

  it('не показывает служебные записи позиций меток кривых', () => {
    render(
      <AnnotationsPanel
        annotations={[
          {
            id: 'lp1', kind: 'curve_label', curve_id: 10,
            anchor: { x: 1, y: 2 }, label: { x: 1, y: 2 },
            text: '', show_leader: false,
          },
          {
            id: 'a1', text: 'Видимая выноска', curve_id: 10,
            anchor: { x: 1, y: 2 }, label: { x: 3, y: 4 },
            show_leader: true,
          },
        ]}
        curves={[{ id: 10, label: 'n=2750' }]}
        onUpdate={vi.fn()}
      />,
    )
    expect(screen.getByText('Выноски (1)')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Видимая выноска')).toBeInTheDocument()
  })
})
