/* eslint-disable react/prop-types */
import { useEffect, useMemo, useState } from 'react'
import Modal from '../common/Modal'
import ConfirmModal from '../common/ConfirmModal'
import { selectionApi } from '../../api/selection'
import {
  LAYER_LINE_TYPES,
  LAYER_LINE_TYPE_LABELS,
} from '../../pages/fanchart/chartConfig'
import { getLayerLabel, getLayerOrder } from '../../pages/fanchart/layerRegistry'
import {
  ANNOTATION_POINT_SHAPES,
  STYLE_FONT_OPTIONS,
  defaultChartStyle,
  normalizeChartStyle,
  resolveChartThemeStyle,
  serializeChartStyle,
} from '../../pages/fanchart/stylePresets'
import { purposeDefinitionsFromApi } from '../../pages/fanchart/purposeRegistry'
import PurposeEditorModal from './PurposeEditorModal'

function NumberField({ label, value, onChange, min, max, step = 'any', disabled }) {
  return (
    <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
      {label}
      <input
        type="number"
        value={value ?? ''}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={e => onChange(e.target.value === '' ? '' : Number(e.target.value))}
        className="text-xs rounded border border-gray-200 dark:border-gray-700
          bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24
          disabled:opacity-50"
      />
    </label>
  )
}

function ColorField({ label, value, onChange, disabled }) {
  const inputValue = typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
    ? value
    : '#000000'
  return (
    <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
      {label}
      <span className="flex items-center gap-1">
        <input
          type="color"
          value={inputValue}
          disabled={disabled}
          onChange={e => onChange(e.target.value)}
          className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
        />
        <input
          type="text"
          value={value ?? ''}
          disabled={disabled}
          onChange={e => onChange(e.target.value)}
          placeholder="напр. #111827"
          className="text-xs rounded border border-gray-200 dark:border-gray-700
            bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24
            disabled:opacity-50"
        />
        {value && !disabled && (
          <button
            type="button"
            onClick={() => onChange('')}
            title="Не переопределять"
            className="text-[10px] text-gray-400 hover:text-red-600"
          >×</button>
        )}
      </span>
    </label>
  )
}

function CheckField({ label, checked, onChange, disabled }) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300">
      <input
        type="checkbox"
        checked={Boolean(checked)}
        disabled={disabled}
        onChange={e => onChange(e.target.checked)}
      />
      {label}
    </label>
  )
}

function Section({ title, children }) {
  return (
    <section className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 space-y-2">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
        {title}
      </div>
      {children}
    </section>
  )
}

function setIn(obj, path, value) {
  const [head, ...rest] = path
  if (!rest.length) return { ...obj, [head]: value }
  const child = obj?.[head] && typeof obj[head] === 'object' ? obj[head] : {}
  return { ...obj, [head]: setIn(child, rest, value) }
}

function deleteIn(obj, path) {
  if (!obj || typeof obj !== 'object') return obj
  const [head, ...rest] = path
  const next = { ...obj }
  if (!rest.length) {
    delete next[head]
    return next
  }
  if (!next[head] || typeof next[head] !== 'object') return next
  const child = deleteIn(next[head], rest)
  if (child && typeof child === 'object' && Object.keys(child).length) next[head] = child
  else delete next[head]
  return next
}

function fieldValue(style, path) {
  let cur = style
  for (const key of path) cur = cur?.[key]
  return cur
}

function makeStyleDraft(preset, defaultPurpose = 'universal') {
  if (!preset) {
    return {
      name: 'Новый стиль',
      code: `style-${Date.now().toString(36)}`,
      description: '',
      purpose: defaultPurpose,
      settings: defaultChartStyle(),
    }
  }
  return {
    name: preset.name || '',
    code: preset.code || '',
    description: preset.description || '',
    purpose: preset.purpose || defaultPurpose,
    settings: normalizeChartStyle(preset.settings),
  }
}

export default function ChartStyleEditorModal({
  editor,
  canWrite = false,
  onClose,
  onPreviewStyle = null,
}) {
  const presets = useMemo(() => editor.stylePresets || [], [editor.stylePresets])
  const purposes = useMemo(
    () => purposeDefinitionsFromApi(editor.stylePurposes || []),
    [editor.stylePurposes],
  )
  const purposeCodes = useMemo(() => purposes.map(p => p.code), [purposes])
  const defaultPurposeCode = purposeCodes.includes('universal')
    ? 'universal'
    : (purposeCodes[0] || 'universal')
  const purposeLabel = (code) => purposes.find(p => p.code === code)?.name || code
  const [selectedId, setSelectedId] = useState(() => {
    const links = editor.selectedChart?.style_links || {}
    const currentId = links.editor ?? links.universal
    if (currentId != null && presets.some(p => String(p.id) === String(currentId))) {
      return String(currentId)
    }
    return presets[0] ? String(presets[0].id) : null
  })
  const selectedPreset = useMemo(
    () => presets.find(p => String(p.id) === String(selectedId)) || null,
    [presets, selectedId],
  )
  const [draft, setDraft] = useState(() => makeStyleDraft(selectedPreset, defaultPurposeCode))
  const [dirty, setDirty] = useState(false)
  const [showPurposes, setShowPurposes] = useState(false)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [applyPurpose, setApplyPurpose] = useState('editor')
  const [confirmApplyAll, setConfirmApplyAll] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [editTheme, setEditTheme] = useState('light')
  const viewSettings = useMemo(
    () => resolveChartThemeStyle(draft.settings, editTheme) || {},
    [draft.settings, editTheme],
  )
  const previewStyle = useMemo(() => {
    const resolved = resolveChartThemeStyle(draft.settings, editTheme)
    if (!resolved) return null
    // В предпросмотре дефолт варианта подписи берётся из назначения пресета,
    // как это сделает backend при резолве site-пресета.
    const variant = resolved.annotations?.label_variant
      || (draft.purpose === 'site' ? 'badge' : 'shelf')
    return {
      ...resolved,
      annotations: { ...(resolved.annotations || {}), label_variant: variant },
    }
  }, [draft.settings, draft.purpose, editTheme])

  useEffect(() => {
    if (typeof onPreviewStyle !== 'function') return undefined
    onPreviewStyle(previewStyle)
    return () => onPreviewStyle(null)
  }, [previewStyle, onPreviewStyle])

  // Подхватываем пресет, если он появился/обновился после reload.
  useEffect(() => {
    if (!dirty) setDraft(makeStyleDraft(selectedPreset, defaultPurposeCode))
  }, [selectedPreset, dirty, defaultPurposeCode])

  // Если назначение удалено/переименовано — подставляем существующее.
  useEffect(() => {
    if (purposeCodes.length && !purposeCodes.includes(draft.purpose)) {
      setDraft(d => ({ ...d, purpose: defaultPurposeCode }))
    }
  }, [purposeCodes, draft.purpose, defaultPurposeCode])

  useEffect(() => {
    if (purposeCodes.length && !purposeCodes.includes(applyPurpose)) {
      setApplyPurpose(purposeCodes.includes('editor') ? 'editor' : purposeCodes[0])
    }
  }, [purposeCodes, applyPurpose])

  const selectPreset = (id) => {
    setSelectedId(id)
    setDirty(false)
    setError('')
    setStatus('')
    const preset = presets.find(p => String(p.id) === String(id)) || null
    setDraft(makeStyleDraft(preset, defaultPurposeCode))
  }

  const patchSettings = (path, value) => {
    setDraft(d => {
      if (editTheme === 'dark') {
        const currentDark = d.settings.dark && typeof d.settings.dark === 'object'
          ? d.settings.dark
          : {}
        // Пустая строка у ColorField — «не переопределять», то есть удалить
        // именно dark-отличие и показать унаследованное значение светлой темы.
        const nextDark = value === ''
          ? deleteIn(currentDark, path)
          : setIn(currentDark, path, value)
        const rest = { ...d.settings }
        delete rest.dark
        const settings = Object.keys(nextDark).length
          ? { ...rest, dark: nextDark }
          : rest
        return { ...d, settings }
      }
      return { ...d, settings: setIn(d.settings, path, value) }
    })
    setDirty(true)
    setStatus('')
  }

  const patchMeta = (key, value) => {
    setDraft(d => ({ ...d, [key]: value }))
    setDirty(true)
    setStatus('')
  }

  const resetDarkTheme = () => {
    setDraft(d => {
      const settings = { ...d.settings }
      delete settings.dark
      return { ...d, settings }
    })
    setDirty(true)
    setStatus('')
  }

  const patchAxisOverride = (axisId, key, value) => {
    setDraft(d => {
      const isDark = editTheme === 'dark'
      const root = isDark ? { ...(d.settings.dark || {}) } : { ...d.settings }
      const current = root.axes?.per_axis?.[axisId] || {}
      const nextEntry = { ...current }
      if (value === null || value === undefined || value === '') {
        delete nextEntry[key]
      } else {
        nextEntry[key] = value
      }
      const nextMap = { ...(root.axes?.per_axis || {}) }
      if (Object.keys(nextEntry).length) nextMap[axisId] = nextEntry
      else delete nextMap[axisId]
      const nextRoot = {
        ...root,
        axes: { ...(root.axes || {}), per_axis: nextMap },
      }
      return {
        ...d,
        settings: isDark ? { ...d.settings, dark: nextRoot } : nextRoot,
      }
    })
    setDirty(true)
    setStatus('')
  }

  const chartAxes = editor?.axes?.items || []
  const axisOverrideIdsRaw = [...new Set([
    ...chartAxes.map(axis => axis.id).filter(Boolean),
    ...Object.keys(viewSettings.axes?.per_axis || {}),
  ])]
  const axisOverrideIds = axisOverrideIdsRaw.length ? axisOverrideIdsRaw : ['x', 'y']

  const handleNew = () => {
    setSelectedId(null)
    setDraft(makeStyleDraft(null, defaultPurposeCode))
    setDirty(true)
    setError('')
    setStatus('')
  }

  const handleDuplicate = () => {
    setSelectedId(null)
    setDraft({
      ...makeStyleDraft(selectedPreset, defaultPurposeCode),
      name: `${draft.name || selectedPreset?.name || 'Стиль'} (копия)`,
      code: `${draft.code || 'style'}-copy-${Date.now().toString(36)}`,
    })
    setDirty(true)
    setError('')
    setStatus('')
  }

  const handleSave = async () => {
    if (!canWrite) return
    const name = String(draft.name || '').trim()
    const code = String(draft.code || '').trim()
    if (!name || !code) {
      setError('Укажите название и код стиля')
      return
    }
    setBusy('save')
    setError('')
    setStatus('')
    const payload = {
      name,
      code,
      description: String(draft.description || ''),
      purpose: purposeCodes.includes(draft.purpose) ? draft.purpose : defaultPurposeCode,
      settings: serializeChartStyle(draft.settings),
    }
    try {
      const res = selectedId
        ? await selectionApi.fanChartStyleUpdate(selectedId, payload)
        : await selectionApi.fanChartStyleCreate(payload)
      if (!res?.ok || res.data?.success === false) {
        const msg = res?.data?.error?.message
          || (res?.data?.code ? res.data.code[0] : null)
          || res?.data?.detail
          || 'Не удалось сохранить стиль'
        setError(msg)
        return
      }
      const data = res.data?.data ?? res.data
      const savedId = data?.id != null ? String(data.id) : selectedId
      await editor.reloadStylePresets()
      if (savedId) setSelectedId(savedId)
      setDirty(false)
      setStatus('Стиль сохранён')
    } catch (e) {
      setError(e?.message || 'Не удалось сохранить стиль')
    } finally {
      setBusy(null)
    }
  }

  const handleDelete = async () => {
    setConfirmDelete(false)
    if (!selectedId || !canWrite) return
    setBusy('delete')
    setError('')
    setStatus('')
    try {
      const res = await selectionApi.fanChartStyleDelete(selectedId)
      if (!res?.ok) {
        const msg = res?.data?.error?.message
          || res?.data?.detail
          || 'Не удалось удалить стиль'
        setError(msg)
        return
      }
      await editor.reloadStylePresets()
      const next = presets.find(p => String(p.id) !== String(selectedId)) || null
      setSelectedId(next ? String(next.id) : null)
      setDirty(false)
      setStatus('Стиль удалён')
    } catch (e) {
      setError(e?.message || 'Не удалось удалить стиль')
    } finally {
      setBusy(null)
    }
  }

  const handleApplyCurrent = async () => {
    if (!selectedId || !canWrite) return
    setBusy('apply')
    setError('')
    setStatus('')
    const res = await editor.setChartStyleLink(applyPurpose, Number(selectedId))
    setBusy(null)
    if (!res?.ok) {
      setError(res?.error || 'Не удалось привязать стиль')
      return
    }
    setStatus(`Стиль «${draft.name}» применён к графику (${purposeLabel(applyPurpose)})`)
  }

  const handleApplyAll = async () => {
    setConfirmApplyAll(false)
    if (!selectedId || !canWrite) return
    setBusy('apply-all')
    setError('')
    setStatus('')
    try {
      const listRes = await selectionApi.fanCharts()
      const raw = Array.isArray(listRes?.data) ? listRes.data : (listRes?.data?.results ?? [])
      const chartIds = raw.map(c => c.id).filter(id => id != null)
      if (!chartIds.length) {
        setError('Нет графиков для применения стиля')
        return
      }
      const res = await selectionApi.fanChartStyleApply(selectedId, {
        chartIds,
        purpose: applyPurpose,
      })
      if (!res?.ok || res.data?.success === false) {
        setError(res?.data?.error?.message || 'Не удалось применить стиль ко всем графикам')
        return
      }
      const currentId = editor.selectedChart?.id
      if (currentId != null && chartIds.some(id => String(id) === String(currentId))) {
        editor.setSelectedChart(prev => (prev ? {
          ...prev,
          style_links: { ...(prev.style_links || {}), [applyPurpose]: Number(selectedId) },
        } : prev))
      }
      const data = res.data?.data ?? res.data
      const updated = data?.linked ?? data?.updated ?? data?.applied ?? chartIds.length
      setStatus(`Стиль применён к графикам: ${updated} шт. (${purposeLabel(applyPurpose)})`)
    } catch (e) {
      setError(e?.message || 'Не удалось применить стиль ко всем графикам')
    } finally {
      setBusy(null)
    }
  }

  const handleBindPurpose = async (purpose, value) => {
    if (!canWrite) return
    setError('')
    const res = await editor.setChartStyleLink(purpose, value ? Number(value) : null)
    if (!res?.ok) setError(res?.error || 'Не удалось изменить привязку стиля')
  }

  const links = editor.selectedChart?.style_links || {}
  const disabled = !canWrite || Boolean(busy)
  const chartForBindings = editor.selectedChart

  return (
    <>
      <Modal
        title="Стили оформления графиков"
        subtitle="Пресеты оформления (оси, сетка, шрифты, слои, выноски) с живой привязкой к графикам"
        onClose={onClose}
        maxWidth="5xl"
        scrollBody
        footer={(
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleNew}
                disabled={!canWrite}
                className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700
                  text-gray-600 dark:text-gray-300 hover:border-blue-400 disabled:opacity-50"
              >
                + Новый стиль
              </button>
              <button
                type="button"
                onClick={handleDuplicate}
                disabled={!canWrite}
                className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700
                  text-gray-600 dark:text-gray-300 hover:border-blue-400 disabled:opacity-50"
              >
                Дублировать
              </button>
              {selectedId && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={disabled}
                  className="text-xs px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900
                    text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                >
                  Удалить
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              {status && <span className="text-[11px] text-emerald-600">{status}</span>}
              {error && <span className="text-[11px] text-red-600 max-w-md">{error}</span>}
              {!canWrite && (
                <span className="text-[11px] text-amber-600">Только просмотр (нет прав на запись)</span>
              )}
              <button
                type="button"
                onClick={handleSave}
                disabled={disabled || !dirty}
                className="text-xs px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
              >
                {busy === 'save' ? 'Сохранение…' : 'Сохранить стиль'}
              </button>
            </div>
          </div>
        )}
      >
        <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4">
          <aside className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Пресеты ({presets.length})
              </div>
              <button
                type="button"
                onClick={() => setShowPurposes(true)}
                className="text-[10px] px-2 py-1 rounded-lg border border-gray-200 dark:border-gray-700
                  text-gray-500 dark:text-gray-400 hover:border-blue-400"
                title="Справочник назначений стилей (добавить/переименовать/удалить)"
              >
                ⚙ Назначения
              </button>
            </div>
            <div className="space-y-1 max-h-[52vh] overflow-y-auto pr-1">
              {presets.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectPreset(String(p.id))}
                  className={`w-full text-left px-3 py-2 rounded-lg border transition-colors
                    ${String(selectedId) === String(p.id)
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                      : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-900 text-gray-700 dark:text-gray-300 hover:border-blue-300'}`}
                >
                  <div className="text-xs font-medium truncate">{p.name}</div>
                  <div className="text-[10px] text-gray-400 truncate">
                    {p.code} · {purposeLabel(p.purpose)}
                  </div>
                </button>
              ))}
              {!presets.length && (
                <div className="text-xs text-gray-400">Пресетов пока нет — создайте первый.</div>
              )}
            </div>
            {!selectedId && (
              <div className="text-[10px] text-blue-600">Новый пресет (не сохранён)</div>
            )}

            <div className="pt-3 border-t border-gray-200 dark:border-gray-700 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Привязки графика
              </div>
              {!chartForBindings ? (
                <div className="text-xs text-gray-400">График не выбран</div>
              ) : (
                <div className="space-y-1">
                  {purposes.map(purposeDef => (
                    <label key={purposeDef.code} className="flex items-center justify-between gap-2 text-[11px] text-gray-600 dark:text-gray-300">
                      <span>{purposeDef.name}</span>
                      <select
                        value={links[purposeDef.code] ?? ''}
                        disabled={!canWrite}
                        onChange={e => handleBindPurpose(purposeDef.code, e.target.value)}
                        className="text-[11px] rounded border border-gray-200 dark:border-gray-700
                          bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-1 py-0.5 max-w-32"
                      >
                        <option value="">— не задан —</option>
                        {presets.map(p => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <div className="text-[10px] text-gray-400">
                    Назначение берётся из своей привязки или «Универсальный». Правка пресета сразу
                    отражается на всех связанных графиках (живая связь).
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-gray-200 dark:border-gray-700 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Применить стиль
              </div>
              <label className="flex items-center justify-between gap-2 text-[11px] text-gray-600 dark:text-gray-300">
                <span>Назначение</span>
                <select
                  value={applyPurpose}
                  onChange={e => setApplyPurpose(e.target.value)}
                  className="text-[11px] rounded border border-gray-200 dark:border-gray-700
                    bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-1 py-0.5"
                >
                  {purposes.map(purposeDef => (
                    <option key={purposeDef.code} value={purposeDef.code}>{purposeDef.name}</option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleApplyCurrent}
                  disabled={disabled || !selectedId || !chartForBindings}
                  className="text-[11px] px-2.5 py-1.5 rounded-lg border border-blue-300 text-blue-700
                    hover:bg-blue-50 dark:hover:bg-blue-900/20 disabled:opacity-50"
                >
                  {busy === 'apply' ? 'Применение…' : 'К графику'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmApplyAll(true)}
                  disabled={disabled || !selectedId}
                  className="text-[11px] px-2.5 py-1.5 rounded-lg border border-blue-300 text-blue-700
                    hover:bg-blue-50 dark:hover:bg-blue-900/20 disabled:opacity-50"
                >
                  {busy === 'apply-all' ? 'Применение…' : 'Ко всем графикам'}
                </button>
              </div>
            </div>
          </aside>

          <div className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Тема пресета
              </span>
              <div className="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                {[['light', 'Светлая'], ['dark', 'Тёмная']].map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={editTheme === code}
                    onClick={() => setEditTheme(code)}
                    className={`px-3 py-1 text-xs ${editTheme === code
                      ? 'bg-blue-600 text-white'
                      : 'text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-800'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-[10px] text-gray-500 dark:text-gray-400">
                {editTheme === 'dark'
                  ? 'Поля показывают эффективные значения тёмной темы; правка создаёт отличие в settings.dark, пустой цвет сбрасывает отличие.'
                  : 'Поля редактируют светлую тему (settings без dark).'}
              </span>
              {draft.settings.dark && Object.keys(draft.settings.dark).length > 0 && (
                <button
                  type="button"
                  onClick={resetDarkTheme}
                  disabled={disabled}
                  className="text-[10px] px-2 py-1 rounded-lg border border-gray-200 dark:border-gray-700
                    text-gray-500 dark:text-gray-400 hover:border-red-300 disabled:opacity-50"
                >
                  Сбросить тёмные отличия
                </button>
              )}
            </div>
            <Section title="Пресет">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400 md:col-span-2">
                  Название
                  <input
                    value={draft.name}
                    disabled={disabled}
                    onChange={e => patchMeta('name', e.target.value)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Код (slug)
                  <input
                    value={draft.code}
                    disabled={disabled}
                    onChange={e => patchMeta('code', e.target.value)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Назначение
                  <select
                    value={draft.purpose}
                    disabled={disabled}
                    onChange={e => patchMeta('purpose', e.target.value)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  >
                    {purposes.map(purposeDef => (
                      <option key={purposeDef.code} value={purposeDef.code}>{purposeDef.name}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400 md:col-span-4">
                  Описание
                  <input
                    value={draft.description}
                    disabled={disabled}
                    onChange={e => patchMeta('description', e.target.value)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  />
                </label>
              </div>
            </Section>

            <Section title="Холст и печать">
              <div className="flex flex-wrap items-end gap-3">
                <NumberField
                  label="Высота графика, px (0 = авто)"
                  value={fieldValue(viewSettings, ['canvas', 'chart_height'])}
                  min={0}
                  max={4000}
                  disabled={disabled}
                  onChange={v => patchSettings(['canvas', 'chart_height'], Number(v) || 0)}
                />
                <ColorField
                  label="Фон графика"
                  value={fieldValue(viewSettings, ['canvas', 'background'])}
                  disabled={disabled}
                  onChange={v => patchSettings(['canvas', 'background'], v)}
                />
                <NumberField
                  label="Прозрачность фона"
                  value={fieldValue(viewSettings, ['canvas', 'background_opacity'])}
                  min={0}
                  max={1}
                  step="0.05"
                  disabled={disabled}
                  onChange={v => patchSettings(['canvas', 'background_opacity'], Number(v))}
                />
                <ColorField
                  label="Фон экспорта"
                  value={fieldValue(viewSettings, ['export', 'background'])}
                  disabled={disabled}
                  onChange={v => patchSettings(['export', 'background'], v)}
                />
                <NumberField
                  label="Отступ экспорта, px"
                  value={fieldValue(viewSettings, ['export', 'padding'])}
                  min={0}
                  max={200}
                  disabled={disabled}
                  onChange={v => patchSettings(['export', 'padding'], Number(v))}
                />
                <NumberField
                  label="DPI печати"
                  value={fieldValue(viewSettings, ['export', 'dpi'])}
                  min={72}
                  max={1200}
                  disabled={disabled}
                  onChange={v => patchSettings(['export', 'dpi'], Number(v))}
                />
              </div>
            </Section>

            <Section title="Шрифты">
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Шрифт графика
                  <input
                    list="chart-style-font-options"
                    value={fieldValue(viewSettings, ['typography', 'font_family']) ?? ''}
                    disabled={disabled}
                    onChange={e => patchSettings(['typography', 'font_family'], e.target.value)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-64"
                  />
                  <datalist id="chart-style-font-options">
                    {STYLE_FONT_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </datalist>
                </label>
                <NumberField
                  label="Подпись оси, px"
                  value={fieldValue(viewSettings, ['typography', 'axis_label_size'])}
                  min={5}
                  max={72}
                  disabled={disabled}
                  onChange={v => patchSettings(['typography', 'axis_label_size'], Number(v))}
                />
                <NumberField
                  label="Тики, px"
                  value={fieldValue(viewSettings, ['typography', 'tick_font_size'])}
                  min={5}
                  max={72}
                  disabled={disabled}
                  onChange={v => patchSettings(['typography', 'tick_font_size'], Number(v))}
                />
                <NumberField
                  label="Метки кривых, px"
                  value={fieldValue(viewSettings, ['typography', 'curve_label_size'])}
                  min={5}
                  max={72}
                  disabled={disabled}
                  onChange={v => patchSettings(['typography', 'curve_label_size'], Number(v))}
                />
                <NumberField
                  label="Выноски, px"
                  value={fieldValue(viewSettings, ['typography', 'annotation_font_size'])}
                  min={5}
                  max={72}
                  disabled={disabled}
                  onChange={v => patchSettings(['typography', 'annotation_font_size'], Number(v))}
                />
              </div>
            </Section>

            <Section title="Оси">
              <div className="flex flex-wrap items-end gap-3">
                <NumberField
                  label="Толщина оси"
                  value={fieldValue(viewSettings, ['axes', 'line_width'])}
                  min={0.2}
                  max={12}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'line_width'], Number(v))}
                />
                <NumberField
                  label="Длина тика"
                  value={fieldValue(viewSettings, ['axes', 'tick_size'])}
                  min={0}
                  max={40}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'tick_size'], Number(v))}
                />
                <NumberField
                  label="Толщина тика"
                  value={fieldValue(viewSettings, ['axes', 'tick_width'])}
                  min={0.1}
                  max={12}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'tick_width'], Number(v))}
                />
                <CheckField
                  label="Промежуточная сетка (тики)"
                  checked={fieldValue(viewSettings, ['axes', 'show_minor_ticks']) !== false}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'show_minor_ticks'], v)}
                />
                <NumberField
                  label="Длина промежуточного тика, px"
                  value={fieldValue(viewSettings, ['axes', 'minor_tick_size'])}
                  min={0}
                  max={40}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'minor_tick_size'], Number(v))}
                />
                <NumberField
                  label="Расстояние между осями X, px"
                  value={fieldValue(viewSettings, ['axes', 'axis_spacing_x'])}
                  min={0}
                  max={500}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'axis_spacing_x'], Number(v))}
                />
                <NumberField
                  label="Расстояние между осями Y, px"
                  value={fieldValue(viewSettings, ['axes', 'axis_spacing_y'])}
                  min={0}
                  max={500}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'axis_spacing_y'], Number(v))}
                />
                <CheckField
                  label="Стрелки осей"
                  checked={fieldValue(viewSettings, ['axes', 'show_arrows'])}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'show_arrows'], v)}
                />
                <NumberField
                  label="Длина стрелки"
                  value={fieldValue(viewSettings, ['axes', 'arrow_length'])}
                  min={0}
                  max={40}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'arrow_length'], Number(v))}
                />
                <NumberField
                  label="Ширина стрелки"
                  value={fieldValue(viewSettings, ['axes', 'arrow_width'])}
                  min={0}
                  max={40}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'arrow_width'], Number(v))}
                />
                <ColorField
                  label="Цвет осей"
                  value={fieldValue(viewSettings, ['axes', 'color'])}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'color'], v)}
                />
                <ColorField
                  label="Цвет подписей"
                  value={fieldValue(viewSettings, ['axes', 'label_color'])}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'label_color'], v)}
                />
                <ColorField
                  label="Цвет тиков"
                  value={fieldValue(viewSettings, ['axes', 'tick_color'])}
                  disabled={disabled}
                  onChange={v => patchSettings(['axes', 'tick_color'], v)}
                />
              </div>
              <div className="pt-2 border-t border-gray-100 dark:border-neutral-800 space-y-2">
                <div className="text-[10px] text-gray-400">
                  Подписи осей настраиваются для каждой оси отдельно (X, Y и доп. оси независимы;
                  пустое расстояние — авто):
                </div>
                {axisOverrideIds.map(axisId => {
                  const axisDef = chartAxes.find(axis => axis.id === axisId)
                  const ov = viewSettings.axes?.per_axis?.[axisId] || {}
                  const axisLabelText = axisDef?.label || ''
                  const axisTempText = axisDef?.temperature != null
                    && Number.isFinite(Number(axisDef.temperature))
                    ? `t=${Number(axisDef.temperature)}°C`
                    : 't=…°C'
                  const orientationText = {
                    bottom: 'снизу, горизонтально',
                    top: 'сверху, горизонтально',
                    left: 'слева, вертикально',
                    right: 'справа, вертикально',
                  }[axisDef?.orientation] || ''
                  const tempVertical = axisDef?.orientation === 'left' || axisDef?.orientation === 'right'
                  const tempDisplay = `${axisTempText}${tempVertical ? ' (вертикально)' : ''}`
                  const labelDisplay = axisLabelText || 'подпись оси'
                  return (
                    <div
                      key={axisId}
                      className="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 dark:border-gray-700 p-2"
                    >
                      <div className="text-[11px] font-medium text-gray-600 dark:text-gray-300 min-w-44">
                        <span className="font-mono">{axisId}</span>
                        {axisLabelText ? ` · ${axisLabelText}` : ''}
                        {orientationText ? (
                          <span className="block text-[10px] text-gray-400 font-normal">
                            {orientationText}
                          </span>
                        ) : null}
                        <span className="block text-[10px] text-gray-400 font-normal">
                          подподпись: {tempDisplay}
                        </span>
                      </div>
                      <label className="flex flex-col gap-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                        Подпись «{labelDisplay}» от оси, px
                        <input
                          type="number"
                          min={0}
                          max={500}
                          placeholder="авто"
                          value={ov.label_distance ?? ''}
                          disabled={disabled}
                          onChange={e => patchAxisOverride(
                            axisId,
                            'label_distance',
                            e.target.value === '' ? null : Number(e.target.value),
                          )}
                          className="text-xs rounded border border-gray-200 dark:border-gray-700
                            bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                        Подпись «{tempDisplay}» от оси, px
                        <input
                          type="number"
                          min={0}
                          max={500}
                          placeholder="авто"
                          value={ov.sublabel_distance ?? ''}
                          disabled={disabled}
                          onChange={e => patchAxisOverride(
                            axisId,
                            'sublabel_distance',
                            e.target.value === '' ? null : Number(e.target.value),
                          )}
                          className="text-xs rounded border border-gray-200 dark:border-gray-700
                            bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                        Сдвиг от поля, px
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          placeholder="авто"
                          value={ov.axis_offset ?? ''}
                          disabled={disabled}
                          onChange={e => patchAxisOverride(
                            axisId,
                            'axis_offset',
                            e.target.value === '' ? null : Number(e.target.value),
                          )}
                          className="text-xs rounded border border-gray-200 dark:border-gray-700
                            bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                        Поворот подписи
                        <select
                          value={ov.label_rotation === 0 || ov.label_rotation === 90
                            ? String(ov.label_rotation) : ''}
                          disabled={disabled}
                          onChange={e => patchAxisOverride(
                            axisId,
                            'label_rotation',
                            e.target.value === '' ? null : Number(e.target.value),
                          )}
                          className="text-xs rounded border border-gray-200 dark:border-gray-700
                            bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                        >
                          <option value="">как обычно</option>
                          <option value="0">0°</option>
                          <option value="90">90°</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                        Смещение X, px
                        <input
                          type="number"
                          min={-1000}
                          max={1000}
                          placeholder="0"
                          value={ov.label_offset_x ?? ''}
                          disabled={disabled}
                          onChange={e => patchAxisOverride(
                            axisId,
                            'label_offset_x',
                            e.target.value === '' ? null : Number(e.target.value),
                          )}
                          className="text-xs rounded border border-gray-200 dark:border-gray-700
                            bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                        Смещение Y, px
                        <input
                          type="number"
                          min={-1000}
                          max={1000}
                          placeholder="0"
                          value={ov.label_offset_y ?? ''}
                          disabled={disabled}
                          onChange={e => patchAxisOverride(
                            axisId,
                            'label_offset_y',
                            e.target.value === '' ? null : Number(e.target.value),
                          )}
                          className="text-xs rounded border border-gray-200 dark:border-gray-700
                            bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24"
                        />
                      </label>
                      <CheckField
                        label={`Скрывать тики под «${labelDisplay}»`}
                        checked={ov.hide_ticks_under_label === true}
                        disabled={disabled}
                        onChange={v => patchAxisOverride(
                          axisId,
                          'hide_ticks_under_label',
                          v ? true : null,
                        )}
                      />
                      <CheckField
                        label={`Скрывать тики под «${tempDisplay}»`}
                        checked={ov.hide_ticks_under_sublabel === true}
                        disabled={disabled}
                        onChange={v => patchAxisOverride(
                          axisId,
                          'hide_ticks_under_sublabel',
                          v ? true : null,
                        )}
                      />
                    </div>
                  )
                })}
              </div>
            </Section>

            <Section title="Сетка">
              <div className="flex flex-wrap items-end gap-3">
                <NumberField
                  label="Основные, толщина"
                  value={fieldValue(viewSettings, ['grid', 'major_width'])}
                  min={0.1}
                  max={12}
                  disabled={disabled}
                  onChange={v => patchSettings(['grid', 'major_width'], Number(v))}
                />
                <NumberField
                  label="Промежуточная сетка, толщина"
                  value={fieldValue(viewSettings, ['grid', 'minor_width'])}
                  min={0.1}
                  max={12}
                  disabled={disabled}
                  onChange={v => patchSettings(['grid', 'minor_width'], Number(v))}
                />
                <ColorField
                  label="Цвет основных"
                  value={fieldValue(viewSettings, ['grid', 'color'])}
                  disabled={disabled}
                  onChange={v => patchSettings(['grid', 'color'], v)}
                />
                <ColorField
                  label="Цвет промежуточной сетки"
                  value={fieldValue(viewSettings, ['grid', 'minor_color'])}
                  disabled={disabled}
                  onChange={v => patchSettings(['grid', 'minor_color'], v)}
                />
                <NumberField
                  label="Прозрачность"
                  value={fieldValue(viewSettings, ['grid', 'opacity'])}
                  min={0}
                  max={1}
                  step="0.05"
                  disabled={disabled}
                  onChange={v => patchSettings(['grid', 'opacity'], Number(v))}
                />
                <CheckField
                  label="Показывать промежуточную сетку"
                  checked={fieldValue(viewSettings, ['grid', 'show_minor_grid']) !== false}
                  disabled={disabled}
                  onChange={v => patchSettings(['grid', 'show_minor_grid'], v)}
                />
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Вид линий сетки
                  <select
                    value={fieldValue(viewSettings, ['grid', 'line_type'])}
                    disabled={disabled}
                    onChange={e => patchSettings(['grid', 'line_type'], e.target.value)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  >
                    {LAYER_LINE_TYPES.map(type => (
                      <option key={type} value={type}>{LAYER_LINE_TYPE_LABELS[type]}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Основные
                  <select
                    value={fieldValue(viewSettings, ['grid', 'major_line_type']) ?? ''}
                    disabled={disabled}
                    onChange={e => patchSettings(['grid', 'major_line_type'], e.target.value || null)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  >
                    <option value="">как общая</option>
                    {LAYER_LINE_TYPES.map(type => (
                      <option key={type} value={type}>{LAYER_LINE_TYPE_LABELS[type]}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Дополнительные
                  <select
                    value={fieldValue(viewSettings, ['grid', 'minor_line_type']) ?? ''}
                    disabled={disabled}
                    onChange={e => patchSettings(['grid', 'minor_line_type'], e.target.value || null)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  >
                    <option value="">как общая</option>
                    {LAYER_LINE_TYPES.map(type => (
                      <option key={type} value={type}>{LAYER_LINE_TYPE_LABELS[type]}</option>
                    ))}
                  </select>
                </label>
              </div>
            </Section>

            <Section title="Слои">
              <div className="space-y-2">
                {[...new Set([
                  ...(viewSettings.layers?.order || []).filter(code => getLayerOrder().includes(code)),
                  ...getLayerOrder(),
                ])].map((type, idx, order) => {
                  const cfg = viewSettings.layers?.layers?.[type] || {}
                  const moveLayer = (dir) => {
                    const nextIdx = idx + dir
                    if (nextIdx < 0 || nextIdx >= order.length) return
                    const nextOrder = [...order]
                    ;[nextOrder[idx], nextOrder[nextIdx]] = [nextOrder[nextIdx], nextOrder[idx]]
                    patchSettings(['layers', 'order'], nextOrder)
                  }
                  const patchLayer = (key, value) => patchSettings(['layers', 'layers', type, key], value)
                  return (
                    <div key={type} className="rounded-lg border border-gray-200 dark:border-gray-700 p-2 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-medium text-gray-700 dark:text-gray-200 min-w-40">
                          {getLayerLabel(type, type)}
                        </span>
                        <button type="button" onClick={() => moveLayer(-1)} disabled={disabled || idx === 0}
                          className="text-[10px] text-gray-400 hover:text-gray-600 disabled:opacity-30">▲</button>
                        <button type="button" onClick={() => moveLayer(1)} disabled={disabled || idx === order.length - 1}
                          className="text-[10px] text-gray-400 hover:text-gray-600 disabled:opacity-30">▼</button>
                        <CheckField label="видим" checked={cfg.visible !== false} disabled={disabled}
                          onChange={v => patchLayer('visible', v)} />
                        <CheckField label="блок" checked={cfg.locked === true} disabled={disabled}
                          onChange={v => patchLayer('locked', v)} />
                      </div>
                      <div className="flex flex-wrap items-end gap-2">
                        <ColorField label="Цвет" value={cfg.color || ''} disabled={disabled}
                          onChange={v => patchLayer('color', v)} />
                        <NumberField label="Прозрачность" value={cfg.opacity} min={0} max={1} step="0.05"
                          disabled={disabled} onChange={v => patchLayer('opacity', Number(v))} />
                        <NumberField label="Толщина" value={cfg.line_width} min={0.2} max={24}
                          disabled={disabled} onChange={v => patchLayer('line_width', Number(v))} />
                        <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                          Линия
                          <select value={cfg.line_type || 'solid'} disabled={disabled}
                            onChange={e => patchLayer('line_type', e.target.value)}
                            className="text-xs rounded border border-gray-200 dark:border-gray-700
                              bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1">
                            {LAYER_LINE_TYPES.map(t => (
                              <option key={t} value={t}>{LAYER_LINE_TYPE_LABELS[t]}</option>
                            ))}
                          </select>
                        </label>
                        <NumberField label="Шрифт меток" value={cfg.label_font_size} min={5} max={72}
                          disabled={disabled} onChange={v => patchLayer('label_font_size', Number(v))} />
                        <NumberField label="Линия меток" value={cfg.label_line_width} min={0.1} max={12}
                          disabled={disabled} onChange={v => patchLayer('label_line_width', Number(v))} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </Section>

            <Section title="Выноски">
              <div className="flex flex-wrap items-end gap-3">
                <CheckField label="Пользовательские выноски" checked={fieldValue(viewSettings, ['annotations', 'show_annotations'])}
                  disabled={disabled} onChange={v => patchSettings(['annotations', 'show_annotations'], v)} />
                <CheckField label="Подписи кривых (n=…)" checked={fieldValue(viewSettings, ['annotations', 'show_curve_labels'])}
                  disabled={disabled} onChange={v => patchSettings(['annotations', 'show_curve_labels'], v)} />
                <CheckField label="Линии-выноски (лидеры)" checked={fieldValue(viewSettings, ['annotations', 'show_leader'])}
                  disabled={disabled} onChange={v => patchSettings(['annotations', 'show_leader'], v)} />
                <CheckField label="Точка на конце выноски" checked={fieldValue(viewSettings, ['annotations', 'show_leader_point'])}
                  disabled={disabled} onChange={v => patchSettings(['annotations', 'show_leader_point'], v)} />
                <div className="w-full text-[10px] text-gray-400">
                  «Пользовательские выноски» — ручные подписи-выноски, «Подписи кривых» — автоматические метки
                  (n=…). Если выключить «Линии-выноски», подпись рисуется обычным текстом без лидеров и полок.
                </div>
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Форма точки
                  <select
                    value={fieldValue(viewSettings, ['annotations', 'leader_point', 'shape']) || 'circle'}
                    disabled={disabled}
                    onChange={e => patchSettings(['annotations', 'leader_point', 'shape'], e.target.value)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  >
                    {ANNOTATION_POINT_SHAPES.map(s => (
                      <option key={s} value={s}>{s === 'circle' ? 'Круг' : s === 'square' ? 'Квадрат' : 'Ромб'}</option>
                    ))}
                  </select>
                </label>
                <NumberField label="Размер точки" value={fieldValue(viewSettings, ['annotations', 'leader_point', 'size'])}
                  min={0} max={20} disabled={disabled}
                  onChange={v => patchSettings(['annotations', 'leader_point', 'size'], Number(v))} />
                <ColorField label="Цвет точки" value={fieldValue(viewSettings, ['annotations', 'leader_point', 'color'])}
                  disabled={disabled} onChange={v => patchSettings(['annotations', 'leader_point', 'color'], v)} />
                <ColorField label="Цвет выносок" value={fieldValue(viewSettings, ['annotations', 'color'])}
                  disabled={disabled} onChange={v => patchSettings(['annotations', 'color'], v)} />
                <NumberField label="Шрифт выносок" value={fieldValue(viewSettings, ['annotations', 'font_size'])}
                  min={5} max={72} disabled={disabled}
                  onChange={v => patchSettings(['annotations', 'font_size'], Number(v))} />
                <NumberField label="Толщина линии" value={fieldValue(viewSettings, ['annotations', 'line_width'])}
                  min={0.1} max={12} disabled={disabled}
                  onChange={v => patchSettings(['annotations', 'line_width'], Number(v))} />
                <ColorField label="Фон подписи" value={fieldValue(viewSettings, ['annotations', 'label_background'])}
                  disabled={disabled} onChange={v => patchSettings(['annotations', 'label_background'], v)} />
                <NumberField label="Прозрачность фона" value={fieldValue(viewSettings, ['annotations', 'label_background_opacity'])}
                  min={0} max={1} step="0.05" disabled={disabled}
                  onChange={v => patchSettings(['annotations', 'label_background_opacity'], Number(v))} />
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Вариант подписи
                  <select
                    value={fieldValue(viewSettings, ['annotations', 'label_variant'])
                      || (draft.purpose === 'site' ? 'badge' : 'shelf')}
                    disabled={disabled}
                    onChange={e => patchSettings(['annotations', 'label_variant'], e.target.value)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  >
                    <option value="shelf">Полка (shelf)</option>
                    <option value="badge">Плашка (badge)</option>
                  </select>
                </label>
                <ColorField label="Рамка плашки" value={fieldValue(viewSettings, ['annotations', 'label_border_color'])}
                  disabled={disabled} onChange={v => patchSettings(['annotations', 'label_border_color'], v)} />
                <NumberField label="Толщина рамки" value={fieldValue(viewSettings, ['annotations', 'label_border_width'])}
                  min={0} max={10} disabled={disabled}
                  onChange={v => patchSettings(['annotations', 'label_border_width'], Number(v))} />
                <NumberField label="Прозрачность рамки" value={fieldValue(viewSettings, ['annotations', 'label_border_opacity'])}
                  min={0} max={1} step="0.05" disabled={disabled}
                  onChange={v => patchSettings(['annotations', 'label_border_opacity'], Number(v))} />
                <NumberField label="Размытие фона плашки" value={fieldValue(viewSettings, ['annotations', 'label_backdrop_blur'])}
                  min={0} max={20} disabled={disabled}
                  onChange={v => patchSettings(['annotations', 'label_backdrop_blur'], Number(v))} />
                <div className="w-full text-[10px] text-gray-400">
                  «Полка» — прежняя выноска с горизонтальной полкой; «плашка» — скруглённая
                  подложка с рамкой и backdrop-filter без полки. Для site-пресета по умолчанию
                  используется badge, для editor/print — shelf.
                </div>
              </div>
            </Section>

            <Section title="Зона КПД">
              <div className="flex flex-wrap items-end gap-3">
                <CheckField
                  label="Показывать зону КПД"
                  checked={fieldValue(viewSettings, ['efficiency_zone', 'enabled']) !== false}
                  disabled={disabled}
                  onChange={v => patchSettings(['efficiency_zone', 'enabled'], v)}
                />
                <NumberField
                  label="Порог η (0…1)"
                  value={fieldValue(viewSettings, ['efficiency_zone', 'threshold'])}
                  min={0}
                  max={1}
                  step="0.01"
                  disabled={disabled}
                  onChange={v => patchSettings(['efficiency_zone', 'threshold'], Number(v))}
                />
                <ColorField
                  label="Цвет заливки"
                  value={fieldValue(viewSettings, ['efficiency_zone', 'fill'])}
                  disabled={disabled}
                  onChange={v => patchSettings(['efficiency_zone', 'fill'], v)}
                />
                <NumberField
                  label="Прозрачность заливки"
                  value={fieldValue(viewSettings, ['efficiency_zone', 'opacity'])}
                  min={0}
                  max={1}
                  step="0.05"
                  disabled={disabled}
                  onChange={v => patchSettings(['efficiency_zone', 'opacity'], Number(v))}
                />
                <div className="w-full text-[10px] text-gray-400">
                  Заливка — выпуклая оболочка точек кривых EFFICIENCY с η ≥ порога в координатах
                  данных primary X/Y. При пороге между подписанными контурами берутся только
                  контуры с η ≥ порога; полигон не хранится в пресете.
                </div>
              </div>
            </Section>
          </div>
        </div>
      </Modal>

      {showPurposes && (
        <PurposeEditorModal
          editor={editor}
          canWrite={canWrite}
          onClose={() => setShowPurposes(false)}
        />
      )}

      {confirmApplyAll && (
        <ConfirmModal
          message={`Применить стиль «${draft.name}» ко всем графикам (назначение: ${purposeLabel(applyPurpose)})? Привязки других назначений сохранятся.`}
          danger
          onConfirm={handleApplyAll}
          onCancel={() => setConfirmApplyAll(false)}
        />
      )}
      {confirmDelete && (
        <ConfirmModal
          message={`Удалить стиль «${draft.name}»? Если он используется в графиках, удаление будет отклонено — сначала отвяжите стиль.`}
          danger
          onConfirm={handleDelete}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </>
  )
}
