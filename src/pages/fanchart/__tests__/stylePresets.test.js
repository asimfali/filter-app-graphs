import { describe, it, expect } from 'vitest'
import { defaultLayerSettings } from '../chartConfig'
import {
  applyStyleToAxes,
  applyStyleToLayers,
  defaultChartStyle,
  getStyleAnnotationConfig,
  getStyleChartHeight,
  mergeChartStyleOverrides,
  normalizeChartStyle,
  resolveChartThemeStyle,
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

describe('stylePresets — светлая/тёмная темы', () => {
  it('нормализует dark как отличия, мержит рекурсивно и идемпотентен', () => {
    const style = normalizeChartStyle({
      canvas: { background: '#F8FAFC', chart_height: 400 },
      grid: { color: '#d1d5db' },
      annotations: { label_background: '#ffffff', show_leader: true },
      efficiency_zone: { enabled: true, threshold: 0.8, fill: '#10B981', opacity: 0.2 },
      dark: {
        canvas: { background: '#0F172A' },
        grid: { color: '#334155' },
        annotations: { label_background: 'rgba(15,23,42,0.82)', show_leader: false },
        efficiency_zone: { opacity: 0.25 },
      },
    })
    expect(style.canvas.background).toBe('#F8FAFC')
    expect(style.canvas.chart_height).toBe(400)
    // В dark только отличия, без полной копии светлой темы.
    expect(style.dark).toEqual({
      canvas: { background: '#0F172A' },
      grid: { color: '#334155' },
      annotations: { label_background: 'rgba(15,23,42,0.82)', show_leader: false },
      efficiency_zone: { opacity: 0.25 },
    })
    // Повторная нормализация (сохранение/загрузка) ничего не теряет.
    expect(normalizeChartStyle(style)).toEqual(style)

    const dark = resolveChartThemeStyle(style, 'dark')
    expect(dark.canvas.background).toBe('#0F172A')
    expect(dark.canvas.chart_height).toBe(400)
    expect(dark.grid.color).toBe('#334155')
    expect(dark.annotations.label_background).toBe('rgba(15,23,42,0.82)')
    expect(dark.annotations.show_leader).toBe(false)
    // Незатронутые поля наследуются из светлой темы.
    expect(dark.annotations.show_annotations).toBe(true)
    expect(dark.efficiency_zone).toEqual({
      enabled: true, threshold: 0.8, fill: '#10B981', opacity: 0.25,
    })
    expect(dark.dark).toBeUndefined()

    const light = resolveChartThemeStyle(style, 'light')
    expect(light.canvas.background).toBe('#F8FAFC')
    expect(light.dark).toBeUndefined()
  })

  it('в dark массивы заменяются целиком, вложенные объекты мержатся по ключам', () => {
    const style = normalizeChartStyle({
      layers: {
        order: ['PRESSURE', 'POWER'],
        layers: { PRESSURE: { color: '#111111' } },
      },
      dark: {
        layers: {
          order: ['POWER', 'PRESSURE'],
          layers: { PRESSURE: { color: '#F8FAFC' } },
        },
      },
    })
    const dark = resolveChartThemeStyle(style, 'dark')
    expect(dark.layers.order.slice(0, 2)).toEqual(['POWER', 'PRESSURE'])
    // Массив сохранён в отличиях целиком, а не по индексам.
    expect(style.dark.layers.order).toEqual(dark.layers.order)
    expect(style.dark.layers.layers.PRESSURE).toEqual({ color: '#F8FAFC' })
    // Остальные слои и их поля не попали в dark и наследуются.
    expect(dark.layers.layers.EFFICIENCY.color).toBe(style.layers.layers.EFFICIENCY.color)
    expect(dark.layers.layers.PRESSURE.visible).toBe(style.layers.layers.PRESSURE.visible)

    expect(mergeChartStyleOverrides(
      { a: { b: 1, c: 2 }, arr: [1, 2] },
      { a: { b: 3 }, arr: [9] },
    )).toEqual({ a: { b: 3, c: 2 }, arr: [9] })
  })

  it('пустой или совпадающий со светлой темой dark не сохраняется', () => {
    expect(normalizeChartStyle({ dark: {} }).dark).toBeUndefined()
    expect(normalizeChartStyle({
      dark: { canvas: { background: '#ffffff' } },
    }).dark).toBeUndefined()
  })
})

describe('stylePresets — badge-подписи и зона КПД', () => {
  it('label_variant: badge по умолчанию для site, shelf для editor/print, явное значение уважается', () => {
    const style = normalizeChartStyle({})
    expect(style.annotations.label_variant).toBeUndefined()
    expect(getStyleAnnotationConfig(style, 'site').labelVariant).toBe('badge')
    expect(getStyleAnnotationConfig(style, 'editor').labelVariant).toBe('shelf')
    expect(getStyleAnnotationConfig(style, 'print').labelVariant).toBe('shelf')
    expect(getStyleAnnotationConfig(style).labelVariant).toBe('shelf')

    const explicit = normalizeChartStyle({ annotations: { label_variant: 'badge' } })
    expect(explicit.annotations.label_variant).toBe('badge')
    expect(getStyleAnnotationConfig(explicit, 'editor').labelVariant).toBe('badge')
    const shelfForSite = normalizeChartStyle({ annotations: { label_variant: 'shelf' } })
    expect(getStyleAnnotationConfig(shelfForSite, 'site').labelVariant).toBe('shelf')
    expect(normalizeChartStyle({
      annotations: { label_variant: 'unknown' },
    }).annotations.label_variant).toBeUndefined()
  })

  it('нормализует рамку и размытие badge и отдаёт их в getStyleAnnotationConfig', () => {
    const style = normalizeChartStyle({
      annotations: {
        label_variant: 'badge',
        label_border_color: '#38BDF8',
        label_border_width: 99,
        label_border_opacity: 2,
        label_backdrop_blur: -3,
        label_background: 'rgba(15,23,42,0.82)',
        label_background_opacity: 0.5,
      },
    })
    expect(style.annotations.label_border_color).toBe('#38BDF8')
    expect(style.annotations.label_border_width).toBe(10)
    expect(style.annotations.label_border_opacity).toBe(1)
    expect(style.annotations.label_backdrop_blur).toBe(0)
    const config = getStyleAnnotationConfig(style, 'site')
    expect(config.labelVariant).toBe('badge')
    expect(config.labelBorderColor).toBe('#38BDF8')
    expect(config.labelBorderWidth).toBe(10)
    expect(config.labelBorderOpacity).toBe(1)
    expect(config.labelBackdropBlur).toBe(0)
    expect(config.labelBackground).toBe('rgba(15,23,42,0.82)')
    expect(config.labelBackgroundOpacity).toBe(0.5)

    const defaults = getStyleAnnotationConfig(normalizeChartStyle({}), 'site')
    expect(defaults.labelBorderColor).toBe('')
    expect(defaults.labelBorderWidth).toBe(1)
    expect(defaults.labelBorderOpacity).toBe(0.35)
    expect(defaults.labelBackdropBlur).toBe(4)
  })

  it('efficiency_zone: дефолты, клампы и полигон не хранится в пресете', () => {
    const style = normalizeChartStyle({})
    expect(style.efficiency_zone).toEqual({
      enabled: true, threshold: 0.75, fill: '#10B981', opacity: 0.12,
    })
    const clamped = normalizeChartStyle({
      efficiency_zone: {
        enabled: false,
        threshold: 2,
        fill: '#34D399',
        opacity: -1,
        polygon: [[1, 2], [3, 4]],
      },
    })
    expect(clamped.efficiency_zone).toEqual({
      enabled: false, threshold: 1, fill: '#34D399', opacity: 0,
    })
    expect(clamped.efficiency_zone.polygon).toBeUndefined()
    expect(clamped.dark).toBeUndefined()
  })
})
