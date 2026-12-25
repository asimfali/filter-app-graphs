/* eslint-disable react/prop-types */
import {
  CURVE_TYPE_ORDER,
  LAYER_LABELS,
  LAYER_LINE_TYPES,
  LAYER_LINE_TYPE_LABELS,
  getLayerLabelFontSize,
  getLayerLabelLineWidth,
  getLayerLineType,
  getLayerLineWidth,
} from '../../pages/fanchart/chartConfig'
import ExactNumberInput from '../common/ExactNumberInput'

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
      <div className="text-[10px] text-gray-400 dark:text-gray-500 -mt-1">
        Настройки сохраняются в графике (кнопка «Сохранить»)
      </div>
      <div className="space-y-1">
        {order.map((type, idx) => {
          const cfg = layers[type] ?? {}
          const count = curves.filter(c => c.curve_type === type).length
          const isActive = activeLayer === type
          const lineWidth = getLayerLineWidth(type, layerSettings)
          const lineType = getLayerLineType(type, layerSettings)
          const labelFontSize = getLayerLabelFontSize(type, layerSettings)
          const labelLineWidth = getLayerLabelLineWidth(type, layerSettings)
          return (
            <div
              key={type}
              className={`flex flex-col gap-1.5 px-2 py-1.5 rounded-lg border transition-colors
                ${isActive
                  ? 'border-blue-400 bg-blue-50 dark:bg-blue-900/20'
                  : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-900'}`}
            >
              <div className="flex items-center gap-2">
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
                <ExactNumberInput
                  value={cfg.opacity ?? 1}
                  min={0} max={1} step={0.05}
                  onCommit={v => patchLayer(type, { opacity: v })}
                  className="w-11 text-[10px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1 py-0.5 text-gray-700 dark:text-gray-300 shrink-0"
                  title="Прозрачность слоя (0–1)"
                />
              </div>
              <div className="flex items-center gap-1.5 pl-0.5">
                <label className="flex items-center gap-1 text-[10px] text-gray-400 dark:text-gray-500 shrink-0">
                  префикс
                  <input
                    type="text"
                    value={cfg.prefix ?? ''}
                    onChange={e => patchLayer(type, { prefix: e.target.value })}
                    className="w-12 text-[10px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1 py-0.5 text-gray-700 dark:text-gray-300"
                    title="Префикс меток кривых этого слоя (например, Nу=)"
                  />
                </label>
                <label className="flex items-center gap-1 text-[10px] text-gray-400 dark:text-gray-500 shrink-0">
                  суффикс
                  <input
                    type="text"
                    value={cfg.suffix ?? ''}
                    onChange={e => patchLayer(type, { suffix: e.target.value })}
                    className="w-14 text-[10px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1 py-0.5 text-gray-700 dark:text-gray-300"
                    title="Суффикс/единицы меток кривых этого слоя (например, кВт)"
                  />
                </label>
              </div>
              <div className="flex items-center gap-2 pl-0.5">
                <label className="flex items-center gap-1.5 text-[10px] text-gray-400 dark:text-gray-500 min-w-0 w-full">
                  <span className="shrink-0">линия</span>
                  <select
                    value={lineType}
                    onChange={e => patchLayer(type, { line_type: e.target.value })}
                    className="flex-1 min-w-0 text-[10px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1 py-0.5 text-gray-700 dark:text-gray-300"
                    title="Тип линии слоя"
                  >
                    {LAYER_LINE_TYPES.map(lt => (
                      <option key={lt} value={lt}>{LAYER_LINE_TYPE_LABELS[lt] ?? lt}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2 pl-0.5">
                <label className="flex items-center gap-1 text-[10px] text-gray-400 dark:text-gray-500 min-w-0">
                  <span className="shrink-0">толщ.</span>
                  <ExactNumberInput
                    value={lineWidth}
                    min={0.5} max={12} step={0.5}
                    onCommit={v => patchLayer(type, { line_width: v })}
                    className="w-full min-w-0 text-[10px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1 py-0.5 text-gray-700 dark:text-gray-300"
                    title="Толщина линий слоя, px"
                  />
                </label>
                <label className="flex items-center gap-1 text-[10px] text-gray-400 dark:text-gray-500 min-w-0">
                  <span className="shrink-0">шрифт</span>
                  <ExactNumberInput
                    value={labelFontSize}
                    min={6} max={48} step={1}
                    onCommit={v => patchLayer(type, { label_font_size: v })}
                    className="w-full min-w-0 text-[10px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1 py-0.5 text-gray-700 dark:text-gray-300"
                    title="Высота шрифта меток слоя, px"
                  />
                </label>
                <label className="flex items-center gap-1 text-[10px] text-gray-400 dark:text-gray-500 min-w-0">
                  <span className="shrink-0">вын.</span>
                  <ExactNumberInput
                    value={labelLineWidth}
                    min={0.2} max={6} step={0.1}
                    onCommit={v => patchLayer(type, { label_line_width: v })}
                    className="w-full min-w-0 text-[10px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1 py-0.5 text-gray-700 dark:text-gray-300"
                    title="Толщина линий выносок слоя, px"
                  />
                </label>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
