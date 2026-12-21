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

  it('запускает автораскладку по кнопке, меняет область и сбрасывает ручную привязку', () => {
    const onAutoLayout = vi.fn()
    const onLayoutAll = vi.fn()
    const onSetManual = vi.fn()
    const onResetManual = vi.fn()
    const onLayoutScopeChange = vi.fn()
    render(
      <AnnotationsPanel
        annotations={[
          {
            id: 'a1', text: 'Авто', curve_id: 10,
            anchor: { x: 1, y: 2 }, label: { x: 3, y: 4 },
            show_leader: true, manual: false,
          },
          {
            id: 'a2', text: 'Ручная', curve_id: 10, point_index: 0,
            anchor: { x: 1, y: 2 }, label: { x: 5, y: 6 },
            show_leader: true, manual: true,
          },
        ]}
        curves={[{ id: 10, label: 'n=2750' }]}
        onUpdate={vi.fn()}
        onAutoLayout={onAutoLayout}
        layoutScope="active"
        onLayoutScopeChange={onLayoutScopeChange}
        onLayoutAll={onLayoutAll}
        onSetManual={onSetManual}
        onResetManual={onResetManual}
        hasManual
      />,
    )
    fireEvent.click(document.querySelector('[data-auto-layout="true"]'))
    expect(onAutoLayout).toHaveBeenCalledWith('active')
    fireEvent.change(document.querySelector('[data-layout-scope="true"]'), { target: { value: 'all' } })
    expect(onLayoutScopeChange).toHaveBeenCalledWith('all')
    fireEvent.click(document.querySelector('[data-layout-all="true"]'))
    expect(onLayoutAll).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[data-annotation-manual-state="manual"]')).toBeTruthy()
    expect(document.querySelector('[data-annotation-manual-state="auto"]')).toBeTruthy()
    fireEvent.click(document.querySelector('[data-annotation-manual-reset="true"]'))
    expect(onSetManual).toHaveBeenCalledWith('a2', false)
    fireEvent.click(document.querySelector('[data-reset-manual="true"]'))
    expect(onResetManual).toHaveBeenCalledTimes(1)
  })

  it('кнопка сброса ручных правок недоступна, когда ручных правок нет', () => {
    render(
      <AnnotationsPanel
        annotations={[{
          id: 'a1', text: 'Авто', curve_id: 10,
          anchor: { x: 1, y: 2 }, label: { x: 3, y: 4 },
          show_leader: true, manual: false,
        }]}
        curves={[{ id: 10, label: 'n=2750' }]}
        onUpdate={vi.fn()}
        onAutoLayout={vi.fn()}
        onResetManual={vi.fn()}
        hasManual={false}
      />,
    )
    expect(document.querySelector('[data-reset-manual="true"]')).toBeDisabled()
  })

  it('блокирует кнопку раскладки, когда раскладывать нечего', () => {
    render(
      <AnnotationsPanel
        annotations={[]}
        curves={[]}
        onUpdate={vi.fn()}
        onAutoLayout={vi.fn()}
        layoutDisabled
      />,
    )
    expect(document.querySelector('[data-auto-layout="true"]')).toBeDisabled()
  })
})
