import { useCallback, useMemo, useRef, useEffect, useState } from 'react'
import { selectionApi } from '../../api/selection'
import {
  defaultLayerSettings,
  defaultPrimaryAxes,
  createDefaultCalibration,
  ensureCurveLabel,
  getLayerPrefix,
  formatCurveLabel,
  normalizeAnnotations,
  normalizeAxes,
  normalizeBackgroundUrl,
  normalizeCalibration,
  normalizeLayerSettings,
} from './chartConfig'
import {
  axisScaleSpan,
  calibrationAspectRatio,
  clampToDomain,
  createBaseScales,
  getCalibrationAxisValues,
  getLayerAxes,
  getPrimaryAxes,
} from './chartMath'
import {
  mergeChartFilter,
  normalizeChartFilters,
  removeChartFilter,
} from './filterTags'
import { resolveStyleForPurpose } from './stylePresets'
import { getChartFormulaVars } from './chartFormulaVars'
import {
  getLayerOrder,
  getRuntimeLayers,
  setRuntimeLayers,
} from './layerRegistry'
import {
  getRuntimeStylePurposes,
  setRuntimeStylePurposes,
} from './purposeRegistry'

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value))
}

function isTextInputTarget(target) {
  if (!target) return false
  if (target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable) return true
  if (target.tagName !== 'INPUT') return false
  const type = String(target.type || 'text').toLowerCase()
  return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(type)
}

function isTempId(id) {
  return typeof id === 'string' && id.startsWith('curve_')
}

function tempId(prefix = 'curve_') {
  return `${prefix}${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

// Коэффициент перевода сохранённых данных в отображаемые:
// display_factor — в каких единицах показываем, x_scale_factor — в каких
// единицах хранятся данные (см. help_text полей FanChart).
function displayScaleRatio(displayFactor, scaleFactor) {
  const d = Number(displayFactor)
  const s = Number(scaleFactor)
  return Number.isFinite(d) && d > 0 && Number.isFinite(s) && s > 0 ? d / s : 1
}

function toStoredDomain(value, displayFactor, scaleFactor) {
  return value / displayScaleRatio(displayFactor, scaleFactor)
}

// Начальный якорь новой выноски на кривой: внутренняя точка, не конец кривой,
// иначе якорь перекрывает точку редактирования начала/конца.
function pickInteriorCurveAnchor(curve, axes) {
  const points = curve?.points || []
  if (!points.length) return null
  if (points.length === 1) return { x: points[0].x, y: points[0].y }
  if (points.length >= 3) {
    const idx = Math.max(
      1,
      Math.min(points.length - 2, Math.round((points.length - 1) * 0.7)),
    )
    const p = points[idx]
    return { x: p.x, y: p.y }
  }
  // Для двух точек берём середину отрезка по осям слоя (в экранных долях).
  const base = createBaseScales(axes, 1, 1)
  const { xAxis, yAxis } = getLayerAxes(axes, curve.curve_type)
  const xScale = base[xAxis?.id]
  const yScale = base[yAxis?.id]
  if (xScale && yScale) {
    const fx = (xScale(points[0].x) + xScale(points[1].x)) / 2
    const fy = (yScale(points[0].y) + yScale(points[1].y)) / 2
    const x = xScale.invert(fx)
    const y = yScale.invert(fy)
    if (Number.isFinite(x) && Number.isFinite(y)) {
      return { x: +x.toFixed(4), y: +y.toFixed(4) }
    }
  }
  return {
    x: (points[0].x + points[1].x) / 2,
    y: (points[0].y + points[1].y) / 2,
  }
}

function buildEditableSnapshot({
  chartData,
  axes,
  layerSettings,
  annotations,
  backgroundCalibration,
  selectedChart,
}) {
  return {
    chartData: chartData ?? [],
    axes: axes ?? null,
    layerSettings: layerSettings ?? null,
    annotations: annotations ?? [],
    backgroundCalibration: backgroundCalibration ?? null,
    meta: {
      product_external_id: selectedChart?.product_external_id ?? '',
      d_ratio: selectedChart?.d_ratio ?? null,
      temperature: selectedChart?.temperature ?? null,
      rpm: selectedChart?.rpm ?? null,
      source_page: selectedChart?.source_page ?? null,
      x_scale_factor: selectedChart?.x_scale_factor ?? 1,
      y_scale_factor: selectedChart?.y_scale_factor ?? 1,
      display_factor_x: selectedChart?.display_factor_x ?? 1,
      display_factor_y: selectedChart?.display_factor_y ?? 1,
    },
  }
}

function snapshotSignature(snapshot) {
  try {
    return JSON.stringify(snapshot)
  } catch {
    return ''
  }
}

// Запись графика для списка: без кривых и деталей редактора, чтобы при
// следующем выборе из списка всегда загружался свежий detail с сервера.
function chartListEntry(chart, patch = {}) {
  const entry = { ...(chart || {}), ...patch }
  delete entry.curves
  return entry
}

function sortRecentCharts(list) {
  return [...list].sort((a, b) => {
    const ta = Date.parse(a.updated_at ?? a.created_at ?? '')
    const tb = Date.parse(b.updated_at ?? b.created_at ?? '')
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return tb - ta
    if (Number.isFinite(tb) && !Number.isFinite(ta)) return 1
    if (Number.isFinite(ta) && !Number.isFinite(tb)) return -1
    return (Number(b.id) || 0) - (Number(a.id) || 0)
  })
}

function loadImageDimensions(url) {
  return new Promise(resolve => {
    if (!url || typeof Image === 'undefined') { resolve(null); return }
    const img = new Image()
    let done = false
    const finish = (value) => {
      if (done) return
      done = true
      resolve(value)
    }
    const timer = setTimeout(() => finish(null), 4000)
    img.onload = () => {
      clearTimeout(timer)
      finish({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
      })
    }
    img.onerror = () => {
      clearTimeout(timer)
      finish(null)
    }
    img.src = url
  })
}

export default function useFanChartData() {
  const [productId, setProductId] = useState('')
  const [filterValueIds, setFilterValueIds] = useState([])
  const [charts, setCharts] = useState([])
  const [isRecentList, setIsRecentList] = useState(false)
  const chartsRequestSeq = useRef(0)
  const [selectedChart, setSelectedChart] = useState(null)
  const [chartData, setChartData] = useState(null)
  const [stylePresets, setStylePresets] = useState([])
  const [layers, setLayers] = useState(() => getRuntimeLayers())
  const [layerPresets, setLayerPresets] = useState([])
  const [stylePurposes, setStylePurposes] = useState(() => getRuntimeStylePurposes())
  const [loading, setLoading] = useState(false)
  const [mode, setMode] = useState('view')
  const [showCreateChart, setShowCreateChart] = useState(false)
  const [showAddCurve, setShowAddCurve] = useState(false)
  const [activeCurveId, setActiveCurveId] = useState(null)
  const [editTool, setEditTool] = useState('move')
  const [saving, setSaving] = useState(false)
  const [saveStatus, setSaveStatus] = useState(null)
  const [networkCurve, setNetworkCurve] = useState(null)
  const [operatingPoint, setOperatingPoint] = useState(null)
  const containerRef = useRef(null)
  const chartBoxRef = useRef(null)
  const [chartSize, setChartSize] = useState({ width: 800, height: 600 })
  const [pendingNetwork, setPendingNetwork] = useState(null)
  const [showSaveConfirm, setShowSaveConfirm] = useState(false)
  const [showAxisSettings, setShowAxisSettings] = useState(false)
  // Текущий масштаб поля (px на единицу шкалы X/Y), который сообщает
  // FanChartEditor. Нужен, чтобы «Применить» зафиксировало его в осях:
  // изменение min/max тогда расширяет поле, а не сжимает кривые.
  const [plotScale, setPlotScale] = useState(null)
  const handlePlotScaleChange = useCallback((next) => {
    if (!next || !(next.x > 0) || !(next.y > 0)) return
    setPlotScale(prev => {
      if (
        prev
        && prev.chartKey === next.chartKey
        && Math.abs(prev.x - next.x) < 1e-9
        && Math.abs(prev.y - next.y) < 1e-9
        && Math.abs((prev.availW ?? 0) - (next.availW ?? 0)) < 1e-9
        && Math.abs((prev.availH ?? 0) - (next.availH ?? 0)) < 1e-9
      ) return prev
      return next
    })
  }, [])

  // Расширенная конфигурация графика
  const [axes, setAxesState] = useState(() => defaultPrimaryAxes())
  const [layerSettings, setLayerSettingsState] = useState(() => defaultLayerSettings())
  const [annotations, setAnnotationsState] = useState([])
  const [activeLayer, setActiveLayer] = useState(getLayerOrder()[0] || 'PRESSURE')
  useEffect(() => {
    if (!getLayerOrder().includes(activeLayer)) {
      setActiveLayer(getLayerOrder()[0] || 'PRESSURE')
    }
  }, [layers, activeLayer])
  const [selectedPoint, setSelectedPoint] = useState(null)
  const [curveClipboard, setCurveClipboard] = useState(null)

  // Подложка и калибровка
  const [backgroundImage, setBackgroundImage] = useState(null)
  const [backgroundCalibration, setBackgroundCalibration] = useState(null)
  const [pendingBackgroundFile, setPendingBackgroundFile] = useState(null)
  const [backgroundUploading, setBackgroundUploading] = useState(false)
  const [showBackground, setShowBackground] = useState(true)
  const [backgroundOpacity, setBackgroundOpacity] = useState(0.65)

  // Трассировка
  const [traceMode, setTraceMode] = useState(false)
  const [traceAnchors, setTraceAnchors] = useState([])
  const [tracePreview, setTracePreview] = useState(null)
  const [traceBatchMode, setTraceBatchMode] = useState(false)
  const [traceBatchAnchors, setTraceBatchAnchors] = useState([])
  const [traceBatchPreview, setTraceBatchPreview] = useState([])
  const [traceResultVisible, setTraceResultVisible] = useState(false)

  const [duplicating, setDuplicating] = useState(false)
  const [history, setHistory] = useState({ past: [], future: [] })
  const [isDirty, setIsDirty] = useState(false)
  const [baselineResetTick, setBaselineResetTick] = useState(0)
  const [pendingDirtyAction, setPendingDirtyAction] = useState(null)
  const baselineSignatureRef = useRef(null)
  const activeChartIdRef = useRef(null)
  const lastBaselineTickRef = useRef(0)
  const dirtyRef = useRef(false)
  dirtyRef.current = isDirty

  const reloadStylePresets = useCallback(async () => {
    try {
      const res = await selectionApi.fanChartStyles()
      if (!res?.ok) return []
      const data = res.data
      const list = Array.isArray(data) ? data : (data?.results ?? [])
      setStylePresets(list)
      return list
    } catch {
      return []
    }
  }, [])

  const reloadLayers = useCallback(async () => {
    try {
      const res = await selectionApi.fanChartLayers()
      if (!res?.ok) return getRuntimeLayers()
      const data = res.data
      const list = Array.isArray(data) ? data : (data?.results ?? [])
      const next = setRuntimeLayers(list)
      setLayers(next)
      return next
    } catch {
      return getRuntimeLayers()
    }
  }, [])

  const reloadStylePurposes = useCallback(async () => {
    try {
      const res = await selectionApi.fanChartStylePurposes()
      if (!res?.ok) return getRuntimeStylePurposes()
      const data = res.data
      const list = Array.isArray(data) ? data : (data?.results ?? [])
      const next = setRuntimeStylePurposes(list)
      setStylePurposes(next)
      return next
    } catch {
      return getRuntimeStylePurposes()
    }
  }, [])

  const reloadLayerPresets = useCallback(async () => {
    try {
      const res = await selectionApi.fanChartLayerPresets()
      if (!res?.ok) return []
      const data = res.data
      const list = Array.isArray(data) ? data : (data?.results ?? [])
      setLayerPresets(list)
      return list
    } catch {
      return []
    }
  }, [])

  useEffect(() => {
    reloadStylePresets()
    reloadStylePurposes()
    reloadLayers()
    reloadLayerPresets()
  }, [reloadStylePresets, reloadStylePurposes, reloadLayers, reloadLayerPresets])

  useEffect(() => {
    const seq = ++chartsRequestSeq.current
    ;(async () => {
      try {
        const res = await selectionApi.fanCharts()
        if (seq !== chartsRequestSeq.current || !res?.ok) return
        const data = res.data
        const rawList = Array.isArray(data) ? data : (data?.results ?? [])
        const list = rawList.map(chart => ({
          ...chart,
          filters: normalizeChartFilters(chart.filters),
        }))
        setCharts(sortRecentCharts(list).slice(0, 10))
        setIsRecentList(true)
      } catch {
        // тихий фолбэк: если список не загрузился, остаётся поиск
      }
    })()
  }, [])

  useEffect(() => {
    const update = () => {
      // Ширина должна совпадать с реальной областью редактора: при
      // max-w-screen-2xl и открытой панели графиков window.innerWidth даёт
      // завышенную ширину, SVG обрезается overflow:hidden и поле «уезжает».
      const el = chartBoxRef.current
      const measured = el?.clientWidth > 0 ? el.clientWidth : 0
      const fallbackViewport = Math.min(window.innerWidth || 1024, 1536)
      const sideW = charts.length > 0 ? 248 : 0
      // Карточка графика: px-6 (48) у страницы, gap/sidebar (sideW),
      // border+padding p-2 карточки (18).
      const fallback = Math.max(320, fallbackViewport - 48 - sideW - 18)
      setChartSize({
        width: Math.max(320, measured > 0 ? measured - 18 : fallback),
        height: window.innerHeight - 340,
      })
    }
    update()
    window.addEventListener('resize', update)
    let observer = null
    if (typeof ResizeObserver !== 'undefined' && chartBoxRef.current) {
      observer = new ResizeObserver(update)
      observer.observe(chartBoxRef.current)
    }
    return () => {
      window.removeEventListener('resize', update)
      observer?.disconnect()
    }
  }, [charts.length, selectedChart?.id])

  const allCurves = networkCurve
    ? [...(chartData || []), networkCurve]
    : (chartData || [])

  const safeClone = (value) => (value == null ? value : cloneJson(value))

  const currentSnapshot = () => ({
    chartData: safeClone(chartData),
    axes: safeClone(axes),
    layerSettings: safeClone(layerSettings),
    annotations: safeClone(annotations),
    backgroundCalibration: safeClone(backgroundCalibration),
  })

  const recordHistory = () => {
    const snapshot = currentSnapshot()
    setHistory(prev => ({
      past: [...prev.past.slice(-49), snapshot],
      future: [],
    }))
  }

  const applySnapshot = (snap) => {
    if (!snap) return
    setChartData(snapshotOrNull(snap.chartData))
    setAxesState(snap.axes)
    setLayerSettingsState(snap.layerSettings)
    setAnnotationsState(snap.annotations)
    setBackgroundCalibration(snap.backgroundCalibration)
    setSelectedPoint(null)
    setActiveCurveId(prev => (
      prev != null && (snap.chartData || []).some(c => String(c.id) === String(prev))
        ? prev
        : null
    ))
    const { xAxis, yAxis } = getPrimaryAxes(snap.axes)
    if (xAxis && yAxis) {
      setSelectedChart(prev => prev ? {
        ...prev,
        x_min: toStoredDomain(xAxis.min, prev.display_factor_x, prev.x_scale_factor),
        x_max: toStoredDomain(xAxis.max, prev.display_factor_x, prev.x_scale_factor),
        y_min: toStoredDomain(yAxis.min, prev.display_factor_y, prev.y_scale_factor),
        y_max: toStoredDomain(yAxis.max, prev.display_factor_y, prev.y_scale_factor),
        xDomain: [xAxis.min, xAxis.max],
        yDomain: [yAxis.min, yAxis.max],
        scaleType: yAxis.scale_type,
        scale_type: yAxis.scale_type,
        x_label: xAxis.label,
        y_label: yAxis.label,
      } : prev)
    }
  }

  const snapshotOrNull = (value) => (value == null ? value : safeClone(value))

  const undo = () => {
    if (!history.past.length) return
    const prev = history.past[history.past.length - 1]
    const current = currentSnapshot()
    setHistory({
      past: history.past.slice(0, -1),
      future: [current, ...history.future].slice(0, 50),
    })
    applySnapshot(prev)
  }

  const redo = () => {
    if (!history.future.length) return
    const next = history.future[0]
    const current = currentSnapshot()
    setHistory({
      past: [...history.past.slice(-49), current],
      future: history.future.slice(1),
    })
    applySnapshot(next)
  }

  // Ctrl+Z / Ctrl+Shift+Z (Cmd на macOS) в режиме редактора.
  // В полях ввода не перехватываем — там работает системная отмена.
  const historyActionsRef = useRef({ undo, redo, canUndo: false, canRedo: false })
  historyActionsRef.current = {
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  }

  useEffect(() => {
    if (mode !== 'edit') return undefined
    const onKeyDown = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      if (isTextInputTarget(e.target)) return
      const key = String(e.key || '').toLowerCase()
      const code = e.code || ''
      const action = historyActionsRef.current
      if (key === 'z' || code === 'KeyZ') {
        if (e.shiftKey) {
          if (!action.canRedo) return
          e.preventDefault()
          action.redo()
        } else {
          if (!action.canUndo) return
          e.preventDefault()
          action.undo()
        }
      } else if (key === 'y' || code === 'KeyY') {
        if (!action.canRedo) return
        e.preventDefault()
        action.redo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mode])

  // Enter или Escape завершает ввод точек активной кривой (выход из режима «+ Точка»).
  useEffect(() => {
    if (mode !== 'edit' || editTool !== 'add' || activeCurveId == null) return undefined
    const onKeyDown = (e) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      if (showAddCurve || showCreateChart || traceMode) return
      if (isTextInputTarget(e.target)) return
      e.preventDefault()
      setEditTool('move')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mode, editTool, activeCurveId, showAddCurve, showCreateChart, traceMode])

  const resetChartExtras = () => {
    setAxesState(defaultPrimaryAxes())
    setPlotScale(null)
    setLayerSettingsState(defaultLayerSettings())
    setAnnotationsState([])
    setSelectedPoint(null)
    setActiveLayer(getLayerOrder()[0] || 'PRESSURE')
    setBackgroundImage(null)
    setBackgroundCalibration(null)
    setPendingBackgroundFile(null)
    setShowBackground(true)
    setBackgroundOpacity(0.65)
    setTraceMode(false)
    setTraceAnchors([])
    setTracePreview(null)
    setTraceBatchMode(false)
    setTraceBatchAnchors([])
    setTraceBatchPreview([])
    setTraceResultVisible(false)
    setNetworkCurve(null)
    setOperatingPoint(null)
    setPendingNetwork(null)
  }

  function normalizeLoadedExtras(data, xDomain, yDomain) {
    const calibration = normalizeCalibration(data.background_calibration)
    const formulaVars = getChartFormulaVars({
      filters: data.filters,
      product_external_id: data.product_external_id,
    })
    let nextAxes = normalizeAxes(data.axes, {
      xDomain,
      yDomain,
      scaleType: data.scale_type ?? data.scaleType ?? 'log',
      xLabel: data.x_label,
      yLabel: data.y_label,
      formulaVars,
    })
    // Тип шкалы первичных осей синхронизируем с калибровкой только когда
    // в сохранённом графике нет собственной конфигурации осей (legacy).
    if (calibration && !(Array.isArray(data.axes?.items) && data.axes.items.length > 0)) {
      nextAxes = {
        ...nextAxes,
        items: nextAxes.items.map(axis => {
          if (axis.id === nextAxes.primary_x) return { ...axis, scale_type: calibration.x.scale_type }
          if (axis.id === nextAxes.primary_y) return { ...axis, scale_type: calibration.y.scale_type }
          return axis
        }),
      }
    }
    // Температура графика по умолчанию подставляется в первичные оси,
    // если в сохранённой конфигурации оси она ещё не задавалась.
    const rawTemp = data.temperature
    const chartTemp = rawTemp != null && rawTemp !== '' && Number.isFinite(Number(rawTemp))
      ? Number(rawTemp)
      : null
    if (chartTemp != null) {
      const rawItems = Array.isArray(data.axes?.items) ? data.axes.items : []
      nextAxes = {
        ...nextAxes,
        items: nextAxes.items.map(axis => {
          if (axis.temperature != null) return axis
          if (axis.id !== nextAxes.primary_x && axis.id !== nextAxes.primary_y) return axis
          const rawItem = rawItems.find(item => item?.id === axis.id)
          if (rawItem && Object.prototype.hasOwnProperty.call(rawItem, 'temperature')) return axis
          return { ...axis, temperature: chartTemp }
        }),
      }
    }
    // Фиксируем стартовый масштаб поля прямо в осях, не дожидаясь
    // callback из FanChartEditor: тогда первое же «Применить» с новыми
    // границами сохранит px_per_unit и расширит поле, а не сожмёт кривые.
    const { xAxis: primaryXAxis, yAxis: primaryYAxis } = getPrimaryAxes(nextAxes)
    const xSpan = axisScaleSpan(primaryXAxis)
    const ySpan = axisScaleSpan(primaryYAxis)
    const hasStoredScale = Number(primaryXAxis?.px_per_unit) > 0
      && Number(primaryYAxis?.px_per_unit) > 0
    // Сохранённый масштаб мог быть записан при ручном «Применить» из
    // дефектного стартового состояния (px_per_unit=ratio=1 у XLSX-графиков) —
    // такое поле выродилось в полоску, поэтому пересчитываем fit.
    const storedPlotW = hasStoredScale ? xSpan * Number(primaryXAxis.px_per_unit) : 0
    const storedPlotH = hasStoredScale ? ySpan * Number(primaryYAxis.px_per_unit) : 0
    const storedUnusable = hasStoredScale && (storedPlotW < 40 || storedPlotH < 40)
    if (!hasStoredScale || storedUnusable) {
      const measuredWidth = chartBoxRef.current?.clientWidth
      const fallbackWidth = Math.max(
        320,
        Math.min(window.innerWidth || 1024, 1536) - 48 - (charts.length > 0 ? 248 : 0) - 18,
      )
      const setupWidth = measuredWidth > 0 ? measuredWidth - 18 : fallbackWidth
      const setupHeight = Math.max(120, (window.innerHeight || 768) - 340)
      const countAxes = (orientations) => nextAxes.items
        .filter(a => orientations.includes(a.orientation)).length
      const leftCount = countAxes(['left'])
      const rightCount = countAxes(['right'])
      const topCount = countAxes(['top'])
      const bottomCount = countAxes(['bottom'])
      const maxLabelLen = (Array.isArray(data.curves) ? data.curves : [])
        .filter(c => c?.label)
        .reduce((max, c) => Math.max(max, String(c.label).length), 0)
      const baseMargin = {
        top: topCount > 0 ? 20 + topCount * 34 + (topCount - 1) * 26 : 20,
        right: Math.max(
          40,
          maxLabelLen * 6 + 16,
          rightCount > 0 ? 64 + (rightCount - 1) * 56 : 0,
        ),
        bottom: 60 + Math.max(0, bottomCount - 1) * 44,
        left: 65 + Math.max(0, leftCount - 1) * 56,
      }
      const availW = Math.max(10, setupWidth - baseMargin.left - baseMargin.right)
      const availH = Math.max(10, setupHeight - baseMargin.top - baseMargin.bottom)
      const targetAspect = calibration && primaryXAxis && primaryYAxis
        ? calibrationAspectRatio(calibration, primaryXAxis, primaryYAxis)
        : null
      let plotW = availW
      let plotH = availH
      if (targetAspect) {
        if (availW / availH > targetAspect) plotW = availH * targetAspect
        else plotH = availW / targetAspect
      }
      const scaleY = plotH / axisScaleSpan(primaryYAxis)
      const fitScaleX = plotW / axisScaleSpan(primaryXAxis)
      let scaleX = fitScaleX
      // Сохранённое соотношение масштабов X:Y учитываем только если поле
      // не превращается в нечитаемую узкую полоску. XLSX-импорт присылает
      // дефолтный scale_ratio=1.0 при разных единицах осей (тыс.м³/ч vs Па)
      // — для такого графика вписываем поле в доступную область (fit).
      const savedRatio = Number(data.scale_ratio)
      if (Number.isFinite(savedRatio) && savedRatio > 0) {
        const ratioScaleX = scaleY * savedRatio
        const ratioPlotW = axisScaleSpan(primaryXAxis) * ratioScaleX
        const minUsableWidth = Math.min(160, availW * 0.5)
        if (ratioPlotW >= minUsableWidth) scaleX = ratioScaleX
      }
      if (scaleX > 0 && scaleY > 0) {
        nextAxes = {
          ...nextAxes,
          items: nextAxes.items.map(axis => {
            if (axis.id === nextAxes.primary_x) return { ...axis, px_per_unit: scaleX }
            if (axis.id === nextAxes.primary_y) return { ...axis, px_per_unit: scaleY }
            return axis
          }),
        }
      }
    }
    setAxesState(nextAxes)
    // Источник правды по слоям — layer_settings графика с сервера (drf_catalog_service);
    // localStorage больше не перекрывает сохранённые настройки.
    setLayerSettingsState(normalizeLayerSettings(data.layer_settings))
    setAnnotationsState(normalizeAnnotations(data.annotations))
    setBackgroundImage(normalizeBackgroundUrl(data.background_image))
    setBackgroundCalibration(calibration)
    setPendingBackgroundFile(null)
    setSelectedPoint(null)
    setTraceMode(false)
    setTraceAnchors([])
    setTracePreview(null)
    setTraceBatchMode(false)
    setTraceBatchAnchors([])
    setTraceBatchPreview([])
    setTraceResultVisible(false)
    setNetworkCurve(null)
    setOperatingPoint(null)
    setPendingNetwork(null)
    setActiveLayer(prev => (
      typeof prev === 'string' && getLayerOrder().includes(prev)
        ? prev
        : (getLayerOrder()[0] || 'PRESSURE')
    ))
    // Синхронизируем выбранный график с нормализованными осями: для битых
    // старых log-осей (min<=0) поля графика тоже получают безопасные
    // положительные границы, а не остаются 0 до следующего сохранения.
    const loadedPrimary = getPrimaryAxes(nextAxes)
    if (loadedPrimary.xAxis && loadedPrimary.yAxis) {
      const ratioX = displayScaleRatio(data.display_factor_x, data.x_scale_factor)
      const ratioY = displayScaleRatio(data.display_factor_y, data.y_scale_factor)
      const primaryYScale = loadedPrimary.yAxis.scale_type === 'piecewise'
        ? (loadedPrimary.yAxis.piecewise?.high_scale_type ?? 'log')
        : loadedPrimary.yAxis.scale_type
      setSelectedChart(prev => prev ? {
        ...prev,
        x_min: loadedPrimary.xAxis.min / ratioX,
        x_max: loadedPrimary.xAxis.max / ratioX,
        y_min: loadedPrimary.yAxis.min / ratioY,
        y_max: loadedPrimary.yAxis.max / ratioY,
        xDomain: [loadedPrimary.xAxis.min, loadedPrimary.xAxis.max],
        yDomain: [loadedPrimary.yAxis.min, loadedPrimary.yAxis.max],
        x_label: loadedPrimary.xAxis.label,
        y_label: loadedPrimary.yAxis.label,
        scaleType: primaryYScale,
        scale_type: primaryYScale,
      } : prev)
    }
    return { axes: nextAxes, calibration }
  }

  const requestDirtyGuard = (action, message = 'Сохранить изменения перед переходом?') => {
    if (typeof action !== 'function') return undefined
    if (!dirtyRef.current) return action()
    setPendingDirtyAction({ action, message })
    return undefined
  }

  const handleSearch = async () => {
    if (dirtyRef.current) {
      setPendingDirtyAction({
        action: performSearch,
        message: 'Сохранить изменения перед новым поиском? Несохранённые изменения будут потеряны.',
      })
      return
    }
    await performSearch()
  }

  const requestChartList = async ({ product = productId, valueIds = filterValueIds } = {}) => {
    const query = String(product ?? '').trim()
    const selectedIds = Array.isArray(valueIds) ? valueIds : []
    const hasFilter = selectedIds.length > 0
    const res = hasFilter
      ? await selectionApi.fanCharts(query, selectedIds)
      : await selectionApi.fanCharts(query)
    if (!res?.ok) return { ok: false, query, hasFilter, list: [] }
    const data = res.data
    const rawList = Array.isArray(data) ? data : (data?.results ?? [])
    const list = rawList.map(chart => ({
      ...chart,
      filters: normalizeChartFilters(chart.filters),
    }))
    return { ok: true, query, hasFilter, list }
  }

  const performSearch = async ({ product = productId, valueIds = filterValueIds } = {}) => {
    const seq = ++chartsRequestSeq.current
    setLoading(true)
    try {
      const { ok, query, hasFilter, list } = await requestChartList({ product, valueIds })
      if (seq !== chartsRequestSeq.current) return
      if (ok) {
        if (query || hasFilter) {
          setCharts(list)
          setIsRecentList(false)
        } else {
          setCharts(sortRecentCharts(list).slice(0, 10))
          setIsRecentList(true)
        }
      } else if (query || hasFilter) {
        setCharts([])
        setIsRecentList(false)
      } else {
        setCharts([])
        setIsRecentList(true)
      }
    } catch {
      if (seq === chartsRequestSeq.current) {
        setCharts([])
        setIsRecentList(false)
      }
    } finally {
      if (seq === chartsRequestSeq.current) setLoading(false)
    }
    setSelectedChart(null)
    setChartData(null)
    setActiveCurveId(null)
    resetChartExtras()
    setHistory({ past: [], future: [] })
  }

  const refreshChartList = async () => {
    const seq = ++chartsRequestSeq.current
    try {
      const { ok, query, hasFilter, list } = await requestChartList()
      if (seq !== chartsRequestSeq.current || !ok) return
      if (query || hasFilter) {
        setCharts(list)
        setIsRecentList(false)
      } else {
        setCharts(sortRecentCharts(list).slice(0, 10))
        setIsRecentList(true)
      }
    } catch {
      // Список обновится при следующем поиске — не ломаем уже выполненную операцию.
    }
  }

  const applyFilterValueIds = async (nextIds) => {
    const run = async () => {
      setFilterValueIds(nextIds)
      await performSearch({ valueIds: nextIds })
    }
    if (dirtyRef.current) {
      setPendingDirtyAction({
        action: run,
        message: 'Сохранить изменения перед новым поиском? Несохранённые изменения будут потеряны.',
      })
      return
    }
    await run()
  }

  const toggleFilterValue = async (valueId) => {
    const key = String(valueId)
    const exists = filterValueIds.some(id => String(id) === key)
    const next = exists
      ? filterValueIds.filter(id => String(id) !== key)
      : [...filterValueIds, valueId]
    await applyFilterValueIds(next)
  }

  const clearFilterValues = async () => {
    if (!filterValueIds.length) return
    await applyFilterValueIds([])
  }

  const loadChart = async (chart) => {
    setActiveCurveId(null)
    setSelectedPoint(null)
    setPlotScale(null)
    setHistory({ past: [], future: [] })

    if (chart.curves !== undefined) {
      const xSF = chart.x_scale_factor ?? 1.0
      const ySF = chart.y_scale_factor ?? 1.0
      const dFX = chart.display_factor_x ?? 1.0
      const dFY = chart.display_factor_y ?? 1.0
      const ratio = {
        x: displayScaleRatio(dFX, xSF),
        y: displayScaleRatio(dFY, ySF),
      }
      // chart может быть локальным объектом только что созданного (ещё не перезагруженного
      // с бэкенда) графика — тогда x_min/x_max/y_min/y_max отсутствуют, есть только xDomain/yDomain
      const xMin = chart.x_min ?? chart.xDomain?.[0]
      const xMax = chart.x_max ?? chart.xDomain?.[1]
      const yMin = chart.y_min ?? chart.yDomain?.[0]
      const yMax = chart.y_max ?? chart.yDomain?.[1]
      const xDomain = [xMin * ratio.x, xMax * ratio.x]
      const yDomain = [yMin * ratio.y, yMax * ratio.y]

      setSelectedChart({
        ...chart,
        filters: normalizeChartFilters(chart.filters),
        style_links: chart.style_links && typeof chart.style_links === 'object'
          ? chart.style_links : {},
        xDomain,
        yDomain,
        scaleType: chart.scale_type ?? chart.scaleType,
      })
      setChartData(chart.curves.map(c => ({
        ...c,
        points: (c.points || []).map(p => ({
          x: p.x * ratio.x,
          y: p.y * ratio.y,
        })),
      })))
      normalizeLoadedExtras(chart, xDomain, yDomain)
      setBaselineResetTick(prev => prev + 1)
      setMode('view')
      return
    }

    setLoading(true)
    const { ok, data } = await selectionApi.fanChartDetail(chart.id)
    if (ok) {
      const xSF = data.x_scale_factor ?? 1.0
      const ySF = data.y_scale_factor ?? 1.0
      const dFX = data.display_factor_x ?? 1.0
      const dFY = data.display_factor_y ?? 1.0
      const ratio = {
        x: displayScaleRatio(dFX, xSF),
        y: displayScaleRatio(dFY, ySF),
      }
      const xDomain = [data.x_min * ratio.x, data.x_max * ratio.x]
      const yDomain = [data.y_min * ratio.y, data.y_max * ratio.y]

      const chartWithDomains = {
        ...data,
        filters: normalizeChartFilters(data.filters),
        style_links: data.style_links && typeof data.style_links === 'object'
          ? data.style_links : {},
        xDomain,
        yDomain,
        scaleType: data.scale_type,
      }

      setSelectedChart(chartWithDomains)
      setChartData(data.curves.map(c => ({
        ...c,
        points: (c.points || []).map(p => ({
          x: p.x * ratio.x,
          y: p.y * ratio.y,
        })),
      })))
      normalizeLoadedExtras(data, xDomain, yDomain)
      setBaselineResetTick(prev => prev + 1)
    }
    setLoading(false)
  }

  const handleSelectChart = async (chart, opts = {}) => {
    if (!opts.skipDirtyGuard && dirtyRef.current) {
      setPendingDirtyAction({
        action: () => loadChart(chart),
        message: 'Сохранить изменения перед переходом к другому графику? Несохранённые изменения будут потеряны.',
      })
      return
    }
    return loadChart(chart)
  }

  useEffect(() => {
    if (!pendingNetwork || !chartData || !selectedChart) return
    const { q, pv } = pendingNetwork
    const R = pv / (q * q)
    const xMin = selectedChart.x_min ?? 0.3
    const xMax = selectedChart.x_max ?? 10
    setNetworkCurve({
      id: 'network',
      curve_type: 'NETWORK',
      label: 'Сеть',
      color: '#6b7280',
      interpolation: 'linear',
      points: [
        { x: xMin, y: parseFloat((R * xMin * xMin).toFixed(2)) },
        { x: xMax, y: parseFloat((R * xMax * xMax).toFixed(2)) },
      ],
    })

    // ── Переключить в режим просмотра ──
    setMode('view')

    // ── Запросить точки пересечения ──
    selectionApi.fanChartOperatingPoint(selectedChart.id, q, pv).then(({ ok, data }) => {
      if (ok && data.success) {
        setOperatingPoint([
          { q, pv, is_target: true, in_working_zone: true },
          ...data.data,
        ])
      }
    })

    setPendingNetwork(null)
  }, [chartData, pendingNetwork, selectedChart])

  // ── Конфигурация: оси, слои, выноски ──────────────────────────────────

  const handleAxesChange = (nextAxes) => {
    recordHistory()
    const normalized = normalizeAxes(nextAxes, {
      xDomain: selectedChart?.xDomain,
      yDomain: selectedChart?.yDomain,
      scaleType: selectedChart?.scaleType ?? selectedChart?.scale_type ?? 'log',
      xLabel: selectedChart?.x_label,
      yLabel: selectedChart?.y_label,
      formulaVars: getChartFormulaVars(selectedChart),
    })
    setAxesState(normalized)
    const { xAxis, yAxis } = getPrimaryAxes(normalized)
    if (xAxis && yAxis) {
      setSelectedChart(prev => prev ? {
        ...prev,
        x_min: toStoredDomain(xAxis.min, prev.display_factor_x, prev.x_scale_factor),
        x_max: toStoredDomain(xAxis.max, prev.display_factor_x, prev.x_scale_factor),
        y_min: toStoredDomain(yAxis.min, prev.display_factor_y, prev.y_scale_factor),
        y_max: toStoredDomain(yAxis.max, prev.display_factor_y, prev.y_scale_factor),
        xDomain: [xAxis.min, xAxis.max],
        yDomain: [yAxis.min, yAxis.max],
        scaleType: yAxis.scale_type,
        scale_type: yAxis.scale_type,
        x_label: xAxis.label,
        y_label: yAxis.label,
      } : prev)
    }
  }

  const setAxes = handleAxesChange

  const setLayerSettings = (next) => {
    recordHistory()
    const updated = normalizeLayerSettings(
      typeof next === 'function' ? next(layerSettings) : next,
    )
    setLayerSettingsState(updated)
  }

  const setAnnotations = (next) => {
    setAnnotationsState(prev => normalizeAnnotations(
      typeof next === 'function' ? next(prev) : next,
    ))
  }

  const updateAnnotation = (id, patch, opts = {}) => {
    if (opts.record !== false) recordHistory()
    const touchesPosition = patch && ('label' in patch || 'anchor' in patch)
    const markManual = opts.manual ?? (touchesPosition && !opts.auto)
    setAnnotationsState(prev => prev.map(a => (
      a.id === id
        ? { ...a, ...patch, ...(markManual ? { manual: true } : {}) }
        : a
    )))
  }

  const setAnnotationManual = (id, manual, opts = {}) => {
    if (opts.record !== false) recordHistory()
    setAnnotationsState(prev => prev.map(a => (
      a.id === id ? { ...a, manual: Boolean(manual) } : a
    )))
  }

  const deleteAnnotation = (id) => {
    recordHistory()
    setAnnotationsState(prev => prev.filter(a => a.id !== id))
  }

  // Позиция автоматической метки кривой (drag&drop подписи на графике).
  // Храним отдельной служебной записью в annotations, чтобы она сохранялась
  // на бэкенде и переживала перезагрузку без изменения контракта API.
  const updateCurveLabelPosition = (curveId, placement, opts = {}) => {
    setAnnotationsState(prev => {
      const idx = prev.findIndex(a => (
        a.kind === 'curve_label' && String(a.curve_id) === String(curveId)
      ))
      if (!placement) return prev.filter((_, i) => i !== idx)
      const manual = opts.manual ?? placement.manual ?? true
      // Поддерживаем как { label, anchor }, так и просто { x, y }.
      const patch = (placement.label || placement.anchor)
        ? placement
        : { anchor: placement, label: placement }
      const existing = idx >= 0 ? prev[idx] : null
      const anchor = patch.anchor ?? existing?.anchor ?? patch.label
      const label = patch.label ?? existing?.label ?? patch.anchor
      if (existing) {
        return prev.map((a, i) => (
          i === idx
            ? {
              ...a,
              anchor: anchor ? { ...anchor } : null,
              label: { ...label },
              manual: Boolean(manual),
            }
            : a
        ))
      }
      return [...prev, {
        id: tempId('curve_label_'),
        kind: 'curve_label',
        text: '',
        curve_id: curveId,
        point_index: null,
        anchor: anchor ? { ...anchor } : null,
        label: { ...label },
        color: '',
        font_size: 11,
        show_leader: true,
        layer_type: null,
        manual: Boolean(manual),
      }]
    })
  }

  // Применяет результаты автораскладки ко всем подписям одной записью истории.
  const applyLabelLayout = (placements, opts = {}) => {
    if (!Array.isArray(placements) || !placements.length) return
    if (opts.recordHistory !== false) recordHistory()
    setAnnotationsState(prev => {
      let next = [...prev]
      for (const p of placements) {
        if (!p || !p.label) continue
        if (p.kind === 'annotation' && p.id != null) {
          next = next.map(a => (
            String(a.id) === String(p.id)
              ? {
                ...a,
                label: { ...p.label },
                ...(p.anchor ? { anchor: { ...p.anchor }, point_index: null } : {}),
                manual: false,
              }
              : a
          ))
        } else if (p.kind === 'curve' && p.curveId != null) {
          const idx = next.findIndex(a => (
            a.kind === 'curve_label' && String(a.curve_id) === String(p.curveId)
          ))
          if (idx >= 0) {
            next = next.map((a, i) => (
              i === idx
                ? {
                  ...a,
                  label: { ...p.label },
                  ...(p.anchor ? { anchor: { ...p.anchor } } : {}),
                  manual: false,
                }
                : a
            ))
          } else {
            next.push({
              id: tempId('curve_label_'),
              kind: 'curve_label',
              text: '',
              curve_id: p.curveId,
              point_index: null,
              anchor: p.anchor ? { ...p.anchor } : null,
              label: { ...p.label },
              color: '',
              font_size: 11,
              show_leader: true,
              layer_type: null,
              manual: false,
            })
          }
        }
      }
      return next
    })
  }

  // Сброс ручных правок: все подписи и якоря снова участвуют в автораскладке.
  const resetManualAnnotations = () => {
    const hasManual = (annotations || []).some(a => a && a.manual !== false)
    if (!hasManual) return false
    recordHistory()
    setAnnotationsState(prev => prev.map(a => (
      a && a.manual !== false ? { ...a, manual: false } : a
    )))
    return true
  }

  const addAnnotation = (preset = {}) => {
    recordHistory()
    const curve = preset.curve_id != null
      ? (chartData || []).find(c => String(c.id) === String(preset.curve_id))
      : (chartData || []).find(c => String(c.id) === String(activeCurveId))
       ?? (chartData || []).find(c => c.curve_type === activeLayer)
    let pointIndex = preset.point_index !== undefined ? preset.point_index : null
    if (
      curve && preset.point_index === undefined && pointIndex == null
      && selectedPoint && String(selectedPoint.curveId) === String(curve.id)
    ) {
      pointIndex = selectedPoint.pointIndex
    }
    // Концы кривой нельзя занимать якорем выноски: иначе точка
    // редактирования начала/конца кривой перекрыта.
    if (curve && pointIndex != null && curve.points?.length >= 2) {
      const idx = Number(pointIndex)
      if (!Number.isInteger(idx) || idx <= 0 || idx >= curve.points.length - 1) {
        pointIndex = null
      }
    }
    const point = curve && pointIndex != null ? curve.points?.[pointIndex] : null
    const { xAxis, yAxis } = getPrimaryAxes(axes)
    const anchor = {
      x: preset.anchor?.x ?? point?.x,
      y: preset.anchor?.y ?? point?.y,
    }
    if ((anchor.x == null || anchor.y == null) && curve && !point) {
      const interior = pickInteriorCurveAnchor(curve, axes)
      if (interior) {
        if (anchor.x == null) anchor.x = interior.x
        if (anchor.y == null) anchor.y = interior.y
      }
    }
    if (anchor.x == null) anchor.x = ((xAxis?.min ?? 0.3) + (xAxis?.max ?? 2)) / 2
    if (anchor.y == null) anchor.y = ((yAxis?.min ?? 60) + (yAxis?.max ?? 1000)) / 2
    const spread = (annotations.length % 5) * 0.03
    const label = {
      x: preset.label?.x ?? anchor.x + ((xAxis?.max ?? 2) - (xAxis?.min ?? 0.3)) * (0.08 + spread) * (xAxis?.scale_type === 'log' ? 0.3 : 1),
      y: preset.label?.y ?? anchor.y * (yAxis?.scale_type === 'log' ? 1.15 : 1.05),
    }
    const annotation = {
      id: preset.id ?? tempId('ann_'),
      text: preset.text ?? formatCurveLabel(curve),
      curve_id: preset.curve_id ?? curve?.id ?? null,
      point_index: preset.point_index !== undefined ? preset.point_index : (curve ? pointIndex : null),
      anchor,
      label,
      color: preset.color ?? curve?.color ?? layerSettings.layers?.[curve?.curve_type ?? activeLayer]?.color ?? '#111827',
      font_size: preset.font_size ?? 11,
      show_leader: preset.show_leader !== false,
      layer_type: preset.layer_type ?? curve?.curve_type ?? activeLayer,
      manual: preset.manual ?? false,
    }
    setAnnotationsState(prev => [...prev, annotation])
    return annotation
  }

  // ── Кривые: точка, копирование ────────────────────────────────────────

  const handleCurvesChange = (curves) => {
    setChartData(curves)
  }

  const handleAddPoint = (curveId, point) => {
    recordHistory()
    const curve = (chartData || []).find(c => String(c.id) === String(curveId))
    setChartData(prev => (prev || []).map(c => (
      String(c.id) === String(curveId)
        ? { ...c, points: [...(c.points || []), point] }
        : c
    )))
    if (curve) {
      setSelectedPoint({
        curveId,
        pointIndex: (curve.points?.length ?? 0),
      })
      setActiveCurveId(String(curveId))
    }
  }

  useEffect(() => {
    if (!traceMode) {
      setTraceResultVisible(false)
      setTraceBatchMode(false)
      setTraceBatchAnchors([])
      setTraceBatchPreview([])
    }
  }, [traceMode])

  const handleTraceClick = (pt) => {
    if (!pt) return
    if (traceBatchMode) {
      setTraceBatchAnchors(prev => [...prev, pt])
      setTraceBatchPreview([])
    } else {
      setTraceAnchors(prev => [...prev, pt])
    }
  }

  const handleApplyTracePoints = (points, { replace = false, curveType = null } = {}) => {
    if (!points?.length) return null
    const activeCurve = activeCurveId != null
      ? (chartData || []).find(c => String(c.id) === String(activeCurveId))
      : null
    const targetType = activeCurve?.curve_type ?? curveType ?? activeLayer
    if (activeCurve && layerSettings.layers?.[activeCurve.curve_type]?.locked) return null
    if (!activeCurve && layerSettings.layers?.[targetType]?.locked) return null
    recordHistory()
    if (!activeCurve) {
      // Если активная кривая не выбрана — создаём новую в выбранном слое.
      const id = tempId('curve_')
      const layerCount = (chartData || []).filter(c => c.curve_type === targetType).length
      const prefix = getLayerPrefix(targetType, layerSettings)
      const newCurve = {
        id,
        curve_type: targetType,
        label: prefix
          ? ensureCurveLabel(`${prefix}${layerCount + 1}`, targetType, layerSettings)
          : `Кривая ${layerCount + 1}`,
        param_value: null,
        param_unit: '',
        interpolation: 'spline',
        color: null,
        points: [...points].sort((a, b) => a.x - b.x),
      }
      setChartData(prev => [...(prev || []), newCurve])
      setActiveCurveId(id)
      if (targetType !== activeLayer) setActiveLayer(targetType)
      setSelectedPoint(null)
      setTraceResultVisible(true)
      return id
    }
    setChartData(prev => (prev || []).map(c => (
      String(c.id) === String(activeCurveId)
        ? {
          ...c,
          points: (replace ? [...points] : [...(c.points || []), ...points])
            .sort((a, b) => a.x - b.x),
          ...(replace ? { interpolation: 'spline' } : {}),
        }
        : c
    )))
    setSelectedPoint(null)
    setTraceResultVisible(true)
    return activeCurveId
  }

  const handleApplyTraceBatch = (results, { curveType = null } = {}) => {
    const valid = (Array.isArray(results) ? results : [])
      .map(item => (item && Array.isArray(item.points) ? item.points : item))
      .filter(points => Array.isArray(points) && points.length >= 2)
    if (!valid.length) return []
    const targetType = curveType ?? activeLayer
    if (layerSettings.layers?.[targetType]?.locked) return []
    recordHistory()
    const existingCount = (chartData || []).filter(c => c.curve_type === targetType).length
    const prefix = getLayerPrefix(targetType, layerSettings)
    const created = valid.map((points, idx) => {
      const num = existingCount + idx + 1
      return {
        id: tempId('curve_'),
        curve_type: targetType,
        label: prefix
          ? ensureCurveLabel(`${prefix}${num}`, targetType, layerSettings)
          : `Кривая ${num}`,
        param_value: null,
        param_unit: '',
        interpolation: 'spline',
        color: null,
        points: [...points].sort((a, b) => a.x - b.x),
      }
    })
    setChartData(prev => [...(prev || []), ...created])
    // Не выбираем одну из новых кривых, чтобы все результаты были видны одинаково.
    setActiveCurveId(null)
    if (targetType !== activeLayer) setActiveLayer(targetType)
    setSelectedPoint(null)
    setTraceResultVisible(true)
    return created.map(c => c.id)
  }

  const handleSelectCurve = (curveId) => {
    setActiveCurveId(String(curveId))
    const curve = (chartData || []).find(c => String(c.id) === String(curveId))
    if (curve?.curve_type) setActiveLayer(curve.curve_type)
    setSelectedPoint(null)
    setTraceAnchors([])
    setTracePreview(null)
    setTraceBatchAnchors([])
    setTraceBatchPreview([])
  }

  const handleSelectLayer = (layer) => {
    if (!layer) return
    const active = activeCurveId != null
      ? (chartData || []).find(c => String(c.id) === String(activeCurveId))
      : null
    // При смене слоя сбрасываем выбранную кривую из другого слоя, иначе
    // трассировка/добавление точек уйдут в старую кривую.
    if (active && active.curve_type !== layer) setActiveCurveId(null)
    setActiveLayer(layer)
    setSelectedPoint(null)
    setTraceAnchors([])
    setTracePreview(null)
    setTraceBatchAnchors([])
    setTraceBatchPreview([])
  }

  const handleUpdatePoint = (curveId, pointIndex, patch) => {
    recordHistory()
    setChartData(prev => (prev || []).map(c => {
      if (String(c.id) !== String(curveId)) return c
      const { xAxis, yAxis } = getLayerAxes(axes, c.curve_type)
      return {
        ...c,
        points: (c.points || []).map((p, i) => {
          if (i !== pointIndex) return p
          let x = patch.x !== undefined ? Number(patch.x) : p.x
          let y = patch.y !== undefined ? Number(patch.y) : p.y
          if (!Number.isFinite(x)) x = p.x
          if (!Number.isFinite(y)) y = p.y
          if (xAxis) {
            x = clampToDomain(x, xAxis)
            if (xAxis.scale_type === 'log' && x <= 0) x = p.x > 0 ? p.x : xAxis.min
          }
          if (yAxis) {
            y = clampToDomain(y, yAxis)
            if (yAxis.scale_type === 'log' && y <= 0) y = p.y > 0 ? p.y : yAxis.min
          }
          return { ...p, x: +x.toFixed(6), y: +y.toFixed(6) }
        }),
      }
    }))
  }

  const handleDeletePoint = (curveId, pointIndex) => {
    recordHistory()
    setChartData(prev => (prev || []).map(c => {
      if (String(c.id) !== String(curveId)) return c
      return { ...c, points: (c.points || []).filter((_, i) => i !== pointIndex) }
    }))
    setAnnotationsState(prev => prev.map(a => {
      if (String(a.curve_id) !== String(curveId) || a.point_index == null) return a
      if (a.point_index === pointIndex) return { ...a, point_index: null }
      if (a.point_index > pointIndex) return { ...a, point_index: a.point_index - 1 }
      return a
    }))
    setSelectedPoint(null)
  }

  const handleSelectPoint = (curveId, pointIndex) => {
    setSelectedPoint({ curveId, pointIndex })
    setActiveCurveId(String(curveId))
    const curve = (chartData || []).find(c => String(c.id) === String(curveId))
    if (curve?.curve_type) setActiveLayer(curve.curve_type)
  }

  const handleCurveUpdate = (curveId, patch) => {
    recordHistory()
    setChartData(prev => (prev || []).map(c => (
      String(c.id) === String(curveId) ? { ...c, ...patch } : c
    )))
  }

  const handleCurveTranslated = (curveId, points, annotationPatches = []) => {
    setChartData(prev => (prev || []).map(c => (
      String(c.id) === String(curveId) ? { ...c, points } : c
    )))
    if (annotationPatches.length) {
      const byId = new Map(annotationPatches.map(p => [String(p.id), p]))
      setAnnotationsState(prev => prev.map(a => {
        const patch = byId.get(String(a.id))
        return patch ? { ...a, ...patch } : a
      }))
    }
  }

  const handleDeleteCurve = (curveId) => {
    recordHistory()
    setChartData(prev => (prev || []).filter(c => String(c.id) !== String(curveId)))
    setAnnotationsState(prev => prev.filter(a => String(a.curve_id) !== String(curveId)))
    if (String(activeCurveId) === String(curveId)) setActiveCurveId(null)
    if (selectedPoint && String(selectedPoint.curveId) === String(curveId)) setSelectedPoint(null)
  }

  const handleCopyCurve = (curveId) => {
    const curve = (chartData || []).find(c => String(c.id) === String(curveId))
    if (!curve) return false
    const attached = annotations
      .filter(a => String(a.curve_id) === String(curve.id))
      .map(a => cloneJson(a))
    setCurveClipboard({ curve: cloneJson(curve), annotations: attached })
    return true
  }

  const pasteCurveFromClipboard = () => {
    if (!curveClipboard?.curve) return null
    recordHistory()
    const newCurveId = tempId('curve_')
    const pastedCurve = { ...cloneJson(curveClipboard.curve), id: newCurveId }
    const pastedAnnotations = (curveClipboard.annotations || []).map((a) => ({
      ...cloneJson(a),
      id: tempId('ann_'),
      curve_id: newCurveId,
      curve_id_original: undefined,
    }))
    setChartData(prev => [...(prev || []), pastedCurve])
    if (pastedAnnotations.length) setAnnotationsState(prev => [...prev, ...pastedAnnotations])
    setActiveCurveId(newCurveId)
    if (pastedCurve.curve_type) setActiveLayer(pastedCurve.curve_type)
    return pastedCurve
  }

  const handleDuplicateCurve = (curveId) => {
    const curve = (chartData || []).find(c => String(c.id) === String(curveId))
    if (!curve) return null
    recordHistory()
    const newCurveId = tempId('curve_')
    const copy = { ...cloneJson(curve), id: newCurveId }
    const attached = annotations
      .filter(a => String(a.curve_id) === String(curve.id))
      .map(a => ({ ...cloneJson(a), id: tempId('ann_'), curve_id: newCurveId }))
    setChartData(prev => [...(prev || []), copy])
    if (attached.length) setAnnotationsState(prev => [...prev, ...attached])
    setActiveCurveId(newCurveId)
    return copy
  }

  // ── Подложка и калибровка ─────────────────────────────────────────────

  const handleBackgroundUpload = async (file) => {
    if (!file) return { ok: false }
    setBackgroundUploading(true)
    const isTemp = !selectedChart?.id || String(selectedChart.id).startsWith('new_')

    if (isTemp) {
      if (backgroundImage?.startsWith('blob:')) URL.revokeObjectURL(backgroundImage)
      const url = URL.createObjectURL(file)
      setBackgroundImage(url)
      setPendingBackgroundFile(file)
      const dims = await loadImageDimensions(url)
      setBackgroundCalibration(dims ? createDefaultCalibration(dims.width, dims.height, axes) : null)
      setBackgroundUploading(false)
      return { ok: true, pending: true, url }
    }

    const { ok, data } = await selectionApi.fanChartUploadBackground(selectedChart.id, file)
    if (ok) {
      const url = normalizeBackgroundUrl(data?.data?.background_image ?? data?.background_image ?? null)
      setBackgroundImage(url)
      setPendingBackgroundFile(null)
      const dims = await loadImageDimensions(url)
      setBackgroundCalibration(dims ? createDefaultCalibration(dims.width, dims.height, axes) : null)
    }
    setBackgroundUploading(false)
    return { ok, data }
  }

  const handleBackgroundDelete = async () => {
    const isTemp = !selectedChart?.id || String(selectedChart.id).startsWith('new_')
    if (!isTemp) {
      await selectionApi.fanChartDeleteBackground(selectedChart.id)
    }
    if (backgroundImage?.startsWith('blob:')) URL.revokeObjectURL(backgroundImage)
    setBackgroundImage(null)
    setBackgroundCalibration(null)
    setPendingBackgroundFile(null)
    return { ok: true }
  }

  const applyCalibration = (calibration) => {
    recordHistory()
    const normalized = normalizeCalibration(calibration)
    setBackgroundCalibration(normalized)
    if (normalized) {
      const bounds = getCalibrationAxisValues(normalized)
      const hasCurves = Array.isArray(chartData) && chartData.length > 0
      const hasCustomScale = normalized.x.scale_type === 'piecewise'
        || normalized.y.scale_type === 'piecewise'
        || Boolean(normalized.x.manual) || Boolean(normalized.y.manual)
      // На графике с кривыми обычная калибровка подложки не должна перезаписывать
      // границы осей: иначе существующие кривые выходят из домена и исчезают.
      // Для кусочной/ручной шкалы синхронизируем оси, чтобы фон и шкала совпали.
      if (hasCurves && !hasCustomScale) return normalized
      const stripCustom = (axis) => {
        const next = { ...axis }
        delete next.piecewise
        delete next.step_value
        return next
      }
      const piecewisePatch = (calAxis, isX) => {
        if (calAxis?.scale_type !== 'piecewise') return null
        const plot = normalized.plot_px
        const fraction = isX
          ? (calAxis.break_px - plot.left) / (plot.right - plot.left)
          : (plot.bottom - calAxis.break_px) / (plot.bottom - plot.top)
        return {
          scale_type: 'piecewise',
          piecewise: {
            break_value: calAxis.break_value,
            break_fraction: fraction,
            low_scale_type: calAxis.low_scale_type,
            high_scale_type: calAxis.high_scale_type,
          },
        }
      }
      const manualPatch = (calAxis) => {
        if (!calAxis?.manual) return null
        return {
          scale_type: calAxis.scale_type,
          step_value: calAxis.step_value,
        }
      }
      const nextAxes = normalizeAxes({
        ...axes,
        items: axes.items.map(axis => {
          if (axis.id === axes.primary_x) {
            const pw = piecewisePatch(normalized.x, true)
            if (pw) {
              return {
                ...stripCustom(axis),
                ...pw,
                ...(bounds ? { min: bounds.xMin, max: bounds.xMax } : {}),
              }
            }
            const mp = manualPatch(normalized.x)
            if (mp) {
              return {
                ...stripCustom(axis),
                ...mp,
                ...(bounds ? { min: bounds.xMin, max: bounds.xMax } : {}),
              }
            }
            if (!hasCurves) {
              return {
                ...stripCustom(axis),
                scale_type: normalized.x.scale_type,
                ...(bounds ? { min: bounds.xMin, max: bounds.xMax } : {}),
              }
            }
            return axis
          }
          if (axis.id === axes.primary_y) {
            const pw = piecewisePatch(normalized.y, false)
            if (pw) {
              return {
                ...stripCustom(axis),
                ...pw,
                ...(bounds ? { min: bounds.yMin, max: bounds.yMax } : {}),
              }
            }
            const mp = manualPatch(normalized.y)
            if (mp) {
              return {
                ...stripCustom(axis),
                ...mp,
                ...(bounds ? { min: bounds.yMin, max: bounds.yMax } : {}),
              }
            }
            if (!hasCurves) {
              return {
                ...stripCustom(axis),
                scale_type: normalized.y.scale_type,
                ...(bounds ? { min: bounds.yMin, max: bounds.yMax } : {}),
              }
            }
            return axis
          }
          return axis
        }),
      }, { formulaVars: getChartFormulaVars(selectedChart) })
      setAxesState(nextAxes)
      const nextPrimary = getPrimaryAxes(nextAxes)
      const nextXAxis = nextPrimary.xAxis
      const nextYAxis = nextPrimary.yAxis
      const meshScaleType = (axis, fallback) => (
        axis?.scale_type === 'piecewise'
          ? (axis.piecewise?.high_scale_type ?? fallback)
          : (axis?.scale_type ?? fallback)
      )
      const metaScaleType = meshScaleType(nextYAxis, normalized.y.scale_type)
      setSelectedChart(prev => prev ? {
        ...prev,
        ...(nextXAxis && nextYAxis ? {
          x_min: toStoredDomain(nextXAxis.min, prev.display_factor_x, prev.x_scale_factor),
          x_max: toStoredDomain(nextXAxis.max, prev.display_factor_x, prev.x_scale_factor),
          y_min: toStoredDomain(nextYAxis.min, prev.display_factor_y, prev.y_scale_factor),
          y_max: toStoredDomain(nextYAxis.max, prev.display_factor_y, prev.y_scale_factor),
          xDomain: [nextXAxis.min, nextXAxis.max],
          yDomain: [nextYAxis.min, nextYAxis.max],
          x_label: nextXAxis.label,
          y_label: nextYAxis.label,
        } : {}),
        scaleType: metaScaleType,
        scale_type: metaScaleType,
      } : prev)
    }
    return normalized
  }

  // ── Сохранение ────────────────────────────────────────────────────────

  const handleSave = async () => {
    if (!selectedChart?.id || String(selectedChart.id).startsWith('new_')) {
      // Новый график — создаём через API
      const { ok, data } = await selectionApi.fanChartCreate({
        product_external_id: selectedChart.product_external_id || productId || '',
        d_ratio: selectedChart.d_ratio,
        temperature: selectedChart.temperature,
        source_page: selectedChart.source_page || null,
        x_min: selectedChart.xDomain?.[0] ?? 0.3,
        x_max: selectedChart.xDomain?.[1] ?? 2.0,
        y_min: selectedChart.yDomain?.[0] ?? 60,
        y_max: selectedChart.yDomain?.[1] ?? 1000,
        scale_type: selectedChart.scaleType ?? 'log',
      })
      if (!ok) return false
      const realId = data.id
      const realChart = { ...selectedChart, id: realId }
      setSelectedChart(realChart)
      setCharts(prev => prev.map(c =>
        c.id === selectedChart.id ? { ...c, id: realId } : c
      ))
      const pendingLinks = selectedChart.style_links && typeof selectedChart.style_links === 'object'
        ? selectedChart.style_links : null
      if (pendingLinks && Object.keys(pendingLinks).length) {
        const linksRes = await selectionApi.fanChartSetStylesLinks(realId, pendingLinks)
        if (linksRes?.ok) {
          const payload = linksRes.data?.data ?? linksRes.data
          const links = payload?.links ?? payload?.style_links ?? payload
          if (links && typeof links === 'object') {
            setSelectedChart(prev => (prev ? { ...prev, style_links: links } : prev))
          }
        }
      }
      if (pendingBackgroundFile) {
        const upload = await selectionApi.fanChartUploadBackground(realId, pendingBackgroundFile)
        if (upload.ok) {
          const url = normalizeBackgroundUrl(
            upload.data?.data?.background_image ?? upload.data?.background_image ?? null,
          )
          if (url) setBackgroundImage(url)
          setPendingBackgroundFile(null)
        }
      }
      return await doSaveCurves(realId, realChart)
    }
    return await doSaveCurves(selectedChart.id, selectedChart)
  }

  // Единый сборщик payload для сохранения графика и «Сохранить как копию».
  // remapAllCurves: в копии все кривые создаются заново (id=null + client_id),
  // а ссылки выносок/позиций меток переводятся на новые client_id.
  const buildSavePayload = (chart, { remapAllCurves = false } = {}) => {
    // Повторная нормализация перед сохранением: даже если в состоянии
    // оказались битые log-оси (min/max <= 0), в payload они не попадут.
    const safeAxes = normalizeAxes(axes, {
      xDomain: [chart.x_min ?? chart.xDomain?.[0] ?? 0.3, chart.x_max ?? chart.xDomain?.[1] ?? 2],
      yDomain: [chart.y_min ?? chart.yDomain?.[0] ?? 60, chart.y_max ?? chart.yDomain?.[1] ?? 1000],
      scaleType: chart.scaleType ?? chart.scale_type ?? 'log',
      xLabel: chart.x_label,
      yLabel: chart.y_label,
      formulaVars: getChartFormulaVars(chart),
    })
    const { xAxis, yAxis } = getPrimaryAxes(safeAxes)
    const safeBound = (axis, value, fallback, edge) => {
      const raw = value ?? fallback
      if (axis?.scale_type === 'log' && !(Number(raw) > 0)) {
        const axisValue = edge === 'max' ? axis.max : axis.min
        return Number(axisValue) > 0 ? axisValue : fallback
      }
      return raw
    }
    const curves = chartData || []
    let curveIdMap = null
    if (remapAllCurves) {
      curveIdMap = new Map()
      for (const c of curves) curveIdMap.set(String(c.id), tempId('curve_'))
    }

    let payloadAnnotations
    let deferredAnnotations = false
    if (curveIdMap) {
      payloadAnnotations = (annotations || []).map(a => {
        if (a.curve_id == null) return a
        const mapped = curveIdMap.get(String(a.curve_id))
        return mapped
          ? { ...a, curve_id: mapped }
          : { ...a, curve_id: null, point_index: null }
      })
    } else {
      const tempCurveIds = new Set(
        curves.filter(c => isTempId(c.id)).map(c => String(c.id)),
      )
      payloadAnnotations = (annotations || []).filter(a => !(
        a.curve_id != null && tempCurveIds.has(String(a.curve_id))
      ))
      deferredAnnotations = payloadAnnotations.length !== (annotations || []).length
    }

    const serializeCurve = (c, id, clientId) => ({
      id,
      client_id: clientId,
      curve_type: c.curve_type,
      label: c.label,
      param_value: c.param_value ?? null,
      param_unit: c.param_unit ?? '',
      color: c.color ?? '',
      interpolation: c.interpolation ?? 'spline',
      points: (c.points || []).map(p => ({ x: p.x, y: p.y })),
    })

    const payload = {
      product_external_id: chart.product_external_id ?? '',
      ...(chart.d_ratio != null ? { d_ratio: chart.d_ratio } : {}),
      ...(chart.temperature != null ? { temperature: chart.temperature } : {}),
      rpm: chart.rpm ?? null,
      source_page: chart.source_page ?? null,
      // chart.x_min и т.п. отсутствуют сразу после создания нового графика (там только
      // xDomain/yDomain из CreateChartModal) — падать в них, а не в дефолты, иначе только
      // что сохранённые границы графика молча перезатираются обратно на 0.3/2/60/1000
      x_min: safeBound(xAxis, chart.x_min ?? xAxis?.min ?? chart.xDomain?.[0], 0.3, 'min'),
      x_max: safeBound(xAxis, chart.x_max ?? xAxis?.max ?? chart.xDomain?.[1], 2.0, 'max'),
      y_min: safeBound(yAxis, chart.y_min ?? yAxis?.min ?? chart.yDomain?.[0], 60, 'min'),
      y_max: safeBound(yAxis, chart.y_max ?? yAxis?.max ?? chart.yDomain?.[1], 1000, 'max'),
      scale_type: chart.scaleType ?? chart.scale_type ?? yAxis?.scale_type ?? 'log',
      x_label: chart.x_label ?? xAxis?.label ?? 'Q, тыс.м³/ч',
      y_label: chart.y_label ?? yAxis?.label ?? 'Pv, Па',
      x_scale_factor: chart.x_scale_factor ?? 1.0,
      y_scale_factor: chart.y_scale_factor ?? 1.0,
      display_factor_x: chart.display_factor_x ?? 1.0,
      display_factor_y: chart.display_factor_y ?? 1.0,
      axes: safeAxes,
      layer_settings: normalizeLayerSettings(layerSettings),
      background_calibration: backgroundCalibration ?? {},
      annotations: payloadAnnotations,
      curves: curves.map(c => (
        curveIdMap
          ? serializeCurve(c, null, curveIdMap.get(String(c.id)))
          : serializeCurve(c, isTempId(c.id) ? null : c.id, isTempId(c.id) ? c.id : undefined)
      )),
    }
    return { payload, deferredAnnotations }
  }

  const doSaveCurves = async (chartId, chart) => {
    setSaving(true)
    const { payload, deferredAnnotations } = buildSavePayload(chart)

    const { ok, data } = await selectionApi.fanChartSave(chartId, payload)
    const savedOk = ok && data?.success !== false
    if (savedOk) {
      // Сразу обновляем карточку в списке/последних графиках: свежие
      // метаданные и порядок, но без кэша кривых — при возврате к графику
      // detail перечитается с сервера.
      const savedEntry = chartListEntry(chart, {
        id: chartId,
        product_external_id: payload.product_external_id,
        d_ratio: payload.d_ratio,
        temperature: payload.temperature,
        rpm: payload.rpm,
        source_page: payload.source_page,
        x_min: payload.x_min,
        x_max: payload.x_max,
        y_min: payload.y_min,
        y_max: payload.y_max,
        scale_type: payload.scale_type,
        x_label: payload.x_label,
        y_label: payload.y_label,
        x_scale_factor: payload.x_scale_factor,
        y_scale_factor: payload.y_scale_factor,
        display_factor_x: payload.display_factor_x,
        display_factor_y: payload.display_factor_y,
        axes: payload.axes,
        layer_settings: payload.layer_settings,
        background_calibration: payload.background_calibration,
        annotations: payload.annotations,
        updated_at: new Date().toISOString(),
      })
      setCharts(prev => {
        const idx = prev.findIndex(c => String(c.id) === String(chartId))
        const next = idx >= 0
          ? prev.map((c, i) => (i === idx ? chartListEntry(c, savedEntry) : c))
          : [...prev, savedEntry]
        return isRecentList ? sortRecentCharts(next).slice(0, 10) : next
      })
      if (selectedChart && String(selectedChart.id) === String(chartId)) {
        setSelectedChart(prev => (prev ? { ...prev, ...savedEntry } : prev))
      }
      const resultData = data?.data ?? data
      const mapping = Array.isArray(resultData?.curves) ? resultData.curves : []
      let nextChartData = chartData || []
      let nextAnnotations = annotations
      if (mapping.length) {
        const idMap = new Map()
        for (const item of mapping) {
          if (item?.client_id != null && item?.id != null) {
            idMap.set(String(item.client_id), item.id)
          }
        }
        if (idMap.size) {
          nextChartData = nextChartData.map(c => (
            idMap.has(String(c.id)) ? { ...c, id: idMap.get(String(c.id)) } : c
          ))
          nextAnnotations = nextAnnotations.map(a => (
            a.curve_id != null && idMap.has(String(a.curve_id))
              ? { ...a, curve_id: idMap.get(String(a.curve_id)) }
              : a
          ))
          setChartData(nextChartData)
          setAnnotationsState(nextAnnotations)
          if (activeCurveId != null && idMap.has(String(activeCurveId))) {
            setActiveCurveId(idMap.get(String(activeCurveId)))
          }
          if (selectedPoint && idMap.has(String(selectedPoint.curveId))) {
            setSelectedPoint({ ...selectedPoint, curveId: idMap.get(String(selectedPoint.curveId)) })
          }
        }
      }
      if (deferredAnnotations) {
        // Второй проход: выноски, привязанные к только что созданным кривым
        const second = await selectionApi.fanChartSave(chartId, { annotations: nextAnnotations })
        const secondOk = second.ok && second.data?.success !== false
        setSaving(false)
        setSaveStatus(secondOk ? 'ok' : 'error')
        if (secondOk) setBaselineResetTick(prev => prev + 1)
        setTimeout(() => setSaveStatus(null), 3000)
        return secondOk
      }
    }
    setSaving(false)
    setSaveStatus(savedOk ? 'ok' : 'error')
    if (savedOk) setBaselineResetTick(prev => prev + 1)
    setTimeout(() => setSaveStatus(null), 3000)
    return savedOk
  }

  const filterErrorText = (res, fallback) => {
    const err = res?.data?.error
    if (typeof err === 'string' && err) return err
    if (err && typeof err === 'object') return err.message || fallback
    return res?.data?.message || fallback
  }

  const handleAttachFilter = async (filter) => {
    const chart = selectedChart
    if (!chart?.id || String(chart.id).startsWith('new_')) {
      return { ok: false, error: 'Сначала сохраните график' }
    }
    if (!filter?.id) return { ok: false, error: 'Фильтр не выбран' }
    const res = await selectionApi.fanChartAddFilter(chart.id, filter.id)
    if (!res?.ok || res.data?.success === false) {
      return { ok: false, error: filterErrorText(res, 'Не удалось привязать фильтр') }
    }
    const attached = res.data?.filter ?? filter
    setSelectedChart(prev => (
      prev ? { ...prev, filters: mergeChartFilter(prev.filters, attached) } : prev
    ))
    setCharts(prev => prev.map(c => (
      String(c.id) === String(chart.id)
        ? { ...c, filters: mergeChartFilter(c.filters, attached) }
        : c
    )))
    return { ok: true, filter: attached }
  }

  const handleRemoveFilter = async (filterId) => {
    const chart = selectedChart
    if (!chart?.id || String(chart.id).startsWith('new_')) {
      return { ok: false, error: 'График ещё не сохранён' }
    }
    const res = await selectionApi.fanChartRemoveFilter(chart.id, filterId)
    if (!res?.ok || res.data?.success === false) {
      return { ok: false, error: filterErrorText(res, 'Не удалось убрать фильтр') }
    }
    setSelectedChart(prev => (
      prev ? { ...prev, filters: removeChartFilter(prev.filters, filterId) } : prev
    ))
    setCharts(prev => prev.map(c => (
      String(c.id) === String(chart.id)
        ? { ...c, filters: removeChartFilter(c.filters, filterId) }
        : c
    )))
    return { ok: true }
  }

  const handleAutoBindFilters = async (options = {}) => {
    const chart = selectedChart
    if (!chart?.id || String(chart.id).startsWith('new_')) {
      return { ok: false, error: 'Сначала сохраните график' }
    }
    const res = await selectionApi.autoBindChartFilters(chart.id, options)
    if (!res?.ok || res.data?.success === false) {
      return { ok: false, error: filterErrorText(res, 'Не удалось подобрать фильтры') }
    }
    const payload = res.data?.data ?? res.data
    const nextFilters = normalizeChartFilters(payload?.filters)
    setSelectedChart(prev => (
      prev && String(prev.id) === String(chart.id)
        ? { ...prev, filters: nextFilters }
        : prev
    ))
    setCharts(prev => prev.map(c => (
      String(c.id) === String(chart.id)
        ? { ...c, filters: nextFilters }
        : c
    )))
    return { ok: true, data: payload }
  }

  const handleAutoBindAllFilters = async (options = {}) => {
    const res = await selectionApi.autoBindAllChartFilters(options)
    if (!res?.ok || res.data?.success === false) {
      return { ok: false, error: filterErrorText(res, 'Не удалось выполнить автопривязку') }
    }
    const payload = res.data?.data ?? res.data
    const chart = selectedChart
    if (
      chart?.id
      && !String(chart.id).startsWith('new_')
      && typeof selectionApi.fanChartFilters === 'function'
    ) {
      try {
        const filtersRes = await selectionApi.fanChartFilters(chart.id)
        if (filtersRes?.ok) {
          const nextFilters = normalizeChartFilters(
            filtersRes.data?.filters ?? filtersRes.data?.data?.filters,
          )
          setSelectedChart(prev => (
            prev && String(prev.id) === String(chart.id)
              ? { ...prev, filters: nextFilters }
              : prev
          ))
        }
      } catch {
        // Список ниже всё равно перечитается; фильтры выбранного графика обновятся при выборе.
      }
    }
    await refreshChartList()
    return { ok: true, data: payload }
  }

  const handleDeleteChart = async () => {
    const chart = selectedChart
    if (!chart?.id) return { ok: false, error: 'График не выбран' }
    const idStr = String(chart.id)
    const isTemp = idStr.startsWith('new_')
    if (!isTemp) {
      const res = await selectionApi.fanChartDelete(chart.id)
      if (!res?.ok || res.data?.success === false) {
        return { ok: false, error: filterErrorText(res, 'Не удалось удалить график') }
      }
    }
    if (backgroundImage?.startsWith('blob:')) URL.revokeObjectURL(backgroundImage)
    setCharts(prev => prev.filter(c => String(c.id) !== idStr))
    setSelectedChart(null)
    setChartData(null)
    setActiveCurveId(null)
    setMode('view')
    setPendingDirtyAction(null)
    resetChartExtras()
    setHistory({ past: [], future: [] })
    setSaveStatus(null)
    setIsDirty(false)
    return { ok: true }
  }

  const setChartStyleLink = async (purpose, presetId) => {
    if (!selectedChart?.id) return { ok: false, error: 'График не выбран' }
    const idValue = presetId == null || presetId === '' ? null : Number(presetId)
    const prevLinks = selectedChart.style_links && typeof selectedChart.style_links === 'object'
      ? selectedChart.style_links : {}
    const nextLinks = { ...prevLinks }
    if (idValue == null) delete nextLinks[purpose]
    else nextLinks[purpose] = idValue
    const isTemp = String(selectedChart.id).startsWith('new_')
    if (isTemp) {
      setSelectedChart(prev => (prev ? { ...prev, style_links: nextLinks } : prev))
      return { ok: true, links: nextLinks }
    }
    const res = await selectionApi.fanChartSetStylesLinks(selectedChart.id, { [purpose]: idValue })
    if (!res?.ok || res.data?.success === false) {
      return { ok: false, error: res?.data?.error?.message || res?.data?.detail || 'Не удалось привязать стиль' }
    }
    const payload = res.data?.data ?? res.data
    const links = payload?.links ?? payload?.style_links ?? payload
    const resolvedLinks = links && typeof links === 'object' ? links : nextLinks
    setSelectedChart(prev => (prev ? { ...prev, style_links: resolvedLinks } : prev))
    return { ok: true, links: resolvedLinks }
  }

  const editorStyleInfo = resolveStyleForPurpose(
    stylePresets,
    selectedChart?.style_links,
    'editor',
  )
  const editorStyle = editorStyleInfo?.style ?? null
  const editorStylePreset = editorStyleInfo?.preset ?? null

  const handleChartCreated = (chart) => {
    const withFilters = {
      ...chart,
      filters: normalizeChartFilters(chart.filters),
      style_links: chart.style_links && typeof chart.style_links === 'object'
        ? chart.style_links : {},
    }
    setCharts(prev => [...prev, withFilters])
    setShowCreateChart(false)
    handleSelectChart(withFilters)
  }

  const handleCurveAdded = (curve) => {
    recordHistory()
    const normalized = {
      ...curve,
      label: ensureCurveLabel(curve.label, curve.curve_type, layerSettings),
    }
    setChartData(prev => [...(prev || []), normalized])
    setActiveCurveId(curve.id)
    if (curve.curve_type) setActiveLayer(curve.curve_type)
    setEditTool('add')
  }

  const handleDuplicateChart = async (overrides = {}) => {
    if (!selectedChart?.id || String(selectedChart.id).startsWith('new_')) {
      return { ok: false, data: null }
    }
    setDuplicating(true)
    const { ok, data } = await selectionApi.fanChartDuplicate(selectedChart.id, overrides)
    if (!ok || data?.success === false) {
      setDuplicating(false)
      return { ok: false, data }
    }
    let chart = data?.data ?? data
    if (!chart?.curves) {
      const detail = await selectionApi.fanChartDetail(chart.id)
      if (detail.ok) chart = detail.data
    }
    let withId = { ...chart, id: chart.id }
    // «Сохранить как копию» переносит в копию текущее состояние редактора,
    // включая ещё не сохранённые изменения исходного графика.
    try {
      const copyChart = { ...selectedChart, ...withId, id: withId.id }
      const { payload: copyPayload } = buildSavePayload(copyChart, { remapAllCurves: true })
      const saved = await selectionApi.fanChartSave(withId.id, copyPayload)
      if (saved?.ok && saved.data?.success !== false) {
        const fresh = await selectionApi.fanChartDetail(withId.id)
        if (fresh?.ok && fresh.data) withId = { ...fresh.data, id: withId.id }
      }
    } catch {
      // Копия из сохранённого состояния уже создана — переключаемся на неё.
    }
    setDuplicating(false)
    setCharts(prev => [
      ...prev.filter(c => String(c.id) !== String(withId.id)),
      chartListEntry(withId),
    ])
    await handleSelectChart(withId)
    return { ok: true, chart: withId }
  }

  const editableSnapshot = useMemo(() => buildEditableSnapshot({
    chartData,
    axes,
    layerSettings,
    annotations,
    backgroundCalibration,
    selectedChart,
  }), [chartData, axes, layerSettings, annotations, backgroundCalibration, selectedChart])
  const editableSignature = useMemo(
    () => snapshotSignature(editableSnapshot),
    [editableSnapshot],
  )

  useEffect(() => {
    const idStr = selectedChart?.id != null ? String(selectedChart.id) : null
    if (!idStr || chartData == null) {
      activeChartIdRef.current = null
      baselineSignatureRef.current = null
      lastBaselineTickRef.current = baselineResetTick
      setIsDirty(false)
      return
    }
    if (
      lastBaselineTickRef.current !== baselineResetTick
      || activeChartIdRef.current !== idStr
      || baselineSignatureRef.current == null
    ) {
      lastBaselineTickRef.current = baselineResetTick
      activeChartIdRef.current = idStr
      baselineSignatureRef.current = editableSignature
      setIsDirty(false)
      return
    }
    const dirty = editableSignature !== baselineSignatureRef.current
    setIsDirty(prev => (prev === dirty ? prev : dirty))
  }, [editableSignature, selectedChart?.id, chartData, baselineResetTick])

  const confirmDirtySave = async () => {
    const pending = pendingDirtyAction
    if (!pending) return false
    const saved = await handleSave()
    if (!saved) return false
    setPendingDirtyAction(null)
    await pending.action?.()
    return true
  }

  const leaveDirtyAction = () => {
    const pending = pendingDirtyAction
    setPendingDirtyAction(null)
    return pending?.action?.()
  }

  const cancelDirtyAction = () => setPendingDirtyAction(null)

  const xScaleFactor = selectedChart?.x_scale_factor ?? 1.0
  const yScaleFactor = selectedChart?.y_scale_factor ?? 1.0
  const xDisplayRatio = displayScaleRatio(selectedChart?.display_factor_x, xScaleFactor)
  const yDisplayRatio = displayScaleRatio(selectedChart?.display_factor_y, yScaleFactor)

  // Домены из выбранного графика или дефолт
  const xDomain = selectedChart?.xDomain ?? [
    (selectedChart?.x_min ?? 0.3) * xDisplayRatio,
    (selectedChart?.x_max ?? 2) * xDisplayRatio,
  ]
  const yDomain = selectedChart?.yDomain ?? [
    (selectedChart?.y_min ?? 60) * yDisplayRatio,
    (selectedChart?.y_max ?? 1000) * yDisplayRatio,
  ]
  const scaleType = selectedChart?.scaleType ?? selectedChart?.scale_type ?? 'log'
  const scaleRatio = selectedChart?.scale_ratio ?? null

  const formulaVars = useMemo(
    () => getChartFormulaVars(selectedChart),
    [selectedChart],
  )
  const chartHeight = window.innerHeight - 340
  // Ширину поля больше не ограничиваем legacy scale_ratio: раньше он задавал
  // «портретную» ширину SVG (height / ratio) и график оставался маленьким
  // островком посреди пустого поля, а изменение только одной оси меняло
  // пропорции всей картинки. Теперь доступна вся ширина области редактора,
  // а пропорции поля (если есть калиброванная подложка) берутся из её
  // plot_px, то есть не зависят от текущих min/max осей.
  const chartWidth = chartSize.width

  return {
    productId, setProductId,
    filterValueIds, toggleFilterValue, clearFilterValues, applyFilterValueIds,
    charts, setCharts, isRecentList,
    selectedChart, setSelectedChart,
    chartData, setChartData,
    loading,
    mode, setMode,
    showCreateChart, setShowCreateChart,
    showAddCurve, setShowAddCurve,
    activeCurveId, setActiveCurveId,
    editTool, setEditTool,
    saving, saveStatus,
    networkCurve, setNetworkCurve,
    operatingPoint, setOperatingPoint,
    containerRef,
    chartBoxRef,
    pendingNetwork, setPendingNetwork,
    showSaveConfirm, setShowSaveConfirm,
    showAxisSettings, setShowAxisSettings,
    allCurves,
    handleSearch,
    handleSelectChart,
    handleSave,
    handleChartCreated,
    handleDeleteChart,
    handleAttachFilter, handleRemoveFilter,
    handleAutoBindFilters, handleAutoBindAllFilters,
    handleCurvesChange,
    handleAddPoint,
    handleCurveAdded,
    xScaleFactor, yScaleFactor,
    xDomain, yDomain, scaleType, scaleRatio,
    chartWidth, chartHeight,
    plotScale, handlePlotScaleChange,
    stylePresets, reloadStylePresets, setChartStyleLink, editorStyle, editorStylePreset,
    formulaVars,
    layers, reloadLayers, layerPresets, reloadLayerPresets,
    stylePurposes, reloadStylePurposes,

    // Расширенное состояние
    axes, setAxes,
    layerSettings, setLayerSettings,
    annotations, setAnnotations,
    activeLayer, setActiveLayer,
    selectedPoint, setSelectedPoint,
    handleAxesChange,
    updateAnnotation, deleteAnnotation, addAnnotation, updateCurveLabelPosition,
    setAnnotationManual, applyLabelLayout, resetManualAnnotations,
    handleUpdatePoint, handleDeletePoint, handleSelectPoint,
    handleCurveUpdate, handleCurveTranslated, handleDeleteCurve, handleSelectCurve, handleSelectLayer,
    handleInsertPoint: handleAddPoint,
    handleApplyTracePoints,
    handleApplyTraceBatch,
    handleTraceClick,
    handleCopyCurve, pasteCurveFromClipboard, handleDuplicateCurve,
    curveClipboard,

    backgroundImage, backgroundCalibration, showBackground, setShowBackground,
    backgroundOpacity, setBackgroundOpacity, backgroundUploading,
    pendingBackgroundFile, handleBackgroundUpload, handleBackgroundDelete,
    applyCalibration,

    traceMode, setTraceMode,
    traceAnchors, setTraceAnchors,
    tracePreview, setTracePreview,
    traceBatchMode, setTraceBatchMode,
    traceBatchAnchors, setTraceBatchAnchors,
    traceBatchPreview, setTraceBatchPreview,
    traceResultVisible,

    duplicating, handleDuplicateChart,
    recordHistory,
    undo, redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    isDirty,
    pendingDirtyAction,
    requestDirtyGuard,
    confirmDirtySave,
    leaveDirtyAction,
    cancelDirtyAction,
  }
}
