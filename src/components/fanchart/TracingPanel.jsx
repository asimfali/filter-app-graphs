/* eslint-disable react/prop-types */
import { useRef, useState } from 'react'
import { dataToImagePixel, imagePixelToLayerData } from '../../pages/fanchart/chartMath'
import { CURVE_TYPE_ORDER, LAYER_LABELS } from '../../pages/fanchart/chartConfig'
import { loadImagePixels, traceCurvePoints, traceCurvePointsBatch } from '../../pages/fanchart/imageTracing'

export default function TracingPanel({
  image,
  calibration,
  traceMode,
  setTraceMode,
  anchors,
  setAnchors,
  preview,
  setPreview,
  batchMode = false,
  setBatchMode,
  batchAnchors = [],
  setBatchAnchors,
  batchPreview = [],
  setBatchPreview,
  activeCurveId,
  activeCurveLabel,
  activeLayerType = 'PRESSURE',
  onSelectLayer,
  axes,
  onApplyPoints,
  onApplyBatchPoints,
  onFinish,
}) {
  const [corridor, setCorridor] = useState(14)
  const [sensitivity, setSensitivity] = useState(0.75)
  const [maxGap, setMaxGap] = useState(80)
  const [replace, setReplace] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const cacheRef = useRef({ url: null, data: null })

  const canStart = Boolean(image && calibration)
  const completePairs = Math.floor(batchAnchors.length / 2)
  const hasIncompletePair = batchAnchors.length % 2 === 1
  const batchFoundCount = batchPreview.filter(item => item?.points?.length >= 2).length
  const canApplyBatch = batchFoundCount > 0

  const resetTraceInputs = () => {
    setAnchors?.([])
    setPreview?.(null)
    setBatchAnchors?.([])
    setBatchPreview?.([])
  }

  const loadImageData = async () => {
    if (cacheRef.current.url !== image || !cacheRef.current.data) {
      cacheRef.current = { url: image, data: await loadImagePixels(image) }
    }
    return cacheRef.current.data
  }

  const handleStartSingle = () => {
    setError(null)
    resetTraceInputs()
    setBatchMode?.(false)
    setTraceMode(true)
  }

  const handleStartBatch = () => {
    setError(null)
    resetTraceInputs()
    setBatchMode?.(true)
    setTraceMode(true)
  }

  const handleFind = async () => {
    setError(null)
    if (!calibration || !anchors || anchors.length < 2) {
      setError('Поставьте минимум две якорные точки (начало и конец)')
      return
    }
    if (!image) {
      setError('Нет подложки')
      return
    }
    setBusy(true)
    try {
      const imageData = await loadImageData()
      const anchorsPx = []
      for (const a of anchors) {
        const p = dataToImagePixel(a, calibration)
        if (!p) throw new Error('Не удалось перевести якорь в координаты изображения')
        anchorsPx.push({ x: p.px, y: p.py })
      }
      const points = traceCurvePoints(imageData, anchorsPx, calibration, {
        corridor,
        sensitivity,
        maxGap,
        tolerance: 2,
        pixelToData: axes
          ? (px, py) => imagePixelToLayerData(px, py, calibration, axes, activeLayerType)
          : undefined,
      })
      if (!points || points.length < 2) {
        setError('Не удалось построить путь по подложке')
        setPreview(null)
      } else {
        setPreview(points)
      }
    } catch (e) {
      setError(e?.message || 'Ошибка трассировки')
      setPreview(null)
    } finally {
      setBusy(false)
    }
  }

  const handleFindBatch = async () => {
    setError(null)
    if (!calibration || !batchAnchors || batchAnchors.length < 2) {
      setError('Поставьте пары точек (начало и конец) хотя бы для одной кривой')
      return
    }
    if (batchAnchors.length % 2 !== 0) {
      setError(`У кривой ${completePairs + 1} не задана конечная точка`)
      return
    }
    if (!image) {
      setError('Нет подложки')
      return
    }
    setBusy(true)
    try {
      const imageData = await loadImageData()
      const pairsPx = []
      for (let i = 0; i < batchAnchors.length; i += 2) {
        const pair = []
        for (const a of [batchAnchors[i], batchAnchors[i + 1]]) {
          const p = dataToImagePixel(a, calibration)
          if (!p) throw new Error('Не удалось перевести якорь в координаты изображения')
          pair.push({ x: p.px, y: p.py })
        }
        pairsPx.push(pair)
      }
      const results = traceCurvePointsBatch(imageData, pairsPx, calibration, {
        corridor,
        sensitivity,
        maxGap,
        tolerance: 2,
        pixelToData: axes
          ? (px, py) => imagePixelToLayerData(px, py, calibration, axes, activeLayerType)
          : undefined,
      })
      setBatchPreview?.(results)
      const failed = results.filter(item => item?.error).length
      if (failed === results.length) {
        setError('Не удалось построить пути по подложке')
      } else if (failed > 0) {
        setError(`Не найдено путей: ${failed} из ${results.length}`)
      }
    } catch (e) {
      setError(e?.message || 'Ошибка трассировки')
      setBatchPreview?.([])
    } finally {
      setBusy(false)
    }
  }

  const handleApply = () => {
    if (!preview || preview.length < 2) return
    onApplyPoints?.(preview, {
      replace,
      curveType: activeCurveId ? undefined : activeLayerType,
    })
    setAnchors?.([])
    setPreview?.(null)
    // Остаёмся в режиме трассировки: пользователь сам завершает кнопкой.
  }

  const handleApplyBatch = () => {
    if (!canApplyBatch) return
    onApplyBatchPoints?.(batchPreview, { curveType: activeLayerType })
    setError(null)
    setBatchAnchors?.([])
    setBatchPreview?.([])
    // Остаёмся в пакетном режиме: можно сразу трассировать следующий слой.
  }

  const handleFinish = () => {
    resetTraceInputs()
    setBatchMode?.(false)
    setTraceMode(false)
    onFinish?.()
  }

  if (!traceMode) {
    return (
      <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-neutral-800">
        <button
          type="button"
          onClick={handleStartSingle}
          disabled={!canStart}
          title={!canStart ? 'Сначала загрузите подложку и задайте калибровку' : 'Трассировка одной кривой по подложке'}
          className="text-xs bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Трассировка
        </button>
        <button
          type="button"
          onClick={handleStartBatch}
          disabled={!canStart}
          title={!canStart
            ? 'Сначала загрузите подложку и задайте калибровку'
            : 'Пакетная трассировка: несколько кривых одного слоя за один проход'}
          className="text-xs bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Пакетная трассировка
        </button>
        <span className="text-[11px] text-gray-400 dark:text-gray-500">
          {!canStart
            ? 'Нужна подложка с калибровкой'
            : !activeCurveId
              ? `Трассировка по подложке (создаст кривую в слое: ${LAYER_LABELS[activeLayerType] ?? activeLayerType})`
              : `Трассировка → ${activeCurveLabel || 'выбранная кривая'}`}
        </span>
      </div>
    )
  }

  if (batchMode) {
    return (
      <div className="p-2.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/60 dark:bg-amber-900/10 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
            Пакетная трассировка:
          </span>
          <span className="text-[11px] text-gray-600 dark:text-gray-400">
            кликайте попарно: начало → конец для каждой кривой
          </span>
          <span className="text-[11px] text-gray-500">
            кривых: {completePairs}{hasIncompletePair ? ' (+ нужна конечная точка)' : ''}, точек: {batchAnchors.length}
          </span>
          <label className="flex items-center gap-1 text-[11px] text-gray-500">
            слой новых кривых:
            <select
              value={activeLayerType}
              onChange={e => onSelectLayer?.(e.target.value)}
              disabled={busy}
              className="text-[11px] rounded border border-gray-200 dark:border-gray-700
                bg-white dark:bg-neutral-900 text-gray-700 dark:text-gray-200 px-1.5 py-0.5"
            >
              {CURVE_TYPE_ORDER.map(type => (
                <option key={type} value={type}>{LAYER_LABELS[type] ?? type}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1 text-[11px] text-gray-500">
            коридор
            <input
              type="range" min="4" max="40" step="1"
              value={corridor}
              onChange={e => setCorridor(parseInt(e.target.value, 10))}
              className="w-20"
            />
            <span>{corridor}px</span>
          </label>
          <label className="flex items-center gap-1 text-[11px] text-gray-500">
            чувствит.
            <input
              type="range" min="0.1" max="1" step="0.05"
              value={sensitivity}
              onChange={e => setSensitivity(parseFloat(e.target.value))}
              className="w-20"
            />
          </label>
          <label className="flex items-center gap-1 text-[11px] text-gray-500"
            title="Максимальная длина участка, который можно перешагнуть под подписью/разрывом">
            разрыв
            <input
              type="range" min="0" max="160" step="10"
              value={maxGap}
              onChange={e => setMaxGap(parseInt(e.target.value, 10))}
              className="w-20"
            />
            <span>{maxGap}px</span>
          </label>
          <button
            type="button"
            onClick={handleFindBatch}
            disabled={busy || batchAnchors.length < 2 || hasIncompletePair}
            title={hasIncompletePair ? 'Для последней кривой не задана конечная точка' : 'Найти пути для всех пар'}
            className="text-xs bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg disabled:opacity-50"
          >
            {busy ? 'Поиск…' : 'Найти путь'}
          </button>
          <button
            type="button"
            onClick={() => { setBatchAnchors?.([]); setBatchPreview?.([]) }}
            className="text-xs text-gray-500 hover:text-gray-700 px-2 py-1.5"
          >
            Отменить ввод
          </button>
          <button
            type="button"
            onClick={handleApplyBatch}
            disabled={!canApplyBatch}
            title={`Создать новые кривые в слое: ${LAYER_LABELS[activeLayerType] ?? activeLayerType}`}
            className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg disabled:opacity-50"
          >
            Применить{canApplyBatch ? ` (${batchFoundCount})` : ''}
          </button>
          <button
            type="button"
            onClick={handleFinish}
            className="text-xs px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600
              text-gray-600 dark:text-gray-300 hover:border-amber-500 hover:text-amber-700
              dark:hover:text-amber-300 transition-colors"
            title="Завершить трассировку и выйти из режима"
          >
            Завершить
          </button>
        </div>
        {batchPreview.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
            {batchPreview.map((item, i) => (
              <span
                key={`batch-preview-${i}`}
                className={item?.error ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}
              >
                Кривая {i + 1}: {item?.error || `${item?.points?.length ?? 0} т.`}
              </span>
            ))}
          </div>
        )}
        {error && <div className="text-[11px] text-red-600">{error}</div>}
      </div>
    )
  }

  return (
    <div className="p-2.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/60 dark:bg-amber-900/10 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-amber-700 dark:text-amber-300">Трассировка:</span>
        <span className="text-[11px] text-gray-600 dark:text-gray-400">
          кликайте по подложке, ставя якоря (начало → промежуточные → конец)
        </span>
        <span className="text-[11px] text-gray-500">якорей: {anchors.length}</span>
        {activeCurveId && (
          <span className="text-[11px] text-gray-600 dark:text-gray-300">
            кривая: <span className="font-medium">{activeCurveLabel || '(без метки)'}</span>
          </span>
        )}
        {!activeCurveId && (
          <label className="flex items-center gap-1 text-[11px] text-gray-500">
            слой новой кривой:
            <select
              value={activeLayerType}
              onChange={e => onSelectLayer?.(e.target.value)}
              className="text-[11px] rounded border border-gray-200 dark:border-gray-700
                bg-white dark:bg-neutral-900 text-gray-700 dark:text-gray-200 px-1.5 py-0.5"
            >
              {CURVE_TYPE_ORDER.map(type => (
                <option key={type} value={type}>{LAYER_LABELS[type] ?? type}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1 text-[11px] text-gray-500">
          коридор
          <input
            type="range" min="4" max="40" step="1"
            value={corridor}
            onChange={e => setCorridor(parseInt(e.target.value, 10))}
            className="w-20"
          />
          <span>{corridor}px</span>
        </label>
        <label className="flex items-center gap-1 text-[11px] text-gray-500">
          чувствит.
          <input
            type="range" min="0.1" max="1" step="0.05"
            value={sensitivity}
            onChange={e => setSensitivity(parseFloat(e.target.value))}
            className="w-20"
          />
        </label>
        <label className="flex items-center gap-1 text-[11px] text-gray-500"
          title="Максимальная длина участка, который можно перешагнуть под подписью/разрывом">
          разрыв
          <input
            type="range" min="0" max="160" step="10"
            value={maxGap}
            onChange={e => setMaxGap(parseInt(e.target.value, 10))}
            className="w-20"
          />
          <span>{maxGap}px</span>
        </label>
        <label className="flex items-center gap-1 text-[11px] text-gray-500">
          <input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} />
          заменить точки кривой
        </label>
        <button
          type="button"
          onClick={handleFind}
          disabled={busy || anchors.length < 2}
          className="text-xs bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg disabled:opacity-50"
        >
          {busy ? 'Поиск…' : 'Найти путь'}
        </button>
        <button
          type="button"
          onClick={() => { setAnchors?.([]); setPreview?.(null) }}
          className="text-xs text-gray-500 hover:text-gray-700 px-2 py-1.5"
        >
          Отменить ввод
        </button>
        <button
          type="button"
          onClick={handleApply}
          disabled={!preview || preview.length < 2}
          title={!activeCurveId
            ? 'Создать новую кривую в активном слое и применить трассировку'
            : 'Применить трассировку к выбранной кривой'}
          className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg disabled:opacity-50"
        >
          {!activeCurveId
            ? `Применить (создать: ${LAYER_LABELS[activeLayerType] ?? activeLayerType})`
            : 'Применить'}
          {preview?.length ? ` (${preview.length} т.)` : ''}
        </button>
        <button
          type="button"
          onClick={handleFinish}
          className="text-xs px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600
            text-gray-600 dark:text-gray-300 hover:border-amber-500 hover:text-amber-700
            dark:hover:text-amber-300 transition-colors"
          title="Завершить трассировку и выйти из режима"
        >
          Завершить
        </button>
      </div>
      {error && <div className="text-[11px] text-red-600">{error}</div>}
    </div>
  )
}
