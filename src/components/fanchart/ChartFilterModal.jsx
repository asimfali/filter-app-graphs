/* eslint-disable react/prop-types */
import { useEffect, useMemo, useState } from 'react'
import Modal from '../common/Modal'
import { mediaApi } from '../../api/media'
import { normalizeChartFilters, normalizeFilter } from '../../pages/fanchart/filterTags'

// Добавление фильтра-тега к графику: выбрать существующий тег или создать
// новый (ось параметров + значения + исключающий). Тот же контракт, что
// у filter-app/src/components/media/CreateFilterModal.jsx.
export default function ChartFilterModal({
  attachedFilters = [],
  onCreated,
  onClose,
}) {
  const [mode, setMode] = useState('existing')
  const [allFilters, setAllFilters] = useState([])
  const [axes, setAxes] = useState([])
  const [loading, setLoading] = useState(true)
  const [attaching, setAttaching] = useState(null)

  const [step, setStep] = useState('axis')
  const [selectedAxis, setSelectedAxis] = useState(null)
  const [values, setValues] = useState([])
  const [selectedValueIds, setSelectedValueIds] = useState([])
  const [loadingValues, setLoadingValues] = useState(false)
  const [isExclude, setIsExclude] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const attachedIds = useMemo(
    () => new Set(normalizeChartFilters(attachedFilters).map(f => String(f.id))),
    [attachedFilters],
  )

  useEffect(() => {
    let cancelled = false
    Promise.all([mediaApi.getFilters(), mediaApi.getFormData()])
      .then(([filtersRes, formRes]) => {
        if (cancelled) return
        if (filtersRes?.ok) {
          const data = filtersRes.data || {}
          setAllFilters(Array.isArray(data.filters) ? data.filters : (Array.isArray(data) ? data : []))
        }
        if (formRes?.ok) {
          const data = formRes.data || {}
          setAxes(Array.isArray(data.axes) ? data.axes : [])
        }
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const filtersByAxis = useMemo(() => {
    const acc = {}
    allFilters.forEach(f => {
      const key = f?.axis?.name || f?.axis?.code || 'Ось'
      if (!acc[key]) acc[key] = []
      acc[key].push(f)
    })
    return acc
  }, [allFilters])

  const attachExisting = (filterId) => {
    setAttaching(filterId)
    setError('')
    const found = allFilters.find(f => String(f.id) === String(filterId))
    if (!found) {
      setError('Фильтр не найден')
      setAttaching(null)
      return
    }
    const result = onCreated?.(normalizeFilter(found) || found)
    Promise.resolve(result)
      .then(res => {
        if (res && res.ok === false) {
          setError(res.error || 'Ошибка привязки фильтра')
          return
        }
        onClose?.()
      })
      .finally(() => setAttaching(null))
  }

  const chooseAxis = async (axis) => {
    setSelectedAxis(axis)
    setStep('values')
    setSelectedValueIds([])
    setIsExclude(false)
    setError('')
    if (Array.isArray(axis.values) && axis.values.length) {
      setValues(axis.values)
      return
    }
    setLoadingValues(true)
    try {
      const res = await mediaApi.getAxisValues(axis.id)
      if (res?.ok) setValues(res.data?.values || [])
      else setError('Ошибка загрузки значений')
    } finally {
      setLoadingValues(false)
    }
  }

  const toggleValue = (id) => {
    setSelectedValueIds(prev => (
      prev.some(v => String(v) === String(id))
        ? prev.filter(v => String(v) !== String(id))
        : [...prev, id]
    ))
  }

  const handleCreate = async () => {
    if (!selectedAxis || !selectedValueIds.length) return
    setSaving(true)
    setError('')
    try {
      const { ok: ok1, data: d1 } = await mediaApi.createFilter(
        selectedAxis.id,
        selectedValueIds,
        isExclude,
      )
      if (!ok1 || d1?.success === false) {
        setError(d1?.error?.message || d1?.error || 'Ошибка создания фильтра')
        return
      }
      const created = d1?.filter ?? d1?.data?.filter
      if (!created?.id) {
        setError('Сервер не вернул созданный фильтр')
        return
      }
      const res = await onCreated?.(normalizeFilter(created) || created)
      if (res && res.ok === false) {
        setError(res.error || 'Ошибка привязки фильтра')
        return
      }
      onClose?.()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title="Добавить фильтр графика"
      onClose={onClose}
      closeOnBackdropClick
      scrollBody
      subtitle={mode === 'new' && step === 'values' ? selectedAxis?.name : undefined}
      footer={mode === 'new' && step === 'values' && !loadingValues ? (
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 px-3 py-2 transition-colors"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={!selectedValueIds.length || saving}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >
            {saving ? 'Создание...' : 'Создать фильтр'}
          </button>
        </div>
      ) : undefined}
    >
      <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg w-fit mb-4">
        <button
          type="button"
          onClick={() => setMode('existing')}
          className={`px-3 py-1.5 rounded text-xs transition-colors ${mode === 'existing'
            ? 'bg-white dark:bg-neutral-900 text-gray-900 dark:text-white shadow-sm font-medium'
            : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'}`}
        >
          Выбрать существующий
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('new')
            setStep('axis')
            setSelectedAxis(null)
            setSelectedValueIds([])
            setError('')
          }}
          className={`px-3 py-1.5 rounded text-xs transition-colors ${mode === 'new'
            ? 'bg-white dark:bg-neutral-900 text-gray-900 dark:text-white shadow-sm font-medium'
            : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'}`}
        >
          + Создать новый
        </button>
      </div>

      {mode === 'existing' && (
        <>
          {loading ? (
            <p className="text-sm text-gray-400 text-center py-6">Загрузка...</p>
          ) : allFilters.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">
              Нет созданных фильтров.{' '}
              <button
                type="button"
                onClick={() => setMode('new')}
                className="text-blue-500 hover:text-blue-600"
              >
                Создать первый
              </button>
            </p>
          ) : (
            <div className="space-y-4">
              {Object.entries(filtersByAxis).map(([axisName, filters]) => (
                <div key={axisName}>
                  <div className="text-xs text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-2">
                    {axisName}
                  </div>
                  <div className="space-y-1">
                    {filters.map(f => {
                      const already = attachedIds.has(String(f.id))
                      const busy = String(attaching) === String(f.id)
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => !already && attachExisting(f.id)}
                          disabled={already || busy}
                          className={`w-full text-left px-3 py-2 rounded-lg text-sm border transition-colors
                            ${already
                              ? 'border-gray-100 dark:border-gray-800 text-gray-400 dark:text-gray-600 cursor-default'
                              : 'border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 hover:border-blue-400 hover:bg-blue-50 dark:hover:border-blue-600 dark:hover:bg-blue-950'
                            }`}
                        >
                          <span className="font-mono">
                            {f.is_exclude ? '≠ ' : ''}[{(f.values || []).map(v => v.value).join(', ')}]
                          </span>
                          {already && <span className="ml-2 text-xs text-gray-400">уже добавлен</span>}
                          {busy && <span className="ml-2 text-xs text-blue-400">···</span>}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {mode === 'new' && step === 'axis' && (
        <div className="space-y-2">
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
            Выберите ось параметра
          </p>
          {axes.length === 0 && !loading ? (
            <p className="text-sm text-gray-400 text-center py-6">Оси не загружены</p>
          ) : axes.map(axis => (
            <button
              key={axis.id}
              type="button"
              onClick={() => chooseAxis(axis)}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm border border-gray-200 dark:border-gray-700 hover:border-blue-400 hover:bg-blue-50 dark:hover:border-blue-600 dark:hover:bg-blue-950 text-gray-800 dark:text-gray-200 transition-colors"
            >
              <div className="flex items-center gap-2">
                {axis.product_type && (
                  <span className="text-xs text-gray-400 shrink-0">{axis.product_type}</span>
                )}
                <span>{axis.name}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {mode === 'new' && step === 'values' && (
        <div>
          <button
            type="button"
            onClick={() => { setStep('axis'); setSelectedAxis(null) }}
            className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 mb-3 transition-colors"
          >
            ← Назад
          </button>
          {loadingValues ? (
            <p className="text-sm text-gray-400 text-center py-6">Загрузка...</p>
          ) : (
            <>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">Выберите значения</p>
              <div className="flex flex-wrap gap-2">
                {values.map(v => {
                  const selected = selectedValueIds.some(id => String(id) === String(v.id))
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => toggleValue(v.id)}
                      className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all
                        ${selected
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-neutral-100 dark:bg-neutral-800 text-gray-600 dark:text-gray-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                        }`}
                    >
                      {v.value}
                    </button>
                  )
                })}
              </div>
              {selectedValueIds.length > 0 && (
                <p className="text-xs text-blue-500 mt-3">Выбрано: {selectedValueIds.length}</p>
              )}
              <div className="mt-4 flex items-center gap-2">
                <input
                  type="checkbox"
                  id="chart_filter_is_exclude"
                  checked={isExclude}
                  onChange={e => setIsExclude(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 text-red-600 focus:ring-red-500 cursor-pointer"
                />
                <label htmlFor="chart_filter_is_exclude" className="text-sm text-gray-700 dark:text-gray-300 cursor-pointer select-none">
                  Исключающий фильтр
                  <span className="ml-1.5 text-xs text-gray-400">
                    (изделие НЕ должно иметь эти значения)
                  </span>
                </label>
              </div>
            </>
          )}
        </div>
      )}

      {error && <p className="text-xs text-red-500 mt-3">{error}</p>}
    </Modal>
  )
}
