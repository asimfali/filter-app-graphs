import { describe, it, expect, afterEach } from 'vitest'
import {
  applyLayerRegistryToLayers,
  getLayerLabel,
  getLayerOrder,
  resetRuntimeLayers,
  setRuntimeLayers,
} from '../layerRegistry'
import { defaultLayerSettings, normalizeAxes, normalizeLayerSettings } from '../chartConfig'
import { normalizeChartStyle } from '../stylePresets'

const CUSTOM_LAYERS = [
  {
    id: 1, code: 'PRESSURE', name: 'Давление (БД)', color: '#000001', opacity: 0.9,
    prefix: 'p=', suffix: 'Па', line_width: 4, line_type: 'dashed',
    label_font_size: 14, label_line_width: 1.5, sort_order: 0, is_system: true,
  },
  {
    id: 6, code: 'NOISE', name: 'Шум', color: '#ff00aa', opacity: 0.5,
    prefix: 'L=', suffix: 'дБ', line_width: 1, line_type: 'dotted',
    label_font_size: 9, label_line_width: 0.5, sort_order: 1, is_system: false,
  },
]

afterEach(() => {
  resetRuntimeLayers()
})

describe('layerRegistry — слои из БД', () => {
  it('до загрузки БД используется встроенный fallback из 5 слоёв', () => {
    expect(getLayerOrder()).toEqual(['PRESSURE', 'EFFICIENCY', 'POWER', 'TIP_SPEED', 'NETWORK'])
    expect(getLayerLabel('PRESSURE')).toBe('Давление Pv(Q)')
  })

  it('setRuntimeLayers подменяет справочник, имена и дефолты', () => {
    setRuntimeLayers(CUSTOM_LAYERS)
    expect(getLayerOrder()).toEqual(['PRESSURE', 'NOISE'])
    expect(getLayerLabel('NOISE')).toBe('Шум')
    const defaults = defaultLayerSettings()
    expect(defaults.order).toEqual(['PRESSURE', 'NOISE'])
    expect(defaults.layers.NOISE).toMatchObject({
      color: '#ff00aa',
      opacity: 0.5,
      prefix: 'L=',
      suffix: 'дБ',
      line_width: 1,
      line_type: 'dotted',
      label_font_size: 9,
    })
  })

  it('после загрузки БД глобальные настройки слоя перекрывают значения графика, сохраняя visible/locked/order', () => {
    setRuntimeLayers(CUSTOM_LAYERS)
    const base = {
      order: ['POWER', 'PRESSURE'],
      layers: {
        PRESSURE: {
          visible: false, locked: true, color: '#111111', prefix: 'old=',
          line_width: 2, line_type: 'solid', opacity: 1, label_font_size: 10, label_line_width: 0.75,
        },
        POWER: {
          visible: true, locked: false, color: '#222222',
          line_width: 2, line_type: 'solid', opacity: 1, label_font_size: 10, label_line_width: 0.75,
        },
      },
    }
    const merged = applyLayerRegistryToLayers(base)
    // POWER удалён из БД (нет в справочнике) — слой не показывается
    expect(merged.order).toEqual(['PRESSURE', 'NOISE'])
    expect(merged.layers.PRESSURE).toMatchObject({
      visible: false,
      locked: true,
      color: '#000001',
      prefix: 'p=',
      line_width: 4,
      line_type: 'dashed',
      label_font_size: 14,
    })
    expect(merged.layers.POWER).toBeUndefined()
    expect(merged.layers.NOISE.color).toBe('#ff00aa')
  })

  it('до загрузки БД значения layerSettings графика не перетираются fallback-дефолтами', () => {
    const base = defaultLayerSettings()
    base.layers.POWER.line_width = 9
    base.layers.POWER.color = '#123456'
    const merged = applyLayerRegistryToLayers(base)
    expect(merged.layers.POWER.line_width).toBe(9)
    expect(merged.layers.POWER.color).toBe('#123456')
  })

  it('normalizeLayerSettings и normalizeAxes подхватывают новые и неизвестные коды слоёв', () => {
    setRuntimeLayers(CUSTOM_LAYERS)
    const normalized = normalizeLayerSettings({
      order: ['PRESSURE', 'LEGACY'],
      layers: { LEGACY: { color: '#777777', line_width: 3 } },
    })
    // После загрузки БД неизвестные/удалённые коды отфильтровываются
    expect(normalized.order).toEqual(['PRESSURE', 'NOISE'])
    expect(normalized.layers.NOISE.prefix).toBe('L=')
    expect(normalized.layers.LEGACY).toBeUndefined()

    const axes = normalizeAxes({
      items: [
        { id: 'x', orientation: 'bottom', min: 0, max: 10 },
        { id: 'y', orientation: 'left', min: 0, max: 100 },
      ],
      layer_axes: { NOISE: { x_axis: 'x', y_axis: 'y' } },
    })
    expect(axes.layer_axes.NOISE).toEqual({ x_axis: 'x', y_axis: 'y' })
    expect(axes.layer_axes.PRESSURE).toEqual({ x_axis: 'x', y_axis: 'y' })
  })

  it('normalizeChartStyle добавляет в стиль новые слои из справочника', () => {
    setRuntimeLayers(CUSTOM_LAYERS)
    const style = normalizeChartStyle({ layers: { order: ['NOISE'], layers: { NOISE: { color: '#00ff00' } } } })
    expect(style.layers.order[0]).toBe('NOISE')
    expect(style.layers.layers.NOISE).toMatchObject({ color: '#00ff00', line_width: 1 })
    expect(style.layers.layers.PRESSURE).toMatchObject({ color: '#000001', line_width: 4, line_type: 'dashed' })
  })
})
