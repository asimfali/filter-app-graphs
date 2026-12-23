/* eslint-disable react/prop-types */
import { useState } from 'react'
import ChartFilterModal from './ChartFilterModal'
import { filterChipLabel, filterLongLabel, normalizeChartFilters } from '../../pages/fanchart/filterTags'

// Теги-фильтры конкретного графика: чипы в заголовке + раскрывающееся
// управление привязками (добавить/убрать) по образцу FiltersPanel портала.
export default function ChartFiltersPanel({
  chartId = null,
  filters = [],
  canWrite = false,
  disabled = false,
  onAttach = null,
  onRemove = null,
  onCreated = null,
  onAutoBind = null,
}) {
  const [open, setOpen] = useState(false)
  const [showModal, setShowModal] = useState(false)
  const [removingId, setRemovingId] = useState(null)
  const [autoBinding, setAutoBinding] = useState(false)
  const [autoBindNotice, setAutoBindNotice] = useState(null)
  const [error, setError] = useState('')
  const normalized = normalizeChartFilters(filters)
  const isUnsaved = disabled || !chartId || String(chartId).startsWith('new_')

  const handleRemove = async (filterId) => {
    if (!onRemove) return
    setRemovingId(filterId)
    setError('')
    try {
      const res = await onRemove(filterId)
      if (res && res.ok === false) {
        setError(res.error || 'Не удалось убрать фильтр')
      }
    } finally {
      setRemovingId(null)
    }
  }

  const handleCreated = async (filter) => {
    if (!onAttach) return { ok: true }
    const res = await onAttach(filter)
    if (res && res.ok === false) {
      return { ok: false, error: res.error || 'Не удалось привязать фильтр' }
    }
    onCreated?.(filter)
    return { ok: true }
  }

  const handleAutoBind = async () => {
    if (!onAutoBind || autoBinding) return
    setAutoBinding(true)
    setError('')
    setAutoBindNotice(null)
    try {
      const res = await onAutoBind({})
      if (res && res.ok === false) {
        setError(res.error || 'Не удалось подобрать фильтры')
        return
      }
      const data = res?.data || {}
      if (data.skipped_reason) {
        setAutoBindNotice({ text: data.skipped_reason, tone: 'warn' })
      } else if (data.changed) {
        const added = Array.isArray(data.added) ? data.added.length : 0
        setAutoBindNotice({
          text: added > 0 ? `Подобрано фильтров: ${added}` : 'Фильтры обновлены',
          tone: 'ok',
        })
      } else if (Array.isArray(data.matched) && data.matched.length) {
        setAutoBindNotice({ text: 'Фильтры уже актуальны', tone: 'muted' })
      } else {
        setAutoBindNotice({ text: 'Подходящих осей не найдено', tone: 'muted' })
      }
    } finally {
      setAutoBinding(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1.5 min-w-0 text-left group w-full"
        title="Фильтры графика по осям параметров"
      >
        <svg
          className={`w-3.5 h-3.5 text-gray-400 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`}
          fill="none" stroke="currentColor" viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        {normalized.length === 0 ? (
          <span className="text-xs text-gray-400 italic group-hover:text-gray-600 dark:group-hover:text-gray-300 transition-colors">
            Фильтры не заданы
          </span>
        ) : (
          <span className="flex flex-wrap gap-1 min-w-0">
            {normalized.map(f => (
              <span
                key={String(f.id)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 border rounded-full text-[11px]
                  ${f.is_exclude
                    ? 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                    : 'bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                  }`}
              >
                {filterChipLabel(f)}
              </span>
            ))}
          </span>
        )}
      </button>

      {open && (
        <div className="mt-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-900 px-3 py-2">
          <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">
            Фильтры графика
          </div>
          {normalized.length === 0 ? (
            <p className="text-[11px] text-gray-400 dark:text-gray-500 mb-2">
              Без фильтров график не участвует в подборе по осям
            </p>
          ) : (
            <div className="space-y-1 mb-2">
              {normalized.map(f => (
                <div key={String(f.id)} className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/60 border border-gray-200 dark:border-gray-700">
                  <span className="text-[11px] text-gray-700 dark:text-gray-200 min-w-0 break-words">
                    {filterLongLabel(f)}
                  </span>
                  {canWrite && !isUnsaved && (
                    <button
                      type="button"
                      onClick={() => handleRemove(f.id)}
                      disabled={String(removingId) === String(f.id)}
                      className="text-gray-300 hover:text-red-500 transition-colors ml-2 text-xs disabled:opacity-50"
                      title="Убрать фильтр у графика"
                    >
                      {String(removingId) === String(f.id) ? '···' : '×'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {canWrite && (
            isUnsaved ? (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                Сохраните график, чтобы привязать фильтры
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <button
                  type="button"
                  onClick={() => setShowModal(true)}
                  className="text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                >
                  + Добавить фильтр
                </button>
                {onAutoBind && (
                  <button
                    type="button"
                    onClick={handleAutoBind}
                    disabled={autoBinding}
                    title="Подобрать и привязать фильтры по осям автоматически"
                    className="text-xs text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300 transition-colors disabled:opacity-50"
                  >
                    {autoBinding ? 'Подбираем...' : 'Подобрать автоматически'}
                  </button>
                )}
              </div>
            )
          )}
          {autoBindNotice && (
            <p className={`text-[11px] mt-1.5 ${
              autoBindNotice.tone === 'warn'
                ? 'text-amber-600 dark:text-amber-400'
                : autoBindNotice.tone === 'ok'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-gray-500 dark:text-gray-400'
            }`}>
              {autoBindNotice.text}
            </p>
          )}
          {error && <p className="text-[11px] text-red-600 mt-1.5">{error}</p>}
        </div>
      )}

      {showModal && !isUnsaved && (
        <ChartFilterModal
          attachedFilters={normalized}
          onCreated={handleCreated}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  )
}
