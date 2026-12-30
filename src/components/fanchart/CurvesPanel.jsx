/* eslint-disable react/prop-types */
import {
  ensureCurveLabel,
  getCurveLabelPlaceholder,
  getLayerPrefix,
} from '../../pages/fanchart/chartConfig'
import { getLayerLabel, getLayerOrder } from '../../pages/fanchart/layerRegistry'
import ExactNumberInput from '../common/ExactNumberInput'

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
  backgroundImage = null,
  labelPickActive = false,
  labelPickLoading = false,
  labelPickError = null,
  onToggleLabelPick,
}) {
  const layerCurves = curves.filter(c => c.curve_type === activeLayer)
  const otherCurves = curves.filter(c => c.curve_type !== activeLayer)
  const activeCurve = curves.find(c => String(c.id) === String(activeCurveId))
  const layerLocked = layerSettings?.layers?.[activeLayer]?.locked === true

  return (
    <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-700
                    bg-gray-50 dark:bg-neutral-800 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide truncate">
          Кривые: {getLayerLabel(activeLayer, activeLayer)}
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
        <div className="space-y-1.5">
          <div className="text-[11px] text-gray-400">В этом слое пока нет кривых</div>
          {otherCurves.length > 0 && (
            <>
              <div className="text-[10px] text-gray-400">Кривые в других слоях — нажмите, чтобы выбрать:</div>
              <div className="space-y-1">
                {otherCurves.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectCurve?.(c.id)}
                    className="w-full flex items-center gap-1.5 rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-900 px-2 py-1 text-[11px] text-left
                      text-gray-700 dark:text-gray-300 hover:border-blue-400"
                  >
                    <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: c.color || layerSettings?.layers?.[c.curve_type]?.color || '#1d4ed8' }} />
                    <span className="truncate flex-1">{c.label || c.curve_type}</span>
                    <span className="text-[10px] text-gray-400 truncate max-w-24">
                      {getLayerLabel(c.curve_type, c.curve_type)}
                    </span>
                    <span className="text-[10px] text-gray-400 shrink-0">{c.points?.length ?? 0} т.</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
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
              onFocus={() => {
                const prefix = getLayerPrefix(activeCurve.curve_type, layerSettings)
                if (!activeCurve.label && prefix) {
                  onCurveUpdate?.(activeCurve.id, { label: prefix })
                }
              }}
              onBlur={() => {
                const normalized = ensureCurveLabel(
                  activeCurve.label || '',
                  activeCurve.curve_type,
                  layerSettings,
                )
                if (normalized !== (activeCurve.label || '')) {
                  onCurveUpdate?.(activeCurve.id, { label: normalized })
                }
              }}
              disabled={layerLocked}
              placeholder={getCurveLabelPlaceholder(activeCurve.curve_type)}
              className="text-xs bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1 flex-1 min-w-24 text-gray-700 dark:text-gray-300"
            />
            {backgroundImage ? (
              <button
                type="button"
                disabled={layerLocked || labelPickLoading}
                onClick={() => onToggleLabelPick?.(!labelPickActive)}
                title="Кликнуть по подписи на подложке — распознать область и подставить текст в название кривой"
                className={`text-[11px] rounded px-2 py-1 border transition-colors disabled:opacity-40
                  ${labelPickActive
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                    : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-900 text-gray-600 dark:text-gray-300 hover:border-blue-400'}`}
              >
                {labelPickLoading
                  ? 'Распознаём…'
                  : labelPickActive
                    ? 'Кликните подпись на графике…'
                    : 'OCR подпись на графике'}
              </button>
            ) : null}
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
              {getLayerOrder().map(type => (
                <option key={type} value={type}>{getLayerLabel(type, type)}</option>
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
          {labelPickActive && !labelPickLoading && (
            <div className="text-[10px] text-blue-600 dark:text-blue-400">
              Кликните по нужной подписи прямо на графике (если подпись уже была распознана — возьмётся из кэша, иначе OCR распознает выделенную область).
            </div>
          )}
          {labelPickError && (
            <div className="text-[10px] text-amber-600 dark:text-amber-400">{labelPickError}</div>
          )}
          <div className="flex items-center gap-2">
            <ExactNumberInput
              value={activeCurve.param_value ?? ''}
              allowEmpty
              disabled={layerLocked}
              onCommit={v => onCurveUpdate?.(activeCurve.id, { param_value: v })}
              placeholder="Значение"
              className="text-[11px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1 w-24 text-gray-700 dark:text-gray-300 disabled:opacity-50"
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