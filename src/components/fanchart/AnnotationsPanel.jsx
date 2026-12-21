/* eslint-disable react/prop-types */
import { isCurveLabelPlacement } from '../../pages/fanchart/chartConfig'
import ExactNumberInput from '../common/ExactNumberInput'

export default function AnnotationsPanel({
  annotations = [],
  curves = [],
  onAdd,
  onUpdate,
  onDelete,
  onAutoLayout,
  layoutScope = 'all',
  onLayoutScopeChange,
  onLayoutAll,
  onSetManual,
  onResetManual,
  hasManual = false,
  layoutDisabled = false,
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
      {onAutoLayout && (
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={layoutScope}
            onChange={e => onLayoutScopeChange?.(e.target.value)}
            data-layout-scope="true"
            title="Какие подписи раскладывать"
            className="text-[11px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1.5 py-1 text-gray-600 dark:text-gray-300"
          >
            <option value="all">Все видимые</option>
            <option value="active">Активный слой</option>
          </select>
          <button
            type="button"
            onClick={() => onAutoLayout(layoutScope)}
            disabled={layoutDisabled}
            data-auto-layout="true"
            title="Автоматически разложить подписи без наложений и с полками (ручные не двигаются)"
            className="text-[11px] px-2 py-1 rounded border border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-400 hover:border-blue-400 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Разложить
          </button>
          {onResetManual && (
            <button
              type="button"
              onClick={onResetManual}
              disabled={!hasManual || layoutDisabled}
              data-reset-manual="true"
              title="Сбросить ручные правки: вернуть подписи и якоря в автораскладку"
              className="text-[11px] px-2 py-1 rounded border border-amber-300 dark:border-amber-700 text-amber-600 dark:text-amber-400 hover:border-amber-400 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Сброс
            </button>
          )}
          {onLayoutAll && (
            <button
              type="button"
              onClick={onLayoutAll}
              disabled={layoutDisabled}
              data-layout-all="true"
              title="Разложить все подписи заново, включая закреплённые вручную"
              className="text-[11px] px-2 py-1 rounded border border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:border-blue-400 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Всё
            </button>
          )}
        </div>
      )}
      {visibleAnnotations.length === 0 && (
        <div className="text-[11px] text-gray-400">
          Нет выносок. Кнопка добавляет подпись к выбранной точке/кривой; её можно перетаскивать на графике или задать координаты X/Y.
        </div>
      )}
      <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
        {visibleAnnotations.map(a => {
          const isManual = a.manual !== false
          return (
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
              <span
                data-annotation-manual-state={isManual ? 'manual' : 'auto'}
                className={`text-[10px] ${isManual ? 'text-amber-600' : 'text-emerald-600'}`}
                title={isManual
                  ? 'Позиция закреплена вручную: автораскладка её не двигает'
                  : 'Позиция задаётся автораскладкой'}
              >
                {isManual ? 'ручная' : 'авто'}
              </span>
              {isManual && onSetManual && (
                <button
                  type="button"
                  onClick={() => onSetManual(a.id, false)}
                  data-annotation-manual-reset="true"
                  title="Вернуть подпись в автораскладку (сбросить ручную привязку)"
                  className="text-[10px] px-1.5 py-0.5 rounded border border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:border-blue-400"
                >
                  в авто
                </button>
              )}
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
          )
        })}
      </div>
    </div>
  )
}
