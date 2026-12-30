/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from 'react'
import FanChartEditor from '../../components/common/FanChartEditor'
import ConfirmModal from '../../components/common/ConfirmModal'
import NetworkCurvePanel from '../../components/fanchart/NetworkCurvePanel'
import AxisSettingsPanel from '../../components/fanchart/AxisSettingsPanel'
import CreateChartModal from '../../components/fanchart/CreateChartModal'
import AddCurveModal from '../../components/fanchart/AddCurveModal'
import FanChartLegend from '../../components/fanchart/FanChartLegend'
import LayersPanel from '../../components/fanchart/LayersPanel'
import CurvesPanel from '../../components/fanchart/CurvesPanel'
import AnnotationsPanel from '../../components/fanchart/AnnotationsPanel'
import BackgroundPanel from '../../components/fanchart/BackgroundPanel'
import TracingPanel from '../../components/fanchart/TracingPanel'
import PointInspector from '../../components/fanchart/PointInspector'
import DuplicateChartModal from '../../components/fanchart/DuplicateChartModal'
import ChartInfoModal from '../../components/fanchart/ChartInfoModal'
import ChartFiltersPanel from '../../components/fanchart/ChartFiltersPanel'
import ChartStyleEditorModal from '../../components/fanchart/ChartStyleEditorModal'
import LayerEditorModal from '../../components/fanchart/LayerEditorModal'
import TagFilterPanel from '../../components/fanchart/TagFilterPanel'
import CurveNameModal from '../../components/fanchart/CurveNameModal'
import { selectionApi } from '../../api/selection'
import { axisScaleSpan, getPrimaryAxes } from './chartMath'
import { normalizeAxes, normalizeLayerSettings, normalizeLineType, ensureCurveLabel, getCurveLabelPlaceholder, isCurveLabelPlacement } from './chartConfig'
import { applyStyleToAxes, getStyleChartHeight, resolveStyleForPurpose } from './stylePresets'
import { mergeAxesStructure } from './axisStructure'
import { getChartFormulaVars } from './chartFormulaVars'
import { filterChipLabel, normalizeChartFilters } from './filterTags'
import { getCachedOcr, mergeOcrItems, setCachedOcr } from './ocrCache'
import {
  imageDataToObjectUrl,
  loadImagePixels,
  removeGridLines,
} from './imageTracing'
import {
  exportChartPdfCmyk,
  exportChartSvg,
  safeExportFileName,
} from './exportChart'

const LAYER_STYLE_FIELDS = ['color', 'opacity', 'line_width', 'line_type', 'label_font_size', 'label_line_width']

function toStoredDomain(value, displayFactor, scaleFactor) {
  const d = Number(displayFactor)
  const s = Number(scaleFactor)
  const ratio = Number.isFinite(d) && d > 0 && Number.isFinite(s) && s > 0 ? d / s : 1
  return Number(value) / ratio
}

function withAxisStyle(axes, style) {
  if (!style || typeof style !== 'object') return axes
  return { ...axes, style: { ...(axes.style ?? {}), ...style } }
}

function mergeLayerAppearance(targetLayerSettings, sourceLayers) {
  const target = normalizeLayerSettings(targetLayerSettings)
  if (!sourceLayers || typeof sourceLayers !== 'object') return target
  const layers = { ...target.layers }
  for (const type of Object.keys(layers)) {
    const src = sourceLayers[type]
    if (!src || typeof src !== 'object') continue
    const next = { ...layers[type] }
    for (const field of LAYER_STYLE_FIELDS) {
      const value = src[field]
      if (field === 'opacity') {
        const n = Number(value)
        if (Number.isFinite(n)) next.opacity = Math.max(0, Math.min(1, n))
      } else if (field === 'line_type') {
        if (typeof value === 'string' && value) next.line_type = normalizeLineType(value)
      } else if (field === 'color') {
        if (typeof value === 'string' && value) next.color = value
      } else {
        const n = Number(value)
        if (Number.isFinite(n) && n > 0) next[field] = n
      }
    }
    layers[type] = next
  }
  return { ...target, layers }
}

function annotationLayerType(annotation, curves) {
  if (annotation?.layer_type) return annotation.layer_type
  const curve = (curves || []).find(c => String(c.id) === String(annotation?.curve_id))
  return curve?.curve_type ?? 'PRESSURE'
}

function collectAnnotationStyleByLayer(annotations, curves) {
  const stats = new Map()
  for (const a of annotations || []) {
    if (!a || a.kind === 'curve_label') continue
    const layerType = annotationLayerType(a, curves)
    const entry = stats.get(layerType) ?? { colors: {}, fonts: {} }
    if (typeof a.color === 'string' && a.color) {
      entry.colors[a.color] = (entry.colors[a.color] ?? 0) + 1
    }
    const fontSize = Number(a.font_size)
    if (Number.isFinite(fontSize) && fontSize > 0) {
      entry.fonts[fontSize] = (entry.fonts[fontSize] ?? 0) + 1
    }
    stats.set(layerType, entry)
  }
  const pickMode = (counts) => Object.entries(counts)
    .sort((a, b) => b[1] - a[1])[0]?.[0]
  const result = {}
  for (const [layerType, entry] of stats) {
    const color = pickMode(entry.colors)
    const fontSize = pickMode(entry.fonts)
    result[layerType] = {
      ...(color ? { color } : {}),
      ...(fontSize != null ? { font_size: Number(fontSize) } : {}),
    }
  }
  return result
}

function applyAnnotationAppearance(annotations, curves, styleByLayer) {
  if (!Array.isArray(annotations) || !Object.keys(styleByLayer).length) {
    return { annotations, changed: false }
  }
  let changed = false
  const next = annotations.map(a => {
    if (!a || a.kind === 'curve_label') return a
    const style = styleByLayer[annotationLayerType(a, curves)]
    if (!style) return a
    const patch = {}
    if (style.color && a.color !== style.color) patch.color = style.color
    if (style.font_size != null && Number(a.font_size) !== style.font_size) {
      patch.font_size = style.font_size
    }
    if (!Object.keys(patch).length) return a
    changed = true
    return { ...a, ...patch }
  })
  return { annotations: next, changed }
}

export default function FanChartEditorPanel({
  editor,
  canWrite = false,
  filterOptions = [],
  filterOptionsLoading = false,
  reloadFilterOptions = null,
}) {
  const [showDuplicate, setShowDuplicate] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deletingChart, setDeletingChart] = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  const [showChartInfo, setShowChartInfo] = useState(false)
  const [autoBindAllRunning, setAutoBindAllRunning] = useState(false)
  const [autoBindAllSummary, setAutoBindAllSummary] = useState(null)
  const [autoBindAllError, setAutoBindAllError] = useState('')
  const [showStyleEditor, setShowStyleEditor] = useState(false)
  const [stylePreview, setStylePreview] = useState(null)
  const [showLayerEditor, setShowLayerEditor] = useState(false)
  const [namingCurveId, setNamingCurveId] = useState(null)
  const [snapEnabled, setSnapEnabled] = useState(false)
  const [labelPickMode, setLabelPickMode] = useState(false)
  const [labelPickLoading, setLabelPickLoading] = useState(false)
  const [labelPickError, setLabelPickError] = useState(null)
  const [, setOcrCacheVersion] = useState(0)
  const [traceBackgroundUrl, setTraceBackgroundUrl] = useState(null)
  const [exporting, setExporting] = useState(null)
  const [exportError, setExportError] = useState(null)
  const [layoutScope, setLayoutScope] = useState('all')
  const [layoutRequest, setLayoutRequest] = useState({
    id: null, scope: 'all', includeManual: false, recordHistory: true,
  })
  const [showLayoutAllConfirm, setShowLayoutAllConfirm] = useState(false)
  const cachedOcrItems = editor.backgroundImage ? getCachedOcr(editor.backgroundImage) : []
  const activePlotScale = editor.plotScale
    && editor.selectedChart
    && String(editor.plotScale.chartKey) === String(editor.selectedChart.id)
    ? editor.plotScale
    : null
  const activeStyle = stylePreview ?? editor.editorStyle ?? null
  const activeStylePreset = editor.editorStylePreset || null
  const styleChartHeight = getStyleChartHeight(activeStyle)
  const renderedChartHeight = styleChartHeight
    ? Math.max(120, styleChartHeight)
    : editor.chartHeight
  const exportBoxRef = useRef(null)
  const printStyleInfo = resolveStyleForPurpose(
    editor.stylePresets || [],
    editor.selectedChart?.style_links || {},
    'print',
  )
  const exportStyle = printStyleInfo?.style || editor.editorStyle || null
  const exportChartHeight = getStyleChartHeight(exportStyle)
    ? Math.max(120, getStyleChartHeight(exportStyle))
    : editor.chartHeight
  const useExportRenderer = Boolean(
    stylePreview
    || (printStyleInfo?.preset
      && String(printStyleInfo.preset.id) !== String(activeStylePreset?.id ?? '')),
  )
  const exportStyleOpts = {
    background: exportStyle?.export?.background || '#ffffff',
    dpi: Number(exportStyle?.export?.dpi) > 0 ? Number(exportStyle.export.dpi) : 300,
  }

  const getChartSvg = () => (
    exportBoxRef.current?.querySelector('svg')
    || editor.chartBoxRef?.current?.querySelector('svg')
    || null
  )
  const exportBaseName = () => safeExportFileName(
    editor.selectedChart?.product_external_id || 'graph',
  )
  const handleConfirmDeleteChart = async () => {
    setShowDeleteConfirm(false)
    setDeleteError(null)
    setDeletingChart(true)
    const res = await editor.handleDeleteChart()
    setDeletingChart(false)
    if (!res?.ok) setDeleteError(res?.error || 'Не удалось удалить график')
  }
  const handleExportSvg = async () => {
    setExportError(null)
    const svg = getChartSvg()
    if (!svg) {
      setExportError('График не найден')
      return
    }
    setExporting('svg')
    try {
      await exportChartSvg(svg, `${exportBaseName()}.svg`, exportStyleOpts)
    } catch (e) {
      setExportError(e?.message || 'Не удалось экспортировать SVG')
    } finally {
      setExporting(null)
    }
  }
  const handleExportPdfCmyk = async () => {
    setExportError(null)
    const svg = getChartSvg()
    if (!svg) {
      setExportError('График не найден')
      return
    }
    setExporting('pdf')
    try {
      await exportChartPdfCmyk(svg, exportBaseName(), selectionApi, {
        dpi: exportStyleOpts.dpi,
        background: exportStyleOpts.background,
      })
    } catch (e) {
      setExportError(e?.message || 'Не удалось экспортировать PDF CMYK')
    } finally {
      setExporting(null)
    }
  }

  // В режиме трассировки показываем подложку без линий сетки: исходный файл
  // не меняется, очищенная копия живёт только на время трассировки.
  useEffect(() => {
    const shouldClean = Boolean(
      editor.mode === 'edit'
      && editor.traceMode
      && editor.backgroundImage
      && editor.backgroundCalibration,
    )
    if (!shouldClean) {
      setTraceBackgroundUrl(null)
      return undefined
    }
    let cancelled = false
    let objectUrl = null
    setTraceBackgroundUrl(null)
    ;(async () => {
      try {
        const pixels = await loadImagePixels(editor.backgroundImage)
        const clean = removeGridLines(pixels, editor.backgroundCalibration)
        const url = await imageDataToObjectUrl(clean)
        if (cancelled) {
          if (url) URL.revokeObjectURL(url)
          return
        }
        objectUrl = url
        setTraceBackgroundUrl(url)
      } catch {
        if (!cancelled) setTraceBackgroundUrl(null)
      }
    })()
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [editor.mode, editor.traceMode, editor.backgroundImage, editor.backgroundCalibration])

  const handlePickOcrAt = async ({ px, py }) => {
    if (!editor.backgroundImage || editor.activeCurveId == null || labelPickLoading) return
    const cal = editor.backgroundCalibration
    const natW = cal?.image_width ?? 0
    const natH = cal?.image_height ?? 0
    if (!(natW > 0 && natH > 0)) {
      setLabelPickError('Нет размеров подложки для OCR')
      return
    }
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
    const halfW = Math.max(36, natW * 0.075)
    const halfH = Math.max(16, natH * 0.028)
    const region = [
      Math.round(clamp(px - halfW, 0, natW)),
      Math.round(clamp(py - halfH, 0, natH)),
      Math.round(clamp(px + halfW, 0, natW)),
      Math.round(clamp(py + halfH, 0, natH)),
    ]
    if (!(region[2] > region[0] && region[3] > region[1])) return
    setLabelPickLoading(true)
    setLabelPickError(null)
    try {
      const res = await selectionApi.fanChartOcr(editor.backgroundImage, region)
      if (!res?.ok) {
        const code = res?.data?.error?.code || res?.data?.code
        if (code === 'OCR_UNAVAILABLE' || res?.status === 503) {
          setLabelPickError('OCR на сервере недоступен')
        } else if (res?.status === 404) {
          setLabelPickError('На этом бэкенде ещё нет OCR-эндпоинта')
        } else {
          setLabelPickError(res?.data?.error?.message || 'Не удалось распознать область')
        }
        return
      }
      const payload = res.data?.data ?? res.data
      const items = Array.isArray(payload?.items) ? payload.items : []
      if (!items.length) {
        setLabelPickError('Подпись здесь не распознана — кликните точнее по тексту')
        return
      }
      const existing = getCachedOcr(editor.backgroundImage)
      const merged = mergeOcrItems(existing, items)
      setCachedOcr(editor.backgroundImage, merged)
      setOcrCacheVersion(v => v + 1)
      const sorted = [...items].sort((a, b) => {
        const ay = Number(a?.bbox?.[1]) || 0
        const by = Number(b?.bbox?.[1]) || 0
        if (Math.abs(ay - by) > 5) return ay - by
        return (Number(a?.bbox?.[0]) || 0) - (Number(b?.bbox?.[0]) || 0)
      })
      const text = sorted
        .map(item => String(item?.text ?? '').trim())
        .filter(Boolean)
        .join(' ')
        .trim()
      if (!text) {
        setLabelPickError('Подпись здесь не распознана — кликните точнее по тексту')
        return
      }
      editor.handleCurveUpdate(editor.activeCurveId, { label: text })
      setLabelPickMode(false)
    } catch (e) {
      setLabelPickError(e?.message || 'Ошибка OCR')
    } finally {
      setLabelPickLoading(false)
    }
  }

  const selectedCurve = editor.selectedPoint
    ? (editor.chartData || []).find(c => String(c.id) === String(editor.selectedPoint.curveId))
    : null
  const selectedPointData = selectedCurve && editor.selectedPoint
    ? selectedCurve.points?.[editor.selectedPoint.pointIndex]
    : null
  const selectedLayerLocked = selectedCurve
    ? editor.layerSettings.layers?.[selectedCurve.curve_type]?.locked === true
    : false

  const activeCurve = (editor.chartData || []).find(
    c => String(c.id) === String(editor.activeCurveId),
  )
  const namingCurve = namingCurveId != null
    ? (editor.chartData || []).find(c => String(c.id) === String(namingCurveId))
    : null
  const { xAxis: primaryXAxis, yAxis: primaryYAxis } = getPrimaryAxes(editor.axes)
  const primaryScaleType = primaryYAxis?.scale_type ?? primaryXAxis?.scale_type ?? 'log'
  const isLayerVisible = (type) => editor.layerSettings?.layers?.[type]?.visible !== false
  const hasLayoutCandidates = Boolean(
    (editor.chartData || []).some(c => (
      c?.label && c.points?.length && isLayerVisible(c.curve_type)
    ))
    || (editor.annotations || []).some(a => (
      a?.kind !== 'curve_label'
      && String(a?.text ?? '').trim()
      && isLayerVisible(a.layer_type ?? 'PRESSURE')
    )),
  )
  const hasManualAnnotations = Boolean(
    (editor.annotations || []).some(a => a && a.manual !== false),
  )
  const requestAutoLayout = ({
    scope = layoutScope,
    includeManual = false,
    recordHistory = true,
  } = {}) => {
    setLayoutRequest(prev => ({
      id: (prev?.id ?? 0) + 1,
      scope,
      includeManual,
      recordHistory,
    }))
  }
  const handleResetManual = () => {
    const reset = editor.resetManualAnnotations?.()
    if (reset === false) return
    requestAutoLayout({ scope: 'all', includeManual: false, recordHistory: false })
  }

  const handleAutoBindAll = async () => {
    if (!editor.handleAutoBindAllFilters || autoBindAllRunning) return
    setAutoBindAllRunning(true)
    setAutoBindAllError('')
    setAutoBindAllSummary(null)
    try {
      const res = await editor.handleAutoBindAllFilters({})
      if (res && res.ok === false) {
        setAutoBindAllError(res.error || 'Не удалось выполнить автопривязку')
        return
      }
      const data = res?.data || {}
      setAutoBindAllSummary({
        updated: Number(data.updated) || 0,
        skipped: Number(data.skipped) || 0,
        total: Number(data.total) || 0,
        unmatched: Array.isArray(data.unmatched) ? data.unmatched : [],
      })
      reloadFilterOptions?.()
    } finally {
      setAutoBindAllRunning(false)
    }
  }

  const handleAxisApply = (updates) => {
    const chart = editor.selectedChart
    // Панель осей работает в отображаемых единицах (axes.items, xDomain);
    // канонические x_min/x_max/y_min/y_max переводим обратно в единицы хранения.
    const nextDisplayFactorX = updates.display_factor_x ?? chart?.display_factor_x
    const nextScaleFactorX = updates.x_scale_factor ?? chart?.x_scale_factor
    const nextDisplayFactorY = updates.display_factor_y ?? chart?.display_factor_y
    const nextScaleFactorY = updates.y_scale_factor ?? chart?.y_scale_factor
    const stored = {
      ...updates,
      x_min: toStoredDomain(updates.x_min, nextDisplayFactorX, nextScaleFactorX),
      x_max: toStoredDomain(updates.x_max, nextDisplayFactorX, nextScaleFactorX),
      y_min: toStoredDomain(updates.y_min, nextDisplayFactorY, nextScaleFactorY),
      y_max: toStoredDomain(updates.y_max, nextDisplayFactorY, nextScaleFactorY),
    }
    if (updates.axes) editor.setAxes(updates.axes)
    editor.setSelectedChart(prev => (prev ? { ...prev, ...stored } : prev))
    if (!String(editor.selectedChart.id).startsWith('new_')) {
      const payload = {
        x_min: stored.x_min,
        x_max: stored.x_max,
        y_min: stored.y_min,
        y_max: stored.y_max,
        scale_type: updates.scale_type,
        scale_ratio: updates.scale_ratio ?? null,
        x_label: updates.x_label,
        y_label: updates.y_label,
        x_scale_factor: updates.x_scale_factor ?? 1.0,
        y_scale_factor: updates.y_scale_factor ?? 1.0,
        display_factor_x: updates.display_factor_x ?? 1.0,
        display_factor_y: updates.display_factor_y ?? 1.0,
        axes: updates.axes,
        // curves не передаём — бэкенд не трогает кривые
      }
      selectionApi.fanChartSave(editor.selectedChart.id, payload)
    }
  }

  const handleAxisApplyAll = async (updates) => {
    // Массово копируем оформление (стиль осей/сетки, цвета, толщины и шрифты
    // слоёв/выносок) и масштабы (соотношение X:Y и общий масштаб). Диапазоны,
    // подписи, шаг/границы шкал, подложка, калибровка, метаданные и кривые
    // каждого графика остаются его собственными.
    const targetCharts = editor.charts.filter(chart => !String(chart.id).startsWith('new_'))
    const selectedId = editor.selectedChart?.id
    const isSameChart = (chart) => selectedId != null && String(chart.id) === String(selectedId)
    const applyOptions = updates.applyOptions || {}
    const opt = (key) => applyOptions[key] !== false
    const applyAxesStyle = opt('axesStyle')
    const applyXAxes = opt('xAxes')
    const applyYAxes = opt('yAxes')
    const applyLayerAxes = opt('layerAxes')
    const applyLayerStyles = opt('layerStyles')
    const applyAnnotationStyles = opt('annotationStyles')
    const applyScales = opt('scales')
    const structureOptions = {
      x: applyXAxes,
      y: applyYAxes,
      layerAxes: applyLayerAxes,
    }
    const axesStyle = updates.axesStyle ?? updates.axes?.style ?? null
    const sourceAxes = updates.sourceAxes ?? null
    const sourceLayerSettings = updates.layerSettings ?? editor.layerSettings ?? null
    const sourceLayers = sourceLayerSettings?.layers ?? {}
    const annotationStyles = collectAnnotationStyleByLayer(editor.annotations, editor.chartData)
    const desiredRatioRaw = Number(updates.scaleSettings?.ratio)
    const desiredRatio = Number.isFinite(desiredRatioRaw) && desiredRatioRaw > 0 ? desiredRatioRaw : null
    const overallPercentRaw = Number(updates.scaleSettings?.overallPercent)
    const overallPercent = Number.isFinite(overallPercentRaw) && overallPercentRaw > 0
      ? overallPercentRaw
      : null
    const viewportW = Number(updates.scaleSettings?.viewport?.availW)
    const viewportH = Number(updates.scaleSettings?.viewport?.availH)

    // Применяем масштабы к осям конкретного графика: его диапазоны/подписи
    // сохраняются, меняются только px_per_unit первичных X/Y и scale_ratio.
    const applyScaleToAxes = (baseAxes, fallbackScaleRatio = null) => {
      if (overallPercent == null) {
        return { axes: baseAxes, scaleRatio: fallbackScaleRatio, applied: false }
      }
      const primary = getPrimaryAxes(baseAxes)
      const spanX = axisScaleSpan(primary.xAxis)
      const spanY = axisScaleSpan(primary.yAxis)
      if (!(spanX > 0 && spanY > 0)) {
        return { axes: baseAxes, scaleRatio: fallbackScaleRatio, applied: false }
      }
      const existingX = Number(primary.xAxis?.px_per_unit)
      const existingY = Number(primary.yAxis?.px_per_unit)
      const existingRatio = existingX > 0 && existingY > 0 ? existingX / existingY : null
      const ratio = desiredRatio
        ?? (existingRatio > 0 ? existingRatio : null)
        ?? (viewportW > 0 && viewportH > 0
          ? (viewportW / spanX) / (viewportH / spanY)
          : null)
      if (!(ratio > 0)) {
        return { axes: baseAxes, scaleRatio: fallbackScaleRatio, applied: false }
      }
      let fitY
      if (viewportW > 0 && viewportH > 0) {
        fitY = Math.min(viewportW / (spanX * ratio), viewportH / spanY)
      } else if (existingY > 0) {
        fitY = existingY
      } else if (existingX > 0) {
        fitY = existingX / ratio
      } else {
        return { axes: baseAxes, scaleRatio: fallbackScaleRatio, applied: false }
      }
      if (!(fitY > 0 && Number.isFinite(fitY))) {
        return { axes: baseAxes, scaleRatio: fallbackScaleRatio, applied: false }
      }
      const scaleY = fitY * (overallPercent / 100)
      const scaleX = scaleY * ratio
      if (!(scaleX > 0 && scaleY > 0)) {
        return { axes: baseAxes, scaleRatio: fallbackScaleRatio, applied: false }
      }
      const nextAxes = {
        ...baseAxes,
        items: baseAxes.items.map(axis => {
          if (axis.id === baseAxes.primary_x) return { ...axis, px_per_unit: scaleX }
          if (axis.id === baseAxes.primary_y) return { ...axis, px_per_unit: scaleY }
          return axis
        }),
      }
      return {
        axes: nextAxes,
        scaleRatio: desiredRatio ?? fallbackScaleRatio,
        applied: true,
      }
    }

    const saveStyleForChart = async (chart) => {
      try {
        if (isSameChart(chart)) {
          const currentFallback = {
            xDomain: editor.xDomain,
            yDomain: editor.yDomain,
            scaleType: editor.scaleType,
            xLabel: editor.selectedChart?.x_label,
            yLabel: editor.selectedChart?.y_label,
            formulaVars: editor.formulaVars,
          }
          let currentAxes = normalizeAxes(editor.axes, currentFallback)
          if (sourceAxes && (applyXAxes || applyYAxes || applyLayerAxes)) {
            currentAxes = mergeAxesStructure(
              currentAxes,
              sourceAxes,
              currentFallback,
              editor.formulaVars,
              structureOptions,
            )
          }
          const styledAxes = applyAxesStyle ? withAxisStyle(currentAxes, axesStyle) : currentAxes
          const scaled = applyScales
            ? applyScaleToAxes(styledAxes, editor.selectedChart?.scale_ratio ?? null)
            : { axes: styledAxes, scaleRatio: editor.selectedChart?.scale_ratio ?? null, applied: false }
          const nextAxes = scaled.axes
          const nextLayers = applyLayerStyles
            ? mergeLayerAppearance(editor.layerSettings, sourceLayers)
            : editor.layerSettings
          editor.setAxes(nextAxes)
          const payload = { axes: nextAxes }
          if (applyLayerStyles) payload.layer_settings = nextLayers
          if (applyScales && scaled.applied) payload.scale_ratio = scaled.scaleRatio
          await selectionApi.fanChartSave(chart.id, payload)
          if (applyScales && scaled.applied && scaled.scaleRatio != null) {
            editor.setSelectedChart(prev => (prev ? { ...prev, scale_ratio: scaled.scaleRatio } : prev))
          }
          return
        }
        const detailRes = await selectionApi.fanChartDetail(chart.id)
        if (!detailRes?.ok || !detailRes.data) return
        const detail = detailRes.data
        const xRatio = (detail.display_factor_x ?? 1.0) / (detail.x_scale_factor ?? 1.0)
        const yRatio = (detail.display_factor_y ?? 1.0) / (detail.y_scale_factor ?? 1.0)
        const detailFallback = {
          xDomain: detail.xDomain ?? [
            (detail.x_min ?? 0.3) * xRatio,
            (detail.x_max ?? 2) * xRatio,
          ],
          yDomain: detail.yDomain ?? [
            (detail.y_min ?? 60) * yRatio,
            (detail.y_max ?? 1000) * yRatio,
          ],
          scaleType: detail.scale_type ?? detail.scaleType ?? 'log',
          xLabel: detail.x_label,
          yLabel: detail.y_label,
          formulaVars: getChartFormulaVars(detail),
        }
        let baseAxes = normalizeAxes(detail.axes, detailFallback)
        if (sourceAxes && (applyXAxes || applyYAxes || applyLayerAxes)) {
          baseAxes = mergeAxesStructure(
            baseAxes,
            sourceAxes,
            detailFallback,
            editor.formulaVars,
            structureOptions,
          )
        }
        const styledAxes = applyAxesStyle ? withAxisStyle(baseAxes, axesStyle) : baseAxes
        const scaled = applyScales
          ? applyScaleToAxes(styledAxes, detail.scale_ratio ?? null)
          : { axes: styledAxes, scaleRatio: detail.scale_ratio ?? null, applied: false }
        const nextAxes = scaled.axes
        const nextLayers = applyLayerStyles
          ? mergeLayerAppearance(detail.layer_settings, sourceLayers)
          : detail.layer_settings
        const annotationResult = applyAnnotationStyles
          ? applyAnnotationAppearance(detail.annotations, detail.curves, annotationStyles)
          : { annotations: detail.annotations, changed: false }
        const payload = { axes: nextAxes }
        if (applyLayerStyles) payload.layer_settings = nextLayers
        if (applyScales && scaled.applied) payload.scale_ratio = scaled.scaleRatio
        if (applyAnnotationStyles && annotationResult.changed) {
          payload.annotations = annotationResult.annotations
        }
        await selectionApi.fanChartSave(chart.id, payload)
      } catch {
        // Ошибка одного графика не должна мешать остальным.
      }
    }

    await Promise.all(targetCharts.map(saveStyleForChart))

    // Если текущий график ещё не сохранён (new_...), обновляем его локальные оси.
    const selectedInTargets = targetCharts.some(isSameChart)
    if (!selectedInTargets && editor.selectedChart) {
      const currentAxes = normalizeAxes(editor.axes, {
        xDomain: editor.xDomain,
        yDomain: editor.yDomain,
        scaleType: editor.scaleType,
        xLabel: editor.selectedChart?.x_label,
        yLabel: editor.selectedChart?.y_label,
        formulaVars: editor.formulaVars,
      })
      const styledAxes = withAxisStyle(currentAxes, axesStyle)
      const scaled = applyScaleToAxes(styledAxes, editor.selectedChart?.scale_ratio ?? null)
      editor.setAxes(scaled.axes)
    }
  }

  const chartRenderProps = {
    curves: editor.allCurves,
    editable: editor.mode === 'edit',
    xDomain: editor.xDomain,
    yDomain: editor.yDomain,
    scaleType: editor.scaleType,
    onChange: editor.handleCurvesChange,
    activeCurveId: editor.mode === 'edit' ? editor.activeCurveId : null,
    editTool: editor.mode === 'edit' ? editor.editTool : 'move',
    onAddPoint: editor.handleAddPoint,
    onInsertPoint: editor.mode === 'edit' ? editor.handleInsertPoint : null,
    operatingPoint: editor.operatingPoint,
    xLabel: editor.selectedChart?.x_label ?? 'Q, тыс.м³/ч',
    yLabel: editor.selectedChart?.y_label ?? 'Pv, Па',
    axes: editor.axes,
    layerSettings: editor.layerSettings,
    activeLayer: editor.activeLayer,
    annotations: editor.annotations,
    annotationsEditable: true,
    onUpdateAnnotation: (id, patch) => editor.updateAnnotation(id, patch, { record: false }),
    onCurveLabelMove: editor.updateCurveLabelPosition,
    layoutRequest,
    onLayoutApply: editor.applyLabelLayout,
    onBeforeEdit: editor.recordHistory,
    onDuplicateCurve: editor.handleDuplicateCurve,
    onCurveCopied: (copy) => {
      if (copy?.id != null) setNamingCurveId(copy.id)
    },
    onCurveTranslated: editor.handleCurveTranslated,
    onDeletePoint: editor.handleDeletePoint,
    snapEnabled,
    selectedPoint: editor.mode === 'edit' ? editor.selectedPoint : null,
    onSelectPoint: editor.mode === 'edit' ? editor.handleSelectPoint : null,
    backgroundImage: editor.mode === 'edit' && editor.traceMode && traceBackgroundUrl
      ? traceBackgroundUrl
      : editor.backgroundImage,
    backgroundCalibration: editor.backgroundCalibration,
    backgroundVisible: editor.mode === 'edit' && editor.showBackground,
    backgroundOpacity: editor.backgroundOpacity,
    traceMode: editor.mode === 'edit' && editor.traceMode,
    traceShowCurves: editor.traceResultVisible,
    traceAnchors: editor.traceAnchors,
    tracePreview: editor.tracePreview,
    traceBatchAnchors: editor.traceBatchAnchors,
    traceBatchPreview: editor.traceBatchPreview,
    onTraceClick: editor.handleTraceClick,
    ocrItems: cachedOcrItems,
    ocrPickMode: labelPickMode,
    onPickOcrText: (text) => {
      if (editor.activeCurveId != null && text) {
        editor.handleCurveUpdate(editor.activeCurveId, { label: text })
      }
      setLabelPickMode(false)
    },
    onPickOcrAt: handlePickOcrAt,
    chartKey: editor.selectedChart?.id,
    onPlotScaleChange: editor.handlePlotScaleChange,
  }

  return (
    <>
      {/* Поиск */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={editor.productId}
          onChange={e => editor.setProductId(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && editor.handleSearch()}
          placeholder="Название изделия или External ID (напр. ВО-3.5)"
          className="flex-1 min-w-64 text-sm rounded-lg border border-gray-200 dark:border-gray-700
                 bg-white dark:bg-neutral-900 text-gray-900 dark:text-white
                 px-4 py-2 focus:outline-none focus:border-blue-500"
        />
        <button onClick={editor.handleSearch} disabled={editor.loading}
          className="text-sm bg-blue-600 hover:bg-blue-700 text-white
                 px-4 py-2 rounded-lg disabled:opacity-50 transition-colors">
          {editor.loading ? '...' : 'Найти'}
        </button>
        <button onClick={() => editor.setShowCreateChart(true)}
          className="text-sm bg-neutral-700 hover:bg-neutral-600 text-white
                 px-4 py-2 rounded-lg transition-colors">
          + Новый график
        </button>
        {canWrite && (
          <button
            type="button"
            onClick={handleAutoBindAll}
            disabled={autoBindAllRunning || editor.loading}
            title="Автоматически привязать фильтры по осям ко всем активным графикам"
            className="text-sm border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200
                   hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300
                   px-4 py-2 rounded-lg disabled:opacity-50 transition-colors"
          >
            {autoBindAllRunning ? 'Автопривязка...' : 'Автопривязка осей'}
          </button>
        )}
      </div>

      {autoBindAllError && (
        <div className="mt-2 text-xs text-red-600">{autoBindAllError}</div>
      )}
      {autoBindAllSummary && (
        <div
          className={`mt-2 text-xs ${
            autoBindAllSummary.updated > 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-gray-500 dark:text-gray-400'
          }`}
          title={autoBindAllSummary.unmatched.length
            ? autoBindAllSummary.unmatched
              .map(u => `${u.product_external_id}: ${u.reason}`)
              .join('\n')
            : undefined}
        >
          Автопривязка: обновлено {autoBindAllSummary.updated}, пропущено {autoBindAllSummary.skipped}
          {autoBindAllSummary.total ? ` (всего ${autoBindAllSummary.total})` : ''}
        </div>
      )}

      {(filterOptions.length > 0 || filterOptionsLoading || editor.filterValueIds.length > 0) && (
        <TagFilterPanel
          axes={filterOptions}
          selectedValueIds={editor.filterValueIds}
          onChange={(next) => editor.applyFilterValueIds(next)}
          loading={filterOptionsLoading}
          title="Фильтр графиков по осям"
          className="mt-2"
        />
      )}

      <div ref={editor.containerRef}
        className="mt-3 flex gap-4 items-start h-[calc(100vh-230px)] min-h-[560px]">
        {/* Список графиков */}
        {editor.charts.length > 0 && (
          <div className="w-56 shrink-0 flex flex-col h-full min-h-0">
            <div className="text-xs font-medium text-gray-500 dark:text-gray-400
                uppercase tracking-wide px-1 mb-2 shrink-0">
              {editor.isRecentList ? 'Последние графики' : 'Графики'} ({editor.charts.length})
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
              {editor.charts.map(chart => (
                <button key={chart.id} onClick={() => editor.handleSelectChart(chart)}
                  className={`w-full text-left px-4 py-3 rounded-lg border transition-colors
        ${editor.selectedChart?.id === chart.id
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                      : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-900 text-gray-700 dark:text-gray-300 hover:border-blue-300'
                    }`}
                >
                  {chart.product_external_id && (
                    <div className="text-xs font-semibold text-blue-600 dark:text-blue-400 truncate">
                      {chart.product_external_id}
                    </div>
                  )}
                  <div className="text-sm font-medium">
                    D = {chart.d_ratio} D<sub>ном</sub>
                  </div>
                  <div className="text-xs text-gray-400 mt-0.5">t = {chart.temperature}°C</div>
                  {chart.rpm != null && (
                    <div className="text-xs text-gray-400">n = {chart.rpm} об/мин</div>
                  )}
                  {chart.source_page && (
                    <div className="text-xs text-gray-400">стр. {chart.source_page}</div>
                  )}
                  {normalizeChartFilters(chart.filters).length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {normalizeChartFilters(chart.filters).slice(0, 2).map(f => (
                        <span
                          key={String(f.id)}
                          className={`px-1.5 py-0.5 rounded-full text-[10px] border truncate max-w-full
                            ${f.is_exclude
                              ? 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800 text-red-600 dark:text-red-300'
                              : 'bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-300'
                            }`}
                        >
                          {filterChipLabel(f)}
                        </span>
                      ))}
                      {normalizeChartFilters(chart.filters).length > 2 && (
                        <span className="text-[10px] text-gray-400">
                          +{normalizeChartFilters(chart.filters).length - 2}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              ))}
            </div>
            <button onClick={() => editor.setShowCreateChart(true)}
              className="mt-2 shrink-0 w-full text-sm text-blue-600 dark:text-blue-400
             border border-dashed border-blue-300 dark:border-blue-700
             rounded-lg px-4 py-2.5 hover:bg-blue-50 dark:hover:bg-blue-900/10
             transition-colors">
              + Добавить график
            </button>
          </div>
        )}

        {editor.chartData !== null && editor.selectedChart && (
          <>
            {/* Sidebar управления */}
            <aside className="w-[360px] xl:w-[380px] shrink-0 h-full min-h-0 flex flex-col
              rounded-xl border border-gray-200 dark:border-gray-700
              bg-gray-50/70 dark:bg-neutral-950/40 overflow-hidden">
              {selectedPointData && selectedCurve && editor.selectedPoint && !selectedLayerLocked && (
                <div className="shrink-0 border-b border-gray-200 dark:border-gray-700 p-2">
                  <PointInspector
                    point={selectedPointData}
                    pointIndex={editor.selectedPoint.pointIndex}
                    curveLabel={selectedCurve.label}
                    onUpdate={(patch) => editor.handleUpdatePoint(
                      editor.selectedPoint.curveId,
                      editor.selectedPoint.pointIndex,
                      patch,
                    )}
                    onDelete={() => editor.handleDeletePoint(
                      editor.selectedPoint.curveId,
                      editor.selectedPoint.pointIndex,
                    )}
                    onClose={() => editor.setSelectedPoint(null)}
                  />
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    Фильтры графика
                  </div>
                  <ChartFiltersPanel
                    chartId={editor.selectedChart?.id}
                    filters={editor.selectedChart?.filters || []}
                    canWrite={canWrite}
                    onAttach={async (filter) => {
                      const res = await editor.handleAttachFilter(filter)
                      if (res?.ok) reloadFilterOptions?.()
                      return res
                    }}
                    onRemove={async (filterId) => {
                      const res = await editor.handleRemoveFilter(filterId)
                      if (res?.ok) reloadFilterOptions?.()
                      return res
                    }}
                    onAutoBind={async (options) => {
                      const res = await editor.handleAutoBindFilters(options)
                      if (res?.ok) reloadFilterOptions?.()
                      return res
                    }}
                  />
                </div>

                {editor.showAxisSettings && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      Оси графика
                    </div>
                    <AxisSettingsPanel
                      key={String(editor.selectedChart?.id ?? 'chart')}
                      chart={editor.selectedChart}
                      axes={activeStyle ? applyStyleToAxes(editor.axes, activeStyle) : editor.axes}
                      layerSettings={editor.layerSettings}
                      onApply={handleAxisApply}
                      onApplyAll={handleAxisApplyAll}
                      applyAllCount={editor.charts.filter(c => !String(c.id).startsWith('new_')).length}
                      plotScale={activePlotScale}
                      formulaVars={editor.formulaVars}
                    />
                  </div>
                )}

                {editor.mode === 'edit' && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      Трассировка
                    </div>
                    <BackgroundPanel
                      image={editor.backgroundImage}
                      calibration={editor.backgroundCalibration}
                      uploading={editor.backgroundUploading}
                      show={editor.showBackground}
                      setShow={editor.setShowBackground}
                      opacity={editor.backgroundOpacity}
                      setOpacity={editor.setBackgroundOpacity}
                      axes={editor.axes}
                      onUpload={editor.handleBackgroundUpload}
                      onDelete={editor.handleBackgroundDelete}
                      onCalibrationApply={editor.applyCalibration}
                    />
                    <TracingPanel
                      image={editor.backgroundImage}
                      calibration={editor.backgroundCalibration}
                      traceMode={editor.traceMode}
                      setTraceMode={editor.setTraceMode}
                      anchors={editor.traceAnchors}
                      setAnchors={editor.setTraceAnchors}
                      preview={editor.tracePreview}
                      setPreview={editor.setTracePreview}
                      batchMode={editor.traceBatchMode}
                      setBatchMode={editor.setTraceBatchMode}
                      batchAnchors={editor.traceBatchAnchors}
                      setBatchAnchors={editor.setTraceBatchAnchors}
                      batchPreview={editor.traceBatchPreview}
                      setBatchPreview={editor.setTraceBatchPreview}
                      activeCurveId={editor.activeCurveId}
                      activeCurveLabel={activeCurve?.label}
                      activeLayerType={activeCurve?.curve_type ?? editor.activeLayer}
                      onSelectLayer={editor.handleSelectLayer}
                      axes={editor.axes}
                      onApplyPoints={editor.handleApplyTracePoints}
                      onApplyBatchPoints={editor.handleApplyTraceBatch}
                      onFinish={() => {
                        editor.setActiveCurveId(null)
                        editor.setSelectedPoint(null)
                      }}
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    Слои и кривые
                  </div>
                  {activeStylePreset && (
                    <div className="text-[10px] text-amber-700 dark:text-amber-400">
                      Оформление слоёв берётся из справочника слоёв и перекрывается стилем
                      «{activeStylePreset.name}». Изменения — в «🧩 Слои» / «🎨 Стили».
                    </div>
                  )}
                  <LayersPanel
                    layerSettings={editor.layerSettings}
                    activeLayer={editor.activeLayer}
                    onSelectLayer={editor.handleSelectLayer}
                    onChange={(next) => editor.setLayerSettings(next)}
                    curves={editor.chartData || []}
                  />
                  <CurvesPanel
                    curves={editor.chartData || []}
                    activeLayer={editor.activeLayer}
                    activeCurveId={editor.activeCurveId}
                    layerSettings={editor.layerSettings}
                    clipboard={editor.curveClipboard}
                    onSelectCurve={editor.handleSelectCurve}
                    onCurveUpdate={editor.handleCurveUpdate}
                    onCopyCurve={editor.handleCopyCurve}
                    onPasteCurve={editor.pasteCurveFromClipboard}
                    onDuplicateCurve={(curveId) => {
                      const copy = editor.handleDuplicateCurve(curveId)
                      if (copy?.id != null) setNamingCurveId(copy.id)
                      return copy
                    }}
                    onDeleteCurve={editor.handleDeleteCurve}
                    onAddCurve={() => editor.setShowAddCurve(true)}
                    onSelectLayer={editor.handleSelectLayer}
                    backgroundImage={editor.backgroundImage}
                    labelPickActive={labelPickMode}
                    labelPickLoading={labelPickLoading}
                    labelPickError={labelPickError}
                    onToggleLabelPick={(next) => {
                      setLabelPickError(null)
                      setLabelPickMode(Boolean(next))
                    }}
                  />
                  <NetworkCurvePanel
                    xDomain={editor.xDomain}
                    chartId={editor.selectedChart?.id}
                    onNetworkCurve={editor.setNetworkCurve}
                    onOperatingPoint={editor.setOperatingPoint}
                    scaleType={primaryScaleType}
                    xLabel={editor.selectedChart?.x_label ?? 'Q, тыс.м³/ч'}
                    yLabel={editor.selectedChart?.y_label ?? 'Pv, Па'}
                  />
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    Выноски{editor.annotations.filter(a => !isCurveLabelPlacement(a)).length
                      ? ` (${editor.annotations.filter(a => !isCurveLabelPlacement(a)).length})`
                      : ''}
                  </div>
                  <AnnotationsPanel
                    annotations={editor.annotations}
                    curves={editor.chartData || []}
                    onAdd={() => editor.addAnnotation()}
                    onUpdate={editor.updateAnnotation}
                    onDelete={editor.deleteAnnotation}
                    onAutoLayout={(scope) => requestAutoLayout({ scope })}
                    layoutScope={layoutScope}
                    onLayoutScopeChange={setLayoutScope}
                    onLayoutAll={() => setShowLayoutAllConfirm(true)}
                    onSetManual={editor.setAnnotationManual}
                    onResetManual={handleResetManual}
                    hasManual={hasManualAnnotations}
                    layoutDisabled={!hasLayoutCandidates}
                  />
                </div>
              </div>
            </aside>

            {/* Основное окно графика */}
            <section className="flex-1 min-w-0 min-h-0 flex flex-col gap-2">
              <div className="shrink-0 flex items-center justify-between flex-wrap gap-2">
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  {editor.selectedChart?.product_external_id && (
                    <span className="mr-2 font-medium text-gray-800 dark:text-gray-200">
                      {editor.selectedChart.product_external_id}
                    </span>
                  )}
                  D = {editor.selectedChart?.d_ratio} D<sub>ном</sub>,
                  t = {editor.selectedChart?.temperature}°C
                  {editor.selectedChart?.rpm != null && (
                    <span className="ml-2">n = {editor.selectedChart.rpm} об/мин</span>
                  )}
                  {editor.scaleType === 'log' && (
                    <span className="ml-2 text-xs text-gray-400">(лог. шкала)</span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {editor.mode === 'edit' && (
                    <button onClick={() => editor.setShowAddCurve(true)}
                      className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white
                           px-3 py-1.5 rounded-lg transition-colors">
                      + Кривая
                    </button>
                  )}
                  {editor.selectedChart?.id
                    && !String(editor.selectedChart.id).startsWith('new_') && (
                    <button
                      onClick={() => setShowDuplicate(true)}
                      disabled={editor.duplicating}
                      className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700
                      text-gray-600 dark:text-gray-300 hover:border-blue-400 disabled:opacity-50"
                      title="Сохранить как копию графика (кривые, подложка, калибровка, оси, слои, толщины линий, выноски и их позиции)"
                    >
                      Сохранить как копию
                    </button>
                  )}
                  {editor.selectedChart && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null)
                          setShowDeleteConfirm(true)
                        }}
                        disabled={deletingChart}
                        className="text-xs px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900
                        text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                        title="Удалить график без возможности восстановления"
                      >
                        {deletingChart ? 'Удаление…' : 'Удалить'}
                      </button>
                      <button
                        type="button"
                        onClick={handleExportSvg}
                        disabled={exporting !== null}
                        className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700
                        text-gray-600 dark:text-gray-300 hover:border-blue-400 disabled:opacity-50"
                        title="Скачать график в векторном SVG (шрифт и подложка встраиваются)"
                      >
                        {exporting === 'svg' ? 'SVG…' : 'SVG'}
                      </button>
                      <button
                        type="button"
                        onClick={handleExportPdfCmyk}
                        disabled={exporting !== null}
                        className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700
                        text-gray-600 dark:text-gray-300 hover:border-blue-400 disabled:opacity-50"
                        title="Скачать PDF для печати в CMYK (300 dpi)"
                      >
                        {exporting === 'pdf' ? 'PDF…' : 'PDF CMYK'}
                      </button>
                    </>
                  )}
                  {exportError && (
                    <span className="text-[11px] text-red-600" title={exportError}>
                      {exportError}
                    </span>
                  )}
                  {deleteError && (
                    <span className="text-[11px] text-red-600" title={deleteError}>
                      {deleteError}
                    </span>
                  )}
                  {editor.mode === 'edit' && editor.activeCurveId && (
                    <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg">
                      {[['move', '✥ Двигать'], ['add', '+ Точка'], ['pan', '✋ Сдвиг']].map(([val, label]) => (
                        <button key={val} onClick={() => editor.setEditTool(val)}
                          className={`px-3 py-1 rounded text-xs transition-colors
      ${editor.editTool === val
                              ? 'bg-white dark:bg-neutral-900 text-gray-900 dark:text-white shadow-sm font-medium'
                              : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
                            }`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                  {editor.mode === 'edit' && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={editor.undo}
                        disabled={!editor.canUndo}
                        title="Отменить (Ctrl+Z)"
                        className="px-2 py-1.5 text-xs rounded border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 disabled:opacity-40"
                      >↶</button>
                      <button
                        type="button"
                        onClick={editor.redo}
                        disabled={!editor.canRedo}
                        title="Повторить (Ctrl+Shift+Z)"
                        className="px-2 py-1.5 text-xs rounded border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 disabled:opacity-40"
                      >↷</button>
                      <label className="flex items-center gap-1 text-[11px] text-gray-500 px-1">
                        <input
                          type="checkbox"
                          checked={snapEnabled}
                          onChange={e => setSnapEnabled(e.target.checked)}
                        />
                        привязка
                      </label>
                    </div>
                  )}
                  <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg">
                    {['view', 'edit'].map(m => (
                      <button key={m}
                        onClick={() => {
                          if (editor.mode === 'edit' && m !== 'edit') {
                            editor.requestDirtyGuard(
                              () => editor.setMode(m),
                              'Сохранить изменения перед выходом из редактора?',
                            )
                          } else {
                            editor.setMode(m)
                          }
                        }}
                        className={`px-3 py-1 rounded text-xs transition-colors
                    ${editor.mode === m
                            ? 'bg-white dark:bg-neutral-900 text-gray-900 dark:text-white shadow-sm font-medium'
                            : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
                          }`}>
                        {m === 'view' ? 'Просмотр' : 'Редактор'}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setShowChartInfo(true)}
                      className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700
                      text-gray-500 dark:text-gray-400 hover:border-blue-400 transition-colors"
                      title="Название графика и параметры (D/Dном, температура, обороты, страница)"
                    >
                      ✎ Параметры
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.setShowAxisSettings(v => !v)}
                      className={`text-xs px-3 py-1.5 rounded-lg border transition-colors
    ${editor.showAxisSettings
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                          : 'border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400'
                        }`}
                    >
                      ⚙ Оси
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowStyleEditor(true)}
                      className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700
                        text-gray-500 dark:text-gray-400 hover:border-blue-400 transition-colors"
                      title="Пресеты оформления (оси, сетка, шрифты, слои, выноски)"
                    >
                      🎨 Стили{activeStylePreset ? `: ${activeStylePreset.name}` : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowLayerEditor(true)}
                      className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700
                        text-gray-500 dark:text-gray-400 hover:border-blue-400 transition-colors"
                      title="Справочник слоёв: создание, настройка, пресеты слоёв"
                    >
                      🧩 Слои
                    </button>
                  </div>
                </div>
              </div>

              <div ref={editor.chartBoxRef}
                className="min-h-0 overflow-auto"
                style={{
                  height: renderedChartHeight + 18,
                  minHeight: styleChartHeight ? 140 : 418,
                }}>
                <FanChartEditor
                  {...chartRenderProps}
                  width={editor.chartWidth}
                  height={renderedChartHeight}
                  chartStyle={activeStyle}
                  formulaVars={editor.formulaVars}
                />
              </div>

              {useExportRenderer && (
                <div
                  ref={exportBoxRef}
                  aria-hidden="true"
                  style={{
                    position: 'fixed',
                    left: -100000,
                    top: 0,
                    visibility: 'hidden',
                    pointerEvents: 'none',
                  }}
                >
                  <FanChartEditor
                    {...chartRenderProps}
                    width={editor.chartWidth}
                    height={exportChartHeight}
                    chartStyle={exportStyle}
                    formulaVars={editor.formulaVars}
                    editable={false}
                    annotationsEditable={false}
                    activeCurveId={null}
                    selectedPoint={null}
                    snapEnabled={false}
                    backgroundVisible={false}
                    traceMode={false}
                    traceShowCurves={false}
                    ocrPickMode={false}
                    layoutRequest={null}
                    onPlotScaleChange={undefined}
                    chartKey={`${editor.selectedChart?.id ?? 'chart'}-print`}
                  />
                </div>
              )}

              {showLayoutAllConfirm && (
                <ConfirmModal
                  message="Разложить все подписи заново? Позиции, закреплённые вручную, будут перезаписаны."
                  danger={false}
                  onConfirm={() => {
                    setShowLayoutAllConfirm(false)
                    requestAutoLayout({ scope: 'all', includeManual: true })
                  }}
                  onCancel={() => setShowLayoutAllConfirm(false)}
                />
              )}

              <div className="shrink-0 flex flex-wrap items-center gap-x-4 gap-y-1">
                {editor.chartData.length > 0 && <FanChartLegend curves={editor.chartData} />}
                {editor.chartData.length === 0 && editor.mode === 'edit' && (
                  <div className="w-full text-center py-3 text-xs text-gray-400 border border-dashed
                              border-gray-200 dark:border-gray-700 rounded-xl">
                    График пустой — добавьте первую кривую
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </div>

      {/* Модалки */}
      {editor.showCreateChart && (
        <CreateChartModal
          productExternalId={editor.productId}
          onCreated={editor.handleChartCreated}
          onClose={() => editor.setShowCreateChart(false)}
        />
      )}
      {editor.showAddCurve && (
        <AddCurveModal
          defaultCurveType={editor.activeLayer}
          onAdd={editor.handleCurveAdded}
          onClose={() => editor.setShowAddCurve(false)}
        />
      )}
      {namingCurve && (
        <CurveNameModal
          key={String(namingCurve.id)}
          initialName={ensureCurveLabel(
            namingCurve.label || '',
            namingCurve.curve_type,
            editor.layerSettings,
          )}
          placeholder={getCurveLabelPlaceholder(namingCurve.curve_type)}
          onSave={(label) => {
            const normalized = ensureCurveLabel(
              label,
              namingCurve.curve_type,
              editor.layerSettings,
            )
            if (normalized !== (namingCurve.label || '')) {
              editor.handleCurveUpdate(namingCurve.id, { label: normalized })
            }
          }}
          onClose={() => setNamingCurveId(null)}
        />
      )}
      {showChartInfo && editor.selectedChart && (
        <ChartInfoModal
          chart={editor.selectedChart}
          onSave={(patch) => {
            editor.setSelectedChart(prev => (prev ? { ...prev, ...patch } : prev))
            editor.setCharts(prev => prev.map(c => (
              String(c.id) === String(editor.selectedChart.id) ? { ...c, ...patch } : c
            )))
          }}
          onClose={() => setShowChartInfo(false)}
        />
      )}
      {showDeleteConfirm && editor.selectedChart && (
        <ConfirmModal
          message={String(editor.selectedChart.id).startsWith('new_')
            ? 'Удалить несохранённый график? Все введённые кривые и настройки будут потеряны.'
            : `Удалить график «${editor.selectedChart.product_external_id || 'без названия'}»? Кривые, точки, подложка, выноски и привязанные фильтры будут удалены без возможности восстановления.`}
          onConfirm={handleConfirmDeleteChart}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}
      {showStyleEditor && (
        <ChartStyleEditorModal
          editor={editor}
          canWrite={canWrite}
          onClose={() => { setShowStyleEditor(false); setStylePreview(null) }}
          onPreviewStyle={setStylePreview}
        />
      )}
      {showLayerEditor && (
        <LayerEditorModal
          editor={editor}
          canWrite={canWrite}
          onClose={() => setShowLayerEditor(false)}
        />
      )}
      {showDuplicate && editor.selectedChart && (
        <DuplicateChartModal
          chart={editor.selectedChart}
          loading={editor.duplicating}
          onConfirm={async (payload) => {
            const res = await editor.handleDuplicateChart(payload)
            if (res.ok) {
              setShowDuplicate(false)
              reloadFilterOptions?.()
            }
            return res
          }}
          onClose={() => setShowDuplicate(false)}
        />
      )}
    </>
  )
}
