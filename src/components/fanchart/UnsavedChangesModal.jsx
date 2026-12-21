/* eslint-disable react/prop-types */
import { useEffect } from 'react'

// Модальное окно при выходе из редактора/переходе на другой график,
// если есть несохранённые изменения.
export default function UnsavedChangesModal({
  message = 'Сохранить изменения?',
  saving = false,
  onSave,
  onLeave,
  onCancel,
}) {
  useEffect(() => {
    if (!onCancel) return undefined
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !saving) onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel, saving])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={(e) => {
        e.stopPropagation()
        if (!saving) onCancel?.()
      }}
    >
      <div
        className="bg-white dark:bg-neutral-900 rounded-xl shadow-xl
          border border-gray-200 dark:border-gray-700 w-full max-w-sm p-6 space-y-4"
        onClick={e => e.stopPropagation()}
      >
        <p className="text-sm text-gray-700 dark:text-gray-300">{message}</p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onLeave}
            disabled={saving}
            className="px-4 py-2 text-sm rounded-lg border
              border-gray-200 dark:border-gray-700
              text-gray-600 dark:text-gray-400
              hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-50"
          >
            Оставить
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="px-4 py-2 text-sm rounded-lg text-white transition-colors
              bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Сохранение...' : 'Сохранить'}
          </button>
        </div>
      </div>
    </div>
  )
}
