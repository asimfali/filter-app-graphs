/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from 'react'
import Modal from '../common/Modal'

export default function CurveNameModal({
  title = 'Имя скопированной кривой',
  initialName = '',
  placeholder = 'n=2750 об/мин',
  onSave,
  onClose,
}) {
  const [name, setName] = useState(initialName)
  const inputRef = useRef(null)

  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.focus()
    input.select()
  }, [])

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onClose?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const handleSave = () => {
    const trimmed = name.trim()
    if (!trimmed) return
    onSave?.(trimmed)
    onClose?.()
  }

  return (
    <Modal title={title} onClose={onClose} maxWidth="sm">
      <div className="space-y-4">
        <div className="space-y-1">
          <label className="text-xs text-gray-500 dark:text-gray-400">
            Метка кривой
          </label>
          <input
            ref={inputRef}
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleSave()
              }
            }}
            placeholder={placeholder}
            className="w-full text-sm rounded-lg border border-gray-200 dark:border-gray-700
                       bg-white dark:bg-neutral-800 text-gray-900 dark:text-white
                       px-3 py-2 focus:outline-none focus:border-blue-500"
          />
        </div>
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 text-sm border border-gray-200 dark:border-gray-700
                       text-gray-600 dark:text-gray-400 px-4 py-2 rounded-lg
                       hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
          >
            Оставить как есть
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!name.trim()}
            className="flex-1 text-sm bg-blue-600 hover:bg-blue-700 text-white
                       px-4 py-2 rounded-lg disabled:opacity-50 transition-colors"
          >
            Сохранить
          </button>
        </div>
      </div>
    </Modal>
  )
}
