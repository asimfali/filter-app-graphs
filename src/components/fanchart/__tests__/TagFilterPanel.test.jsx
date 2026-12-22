import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import TagFilterPanel from '../TagFilterPanel'

const axes = [
  {
    id: 1, name: 'Серия', code: 'TYPE',
    values: [{ id: 10, value: 'ВКК' }, { id: 11, value: 'ВКП' }],
  },
  {
    id: 2, name: 'D/Dном', code: 'DD',
    values: [{ id: 20, value: '1' }],
  },
]

describe('TagFilterPanel — чипы фильтра по осям', () => {
  it('показывает оси и значения, переключает выбор и сбрасывает', () => {
    const onChange = vi.fn()
    render(
      <TagFilterPanel axes={axes} selectedValueIds={[10]} onChange={onChange} title="Фильтр графиков" />,
    )
    expect(screen.getByText('Фильтр графиков')).toBeInTheDocument()
    expect(screen.getByText('Серия')).toBeInTheDocument()
    expect(screen.getByText('D/Dном')).toBeInTheDocument()
    const chip = screen.getByRole('button', { name: 'ВКП' })
    expect(chip).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(chip)
    expect(onChange).toHaveBeenCalledWith([10, 11])

    fireEvent.click(screen.getByRole('button', { name: 'ВКК' }))
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('сбрасывает все выбранные значения', () => {
    const onChange = vi.fn()
    render(
      <TagFilterPanel axes={axes} selectedValueIds={[10, 20]} onChange={onChange} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить (2)' }))
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('пустой список осей ничего не рендерит', () => {
    const { container } = render(<TagFilterPanel axes={[]} selectedValueIds={[]} onChange={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
