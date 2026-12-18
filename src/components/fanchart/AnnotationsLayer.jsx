/* eslint-disable react/prop-types */
import { useEffect, useRef } from 'react'
import CurveLabelText from './CurveLabelText'
import { isCurveLabelPlacement } from '../../pages/fanchart/chartConfig'
import { getLayerAxes, resolveAnnotationAnchor } from '../../pages/fanchart/chartMath'

function AnnotationItem({
  annotation, curves, axes, scales, editable, locked, onUpdate, onBeforeEdit,
}) {
  const dragRef = useRef(null)
  const annotationRef = useRef(annotation)
  useEffect(() => { annotationRef.current = annotation }, [annotation])

  const anchorInfo = resolveAnnotationAnchor(annotation, curves, axes)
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

  const color = annotation.color || anchorInfo.curve?.color || '#111827'
  const fontSize = annotation.font_size || 11
  const text = annotation.text || ''
  const textWidth = Math.max(18, text.length * fontSize * 0.62 + 8)
  const boxH = fontSize + 8
  const boxPadX = 4
  const boxX = labelSx - boxPadX
  const boxY = labelSy - boxH / 2
  const boxW = textWidth + boxPadX * 2
  const showLeader = annotation.show_leader !== false

  // Конец линии-указателя — ближайшая точка на рамке текста, чтобы линия
  // не проходила поверх подписи.
  const clampPx = (v, min, max) => Math.max(min, Math.min(max, v))
  let leaderEndX = boxX
  let leaderEndY = clampPx(anchorSy, boxY, boxY + boxH)
  if (anchorSx > boxX + boxW) {
    leaderEndX = boxX + boxW
    leaderEndY = clampPx(anchorSy, boxY, boxY + boxH)
  } else if (anchorSx >= boxX) {
    if (anchorSy < boxY) {
      leaderEndX = clampPx(anchorSx, boxX, boxX + boxW)
      leaderEndY = boxY
    } else if (anchorSy > boxY + boxH) {
      leaderEndX = clampPx(anchorSx, boxX, boxX + boxW)
      leaderEndY = boxY + boxH
    } else {
      leaderEndX = boxX
      leaderEndY = anchorSy
    }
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
    const onMove = (ev) => {
      const dx = ev.clientX - startClientX
      const dy = ev.clientY - startClientY
      let nx = xScale.invert(xScale(startAnchor.x) + dx)
      let ny = yScale.invert(yScale(startAnchor.y) + dy)
      if (xAxis?.scale_type === 'log' && nx <= 0) nx = startAnchor.x
      if (yAxis?.scale_type === 'log' && ny <= 0) ny = startAnchor.y
      // При перетаскивании точка привязки отвязывается от точки кривой и
      // становится свободной координатой.
      onUpdate(annotationRef.current.id, {
        point_index: null,
        anchor: { x: +nx.toFixed(4), y: +ny.toFixed(4) },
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
      {showLeader && (
        <line
          x1={anchorSx} y1={anchorSy}
          x2={leaderEndX} y2={leaderEndY}
          stroke={color} strokeWidth={0.8} opacity={0.85}
        />
      )}
      {/* Подпись как на графиках по ГОСТ: обычный текст на белой подложке,
          перекрывающей линии сетки/кривых */}
      <rect
        x={boxX}
        y={boxY}
        width={boxW}
        height={boxH}
        rx={1}
        fill="white"
        opacity={0.95}
      />
      <text
        x={labelSx}
        y={labelSy}
        fontSize={fontSize}
        fill={color}
        dominantBaseline="middle"
        pointerEvents="none"
        className="font-gost"
      >
        <CurveLabelText text={text} fontSize={fontSize} />
      </text>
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
}) {
  if (!annotations?.length || !onUpdate) return null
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
          />
        )
      })}
    </g>
  )
}