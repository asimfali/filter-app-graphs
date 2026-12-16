/* eslint-disable react/prop-types */
import { CURVE_TYPE_ORDER, LAYER_LABELS } from '../../pages/fanchart/chartConfig'

export default function LayersPanel({
  layerSettings,
  activeLayer,
  onSelectLayer,
  onChange,
  curves = [],
}) {
  if (!layerSettings) return null
  const order = layerSettings.order?.length ? layerSettings.order : CURVE_TYPE_ORDER
  const layers = layerSettings.layers ?? {}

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
      <div className="space-y-1">
        {order.map((type, idx) => {
          const cfg = layers[type] ?? {}
          const count = curves.filter(c => c.curve_type === type).length
          const isActive = activeLayer === type
          return (
            <div
              key={type}
              className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border transition-colors
                ${isActive
                  ? 'border-blue-400 bg-blue-50 dark:bg-blue-900/20'
                  : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-900'}`}
            >
              <button
                type="button"
                onClick={() => onSelectLayer?.(type)}
                className="text-xs text-left flex-1 min-w-0 truncate text-gray-700 dark:text-gray-300"
                title="Сделать слой активным"
              >
                {LAYER_LABELS[type] ?? type}
                {count > 0 && <span className="text-gray-400 ml-1">({count})</span>}
              </button>
              <input
                type="color"
                value={cfg.color || '#111827'}
                onChange={e => patchLayer(type, { color: e.target.value })}
                className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0 shrink-0"
                title="Цвет слоя"
              />
              <button
                type="button"
                onClick={() => patchLayer(type, { visible: cfg.visible === false })}
                className={`text-xs w-6 h-6 rounded border transition-colors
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
                className={`text-xs w-6 h-6 rounded border transition-colors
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
              <input
                type="range"
                min="0" max="1" step="0.05"
                value={cfg.opacity ?? 1}
                onChange={e => patchLayer(type, { opacity: parseFloat(e.target.value) })}
                className="w-14 shrink-0"
                title="Прозрачность слоя"
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}