/* eslint-disable react/prop-types */
import { getLayerColor, getLayerLabel, getLayerOrder } from '../../pages/fanchart/layerRegistry'

// Панель слоёв графика: видимость, блокировка, порядок и активный слой.
// Оформление слоя (цвет, толщина, тип линии, шрифты, префикс/суффикс)
// хранится глобально в справочнике слоёв (FanChartLayer) и настраивается
// в редакторе слоёв; здесь показываем сводку и управляем per-chart флагами.
export default function LayersPanel({
  layerSettings,
  activeLayer,
  onSelectLayer,
  onChange,
  curves = [],
}) {
  if (!layerSettings) return null
  const registered = getLayerOrder()
  const layers = layerSettings.layers ?? {}
  const curveCodes = [...new Set((curves || [])
    .map(curve => curve?.curve_type)
    .filter(code => typeof code === 'string' && code))]
  const allowed = new Set([...registered, ...curveCodes])
  const baseOrder = layerSettings.order?.length
    ? layerSettings.order
    : registered
  const order = [...new Set([
    ...baseOrder.filter(code => code && allowed.has(code)),
    ...registered.filter(code => !baseOrder.includes(code)),
    ...curveCodes.filter(code => !registered.includes(code) && !baseOrder.includes(code)),
  ])]

  const patchLayer = (type, patch) => {
    onChange({
      ...layerSettings,
      layers: {
        ...layers,
        [type]: { ...(layers[type] ?? {}), ...patch },
      },
    })
  }

  const moveLayer = (type, dir) => {
    const idx = order.indexOf(type)
    const target = idx + dir
    if (idx < 0 || target < 0 || target >= order.length) return
    const next = [...order]
    ;[next[idx], next[target]] = [next[target], next[idx]]
    onChange({ ...layerSettings, order: next })
  }

  return (
    <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-700
                    bg-gray-50 dark:bg-neutral-800 space-y-2">
      <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
        Слои
      </div>
      <div className="text-[10px] text-gray-400 dark:text-gray-500 -mt-1">
        Цвет, толщина, линия, шрифт и подписи слоёв — в редакторе слоёв.
        Здесь — видимость, блокировка и порядок для этого графика.
      </div>
      <div className="space-y-1">
        {order.map((type, idx) => {
          const cfg = layers[type] ?? {}
          const count = curves.filter(c => c.curve_type === type).length
          const isActive = activeLayer === type
          return (
            <div
              key={type}
              className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border transition-colors
                ${isActive
                  ? 'border-blue-400 bg-blue-50 dark:bg-blue-900/20'
                  : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-900'}`}
            >
              <span
                className="w-3 h-3 rounded-sm border border-gray-300 dark:border-gray-600 shrink-0"
                style={{ backgroundColor: getLayerColor(type, cfg.color || '#111827') }}
                title="Цвет слоя из справочника слоёв"
              />
              <button
                type="button"
                onClick={() => onSelectLayer?.(type)}
                className="text-xs text-left flex-1 min-w-0 truncate text-gray-700 dark:text-gray-300"
                title="Сделать слой активным"
              >
                {getLayerLabel(type, type)}
                {count > 0 && <span className="text-gray-400 ml-1">({count})</span>}
              </button>
              <button
                type="button"
                onClick={() => patchLayer(type, { visible: cfg.visible === false })}
                className={`text-xs w-6 h-6 rounded border transition-colors shrink-0
                  ${cfg.visible === false
                    ? 'border-gray-200 text-gray-400'
                    : 'border-blue-300 text-blue-600 bg-blue-50 dark:bg-blue-900/20'}`}
                title={cfg.visible === false ? 'Показать слой' : 'Скрыть слой'}
              >
                {cfg.visible === false ? '◌' : '◉'}
              </button>
              <button
                type="button"
                onClick={() => patchLayer(type, { locked: !cfg.locked })}
                className={`text-xs w-6 h-6 rounded border transition-colors shrink-0
                  ${cfg.locked
                    ? 'border-amber-400 text-amber-600 bg-amber-50 dark:bg-amber-900/20'
                    : 'border-gray-200 text-gray-400'}`}
                title={cfg.locked ? 'Разблокировать слой' : 'Заблокировать слой'}
              >
                {cfg.locked ? '🔒' : '🔓'}
              </button>
              <div className="flex flex-col gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => moveLayer(type, -1)}
                  disabled={idx === 0}
                  className="text-[9px] leading-none text-gray-400 hover:text-gray-600 disabled:opacity-30"
                  title="Выше"
                >▲</button>
                <button
                  type="button"
                  onClick={() => moveLayer(type, 1)}
                  disabled={idx === order.length - 1}
                  className="text-[9px] leading-none text-gray-400 hover:text-gray-600 disabled:opacity-30"
                  title="Ниже"
                >▼</button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
