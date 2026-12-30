import { normalizeAxes } from './chartConfig'

// Переносит на целевой график структуру осей источника: количество и состав
// дополнительных осей, их параметры и формулы пересчёта (derived). Первичные
// оси (primary_x/primary_y) остаются собственными осями графика — их диапазоны,
// подписи и единицы не перезаписываются.
function isXOrientation(axis) {
  return axis?.orientation === 'bottom' || axis?.orientation === 'top'
}

export function mergeAxesStructure(
  targetAxes,
  sourceAxes,
  targetFallback = {},
  sourceVars = {},
  options = {},
) {
  if (!sourceAxes) return normalizeAxes(targetAxes, targetFallback)
  const includeX = options.x !== false
  const includeY = options.y !== false
  const includeLayerAxes = options.layerAxes !== false
  const target = normalizeAxes(targetAxes, targetFallback)
  const source = normalizeAxes(sourceAxes, { formulaVars: sourceVars })
  const srcPrimaryX = source.primary_x
  const srcPrimaryY = source.primary_y
  const tgtPrimaryX = target.primary_x
  const tgtPrimaryY = target.primary_y
  const mapId = (id) => {
    if (id === srcPrimaryX) return tgtPrimaryX
    if (id === srcPrimaryY) return tgtPrimaryY
    return id
  }
  const targetPrimaryItems = target.items.filter(
    axis => axis.id === tgtPrimaryX || axis.id === tgtPrimaryY,
  )
  const targetExtraItems = target.items.filter(
    axis => axis.id !== tgtPrimaryX && axis.id !== tgtPrimaryY,
  )
  const keptTargetExtras = targetExtraItems.filter(axis => {
    const isX = isXOrientation(axis)
    return isX ? !includeX : !includeY
  })
  const sourceExtraItems = source.items
    .filter(axis => axis.id !== srcPrimaryX && axis.id !== srcPrimaryY)
    .filter(axis => {
      const isX = isXOrientation(axis)
      return isX ? includeX : includeY
    })
    .map(axis => {
      const copy = JSON.parse(JSON.stringify(axis))
      if (copy.derived) {
        copy.derived = { ...copy.derived, base_axis: mapId(copy.derived.base_axis) }
      }
      return copy
    })
  const selectedExtraIds = new Set(sourceExtraItems.map(axis => axis.id))
  const keptTargetExtrasFiltered = keptTargetExtras.filter(
    axis => !selectedExtraIds.has(axis.id),
  )
  const sourceLayerAxes = source.layer_axes || {}
  const nextLayerAxes = {}
  for (const type of Object.keys(target.layer_axes || {})) {
    const tgt = target.layer_axes[type] || {}
    const src = sourceLayerAxes[type]
    let xAxis = tgt.x_axis || tgtPrimaryX
    let yAxis = tgt.y_axis || tgtPrimaryY
    if (includeLayerAxes && src) {
      if (includeX && src.x_axis != null) xAxis = mapId(src.x_axis)
      if (includeY && src.y_axis != null) yAxis = mapId(src.y_axis)
    }
    nextLayerAxes[type] = { x_axis: xAxis, y_axis: yAxis }
  }
  return normalizeAxes({
    ...target,
    primary_x: tgtPrimaryX,
    primary_y: tgtPrimaryY,
    items: [...targetPrimaryItems, ...keptTargetExtrasFiltered, ...sourceExtraItems],
    layer_axes: nextLayerAxes,
  }, targetFallback)
}
