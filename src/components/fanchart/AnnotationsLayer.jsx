/* eslint-disable react/prop-types */
import { useEffect, useRef } from 'react'
import CurveLabelText from './CurveLabelText'
import { clampToDomain, getLayerAxes, resolveAnnotationAnchor } from '../../pages/fanchart/chartMath'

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
      if (xAxis) nx = clampToDomain(nx, xAxis)
      if (yAxis) ny = clampToDomain(ny, yAxis)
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

  return (
    <g
      className="fan-chart-annotation"
      data-annotation-id={annotation.id}
      style={{ cursor: editable && !locked ? 'move' : 'default' }}
      onMouseDown={handleMouseDown}
    >
      {annotation.show_leader !== false && (
        <line
          x1={anchorSx} y1={anchorSy}
          x2={labelSx} y2={labelSy}
          stroke={color} strokeWidth={0.7} opacity={0.75}
        />
      )}
      <rect
        x={labelSx - 2}
        y={labelSy - boxH / 2}
        width={textWidth + 4}
        height={boxH}
        rx={2}
        fill="white"
        opacity={0.82}
        className="dark:fill-neutral-900"
      />
      <text
        x={labelSx + 2}
        y={labelSy}
        fontSize={fontSize}
        fill={color}
        dominantBaseline="middle"
      >
        <CurveLabelText text={text} fontSize={fontSize} />
      </text>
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
      {annotations.map(annotation => {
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