/* eslint-disable react/prop-types */
import { useEffect, useMemo, useState } from 'react'
import Modal from '../common/Modal'
import ConfirmModal from '../common/ConfirmModal'
import { selectionApi } from '../../api/selection'
import { LAYER_LINE_TYPES, LAYER_LINE_TYPE_LABELS } from '../../pages/fanchart/chartConfig'
import { normalizeLayerDefinitions } from '../../pages/fanchart/layerRegistry'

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
          placeholder="#111827"
          className="text-xs rounded border border-gray-200 dark:border-gray-700
            bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24
            disabled:opacity-50"
        />
      </span>
    </label>
  )
}

function makeNewLayerDraft(layers) {
  const maxSort = layers.reduce((max, l) => Math.max(max, Number(l.sort_order) || 0), -1)
  return {
    id: null,
    code: '',
    name: '',
    description: '',
    color: '#111827',
    opacity: 1,
    prefix: '',
    suffix: '',
    line_width: 2,
    line_type: 'solid',
    label_font_size: 10,
    label_line_width: 0.75,
    sort_order: maxSort + 1,
    is_system: false,
  }
}

function layerToDraft(layer) {
  const d = makeNewLayerDraft([])
  return {
    ...d,
    ...layer,
    id: layer.id ?? null,
    code: layer.code || '',
    name: layer.name || '',
    description: layer.description || '',
    color: layer.color || '#111827',
    opacity: layer.opacity ?? 1,
    prefix: layer.prefix ?? '',
    suffix: layer.suffix ?? '',
    line_width: layer.line_width ?? 2,
    line_type: LAYER_LINE_TYPES.includes(layer.line_type) ? layer.line_type : 'solid',
    label_font_size: layer.label_font_size ?? 10,
    label_line_width: layer.label_line_width ?? 0.75,
    sort_order: layer.sort_order ?? 0,
    is_system: layer.is_system === true,
  }
}

const LAYER_FIELDS = [
  'name', 'description', 'color', 'opacity', 'prefix', 'suffix',
  'line_width', 'line_type', 'label_font_size', 'label_line_width', 'sort_order',
]

function pickLayerPayload(draft, { includeCode }) {
  const payload = {}
  if (includeCode) payload.code = String(draft.code || '').trim()
  for (const field of LAYER_FIELDS) {
    const value = draft[field]
    if (value === '' && ['opacity', 'line_width', 'label_font_size', 'label_line_width', 'sort_order'].includes(field)) {
      continue
    }
    payload[field] = value
  }
  return payload
}

function apiErrorMessage(data, fallback) {
  if (!data) return fallback
  if (typeof data === 'string') return data
  if (data.error?.message) return data.error.message
  if (data.detail) return data.detail
  const firstKey = Object.keys(data).find(k => Array.isArray(data[k]) && data[k].length)
  if (firstKey) return `${firstKey}: ${data[firstKey][0]}`
  return fallback
}

export default function LayerEditorModal({ editor, canWrite = false, onClose }) {
  const layers = useMemo(
    () => normalizeLayerDefinitions(editor.layers || []),
    [editor.layers],
  )
  const presets = useMemo(() => editor.layerPresets || [], [editor.layerPresets])
  const [selectedKey, setSelectedKey] = useState(() => {
    if (!layers.length) return null
    const firstId = layers[0].id
    return firstId != null ? String(firstId) : `code:${layers[0].code}`
  })
  const selectedLayer = useMemo(() => {
    if (selectedKey == null) return null
    return layers.find(l => (
      (l.id != null && String(l.id) === String(selectedKey))
      || `code:${l.code}` === selectedKey
      || String(l.code) === String(selectedKey)
    )) || null
  }, [layers, selectedKey])
  const [draft, setDraft] = useState(() => (
    selectedLayer ? layerToDraft(selectedLayer) : makeNewLayerDraft(layers)
  ))
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [inUsePrompt, setInUsePrompt] = useState(null)

  // Пресеты оформления слоя
  const [presetId, setPresetId] = useState(() => (
    presets[0]?.id != null ? String(presets[0].id) : null
  ))
  const [presetName, setPresetName] = useState('')
  const [presetCode, setPresetCode] = useState('')

  useEffect(() => {
    if (!dirty) setDraft(selectedLayer ? layerToDraft(selectedLayer) : makeNewLayerDraft(layers))
  }, [selectedLayer, dirty, layers])

  useEffect(() => {
    if (presetId == null && presets.length) setPresetId(String(presets[0].id))
  }, [presets, presetId])

  const selectLayer = (layer) => {
    const key = layer?.id != null ? String(layer.id) : `code:${layer?.code}`
    setSelectedKey(key)
    setDirty(false)
    setError('')
    setStatus('')
    setDraft(layer ? layerToDraft(layer) : makeNewLayerDraft(layers))
  }

  const handleNew = () => {
    setSelectedKey(null)
    setDraft(makeNewLayerDraft(layers))
    setDirty(true)
    setError('')
    setStatus('')
  }

  const patch = (field, value) => {
    setDraft(d => ({ ...d, [field]: value }))
    setDirty(true)
    setStatus('')
  }

  const patchNewCode = (raw) => {
    const clean = String(raw || '')
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '_')
      .replace(/_{2,}/g, '_')
    patch('code', clean)
  }

  const selectedPreset = useMemo(
    () => presets.find(p => String(p.id) === String(presetId)) || null,
    [presets, presetId],
  )

  const applyPresetToDraft = () => {
    if (!selectedPreset) return
    const next = {
      ...draft,
      color: selectedPreset.color || draft.color,
      opacity: selectedPreset.opacity ?? draft.opacity,
      line_width: selectedPreset.line_width ?? draft.line_width,
      line_type: LAYER_LINE_TYPES.includes(selectedPreset.line_type)
        ? selectedPreset.line_type
        : draft.line_type,
      label_font_size: selectedPreset.label_font_size ?? draft.label_font_size,
      label_line_width: selectedPreset.label_line_width ?? draft.label_line_width,
    }
    setDraft(next)
    setDirty(true)
    setError('')
    setStatus(`Пресет «${selectedPreset.name}» применён к форме слоя — не забудьте сохранить слой`)
  }

  const handleSavePreset = async () => {
    if (!canWrite) return
    const name = String(presetName || '').trim()
    const code = String(presetCode || '').trim()
    if (!name || !code) {
      setError('Укажите название и код пресета слоя')
      return
    }
    setBusy('save-preset')
    setError('')
    setStatus('')
    try {
      const res = await selectionApi.fanChartLayerPresetCreate({
        name,
        code,
        description: '',
        color: draft.color,
        opacity: Number(draft.opacity) || 0,
        line_width: Number(draft.line_width) || 2,
        line_type: draft.line_type,
        label_font_size: Number(draft.label_font_size) || 10,
        label_line_width: Number(draft.label_line_width) || 0.75,
        sort_order: presets.length,
      })
      if (!res?.ok || res.data?.success === false) {
        setError(apiErrorMessage(res?.data, 'Не удалось сохранить пресет слоя'))
        return
      }
      const saved = res.data?.data ?? res.data
      await editor.reloadLayerPresets()
      if (saved?.id != null) setPresetId(String(saved.id))
      setPresetName('')
      setPresetCode('')
      setStatus('Пресет слоя сохранён')
    } catch (e) {
      setError(e?.message || 'Не удалось сохранить пресет слоя')
    } finally {
      setBusy(null)
    }
  }

  const handleDeletePreset = async () => {
    if (!canWrite || !presetId) return
    setBusy('delete-preset')
    setError('')
    setStatus('')
    try {
      const res = await selectionApi.fanChartLayerPresetDelete(presetId)
      if (!res?.ok) {
        setError(apiErrorMessage(res?.data, 'Не удалось удалить пресет слоя'))
        return
      }
      await editor.reloadLayerPresets()
      setPresetId(null)
      setStatus('Пресет слоя удалён')
    } catch (e) {
      setError(e?.message || 'Не удалось удалить пресет слоя')
    } finally {
      setBusy(null)
    }
  }

  const handleSaveLayer = async () => {
    if (!canWrite) return
    const isNew = draft.id == null
    if (isNew && !String(draft.code || '').trim()) {
      setError('Укажите код слоя (UPPER_SNAKE, например CUSTOM_LAYER)')
      return
    }
    if (!String(draft.name || '').trim()) {
      setError('Укажите название слоя')
      return
    }
    setBusy('save')
    setError('')
    setStatus('')
    try {
      const payload = pickLayerPayload(draft, { includeCode: isNew })
      const res = isNew
        ? await selectionApi.fanChartLayerCreate(payload)
        : await selectionApi.fanChartLayerUpdate(draft.id, payload)
      if (!res?.ok || res.data?.success === false) {
        setError(apiErrorMessage(res?.data, 'Не удалось сохранить слой'))
        return
      }
      const saved = res.data?.data ?? res.data
      await editor.reloadLayers()
      if (saved?.id != null) setSelectedKey(String(saved.id))
      setDirty(false)
      setStatus('Слой сохранён')
    } catch (e) {
      setError(e?.message || 'Не удалось сохранить слой')
    } finally {
      setBusy(null)
    }
  }

  const handleDeleteLayer = async (force = false) => {
    setConfirmDelete(false)
    if (!canWrite || draft.id == null) return
    setBusy('delete')
    setError('')
    setStatus('')
    try {
      const res = await selectionApi.fanChartLayerDelete(draft.id, { force })
      if (!res?.ok) {
        const code = res?.data?.error?.code
        if (code === 'LAYER_IN_USE' && !force) {
          setInUsePrompt({
            count: res.data?.error?.count ?? null,
            layerCode: res.data?.error?.layer_code ?? draft.code,
          })
        } else {
          setError(apiErrorMessage(res?.data, 'Не удалось удалить слой'))
        }
        return
      }
      await editor.reloadLayers()
      setDirty(false)
      setSelectedKey(null)
      const payload = res.data?.data ?? res.data
      if (force && payload && typeof payload === 'object') {
        setStatus(`Слой удалён вместе с кривыми (${payload.deleted_curves_count ?? 0} шт.)`)
      } else {
        setStatus('Слой удалён')
      }
    } catch (e) {
      setError(e?.message || 'Не удалось удалить слой')
    } finally {
      setBusy(null)
    }
  }

  const handleForceDelete = () => {
    setInUsePrompt(null)
    handleDeleteLayer(true)
  }

  const disabled = !canWrite || Boolean(busy)
  const isExisting = draft.id != null

  return (
    <>
      <Modal
        title="Редактор слоёв графиков"
        subtitle="Слои хранятся в БД: создание, настройка, удаление и пресеты оформления слоёв"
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
                + Новый слой
              </button>
              {isExisting && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={disabled}
                  title="Удалить слой"
                  className="text-xs px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900
                    text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30
                    disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Удалить слой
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
                onClick={handleSaveLayer}
                disabled={disabled || !dirty}
                className="text-xs px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
              >
                {busy === 'save' ? 'Сохранение…' : 'Сохранить слой'}
              </button>
            </div>
          </div>
        )}
      >
        <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4">
          <aside className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Слои ({layers.length})
            </div>
            <div className="space-y-1 max-h-[48vh] overflow-y-auto pr-1">
              {layers.map(layer => {
                const key = layer.id != null ? String(layer.id) : `code:${layer.code}`
                const active = selectedKey != null && key === String(selectedKey)
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => selectLayer(layer)}
                    className={`w-full text-left px-3 py-2 rounded-lg border transition-colors
                      ${active
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                        : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-900 text-gray-700 dark:text-gray-300 hover:border-blue-300'}`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-sm border border-gray-300 dark:border-gray-600 shrink-0"
                        style={{ backgroundColor: layer.color || '#111827' }}
                      />
                      <span className="text-xs font-medium truncate flex-1">{layer.name}</span>
                    </div>
                    <div className="text-[10px] text-gray-400 truncate">
                      {layer.code} · {layer.prefix}{layer.suffix ? ` … ${layer.suffix}` : ''}
                    </div>
                  </button>
                )
              })}
              {!layers.length && (
                <div className="text-xs text-gray-400">Слоёв нет — создайте первый.</div>
              )}
            </div>
            {!isExisting && (
              <div className="text-[10px] text-blue-600">Новый слой (не сохранён)</div>
            )}
          </aside>

          <div className="space-y-3 min-w-0">
            <section className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  Слой
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Код (slug, неизменяемый после сохранения)
                  <input
                    value={draft.code}
                    disabled={disabled || isExisting}
                    onChange={e => patchNewCode(e.target.value)}
                    placeholder="CUSTOM_LAYER"
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1
                      disabled:opacity-60 font-mono"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400 md:col-span-2">
                  Название (отображается в списках и легенде)
                  <input
                    value={draft.name}
                    disabled={disabled}
                    onChange={e => patch('name', e.target.value)}
                    placeholder="Например, Шум или Доп. характеристика"
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  />
                </label>
                <NumberField
                  label="Порядок (sort_order)"
                  value={draft.sort_order}
                  min={0}
                  disabled={disabled}
                  onChange={v => patch('sort_order', Number(v) || 0)}
                />
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400 md:col-span-4">
                  Описание
                  <input
                    value={draft.description}
                    disabled={disabled}
                    onChange={e => patch('description', e.target.value)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  />
                </label>
              </div>
            </section>

            <section className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Оформление слоя (глобально для всех графиков)
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <ColorField
                  label="Цвет"
                  value={draft.color}
                  disabled={disabled}
                  onChange={v => patch('color', v)}
                />
                <NumberField
                  label="Прозрачность (0–1)"
                  value={draft.opacity}
                  min={0}
                  max={1}
                  step="0.05"
                  disabled={disabled}
                  onChange={v => patch('opacity', Number(v))}
                />
                <NumberField
                  label="Толщина линии"
                  value={draft.line_width}
                  min={0.2}
                  max={24}
                  disabled={disabled}
                  onChange={v => patch('line_width', Number(v))}
                />
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Тип линии
                  <select
                    value={draft.line_type}
                    disabled={disabled}
                    onChange={e => patch('line_type', e.target.value)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  >
                    {LAYER_LINE_TYPES.map(type => (
                      <option key={type} value={type}>{LAYER_LINE_TYPE_LABELS[type]}</option>
                    ))}
                  </select>
                </label>
                <NumberField
                  label="Шрифт меток"
                  value={draft.label_font_size}
                  min={5}
                  max={72}
                  disabled={disabled}
                  onChange={v => patch('label_font_size', Number(v))}
                />
                <NumberField
                  label="Линия меток"
                  value={draft.label_line_width}
                  min={0.1}
                  max={12}
                  disabled={disabled}
                  onChange={v => patch('label_line_width', Number(v))}
                />
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Префикс меток
                  <input
                    value={draft.prefix}
                    disabled={disabled}
                    onChange={e => patch('prefix', e.target.value)}
                    placeholder="n="
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Суффикс / единицы
                  <input
                    value={draft.suffix}
                    disabled={disabled}
                    onChange={e => patch('suffix', e.target.value)}
                    placeholder="об/мин"
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24"
                  />
                </label>
              </div>
            </section>

            <section className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Пресеты стиля слоя
              </div>
              <div className="text-[10px] text-gray-400">
                Пресет хранит оформление слоя (цвет, прозрачность, толщина/тип линии, шрифты).
                Примените его к форме слоя и сохраните слой.
              </div>
              {presets.length > 0 && (
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                    Пресет
                    <select
                      value={presetId ?? ''}
                      disabled={disabled}
                      onChange={e => setPresetId(e.target.value || null)}
                      className="text-xs rounded border border-gray-200 dark:border-gray-700
                        bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-56"
                    >
                      <option value="">— выберите —</option>
                      {presets.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={applyPresetToDraft}
                    disabled={disabled || !selectedPreset}
                    className="text-xs px-3 py-1.5 rounded-lg border border-blue-300 text-blue-700
                      hover:bg-blue-50 dark:hover:bg-blue-900/20 disabled:opacity-50"
                  >
                    Применить к слою
                  </button>
                  <button
                    type="button"
                    onClick={handleDeletePreset}
                    disabled={disabled || !presetId}
                    className="text-xs px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900
                      text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                  >
                    {busy === 'delete-preset' ? 'Удаление…' : 'Удалить пресет'}
                  </button>
                  {selectedPreset && (
                    <span className="text-[10px] text-gray-400 flex items-center gap-1">
                      <span
                        className="w-3 h-3 rounded-sm border border-gray-300 inline-block"
                        style={{ backgroundColor: selectedPreset.color || '#111827' }}
                      />
                      {selectedPreset.color} · {selectedPreset.line_width}px · {selectedPreset.line_type}
                    </span>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-end gap-2 pt-1 border-t border-gray-100 dark:border-neutral-800">
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Название нового пресета
                  <input
                    value={presetName}
                    disabled={disabled}
                    onChange={e => setPresetName(e.target.value)}
                    placeholder="Например, Толстая синяя"
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-56"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Код
                  <input
                    value={presetCode}
                    disabled={disabled}
                    onChange={e => setPresetCode(e.target.value)}
                    placeholder="layer-style-bold-blue"
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-48"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleSavePreset}
                  disabled={disabled}
                  className="text-xs px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600
                    text-gray-700 dark:text-gray-200 hover:border-blue-400 disabled:opacity-50"
                >
                  {busy === 'save-preset' ? 'Сохранение…' : 'Сохранить вид слоя как пресет'}
                </button>
              </div>
            </section>
          </div>
        </div>
      </Modal>

      {confirmDelete && (
        <ConfirmModal
          message={`Удалить слой «${draft.name || draft.code}»? Если на него ссылаются кривые, будет предложено удалить их вместе со слоем.`}
          danger
          onConfirm={() => handleDeleteLayer(false)}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
      {inUsePrompt && (
        <ConfirmModal
          message={`Слой «${draft.name || draft.code}» используется в кривых: ${inUsePrompt.count ?? '?'} шт. Удалить слой вместе со всеми его кривыми? Действие необратимо.`}
          danger
          onConfirm={handleForceDelete}
          onCancel={() => setInUsePrompt(null)}
        />
      )}
    </>
  )
}
