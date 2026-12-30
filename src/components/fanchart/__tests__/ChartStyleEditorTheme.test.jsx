import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import ChartStyleEditorModal from '../ChartStyleEditorModal'

function makeEditor() {
  return {
    stylePresets: [{
      id: 1,
      name: 'Сайт',
      code: 'site-style',
      purpose: 'site',
      settings: {
        canvas: { background: '#F8FAFC' },
        dark: { canvas: { background: '#0F172A' } },
      },
    }],
    stylePurposes: [{ id: 1, code: 'site', name: 'Сайт', sort_order: 0 }],
    selectedChart: { id: 10, style_links: { site: 1 } },
    axes: { items: [] },
    reloadStylePresets: vi.fn(),
    setChartStyleLink: vi.fn().mockResolvedValue({ ok: true }),
  }
}

describe('ChartStyleEditorModal — светлая/тёмная тема', () => {
  it('переключает эффективные значения, пишет правку в dark и отдаёт тему в предпросмотр', () => {
    const onPreviewStyle = vi.fn()
    const { getByText, container } = render(
      <ChartStyleEditorModal
        editor={makeEditor()}
        canWrite
        onClose={() => {}}
        onPreviewStyle={onPreviewStyle}
      />,
    )
    const lastPreview = () => onPreviewStyle.mock.calls.at(-1)[0]
    const hasInputValue = (value) => (
      [...container.querySelectorAll('input')].some(input => input.value === value)
    )

    // Светлая тема: фон из settings, site-дефолт подписи — badge.
    expect(lastPreview().canvas.background).toBe('#F8FAFC')
    expect(lastPreview().annotations.label_variant).toBe('badge')
    expect(hasInputValue('#F8FAFC')).toBe(true)

    // Тёмная: контрол показывает эффективное значение dark.
    fireEvent.click(getByText('Тёмная'))
    expect(lastPreview().canvas.background).toBe('#0F172A')
    const darkInput = [...container.querySelectorAll('input')]
      .find(input => input.value === '#0F172A')
    expect(darkInput).toBeTruthy()

    // Правка в тёмной теме создаёт отличие, а не меняет светлую.
    fireEvent.change(darkInput, { target: { value: '#111827' } })
    expect(lastPreview().canvas.background).toBe('#111827')
    expect(hasInputValue('#111827')).toBe(true)

    // Возврат к светлой: там по-прежнему исходный фон.
    fireEvent.click(getByText('Светлая'))
    expect(lastPreview().canvas.background).toBe('#F8FAFC')
    expect(hasInputValue('#F8FAFC')).toBe(true)

    // В тёмную возвращаемся — правка сохранена в draft.settings.dark.
    fireEvent.click(getByText('Тёмная'))
    expect(lastPreview().canvas.background).toBe('#111827')
    expect(hasInputValue('#111827')).toBe(true)
  })
})
