/* eslint-disable react/prop-types */
import { useMemo, useState, useCallback, useRef, useEffect, useId } from 'react'
import { LinePath } from '@visx/shape'
import { GridRows, GridColumns } from '@visx/grid'
import { curveMonotoneX, curveLinear } from 'd3-shape'
import ChartAxes from '../fanchart/ChartAxes'
import AnnotationsLayer from '../fanchart/AnnotationsLayer'
import LeaderLabel from '../fanchart/LeaderLabel'
import CurveLabelText from '../fanchart/CurveLabelText'
import {
  applyStyleToAxes,
  applyStyleToLayers,
  getStyleAnnotationConfig,
  styleLineDasharray,
} from '../../pages/fanchart/stylePresets'
import { applyLayerRegistryToLayers, getLayerLabel } from '../../pages/fanchart/layerRegistry'
import {
  defaultLayerSettings,
  getLayerLabelFontSize,
  getLayerLabelLineWidth,
  getLayerLineType,
  getLayerLineWidth,
  getLineTypeDasharray,
  normalizeAxes,
  isCurveLabelPlacement,
} from '../../pages/fanchart/chartConfig'
import {
  axisScaleSpan,
  calibrationAspectRatio,
  calibrationImageTransform,
  clampToDomain,
  clampView,
  createViewScales,
  generateAxisTicks,
  getLayerAxes,
  getPrimaryAxes,
  panView,
  pixelToData,
  resolveAnnotationAnchor,
  splitAxisGridTicks,
  zoomAtPoint,
} from '../../pages/fanchart/chartMath'
import {
  computeLabelGeometry,
  createTextMeasurer,
  layoutLabels,
} from '../../pages/fanchart/labelLayout'
import { buildEfficiencyZonePolygon } from '../../pages/fanchart/efficiencyZone'
import {
  CURVE_ANCHOR_END_MARGIN_PX,
  CURVE_ANCHOR_STEP_PX,
  defaultCurveAnchorPoint,
  projectPointToCurve,
  sampleCurveOnScreen,
  sampleInteriorCurveAnchors,
} from '../../pages/fanchart/curveAnchors'

const CURVE_COLORS = {
  PRESSURE: '#1d4ed8',  // синий
  EFFICIENCY: '#16a34a',  // зелёный
  POWER: '#0072b6',  // голубой (как в оригинале)
  TIP_SPEED: '#9333ea',  // фиолетовый
  NETWORK: '#6b7280',
}

const TRACE_BATCH_COLORS = ['#f59e0b', '#2563eb', '#16a34a', '#dc2626', '#7c3aed', '#0891b2']

export const CURVE_TYPE_LABELS = {
  PRESSURE: 'Давление Pv(Q)',
  EFFICIENCY: 'КПД η(Q)',
  POWER: 'Мощность Nu(Q)',
  TIP_SPEED: 'Окружная скорость u(Q)',
}

function DraggablePoint({ cx, cy, onDragMove, onTooltip, color, onSelect, onBeforeEdit }) {
  const startPos = useRef(null)

  const handleMouseDown = (e) => {
    e.preventDefault()
    e.stopPropagation()
    onSelect?.()
    onBeforeEdit?.()
    startPos.current = { x: e.clientX, y: e.clientY }

    const onMove = (e) => {
      const dx = e.clientX - startPos.current.x
      const dy = e.clientY - startPos.current.y
      startPos.current = { x: e.clientX, y: e.clientY }
      onDragMove(dx, dy)
      onTooltip?.(e.clientX, e.clientY)
    }

    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      onTooltip?.(null)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <circle
      cx={cx} cy={cy} r={5}
      fill={color} stroke="white" strokeWidth={1.5}
      data-export-ignore="true"
      style={{ cursor: 'grab', touchAction: 'none' }}
      onMouseDown={handleMouseDown}
    />
  )
}

export default function FanChartEditor({
  width = 700,
  height = 500,
  curves = [],          // ← controlled: управляется снаружи
  onChange,             // ← обязателен для drag
  xDomain: xDomainProp = [0.3, 2],
  yDomain: yDomainProp = [60, 1000],
  editable = true,
  scaleType = 'log',
  activeCurveId = null,
  onAddPoint,
  editTool = 'move',
  operatingPoint = null,
  onCurveClick = null,
  xLabel = 'Q, тыс.м³/ч',
  yLabel = 'Pv, Па',
  // Расширенные возможности
  axes = null,
  layerSettings = null,
  activeLayer = 'PRESSURE',
  annotations = [],
  onUpdateAnnotation = null,
  onCurveLabelMove = null,
  annotationsEditable = null,
  layoutRequest = null,
  onLayoutApply = null,
  selectedPoint = null,
  onSelectPoint = null,
  onInsertPoint = null,
  backgroundImage = null,
  backgroundCalibration = null,
  backgroundVisible = true,
  backgroundOpacity = 0.65,
  traceMode = false,
  traceShowCurves = false,
  traceAnchors = [],
  tracePreview = null,
  traceBatchAnchors = [],
  traceBatchPreview = [],
  onTraceClick = null,
  ocrItems = [],
  ocrPickMode = false,
  onPickOcrText = null,
  onPickOcrAt = null,
  onDuplicateCurve = null,
  onCurveCopied = null,
  onCurveTranslated = null,
  onDeletePoint = null,
  chartKey = null,
  onBeforeEdit = null,
  onPlotScaleChange = null,
  snapEnabled = false,
  chartStyle = null,
  formulaVars = {},
}) {
  const resolvedAxes = useMemo(() => {
    const base = normalizeAxes(
      axes?.items?.length ? axes : null,
      {
        xDomain: xDomainProp,
        yDomain: yDomainProp,
        scaleType,
        xLabel,
        yLabel,
        formulaVars,
      },
    )
    return chartStyle ? applyStyleToAxes(base, chartStyle) : base
  }, [axes, xDomainProp, yDomainProp, scaleType, xLabel, yLabel, chartStyle, formulaVars])

  const resolvedLayerSettings = useMemo(() => {
    const base = applyLayerRegistryToLayers(layerSettings ?? defaultLayerSettings())
    return chartStyle ? applyStyleToLayers(base, chartStyle) : base
  }, [layerSettings, chartStyle])

  const annotationStyle = useMemo(
    () => getStyleAnnotationConfig(chartStyle),
    [chartStyle],
  )
  const labelVariant = annotationStyle?.labelVariant || 'shelf'
  const curveLabelShowLeader = annotationStyle ? annotationStyle.showLeader !== false : true
  const zoneConfig = chartStyle?.efficiency_zone || null
  const zoneEnabled = Boolean(zoneConfig && zoneConfig.enabled !== false)
  const zoneThreshold = zoneConfig?.threshold
  const efficiencyZonePolygon = useMemo(
    () => (zoneEnabled ? buildEfficiencyZonePolygon(curves, Number(zoneThreshold)) : null),
    [curves, zoneEnabled, zoneThreshold],
  )

  const rightMargin = useMemo(() => {
    const maxLabelLen = curves
      .filter(c => c.label)
      .reduce((max, c) => Math.max(max, c.label.length), 0)
    return Math.max(40, maxLabelLen * 6 + 16)
  }, [curves])

  const baseMargin = useMemo(() => {
    const count = (orientations) => resolvedAxes.items
      .filter(a => orientations.includes(a.orientation)).length
    const leftCount = count(['left'])
    const rightCount = count(['right'])
    const bottomCount = count(['bottom'])
    const topCount = count(['top'])
    return {
      top: topCount > 0 ? 20 + topCount * 34 + (topCount - 1) * 26 : 20,
      right: Math.max(40, rightMargin, rightCount > 0 ? 64 + (rightCount - 1) * 56 : 0),
      bottom: 60 + Math.max(0, bottomCount - 1) * 44,
      left: 65 + Math.max(0, leftCount - 1) * 56,
    }
  }, [rightMargin, resolvedAxes])

  const layout = useMemo(() => {
    const { xAxis, yAxis } = getPrimaryAxes(resolvedAxes)
    const spanX = axisScaleSpan(xAxis)
    const spanY = axisScaleSpan(yAxis)
    const storedScaleX = Number(xAxis?.px_per_unit)
    const storedScaleY = Number(yAxis?.px_per_unit)

    // Зафиксированный масштаб осей: при изменении min/max размеры поля
    // расширяются/сжимаются пропорционально диапазону, а пиксели на единицу
    // данных остаются прежними (кривые не сжимаются).
    if (storedScaleX > 0 && storedScaleY > 0) {
      const w = Math.max(10, spanX * storedScaleX)
      const h = Math.max(10, spanY * storedScaleY)
      return {
        margin: baseMargin,
        width: baseMargin.left + w + baseMargin.right,
        height: baseMargin.top + h + baseMargin.bottom,
        scaleX: storedScaleX,
        scaleY: storedScaleY,
      }
    }

    // Пропорции поля задаёт калибровка подложки и без её показа (режим
    // просмотра, скрытая подложка): иначе график «разъезжается» при
    // переключении редактор ↔ просмотр. При этом поле занимает всю доступную
    // ширину (картинка увеличивается целиком), а не остаётся маленьким
    // островком; по высоте SVG подстраивается под содержимое, без пустой
    // белой полосы снизу.
    if (!backgroundImage || !backgroundCalibration) {
      const w = Math.max(10, width - baseMargin.left - baseMargin.right)
      const h = Math.max(10, height - baseMargin.top - baseMargin.bottom)
      return {
        margin: baseMargin,
        width,
        height,
        scaleX: w / spanX,
        scaleY: h / spanY,
      }
    }
    const targetAspect = calibrationAspectRatio(backgroundCalibration, xAxis, yAxis)
    if (!targetAspect) {
      const w = Math.max(10, width - baseMargin.left - baseMargin.right)
      const h = Math.max(10, height - baseMargin.top - baseMargin.bottom)
      return {
        margin: baseMargin,
        width,
        height,
        scaleX: w / spanX,
        scaleY: h / spanY,
      }
    }
    const availW = Math.max(10, width - baseMargin.left - baseMargin.right)
    const availH = Math.max(10, height - baseMargin.top - baseMargin.bottom)
    let w = availW
    let h = availH
    if (availW / availH > targetAspect) {
      w = availH * targetAspect
    } else {
      h = availW / targetAspect
    }
    const extraX = Math.max(0, (availW - w) / 2)
    return {
      margin: {
        left: baseMargin.left + extraX,
        right: baseMargin.right + extraX,
        top: baseMargin.top,
        bottom: baseMargin.bottom,
      },
      width,
      height: Math.max(10, baseMargin.top + h + baseMargin.bottom),
      scaleX: w / spanX,
      scaleY: h / spanY,
    }
  }, [baseMargin, backgroundImage, backgroundCalibration, resolvedAxes, width, height])

  const {
    margin,
    width: renderWidth,
    height: renderHeight,
    scaleX: plotScaleX,
    scaleY: plotScaleY,
  } = layout
  const innerW = Math.max(10, renderWidth - margin.left - margin.right)
  const innerH = Math.max(10, renderHeight - margin.top - margin.bottom)

  useEffect(() => {
    if (!onPlotScaleChange) return
    if (!(plotScaleX > 0 && plotScaleY > 0)) return
    onPlotScaleChange({
      chartKey,
      x: plotScaleX,
      y: plotScaleY,
      availW: Math.max(10, width - baseMargin.left - baseMargin.right),
      availH: Math.max(10, height - baseMargin.top - baseMargin.bottom),
    })
  }, [onPlotScaleChange, chartKey, plotScaleX, plotScaleY, width, height, baseMargin])

  const curvesRef = useRef(curves)
  useEffect(() => { curvesRef.current = curves }, [curves])

  const [tooltip, setTooltip] = useState(null)
  const [curveDrag, setCurveDrag] = useState(null)
  const [, setHoveredCurve] = useState(null)
  const [curveTooltip, setCurveTooltip] = useState(null)
  const svgRef = useRef(null)
  const clipId = `fanchart-clip-${useId().replace(/[:]/g, '')}`

  const [view, setView] = useState({ k: 1, x0: 0, y0: 0 })

  useEffect(() => {
    setView({ k: 1, x0: 0, y0: 0 })
  }, [chartKey])

  useEffect(() => {
    setView(v => clampView(v, innerW, innerH))
  }, [innerW, innerH])

  const viewInfo = useMemo(
    () => createViewScales(resolvedAxes, innerW, innerH, view, formulaVars),
    [resolvedAxes, innerW, innerH, view, formulaVars],
  )
  const { scales, baseScales } = viewInfo
  const { xAxis: primaryXAxis, yAxis: primaryYAxis } = getPrimaryAxes(resolvedAxes)
  const isViewZoomed = view.k > 1 || view.x0 !== 0 || view.y0 !== 0
  const primaryXScale = scales[primaryXAxis?.id]
  const primaryYScale = scales[primaryYAxis?.id]
  const styleFontFamily = typeof resolvedAxes.style?.font_family === 'string'
    ? resolvedAxes.style.font_family
    : ''
  const measureText = useMemo(
    () => createTextMeasurer(styleFontFamily || undefined),
    [styleFontFamily],
  )

  const getCurveScales = useCallback((curveType) => {
    const { xAxis, yAxis } = getLayerAxes(resolvedAxes, curveType)
    return {
      xAxis,
      yAxis,
      xScale: scales[xAxis?.id],
      yScale: scales[yAxis?.id],
    }
  }, [resolvedAxes, scales])

  const getBaseCurveScales = useCallback((curveType) => {
    const { xAxis, yAxis } = getLayerAxes(resolvedAxes, curveType)
    return {
      xAxis,
      yAxis,
      xScale: baseScales[xAxis?.id],
      yScale: baseScales[yAxis?.id],
    }
  }, [resolvedAxes, baseScales])

  const handleTooltip = useCallback((screenX, screenY) => {
    if (screenX === null) { setTooltip(null); return }
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return
    const svgX = screenX - rect.left - margin.left
    const svgY = screenY - rect.top - margin.top
    if (!primaryXScale || !primaryYScale) return
    setTooltip({
      x: +primaryXScale.invert(svgX).toFixed(3),
      y: +primaryYScale.invert(svgY).toFixed(1),
      screenX: screenX - rect.left,
      screenY: screenY - rect.top,
    })
  }, [primaryXScale, primaryYScale, margin])

  const snapDataPoint = (x, y, xScale, yScale, xAxis, yAxis, ignoreCurveIdx, ignorePointIdx) => {
    if (!snapEnabled || !xScale || !yScale || !xAxis || !yAxis) return { x, y }
    let sx = xScale(x)
    let sy = yScale(y)
    let snappedX = x
    let snappedY = y
    let bestX = 7
    for (const tick of generateAxisTicks(xAxis, xAxis.min, xAxis.max, 10)) {
      const dist = Math.abs(xScale(tick) - sx)
      if (dist < bestX) { bestX = dist; snappedX = tick }
    }
    let bestY = 7
    for (const tick of generateAxisTicks(yAxis, yAxis.min, yAxis.max, 8)) {
      const dist = Math.abs(yScale(tick) - sy)
      if (dist < bestY) { bestY = dist; snappedY = tick }
    }
    let pointSnap = null
    let bestPointDist = 9
    ;(curvesRef.current || []).forEach((c, ci) => {
      if (!isCurveVisible(c)) return
      const scalesForCurve = getCurveScales(c.curve_type)
      if (!scalesForCurve.xScale || !scalesForCurve.yScale) return
      ;(c.points || []).forEach((p, pi) => {
        if (ci === ignoreCurveIdx && pi === ignorePointIdx) return
        const px = scalesForCurve.xScale(p.x)
        const py = scalesForCurve.yScale(p.y)
        const dist = Math.hypot(px - xScale(snappedX), py - yScale(snappedY))
        if (dist < bestPointDist) {
          bestPointDist = dist
          pointSnap = p
        }
      })
    })
    if (pointSnap) return { x: pointSnap.x, y: pointSnap.y }
    return { x: snappedX, y: snappedY }
  }

  // Drag — обновляем через onChange наружу
  const handleDrag = (curveIdx, pointIdx, dx, dy) => {
    const next = curvesRef.current.map((c, ci) => {
      if (ci !== curveIdx) return c
      const { xScale, yScale, xAxis, yAxis } = getCurveScales(c.curve_type)
      if (!xScale || !yScale) return c
      return {
        ...c,
        points: (c.points || []).map((p, pi) => {
          if (pi !== pointIdx) return p
          let newX = xScale.invert(xScale(p.x) + dx)
          let newY = yScale.invert(yScale(p.y) + dy)
          if (xAxis) newX = clampToDomain(newX, xAxis)
          if (yAxis) newY = clampToDomain(newY, yAxis)
          if (xAxis?.scale_type === 'log' && newX <= 0) newX = p.x
          if (yAxis?.scale_type === 'log' && newY <= 0) newY = p.y
          const snapped = snapDataPoint(newX, newY, xScale, yScale, xAxis, yAxis, curveIdx, pointIdx)
          newX = snapped.x
          newY = snapped.y
          return { ...p, x: +newX.toFixed(4), y: +newY.toFixed(4) }
        }),
      }
    })
    onChange?.(next)
  }

  const clientToPlot = (clientX, clientY) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return null
    return {
      sx: clientX - rect.left - margin.left,
      sy: clientY - rect.top - margin.top,
      rect,
    }
  }

  const handleCurveMouseDown = (e, curve) => {
    if (!editable || traceMode || e.button !== 0) return
    const isCopy = e.ctrlKey || e.metaKey
    if (isCopy) {
      if (!onDuplicateCurve || !onCurveTranslated) return
    } else {
      if (editTool !== 'move' || !onCurveTranslated) return
    }
    if (isCurveLocked(curve)) return
    e.preventDefault()
    e.stopPropagation()
    const target = isCopy ? onDuplicateCurve(curve.id) : curve
    if (!target) return
    const sourcePoints = target.points || []
    const startX = e.clientX
    const startY = e.clientY
    let moved = false
    setCurveDrag({ id: target.id, dx: 0, dy: 0 })
    const onMove = (ev) => {
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
        if (!moved) {
          moved = true
          if (!isCopy) {
            onBeforeEdit?.()
            onCurveClick?.(curve.id)
          }
        }
      }
      setCurveDrag({ id: target.id, dx, dy })
    }
    const onUp = (ev) => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      setCurveDrag(null)
      if (!moved) {
        if (isCopy) onCurveCopied?.(target)
        return
      }
      const { xScale, yScale } = getCurveScales(target.curve_type)
      if (!xScale || !yScale) return
      const nextPoints = sourcePoints.map(p => {
        const nx = xScale.invert(xScale(p.x) + dx)
        const ny = yScale.invert(yScale(p.y) + dy)
        return {
          ...p,
          x: +Number(nx).toFixed(4),
          y: +Number(ny).toFixed(4),
        }
      })
      const patches = []
      ;(annotations || []).forEach(a => {
        if (String(a.curve_id) !== String(target.id)) return
        const upd = {}
        if (a.point_index == null && a.anchor) {
          const ax = xScale.invert(xScale(a.anchor.x) + dx)
          const ay = yScale.invert(yScale(a.anchor.y) + dy)
          if (Number.isFinite(ax) && Number.isFinite(ay)) {
            upd.anchor = { x: +Number(ax).toFixed(4), y: +Number(ay).toFixed(4) }
          }
        }
        if (a.label) {
          const lx = xScale.invert(xScale(a.label.x) + dx)
          const ly = yScale.invert(yScale(a.label.y) + dy)
          if (Number.isFinite(lx) && Number.isFinite(ly)) {
            upd.label = { x: +Number(lx).toFixed(4), y: +Number(ly).toFixed(4) }
          }
        }
        if (Object.keys(upd).length) patches.push({ id: a.id, ...upd })
      })
      onCurveTranslated(target.id, nextPoints, patches)
      if (isCopy) onCurveCopied?.(target)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handlePlotClick = (e) => {
    if (ocrPickMode) {
      if (!onPickOcrAt) return
      const pos = clientToPlot(e.clientX, e.clientY)
      if (!pos || !bgTransform) return
      const { slopeX, slopeY, tx, ty } = bgTransform
      if (!slopeX || !slopeY) return
      const px = (pos.sx - tx) / slopeX
      const py = (pos.sy - ty) / slopeY
      if (!Number.isFinite(px) || !Number.isFinite(py)) return
      onPickOcrAt({ px, py })
      return
    }
    if (e.target.tagName === 'circle') return
    const pos = clientToPlot(e.clientX, e.clientY)
    if (!pos) return

    if (traceMode && onTraceClick) {
      if (!primaryXScale || !primaryYScale) return
      const x = +primaryXScale.invert(pos.sx).toFixed(3)
      const y = +primaryYScale.invert(pos.sy).toFixed(1)
      if (x > 0 && y > 0) onTraceClick({ x, y })
      return
    }

    if (!editable || !activeCurveId || editTool !== 'add') return
    const activeCurve = curves.find(c => String(c.id) === String(activeCurveId))
    if (activeCurve && isCurveLocked(activeCurve)) return
    const layerType = activeCurve?.curve_type ?? activeLayer
    const { xScale, yScale, xAxis, yAxis } = getCurveScales(layerType)
    if (!xScale || !yScale) return
    let x = xScale.invert(pos.sx)
    let y = yScale.invert(pos.sy)
    const snapped = snapDataPoint(x, y, xScale, yScale, xAxis, yAxis, -1, -1)
    x = +Number(snapped.x).toFixed(3)
    y = +Number(snapped.y).toFixed(1)
    if (x > 0 && y > 0) onAddPoint?.(activeCurveId, { x, y })
  }

  const handlePlotMouseDown = (e) => {
    const shouldPan = e.button === 1 || editTool === 'pan' || e.altKey
    if (!shouldPan) return
    e.preventDefault()
    let lastX = e.clientX
    let lastY = e.clientY
    const onMove = (ev) => {
      const dx = ev.clientX - lastX
      const dy = ev.clientY - lastY
      lastX = ev.clientX
      lastY = ev.clientY
      setView(v => panView(v, innerW, innerH, dx, dy))
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handleWheel = (e) => {
    const pos = clientToPlot(e.clientX, e.clientY)
    if (!pos) return
    if (pos.sx < 0 || pos.sy < 0 || pos.sx > innerW || pos.sy > innerH) return
    if (e.cancelable) e.preventDefault()
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
    setView(v => zoomAtPoint(v, innerW, innerH, pos.sx, pos.sy, factor))
  }
  const wheelHandlerRef = useRef(null)
  wheelHandlerRef.current = handleWheel
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return undefined
    const listener = (e) => wheelHandlerRef.current?.(e)
    svg.addEventListener('wheel', listener, { passive: false })
    return () => svg.removeEventListener('wheel', listener)
  }, [])

  const primaryXD = viewInfo.domains[primaryXAxis?.id] ?? [0.3, 2]
  const primaryYD = viewInfo.domains[primaryYAxis?.id] ?? [60, 1000]
  const primaryXMin = primaryXD[0]
  const primaryXMax = primaryXD[1]
  const primaryYMin = primaryYD[0]
  const primaryYMax = primaryYD[1]
  const gridXTicks = useMemo(
    () => splitAxisGridTicks(generateAxisTicks(primaryXAxis, primaryXMin, primaryXMax, 10), primaryXAxis),
    [primaryXAxis, primaryXMin, primaryXMax],
  )
  const gridYTicks = useMemo(
    () => splitAxisGridTicks(generateAxisTicks(primaryYAxis, primaryYMin, primaryYMax, 8), primaryYAxis),
    [primaryYAxis, primaryYMin, primaryYMax],
  )

  const isCurveVisible = (curve) => (
    resolvedLayerSettings.layers?.[curve.curve_type]?.visible !== false
  )
  const isCurveLocked = (curve) => (
    resolvedLayerSettings.layers?.[curve.curve_type]?.locked === true
  )

  const curveColor = (curve) => {
    const layerCfg = resolvedLayerSettings.layers?.[curve.curve_type]
    if (curve.color) return curve.color
    if (layerCfg?.color) return layerCfg.color
    if (curve.curve_type === 'PRESSURE') return '#111827'
    return CURVE_COLORS[curve.curve_type] ?? '#374151'
  }

  const curveLabelOverrides = useMemo(() => {
    const map = new Map()
    for (const a of annotations || []) {
      if (a?.kind !== 'curve_label' || a.curve_id == null) continue
      map.set(String(a.curve_id), {
        anchor: a.anchor,
        label: a.label,
        manual: a.manual !== false,
      })
    }
    return map
  }, [annotations])

  const labelPositions = useMemo(() => {
    const MIN_PX = 14
    const items = []
    ;(curves || []).forEach(curve => {
      if (!isCurveVisible(curve)) return
      if (!curve.points?.length || !curve.label) return
      const { xScale, yScale } = getCurveScales(curve.curve_type)
      if (!xScale || !yScale) return
      const sorted = [...curve.points].sort((a, b) => a.x - b.x)
      const defaultAnchor = defaultCurveAnchorPoint(
        sorted,
        xScale,
        yScale,
        curve.interpolation,
        { marginPx: CURVE_ANCHOR_END_MARGIN_PX },
      )
      if (!defaultAnchor) return
      const sx = defaultAnchor.px
      const sy = defaultAnchor.py
      if (!Number.isFinite(sx) || !Number.isFinite(sy)) return
      const override = curveLabelOverrides.get(String(curve.id))
      let fixed = false
      let labelSx = sx + 10
      let labelScreenY = sy
      if (override?.label) {
        const ox = xScale(override.label.x)
        const oy = yScale(override.label.y)
        if (Number.isFinite(ox) && Number.isFinite(oy)) {
          fixed = true
          labelSx = ox
          labelScreenY = oy
        }
      }
      let anchorSx = sx
      let anchorSy = sy
      let anchorData = {
        x: +Number(defaultAnchor.x).toFixed(4),
        y: +Number(defaultAnchor.y).toFixed(4),
      }
      if (override?.anchor) {
        const ax = xScale(override.anchor.x)
        const ay = yScale(override.anchor.y)
        if (Number.isFinite(ax) && Number.isFinite(ay)) {
          anchorSx = ax
          anchorSy = ay
          anchorData = { x: override.anchor.x, y: override.anchor.y }
        }
      }
      // Якорь метки вне видимого поля (после zoom/pan) — не рисуем стрелку
      // и подпись, иначе они «улетают» в поля графика.
      if (
        anchorSx < 0 || anchorSx > innerW || anchorSy < 0 || anchorSy > innerH
      ) {
        return
      }
      items.push({
        id: curve.id, curve, sx, sy, anchorSx, anchorSy, anchorData,
        labelSx, labelScreenY, fixed,
        label: curve.label, color: curveColor(curve), locked: isCurveLocked(curve),
        fontSize: getLayerLabelFontSize(curve.curve_type, resolvedLayerSettings),
        lineWidth: getLayerLabelLineWidth(curve.curve_type, resolvedLayerSettings),
      })
    })

    items.sort((a, b) => a.labelScreenY - b.labelScreenY)
    for (let i = 1; i < items.length; i++) {
      if (items[i].fixed) continue
      if (items[i].labelScreenY - items[i - 1].labelScreenY < MIN_PX) {
        items[i].labelScreenY = items[i - 1].labelScreenY + MIN_PX
      }
    }
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].fixed) continue
      if (items[i].labelScreenY > innerH) {
        items[i].labelScreenY = innerH
        if (i > 0 && !items[i - 1].fixed && items[i].labelScreenY - items[i - 1].labelScreenY < MIN_PX) {
          items[i - 1].labelScreenY = items[i].labelScreenY - MIN_PX
        }
      }
    }
    return items
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curves, resolvedAxes, scales, resolvedLayerSettings, innerW, innerH, curveLabelOverrides, curveLabelShowLeader])

  const lastLayoutRequestRef = useRef(null)

  useEffect(() => {
    const requestId = layoutRequest?.id
    if (requestId == null || requestId === 0 || !onLayoutApply) return
    if (lastLayoutRequestRef.current === requestId) return
    lastLayoutRequestRef.current = requestId

    const scope = layoutRequest.scope === 'active' ? 'active' : 'all'
    const includeManual = layoutRequest.includeManual === true
    const layerVisible = (type) => (
      resolvedLayerSettings.layers?.[type]?.visible !== false
    )
    const layerLocked = (type) => (
      resolvedLayerSettings.layers?.[type]?.locked === true
    )

    const items = []
    const curvesList = curves || []
    const annotationList = annotations || []
    const overrides = new Map()
    for (const a of annotationList) {
      if (a?.kind === 'curve_label' && a.curve_id != null) {
        overrides.set(String(a.curve_id), a)
      }
    }

    const scalePoint = (xScale, yScale, x, y) => {
      if (!xScale || !yScale) return null
      const sx = xScale(x)
      const sy = yScale(y)
      return Number.isFinite(sx) && Number.isFinite(sy) ? { x: sx, y: sy } : null
    }

    const anchorCandidatesFor = (curve, xScale, yScale) => {
      if (!curve?.points?.length || curve.points.length < 2) return []
      const sortedPoints = [...curve.points].sort((a, b) => a.x - b.x)
      const candidates = sampleInteriorCurveAnchors(
        sortedPoints,
        xScale,
        yScale,
        curve.interpolation,
        {
          marginPx: CURVE_ANCHOR_END_MARGIN_PX,
          stepPx: CURVE_ANCHOR_STEP_PX,
        },
      )
      return candidates.map(p => ({ x: p.px, y: p.py }))
    }

    // Метки кривых
    for (const curve of curvesList) {
      if (!curve || !layerVisible(curve.curve_type)) continue
      if (!curve.points?.length || !curve.label) continue
      const { xScale, yScale } = getBaseCurveScales(curve.curve_type)
      if (!xScale || !yScale) continue
      const sorted = [...curve.points].sort((a, b) => a.x - b.x)
      const defaultAnchor = defaultCurveAnchorPoint(
        sorted,
        xScale,
        yScale,
        curve.interpolation,
        { marginPx: CURVE_ANCHOR_END_MARGIN_PX },
      )
      if (!defaultAnchor) continue
      const defaultAnchorPx = { x: defaultAnchor.px, y: defaultAnchor.py }
      const override = overrides.get(String(curve.id))
      let anchorPx = defaultAnchorPx
      if (override?.anchor) {
        const p = scalePoint(xScale, yScale, override.anchor.x, override.anchor.y)
        if (p) anchorPx = p
      }
      let labelPx = { x: defaultAnchorPx.x + 10, y: defaultAnchorPx.y }
      if (override?.label) {
        const p = scalePoint(xScale, yScale, override.label.x, override.label.y)
        if (p) labelPx = p
      }
      const anchorCandidates = anchorCandidatesFor(curve, xScale, yScale)
      const layerType = curve.curve_type
      const inScope = scope !== 'active' || layerType === activeLayer
      const fixed = !inScope || layerLocked(layerType)
        || (!includeManual && Boolean(override) && override.manual !== false)
      items.push({
        id: `curve:${curve.id}`,
        kind: 'curve',
        curveId: curve.id,
        layerType,
        text: curve.label,
        fontSize: getLayerLabelFontSize(layerType, resolvedLayerSettings),
        anchorX: anchorPx.x,
        anchorY: anchorPx.y,
        anchorCandidates,
        anchorMovable: anchorCandidates.length > 0,
        labelX: labelPx.x,
        labelY: labelPx.y,
        manual: fixed,
        showLeader: curveLabelShowLeader,
      })
    }

    // Пользовательские выноски
    for (const a of annotationList) {
      if (!a || isCurveLabelPlacement(a)) continue
      if (!String(a.text ?? '').trim()) continue
      const anchorInfo = resolveAnnotationAnchor(a, curvesList)
      const layerType = anchorInfo.layerType || 'PRESSURE'
      if (!layerVisible(layerType)) continue
      const { xScale, yScale } = getBaseCurveScales(layerType)
      if (!xScale || !yScale) continue
      const anchorPx = scalePoint(xScale, yScale, anchorInfo.x, anchorInfo.y)
      if (!anchorPx) continue
      const labelPx = scalePoint(
        xScale,
        yScale,
        a.label?.x ?? anchorInfo.x,
        a.label?.y ?? anchorInfo.y,
      ) ?? anchorPx
      const anchorCurve = anchorInfo.curve
      const anchorCandidates = anchorCurve?.points?.length >= 2
        ? anchorCandidatesFor(anchorCurve, xScale, yScale)
        : []
      const inScope = scope !== 'active' || layerType === activeLayer
      const fixed = !inScope || layerLocked(layerType)
        || (!includeManual && a.manual !== false)
      items.push({
        id: `ann:${a.id}`,
        kind: 'annotation',
        annotationId: a.id,
        curveId: anchorCurve?.id ?? null,
        layerType,
        text: a.text || '',
        fontSize: a.font_size || 11,
        anchorX: anchorPx.x,
        anchorY: anchorPx.y,
        anchorCandidates,
        anchorMovable: anchorCandidates.length > 0,
        labelX: labelPx.x,
        labelY: labelPx.y,
        manual: fixed,
        showLeader: curveLabelShowLeader && a.show_leader !== false,
      })
    }

    // Координаты внутри группы с translate(margin.left, margin.top):
    // видимая область SVG — от -margin.left/-margin.top до правого/нижнего края.
    const bounds = {
      left: -margin.left + 2,
      top: -margin.top + 2,
      right: innerW + margin.right - 2,
      bottom: innerH + margin.bottom - 2,
    }
    const obstacles = []
    const hasLeft = resolvedAxes.items.some(a => a.orientation === 'left')
    const hasRight = resolvedAxes.items.some(a => a.orientation === 'right')
    const hasTop = resolvedAxes.items.some(a => a.orientation === 'top')
    const hasBottom = resolvedAxes.items.some(a => a.orientation === 'bottom')
    if (hasLeft) {
      obstacles.push({
        x: -margin.left, y: -margin.top, width: margin.left, height,
      })
    }
    if (hasRight) {
      obstacles.push({
        x: innerW, y: -margin.top, width: margin.right, height,
      })
    }
    if (hasTop) {
      obstacles.push({
        x: -margin.left, y: -margin.top, width, height: margin.top,
      })
    }
    if (hasBottom) {
      obstacles.push({
        x: -margin.left, y: innerH, width, height: margin.bottom,
      })
    }

    // Линии видимых кривых в базовых координатах — чтобы минимизировать
    // пересечения выносок с кривыми.
    const avoidLines = []
    for (const curve of curvesList) {
      if (!curve || !layerVisible(curve.curve_type)) continue
      if (!curve.points || curve.points.length < 2) continue
      const { xScale, yScale } = getBaseCurveScales(curve.curve_type)
      if (!xScale || !yScale) continue
      const sortedPoints = [...curve.points].sort((a, b) => a.x - b.x)
      const samples = sampleCurveOnScreen(
        sortedPoints,
        xScale,
        yScale,
        curve.interpolation,
      )
      if (samples.length < 2) continue
      const segments = []
      for (let i = 1; i < samples.length; i++) {
        segments.push({
          a: { x: samples[i - 1].px, y: samples[i - 1].py },
          b: { x: samples[i].px, y: samples[i].py },
        })
      }
      if (segments.length) {
        avoidLines.push({ id: curve.id, segments })
      }
    }

    const laid = layoutLabels({
      items,
      bounds,
      obstacles,
      avoidLines,
      measureText,
      variant: labelVariant,
    })
    const itemById = new Map(items.map(item => [item.id, item]))
    const placements = []
    for (const result of laid) {
      if (!result || result.fixed) continue
      const item = itemById.get(result.id)
      if (!item) continue
      const { xScale, yScale } = getBaseCurveScales(item.layerType)
      if (!xScale || !yScale) continue
      const x = xScale.invert(result.labelX)
      const y = yScale.invert(result.labelY)
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue
      const label = { x: +Number(x).toFixed(4), y: +Number(y).toFixed(4) }
      const placement = item.kind === 'annotation'
        ? { kind: 'annotation', id: item.annotationId, label }
        : { kind: 'curve', curveId: item.curveId, label }
      if (item.anchorMovable) {
        const ax = xScale.invert(result.anchorX)
        const ay = yScale.invert(result.anchorY)
        if (Number.isFinite(ax) && Number.isFinite(ay)) {
          placement.anchor = {
            x: +Number(ax).toFixed(4),
            y: +Number(ay).toFixed(4),
          }
        }
      }
      placements.push(placement)
    }
    onLayoutApply(placements, {
      recordHistory: layoutRequest.recordHistory !== false,
    })
    // Запускаем только по новому запросу из панели, не на каждое изменение данных.
  }, [layoutRequest, onLayoutApply, curves, annotations, resolvedAxes, resolvedLayerSettings,
    activeLayer, margin, innerW, innerH, width, height, getBaseCurveScales, measureText,
    curveLabelShowLeader, labelVariant])

  const handleCurveLabelMouseDown = (e, pos) => {
    if (!onCurveLabelMove || pos.locked || traceMode || ocrPickMode || e.button !== 0) return
    const { xAxis, yAxis, xScale, yScale } = getCurveScales(pos.curve.curve_type)
    if (!xScale || !yScale) return
    e.preventDefault()
    e.stopPropagation()
    onBeforeEdit?.()
    const startX = e.clientX
    const startY = e.clientY
    const startData = {
      x: xScale.invert(pos.labelSx),
      y: yScale.invert(pos.labelScreenY),
    }
    const onMove = (ev) => {
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      let nx = xScale.invert(xScale(startData.x) + dx)
      let ny = yScale.invert(yScale(startData.y) + dy)
      if (xAxis?.scale_type === 'log' && nx <= 0) nx = startData.x
      if (yAxis?.scale_type === 'log' && ny <= 0) ny = startData.y
      onCurveLabelMove(pos.curve.id, {
        anchor: pos.anchorData,
        label: { x: +Number(nx).toFixed(4), y: +Number(ny).toFixed(4) },
        manual: true,
      })
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handleCurveLabelAnchorMouseDown = (e, pos) => {
    if (!onCurveLabelMove || pos.locked || traceMode || ocrPickMode || e.button !== 0) return
    const { xAxis, yAxis, xScale, yScale } = getCurveScales(pos.curve.curve_type)
    if (!xScale || !yScale) return
    e.preventDefault()
    e.stopPropagation()
    onBeforeEdit?.()
    const startX = e.clientX
    const startY = e.clientY
    const startAnchor = pos.anchorData
    const labelData = {
      x: xScale.invert(pos.labelSx),
      y: yScale.invert(pos.labelScreenY),
    }
    const curvePoints = [...(pos.curve.points || [])].sort((a, b) => a.x - b.x)
    const onMove = (ev) => {
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      let nx = xScale.invert(xScale(startAnchor.x) + dx)
      let ny = yScale.invert(yScale(startAnchor.y) + dy)
      if (xAxis?.scale_type === 'log' && nx <= 0) nx = startAnchor.x
      if (yAxis?.scale_type === 'log' && ny <= 0) ny = startAnchor.y
      // Якорь метки кривой скользит только по самой кривой и не попадает на концы.
      const projected = projectPointToCurve(
        curvePoints,
        xScale(startAnchor.x) + dx,
        yScale(startAnchor.y) + dy,
        xScale,
        yScale,
        pos.curve.interpolation,
        { marginPx: CURVE_ANCHOR_END_MARGIN_PX },
      )
      const anchorX = projected ? projected.x : nx
      const anchorY = projected ? projected.y : ny
      onCurveLabelMove(pos.curve.id, {
        anchor: { x: +Number(anchorX).toFixed(4), y: +Number(anchorY).toFixed(4) },
        label: {
          x: +Number(labelData.x).toFixed(4),
          y: +Number(labelData.y).toFixed(4),
        },
        manual: true,
      })
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const bgTransform = useMemo(() => {
    if (!backgroundCalibration || !primaryXScale || !primaryYScale) return null
    return calibrationImageTransform(backgroundCalibration, primaryXScale, primaryYScale)
  }, [backgroundCalibration, primaryXScale, primaryYScale])

  const ocrPickBoxes = useMemo(() => {
    if (!ocrPickMode || !bgTransform || !backgroundVisible || !backgroundCalibration) return []
    if (bgTransform.segments && (!primaryXScale || !primaryYScale)) return []
    const boxes = []
    for (const item of ocrItems || []) {
      const text = String(item?.text ?? '').trim()
      const b = item?.bbox
      if (!text || !Array.isArray(b) || b.length < 4) continue
      const [x1, y1, x2, y2] = b.map(Number)
      if (![x1, y1, x2, y2].every(Number.isFinite)) continue
      const left = Math.min(x1, x2)
      const top = Math.min(y1, y2)
      const w = Math.abs(x2 - x1)
      const h = Math.abs(y2 - y1)
      if (w <= 0 || h <= 0) continue
      if (bgTransform.segments) {
        const mapX = px => primaryXScale(pixelToData(px, backgroundCalibration.x))
        const mapY = py => primaryYScale(pixelToData(py, backgroundCalibration.y))
        const px0 = mapX(left)
        const px1 = mapX(left + w)
        const py0 = mapY(top)
        const py1 = mapY(top + h)
        boxes.push({
          text,
          x: Math.min(px0, px1),
          y: Math.min(py0, py1),
          w: Math.abs(px1 - px0),
          h: Math.abs(py1 - py0),
        })
      } else {
        boxes.push({
          text,
          x: bgTransform.slopeX * left + bgTransform.tx,
          y: bgTransform.slopeY * top + bgTransform.ty,
          w: w * bgTransform.slopeX,
          h: h * bgTransform.slopeY,
        })
      }
    }
    return boxes
  }, [ocrPickMode, ocrItems, bgTransform, backgroundVisible, backgroundCalibration, primaryXScale, primaryYScale])

  const visibleCurves = (curves || []).filter(isCurveVisible)
  const traceActiveCurve = (curves || []).find(c => String(c.id) === String(activeCurveId))
  const traceLayerType = traceActiveCurve?.curve_type ?? activeLayer
  const traceScales = getCurveScales(traceLayerType)

  useEffect(() => {
    if (!editable || !selectedPoint || !onDeletePoint) return undefined
    const onKeyDown = (e) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      if (e.defaultPrevented) return
      const target = e.target
      if (target && (
        target.tagName === 'INPUT'
        || target.tagName === 'TEXTAREA'
        || target.tagName === 'SELECT'
        || target.isContentEditable
      )) return
      const curve = (curvesRef.current || []).find(
        c => String(c.id) === String(selectedPoint.curveId),
      )
      if (!curve || isCurveLocked(curve)) return
      e.preventDefault()
      onDeletePoint(selectedPoint.curveId, selectedPoint.pointIndex)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, selectedPoint, onDeletePoint, resolvedLayerSettings])

  const operatingColor = (op) => (
    op.is_target ? '#f97316' : op.in_working_zone !== false ? '#0891b2' : '#ef4444'
  )
  // Фон холста в предпросмотре: отдельный слой, чтобы opacity меняла только
  // заливку, а не прозрачность всего графика. Экспорт использует собственный
  // export.background и в этот слой не заглядывает.
  const canvasBackground = chartStyle?.canvas?.background || '#ffffff'
  const canvasBackgroundOpacityRaw = Number(chartStyle?.canvas?.background_opacity)
  const canvasBackgroundOpacity = Number.isFinite(canvasBackgroundOpacityRaw)
    ? Math.max(0, Math.min(1, canvasBackgroundOpacityRaw))
    : 1

  return (
    <div
      className="isolate rounded-xl border border-gray-200 p-2 relative shrink-0"
      style={{ width: renderWidth + 18 }}
    >
      <div
        aria-hidden="true"
        data-chart-background="true"
        className="pointer-events-none absolute inset-0 -z-10 rounded-xl"
        style={{ backgroundColor: canvasBackground, opacity: canvasBackgroundOpacity }}
      />
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1">
        <button
          type="button"
          title="Приблизить"
          onClick={() => setView(v => zoomAtPoint(v, innerW, innerH, innerW / 2, innerH / 2, 1.25))}
          className="px-2 py-0.5 text-xs rounded border border-gray-200 bg-white hover:bg-gray-50 text-gray-600"
        >+</button>
        <button
          type="button"
          title="Отдалить"
          onClick={() => setView(v => zoomAtPoint(v, innerW, innerH, innerW / 2, innerH / 2, 0.8))}
          className="px-2 py-0.5 text-xs rounded border border-gray-200 bg-white hover:bg-gray-50 text-gray-600"
        >−</button>
        <button
          type="button"
          title="Сбросить масштаб"
          onClick={() => setView({ k: 1, x0: 0, y0: 0 })}
          className="px-2 py-0.5 text-xs rounded border border-gray-200 bg-white hover:bg-gray-50 text-gray-600"
        >⤢</button>
      </div>
      <svg
        ref={svgRef}
        width={renderWidth}
        height={renderHeight}
        className="font-gost"
        style={{ touchAction: 'none' }}
      >
        <defs>
          <clipPath id={clipId}>
            <path d={`M0 0 H${innerW} V${innerH} H0 Z`} />
          </clipPath>
          {bgTransform?.segments?.map((seg, i) => (
            <clipPath key={`bg-clip-${i}`} id={`${clipId}-bg-${i}`}>
              <rect x={seg.clip.x} y={seg.clip.y} width={seg.clip.w} height={seg.clip.h} />
            </clipPath>
          ))}
        </defs>
        <g
          transform={`translate(${margin.left},${margin.top})`}
          style={{
            cursor: ocrPickMode
              ? 'crosshair'
              : traceMode
              ? 'crosshair'
              : editable && activeCurveId
                ? (editTool === 'add' ? 'crosshair' : editTool === 'pan' ? 'grab' : 'default')
                : 'default',
          }}
        >
          {/* Невидимая область для перехвата кликов/панорамирования */}
          <rect
            width={innerW} height={innerH} fill="transparent"
            onClick={handlePlotClick}
            onMouseDown={handlePlotMouseDown}
          />

          {/* Подложка (только в редакторе, если задана и видима) */}
          {backgroundImage && backgroundCalibration && backgroundVisible && bgTransform && (
            <g clipPath={`url(#${clipId})`} pointerEvents="none">
              {bgTransform.segments ? bgTransform.segments.map((seg, i) => (
                <g key={`bg-seg-${i}`} clipPath={`url(#${clipId}-bg-${i})`}>
                  <image
                    href={backgroundImage}
                    width={bgTransform.width}
                    height={bgTransform.height}
                    transform={seg.matrix}
                    opacity={traceMode ? 1 : backgroundOpacity}
                    preserveAspectRatio="none"
                  />
                </g>
              )) : (
                <image
                  href={backgroundImage}
                  width={bgTransform.width}
                  height={bgTransform.height}
                  transform={bgTransform.matrix}
                  opacity={traceMode ? 1 : backgroundOpacity}
                  preserveAspectRatio="none"
                />
              )}
            </g>
          )}

          <g
            clipPath={`url(#${clipId})`}
            data-chart-content="true"
            pointerEvents={traceMode && !ocrPickMode ? 'none' : undefined}
          >
          {!traceMode && zoneConfig && zoneEnabled && efficiencyZonePolygon
            && efficiencyZonePolygon.length >= 3 && primaryXScale && primaryYScale && (
            <path
              data-efficiency-zone="true"
              d={`${efficiencyZonePolygon.map(([x, y], index) => (
                `${index === 0 ? 'M' : 'L'}${primaryXScale(x)},${primaryYScale(y)}`
              )).join(' ')} Z`}
              fill={zoneConfig.fill || '#10B981'}
              fillOpacity={Number.isFinite(Number(zoneConfig.opacity))
                ? Number(zoneConfig.opacity)
                : 0.12}
              pointerEvents="none"
            />
          )}
          {!traceMode && (() => {
            const gs = resolvedAxes.style ?? {}
            const minorColor = gs.grid_minor_color || '#e5e7eb'
            const majorColor = gs.grid_major_color || '#d1d5db'
            const minorDash = styleLineDasharray(gs.grid_minor_line_type)
            const majorDash = styleLineDasharray(gs.grid_major_line_type)
            const gridOpacity = Number.isFinite(Number(gs.grid_opacity))
              ? Number(gs.grid_opacity) : 1
            const showMinorGrid = gs.grid_show_minor !== false
            const minorWidth = Math.max(1, Number(gs.grid_minor_width) || 0.5)
            return (
              <g pointerEvents="none" opacity={gridOpacity}>
                {showMinorGrid && (
                  <>
                    <GridRows scale={primaryYScale} width={innerW}
                      stroke={minorColor} strokeDasharray={minorDash || undefined}
                      strokeWidth={minorWidth}
                      tickValues={gridYTicks.minor} />
                    <GridColumns scale={primaryXScale} height={innerH}
                      stroke={minorColor} strokeDasharray={minorDash || undefined}
                      strokeWidth={minorWidth}
                      tickValues={gridXTicks.minor} />
                  </>
                )}
                <GridRows scale={primaryYScale} width={innerW}
                  stroke={majorColor} strokeDasharray={majorDash || undefined}
                  strokeWidth={gs.grid_major_width ?? 1}
                  tickValues={gridYTicks.major} />
                <GridColumns scale={primaryXScale} height={innerH}
                  stroke={majorColor} strokeDasharray={majorDash || undefined}
                  strokeWidth={gs.grid_major_width ?? 1}
                  tickValues={gridXTicks.major} />
              </g>
            )
          })()}

          {(!traceMode || traceShowCurves) && visibleCurves.map((curve, ci) => {
            const color = curveColor(curve)
            const layerCfg = resolvedLayerSettings.layers?.[curve.curve_type] ?? {}
            const isActive = activeCurveId != null && String(curve.id) === String(activeCurveId)
            const locked = isCurveLocked(curve)
            const { xScale, yScale } = getCurveScales(curve.curve_type)
            if (!xScale || !yScale) return null
            const sorted = [...(curve.points || [])].sort((a, b) => a.x - b.x)
            const opacity = (layerCfg.opacity ?? 1) * (activeCurveId && !isActive ? 0.35 : 1)
            const lineWidth = getLayerLineWidth(curve.curve_type, resolvedLayerSettings)
            const lineDasharray = getLineTypeDasharray(
              getLayerLineType(curve.curve_type, resolvedLayerSettings),
            )

            const isDraggingCopy = curveDrag && String(curveDrag.id) === String(curve.id)
            const curveInterpolation = curve.interpolation === 'linear' ? curveLinear : curveMonotoneX
            const curveInteractionHandlers = traceMode ? {} : {
              onMouseDown: (e) => handleCurveMouseDown(e, curve),
              onClick: () => onCurveClick?.(curve.id),
              onDoubleClick: (e) => {
                if (!editable || locked || !onInsertPoint) return
                e.stopPropagation()
                const pos = clientToPlot(e.clientX, e.clientY)
                if (!pos) return
                const x = +xScale.invert(pos.sx).toFixed(3)
                const y = +yScale.invert(pos.sy).toFixed(1)
                if (x > 0 && y > 0) onInsertPoint(curve.id, { x, y })
              },
              onMouseEnter: (e) => {
                setHoveredCurve(curve.id)
                const rect = svgRef.current?.getBoundingClientRect()
                if (rect) {
                  setCurveTooltip({
                    label: curve.label || getLayerLabel(curve.curve_type, curve.curve_type),
                    color,
                    x: e.clientX - rect.left,
                    y: e.clientY - rect.top - 10,
                  })
                }
              },
              onMouseLeave: () => {
                setHoveredCurve(null)
                setCurveTooltip(null)
              },
            }
            return (
              <g key={curve.id ?? ci}
                transform={isDraggingCopy ? `translate(${curveDrag.dx},${curveDrag.dy})` : undefined}>
                {sorted.length >= 2 && (
                  <>
                    <LinePath
                      data={sorted}
                      x={d => xScale(d.x)}
                      y={d => yScale(d.y)}
                      curve={curveInterpolation}
                      stroke={color}
                      strokeWidth={lineWidth}
                      strokeDasharray={lineDasharray || undefined}
                      fill="none"
                      opacity={opacity}
                      data-export-opacity={layerCfg.opacity ?? 1}
                      pointerEvents={traceMode ? 'none' : undefined}
                      style={{ cursor: 'pointer' }}
                      {...curveInteractionHandlers}
                    />
                    {/* Невидимый широкий контур: попасть по тонкой кривой для выбора и Ctrl+переноса */}
                    <LinePath
                      data={sorted}
                      x={d => xScale(d.x)}
                      y={d => yScale(d.y)}
                      curve={curveInterpolation}
                    >
                      {({ path }) => (
                        <path
                          d={path(sorted) || ''}
                          stroke="transparent"
                          strokeWidth={16}
                          strokeLinecap="round"
                          fill="none"
                          pointerEvents={traceMode ? 'none' : 'stroke'}
                          style={{ cursor: 'pointer' }}
                          data-curve-hit-area={curve.id ?? ci}
                          data-export-ignore="true"
                          {...curveInteractionHandlers}
                        />
                      )}
                    </LinePath>
                  </>
                )}
                {editable && !locked && (curve.points || []).map((pt, pi) => (
                  <DraggablePoint
                    key={pi}
                    cx={xScale(pt.x)}
                    cy={yScale(pt.y)}
                    color={color}
                    onDragMove={(dx, dy) => handleDrag(ci, pi, dx, dy)}
                    onTooltip={handleTooltip}
                    onSelect={() => onSelectPoint?.(curve.id, pi)}
                    onBeforeEdit={onBeforeEdit}
                  />
                ))}
                {editable && selectedPoint
                  && String(selectedPoint.curveId) === String(curve.id)
                  && curve.points?.[selectedPoint.pointIndex] && (
                  <circle
                    cx={xScale(curve.points[selectedPoint.pointIndex].x)}
                    cy={yScale(curve.points[selectedPoint.pointIndex].y)}
                    r={8}
                    fill="none"
                    stroke={color}
                    strokeWidth={1.5}
                    pointerEvents="none"
                    data-export-ignore="true"
                  />
                )}
              </g>
            )
          })}

          {/* Рабочие точки */}
          {!traceMode && operatingPoint && primaryXScale && primaryYScale && operatingPoint.map((op, i) => {
            const cx = primaryXScale(op.q)
            const cy = primaryYScale(op.pv)
            const color = operatingColor(op)
            const line1 = `Q=${op.q} тыс.м³/ч`
            const line2 = `Pv=${op.pv} Па`
            const labelW = Math.max(line1.length, line2.length) * 6.5 + 12

            // Чередуем: чётные — вправо-вверх, нечётные — влево-вверх
            const side = i % 2 === 0 ? 1 : -1
            const offsetX = side === 1 ? 10 : -(labelW + 10)
            const offsetY = -20 - Math.floor(i / 2) * 50

            return (
              <g key={i}>
                <line x1={cx} y1={cy} x2={cx} y2={innerH}
                  stroke={color} strokeWidth={1} strokeDasharray="4,3" opacity={0.5} />
                <line x1={0} y1={cy} x2={cx} y2={cy}
                  stroke={color} strokeWidth={1} strokeDasharray="4,3" opacity={0.5} />
                <circle cx={cx} cy={cy} r={6} fill={color} stroke="white" strokeWidth={2} />
                <line
                  x1={cx} y1={cy}
                  x2={cx + offsetX + (side === 1 ? 0 : labelW)}
                  y2={cy + offsetY + 36}
                  stroke={color} strokeWidth={1} opacity={0.5}
                />
                <g transform={`translate(${cx + offsetX}, ${cy + offsetY})`}>
                  <rect x={-4} y={-4} width={labelW} height={36} rx={4}
                    fill="white" stroke={color} strokeWidth={1}
                    className="dark:fill-neutral-900"
                  />
                  <text x={labelW / 2 - 4} y={10} textAnchor="middle"
                    fontSize={11} fill={color} fontWeight="500">
                    {line1}
                  </text>
                  <text x={labelW / 2 - 4} y={25} textAnchor="middle"
                    fontSize={11} fill={color} fontWeight="500">
                    {line2}
                  </text>
                </g>
              </g>
            )
          })}

          {/* Якоря и предпросмотр трассировки */}
          {traceMode && primaryXScale && primaryYScale && traceAnchors?.map((a, i) => (
            <circle
              key={`trace-anchor-${i}`}
              cx={primaryXScale(a.x)} cy={primaryYScale(a.y)} r={5}
              fill="#f59e0b" stroke="white" strokeWidth={1.5}
              pointerEvents="none"
              data-export-ignore="true"
            />
          ))}
          {tracePreview?.length >= 2 && traceScales.xScale && traceScales.yScale && (
            <LinePath
              data={tracePreview}
              x={d => traceScales.xScale(d.x)}
              y={d => traceScales.yScale(d.y)}
              curve={curveMonotoneX}
              fill="none"
              stroke="#f59e0b"
              strokeWidth={2}
              strokeDasharray="4 3"
              pointerEvents="none"
              data-export-ignore="true"
            />
          )}
          {traceMode && primaryXScale && primaryYScale && traceBatchAnchors?.map((a, i) => {
            const pairIndex = Math.floor(i / 2)
            const isStart = i % 2 === 0
            const color = TRACE_BATCH_COLORS[pairIndex % TRACE_BATCH_COLORS.length]
            return (
              <g key={`trace-batch-anchor-${i}`} pointerEvents="none" data-export-ignore="true">
                <circle
                  cx={primaryXScale(a.x)} cy={primaryYScale(a.y)} r={5}
                  fill={color} stroke="white" strokeWidth={1.5}
                />
                <text
                  x={primaryXScale(a.x)} y={primaryYScale(a.y) - 9}
                  textAnchor="middle" fontSize={10} fontWeight="600" fill={color}
                  style={{ paintOrder: 'stroke', stroke: 'white', strokeWidth: 2 }}
                >
                  {`${pairIndex + 1}${isStart ? 'н' : 'к'}`}
                </text>
              </g>
            )
          })}
          {traceMode && traceScales.xScale && traceScales.yScale
            && traceBatchPreview?.map((item, i) => {
              const points = item?.points?.length >= 2 ? item.points : null
              if (!points) return null
              const color = TRACE_BATCH_COLORS[i % TRACE_BATCH_COLORS.length]
              return (
                <LinePath
                  key={`trace-batch-preview-${i}`}
                  data={points}
                  x={d => traceScales.xScale(d.x)}
                  y={d => traceScales.yScale(d.y)}
                  curve={curveMonotoneX}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  pointerEvents="none"
                  data-export-ignore="true"
                />
              )
            })}

            {ocrPickBoxes.length > 0 && (
              <g data-export-ignore="true">
                {ocrPickBoxes.map((box, i) => (
                  <rect
                    key={`ocr-pick-${i}-${box.text}`}
                    x={box.x} y={box.y} width={box.w} height={box.h}
                    fill="rgba(59,130,246,0.16)"
                    stroke="#2563eb"
                    strokeWidth={1.2}
                    strokeDasharray="3 2"
                    style={{ cursor: 'pointer' }}
                    pointerEvents="all"
                    onClick={(e) => {
                      e.stopPropagation()
                      onPickOcrText?.(box.text)
                    }}
                  >
                    <title>{box.text}</title>
                  </rect>
                ))}
              </g>
            )}
          </g>

          {/* Выноски (пользовательские подписи) — вне clipPath, чтобы их
              можно было свободно ставить в поля графика */}
          {!traceMode && (
            <g>
              <AnnotationsLayer
                annotations={annotations}
                curves={curves}
                axes={resolvedAxes}
                scales={scales}
                editable={annotationsEditable ?? editable}
                layerSettings={resolvedLayerSettings}
                onUpdate={onUpdateAnnotation}
                onBeforeEdit={onBeforeEdit}
                measureText={measureText}
                plotWidth={innerW}
                plotHeight={innerH}
                zoomed={isViewZoomed}
                styleConfig={annotationStyle}
              />
            </g>
          )}

          {/* Автоматические метки кривых — вне clipPath, чтобы не обрезались
              границей сетки и могли выходить в поля графика; подпись можно
              перетаскивать мышью (позиция сохраняется в графике) */}
          {!traceMode && annotationStyle?.showCurveLabels !== false && (
          <g data-chart-labels="true" pointerEvents="none">
            {labelPositions.map(pos => {
              const isActive = activeCurveId != null && String(pos.id) === String(activeCurveId)
              const fontSize = pos.fontSize
              const geometry = computeLabelGeometry({
                text: pos.label,
                fontSize,
                labelX: pos.labelSx,
                labelY: pos.labelScreenY,
                anchorX: pos.anchorSx,
                anchorY: pos.anchorSy,
                showLeader: curveLabelShowLeader,
                measureText,
                variant: labelVariant,
              })
              if (
                isViewZoomed
                && (
                  geometry.boxX < 0 || geometry.boxY < 0
                  || geometry.boxX + geometry.boxW > innerW
                  || geometry.boxY + geometry.boxH > innerH
                )
              ) {
                return null
              }
              const labelW = geometry.boxW
              const labelH = geometry.boxH
              const canDrag = Boolean(
                onCurveLabelMove && !pos.locked && !traceMode && !ocrPickMode,
              )
              return (
                <g key={`label-${pos.id}`}
                  data-export-opacity="1"
                  opacity={(activeCurveId && !isActive ? 0.35 : 1)}>
                  <LeaderLabel
                    text={pos.label}
                    fontSize={fontSize}
                    color={pos.color}
                    textColor={pos.color === '#ffffff' ? '#111827' : pos.color}
                    labelX={pos.labelSx}
                    labelY={pos.labelScreenY}
                    anchorX={pos.anchorSx}
                    anchorY={pos.anchorSy}
                    showLeader={curveLabelShowLeader}
                    geometry={geometry}
                    measureText={measureText}
                    backingOpacity={annotationStyle?.labelBackgroundOpacity ?? 0.9}
                    backingFill={annotationStyle?.labelBackground || 'white'}
                    lineWidth={pos.lineWidth}
                    fontFamily={annotationStyle?.fontFamily || styleFontFamily}
                    showLeaderPoint={Boolean(annotationStyle?.showLeaderPoint)}
                    leaderPoint={annotationStyle?.leaderPoint || null}
                    variant={labelVariant}
                    borderColor={annotationStyle?.labelBorderColor || ''}
                    borderWidth={annotationStyle?.labelBorderWidth ?? 1}
                    borderOpacity={annotationStyle?.labelBorderOpacity ?? 0.35}
                    backdropBlur={annotationStyle?.labelBackdropBlur ?? 4}
                  />
                  {canDrag && (
                    <>
                      <rect
                        data-curve-label-hit={pos.id}
                        x={geometry.boxX - 4}
                        y={geometry.boxY - 3}
                        width={labelW + 8}
                        height={labelH + 6}
                        fill="transparent"
                        pointerEvents="all"
                        data-export-ignore="true"
                        style={{ cursor: 'move' }}
                        onMouseDown={(e) => handleCurveLabelMouseDown(e, pos)}
                      />
                      {/* Точка привязки метки кривой — можно перетащить на нужную линию */}
                      <circle
                        cx={pos.anchorSx}
                        cy={pos.anchorSy}
                        r={3}
                        fill={pos.color}
                        stroke="white"
                        strokeWidth={1.2}
                        pointerEvents="none"
                        data-export-ignore="true"
                      />
                      <circle
                        data-curve-label-anchor-hit={pos.id}
                        data-export-ignore="true"
                        cx={pos.anchorSx}
                        cy={pos.anchorSy}
                        r={9}
                        fill="transparent"
                        pointerEvents="all"
                        style={{ cursor: 'crosshair' }}
                        onMouseDown={(e) => handleCurveLabelAnchorMouseDown(e, pos)}
                      />
                    </>
                  )}
                </g>
              )
            })}
          </g>
          )}

          <g pointerEvents="none">
            <ChartAxes
              axes={resolvedAxes}
              scales={scales}
              domains={viewInfo.domains}
              innerW={innerW}
              innerH={innerH}
              margin={margin}
              primaryIds={{ x: resolvedAxes.primary_x, y: resolvedAxes.primary_y }}
              measureText={measureText}
            />
          </g>
        </g>

        {tooltip && (
          <g data-export-ignore="true">
            <line x1={tooltip.screenX} y1={margin.top}
              x2={tooltip.screenX} y2={margin.top + innerH}
              stroke="#6b7280" strokeWidth={1} strokeDasharray="4,3" />
            <line x1={margin.left} y1={tooltip.screenY}
              x2={margin.left + innerW} y2={tooltip.screenY}
              stroke="#6b7280" strokeWidth={1} strokeDasharray="4,3" />
            <g transform={`translate(${tooltip.screenX}, ${tooltip.screenY})`}>
              <rect x={8} y={-28} width={120} height={22} rx={4} fill="rgba(0,0,0,0.75)" />
              <text x={68} y={-13} textAnchor="middle" fontSize={11} fill="white">
                <CurveLabelText
                  text={`Q=${tooltip.x}  Pv=${tooltip.y} Па`}
                  fontSize={11}
                />
              </text>
            </g>
          </g>
        )}
        {curveTooltip && (
          <g data-export-ignore="true" transform={`translate(${curveTooltip.x}, ${curveTooltip.y})`}>
            <rect
              x={-4} y={-18}
              width={curveTooltip.label.length * 7 + 8}
              height={22} rx={4}
              fill="rgba(0,0,0,0.75)"
            />
            <text
              x={curveTooltip.label.length * 3.5}
              y={-3}
              textAnchor="middle"
              fontSize={11}
              fill={curveTooltip.color}
            >
              <CurveLabelText text={curveTooltip.label} fontSize={11} />
            </text>
          </g>
        )}
      </svg>
    </div>
  )
}
