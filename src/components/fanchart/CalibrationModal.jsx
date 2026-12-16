/* eslint-disable react/prop-types */
import { useEffect, useMemo, useRef, useState } from 'react'
import Modal from '../common/Modal'
import {
  createDefaultCalibration,
  normalizeCalibration,
} from '../../pages/fanchart/chartConfig'
import {
  dataToPixel,
  generateTicks,
  pixelToData,
} from '../../pages/fanchart/chartMath'
import {
  findNearestHorizontalLine,
  findNearestVerticalLine,
  loadImagePixels,
} from '../../pages/fanchart/imageTracing'

function ValueChip({ color, label, value }) {
  const cls = color === 'green'
    ? 'border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 dark:text-emerald-300 dark:border-emerald-700'
    : 'border-blue-300 text-blue-700 bg-blue-50 dark:bg-blue-900/20 dark:text-blue-300 dark:border-blue-700'
  return (
    <span className={`px-1.5 py-0.5 rounded border text-[11px] tabular-nums ${cls}`}>
      {label} = {value}
    </span>
  )
}

function NumericField({ label, value, onChange }) {
  const [text, setText] = useState(String(value ?? ''))
  useEffect(() => { setText(String(value ?? '')) }, [value])
  const commit = (raw) => {
    const n = parseFloat(String(raw).replace(',', '.'))
    if (Number.isFinite(n)) onChange(n)
  }
  return (
    <label className="flex flex-col gap-1 text-[11px] text-gray-500">
      {label}
      <input
        type="number"
        value={text}
        onChange={e => { setText(e.target.value); commit(e.target.value) }}
        onBlur={() => {
          const n = parseFloat(String(text).replace(',', '.'))
          if (!Number.isFinite(n)) setText(String(value ?? ''))
        }}
        className="text-xs rounded border border-gray-200 dark:border-gray-700
          bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5 w-28"
      />
    </label>
  )
}

function withDerivedRefs(cal) {
  if (!cal) return cal
  const plot = cal.plot_px
  return {
    ...cal,
    x: {
      ...cal.x,
      refs: [
        { px: plot.left, value: cal.x.lower_value },
        { px: cal.x.next_px, value: cal.x.next_value },
      ],
    },
    y: {
      ...cal.y,
      refs: [
        { px: cal.y.next_px, value: cal.y.next_value },
        { px: plot.bottom, value: cal.y.lower_value },
      ],
    },
  }
}

function fmt(value) {
  if (!Number.isFinite(value)) return '—'
  return String(parseFloat(value.toPrecision(6)))
}

export default function CalibrationModal({ imageUrl, calibration, axes, onApply, onClose }) {
  const [cal, setCal] = useState(() => withDerivedRefs(normalizeCalibration(calibration)))
  const [dims, setDims] = useState({
    w: calibration?.image_width || 0,
    h: calibration?.image_height || 0,
  })
  const [error, setError] = useState(null)
  const [snapEnabled, setSnapEnabled] = useState(true)
  const [imagePixels, setImagePixels] = useState(null)
  const [pixelsLoading, setPixelsLoading] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [baseSize, setBaseSize] = useState({ w: 0, h: 0 })
  const viewportRef = useRef(null)
  const pendingScrollRef = useRef(null)
  const wheelHandlerRef = useRef(null)

  useEffect(() => {
    if (calibration) setCal(withDerivedRefs(normalizeCalibration(calibration)))
  }, [calibration])

  useEffect(() => {
    if (!imageUrl) return undefined
    let cancelled = false
    setPixelsLoading(true)
    loadImagePixels(imageUrl)
      .then(data => { if (!cancelled) setImagePixels(data) })
      .catch(() => { if (!cancelled) setImagePixels(null) })
      .finally(() => { if (!cancelled) setPixelsLoading(false) })
    return () => { cancelled = true }
  }, [imageUrl])

  const naturalW = dims.w || cal?.image_width || 0
  const naturalH = dims.h || cal?.image_height || 0

  useEffect(() => {
    if (!(naturalW > 0 && naturalH > 0)) return
    const vp = viewportRef.current
    const vw = Math.max(280, (vp?.clientWidth || 900) - 32)
    const vh = Math.max(260, Math.min(1000, window.innerHeight * 0.68))
    const fit = Math.min(vw / naturalW, vh / naturalH, 1)
    setBaseSize({ w: naturalW * fit, h: naturalH * fit })
    setZoom(1)
    if (vp) { vp.scrollLeft = 0; vp.scrollTop = 0 }
  }, [naturalW, naturalH])

  const applyZoom = (nextZoom, anchorClientX, anchorClientY) => {
    const clamped = Math.max(1, Math.min(10, nextZoom))
    const vp = viewportRef.current
    if (!vp) { setZoom(clamped); return }
    if (Math.abs(clamped - zoom) < 0.001) return
    const rect = vp.getBoundingClientRect()
    const ax = anchorClientX ?? (rect.left + vp.clientWidth / 2)
    const ay = anchorClientY ?? (rect.top + vp.clientHeight / 2)
    const contentX = vp.scrollLeft + (ax - rect.left)
    const contentY = vp.scrollTop + (ay - rect.top)
    const ratio = clamped / zoom
    pendingScrollRef.current = {
      left: contentX * ratio - (ax - rect.left),
      top: contentY * ratio - (ay - rect.top),
    }
    setZoom(clamped)
  }

  useEffect(() => {
    const vp = viewportRef.current
    const pending = pendingScrollRef.current
    if (vp && pending) {
      vp.scrollLeft = Math.max(0, pending.left)
      vp.scrollTop = Math.max(0, pending.top)
      pendingScrollRef.current = null
    }
  }, [zoom])

  wheelHandlerRef.current = (e) => {
    if (!viewportRef.current) return
    if (e.cancelable) e.preventDefault()
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
    applyZoom(zoom * factor, e.clientX, e.clientY)
  }

  const hasCal = Boolean(cal)
  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return undefined
    const listener = (e) => wheelHandlerRef.current?.(e)
    vp.addEventListener('wheel', listener, { passive: false })
    return () => vp.removeEventListener('wheel', listener)
  }, [hasCal])

  const handleViewportMouseDown = (e) => {
    if (e.button !== 1) return
    e.preventDefault()
    const vp = viewportRef.current
    if (!vp) return
    let lastX = e.clientX
    let lastY = e.clientY
    const onMove = (ev) => {
      vp.scrollLeft -= ev.clientX - lastX
      vp.scrollTop -= ev.clientY - lastY
      lastX = ev.clientX
      lastY = ev.clientY
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const resetZoom = () => {
    setZoom(1)
    const vp = viewportRef.current
    if (vp) { vp.scrollLeft = 0; vp.scrollTop = 0 }
  }

  const handleImageLoad = (e) => {
    const w = e.currentTarget.naturalWidth
    const h = e.currentTarget.naturalHeight
    if (w > 0 && h > 0) {
      setDims({ w, h })
      if (!cal) {
        const def = createDefaultCalibration(w, h, axes)
        if (def) setCal(withDerivedRefs(def))
      } else if (cal.image_width !== w || cal.image_height !== h) {
        setCal(prev => prev ? withDerivedRefs({ ...prev, image_width: w, image_height: h }) : prev)
      }
    }
  }

  const computed = useMemo(() => {
    if (!cal) return { xMax: null, yMax: null, xStep: null, yStep: null }
    const xMax = pixelToData(cal.plot_px.right, cal.x)
    const yMax = pixelToData(cal.plot_px.top, cal.y)
    const stepOf = (axis) => {
      const { lower_value: low, next_value: next, scale_type: st } = axis
      if (st === 'log' && low > 0 && next > 0) return next / low
      return next - low
    }
    return {
      xMax,
      yMax,
      xStep: stepOf(cal.x),
      yStep: stepOf(cal.y),
    }
  }, [cal])

  const previewTicks = useMemo(() => {
    if (!cal || !computed.xMax || !computed.yMax) return { x: [], y: [] }
    if (!(computed.xMax > cal.x.lower_value && computed.yMax > cal.y.lower_value)) {
      return { x: [], y: [] }
    }
    const xTicks = generateTicks(cal.x.lower_value, computed.xMax, cal.x.scale_type, 10)
    const yTicks = generateTicks(cal.y.lower_value, computed.yMax, cal.y.scale_type, 8)
    return {
      x: xTicks.map(v => ({ v, px: dataToPixel(v, cal.x) }))
        .filter(t => t.px != null && t.px >= cal.plot_px.left && t.px <= cal.plot_px.right),
      y: yTicks.map(v => ({ v, px: dataToPixel(v, cal.y) }))
        .filter(t => t.px != null && t.px >= cal.plot_px.top && t.px <= cal.plot_px.bottom),
    }
  }, [cal, computed])

  const gridWarnings = useMemo(() => {
    if (!cal || !imagePixels || !(naturalW > 0 && naturalH > 0)) return []
    const warnings = []
    const tol = Math.max(2.5, Math.max(naturalW, naturalH) / 300)
    const sx = findNearestVerticalLine(imagePixels, cal.x.next_px, naturalW, naturalH)
    if (sx == null || Math.abs(sx - cal.x.next_px) > tol) {
      warnings.push(
        sx == null
          ? 'Средняя линия X не попала на линию сетки — привязка не сработала.'
          : `Средняя линия X не совпадает с линией сетки (~${Math.round(Math.abs(sx - cal.x.next_px))} px).`,
      )
    }
    const sy = findNearestHorizontalLine(imagePixels, cal.y.next_px, naturalW, naturalH)
    if (sy == null || Math.abs(sy - cal.y.next_px) > tol) {
      warnings.push(
        sy == null
          ? 'Средняя линия Y не попала на линию сетки — привязка не сработала.'
          : `Средняя линия Y не совпадает с линией сетки (~${Math.round(Math.abs(sy - cal.y.next_px))} px).`,
      )
    }
    return warnings
  }, [cal, imagePixels, naturalW, naturalH])

  const setCalWithRefs = (updater) => {
    setCal(prev => (prev ? withDerivedRefs(updater(prev)) : prev))
  }

  const setAxisValue = (axis, field, value) => {
    setCalWithRefs(prev => ({
      ...prev,
      [axis]: { ...prev[axis], [field]: value },
    }))
  }

  const setScaleType = (axis, scaleType) => {
    setCalWithRefs(prev => ({
      ...prev,
      [axis]: { ...prev[axis], scale_type: scaleType },
    }))
  }

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v))

  const updateXLine = (kind, px) => {
    setCalWithRefs(prev => {
      const plot = { ...prev.plot_px }
      const x = { ...prev.x }
      if (kind === 'x-left') {
        plot.left = clamp(px, 0, plot.right - 2)
        x.next_px = clamp(x.next_px, plot.left + 2, plot.right - 2)
      } else if (kind === 'x-right') {
        plot.right = clamp(px, plot.left + 2, naturalW)
        x.next_px = clamp(x.next_px, plot.left + 2, plot.right - 2)
      } else if (kind === 'x-next') {
        x.next_px = clamp(px, plot.left + 2, plot.right - 2)
      }
      return { ...prev, plot_px: plot, x }
    })
  }

  const updateYLine = (kind, py) => {
    setCalWithRefs(prev => {
      const plot = { ...prev.plot_px }
      const y = { ...prev.y }
      if (kind === 'y-bottom') {
        plot.bottom = clamp(py, plot.top + 2, naturalH)
        y.next_px = clamp(y.next_px, plot.top + 2, plot.bottom - 2)
      } else if (kind === 'y-top') {
        plot.top = clamp(py, 0, plot.bottom - 2)
        y.next_px = clamp(y.next_px, plot.top + 2, plot.bottom - 2)
      } else if (kind === 'y-next') {
        y.next_px = clamp(py, plot.top + 2, plot.bottom - 2)
      }
      return { ...prev, plot_px: plot, y }
    })
  }

  const beginDrag = (kind, e) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const svg = e.currentTarget.ownerSVGElement
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const onMouseMove = (ev) => {
      const nx = ((ev.clientX - rect.left) / rect.width) * naturalW
      const ny = ((ev.clientY - rect.top) / rect.height) * naturalH
      if (kind.startsWith('x')) {
        let px = clamp(nx, 0, naturalW)
        if (snapEnabled && !ev.altKey && imagePixels && naturalW > 0 && naturalH > 0) {
          const snapped = findNearestVerticalLine(imagePixels, px, naturalW, naturalH)
          if (snapped != null) px = clamp(snapped, 0, naturalW)
        }
        updateXLine(kind, px)
      } else {
        let py = clamp(ny, 0, naturalH)
        if (snapEnabled && !ev.altKey && imagePixels && naturalW > 0 && naturalH > 0) {
          const snapped = findNearestHorizontalLine(imagePixels, py, naturalW, naturalH)
          if (snapped != null) py = clamp(snapped, 0, naturalH)
        }
        updateYLine(kind, py)
      }
    }
    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
  }

  const resetCalibration = () => {
    if (naturalW > 0 && naturalH > 0) {
      const def = createDefaultCalibration(naturalW, naturalH, axes)
      if (def) setCal(withDerivedRefs(def))
    }
  }

  const handleApply = () => {
    setError(null)
    if (!cal) { setError('Подложка ещё не загружена или нет данных для калибровки'); return }
    if (!(naturalW > 0 && naturalH > 0)) { setError('Не удалось определить размер изображения'); return }
    const candidate = withDerivedRefs({
      ...cal,
      version: 2,
      image_width: naturalW,
      image_height: naturalH,
    })
    const normalized = normalizeCalibration(candidate)
    if (!normalized) {
      setError(
        'Проверьте калибровку: линии внутри габаритов, значение шага больше нижней границы, '
        + 'а для логарифмической шкалы — положительные.',
      )
      return
    }
    onApply(normalized)
    onClose()
  }

  const strokeW = Math.max(1, naturalW / 800)
  const lineHitWidth = Math.max(18, Math.max(naturalW, naturalH) / 45)
  const dispW = baseSize.w * zoom
  const dispH = baseSize.h * zoom

  const zoomToolbar = (
    <div className="flex items-center gap-2 flex-wrap text-xs text-gray-500 dark:text-gray-400">
      <button
        type="button"
        onClick={() => applyZoom(zoom / 1.25)}
        className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-gray-700 dark:text-gray-300"
        title="Уменьшить"
      >−</button>
      <span className="w-12 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
      <button
        type="button"
        onClick={() => applyZoom(zoom * 1.25)}
        className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-gray-700 dark:text-gray-300"
        title="Приблизить"
      >+</button>
      <button
        type="button"
        onClick={resetZoom}
        className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-gray-700 dark:text-gray-300"
        title="Сбросить масштаб"
      >Сброс</button>
      <span className="text-[11px] text-gray-400">
        колесо мыши — масштаб, средняя кнопка — сдвиг, Alt — без привязки
      </span>
    </div>
  )

  if (!cal) {
    return (
      <Modal title="Калибровка подложки" onClose={onClose} fullscreen scrollBody>
        <div className="space-y-2">
          {zoomToolbar}
          <div
            ref={viewportRef}
            className="overflow-auto border border-gray-200 dark:border-gray-700 rounded bg-neutral-50 dark:bg-neutral-900"
            style={{ maxHeight: '66vh' }}
            onMouseDown={handleViewportMouseDown}
          >
            <div className="flex items-start justify-center p-4" style={{ minWidth: dispW + 32 }}>
              <img
                src={imageUrl}
                alt="Подложка графика"
                onLoad={handleImageLoad}
                className="block select-none"
                draggable={false}
                style={{ width: dispW || undefined, height: dispH || 'auto' }}
              />
            </div>
          </div>
        </div>
      </Modal>
    )
  }

  const xLines = [
    { kind: 'x-left', px: cal.plot_px.left, opacity: 0.55, isStep: false },
    { kind: 'x-next', px: cal.x.next_px, opacity: 1, isStep: true },
    { kind: 'x-right', px: cal.plot_px.right, opacity: 0.55, isStep: false },
  ]

  const yLines = [
    { kind: 'y-bottom', px: cal.plot_px.bottom, opacity: 0.55, isStep: false },
    { kind: 'y-next', px: cal.y.next_px, opacity: 1, isStep: true },
    { kind: 'y-top', px: cal.plot_px.top, opacity: 0.55, isStep: false },
  ]

  return (
    <Modal title="Калибровка подложки" onClose={onClose} fullscreen scrollBody>
      <div className="space-y-4">
        <p className="text-xs text-gray-500 dark:text-gray-400">
          По каждой оси три линии: две внешние задают габариты поля графика на картинке
          (верхняя граница может быть не подписана — она вычислится сама), а средняя ставится
          на следующую линию сетки. Внизу введите нижнюю границу оси и значение следующей
          линии (например, X: 5 и 6; Y: 400 и 500). Тяните за линию или кружок; Alt временно
          отключает привязку к линиям изображения.
        </p>
        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={snapEnabled}
              onChange={e => setSnapEnabled(e.target.checked)}
            />
            привязка к линиям изображения
          </label>
          <span className="text-[11px] text-gray-400">
            {pixelsLoading ? 'анализ линий…' : 'зелёные — X (2 внешние + шаг), синие — Y (2 внешние + шаг)'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">X:</span>
            <ValueChip color="green" label="нижн" value={fmt(cal.x.lower_value)} />
            <ValueChip color="green" label="след" value={fmt(cal.x.next_value)} />
            <ValueChip color="green" label="верх ≈" value={fmt(computed.xMax)} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-blue-700 dark:text-blue-300">Y:</span>
            <ValueChip color="blue" label="нижн" value={fmt(cal.y.lower_value)} />
            <ValueChip color="blue" label="след" value={fmt(cal.y.next_value)} />
            <ValueChip color="blue" label="верх ≈" value={fmt(computed.yMax)} />
          </div>
        </div>

        {gridWarnings.length > 0 && (
          <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20
                          border border-amber-300 dark:border-amber-700 rounded px-3 py-2 space-y-0.5">
            {gridWarnings.map(w => <div key={w}>{w}</div>)}
            <div className="text-[11px] text-amber-600 dark:text-amber-400">
              Масштаб и верхняя граница будут неверными, а подложка не совпадёт с осями графика.
              Включите привязку и поставьте среднюю линию точно на следующую линию сетки.
            </div>
          </div>
        )}

        {zoomToolbar}
        <div
          ref={viewportRef}
          className="overflow-auto border border-gray-200 dark:border-gray-700 rounded bg-neutral-50 dark:bg-neutral-900"
          style={{ maxHeight: '66vh' }}
          onMouseDown={handleViewportMouseDown}
        >
          <div className="flex items-start justify-center p-4" style={{ minWidth: dispW + 32 }}>
            <div className="relative shrink-0" style={{ width: dispW || undefined, height: dispH || undefined }}>
              <img
                src={imageUrl}
                alt="Подложка графика"
                onLoad={handleImageLoad}
                className="block select-none"
                draggable={false}
                style={{ width: dispW || undefined, height: dispH || 'auto' }}
              />
              {naturalW > 0 && naturalH > 0 && (
                <svg
                  className="absolute inset-0 w-full h-full overflow-visible"
                  viewBox={`0 0 ${naturalW} ${naturalH}`}
                  preserveAspectRatio="none"
                >
                  {/* Предпросмотр сетки осей */}
                  {previewTicks.x.map(t => (
                    <line key={`gx-${t.v}`} x1={t.px} y1={cal.plot_px.top} x2={t.px} y2={cal.plot_px.bottom}
                      stroke="#22c55e" strokeWidth={strokeW} strokeDasharray="4 4" opacity={0.5}
                      pointerEvents="none" />
                  ))}
                  {previewTicks.y.map(t => (
                    <line key={`gy-${t.v}`} x1={cal.plot_px.left} y1={t.px} x2={cal.plot_px.right} y2={t.px}
                      stroke="#3b82f6" strokeWidth={strokeW} strokeDasharray="4 4" opacity={0.5}
                      pointerEvents="none" />
                  ))}

                  {/* Вертикальные линии X: левая граница, шаг, правая граница */}
                  {xLines.map(line => (
                    <g key={line.kind}>
                      <line x1={line.px} y1={cal.plot_px.top} x2={line.px} y2={cal.plot_px.bottom}
                        stroke="#16a34a" strokeWidth={strokeW * (line.isStep ? 2.2 : 1.4)}
                        opacity={line.opacity} pointerEvents="none" />
                      <line
                        x1={line.px} y1={cal.plot_px.top} x2={line.px} y2={cal.plot_px.bottom}
                        stroke="rgba(0,0,0,0.001)" strokeWidth={lineHitWidth}
                        pointerEvents="all" style={{ cursor: 'col-resize' }}
                        onMouseDown={(e) => beginDrag(line.kind, e)}
                      />
                    </g>
                  ))}

                  {/* Горизонтальные линии Y: нижняя граница, шаг, верхняя граница */}
                  {yLines.map(line => (
                    <g key={line.kind}>
                      <line x1={cal.plot_px.left} y1={line.px} x2={cal.plot_px.right} y2={line.px}
                        stroke="#2563eb" strokeWidth={strokeW * (line.isStep ? 2.2 : 1.4)}
                        opacity={line.opacity} pointerEvents="none" />
                      <line
                        x1={cal.plot_px.left} y1={line.px} x2={cal.plot_px.right} y2={line.px}
                        stroke="rgba(0,0,0,0.001)" strokeWidth={lineHitWidth}
                        pointerEvents="all" style={{ cursor: 'row-resize' }}
                        onMouseDown={(e) => beginDrag(line.kind, e)}
                      />
                    </g>
                  ))}
                </svg>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {['x', 'y'].map(axis => {
            const cfg = cal[axis]
            const isX = axis === 'x'
            const step = isX ? computed.xStep : computed.yStep
            const maxVal = isX ? computed.xMax : computed.yMax
            return (
              <div key={axis} className="p-3 rounded-lg border border-gray-200 dark:border-gray-700 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    Ось {isX ? 'X' : 'Y'}
                  </span>
                  <div className="flex gap-1">
                    {[['log', 'Лог'], ['linear', 'Линейная']].map(([val, label]) => (
                      <button key={val} type="button"
                        onClick={() => setScaleType(axis, val)}
                        className={`text-[11px] px-2 py-1 rounded border transition-colors
                          ${cfg.scale_type === val
                            ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                            : 'border-gray-200 dark:border-gray-700 text-gray-500'}`}
                      >{label}</button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <NumericField
                    label="Нижняя граница оси"
                    value={cfg.lower_value}
                    onChange={v => setAxisValue(axis, 'lower_value', v)}
                  />
                  <NumericField
                    label="Следующее значение (шаг)"
                    value={cfg.next_value}
                    onChange={v => setAxisValue(axis, 'next_value', v)}
                  />
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-400">
                  Шаг: {cfg.scale_type === 'log' ? `×${fmt(step)}` : fmt(step)} · Верхняя граница (авто): {fmt(maxVal)}
                </div>
              </div>
            )
          })}
        </div>

        {error && <div className="text-xs text-red-600">{error}</div>}

        <div className="flex justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={resetCalibration}
            className="text-sm border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 px-4 py-2 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800"
          >
            Сбросить
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="text-sm border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 px-4 py-2 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="text-sm bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg"
            >
              Применить
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
