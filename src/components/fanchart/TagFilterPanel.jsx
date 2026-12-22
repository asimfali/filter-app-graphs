/* eslint-disable react/prop-types */
import { normalizeFilterOptions } from '../../pages/fanchart/filterTags'

// Панель выбора значений осей параметров (чипы, сгруппированные по осям) —
// используется на вкладке «Все графики» и в списке графиков редактора.
export default function TagFilterPanel({
  axes = [],
  selectedValueIds = [],
  onChange,
  title = 'Фильтр по осям',
  loading = false,
  className = '',
}) {
  const options = normalizeFilterOptions(axes)
  if (!options.length) return null

  const selectedSet = new Set(selectedValueIds.map(String))
  const hasSelected = selectedValueIds.length > 0
  const toggle = (valueId) => {
    const key = String(valueId)
    const next = selectedSet.has(key)
      ? selectedValueIds.filter(id => String(id) !== key)
      : [...selectedValueIds, valueId]
    onChange?.(next)
  }

  return (
    <div className={`bg-white dark:bg-neutral-900 rounded-lg shadow px-4 py-3 ${className}`}>
      <div className="flex items-center justify-between gap-3 mb-2">
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
          {title}
        </span>
        {hasSelected && (
          <button
            type="button"
            onClick={() => onChange?.([])}
            className="text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
          >
            Сбросить ({selectedValueIds.length})
          </button>
        )}
      </div>
      {loading && !options.length ? (
        <div className="text-xs text-gray-400">Загрузка...</div>
      ) : (
        <div className="space-y-2">
          {options.map(axis => (
            <div key={String(axis.id)}>
              <div className="text-[11px] text-gray-400 dark:text-gray-500 mb-1">
                {axis.name}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {axis.values.map(value => {
                  const selected = selectedSet.has(String(value.id))
                  return (
                    <button
                      key={String(value.id)}
                      type="button"
                      onClick={() => toggle(value.id)}
                      aria-pressed={selected}
                      className={`px-2.5 py-1 rounded-full text-xs transition-colors border
                        ${selected
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white dark:bg-neutral-900 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-300'
                        }`}
                    >
                      {value.value}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
