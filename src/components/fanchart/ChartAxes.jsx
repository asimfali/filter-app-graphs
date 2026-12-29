/* eslint-disable react/prop-types */
import { filterTicks, formatTick, generateAxisTicks, isXAxis } from '../../pages/fanchart/chartMath'
import { estimateTextWidth } from '../../pages/fanchart/labelLayout'

function TicksForAxis({ axis, scale, domain }) {
  const ticks = filterTicks(
    generateAxisTicks(axis, domain[0], domain[1], isXAxis(axis) ? 10 : 8),
    scale,
    isXAxis(axis) ? 28 : 18,
  )
  return ticks
}

function axisMidValue(axis) {
  const min = Number(axis?.min)
  const max = Number(axis?.max)
  if (!(Number.isFinite(min) && Number.isFinite(max) && min < max)) return null
  if (axis?.scale_type === 'log' && min > 0 && max > 0) return Math.sqrt(min * max)
  return (min + max) / 2
}

// Диапазон значений, для которых рисуются числовые подписи шкалы.
// Если оси Y разнесены на обе стороны (left и right, как в ВПК-диаграммах),
// подписи делятся по половинам: левые — от min до середины, правые — от
// середины до max, чтобы шкалы не накладывались. Явные tick_label_min/max
// из настроек оси переопределяют авто-диапазон.
function tickLabelRange(axis, splitYSides) {
  const min = Number(axis?.min)
  const max = Number(axis?.max)
  let lo = min
  let hi = max
  if (splitYSides && !isXAxis(axis)) {
    const mid = axisMidValue(axis)
    if (mid != null) {
      if (axis.orientation === 'right') lo = Math.max(lo, mid)
      else hi = Math.min(hi, mid)
    }
  }
  const explicitMin = Number(axis?.tick_label_min)
  const explicitMax = Number(axis?.tick_label_max)
  if (axis?.tick_label_min != null && Number.isFinite(explicitMin)) lo = explicitMin
  if (axis?.tick_label_max != null && Number.isFinite(explicitMax)) hi = explicitMax
  if (lo > hi) [lo, hi] = [hi, lo]
  return [lo, hi]
}

function numberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(0, n) : null
}

// Настройки подписи конкретной оси — только из per-axis override стиля
// (axis_label_overrides[axis.id]); общих значений для всех осей нет, чтобы
// X и Y настраивались независимо и не конфликтовали.
function axisLabelConfig(axis, style) {
  const overrides = style?.axis_label_overrides
  const ov = overrides && typeof overrides === 'object' && !Array.isArray(overrides)
    ? overrides[axis?.id]
    : null
  return {
    labelDistance: numberOrNull(ov?.label_distance),
    sublabelDistance: numberOrNull(ov?.sublabel_distance),
    hideLabel: ov?.hide_ticks_under_label === true,
    hideSublabel: ov?.hide_ticks_under_sublabel === true,
  }
}

// Приблизительный bounding box текста в координатах группы графика.
function textBBox({ text, x, y, fontSize, anchor = 'start', vertical = false }) {
  const w = estimateTextWidth(text, fontSize)
  const pad = 1
  const h = fontSize
  if (!vertical) {
    let left = x
    if (anchor === 'middle') left = x - w / 2
    else if (anchor === 'end') left = x - w
    return {
      x1: left - pad,
      x2: left + w + pad,
      y1: y - h * 0.85 - pad,
      y2: y + h * 0.25 + pad,
    }
  }
  // rotate(-90): локальная ось +x текста идёт вверх (-y), +y (под базовой
  // линией) — вправо (+x).
  let top = y
  if (anchor === 'start') top = y - w
  else if (anchor === 'middle') top = y - w / 2
  // Глифы над базовой линией (асиценты) после rotate(-90) уходят в -x,
  // под базовой линией (десценты) — в +x.
  return {
    x1: x - h * 0.85 - pad,
    x2: x + h * 0.2 + pad,
    y1: top - pad,
    y2: top + w + pad,
  }
}

function rectsOverlap(a, b) {
  return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1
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
  const arrowLen = Number.isFinite(Number(style.axis_arrow_length))
    ? Number(style.axis_arrow_length) : 8
  const arrowHalf = (Number.isFinite(Number(style.axis_arrow_width))
    ? Number(style.axis_arrow_width) : 7) / 2
  const axisLabelFontSize = Number(style.axis_label_font_size) || 12
  const axisTickFontSize = Number(style.axis_tick_font_size) || 10
  const tickSize = Number.isFinite(Number(style.axis_tick_size))
    ? Number(style.axis_tick_size) : 4
  const tickWidth = Number(style.axis_tick_width) || axisWidth
  const showArrows = style.axis_show_arrows !== false
  const fontFamily = typeof style.font_family === 'string' && style.font_family
    ? style.font_family : ''
  const fontStyle = fontFamily ? { fontFamily } : undefined
  const fontClass = fontFamily ? undefined : 'font-gost'
  const styleAxisColor = typeof style.axis_color === 'string' ? style.axis_color : ''
  const styleLabelColor = typeof style.axis_label_color === 'string' ? style.axis_label_color : ''
  const styleTickColor = typeof style.axis_tick_color === 'string' ? style.axis_tick_color : ''
  const labelArrowOffset = showArrows ? arrowLen : 0
  const tickTextOffsetX = Math.ceil(Math.max(tickSize, axisTickFontSize * 0.75))
  const tickTextOffsetY = Math.ceil(Math.max(tickSize, axisTickFontSize) + 4)
  const splitYSides = axes.items.some(a => a.orientation === 'left')
    && axes.items.some(a => a.orientation === 'right')
  const isTickLabelVisible = (t, axis) => {
    const [lo, hi] = tickLabelRange(axis, splitYSides)
    const tol = 1e-6 * Math.max(1, Math.abs(lo), Math.abs(hi))
    return t >= lo - tol && t <= hi + tol
  }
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
    const labelCfg = axisLabelConfig(axis, style)
    // Подпись оси X — у правой стрелки, вплотную к своим тикам.
    const autoLabelDistance = tickTextOffsetY + axisLabelFontSize + 2
    const labelDistance = labelCfg.labelDistance ?? autoLabelDistance
    const labelY = yBase + dir * labelDistance
    const labelPos = axis.label_pos === 'start' || axis.label_pos === 'middle'
      ? axis.label_pos
      : 'end'
    const labelOffset = Number.isFinite(Number(axis.label_offset)) ? Number(axis.label_offset) : 0
    const labelX = labelPos === 'start'
      ? labelOffset
      : labelPos === 'middle'
        ? innerW / 2 + labelOffset
        : innerW + labelOffset
    const labelAnchor = labelPos === 'start' ? 'start' : labelPos === 'middle' ? 'middle' : 'end'
    const stroke = styleAxisColor || axis.color || '#9ca3af'
    const textFill = styleLabelColor || axis.color || '#6b7280'
    const tickTextFill = styleTickColor || axis.color || '#6b7280'
    const tempText = axis.temperature != null && Number.isFinite(Number(axis.temperature))
      ? `t=${formatTick(Number(axis.temperature))}°C`
      : null
    const autoSublabelDistance = tickTextOffsetY + axisTickFontSize + 2
    const sublabelDistance = labelCfg.sublabelDistance ?? autoSublabelDistance
    const tempY = yBase + dir * sublabelDistance

    const labelBox = axis.label && labelCfg.hideLabel
      ? textBBox({
        text: String(axis.label),
        x: labelX,
        y: labelY,
        fontSize: axisLabelFontSize,
        anchor: labelAnchor,
      })
      : null
    const tempBox = tempText && labelCfg.hideSublabel
      ? textBBox({
        text: tempText,
        x: 0,
        y: tempY,
        fontSize: axisTickFontSize,
        anchor: 'start',
      })
      : null
    const tickIsCovered = (t) => {
      if (!labelBox && !tempBox) return false
      const tickX = scale(t)
      const tickY = yBase + tickTextOffsetY * dir
      const box = textBBox({
        text: formatTick(t),
        x: tickX,
        y: tickY,
        fontSize: axisTickFontSize,
        anchor: 'middle',
      })
      return Boolean(
        (labelBox && rectsOverlap(box, labelBox))
        || (tempBox && rectsOverlap(box, tempBox)),
      )
    }

    elements.push(
      <g key={`x-${axis.id}`}>
        <line x1={0} y1={yBase} x2={innerW} y2={yBase} stroke={stroke} strokeWidth={axisWidth} />
        {showArrows && arrowLen > 0 && (
          <polygon
            points={`${innerW + arrowLen},${yBase} ${innerW},${yBase - arrowHalf} ${innerW},${yBase + arrowHalf}`}
            fill={stroke}
          />
        )}
        {(axis.show_ticks !== false) && ticks.map(t => {
          const x = scale(t)
          return (
            <g key={`xt-${axis.id}-${t}`}>
              <line x1={x} y1={yBase} x2={x} y2={yBase + tickSize * dir} stroke={stroke} strokeWidth={tickWidth} />
              {isTickLabelVisible(t, axis) && !tickIsCovered(t) && (
                <text
                  x={x} y={yBase + tickTextOffsetY * dir}
                  textAnchor="middle"
                  fontSize={axisTickFontSize}
                  fill={tickTextFill}
                  style={fontStyle}
                  className={fontClass}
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
          textAnchor={labelAnchor}
          fontSize={axisLabelFontSize}
          fill={textFill}
          style={fontStyle}
          className={fontClass}
        >
          {axis.label}
        </text>
        {tempText && (
          <text
            x={0}
            y={tempY}
            textAnchor="start"
            fontSize={axisTickFontSize}
            fill={tickTextFill}
            style={fontStyle}
            className={fontClass}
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
    const stroke = styleAxisColor || axis.color || '#9ca3af'
    const textFill = styleLabelColor || axis.color || '#6b7280'
    const tickTextFill = styleTickColor || axis.color || '#6b7280'
    const labelCfg = axisLabelConfig(axis, style)
    // Верхнюю числовую подпись (у стрелки) не показываем — на её месте
    // вертикальная подпись оси, поэтому она всегда рядом с осью и не
    // растягивает поле из-за длинных чисел соседних осей.
    const topTick = ticks.length ? ticks[ticks.length - 1] : null
    const autoLabelDistance = tickTextOffsetX + Math.ceil(axisLabelFontSize * 0.5)
    const labelDistance = labelCfg.labelDistance ?? autoLabelDistance
    const labelX = xBase + dir * labelDistance
    const labelPos = axis.label_pos === 'start' || axis.label_pos === 'middle'
      ? axis.label_pos
      : 'end'
    const labelOffset = Number.isFinite(Number(axis.label_offset)) ? Number(axis.label_offset) : 0
    // Положительный сдвиг — в сторону возрастания значений (вверх по Y-оси).
    const labelY = labelPos === 'start'
      ? innerH
      : labelPos === 'middle'
        ? innerH / 2
        : -labelArrowOffset
    const labelYShifted = labelY - labelOffset
    // Обе вертикальные оси подписываем одинаково (чтение снизу вверх):
    // rotate(90) для правой оси давал зеркальный/нечитаемый текст.
    const labelAnchor = labelPos === 'middle'
      ? 'middle'
      : labelPos === 'start'
        ? 'start'
        : 'end'
    const tempText = axis.temperature != null && Number.isFinite(Number(axis.temperature))
      ? `t=${formatTick(Number(axis.temperature))}°C`
      : null
    const autoSublabelDistance = tickTextOffsetX + axisLabelFontSize + 8
    const sublabelDistance = labelCfg.sublabelDistance ?? autoSublabelDistance
    const tempX = xBase + dir * sublabelDistance
    const tempAnchor = isRight ? 'end' : 'start'
    const tempY = innerH - 2

    const labelBox = axis.label && labelCfg.hideLabel
      ? textBBox({
        text: String(axis.label),
        x: labelX,
        y: labelYShifted,
        fontSize: axisLabelFontSize,
        anchor: labelAnchor,
        vertical: true,
      })
      : null
    const tempBox = tempText && labelCfg.hideSublabel
      ? textBBox({
        text: tempText,
        x: tempX,
        y: tempY,
        fontSize: axisTickFontSize,
        anchor: tempAnchor,
        vertical: true,
      })
      : null
    const tickIsCovered = (t, y) => {
      if (!labelBox && !tempBox) return false
      const tickX = xBase + tickTextOffsetX * dir
      const w = estimateTextWidth(formatTick(t), axisTickFontSize)
      const left = isRight ? tickX : tickX - w
      const box = {
        x1: left - 1,
        x2: left + w + 1,
        y1: y - axisTickFontSize * 0.6,
        y2: y + axisTickFontSize * 0.4,
      }
      return Boolean(
        (labelBox && rectsOverlap(box, labelBox))
        || (tempBox && rectsOverlap(box, tempBox)),
      )
    }

    elements.push(
      <g key={`y-${axis.id}`}>
        <line x1={xBase} y1={innerH} x2={xBase} y2={0} stroke={stroke} strokeWidth={axisWidth} />
        {showArrows && arrowLen > 0 && (
          <polygon
            points={`${xBase},${-arrowLen} ${xBase - arrowHalf},0 ${xBase + arrowHalf},0`}
            fill={stroke}
          />
        )}
        {(axis.show_ticks !== false) && ticks.map(t => {
          const y = scale(t)
          const isTopTick = topTick != null && t === topTick
          return (
            <g key={`yt-${axis.id}-${t}`}>
              <line x1={xBase} y1={y} x2={xBase + tickSize * dir} y2={y} stroke={stroke} strokeWidth={tickWidth} />
              {!isTopTick && isTickLabelVisible(t, axis) && !tickIsCovered(t, y) && (
                <text
                  x={xBase + tickTextOffsetX * dir}
                  y={y}
                  dy={Math.round(axisTickFontSize * 0.3)}
                  textAnchor={isRight ? 'start' : 'end'}
                  fontSize={axisTickFontSize}
                  fill={tickTextFill}
                  style={fontStyle}
                  className={fontClass}
                >
                  {formatTick(t)}
                </text>
              )}
            </g>
          )
        })}
        <text
          x={labelX}
          y={labelYShifted}
          textAnchor={labelAnchor}
          fontSize={axisLabelFontSize}
          fill={textFill}
          transform={`rotate(-90 ${labelX} ${labelYShifted})`}
          style={fontStyle}
          className={fontClass}
        >
          {axis.label}
        </text>
        {tempText && (
          <text
            x={tempX}
            y={tempY}
            textAnchor={tempAnchor}
            fontSize={axisTickFontSize}
            fill={tickTextFill}
            transform={`rotate(-90 ${tempX} ${tempY})`}
            style={fontStyle}
            className={fontClass}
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
