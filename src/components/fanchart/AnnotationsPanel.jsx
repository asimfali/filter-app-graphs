/* eslint-disable react/prop-types */
import { isCurveLabelPlacement } from '../../pages/fanchart/chartConfig'
import ExactNumberInput from '../common/ExactNumberInput'

export default function AnnotationsPanel({
  annotations = [],
  curves = [],
  onAdd,
  onUpdate,
  onDelete,
}) {
  const visibleAnnotations = annotations.filter(a => !isCurveLabelPlacement(a))
  const curveLabel = (id) => {
    const curve = curves.find(c => String(c.id) === String(id))
    return curve ? (curve.label || curve.curve_type) : 'свободная'
  }

  return (
    <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-700
                    bg-gray-50 dark:bg-neutral-800 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
          Выноски ({visibleAnnotations.length})
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="text-[11px] px-2 py-1 rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:border-blue-400"
        >
          + Выноска
        </button>
      </div>
      {visibleAnnotations.length === 0 && (
        <div className="text-[11px] text-gray-400">
          Нет выносок. Кнопка добавляет подпись к выбранной точке/кривой; её можно перетаскивать на графике или задать координаты X/Y.
        </div>
      )}
      <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
        {visibleAnnotations.map(a => (
          <div key={a.id}
            className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-900">
            <input
              type="color"
              value={a.color || '#111827'}
              onChange={e => onUpdate?.(a.id, { color: e.target.value })}
              className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0 shrink-0"
              title="Цвет выноски"
            />
            <input
              type="text"
              value={a.text || ''}
              onChange={e => onUpdate?.(a.id, { text: e.target.value })}
              placeholder="Текст выноски"
              className="text-xs bg-transparent border-b border-gray-200 dark:border-gray-700 focus:outline-none focus:border-blue-400 text-gray-700 dark:text-gray-300 flex-1 min-w-24"
            />
            <span className="text-[10px] text-gray-400 max-w-28 truncate" title="Якорь выноски">
              → {curveLabel(a.curve_id)}
            </span>
            <span className="flex items-center gap-1 text-[10px] text-gray-400" title="Позиция выноски (X/Y в координатах оси)">
              X
              <ExactNumberInput
                value={a.label?.x ?? 0}
                step="any"
                data-annotation-x="true"
                onCommit={v => onUpdate?.(a.id, {
                  label: { ...(a.label || {}), x: v, y: a.label?.y ?? 0 },
                })}
                className="w-14 text-[10px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1 py-0.5 text-gray-600 dark:text-gray-300"
              />
              Y
              <ExactNumberInput
                value={a.label?.y ?? 0}
                step="any"
                data-annotation-y="true"
                onCommit={v => onUpdate?.(a.id, {
                  label: { ...(a.label || {}), x: a.label?.x ?? 0, y: v },
                })}
                className="w-14 text-[10px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1 py-0.5 text-gray-600 dark:text-gray-300"
              />
            </span>
            <label className="flex items-center gap-1 text-[10px] text-gray-400">
              шрифт
              <ExactNumberInput
                value={a.font_size ?? 11}
                min={6}
                max={48}
                step={1}
                data-annotation-font-size="true"
                onCommit={v => onUpdate?.(a.id, { font_size: v })}
                title="Высота шрифта выноски"
                className="w-11 text-[10px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1 py-0.5 text-gray-600 dark:text-gray-300"
              />
            </label>
            <label className="flex items-center gap-1 text-[10px] text-gray-400" title="Показывать линию-указатель">
              <input
                type="checkbox"
                checked={a.show_leader !== false}
                onChange={e => onUpdate?.(a.id, { show_leader: e.target.checked })}
              />
              линия
            </label>
            <button
              type="button"
              onClick={() => onDelete?.(a.id)}
              className="text-gray-400 hover:text-red-600 text-xs"
              title="Удалить выноску"
            >✕</button>
          </div>
        ))}
      </div>
    </div>
  )
}