import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import TracingPanel from '../TracingPanel'

function renderPanel(overrides = {}) {
  const props = {
    image: '/media/bg.png',
    calibration: { version: 1 },
    traceMode: false,
    setTraceMode: vi.fn(),
    anchors: [],
    setAnchors: vi.fn(),
    preview: null,
    setPreview: vi.fn(),
    batchMode: false,
    setBatchMode: vi.fn(),
    batchAnchors: [],
    setBatchAnchors: vi.fn(),
    batchPreview: [],
    setBatchPreview: vi.fn(),
    activeCurveId: null,
    activeCurveLabel: null,
    activeLayerType: 'POWER',
    onSelectLayer: vi.fn(),
    axes: null,
    onApplyPoints: vi.fn(),
    onApplyBatchPoints: vi.fn(),
    onFinish: vi.fn(),
    ...overrides,
  }
  return { ...render(<TracingPanel {...props} />), props }
}

describe('TracingPanel — пакетная трассировка', () => {
  it('показывает отдельную кнопку пакетного режима и включает его', () => {
    const { getByText, props } = renderPanel()
    expect(getByText('Трассировка')).toBeInTheDocument()
    fireEvent.click(getByText('Пакетная трассировка'))
    expect(props.setBatchMode).toHaveBeenCalledWith(true)
    expect(props.setTraceMode).toHaveBeenCalledWith(true)
  })

  it('в пакетном режиме считает пары и применяет найденные пути в выбранный слой', () => {
    const batchPreview = [
      { points: [{ x: 1, y: 2 }, { x: 2, y: 3 }], error: null },
      { points: [], error: 'Не удалось построить путь по подложке' },
    ]
    const { getByText, container, props } = renderPanel({
      traceMode: true,
      batchMode: true,
      batchAnchors: [
        { x: 1, y: 2 }, { x: 2, y: 3 },
        { x: 3, y: 4 }, { x: 4, y: 5 },
      ],
      batchPreview,
      activeLayerType: 'POWER',
    })
    expect(container.textContent).toContain('кривых: 2')
    expect(container.textContent).toContain('точек: 4')
    expect(container.textContent).toContain('Кривая 2: Не удалось построить путь по подложке')
    fireEvent.click(getByText(/^Применить/))
    expect(props.onApplyBatchPoints).toHaveBeenCalledWith(batchPreview, { curveType: 'POWER' })
    expect(props.setBatchAnchors).toHaveBeenCalledWith([])
    expect(props.setBatchPreview).toHaveBeenCalledWith([])
  })

  it('не даёт запустить поиск при неполной последней паре', () => {
    const { getByText, container } = renderPanel({
      traceMode: true,
      batchMode: true,
      batchAnchors: [{ x: 1, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 4 }],
    })
    expect(container.textContent).toContain('нужна конечная точка')
    const findButton = getByText('Найти путь').closest('button')
    expect(findButton).toBeDisabled()
  })
})
