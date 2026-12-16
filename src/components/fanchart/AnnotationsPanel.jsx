/* eslint-disable react/prop-types */
export default function AnnotationsPanel({
  annotations = [],
  curves = [],
  onAdd,
  onUpdate,
  onDelete,
}) {
  const curveLabel = (id) => {
    const curve = curves.find(c => String(c.id) === String(id))
    return curve ? (curve.label || curve.curve_type) : 'свободная'
  }

  return (
    <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-700
                    bg-gray-50 dark:bg-neutral-800 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
          Выноски ({annotations.length})
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="text-[11px] px-2 py-1 rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:border-blue-400"
        >
          + Выноска
        </button>
      </div>
      {annotations.length === 0 && (
        <div className="text-[11px] text-gray-400">
          Нет выносок. Кнопка добавляет подпись к выбранной точке/кривой; её можно перетаскивать на графике.
        </div>
      )}
      <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
        {annotations.map(a => (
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