/* eslint-disable react/prop-types */
import { CURVE_TYPE_ORDER, LAYER_LABELS } from '../../pages/fanchart/chartConfig'

export default function CurvesPanel({
  curves = [],
  activeLayer,
  activeCurveId,
  layerSettings,
  clipboard,
  onSelectCurve,
  onCurveUpdate,
  onCopyCurve,
  onPasteCurve,
  onDuplicateCurve,
  onDeleteCurve,
  onAddCurve,
  onSelectLayer,
}) {
  const layerCurves = curves.filter(c => c.curve_type === activeLayer)
  const activeCurve = curves.find(c => String(c.id) === String(activeCurveId))
  const layerLocked = layerSettings?.layers?.[activeLayer]?.locked === true

  return (
    <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-700
                    bg-gray-50 dark:bg-neutral-800 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide truncate">
          Кривые: {LAYER_LABELS[activeLayer] ?? activeLayer}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onAddCurve}
            className="text-[11px] px-2 py-1 rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:border-blue-400"
            title="Добавить кривую"
          >
            + Добавить
          </button>
          <button
            type="button"
            onClick={onPasteCurve}
            disabled={!clipboard?.curve}
            className="text-[11px] px-2 py-1 rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 disabled:opacity-40"
            title="Вставить скопированную кривую"
          >
            Вставить
          </button>
        </div>
      </div>

      {layerCurves.length === 0 && (
        <div className="text-[11px] text-gray-400">В этом слое пока нет кривых</div>
      )}

      <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
        {layerCurves.map(curve => {
          const isActive = String(curve.id) === String(activeCurveId)
          return (
            <div key={curve.id}
              className={`flex items-center gap-1.5 px-2 py-1 rounded border text-xs cursor-pointer
                ${isActive
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                  : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-900'}`}
              onClick={() => onSelectCurve?.(curve.id)}
            >
              <span className="inline-block w-3 h-3 rounded-sm shrink-0"
                style={{ backgroundColor: curve.color || layerSettings?.layers?.[curve.curve_type]?.color || '#1d4ed8' }} />
              <input
                readOnly
                tabIndex={-1}
                value={curve.label || curve.curve_type}
                className="flex-1 min-w-0 truncate text-xs bg-transparent border-0 text-gray-700 dark:text-gray-300 focus:outline-none"
                title={curve.label || curve.curve_type}
              />
              <span className="text-[10px] text-gray-400">{curve.points?.length ?? 0} т.</span>
              <button
                type="button"
                onClick={e => { e.stopPropagation(); onCopyCurve?.(curve.id) }}
                className="text-gray-400 hover:text-blue-600 text-[11px]"
                title="Копировать кривую (в т.ч. между графиками)"
              >⧉</button>
              <button
                type="button"
                onClick={e => { e.stopPropagation(); onDuplicateCurve?.(curve.id) }}
                className="text-gray-400 hover:text-blue-600 text-[11px]"
                title="Дублировать кривую"
              >+</button>
              <button
                type="button"
                onClick={e => { e.stopPropagation(); onDeleteCurve?.(curve.id) }}
                className="text-gray-400 hover:text-red-600 text-[11px]"
                title="Удалить кривую"
              >✕</button>
            </div>
          )
        })}
      </div>

      {activeCurve && (
        <div className="pt-2 border-t border-gray-200 dark:border-gray-700 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="color"
              value={activeCurve.color || layerSettings?.layers?.[activeCurve.curve_type]?.color || '#1d4ed8'}
              onChange={e => onCurveUpdate?.(activeCurve.id, { color: e.target.value })}
              disabled={layerLocked}
              className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0 shrink-0"
              title="Цвет кривой"
            />
            <input
              type="text"
              value={activeCurve.label || ''}
              onChange={e => onCurveUpdate?.(activeCurve.id, { label: e.target.value })}
              disabled={layerLocked}
              placeholder="Метка кривой"
              className="text-xs bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1 flex-1 min-w-24 text-gray-700 dark:text-gray-300"
            />
            <select
              value={activeCurve.curve_type || 'PRESSURE'}
              onChange={e => {
                onCurveUpdate?.(activeCurve.id, { curve_type: e.target.value })
                onSelectLayer?.(e.target.value)
              }}
              disabled={layerLocked}
              title="Слой / тип кривой"
              className="text-[11px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1 py-1 text-gray-600 dark:text-gray-300"
            >
              {CURVE_TYPE_ORDER.map(type => (
                <option key={type} value={type}>{LAYER_LABELS[type] ?? type}</option>
              ))}
            </select>
            <select
              value={activeCurve.interpolation || 'spline'}
              onChange={e => onCurveUpdate?.(activeCurve.id, { interpolation: e.target.value })}
              disabled={layerLocked}
              className="text-[11px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-1 py-1 text-gray-600 dark:text-gray-300"
            >
              <option value="spline">Сплайн</option>
              <option value="linear">Прямые</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              value={activeCurve.param_value ?? ''}
              onChange={e => onCurveUpdate?.(activeCurve.id, {
                param_value: e.target.value === '' ? null : parseFloat(e.target.value),
              })}
              disabled={layerLocked}
              placeholder="Значение"
              className="text-[11px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1 w-24 text-gray-700 dark:text-gray-300"
            />
            <input
              type="text"
              value={activeCurve.param_unit || ''}
              onChange={e => onCurveUpdate?.(activeCurve.id, { param_unit: e.target.value })}
              disabled={layerLocked}
              placeholder="ед., напр. об/мин"
              className="text-[11px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1 w-28 text-gray-700 dark:text-gray-300"
            />
          </div>
        </div>
      )}
    </div>
  )
}