import { describe, it, expect } from 'vitest'
import { defaultLayerSettings } from '../chartConfig'
import {
  applyStyleToAxes,
  applyStyleToLayers,
  defaultChartStyle,
  getStyleAnnotationConfig,
  getStyleChartHeight,
  normalizeChartStyle,
  resolveStyleForPurpose,
  styleToAxesStyle,
} from '../stylePresets'

describe('stylePresets — нормализация и применение', () => {
  it('дефолтный стиль v1 заполнен и стабилен', () => {
    const style = normalizeChartStyle({})
    expect(style.version).toBe(1)
    expect(style.canvas.chart_height).toBe(0)
    expect(style.typography.font_family).toContain('GOST')
    expect(style.axes.show_arrows).toBe(true)
    expect(style.layers.order.length).toBe(5)
    expect(style.annotations.show_annotations).toBe(true)
    expect(style.export.dpi).toBe(300)
    expect(normalizeChartStyle(style)).toEqual(style)
  })

  it('клампит числа, сохраняет произвольный шрифт и флаги скрытия', () => {
    const style = normalizeChartStyle({
      typography: { font_family: 'Arial, sans-serif', axis_label_size: 200 },
      axes: { show_arrows: false, arrow_length: 999, line_width: 0 },
      annotations: { show_annotations: false, show_leader_point: true, leader_point: { shape: 'diamond', size: 5 } },
      layers: { layers: { PRESSURE: { line_type: 'dotted', line_width: 50 } } },
      unknown_section: { keep: true },
    })
    expect(style.typography.font_family).toBe('Arial, sans-serif')
    expect(style.typography.axis_label_size).toBe(72)
    expect(style.axes.show_arrows).toBe(false)
    expect(style.axes.arrow_length).toBe(40)
    expect(style.axes.line_width).toBe(0.2)
    expect(style.annotations.show_annotations).toBe(false)
    expect(style.annotations.leader_point.shape).toBe('diamond')
    expect(style.layers.layers.PRESSURE.line_type).toBe('dotted')
    expect(style.layers.layers.PRESSURE.line_width).toBe(24)
    expect(style.unknown_section).toEqual({ keep: true })
  })

  it('резолвит стиль по назначению с fallback на universal', () => {
    const presets = [
      { id: 1, name: 'Универсальный', settings: { canvas: { chart_height: 400 } } },
      { id: 2, name: 'Печать', settings: { canvas: { chart_height: 700 } } },
    ]
    const editor = resolveStyleForPurpose(presets, { editor: 2, universal: 1 }, 'editor')
    expect(editor.preset.id).toBe(2)
    expect(getStyleChartHeight(editor.style)).toBe(700)

    const print = resolveStyleForPurpose(presets, { universal: 1 }, 'print')
    expect(print.preset.id).toBe(1)

    expect(resolveStyleForPurpose(presets, {}, 'site')).toBeNull()
    expect(resolveStyleForPurpose(presets, { site: 999 }, 'site')).toBeNull()
  })

  it('маппит settings в axes.style и перекрывает только стиль', () => {
    const style = normalizeChartStyle({
      typography: { font_family: 'Arial', axis_label_size: 15, tick_font_size: 11 },
      axes: {
        line_width: 2, arrow_length: 12, arrow_width: 9,
        show_arrows: false, tick_size: 6, tick_width: 3,
        color: '#000000',
      },
      grid: { major_width: 1.5, minor_width: 0.7, color: '#cccccc', line_type: 'solid' },
    })
    const mapped = styleToAxesStyle(style)
    expect(mapped.axis_line_width).toBe(2)
    expect(mapped.axis_arrow_length).toBe(12)
    expect(mapped.axis_show_arrows).toBe(false)
    expect(mapped.axis_tick_size).toBe(6)
    expect(mapped.axis_label_font_size).toBe(15)
    expect(mapped.font_family).toBe('Arial')
    expect(mapped.grid_major_width).toBe(1.5)
    expect(mapped.grid_major_color).toBe('#cccccc')
    expect(mapped.grid_major_line_type).toBe('solid')

    const axes = {
      primary_x: 'x',
      primary_y: 'y',
      items: [{ id: 'x', min: 0, max: 10 }, { id: 'y', min: 0, max: 100 }],
      style: { axis_line_width: 9, grid_major_width: 9, old_key: 'keep' },
    }
    const styled = applyStyleToAxes(axes, style)
    expect(styled.items).toEqual(axes.items)
    expect(styled.style.axis_line_width).toBe(2)
    expect(styled.style.grid_major_width).toBe(1.5)
    expect(styled.style.old_key).toBe('keep')
  })

  it('накладывает слои стиля, сохраняя prefix/suffix графика', () => {
    const base = defaultLayerSettings()
    base.layers.PRESSURE.prefix = 'n='
    base.layers.PRESSURE.suffix = 'об/мин'
    base.layers.PRESSURE.color = '#111111'
    const style = normalizeChartStyle({
      layers: {
        order: ['POWER', 'PRESSURE'],
        layers: {
          PRESSURE: { color: '#0000ff', line_type: 'dashed', line_width: 4, visible: false },
        },
      },
    })
    const merged = applyStyleToLayers(base, style)
    expect(merged.order[0]).toBe('POWER')
    expect(merged.layers.PRESSURE.color).toBe('#0000ff')
    expect(merged.layers.PRESSURE.line_type).toBe('dashed')
    expect(merged.layers.PRESSURE.line_width).toBe(4)
    expect(merged.layers.PRESSURE.visible).toBe(false)
    expect(merged.layers.PRESSURE.prefix).toBe('n=')
    expect(merged.layers.PRESSURE.suffix).toBe('об/мин')
    // Слои, которых нет в пресете, сохраняют вид графика
    expect(merged.layers.EFFICIENCY.color).toBe(base.layers.EFFICIENCY.color)
  })

  it('подписи осей: только отдельные настройки для каждой оси (per_axis)', () => {
    const style = normalizeChartStyle({
      axes: {
        // старые глобальные ключи игнорируются
        label_distance: 40,
        sublabel_distance: 25,
        hide_ticks_under_label: true,
        hide_ticks_under_sublabel: true,
        per_axis: {
          y: {
            label_distance: 65,
            sublabel_distance: 30,
            hide_ticks_under_label: false,
            hide_ticks_under_sublabel: true,
            label_rotation: 0,
            label_offset_x: -12,
            label_offset_y: 8,
          },
          x: { label_distance: 20 },
        },
      },
    })
    expect(style.axes.label_distance).toBeUndefined()
    expect(style.axes.hide_ticks_under_label).toBeUndefined()
    expect(style.axes.per_axis).toEqual({
      y: {
        label_distance: 65,
        sublabel_distance: 30,
        hide_ticks_under_label: false,
        hide_ticks_under_sublabel: true,
        label_rotation: 0,
        label_offset_x: -12,
        label_offset_y: 8,
      },
      x: { label_distance: 20 },
    })
    const mapped = styleToAxesStyle(style)
    expect(mapped.axis_label_distance).toBeUndefined()
    expect(mapped.axis_sublabel_distance).toBeUndefined()
    expect(mapped.hide_ticks_under_axis_label).toBeUndefined()
    expect(mapped.axis_label_overrides).toEqual({
      y: {
        label_distance: 65,
        sublabel_distance: 30,
        hide_ticks_under_label: false,
        hide_ticks_under_sublabel: true,
        label_rotation: 0,
        label_offset_x: -12,
        label_offset_y: 8,
      },
      x: { label_distance: 20 },
    })

    const axes = { primary_x: 'x', primary_y: 'y', items: [], style: {} }
    const styled = applyStyleToAxes(axes, style)
    expect(styled.style.axis_label_distance).toBeUndefined()
    expect(styled.style.axis_label_overrides.y.sublabel_distance).toBe(30)
    expect(styled.style.axis_label_overrides.x.label_distance).toBe(20)
  })

  it('настройки выносок умеют скрывать выноски и точки', () => {
    const style = normalizeChartStyle({
      annotations: {
        show_annotations: false,
        show_curve_labels: false,
        show_leader: false,
        show_leader_point: true,
        leader_point: { size: 4, shape: 'square', color: '#ff0000' },
      },
    })
    const config = getStyleAnnotationConfig(style)
    expect(config.showAnnotations).toBe(false)
    expect(config.showCurveLabels).toBe(false)
    expect(config.showLeader).toBe(false)
    expect(config.showLeaderPoint).toBe(true)
    expect(config.leaderPoint).toEqual({ size: 4, color: '#ff0000', shape: 'square' })
    expect(getStyleAnnotationConfig(null)).toBeNull()
  })

  it('defaultChartStyle не мутирует между вызовами', () => {
    const a = defaultChartStyle()
    a.layers.layers.PRESSURE.color = '#abcdef'
    const b = defaultChartStyle()
    expect(b.layers.layers.PRESSURE.color).not.toBe('#abcdef')
  })
})
