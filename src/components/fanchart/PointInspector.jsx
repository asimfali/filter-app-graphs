/* eslint-disable react/prop-types */
import { useEffect, useState } from 'react'

export default function PointInspector({
  point, pointIndex, curveLabel, onUpdate, onDelete, onClose,
}) {
  const [x, setX] = useState(String(point?.x ?? ''))
  const [y, setY] = useState(String(point?.y ?? ''))

  useEffect(() => {
    setX(String(point?.x ?? ''))
    setY(String(point?.y ?? ''))
  }, [point?.x, point?.y, pointIndex])

  if (!point) return null

  const commit = (field, raw) => {
    const value = parseFloat(String(raw).replace(',', '.'))
    if (!Number.isFinite(value)) {
      if (field === 'x') setX(String(point.x))
      else setY(String(point.y))
      return
    }
    onUpdate?.({ [field]: value })
  }

  return (
    <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-900/10">
      <span className="text-xs text-gray-600 dark:text-gray-300">
        Точка #{pointIndex + 1}{curveLabel ? ` · ${curveLabel}` : ''}:
      </span>
      <label className="flex items-center gap-1 text-xs text-gray-500">
        x
        <input
          value={x}
          onChange={e => setX(e.target.value)}
          onBlur={() => commit('x', x)}
          onKeyDown={e => { if (e.key === 'Enter') { commit('x', x); e.currentTarget.blur() } }}
          className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24"
        />
      </label>
      <label className="flex items-center gap-1 text-xs text-gray-500">
        y
        <input
          value={y}
          onChange={e => setY(e.target.value)}
          onBlur={() => commit('y', y)}
          onKeyDown={e => { if (e.key === 'Enter') { commit('y', y); e.currentTarget.blur() } }}
          className="text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1 w-24"
        />
      </label>
      <button
        type="button"
        onClick={onDelete}
        title="Удалить выбранную точку (клавиша Del)"
        className="text-xs text-red-500 hover:text-red-700 px-2 py-1 rounded border border-red-200 dark:border-red-800"
      >
        Удалить точку <span className="opacity-60">(Del)</span>
      </button>
      <button
        type="button"
        onClick={onClose}
        className="text-xs text-gray-400 hover:text-gray-600 px-2 py-1"
      >
        Снять выделение
      </button>
    </div>
  )
}