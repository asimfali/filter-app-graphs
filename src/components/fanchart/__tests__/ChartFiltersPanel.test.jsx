import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ChartFiltersPanel from '../ChartFiltersPanel'
import { mediaApi } from '../../../api/media'

vi.mock('../../../api/media', () => ({
  mediaApi: {
    getFilters: vi.fn(),
    getFormData: vi.fn(),
    createFilter: vi.fn(),
    getAxisValues: vi.fn(),
  },
}))

const filter1 = {
  id: 5,
  axis: { id: 1, name: 'Серия', code: 'TYPE' },
  values: [{ id: 10, value: 'ВКП' }],
  is_exclude: false,
  label: 'Серия ∈ [ВКП]',
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ChartFiltersPanel — теги графика', () => {
  it('показывает чипы и позволяет убрать фильтр', async () => {
    const onRemove = vi.fn().mockResolvedValue({ ok: true })
    render(
      <ChartFiltersPanel chartId={1} filters={[filter1]} canWrite onRemove={onRemove} />,
    )
    expect(screen.getByText('Серия: ВКП')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Серия: ВКП/ }))
    fireEvent.click(screen.getByTitle('Убрать фильтр у графика'))
    await waitFor(() => expect(onRemove).toHaveBeenCalledWith(5))
  })

  it('добавляет существующий тег через модалку и вызывает onAttach', async () => {
    mediaApi.getFilters.mockResolvedValue({ ok: true, data: { success: true, filters: [filter1] } })
    mediaApi.getFormData.mockResolvedValue({ ok: true, data: { axes: [] } })
    const onAttach = vi.fn().mockResolvedValue({ ok: true })
    render(<ChartFiltersPanel chartId={1} filters={[]} canWrite onAttach={onAttach} />)
    fireEvent.click(screen.getByRole('button', { name: /Фильтры не заданы/ }))
    fireEvent.click(screen.getByText('+ Добавить фильтр'))
    expect(await screen.findByText('Добавить фильтр графика')).toBeInTheDocument()
    const option = await screen.findByText('[ВКП]')
    fireEvent.click(option)
    await waitFor(() => expect(onAttach).toHaveBeenCalledWith(expect.objectContaining({ id: 5 })))
  })

  it('создаёт новый фильтр (ось → значения → исключение) и привязывает к графику', async () => {
    mediaApi.getFilters.mockResolvedValue({ ok: true, data: { success: true, filters: [] } })
    mediaApi.getFormData.mockResolvedValue({
      ok: true,
      data: {
        axes: [{
          id: 7, name: 'D/Dном', product_type: 'Вентиляторы',
          values: [{ id: 70, value: '1' }, { id: 71, value: '0,9' }],
        }],
      },
    })
    mediaApi.createFilter.mockResolvedValue({
      ok: true,
      data: {
        success: true,
        filter: {
          id: 9,
          axis: { id: 7, name: 'D/Dном', code: 'DD' },
          values: [{ id: 70, value: '1' }],
          is_exclude: true,
          label: 'D/Dном ≠ [1]',
        },
      },
    })
    const onAttach = vi.fn().mockResolvedValue({ ok: true })
    render(<ChartFiltersPanel chartId={1} filters={[]} canWrite onAttach={onAttach} />)
    fireEvent.click(screen.getByRole('button', { name: /Фильтры не заданы/ }))
    fireEvent.click(screen.getByText('+ Добавить фильтр'))
    fireEvent.click(await screen.findByText('+ Создать новый'))
    fireEvent.click(await screen.findByText('D/Dном'))
    fireEvent.click(await screen.findByText('1'))
    fireEvent.click(screen.getByLabelText(/Исключающий фильтр/))
    fireEvent.click(screen.getByText('Создать фильтр'))
    await waitFor(() => expect(mediaApi.createFilter).toHaveBeenCalledWith(7, [70], true))
    await waitFor(() => expect(onAttach).toHaveBeenCalledWith(expect.objectContaining({ id: 9 })))
  })

  it('для несохранённого графика показывает подсказку вместо добавления', () => {
    render(<ChartFiltersPanel chartId="new_1" filters={[]} canWrite />)
    fireEvent.click(screen.getByRole('button', { name: /Фильтры не заданы/ }))
    expect(screen.getByText('Сохраните график, чтобы привязать фильтры')).toBeInTheDocument()
    expect(screen.queryByText('+ Добавить фильтр')).not.toBeInTheDocument()
  })

  it('запускает автопривязку фильтров и показывает число добавленных', async () => {
    const onAutoBind = vi.fn().mockResolvedValue({
      ok: true,
      data: {
        changed: true, added: [filter1], matched: [{ axis: { id: 1, name: 'Серия' } }],
        filters: [filter1], skipped_reason: null,
      },
    })
    render(
      <ChartFiltersPanel chartId={1} filters={[]} canWrite onAutoBind={onAutoBind} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Фильтры не заданы/ }))
    fireEvent.click(screen.getByText('Подобрать автоматически'))
    await waitFor(() => expect(onAutoBind).toHaveBeenCalledWith({}))
    expect(await screen.findByText('Подобрано фильтров: 1')).toBeInTheDocument()
  })

  it('показывает причину пропуска автопривязки', async () => {
    const onAutoBind = vi.fn().mockResolvedValue({
      ok: true,
      data: {
        changed: false, added: [], matched: [], filters: [],
        skipped_reason: 'Серия «ВКРДУ» не найдена на оси «Серия»',
      },
    })
    render(
      <ChartFiltersPanel chartId={1} filters={[]} canWrite onAutoBind={onAutoBind} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Фильтры не заданы/ }))
    fireEvent.click(screen.getByText('Подобрать автоматически'))
    expect(await screen.findByText('Серия «ВКРДУ» не найдена на оси «Серия»')).toBeInTheDocument()
  })

  it('без onAutoBind не показывает кнопку автопривязки', () => {
    render(<ChartFiltersPanel chartId={1} filters={[]} canWrite />)
    fireEvent.click(screen.getByRole('button', { name: /Фильтры не заданы/ }))
    expect(screen.queryByText('Подобрать автоматически')).not.toBeInTheDocument()
  })

})
