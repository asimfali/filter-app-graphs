/* eslint-disable react/prop-types */
import { filterTicks, formatTick, generateTicks, isXAxis } from '../../pages/fanchart/chartMath'

function TicksForAxis({ axis, scale, domain }) {
  const ticks = filterTicks(
    generateTicks(domain[0], domain[1], axis.scale_type, isXAxis(axis) ? 10 : 8),
    scale,
    isXAxis(axis) ? 28 : 18,
  )
  return ticks
}

/**
 * Рисует произвольное число осей вокруг одного поля графика.
 * Первичные оси сохраняют привычное расположение подписей.
 */
export default function ChartAxes({
  axes, scales, domains, innerW, innerH,
}) {
  if (!axes?.items?.length) return null
  const style = axes.style ?? {}
  const axisWidth = Number(style.axis_line_width) || 1
  const arrowLen = Number(style.axis_arrow_length) || 8
  const arrowHalf = (Number(style.axis_arrow_width) || 7) / 2
  const axisLabelFontSize = Number(style.axis_label_font_size) || 12
  const axisTickFontSize = Number(style.axis_tick_font_size) || 10
  const tickTextOffsetX = Math.ceil(axisTickFontSize * 0.75)
  const tickTextOffsetY = Math.ceil(axisTickFontSize + 4)
  const leftAxes = axes.items
    .filter(a => a.orientation === 'left')
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
  const rightAxes = axes.items
    .filter(a => a.orientation === 'right')
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
  const bottomAxes = axes.items
    .filter(a => a.orientation === 'bottom')
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
  const topAxes = axes.items
    .filter(a => a.orientation === 'top')
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))

  const elements = []

  const renderXAxis = (axis, idx, isTop) => {
    const scale = scales[axis.id]
    const domain = domains[axis.id] ?? [axis.min, axis.max]
    if (!scale || !domain) return
    const ticks = TicksForAxis({ axis, scale, domain })
    const extraOffset = idx * 44
    const yBase = isTop ? 0 - extraOffset : innerH + extraOffset
    const dir = isTop ? -1 : 1
    // Подпись оси X — у правой стрелки, вплотную к своим тикам.
    const labelY = isTop
      ? yBase - tickTextOffsetY - axisLabelFontSize - 2
      : yBase + tickTextOffsetY + axisLabelFontSize + 2
    const stroke = axis.color || '#9ca3af'
    const tempText = axis.temperature != null && Number.isFinite(Number(axis.temperature))
      ? `t=${formatTick(Number(axis.temperature))}°C`
      : null

    elements.push(
      <g key={`x-${axis.id}`}>
        <line x1={0} y1={yBase} x2={innerW} y2={yBase} stroke={stroke} strokeWidth={axisWidth} />
        <polygon
          points={`${innerW + arrowLen},${yBase} ${innerW},${yBase - arrowHalf} ${innerW},${yBase + arrowHalf}`}
          fill={stroke}
        />
        {(axis.show_ticks !== false) && ticks.map(t => {
          const x = scale(t)
          return (
            <g key={`xt-${axis.id}-${t}`}>
              <line x1={x} y1={yBase} x2={x} y2={yBase + 4 * dir} stroke={stroke} strokeWidth={axisWidth} />
              <text
                x={x} y={yBase + tickTextOffsetY * dir}
                textAnchor="middle"
                fontSize={axisTickFontSize}
                fill={axis.color || '#6b7280'}
                className="font-gost"
              >
                {formatTick(t)}
              </text>
            </g>
          )
        })}
        <text
          x={innerW}
          y={labelY}
          textAnchor="end"
          fontSize={axisLabelFontSize}
          fill={axis.color || '#6b7280'}
          className="font-gost"
        >
          {axis.label}
        </text>
        {tempText && (
          <text
            x={0}
            y={yBase + dir * (tickTextOffsetY + axisTickFontSize + 2)}
            textAnchor="start"
            fontSize={axisTickFontSize}
            fill={axis.color || '#6b7280'}
            className="font-gost"
          >
            {tempText}
          </text>
        )}
      </g>,
    )
  }

  const renderYAxis = (axis, idx, isRight) => {
    const scale = scales[axis.id]
    const domain = domains[axis.id] ?? [axis.min, axis.max]
    if (!scale || !domain) return
    const ticks = TicksForAxis({ axis, scale, domain })
    const extraOffset = idx * 52
    const xBase = isRight ? innerW + 10 + extraOffset : -(extraOffset)
    const dir = isRight ? 1 : -1
    const stroke = axis.color || '#9ca3af'
    // Верхнюю числовую подпись (у стрелки) не показываем — на её месте
    // вертикальная подпись оси, поэтому она всегда рядом с осью и не
    // растягивает поле из-за длинных чисел соседних осей.
    const topTick = ticks.length ? ticks[ticks.length - 1] : null
    const labelX = xBase + dir * (tickTextOffsetX + Math.ceil(axisLabelFontSize * 0.5))
    const labelY = -arrowLen
    const tempText = axis.temperature != null && Number.isFinite(Number(axis.temperature))
      ? `t=${formatTick(Number(axis.temperature))}°C`
      : null

    elements.push(
      <g key={`y-${axis.id}`}>
        <line x1={xBase} y1={innerH} x2={xBase} y2={0} stroke={stroke} strokeWidth={axisWidth} />
        <polygon
          points={`${xBase},${-arrowLen} ${xBase - arrowHalf},0 ${xBase + arrowHalf},0`}
          fill={stroke}
        />
        {(axis.show_ticks !== false) && ticks.map(t => {
          const y = scale(t)
          const isTopTick = topTick != null && t === topTick
          return (
            <g key={`yt-${axis.id}-${t}`}>
              <line x1={xBase} y1={y} x2={xBase + 4 * dir} y2={y} stroke={stroke} strokeWidth={axisWidth} />
              {!isTopTick && (
                <text
                  x={xBase + tickTextOffsetX * dir}
                  y={y}
                  dy={Math.round(axisTickFontSize * 0.3)}
                  textAnchor={isRight ? 'start' : 'end'}
                  fontSize={axisTickFontSize}
                  fill={axis.color || '#6b7280'}
                  className="font-gost"
                >
                  {formatTick(t)}
                </text>
              )}
            </g>
          )
        })}
        <text
          x={labelX}
          y={labelY}
          textAnchor={isRight ? 'start' : 'end'}
          fontSize={axisLabelFontSize}
          fill={axis.color || '#6b7280'}
          transform={`rotate(${isRight ? 90 : -90} ${labelX} ${labelY})`}
          className="font-gost"
        >
          {axis.label}
        </text>
        {tempText && (
          <text
            x={xBase + dir * (tickTextOffsetX + axisLabelFontSize + 8)}
            y={innerH - 2}
            textAnchor={isRight ? 'end' : 'start'}
            fontSize={axisTickFontSize}
            fill={axis.color || '#6b7280'}
            transform={`rotate(${isRight ? 90 : -90} ${xBase + dir * (tickTextOffsetX + axisLabelFontSize + 8)} ${innerH - 2})`}
            className="font-gost"
          >
            {tempText}
          </text>
        )}
      </g>,
    )
  }

  leftAxes.forEach((axis, i) => renderYAxis(axis, i, false))
  rightAxes.forEach((axis, i) => renderYAxis(axis, i, true))
  bottomAxes.forEach((axis, i) => renderXAxis(axis, i, false))
  topAxes.forEach((axis, i) => renderXAxis(axis, i, true))

  return <g className="fan-chart-axes">{elements}</g>
}