/* eslint-disable react/prop-types */
import { useEffect, useMemo, useState } from 'react'
import Modal from '../common/Modal'
import ConfirmModal from '../common/ConfirmModal'
import { selectionApi } from '../../api/selection'
import { purposeDefinitionsFromApi } from '../../pages/fanchart/purposeRegistry'

function makeNewDraft(purposes) {
  const maxSort = purposes.reduce((max, p) => Math.max(max, Number(p.sort_order) || 0), -1)
  return {
    id: null,
    code: '',
    name: '',
    description: '',
    sort_order: maxSort + 1,
  }
}

function purposeToDraft(purpose) {
  const d = makeNewDraft([])
  return {
    ...d,
    ...purpose,
    id: purpose.id ?? null,
    code: purpose.code || '',
    name: purpose.name || '',
    description: purpose.description || '',
    sort_order: purpose.sort_order ?? 0,
  }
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

export default function PurposeEditorModal({ editor, canWrite = false, onClose }) {
  const purposes = useMemo(
    () => purposeDefinitionsFromApi(editor.stylePurposes || []),
    [editor.stylePurposes],
  )
  const [selectedId, setSelectedId] = useState(() => {
    if (!purposes.length) return null
    return purposes[0].id != null ? String(purposes[0].id) : `code:${purposes[0].code}`
  })
  const selectedPurpose = useMemo(() => {
    if (selectedId == null) return null
    return purposes.find(p => (
      (p.id != null && String(p.id) === String(selectedId))
      || `code:${p.code}` === selectedId
      || String(p.code) === String(selectedId)
    )) || null
  }, [purposes, selectedId])
  const [draft, setDraft] = useState(() => (
    selectedPurpose ? purposeToDraft(selectedPurpose) : makeNewDraft(purposes)
  ))
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [inUsePrompt, setInUsePrompt] = useState(null)

  useEffect(() => {
    if (!dirty) {
      setDraft(selectedPurpose ? purposeToDraft(selectedPurpose) : makeNewDraft(purposes))
    }
  }, [selectedPurpose, dirty, purposes])

  const selectPurpose = (purpose) => {
    const key = purpose?.id != null ? String(purpose.id) : `code:${purpose?.code}`
    setSelectedId(key)
    setDirty(false)
    setError('')
    setStatus('')
    setDraft(purpose ? purposeToDraft(purpose) : makeNewDraft(purposes))
  }

  const handleNew = () => {
    setSelectedId(null)
    setDraft(makeNewDraft(purposes))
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
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .replace(/_{2,}/g, '_')
    patch('code', clean)
  }

  const handleSave = async () => {
    if (!canWrite) return
    const isNew = draft.id == null
    if (isNew && !String(draft.code || '').trim()) {
      setError('Укажите код назначения (например print)')
      return
    }
    if (!String(draft.name || '').trim()) {
      setError('Укажите название назначения')
      return
    }
    setBusy('save')
    setError('')
    setStatus('')
    try {
      const payload = {
        name: String(draft.name).trim(),
        description: String(draft.description || ''),
        sort_order: Number(draft.sort_order) || 0,
      }
      if (isNew) payload.code = String(draft.code).trim()
      const res = isNew
        ? await selectionApi.fanChartStylePurposeCreate(payload)
        : await selectionApi.fanChartStylePurposeUpdate(draft.id, payload)
      if (!res?.ok || res.data?.success === false) {
        setError(apiErrorMessage(res?.data, 'Не удалось сохранить назначение'))
        return
      }
      const saved = res.data?.data ?? res.data
      await editor.reloadStylePurposes()
      if (saved?.id != null) setSelectedId(String(saved.id))
      setDirty(false)
      setStatus('Назначение сохранено')
    } catch (e) {
      setError(e?.message || 'Не удалось сохранить назначение')
    } finally {
      setBusy(null)
    }
  }

  const handleDelete = async (force = false) => {
    setConfirmDelete(false)
    if (!canWrite || draft.id == null) return
    setBusy('delete')
    setError('')
    setStatus('')
    try {
      const res = await selectionApi.fanChartStylePurposeDelete(draft.id, { force })
      if (!res?.ok) {
        const code = res?.data?.error?.code
        if (code === 'PURPOSE_IN_USE' && !force) {
          setInUsePrompt({
            presets: res.data?.error?.presets ?? 0,
            links: res.data?.error?.links ?? 0,
          })
        } else {
          setError(apiErrorMessage(res?.data, 'Не удалось удалить назначение'))
        }
        return
      }
      const deletedCode = draft.code
      await editor.reloadStylePurposes()
      if (typeof editor.reloadStylePresets === 'function') {
        await editor.reloadStylePresets()
      }
      if (deletedCode && typeof editor.setSelectedChart === 'function') {
        editor.setSelectedChart(prev => {
          if (!prev?.style_links || !(deletedCode in prev.style_links)) return prev
          const nextLinks = { ...prev.style_links }
          delete nextLinks[deletedCode]
          return { ...prev, style_links: nextLinks }
        })
      }
      setDirty(false)
      setSelectedId(null)
      const payload = res.data?.data ?? res.data
      if (force && payload && typeof payload === 'object') {
        setStatus(
          `Назначение удалено: переназначено стилей ${payload.reassigned_presets ?? 0}, снято привязок ${payload.deleted_links ?? 0}`,
        )
      } else {
        setStatus('Назначение удалено')
      }
    } catch (e) {
      setError(e?.message || 'Не удалось удалить назначение')
    } finally {
      setBusy(null)
    }
  }

  const disabled = !canWrite || Boolean(busy)
  const isExisting = draft.id != null

  return (
    <>
      <Modal
        title="Назначения стилей"
        subtitle="Справочник назначений (редактор, печать, каталог, сайт и пользовательские)"
        onClose={onClose}
        maxWidth="2xl"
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
                + Новое назначение
              </button>
              {isExisting && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={disabled}
                  className="text-xs px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900
                    text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                >
                  Удалить назначение
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              {status && <span className="text-[11px] text-emerald-600">{status}</span>}
              {error && <span className="text-[11px] text-red-600 max-w-xs">{error}</span>}
              {!canWrite && (
                <span className="text-[11px] text-amber-600">Только просмотр</span>
              )}
              <button
                type="button"
                onClick={handleSave}
                disabled={disabled || !dirty}
                className="text-xs px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
              >
                {busy === 'save' ? 'Сохранение…' : 'Сохранить назначение'}
              </button>
            </div>
          </div>
        )}
      >
        <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-4">
          <aside className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Назначения ({purposes.length})
            </div>
            <div className="space-y-1 max-h-[45vh] overflow-y-auto pr-1">
              {purposes.map(purpose => {
                const key = purpose.id != null ? String(purpose.id) : `code:${purpose.code}`
                const active = selectedId != null && key === String(selectedId)
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => selectPurpose(purpose)}
                    className={`w-full text-left px-3 py-2 rounded-lg border transition-colors
                      ${active
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                        : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-900 text-gray-700 dark:text-gray-300 hover:border-blue-300'}`}
                  >
                    <div className="text-xs font-medium truncate">{purpose.name}</div>
                    <div className="text-[10px] text-gray-400 truncate">{purpose.code}</div>
                  </button>
                )
              })}
            </div>
            {!isExisting && (
              <div className="text-[10px] text-blue-600">Новое назначение (не сохранено)</div>
            )}
          </aside>

          <div className="space-y-3 min-w-0">
            <section className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Назначение
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Код (slug, неизменяемый)
                  <input
                    value={draft.code}
                    disabled={disabled || isExisting}
                    onChange={e => patchNewCode(e.target.value)}
                    placeholder="presentation"
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1
                      disabled:opacity-60 font-mono"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400 md:col-span-2">
                  Название
                  <input
                    value={draft.name}
                    disabled={disabled}
                    onChange={e => patch('name', e.target.value)}
                    placeholder="Например, Презентация"
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                  Порядок (sort_order)
                  <input
                    type="number"
                    value={draft.sort_order ?? 0}
                    disabled={disabled}
                    onChange={e => patch('sort_order', Number(e.target.value) || 0)}
                    className="text-xs rounded border border-gray-200 dark:border-gray-700
                      bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[11px] text-gray-500 dark:text-gray-400 md:col-span-3">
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
              <div className="text-[10px] text-gray-400">
                Служебные коды <code>editor</code>, <code>print</code>, <code>site</code> фронт использует
                для экрана, экспорта и сайта; их можно переименовать, а при удалении стили упадут
                на «Универсальный»/базу графика.
              </div>
            </section>
          </div>
        </div>
      </Modal>

      {confirmDelete && (
        <ConfirmModal
          message={`Удалить назначение «${draft.name || draft.code}»? Если оно используется, будет предложено переназначить стили на «Универсальный» и снять привязки.`}
          danger
          onConfirm={() => handleDelete(false)}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
      {inUsePrompt && (
        <ConfirmModal
          message={`Назначение используется: стилей ${inUsePrompt.presets}, привязок графиков ${inUsePrompt.links}. Удалить назначение, переназначить стили на «Универсальный» и снять привязки этого назначения?`}
          danger
          onConfirm={() => {
            setInUsePrompt(null)
            handleDelete(true)
          }}
          onCancel={() => setInUsePrompt(null)}
        />
      )}
    </>
  )
}
