/* eslint-disable react/prop-types */
import CurveLabelText from './CurveLabelText'
import { BADGE_CORNER_RADIUS, computeLabelGeometry } from '../../pages/fanchart/labelLayout'

// Общая отрисовка подписи/выноски: белая подложка, текст и линия-выноска
// с горизонтальной полкой. Геометрию можно передать снаружи, чтобы
// родитель использовал те же габариты для hit-зон и раскладки.
export default function LeaderLabel({
  text = '',
  fontSize = 10,
  color = '#111827',
  textColor = null,
  labelX = 0,
  labelY = 0,
  anchorX = labelX,
  anchorY = labelY,
  showLeader = true,
  geometry = null,
  measureText = null,
  backingOpacity = 0.95,
  backingFill = 'white',
  lineWidth = 0.75,
  fontFamily = '',
  showLeaderPoint = false,
  leaderPoint = null,
  variant = 'shelf',
  borderColor = '',
  borderWidth = 1,
  borderOpacity = 0.35,
  backdropBlur = 4,
}) {
  const strokeWidth = Number.isFinite(Number(lineWidth)) && Number(lineWidth) > 0
    ? Number(lineWidth)
    : 0.75
  const geom = geometry || computeLabelGeometry({
    text,
    fontSize,
    labelX,
    labelY,
    anchorX,
    anchorY,
    showLeader,
    measureText,
    variant,
  })
  const isBadge = variant === 'badge'
  const fill = textColor ?? color
  const badgeStrokeColor = borderColor || color
  const badgeStrokeWidth = Number.isFinite(Number(borderWidth))
    ? Math.max(0, Math.min(10, Number(borderWidth)))
    : 1
  const badgeStrokeOpacity = Number.isFinite(Number(borderOpacity))
    ? Math.max(0, Math.min(1, Number(borderOpacity)))
    : 0.35
  const badgeBlur = Number.isFinite(Number(backdropBlur))
    ? Math.max(0, Math.min(20, Number(backdropBlur)))
    : 4
  const pointSize = Number.isFinite(Number(leaderPoint?.size))
    ? Math.max(0, Number(leaderPoint.size))
    : 3
  const pointColor = leaderPoint?.color || color
  const pointShape = leaderPoint?.shape || 'circle'
  const showPoint = Boolean(showLeaderPoint && showLeader && pointSize > 0)
  const pointEl = showPoint && (() => {
    if (pointShape === 'square') {
      return (
        <rect
          data-leader-point="true"
          x={anchorX - pointSize}
          y={anchorY - pointSize}
          width={pointSize * 2}
          height={pointSize * 2}
          fill={pointColor}
        />
      )
    }
    if (pointShape === 'diamond') {
      return (
        <polygon
          data-leader-point="true"
          points={`${anchorX},${anchorY - pointSize * 1.2} ${anchorX + pointSize * 1.2},${anchorY} ${anchorX},${anchorY + pointSize * 1.2} ${anchorX - pointSize * 1.2},${anchorY}`}
          fill={pointColor}
        />
      )
    }
    return (
      <circle
        data-leader-point="true"
        cx={anchorX}
        cy={anchorY}
        r={pointSize}
        fill={pointColor}
      />
    )
  })()
  return (
    <>
      {showLeader && geom.leader && (
        <line
          data-leader="true"
          x1={geom.leader.x1}
          y1={geom.leader.y1}
          x2={geom.leader.x2}
          y2={geom.leader.y2}
          stroke={color}
          strokeWidth={strokeWidth}
          opacity={0.75}
        />
      )}
      <rect
        x={geom.boxX}
        y={geom.boxY}
        width={geom.boxW}
        height={geom.boxH}
        rx={isBadge ? BADGE_CORNER_RADIUS : 2}
        fill={backingFill}
        opacity={backingOpacity}
        {...(isBadge ? {
          stroke: badgeStrokeColor,
          strokeWidth: badgeStrokeWidth,
          strokeOpacity: badgeStrokeOpacity,
        } : {})}
        style={isBadge && badgeBlur > 0 ? {
          backdropFilter: `blur(${badgeBlur}px)`,
          WebkitBackdropFilter: `blur(${badgeBlur}px)`,
        } : undefined}
        data-label-variant={variant}
      />
      {!isBadge && showLeader && geom.shelf && (
        <line
          data-leader-shelf="true"
          x1={geom.shelf.x1}
          y1={geom.shelf.y1}
          x2={geom.shelf.x2}
          y2={geom.shelf.y2}
          stroke={color}
          strokeWidth={strokeWidth}
          opacity={0.9}
        />
      )}
      {showPoint && pointEl}
      <text
        x={geom.labelX}
        y={geom.textBaselineY ?? geom.labelY}
        fontSize={fontSize}
        fill={fill}
        dominantBaseline={geom.dominantBaseline ?? 'middle'}
        pointerEvents="none"
        style={fontFamily ? { fontFamily } : undefined}
        className={fontFamily ? undefined : 'font-gost'}
      >
        <CurveLabelText text={text} fontSize={fontSize} />
      </text>
    </>
  )
}
