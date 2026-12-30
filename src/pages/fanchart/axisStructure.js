import { normalizeAxes } from './chartConfig'

// Переносит на целевой график структуру осей источника: количество и состав
// дополнительных осей, их параметры и формулы пересчёта (derived). Первичные
// оси (primary_x/primary_y) остаются собственными осями графика — их диапазоны,
// подписи и единицы не перезаписываются.
export function mergeAxesStructure(targetAxes, sourceAxes, targetFallback = {}, sourceVars = {}) {
  if (!sourceAxes) return normalizeAxes(targetAxes, targetFallback)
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
  const sourceExtraItems = source.items
    .filter(axis => axis.id !== srcPrimaryX && axis.id !== srcPrimaryY)
    .map(axis => {
      const copy = JSON.parse(JSON.stringify(axis))
      if (copy.derived) {
        copy.derived = { ...copy.derived, base_axis: mapId(copy.derived.base_axis) }
      }
      return copy
    })
  const sourceLayerAxes = source.layer_axes || {}
  const nextLayerAxes = {}
  for (const type of Object.keys(target.layer_axes || {})) {
    const src = sourceLayerAxes[type]
    if (src) {
      nextLayerAxes[type] = {
        x_axis: mapId(src.x_axis),
        y_axis: mapId(src.y_axis),
      }
    } else {
      const tgt = target.layer_axes[type]
      nextLayerAxes[type] = {
        x_axis: tgt?.x_axis === mapId(tgt?.x_axis) ? tgt.x_axis : mapId(tgt?.x_axis),
        y_axis: tgt?.y_axis === mapId(tgt?.y_axis) ? tgt.y_axis : mapId(tgt?.y_axis),
      }
    }
  }
  return normalizeAxes({
    ...target,
    primary_x: tgtPrimaryX,
    primary_y: tgtPrimaryY,
    items: [...targetPrimaryItems, ...sourceExtraItems],
    layer_axes: nextLayerAxes,
  }, targetFallback)
}
