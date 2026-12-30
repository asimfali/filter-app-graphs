/* eslint-disable react/prop-types */
import { useEffect, useRef } from 'react'
import LeaderLabel from './LeaderLabel'
import {
  getLayerLabelLineWidth,
  isCurveLabelPlacement,
} from '../../pages/fanchart/chartConfig'
import { getLayerAxes, resolveAnnotationAnchor } from '../../pages/fanchart/chartMath'
import { computeLabelGeometry } from '../../pages/fanchart/labelLayout'
import {
  CURVE_ANCHOR_END_MARGIN_PX,
  projectPointToCurve,
} from '../../pages/fanchart/curveAnchors'

function AnnotationItem({
  annotation, curves, axes, scales, editable, locked, onUpdate, onBeforeEdit, measureText,
  lineWidth = 0.75, plotWidth = null, plotHeight = null, zoomed = false, styleConfig = null,
}) {
  const dragRef = useRef(null)
  const annotationRef = useRef(annotation)
  useEffect(() => { annotationRef.current = annotation }, [annotation])

  const anchorInfo = resolveAnnotationAnchor(annotation, curves)
  const layerType = anchorInfo.layerType || 'PRESSURE'
  const { xAxis, yAxis } = getLayerAxes(axes, layerType)
  const xScale = scales[xAxis?.id]
  const yScale = scales[yAxis?.id]
  if (!xScale || !yScale) return null

  const anchorSx = xScale(anchorInfo.x)
  const anchorSy = yScale(anchorInfo.y)
  const labelSx = xScale(annotation.label?.x ?? anchorInfo.x)
  const labelSy = yScale(annotation.label?.y ?? anchorInfo.y)
  if (![anchorSx, anchorSy, labelSx, labelSy].every(Number.isFinite)) return null

  // При zoom/pan точка привязки может уйти за поле графика — такая выноска
  // (вместе со стрелкой-лидером и подписью) не должна «висеть» в полях.
  if (
    (plotWidth != null && (anchorSx < 0 || anchorSx > plotWidth))
    || (plotHeight != null && (anchorSy < 0 || anchorSy > plotHeight))
  ) {
    return null
  }

  const color = styleConfig?.color || annotation.color || anchorInfo.curve?.color || '#111827'
  const fontSize = styleConfig?.fontSize || annotation.font_size || 11
  const text = annotation.text || ''
  const showLeader = styleConfig
    ? (styleConfig.showLeader && annotation.show_leader !== false)
    : annotation.show_leader !== false
  const effectiveLineWidth = styleConfig?.lineWidth ?? lineWidth
  const labelVariant = styleConfig?.labelVariant || 'shelf'
  const geometry = computeLabelGeometry({
    text,
    fontSize,
    labelX: labelSx,
    labelY: labelSy,
    anchorX: anchorSx,
    anchorY: anchorSy,
    showLeader,
    measureText,
    variant: labelVariant,
  })
  const { boxX, boxY, boxW, boxH } = geometry

  // При масштабировании подпись/стрелка, выходящая за пределы поля, должна
  // исчезать целиком, а не торчать в полях графика. В обычном масштабе
  // подписи по-прежнему можно выносить во внешние поля.
  if (
    zoomed
    && plotWidth != null && plotHeight != null
    && (
      boxX < 0 || boxY < 0
      || boxX + boxW > plotWidth || boxY + boxH > plotHeight
    )
  ) {
    return null
  }

  const handleMouseDown = (e) => {
    if (!editable || locked) return
    e.preventDefault()
    e.stopPropagation()
    onBeforeEdit?.()
    const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect()
    const startLabel = {
      x: annotationRef.current.label?.x ?? anchorInfo.x,
      y: annotationRef.current.label?.y ?? anchorInfo.y,
    }
    dragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startLabel,
      svgLeft: rect?.left ?? 0,
      svgTop: rect?.top ?? 0,
    }
    const onMove = (ev) => {
      const d = dragRef.current
      if (!d) return
      const dx = ev.clientX - d.startClientX
      const dy = ev.clientY - d.startClientY
      let nx = xScale.invert(xScale(d.startLabel.x) + dx)
      let ny = yScale.invert(yScale(d.startLabel.y) + dy)
      // Позиция не ограничивается полем сетки — выноску можно вынести в поля.
      if (xAxis?.scale_type === 'log' && nx <= 0) nx = d.startLabel.x
      if (yAxis?.scale_type === 'log' && ny <= 0) ny = d.startLabel.y
      onUpdate(annotationRef.current.id, {
        label: { x: +nx.toFixed(4), y: +ny.toFixed(4) },
        manual: true,
      })
    }
    const onUp = () => {
      dragRef.current = null
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handleAnchorMouseDown = (e) => {
    if (!editable || locked) return
    e.preventDefault()
    e.stopPropagation()
    onBeforeEdit?.()
    const startClientX = e.clientX
    const startClientY = e.clientY
    const startAnchor = { x: anchorInfo.x, y: anchorInfo.y }
    const curve = anchorInfo.curve
    const curvePoints = curve?.points?.length
      ? [...curve.points].sort((a, b) => a.x - b.x)
      : null
    const onMove = (ev) => {
      const dx = ev.clientX - startClientX
      const dy = ev.clientY - startClientY
      let nx = xScale.invert(xScale(startAnchor.x) + dx)
      let ny = yScale.invert(yScale(startAnchor.y) + dy)
      if (xAxis?.scale_type === 'log' && nx <= 0) nx = startAnchor.x
      if (yAxis?.scale_type === 'log' && ny <= 0) ny = startAnchor.y
      let anchorX = nx
      let anchorY = ny
      // Если выноска привязана к кривой — якорь скользит только по ней,
      // не попадая на концы кривой (там точки редактирования).
      if (curvePoints?.length >= 2) {
        const projected = projectPointToCurve(
          curvePoints,
          xScale(startAnchor.x) + dx,
          yScale(startAnchor.y) + dy,
          xScale,
          yScale,
          curve.interpolation,
          { marginPx: CURVE_ANCHOR_END_MARGIN_PX },
        )
        if (projected) {
          anchorX = projected.x
          anchorY = projected.y
        }
      }
      // При перетаскивании точка привязки отвязывается от конкретной точки
      // кривой, но остаётся на самой кривой.
      onUpdate(annotationRef.current.id, {
        point_index: null,
        anchor: { x: +anchorX.toFixed(4), y: +anchorY.toFixed(4) },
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

  return (
    <g
      className="fan-chart-annotation"
      data-annotation-id={annotation.id}
      style={{ cursor: editable && !locked ? 'move' : 'default' }}
      onMouseDown={handleMouseDown}
    >
      <LeaderLabel
        text={text}
        fontSize={fontSize}
        color={color}
        labelX={labelSx}
        labelY={labelSy}
        anchorX={anchorSx}
        anchorY={anchorSy}
        showLeader={showLeader}
        geometry={geometry}
        measureText={measureText}
        lineWidth={effectiveLineWidth}
        fontFamily={styleConfig?.fontFamily || ''}
        backingFill={styleConfig?.labelBackground || 'white'}
        backingOpacity={styleConfig?.labelBackgroundOpacity ?? 0.95}
        showLeaderPoint={Boolean(styleConfig?.showLeaderPoint)}
        leaderPoint={styleConfig?.leaderPoint || null}
        variant={labelVariant}
        borderColor={styleConfig?.labelBorderColor || ''}
        borderWidth={styleConfig?.labelBorderWidth ?? 1}
        borderOpacity={styleConfig?.labelBorderOpacity ?? 0.35}
        backdropBlur={styleConfig?.labelBackdropBlur ?? 4}
      />
      {/* Прозрачная область захвата для перетаскивания выноски */}
      {editable && !locked && (
        <>
          <rect
            data-annotation-hit="true"
            data-export-ignore="true"
            x={boxX - 4}
            y={boxY - 3}
            width={boxW + 8}
            height={boxH + 6}
            fill="transparent"
            pointerEvents="all"
          />
          {/* Точка привязки: её можно перетащить на нужную линию/место */}
          <circle
            cx={anchorSx}
            cy={anchorSy}
            r={3}
            fill={color}
            stroke="white"
            strokeWidth={1.2}
            pointerEvents="none"
            data-export-ignore="true"
          />
          <circle
            data-annotation-anchor={annotation.id}
            data-export-ignore="true"
            cx={anchorSx}
            cy={anchorSy}
            r={9}
            fill="transparent"
            pointerEvents="all"
            style={{ cursor: 'crosshair' }}
            onMouseDown={handleAnchorMouseDown}
          />
        </>
      )}
    </g>
  )
}

export default function AnnotationsLayer({
  annotations = [],
  curves = [],
  axes,
  scales,
  editable = false,
  layerSettings,
  onUpdate,
  onBeforeEdit,
  measureText = null,
  plotWidth = null,
  plotHeight = null,
  zoomed = false,
  styleConfig = null,
}) {
  if (!annotations?.length || !onUpdate) return null
  if (styleConfig && styleConfig.showAnnotations === false) return null
  return (
    <g className="fan-chart-annotations">
      {annotations.filter(a => !isCurveLabelPlacement(a)).map(annotation => {
        const curve = curves.find(c => String(c.id) === String(annotation.curve_id))
        const layerType = curve?.curve_type ?? annotation.layer_type ?? 'PRESSURE'
        const locked = layerSettings?.layers?.[layerType]?.locked === true
        const visible = layerSettings?.layers?.[layerType]?.visible !== false
        if (!visible) return null
        return (
          <AnnotationItem
            key={annotation.id}
            annotation={annotation}
            curves={curves}
            axes={axes}
            scales={scales}
            editable={editable}
            locked={locked}
            onUpdate={onUpdate}
            onBeforeEdit={onBeforeEdit}
            measureText={measureText}
            lineWidth={getLayerLabelLineWidth(layerType, layerSettings)}
            plotWidth={plotWidth}
            plotHeight={plotHeight}
            zoomed={zoomed}
            styleConfig={styleConfig}
          />
        )
      })}
    </g>
  )
}
