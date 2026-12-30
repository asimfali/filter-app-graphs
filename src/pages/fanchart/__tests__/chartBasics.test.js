import { describe, it, expect } from 'vitest'
import {
  createDefaultCalibration,
  defaultLayerSettings,
  defaultPrimaryAxes,
  ensureCurveLabel,
  ensureCurvePrefix,
  formatCurveLabel,
  getCurveLabelPlaceholder,
  getLayerLabelFontSize,
  getLayerLabelLineWidth,
  getLayerLineWidth,
  getLayerPrefix,
  getLayerSuffix,
  normalizeAnnotations,
  normalizeAxes,
  normalizeCalibration,
  getLayerLineType,
  getLineTypeDasharray,
  normalizeLayerSettings,
} from '../chartConfig'
import {
  buildScale,
  calibrationAspectRatio,
  calibrationImageTransform,
  createViewScales,
  dataToPixel,
  generateAxisTicks,
  generateManualStepTicks,
  getLayerAxes,
  getPrimaryAxes,
  imagePixelToLayerData,
  panView,
  pixelToData,
  resolveAnnotationAnchor,
  splitAxisGridTicks,
  splitGridTicks,
  zoomAtPoint,
} from '../chartMath'

describe('chartConfig — нормализация', () => {
  it('старый график без axes получает дефолтные X/Y оси из scale_type и границ', () => {
    const axes = normalizeAxes(null, {
      xDomain: [0.3, 2], yDomain: [60, 1000], scaleType: 'linear',
      xLabel: 'Q', yLabel: 'Pv',
    })
    const { xAxis, yAxis } = getPrimaryAxes(axes)
    expect(xAxis).toMatchObject({ min: 0.3, max: 2, scale_type: 'linear', label: 'Q' })
    expect(yAxis).toMatchObject({ min: 60, max: 1000, scale_type: 'linear', label: 'Pv' })
    expect(axes.layer_axes.PRESSURE).toEqual({ x_axis: 'x', y_axis: 'y' })
    expect(axes.style).toEqual({
      axis_line_width: 1, grid_major_width: 1, grid_minor_width: 0.5,
      axis_arrow_length: 8, axis_arrow_width: 7,
      axis_label_font_size: 12, axis_tick_font_size: 10,
      axis_show_arrows: true, axis_tick_size: 4, axis_tick_width: 1,
      axis_color: '', axis_label_color: '', axis_tick_color: '',
      grid_major_color: '#d1d5db', grid_minor_color: '#e5e7eb',
      grid_opacity: 1, grid_major_line_type: 'dashed',
      grid_minor_line_type: 'dashed', font_family: '',
      axis_label_distance: null, axis_sublabel_distance: null,
      hide_ticks_under_axis_label: false, hide_ticks_under_axis_sublabel: false,
      axis_label_overrides: {},
      axis_spacing_x: 44, axis_spacing_y: 52,
      axis_show_minor_ticks: true, axis_minor_tick_size: 2, grid_show_minor: true,
    })
    const styled = normalizeAxes({
      ...axes,
      style: { axis_line_width: 2, grid_major_width: 1.5, axis_arrow_length: 12, axis_tick_font_size: 14 },
    })
    expect(styled.style).toMatchObject({
      axis_line_width: 2, grid_major_width: 1.5, grid_minor_width: 0.5,
      axis_arrow_length: 12, axis_arrow_width: 7,
      axis_label_font_size: 12, axis_tick_font_size: 14,
    })
    const logSplit = splitGridTicks([0.3, 0.4, 1, 2], 'log')
    expect(logSplit.major).toEqual([1])
    expect(logSplit.minor).toEqual([0.3, 0.4, 2])
    const linSplit = splitGridTicks([0, 2, 4], 'linear')
    expect(linSplit.major).toEqual([0, 2, 4])
    expect(linSplit.minor).toEqual([1, 3])
  })

  it('не принимает log-ось с min<=0 и нормализует смешанные оси', () => {
    const axes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10 },
        { id: 'y', orientation: 'left', scale_type: 'log', min: 0, max: 1000 },
        { id: 'y2', orientation: 'right', scale_type: 'log', min: -50, max: 0 },
      ],
    })
    const xAxis = axes.items.find(a => a.id === 'x')
    const yAxis = axes.items.find(a => a.id === 'y')
    const y2Axis = axes.items.find(a => a.id === 'y2')
    expect(xAxis).toMatchObject({ scale_type: 'linear', min: 0, max: 10 })
    expect(yAxis.scale_type).toBe('log')
    expect(yAxis.min).toBeGreaterThan(0)
    expect(yAxis.max).toBeGreaterThan(yAxis.min)
    expect(y2Axis.scale_type).toBe('log')
    expect(y2Axis.min).toBeGreaterThan(0)
    expect(y2Axis.max).toBeGreaterThan(y2Axis.min)
  })

  it('не оставляет log-ось с min<=0 даже при равных/обратных границах и log-fallback', () => {
    const axes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'log', min: 5, max: 2 },
        { id: 'y', orientation: 'left', scale_type: 'log', min: 0, max: 0 },
      ],
    }, { xDomain: [0, 10], yDomain: [-1, 5], scaleType: 'log' })
    for (const axis of axes.items) {
      expect(axis.scale_type).toBe('log')
      expect(axis.min).toBeGreaterThan(0)
      expect(axis.max).toBeGreaterThan(axis.min)
    }
  })

  it('нормализует независимые шкалы X/Y и чинит битые привязки слоёв', () => {
    const axes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', label: 'Q', scale_type: 'linear', min: 0, max: 10 },
        { id: 'y', orientation: 'left', label: 'Pv', scale_type: 'log', min: 1, max: 100 },
        { id: 'eta', orientation: 'right', label: 'η', scale_type: 'linear', min: 0, max: 1 },
      ],
      layer_axes: { EFFICIENCY: { x_axis: 'x', y_axis: 'eta' }, POWER: { x_axis: 'nope', y_axis: 'y' } },
    })
    expect(axes.items.find(a => a.id === 'x').scale_type).toBe('linear')
    expect(axes.items.find(a => a.id === 'y').scale_type).toBe('log')
    expect(axes.items.find(a => a.id === 'x')).toMatchObject({ label_pos: 'end', label_offset: 0 })
    expect(getLayerAxes(axes, 'EFFICIENCY').yAxis.id).toBe('eta')
    expect(axes.layer_axes.POWER.x_axis).toBe('x')
    expect(axes.layer_axes.TIP_SPEED).toEqual({ x_axis: 'x', y_axis: 'y' })
  })

  it('сохраняет настройки положения и сдвига подписи оси', () => {
    const axes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10, label_pos: 'start', label_offset: -12 },
        { id: 'y', orientation: 'left', scale_type: 'linear', min: 0, max: 10, label_pos: 'middle', label_offset: 8 },
        { id: 'y2', orientation: 'right', scale_type: 'linear', min: 0, max: 10, label_pos: 'invalid', label_offset: 'abc' },
      ],
    })
    expect(axes.items.find(a => a.id === 'x')).toMatchObject({ label_pos: 'start', label_offset: -12 })
    expect(axes.items.find(a => a.id === 'y')).toMatchObject({ label_pos: 'middle', label_offset: 8 })
    expect(axes.items.find(a => a.id === 'y2')).toMatchObject({ label_pos: 'end', label_offset: 0 })
  })

  it('сохраняет настраиваемый диапазон подписей шкалы оси', () => {
    const axes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10 },
        { id: 'y', orientation: 'left', scale_type: 'linear', min: 0, max: 2000, tick_label_min: 0, tick_label_max: 1000 },
        { id: 'y2', orientation: 'right', scale_type: 'linear', min: 0.22, max: 0.42, tick_label_min: 0.32 },
      ],
    })
    expect(axes.items.find(a => a.id === 'x')).toMatchObject({ tick_label_min: null, tick_label_max: null })
    expect(axes.items.find(a => a.id === 'y')).toMatchObject({ tick_label_min: 0, tick_label_max: 1000 })
    expect(axes.items.find(a => a.id === 'y2')).toMatchObject({ tick_label_min: 0.32, tick_label_max: null })
  })

  it('сохраняет зафиксированный масштаб px_per_unit на осях', () => {
    const axes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10, px_per_unit: 120 },
        { id: 'y', orientation: 'left', scale_type: 'log', min: 1, max: 100, px_per_unit: 45 },
        { id: 'x2', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10, px_per_unit: -5 },
      ],
    })
    expect(axes.items.find(a => a.id === 'x').px_per_unit).toBe(120)
    expect(axes.items.find(a => a.id === 'y').px_per_unit).toBe(45)
    expect(axes.items.find(a => a.id === 'x2').px_per_unit).toBeUndefined()
  })

  it('layerSettings: мержит частичные значения, ограничивает opacity и добавляет недостающие слои', () => {
    const ls = normalizeLayerSettings({
      order: ['EFFICIENCY'],
      layers: { EFFICIENCY: { visible: false, opacity: 5, locked: true } },
    })
    expect(ls.order[0]).toBe('EFFICIENCY')
    expect(ls.order).toContain('PRESSURE')
    expect(ls.layers.EFFICIENCY).toMatchObject({ visible: false, locked: true, opacity: 1, line_type: 'solid' })
    expect(ls.layers.PRESSURE.visible).toBe(true)
    expect(ls.layers.PRESSURE.line_type).toBe('solid')
    expect(defaultLayerSettings().order).toHaveLength(5)
  })

  it('нормализует и отдаёт тип линии слоя', () => {
    const ls = normalizeLayerSettings({
      layers: {
        PRESSURE: { line_type: 'dashed' },
        POWER: { line_type: 'dashdot' },
        EFFICIENCY: { line_type: 'invalid' },
      },
    })
    expect(ls.layers.PRESSURE.line_type).toBe('dashed')
    expect(ls.layers.POWER.line_type).toBe('dashdot')
    expect(ls.layers.EFFICIENCY.line_type).toBe('solid')
    expect(getLayerLineType('PRESSURE', ls)).toBe('dashed')
    expect(getLayerLineType('POWER', ls)).toBe('dashdot')
    expect(getLayerLineType('TIP_SPEED', ls)).toBe('solid')
    expect(getLineTypeDasharray('solid')).toBeNull()
    expect(getLineTypeDasharray('dashed')).toBe('8 5')
    expect(getLineTypeDasharray('dotted')).toBe('2 4')
    expect(getLineTypeDasharray('dashdot')).toBe('10 4 2 4')
  })

  it('дефолтные префиксы слоёв и автоподстановка в метку', () => {
    expect(getLayerPrefix('PRESSURE')).toBe('n=')
    expect(getLayerPrefix('POWER')).toBe('Nу=')
    expect(getLayerPrefix('EFFICIENCY')).toBe('η=')
    expect(getLayerPrefix('TIP_SPEED')).toBe('u=')
    expect(getLayerPrefix('NETWORK')).toBe('')
    expect(getCurveLabelPlaceholder('POWER')).toBe('Nу=0,55 кВт')

    expect(ensureCurvePrefix('', 'PRESSURE')).toBe('n=')
    expect(ensureCurvePrefix('2900', 'PRESSURE')).toBe('n=2900')
    expect(ensureCurvePrefix('n=2900', 'PRESSURE')).toBe('n=2900')
    expect(ensureCurvePrefix('N=0,55 кВт', 'POWER')).toBe('Nу=0,55 кВт')
    expect(ensureCurvePrefix('0,55 кВт', 'POWER')).toBe('Nу=0,55 кВт')
    expect(ensureCurvePrefix('Своя метка', 'PRESSURE')).toBe('Своя метка')

    expect(getLayerSuffix('POWER')).toBe('кВт')
    expect(getLayerSuffix('PRESSURE')).toBe('об/мин')
    expect(ensureCurveLabel('2900', 'PRESSURE')).toBe('n=2900 об/мин')
    expect(ensureCurveLabel('n=2750 об/мин', 'PRESSURE')).toBe('n=2750 об/мин')
    expect(ensureCurveLabel('0,55', 'POWER')).toBe('Nу=0,55 кВт')
    expect(ensureCurveLabel('Nу=0,55 кВт', 'POWER')).toBe('Nу=0,55 кВт')
    const custom = normalizeLayerSettings({
      layers: { POWER: { prefix: 'N=', suffix: 'кВт', line_width: 4.5 } },
    })
    expect(getLayerSuffix('POWER', custom)).toBe('кВт')
    expect(ensureCurveLabel('0,55', 'POWER', custom)).toBe('N=0,55 кВт')
    expect(getLayerLineWidth('POWER', custom)).toBe(4.5)
    expect(getLayerLineWidth('POWER')).toBe(2.5)
    expect(getLayerLabelFontSize('PRESSURE')).toBe(10)
    expect(getLayerLabelFontSize('POWER', custom)).toBe(10)
    const customFont = normalizeLayerSettings({ layers: { POWER: { label_font_size: 18 } } })
    expect(getLayerLabelFontSize('POWER', customFont)).toBe(18)
    expect(defaultLayerSettings().layers.POWER.label_font_size).toBe(10)

    expect(defaultLayerSettings().layers.POWER.prefix).toBe('Nу=')
    expect(defaultLayerSettings().layers.POWER.suffix).toBe('кВт')
    expect(defaultLayerSettings().layers.POWER.line_width).toBe(2.5)
    expect(normalizeLayerSettings({ layers: { POWER: { prefix: 'N=' } } }).layers.POWER.prefix).toBe('N=')
    expect(formatCurveLabel({ curve_type: 'POWER', param_value: 0.55 })).toBe('Nу=0,55 кВт')
    expect(getLayerLabelLineWidth('POWER')).toBe(0.75)
    const customLabelLine = normalizeLayerSettings({ layers: { POWER: { label_line_width: 2.4 } } })
    expect(getLayerLabelLineWidth('POWER', customLabelLine)).toBe(2.4)
    expect(defaultLayerSettings().layers.POWER.label_line_width).toBe(0.75)
    expect(normalizeLayerSettings({ layers: { POWER: { label_line_width: 99 } } })
      .layers.POWER.label_line_width).toBe(6)
  })

  it('аннотации нормализуются и получают дефолты', () => {
    const list = normalizeAnnotations([
      { id: 'a', text: 'n=1', curve_id: 'c1', point_index: 0, anchor: { x: 1, y: 2 }, label: { x: 3, y: 4 } },
    ])
    expect(list[0]).toMatchObject({
      id: 'a', text: 'n=1', curve_id: 'c1', point_index: 0,
      anchor: { x: 1, y: 2 }, label: { x: 3, y: 4 }, show_leader: true,
      manual: true,
    })
    const withKind = normalizeAnnotations([
      { id: 'lp', kind: 'curve_label', curve_id: 5, label: { x: 1, y: 2 } },
    ])
    expect(withKind[0].kind).toBe('curve_label')
    expect(withKind[0].label).toEqual({ x: 1, y: 2 })
    // У служебной метки кривой без якоря anchor остаётся пустым (якорь — на кривой).
    expect(withKind[0].anchor).toBeNull()
    const auto = normalizeAnnotations([
      { id: 'a2', text: 'авто', anchor: { x: 1, y: 2 }, label: { x: 3, y: 4 }, manual: false },
    ])
    expect(auto[0].manual).toBe(false)
  })

  it('калибровка: отвергает битые данные и создаёт дефолт по размерам картинки', () => {
    const axes = defaultPrimaryAxes()
    const cal = createDefaultCalibration(1000, 500, axes)
    expect(cal.version).toBe(2)
    expect(cal.image_width).toBe(1000)
    expect(cal.plot_px).toEqual({ left: 0, right: 1000, top: 0, bottom: 500 })
    expect(cal.x.lower_value).toBeCloseTo(0.3)
    expect(cal.y.lower_value).toBeCloseTo(60)
    expect(cal.x.next_px).toBe(500)
    expect(cal.y.next_px).toBe(250)
    expect(cal.x.refs).toHaveLength(2)
    expect(cal.y.refs).toHaveLength(2)
    expect(normalizeCalibration(cal)).not.toBeNull()
    expect(normalizeCalibration({ ...cal, x: { scale_type: 'log', refs: [{ px: 1, value: -1 }, { px: 2, value: 0 }] } })).toBeNull()
    expect(normalizeCalibration({})).toBeNull()
  })

  it('legacy-калибровка v1 конвертируется в v2 без переворота осей', () => {
    const norm = normalizeCalibration({
      version: 1, image_width: 100, image_height: 100,
      x: { scale_type: 'linear', refs: [{ px: 10, value: 20 }, { px: 90, value: 5 }] },
      y: { scale_type: 'linear', refs: [{ px: 10, value: 400 }, { px: 90, value: 5000 }] },
    })
    expect(norm.version).toBe(2)
    expect(norm.plot_px).toEqual({ left: 10, right: 90, top: 10, bottom: 90 })
    expect(norm.x.lower_value).toBeCloseTo(5)
    expect(norm.x.next_value).toBeCloseTo(12.5)
    expect(norm.x.refs).toEqual([
      { px: 10, value: 5 },
      { px: 50, value: 12.5 },
    ])
    expect(norm.y.lower_value).toBeCloseTo(400)
    expect(norm.y.next_value).toBeCloseTo(2700)
    expect(norm.y.refs).toEqual([
      { px: 50, value: 2700 },
      { px: 90, value: 400 },
    ])
  })

  it('v2-калибровка сама исправляет порядок lower/next и проверяет линии внутри габаритов', () => {
    const norm = normalizeCalibration({
      version: 2, image_width: 100, image_height: 100,
      plot_px: { left: 10, right: 90, top: 10, bottom: 90 },
      x: { scale_type: 'linear', lower_value: 6, next_value: 5, next_px: 30 },
      y: { scale_type: 'linear', lower_value: 400, next_value: 500, next_px: 50 },
    })
    expect(norm.x.lower_value).toBe(5)
    expect(norm.x.next_value).toBe(6)
    expect(normalizeCalibration({
      version: 2, image_width: 100, image_height: 100,
      plot_px: { left: 10, right: 90, top: 10, bottom: 90 },
      x: { scale_type: 'linear', lower_value: 5, next_value: 6, next_px: 5 },
      y: { scale_type: 'linear', lower_value: 400, next_value: 500, next_px: 50 },
    })).toBeNull()
  })
})

describe('chartMath — шкалы, zoom, калибровка', () => {
  it('buildScale поддерживает log и linear и обратима', () => {
    const log = buildScale('log', [1, 100], [0, 100])
    expect(log(1)).toBeCloseTo(0)
    expect(log(10)).toBeCloseTo(50)
    expect(log(100)).toBeCloseTo(100)
    expect(log.invert(50)).toBeCloseTo(10)
    const lin = buildScale('linear', [0, 10], [0, 100])
    expect(lin(2.5)).toBeCloseTo(25)
    expect(lin.invert(75)).toBeCloseTo(7.5)
  })

  it('buildScale log с min<=0 не ломается и остаётся обратимым', () => {
    for (const domain of [[0, 10], [0, 0], [-5, -1], [5, 0]]) {
      const scale = buildScale('log', domain, [0, 100])
      expect(Number.isFinite(scale(1))).toBe(true)
      expect(Number.isFinite(scale.invert(50))).toBe(true)
      expect(scale.invert(50)).toBeGreaterThan(0)
    }
  })

  it('createViewScales строит видимые домены с независимыми осями и zoom/pan', () => {
    const axes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10 },
        { id: 'y', orientation: 'left', scale_type: 'log', min: 1, max: 100 },
        { id: 'eta', orientation: 'right', scale_type: 'linear', min: 0, max: 1 },
      ],
    })
    const v0 = createViewScales(axes, 200, 100, { k: 1, x0: 0, y0: 0 })
    expect(v0.scales.x(5)).toBeCloseTo(100)
    expect(v0.scales.y(10)).toBeCloseTo(50)
    expect(v0.scales.eta(0.5)).toBeCloseTo(50)

    const zoomed = zoomAtPoint({ k: 1, x0: 0, y0: 0 }, 200, 100, 100, 50, 2)
    expect(zoomed.k).toBe(2)
    const v1 = createViewScales(axes, 200, 100, zoomed)
    expect(v1.domains.x[0]).toBeCloseTo(2.5)
    expect(v1.domains.x[1]).toBeCloseTo(7.5)
    expect(v1.scales.x(5)).toBeCloseTo(100)
    // Точки вне видимой области не должны прилипать к краям поля при zoom/pan.
    expect(v1.scales.x(0)).toBeLessThan(0)
    expect(v1.scales.x(10)).toBeGreaterThan(200)
    expect(v1.scales.y(100)).toBeLessThan(0)
    expect(v1.scales.y(1)).toBeGreaterThan(100)

    const panned = panView(zoomed, 200, 100, -50, 0)
    const v2 = createViewScales(axes, 200, 100, panned)
    expect(v2.domains.x[0]).toBeCloseTo(3.75)
    expect(v2.domains.x[1]).toBeCloseTo(8.75)
  })

  it('калибровка: pixelToData/dataToPixel обратимы для log и linear', () => {
    const logAxis = { scale_type: 'log', refs: [{ px: 0, value: 1 }, { px: 100, value: 100 }] }
    expect(pixelToData(50, logAxis)).toBeCloseTo(10)
    expect(dataToPixel(10, logAxis)).toBeCloseTo(50)
    const linAxis = { scale_type: 'linear', refs: [{ px: 0, value: 10 }, { px: 200, value: 0 }] }
    expect(pixelToData(100, linAxis)).toBeCloseTo(5)
    expect(dataToPixel(5, linAxis)).toBeCloseTo(100)
  })

  it('calibrationAspectRatio сохраняет пропорции подложки при согласованных осях', () => {
    const xAxis = { scale_type: 'linear', min: 0, max: 10 }
    const yAxis = { scale_type: 'linear', min: 0, max: 10 }
    const calibration = {
      version: 1, image_width: 100, image_height: 200,
      x: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: 100, value: 10 }] },
      y: { scale_type: 'linear', refs: [{ px: 0, value: 10 }, { px: 200, value: 0 }] },
    }
    expect(calibrationAspectRatio(calibration, xAxis, yAxis)).toBeCloseTo(0.5)
  })

  it('пропорции поля по калибровке не зависят от изменения границ осей', () => {
    const calibration = {
      version: 1, image_width: 300, image_height: 400,
      plot_px: { left: 10, right: 210, top: 20, bottom: 320 },
      x: { scale_type: 'log', refs: [{ px: 10, value: 1 }, { px: 210, value: 10 }] },
      y: { scale_type: 'log', refs: [{ px: 320, value: 100 }, { px: 20, value: 1000 }] },
    }
    const yAxis = { scale_type: 'log', min: 100, max: 1000 }
    const narrowX = { scale_type: 'log', min: 1, max: 10 }
    const wideX = { scale_type: 'log', min: 0.1, max: 100 }
    // 200x300 px — пропорции области подложки, а не текущих диапазонов.
    expect(calibrationAspectRatio(calibration, narrowX, yAxis)).toBeCloseTo(200 / 300, 5)
    expect(calibrationAspectRatio(calibration, wideX, yAxis)).toBeCloseTo(200 / 300, 5)
  })

  it('calibrationImageTransform переводит пиксели подложки в экранные координаты', () => {
    const calibration = {
      version: 1, image_width: 200, image_height: 100,
      x: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: 200, value: 10 }] },
      y: { scale_type: 'linear', refs: [{ px: 0, value: 10 }, { px: 100, value: 0 }] },
    }
    const xScale = buildScale('linear', [0, 10], [0, 200])
    const yScale = buildScale('linear', [0, 10], [100, 0])
    const tr = calibrationImageTransform(calibration, xScale, yScale)
    expect(tr.matrix).toBe('matrix(1 0 0 1 0 0)')
    expect(tr.width).toBe(200)
  })

  it('imagePixelToLayerData переводит пиксель подложки в ось слоя (например, КПД)', () => {
    const axes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10 },
        { id: 'y', orientation: 'left', scale_type: 'log', min: 1, max: 100 },
        { id: 'eta', orientation: 'right', scale_type: 'linear', min: 0, max: 1 },
      ],
      layer_axes: { EFFICIENCY: { x_axis: 'x', y_axis: 'eta' } },
    })
    const calibration = {
      version: 1, image_width: 100, image_height: 100,
      x: { scale_type: 'linear', refs: [{ px: 0, value: 0 }, { px: 100, value: 10 }] },
      y: { scale_type: 'log', refs: [{ px: 0, value: 100 }, { px: 100, value: 1 }] },
    }
    const p = imagePixelToLayerData(50, 50, calibration, axes, 'EFFICIENCY')
    expect(p.x).toBeCloseTo(5)
    expect(p.y).toBeCloseTo(0.5)
    const primaryPoint = imagePixelToLayerData(50, 50, calibration, axes, 'PRESSURE')
    expect(primaryPoint.x).toBeCloseTo(5)
    expect(primaryPoint.y).toBeCloseTo(10)
  })

  it('resolveAnnotationAnchor подставляет точку кривой по индексу', () => {
    const curves = [{ id: 5, curve_type: 'PRESSURE', points: [{ x: 0.5, y: 200 }, { x: 1, y: 150 }] }]
    const anchor = resolveAnnotationAnchor(
      { curve_id: 5, point_index: 1, anchor: { x: 0, y: 0 } }, curves,
    )
    expect(anchor.x).toBe(1)
    expect(anchor.y).toBe(150)
    expect(anchor.layerType).toBe('PRESSURE')
  })
})

describe('chartMath — производные оси', () => {
  const k = 293.15 / 673.15
  const axes = normalizeAxes({
    primary_x: 'x', primary_y: 'y',
    items: [
      { id: 'x', orientation: 'bottom', scale_type: 'log', min: 1, max: 10 },
      { id: 'y', orientation: 'left', scale_type: 'log', min: 100, max: 5000, temperature: 20 },
      {
        id: 'y_t40', orientation: 'left', label: 'Pv, 400°C', scale_type: 'linear', min: 1, max: 2,
        temperature: 400,
        derived: { base_axis: 'y', formula: 'x * (273.15 + t0) / (273.15 + t)' },
      },
      {
        id: 'x_pdv', orientation: 'bottom', label: 'Pдв', scale_type: 'linear', min: 1, max: 2,
        temperature: 20,
        derived: { base_axis: 'x', formula: 'x^2' },
      },
    ],
    layer_axes: { PRESSURE: { x_axis: 'x_pdv', y_axis: 'y_t40' } },
  })

  it('нормализация считает границы и шкалу, слои остаются на независимых осях', () => {
    const yDerived = axes.items.find(a => a.id === 'y_t40')
    expect(yDerived.scale_type).toBe('log')
    expect(yDerived.min).toBeCloseTo(100 * k, 5)
    expect(yDerived.max).toBeCloseTo(5000 * k, 5)
    const xDerived = axes.items.find(a => a.id === 'x_pdv')
    expect(xDerived.min).toBeCloseTo(1)
    expect(xDerived.max).toBeCloseTo(100)
    expect(axes.layer_axes.PRESSURE).toEqual({ x_axis: 'x', y_axis: 'y' })
    expect(axes.items.find(a => a.id === 'y').temperature).toBe(20)
    expect(yDerived.temperature).toBe(400)
  })

  it('сохраняет температуру у обычной оси и переносит старое params.t', () => {
    const normalized = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10, temperature: 20 },
        { id: 'y', orientation: 'left', scale_type: 'log', min: 100, max: 5000 },
        {
          id: 'y2', orientation: 'left', scale_type: 'log', min: 1, max: 2,
          derived: { base_axis: 'y', formula: 'x * (273.15 + 20) / (273.15 + t)', params: { t: 400 } },
        },
      ],
    })
    expect(normalized.items.find(a => a.id === 'x').temperature).toBe(20)
    expect(normalized.items.find(a => a.id === 'y').temperature).toBeNull()
    const y2 = normalized.items.find(a => a.id === 'y2')
    expect(y2.temperature).toBe(400)
    expect(y2.derived.params).toBeUndefined()
  })

  it('у первичной оси пересчёт не сохраняется', () => {
    const cleaned = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10 },
        {
          id: 'y', orientation: 'left', scale_type: 'log', min: 1, max: 100,
          derived: { base_axis: 'y', formula: 'x^2' },
        },
      ],
    })
    expect(cleaned.items.find(a => a.id === 'y').derived).toBeUndefined()
  })

  it('пиксели производной оси совпадают с базовой, а тики круглые в своих единицах', () => {
    const v = createViewScales(axes, 200, 100, { k: 1, x0: 0, y0: 0 })
    const baseValue = 1000
    const derivedValue = baseValue * k
    expect(v.scales.y_t40(derivedValue)).toBeCloseTo(v.scales.y(baseValue), 5)
    expect(v.scales.y_t40.invert(v.scales.y(baseValue))).toBeCloseTo(derivedValue, 5)
    expect(v.domains.y_t40[0]).toBeCloseTo(100 * k, 5)
    expect(v.domains.y_t40[1]).toBeCloseTo(5000 * k, 5)
    expect(v.scales.x_pdv(4)).toBeCloseTo(v.scales.x(2), 5)
    expect(v.scales.x_pdv.invert(v.scales.x(3))).toBeCloseTo(9, 5)
  })

  it('zoom/pan пересчитывает видимый домен производной оси', () => {
    const zoomed = zoomAtPoint({ k: 1, x0: 0, y0: 0 }, 200, 100, 100, 50, 2)
    const v = createViewScales(axes, 200, 100, zoomed)
    expect(v.domains.y_t40[0]).toBeCloseTo(v.domains.y[0] * k, 5)
    expect(v.domains.y_t40[1]).toBeCloseTo(v.domains.y[1] * k, 5)
    expect(v.domains.x_pdv[0]).toBeCloseTo(v.domains.x[0] ** 2, 5)
    expect(v.domains.x_pdv[1]).toBeCloseTo(v.domains.x[1] ** 2, 5)
  })
})

describe('chartMath — кусочно-заданная шкала', () => {
  const rawCalibration = {
    version: 2,
    image_width: 100,
    image_height: 100,
    plot_px: { left: 0, right: 100, top: 0, bottom: 100 },
    x: { scale_type: 'linear', lower_value: 0, next_value: 10, next_px: 50 },
    y: {
      scale_type: 'piecewise',
      lower_value: 200,
      break_value: 400,
      break_px: 90,
      next_value: 1000,
      next_px: 40,
      low_scale_type: 'linear',
      high_scale_type: 'log',
    },
  }

  it('нормализует кусочную калибровку и переводит пиксели туда-обратно', () => {
    const cal = normalizeCalibration(rawCalibration)
    expect(cal).not.toBeNull()
    expect(cal.y.scale_type).toBe('piecewise')
    expect(cal.y.segments).toHaveLength(2)
    expect(pixelToData(100, cal.y)).toBeCloseTo(200, 5)
    expect(pixelToData(90, cal.y)).toBeCloseTo(400, 5)
    expect(pixelToData(95, cal.y)).toBeCloseTo(300, 5)
    expect(pixelToData(40, cal.y)).toBeCloseTo(1000, 5)
    for (const value of [250, 400, 700, 1000]) {
      expect(dataToPixel(value, cal.y)).toBeCloseTo(
        value <= 400 ? 100 - (value - 200) / 20 : 90 - 50 * Math.log10(value / 400) / Math.log10(1000 / 400),
        5,
      )
      const px = dataToPixel(value, cal.y)
      expect(pixelToData(px, cal.y)).toBeCloseTo(value, 5)
    }
    // Некорректный порядок линий/значений отклоняется.
    expect(normalizeCalibration({
      ...rawCalibration,
      y: { ...rawCalibration.y, break_value: 100 },
    })).toBeNull()
    expect(normalizeCalibration({
      ...rawCalibration,
      y: { ...rawCalibration.y, next_px: 95 },
    })).toBeNull()
  })

  it('строит шкалу оси с изломом и считает тики по участкам', () => {
    const yMax = pixelToData(0, normalizeCalibration(rawCalibration).y)
    const axes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10 },
        {
          id: 'y', orientation: 'left', scale_type: 'piecewise', min: 200, max: yMax,
          piecewise: {
            break_value: 400,
            break_fraction: 0.1,
            low_scale_type: 'linear',
            high_scale_type: 'log',
          },
        },
      ],
    })
    const v = createViewScales(axes, 100, 100, { k: 1, x0: 0, y0: 0 })
    expect(v.scales.y(200)).toBeCloseTo(100, 5)
    expect(v.scales.y(400)).toBeCloseTo(90, 5)
    expect(v.scales.y(1000)).toBeCloseTo(40, 5)
    expect(v.scales.y(yMax)).toBeCloseTo(0, 5)
    expect(v.scales.y.invert(95)).toBeCloseTo(300, 5)
    expect(v.domains.y[0]).toBeCloseTo(200, 5)
    expect(v.domains.y[1]).toBeCloseTo(yMax, 5)

    const yAxis = axes.items.find(a => a.id === 'y')
    const ticks = generateAxisTicks(yAxis, 200, yMax, 8)
    expect(ticks).toContain(200)
    expect(ticks).toContain(400)
    expect(ticks).toContain(1000)
    const grid = splitAxisGridTicks(ticks, yAxis)
    expect(grid.major).toContain(200)
    expect(grid.major.length + grid.minor.length).toBe(ticks.length)

    // Кусочная калибровка даёт два фрагмента фона.
    const cal = normalizeCalibration(rawCalibration)
    const xScale = createViewScales(axes, 100, 100, { k: 1, x0: 0, y0: 0 }).scales.x
    const transform = calibrationImageTransform(cal, xScale, v.scales.y)
    expect(transform.segments).toHaveLength(2)
    expect(transform.segments.map(s => s.clip.y).sort((a, b) => a - b)).toEqual([0, 90])
  })

  it('сглаживает аспект по области графика для кусочной шкалы', () => {
    const cal = normalizeCalibration({
      ...rawCalibration,
      image_width: 200,
      plot_px: { left: 0, right: 200, top: 0, bottom: 100 },
    })
    const axes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10 },
        {
          id: 'y', orientation: 'left', scale_type: 'piecewise', min: 200, max: 2500,
          piecewise: { break_value: 400, break_fraction: 0.1, low_scale_type: 'linear', high_scale_type: 'log' },
        },
      ],
    })
    expect(calibrationAspectRatio(cal, axes.items[0], axes.items[1])).toBeCloseTo(2, 5)
  })
})

describe('chartMath — ручная шкала min/шаг/max', () => {
  const manualCalibration = {
    version: 2,
    image_width: 100,
    image_height: 100,
    plot_px: { left: 0, right: 100, top: 0, bottom: 100 },
    x: { manual: true, scale_type: 'linear', lower_value: 0, upper_value: 10, step_value: 2 },
    y: { manual: true, scale_type: 'log', lower_value: 200, upper_value: 2500, step_value: 2 },
  }

  it('нормализует ручную калибровку и переводит пиксели туда-обратно', () => {
    const cal = normalizeCalibration(manualCalibration)
    expect(cal).not.toBeNull()
    expect(cal.x.manual).toBe(true)
    expect(cal.y.manual).toBe(true)
    expect(pixelToData(0, cal.x)).toBeCloseTo(0, 5)
    expect(pixelToData(100, cal.x)).toBeCloseTo(10, 5)
    expect(pixelToData(100, cal.y)).toBeCloseTo(200, 5)
    expect(pixelToData(0, cal.y)).toBeCloseTo(2500, 5)
    const px = dataToPixel(400, cal.y)
    expect(pixelToData(px, cal.y)).toBeCloseTo(400, 5)
    expect(px).toBeCloseTo(
      100 - 100 * Math.log10(400 / 200) / Math.log10(2500 / 200), 5,
    )
    expect(normalizeCalibration({
      ...manualCalibration,
      y: { ...manualCalibration.y, step_value: 1 },
    })).toBeNull()
    expect(normalizeCalibration({
      ...manualCalibration,
      x: { ...manualCalibration.x, step_value: 0 },
    })).toBeNull()
    expect(normalizeCalibration({
      ...manualCalibration,
      x: { ...manualCalibration.x, lower_value: 20 },
    })).toBeNull()
  })

  it('строит тики по ручному шагу для лог и линейной шкалы', () => {
    expect(generateManualStepTicks(200, 2500, 'log', 2)).toEqual([200, 400, 800, 1600])
    expect(generateManualStepTicks(200, 1000, 'linear', 200)).toEqual([200, 400, 600, 800, 1000])
    const axes = normalizeAxes({
      primary_x: 'x', primary_y: 'y',
      items: [
        { id: 'x', orientation: 'bottom', scale_type: 'linear', min: 0, max: 10, step_value: 2 },
        { id: 'y', orientation: 'left', scale_type: 'log', min: 200, max: 2500, step_value: 2 },
      ],
    })
    const xAxis = axes.items.find(a => a.id === 'x')
    const yAxis = axes.items.find(a => a.id === 'y')
    expect(xAxis.step_value).toBe(2)
    expect(yAxis.step_value).toBe(2)
    expect(generateAxisTicks(yAxis, 200, 2500, 8)).toEqual([200, 400, 800, 1600])
    expect(splitAxisGridTicks([200, 400, 800, 1600], yAxis)).toEqual({
      major: [200, 400, 800, 1600], minor: [],
    })
    const v = createViewScales(axes, 100, 100, { k: 1, x0: 0, y0: 0 })
    expect(v.scales.y(200)).toBeCloseTo(100, 5)
    expect(v.scales.y(2500)).toBeCloseTo(0, 5)
    expect(v.scales.y.invert(50)).toBeCloseTo(200 * Math.sqrt(2500 / 200), 5)
  })
})
