import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import CalibrationModal from '../CalibrationModal'
import { defaultPrimaryAxes, normalizeCalibration } from '../../../pages/fanchart/chartConfig'

vi.mock('../../../pages/fanchart/imageTracing', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    loadImagePixels: vi.fn().mockResolvedValue(null),
  }
})

describe('CalibrationModal — ручная шкала', () => {
  it('включает режим «Ручная» и применяет min/шаг/max', () => {
    const calibration = normalizeCalibration({
      version: 2,
      image_width: 100,
      image_height: 100,
      plot_px: { left: 10, right: 90, top: 10, bottom: 90 },
      x: { scale_type: 'linear', lower_value: 0, next_value: 10, next_px: 50 },
      y: { scale_type: 'log', lower_value: 80, next_value: 100, next_px: 45 },
    })
    const onApply = vi.fn()
    const { getAllByText, getByLabelText, getByText } = render(
      <CalibrationModal
        imageUrl="/media/bg.png"
        calibration={calibration}
        axes={defaultPrimaryAxes()}
        onApply={onApply}
        onClose={vi.fn()}
      />,
    )
    fireEvent.click(getAllByText('Ручная')[1])
    expect(getByText(/Ручная шкала:/)).toBeTruthy()
    expect(getByLabelText('Минимум').value).toBe('80')
    expect(getByLabelText('Шаг (×)').value).toBeCloseTo(1.25)
    const maxInput = getByLabelText('Максимум')
    const maxVal = Number(maxInput.value)
    expect(maxVal).toBeGreaterThan(80)
    fireEvent.change(maxInput, { target: { value: '200' } })
    fireEvent.click(getByText('Применить'))
    expect(onApply).toHaveBeenCalledTimes(1)
    const normalized = onApply.mock.calls[0][0]
    expect(normalized.y.manual).toBe(true)
    expect(normalized.y.scale_type).toBe('log')
    expect(normalized.y.lower_value).toBe(80)
    expect(normalized.y.upper_value).toBe(200)
    expect(normalized.y.step_value).toBeCloseTo(1.25)
  })
})
