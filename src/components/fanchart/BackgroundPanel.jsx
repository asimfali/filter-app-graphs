/* eslint-disable react/prop-types */
import { useRef, useState } from 'react'
import CalibrationModal from './CalibrationModal'

export default function BackgroundPanel({
  image,
  calibration,
  uploading,
  show,
  setShow,
  opacity,
  setOpacity,
  axes,
  onUpload,
  onDelete,
  onCalibrationApply,
}) {
  const fileRef = useRef(null)
  const [showCalibration, setShowCalibration] = useState(false)
  const [error, setError] = useState(null)

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type || !file.type.startsWith('image/')) {
      setError('Нужен файл изображения (PNG/JPEG)')
      return
    }
    if (image && typeof window !== 'undefined' && window.confirm) {
      const ok = window.confirm('Заменить подложку? Калибровка будет сброшена.')
      if (!ok) return
    }
    setError(null)
    const res = await onUpload(file)
    if (res && res.ok === false) setError('Не удалось загрузить подложку')
  }

  const handleDelete = async () => {
    if (typeof window !== 'undefined' && window.confirm) {
      const ok = window.confirm('Удалить подложку графика?')
      if (!ok) return
    }
    await onDelete()
    setShowCalibration(false)
  }

  return (
    <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-neutral-800">
      <span className="text-xs text-gray-500 dark:text-gray-400 shrink-0">Подложка:</span>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleFileChange}
        className="hidden"
      />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={uploading}
        className="text-xs bg-neutral-700 hover:bg-neutral-600 text-white px-3 py-1.5 rounded-lg disabled:opacity-50"
      >
        {uploading ? 'Загрузка…' : image ? 'Заменить PNG' : 'Загрузить PNG'}
      </button>
      {image && (
        <>
          <label className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
            <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} />
            показывать
          </label>
          <label className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
            прозр.
            <input
              type="range" min="0.1" max="1" step="0.05"
              value={opacity}
              onChange={e => setOpacity(parseFloat(e.target.value))}
              className="w-16"
            />
          </label>
          <button
            type="button"
            onClick={() => setShowCalibration(true)}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors
              ${calibration
                ? 'border-blue-400 text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/20'
                : 'border-amber-400 text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20'}`}
          >
            {calibration ? 'Калибровка ✓' : 'Калибровать'}
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="text-xs text-red-500 hover:text-red-700 px-2 py-1.5"
          >
            Удалить
          </button>
        </>
      )}
      {error && <span className="text-xs text-red-600">{error}</span>}
      {showCalibration && image && (
        <CalibrationModal
          imageUrl={image}
          calibration={calibration}
          axes={axes}
          onApply={onCalibrationApply}
          onClose={() => setShowCalibration(false)}
        />
      )}
    </div>
  )
}