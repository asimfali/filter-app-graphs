/* eslint-disable react/prop-types */
import { useEffect, useMemo, useRef, useState } from 'react'
import Modal from '../common/Modal'
import {
  createDefaultCalibration,
  normalizeCalibration,
} from '../../pages/fanchart/chartConfig'
import {
  dataToPixel,
  generateManualStepTicks,
  generateTicks,
  pixelToData,
} from '../../pages/fanchart/chartMath'
import {
  findNearestHorizontalLine,
  findNearestVerticalLine,
  loadImagePixels,
} from '../../pages/fanchart/imageTracing'
import { selectionApi } from '../../api/selection'
import { getCachedOcr, mergeOcrItems, setCachedOcr } from '../../pages/fanchart/ocrCache'
import { parseLocaleNumber } from '../../utils/localeNumber'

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
    const n = parseLocaleNumber(raw)
    if (Number.isFinite(n)) onChange(n)
  }
  return (
    <label className="flex flex-col gap-1 text-[11px] text-gray-500">
      {label}
      <input
        type="text"
        inputMode="decimal"
        value={text}
        onChange={e => { setText(e.target.value); commit(e.target.value) }}
        onBlur={() => {
          const n = parseLocaleNumber(text)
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
  const withAxis = (axisKey, axis) => {
    const isX = axisKey === 'x'
    if (axis.manual) {
      return {
        ...axis,
        refs: isX
          ? [
            { px: plot.left, value: axis.lower_value },
            { px: plot.right, value: axis.upper_value },
          ]
          : [
            { px: plot.top, value: axis.upper_value },
            { px: plot.bottom, value: axis.lower_value },
          ],
      }
    }
    if (axis.scale_type === 'piecewise') {
      const lowRefs = isX
        ? [
          { px: plot.left, value: axis.lower_value },
          { px: axis.break_px, value: axis.break_value },
        ]
        : [
          { px: plot.bottom, value: axis.lower_value },
          { px: axis.break_px, value: axis.break_value },
        ]
      const highRefs = [
        { px: axis.break_px, value: axis.break_value },
        { px: axis.next_px, value: axis.next_value },
      ]
      return {
        ...axis,
        segments: [
          { scale_type: axis.low_scale_type, refs: lowRefs },
          { scale_type: axis.high_scale_type, refs: highRefs },
        ],
      }
    }
    return {
      ...axis,
      refs: isX
        ? [
          { px: plot.left, value: axis.lower_value },
          { px: axis.next_px, value: axis.next_value },
        ]
        : [
          { px: axis.next_px, value: axis.next_value },
          { px: plot.bottom, value: axis.lower_value },
        ],
    }
  }
  return {
    ...cal,
    x: withAxis('x', cal.x),
    y: withAxis('y', cal.y),
  }
}

function fmt(value) {
  if (!Number.isFinite(value)) return '—'
  return String(parseFloat(value.toPrecision(6)))
}

function parseOcrNumbers(item) {
  const text = String(item?.text ?? '').replace(/,/g, '.')
  const tokens = text.match(/-?\d+(?:\.\d+)?/g) || []
  if (tokens.length > 1) {
    // Tesseract может вернуть строку из нескольких чисел ("8 9 10").
    return tokens.map(t => parseFloat(t)).filter(Number.isFinite)
  }
  if (item && item.number !== null && item.number !== undefined && Number.isFinite(Number(item.number))) {
    if (!tokens.length) return [Number(item.number)]
  }
  if (!tokens.length) return []
  const n = parseFloat(tokens[0])
  return Number.isFinite(n) ? [n] : []
}

function normalizeOcrBbox(bbox) {
  if (Array.isArray(bbox) && bbox.length >= 4) {
    const [x1, y1, x2, y2] = bbox.map(Number)
    if ([x1, y1, x2, y2].every(Number.isFinite)) {
      return {
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        w: Math.abs(x2 - x1),
        h: Math.abs(y2 - y1),
      }
    }
  }
  if (bbox && typeof bbox === 'object') {
    const x = Number(bbox.x ?? bbox.left)
    const y = Number(bbox.y ?? bbox.top)
    const w = Number(bbox.w ?? bbox.width ?? (bbox.x2 != null ? bbox.x2 - x : NaN))
    const h = Number(bbox.h ?? bbox.height ?? (bbox.y2 != null ? bbox.y2 - y : NaN))
    if ([x, y, w, h].every(Number.isFinite) && w >= 0 && h >= 0) return { x, y, w, h }
  }
  return null
}

function buildOcrCandidates(items, plot) {
  if (!plot || !Array.isArray(items) || !items.length) return []
  const rows = []
  items.forEach((item, idx) => {
    const nums = parseOcrNumbers(item)
    if (!nums.length) return
    const box = normalizeOcrBbox(item.bbox)
    if (!box) return
    const cx = box.x + box.w / 2
    const cy = box.y + box.h / 2
    const outside = cx < plot.left || cx > plot.right || cy < plot.top || cy > plot.bottom
    if (!outside) return
    // Ближайшая сторона поля: подписи Y — слева/справа, X — снизу/сверху.
    const side = (cx < plot.left || cx > plot.right) ? 'y' : 'x'
    nums.forEach((num, ni) => {
      rows.push({
        idx: `${idx}-${ni}`,
        text: String(num),
        origText: item.text ?? String(num),
        num, side, box, cx, cy,
        confidence: Number(item.confidence),
      })
    })
  })
  rows.sort((a, b) => {
    if (a.side !== b.side) return a.side === 'x' ? -1 : 1
    return a.side === 'x' ? a.cx - b.cx : b.cy - a.cy
  })
  return rows
}

function lineDistanceToBox(box, side, coord) {
  if (side === 'y') {
    if (coord >= box.y && coord <= box.y + box.h) return 0
    return Math.min(Math.abs(coord - box.y), Math.abs(coord - (box.y + box.h)))
  }
  if (coord >= box.x && coord <= box.x + box.w) return 0
  return Math.min(Math.abs(coord - box.x), Math.abs(coord - (box.x + box.w)))
}

function findValueAtLine(candidates, side, coord, plot) {
  let best = null
  let bestScore = Infinity
  for (const c of candidates) {
    if (c.side !== side) continue
    const dist = lineDistanceToBox(c.box, side, coord)
    const tol = Math.max(10, (side === 'y' ? c.box.h : c.box.w) * 1.0)
    if (dist > tol) continue
    // Ближайшая к полю строка подписей — основная ось; доп. шкала ниже/левее
    // получает штраф и выбирается только при отсутствии основной.
    let perp = 0
    if (plot) {
      if (side === 'x') {
        perp = c.cy >= plot.bottom ? c.cy - plot.bottom
          : c.cy <= plot.top ? plot.top - c.cy : 0
      } else {
        perp = c.cx >= plot.right ? c.cx - plot.right
          : c.cx <= plot.left ? plot.left - c.cx : 0
      }
    }
    const score = dist + perp * 0.35
    if (score < bestScore || (score === bestScore && (c.confidence || 0) > (best?.confidence || 0))) {
      best = c
      bestScore = score
    }
  }
  return best ? best.num : null
}

function matchCalibrationLines(cal, candidates) {
  if (!cal || !candidates.length) return { xLower: null, xNext: null, yLower: null, yNext: null }
  const plot = cal.plot_px
  return {
    xLower: findValueAtLine(candidates, 'x', plot.left, plot),
    xNext: !cal.x.manual && Number.isFinite(Number(cal.x.next_px))
      ? findValueAtLine(candidates, 'x', cal.x.next_px, plot)
      : null,
    yLower: findValueAtLine(candidates, 'y', plot.bottom, plot),
    yNext: !cal.y.manual && Number.isFinite(Number(cal.y.next_px))
      ? findValueAtLine(candidates, 'y', cal.y.next_px, plot)
      : null,
  }
}

function applyMatchedValues(cal, matched) {
  if (!cal || !matched) return cal
  let changed = false
  const x = { ...cal.x }
  const y = { ...cal.y }
  if (matched.xLower != null) { x.lower_value = matched.xLower; changed = true }
  if (matched.xNext != null) { x.next_value = matched.xNext; changed = true }
  if (matched.yLower != null) { y.lower_value = matched.yLower; changed = true }
  if (matched.yNext != null) { y.next_value = matched.yNext; changed = true }
  return changed ? { ...cal, x, y } : cal
}

function describeMatched(matched) {
  const parts = []
  if (matched.xLower != null) parts.push(`X нижн=${matched.xLower}`)
  if (matched.xNext != null) parts.push(`X след=${matched.xNext}`)
  if (matched.yLower != null) parts.push(`Y нижн=${matched.yLower}`)
  if (matched.yNext != null) parts.push(`Y след=${matched.yNext}`)
  return parts.join(', ')
}

export default function CalibrationModal({ imageUrl, calibration, axes, onApply, onClose }) {
  const [cal, setCal] = useState(() => withDerivedRefs(normalizeCalibration(calibration)))
  const calRef = useRef(null)
  useEffect(() => { calRef.current = cal }, [cal])
  const [dims, setDims] = useState({
    w: calibration?.image_width || 0,
    h: calibration?.image_height || 0,
  })
  const [error, setError] = useState(null)
  const [snapEnabled, setSnapEnabled] = useState(true)
  const [imagePixels, setImagePixels] = useState(null)
  const [pixelsLoading, setPixelsLoading] = useState(false)
  const [ocrLoading, setOcrLoading] = useState(false)
  const [ocrItems, setOcrItems] = useState([])
  const [ocrError, setOcrError] = useState(null)
  const [ocrRegionMode, setOcrRegionMode] = useState(false)
  const [ocrRegion, setOcrRegion] = useState(null)
  const [ocrAutoInfo, setOcrAutoInfo] = useState(null)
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

  useEffect(() => {
    setOcrItems(getCachedOcr(imageUrl))
    setOcrError(null)
    setOcrRegion(null)
    setOcrRegionMode(false)
    setOcrAutoInfo(null)
  }, [imageUrl])

  const naturalW = dims.w || cal?.image_width || 0
  const naturalH = dims.h || cal?.image_height || 0
  const hasCal = Boolean(cal)

  const runOcr = async (region = null) => {
    if (!imageUrl || ocrLoading) return
    setOcrLoading(true)
    setOcrError(null)
    try {
      const res = await selectionApi.fanChartOcr(imageUrl, region)
      if (!res?.ok) {
        const code = res?.data?.error?.code || res?.data?.code
        if (code === 'OCR_UNAVAILABLE' || res?.status === 503) {
          setOcrError('OCR на сервере недоступен (нужен tesseract-ocr + tesseract-ocr-rus). Обратитесь к администратору деплоя.')
        } else if (res?.status === 404) {
          setOcrError('На этом бэкенде ещё нет OCR-эндпоинта /fan-charts/ocr/ — не выкатан бэкенд с OCR (нужен коммит 4cd6c55 или новее).')
        } else if (code === 'INVALID_IMAGE') {
          setOcrError('Сервер не принял изображение для OCR (PNG/JPEG/WebP).')
        } else {
          setOcrError(res?.data?.error?.message || 'Не удалось распознать подложку')
        }
        setOcrItems([])
        return
      }
      const payload = res.data?.data ?? res.data
      const items = Array.isArray(payload?.items) ? payload.items : []
      const merged = region ? mergeOcrItems(ocrItems, items) : items
      setOcrItems(merged)
      if (merged.length) setCachedOcr(imageUrl, merged)
      setOcrAutoInfo(null)
      if (!items.length) {
        setOcrError(region
          ? 'В выделенной области не удалось распознать текст — попробуйте рамку побольше'
          : 'На изображении не найден текст')
      } else {
        // Автопоиск: значения, чьи подписи пересекаются с линиями калибровки.
        const current = calRef.current || cal
        if (current) {
          const cans = buildOcrCandidates(merged, current.plot_px)
          const matched = matchCalibrationLines(current, cans)
          const next = applyMatchedValues(current, matched)
          if (next !== current) setCal(withDerivedRefs(next))
          const desc = describeMatched(matched)
          if (desc) setOcrAutoInfo(desc)
        }
      }
    } catch (e) {
      setOcrError(e?.message || 'Ошибка запроса OCR')
    } finally {
      setOcrLoading(false)
    }
  }

  useEffect(() => {
    if (!(naturalW > 0 && naturalH > 0)) return undefined
    const computeFit = () => {
      const vp = viewportRef.current
      const vw = Math.max(280, (vp?.clientWidth || (window.innerWidth - 80)) - 32)
      const vh = Math.max(220, (vp?.clientHeight || window.innerHeight * 0.45) - 32)
      const fit = Math.min(vw / naturalW, vh / naturalH, 1)
      setBaseSize({ w: naturalW * fit, h: naturalH * fit })
      setZoom(1)
      if (vp) { vp.scrollLeft = 0; vp.scrollTop = 0 }
    }
    computeFit()
    // Не используем ResizeObserver на вьюпорте: при zoom>1 появляются
    // полосы прокрутки, меняют clientWidth/Height и сбрасывали бы zoom на 100%.
    window.addEventListener('resize', computeFit)
    return () => {
      window.removeEventListener('resize', computeFit)
    }
  }, [naturalW, naturalH, hasCal])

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
    const xMax = cal.x.manual ? Number(cal.x.upper_value) : pixelToData(cal.plot_px.right, cal.x)
    const yMax = cal.y.manual ? Number(cal.y.upper_value) : pixelToData(cal.plot_px.top, cal.y)
    const stepOf = (axis) => {
      if (axis.manual) return Number(axis.step_value)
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
    const ticksFor = (axis, min, max, targetCount) => {
      if (axis.manual) {
        return generateManualStepTicks(min, max, axis.scale_type, axis.step_value)
      }
      if (axis.scale_type !== 'piecewise') {
        return generateTicks(min, max, axis.scale_type, targetCount)
      }
      const br = Number(axis.break_value)
      if (!Number.isFinite(br)) return []
      const ticks = []
      if (min < br) {
        ticks.push(...generateTicks(min, Math.min(max, br), axis.low_scale_type, Math.max(2, Math.round(targetCount * 0.3))))
      }
      if (max > br) {
        ticks.push(...generateTicks(Math.max(min, br), max, axis.high_scale_type, targetCount))
      }
      return [...new Set(ticks.map(v => +v.toPrecision(10)))].sort((a, b) => a - b)
    }
    const xTicks = ticksFor(cal.x, cal.x.lower_value, computed.xMax, 10)
    const yTicks = ticksFor(cal.y, cal.y.lower_value, computed.yMax, 8)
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
    if (!cal.x.manual) {
      const sx = findNearestVerticalLine(imagePixels, cal.x.next_px, naturalW, naturalH)
      if (sx == null || Math.abs(sx - cal.x.next_px) > tol) {
        warnings.push(
          sx == null
            ? 'Средняя линия X не попала на линию сетки — привязка не сработала.'
            : `Средняя линия X не совпадает с линией сетки (~${Math.round(Math.abs(sx - cal.x.next_px))} px).`,
        )
      }
    }
    if (!cal.y.manual) {
      const sy = findNearestHorizontalLine(imagePixels, cal.y.next_px, naturalW, naturalH)
      if (sy == null || Math.abs(sy - cal.y.next_px) > tol) {
        warnings.push(
          sy == null
            ? 'Средняя линия Y не попала на линию сетки — привязка не сработала.'
            : `Средняя линия Y не совпадает с линией сетки (~${Math.round(Math.abs(sy - cal.y.next_px))} px).`,
        )
      }
    }
    return warnings
  }, [cal, imagePixels, naturalW, naturalH])

  const ocrCandidates = useMemo(() => (
    cal ? buildOcrCandidates(ocrItems, cal.plot_px) : []
  ), [cal, ocrItems])

  const ocrX = ocrCandidates.filter(c => c.side === 'x')
  const ocrY = ocrCandidates.filter(c => c.side === 'y')

  const ocrAllLabels = useMemo(() => (
    ocrItems
      .map(item => String(item?.text ?? '').trim())
      .filter(Boolean)
  ), [ocrItems])

  const clampPx = (v, min, max) => Math.max(min, Math.min(max, v))

  const startOcrRegionSelect = (e) => {
    if (!ocrRegionMode || e.button !== 0 || !naturalW || !naturalH) return
    e.preventDefault()
    e.stopPropagation()
    const svg = e.currentTarget.ownerSVGElement
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    if (!(rect.width > 0 && rect.height > 0)) return
    const toImage = (ev) => ({
      x: clampPx(((ev.clientX - rect.left) / rect.width) * naturalW, 0, naturalW),
      y: clampPx(((ev.clientY - rect.top) / rect.height) * naturalH, 0, naturalH),
    })
    const start = toImage(e)
    let moved = false
    const move = (ev) => {
      const p = toImage(ev)
      if (Math.abs(p.x - start.x) > 3 || Math.abs(p.y - start.y) > 3) moved = true
      setOcrRegion({
        x1: Math.min(start.x, p.x), y1: Math.min(start.y, p.y),
        x2: Math.max(start.x, p.x), y2: Math.max(start.y, p.y),
      })
    }
    const up = (ev) => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      const p = toImage(ev)
      let box
      if (!moved || Math.abs(p.x - start.x) < 8 || Math.abs(p.y - start.y) < 8) {
        // Короткий клик — берём окрестность вокруг подписи.
        const halfW = Math.max(36, naturalW * 0.075)
        const halfH = Math.max(16, naturalH * 0.028)
        box = [
          clampPx(start.x - halfW, 0, naturalW),
          clampPx(start.y - halfH, 0, naturalH),
          clampPx(start.x + halfW, 0, naturalW),
          clampPx(start.y + halfH, 0, naturalH),
        ]
      } else {
        box = [
          Math.min(start.x, p.x), Math.min(start.y, p.y),
          Math.max(start.x, p.x), Math.max(start.y, p.y),
        ]
      }
      setOcrRegion({ x1: box[0], y1: box[1], x2: box[2], y2: box[3] })
      setOcrRegionMode(false)
      runOcr(box)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  const setCalWithRefs = (updater) => {
    setCal(prev => (prev ? withDerivedRefs(updater(prev)) : prev))
  }

  const setAxisValue = (axis, field, value) => {
    setCalWithRefs(prev => ({
      ...prev,
      [axis]: { ...prev[axis], [field]: value },
    }))
  }

  const setScaleType = (axis, mode) => {
    setCalWithRefs(prev => {
      const isX = axis === 'x'
      const plot = prev.plot_px
      const current = prev[axis]
      const cfg = { ...current }
      delete cfg.segments
      delete cfg.refs
      if (mode === 'manual') {
        const scaleType = cfg.scale_type === 'linear' ? 'linear' : 'log'
        const lower = Number(cfg.lower_value)
        let upper = cfg.manual && Number.isFinite(Number(cfg.upper_value))
          ? Number(cfg.upper_value)
          : null
        if (upper == null || !(upper > lower)) {
          const derived = pixelToData(isX ? plot.right : plot.top, current)
          upper = Number.isFinite(derived) && derived > lower ? derived : lower * 10
        }
        let step = cfg.manual ? Number(cfg.step_value) : NaN
        if (!(step > 0)) {
          if (cfg.scale_type === 'piecewise') {
            step = scaleType === 'log' ? 2 : Math.max(1e-9, (upper - lower) / 5)
          } else {
            const nextVal = Number(cfg.next_value)
            step = scaleType === 'log'
              ? (lower > 0 && nextVal > lower ? nextVal / lower : 2)
              : (nextVal > lower ? nextVal - lower : (upper - lower) / 5)
          }
        }
        if (!(step > 0)) step = scaleType === 'log' ? 2 : Math.max(1e-9, (upper - lower) / 5)
        if (scaleType === 'log' && step <= 1) step = 2
        delete cfg.piecewise
        return {
          ...prev,
          [axis]: {
            ...cfg,
            manual: true,
            scale_type: scaleType,
            upper_value: upper,
            step_value: step,
          },
        }
      }
      // Переход из ручного режима в обычный/кусочный.
      if (cfg.manual) {
        const lower = Number(cfg.lower_value)
        const upper = Number(cfg.upper_value)
        const oldStep = Number(cfg.step_value)
        const nextScaleType = cfg.scale_type === 'linear' ? 'linear' : 'log'
        const nextVal = nextScaleType === 'log' ? lower * oldStep : lower + oldStep
        const rawNextPx = dataToPixel(nextVal, current)
        const minPx = isX ? plot.left + 2 : plot.top + 2
        const maxPx = isX ? plot.right - 2 : plot.bottom - 2
        const midPx = (minPx + maxPx) / 2
        const nextPx = Number.isFinite(rawNextPx)
          ? Math.max(minPx, Math.min(maxPx, rawNextPx))
          : midPx
        cfg.next_value = Number.isFinite(nextVal) && nextVal > lower && nextVal < upper
          ? nextVal
          : (nextScaleType === 'log'
            ? Math.sqrt(Math.max(lower, 1e-9) * Math.max(upper, lower * 1.01))
            : (lower + upper) / 2)
        cfg.next_px = nextPx
        delete cfg.manual
        delete cfg.upper_value
        delete cfg.step_value
      }
      if (mode === 'piecewise') {
        if (cfg.scale_type !== 'piecewise') {
          const anchorPx = isX ? plot.left : plot.top
          const farPx = isX ? plot.right : plot.bottom
          const currentNextPx = Number.isFinite(Number(cfg.next_px))
            ? Number(cfg.next_px)
            : (anchorPx + farPx) / 2
          const breakPx = Math.max(anchorPx + 4, Math.min(farPx - 4, currentNextPx))
          const nextPx = isX ? (breakPx + plot.right) / 2 : (plot.top + breakPx) / 2
          const breakValue = Number.isFinite(Number(cfg.next_value))
            ? Number(cfg.next_value)
            : (cfg.lower_value + 1)
          const delta = Math.abs(breakValue - cfg.lower_value) || 1
          const nextValue = cfg.scale_type === 'log' && cfg.lower_value > 0 && breakValue > 0
            ? breakValue * (breakValue / cfg.lower_value)
            : breakValue + delta
          return {
            ...prev,
            [axis]: {
              ...cfg,
              scale_type: 'piecewise',
              break_value: breakValue,
              break_px: breakPx,
              next_value: nextValue,
              next_px: nextPx,
              low_scale_type: cfg.scale_type === 'log' ? 'log' : 'linear',
              high_scale_type: cfg.scale_type === 'log' ? 'log' : 'linear',
            },
          }
        }
        return { ...prev, [axis]: cfg }
      }
      return { ...prev, [axis]: { ...cfg, scale_type: mode } }
    })
  }

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v))

  const updateXLine = (kind, px) => {
    setCalWithRefs(prev => {
      const plot = { ...prev.plot_px }
      const x = { ...prev.x }
      if (x.manual) {
        if (kind === 'x-left') plot.left = clamp(px, 0, plot.right - 2)
        else if (kind === 'x-right') plot.right = clamp(px, plot.left + 2, naturalW)
        else return prev
        return { ...prev, plot_px: plot, x }
      }
      const pw = x.scale_type === 'piecewise'
      if (kind === 'x-left') {
        plot.left = clamp(px, 0, plot.right - 2)
        if (pw) {
          x.break_px = clamp(x.break_px, plot.left + 2, plot.right - 4)
          x.next_px = clamp(x.next_px, x.break_px + 2, plot.right - 2)
        } else {
          x.next_px = clamp(x.next_px, plot.left + 2, plot.right - 2)
        }
      } else if (kind === 'x-right') {
        plot.right = clamp(px, plot.left + 2, naturalW)
        if (pw) {
          x.next_px = clamp(x.next_px, plot.left + 4, plot.right - 2)
          x.break_px = clamp(x.break_px, plot.left + 2, x.next_px - 2)
        } else {
          x.next_px = clamp(x.next_px, plot.left + 2, plot.right - 2)
        }
      } else if (kind === 'x-break' && pw) {
        x.break_px = clamp(px, plot.left + 2, plot.right - 4)
        x.next_px = clamp(x.next_px, x.break_px + 2, plot.right - 2)
      } else if (kind === 'x-next') {
        if (pw) x.next_px = clamp(px, Math.max(plot.left + 4, x.break_px + 2), plot.right - 2)
        else x.next_px = clamp(px, plot.left + 2, plot.right - 2)
      }
      return { ...prev, plot_px: plot, x }
    })
  }

  const updateYLine = (kind, py) => {
    setCalWithRefs(prev => {
      const plot = { ...prev.plot_px }
      const y = { ...prev.y }
      if (y.manual) {
        if (kind === 'y-bottom') plot.bottom = clamp(py, plot.top + 2, naturalH)
        else if (kind === 'y-top') plot.top = clamp(py, 0, plot.bottom - 2)
        else return prev
        return { ...prev, plot_px: plot, y }
      }
      const pw = y.scale_type === 'piecewise'
      if (kind === 'y-bottom') {
        plot.bottom = clamp(py, plot.top + 2, naturalH)
        if (pw) {
          y.break_px = clamp(y.break_px, plot.top + 4, plot.bottom - 2)
          y.next_px = clamp(y.next_px, plot.top + 2, y.break_px - 2)
        } else {
          y.next_px = clamp(y.next_px, plot.top + 2, plot.bottom - 2)
        }
      } else if (kind === 'y-top') {
        plot.top = clamp(py, 0, plot.bottom - 2)
        if (pw) {
          y.next_px = clamp(y.next_px, plot.top + 2, plot.bottom - 4)
          y.break_px = clamp(y.break_px, y.next_px + 2, plot.bottom - 2)
        } else {
          y.next_px = clamp(y.next_px, plot.top + 2, plot.bottom - 2)
        }
      } else if (kind === 'y-break' && pw) {
        y.break_px = clamp(py, plot.top + 4, plot.bottom - 2)
        y.next_px = clamp(y.next_px, plot.top + 2, y.break_px - 2)
      } else if (kind === 'y-next') {
        if (pw) y.next_px = clamp(py, plot.top + 2, Math.max(plot.top + 2, y.break_px - 2))
        else y.next_px = clamp(py, plot.top + 2, plot.bottom - 2)
      }
      return { ...prev, plot_px: plot, y }
    })
  }

  const applyOcrAtLine = (kind) => {
    if (!ocrItems.length) return
    const fieldMap = {
      'x-left': ['x', 'lower_value'],
      'x-right': ['x', 'upper_value'],
      'x-break': ['x', 'break_value'],
      'x-next': ['x', 'next_value'],
      'y-bottom': ['y', 'lower_value'],
      'y-top': ['y', 'upper_value'],
      'y-break': ['y', 'break_value'],
      'y-next': ['y', 'next_value'],
    }
    const target = fieldMap[kind]
    if (!target) return
    const prev = calRef.current
    if (!prev) return
    const side = target[0]
    const isManualUpper = kind === 'x-right' || kind === 'y-top'
    if (isManualUpper && !prev[side].manual) return
    const cands = buildOcrCandidates(ocrItems, prev.plot_px)
    const coord = side === 'x'
      ? (kind === 'x-left' ? prev.plot_px.left
        : kind === 'x-right' ? prev.plot_px.right
          : kind === 'x-break' ? prev.x.break_px : prev.x.next_px)
      : (kind === 'y-bottom' ? prev.plot_px.bottom
        : kind === 'y-top' ? prev.plot_px.top
          : kind === 'y-break' ? prev.y.break_px : prev.y.next_px)
    const value = findValueAtLine(cands, side, coord, prev.plot_px)
    if (value == null) return
    const next = {
      ...prev,
      [side]: { ...prev[side], [target[1]]: value },
    }
    setOcrAutoInfo(`${side.toUpperCase()} ${kind.endsWith('next') ? 'след' : 'нижн'}=${value}`)
    setCal(withDerivedRefs(next))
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
      applyOcrAtLine(kind)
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
        + 'для логарифмической шкалы — положительные. Для кусочной шкалы: нижняя < излом < опорная точка, '
        + 'линии идут по порядку и не совпадают. Для ручной: минимум < максимум, шаг > 0 (для лог — > 1).',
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
    <div className="flex shrink-0 items-center gap-2 flex-wrap text-xs text-gray-500 dark:text-gray-400">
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
            style={{ maxHeight: '60vh' }}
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

  const xLines = cal.x.manual
    ? [
      { kind: 'x-left', px: cal.plot_px.left, opacity: 0.55, isStep: false },
      { kind: 'x-right', px: cal.plot_px.right, opacity: 0.55, isStep: false },
    ]
    : [
      { kind: 'x-left', px: cal.plot_px.left, opacity: 0.55, isStep: false },
      ...(cal.x.scale_type === 'piecewise'
        ? [{ kind: 'x-break', px: cal.x.break_px, opacity: 1, isStep: true }]
        : []),
      { kind: 'x-next', px: cal.x.next_px, opacity: 1, isStep: true },
      { kind: 'x-right', px: cal.plot_px.right, opacity: 0.55, isStep: false },
    ]

  const yLines = cal.y.manual
    ? [
      { kind: 'y-bottom', px: cal.plot_px.bottom, opacity: 0.55, isStep: false },
      { kind: 'y-top', px: cal.plot_px.top, opacity: 0.55, isStep: false },
    ]
    : [
      { kind: 'y-bottom', px: cal.plot_px.bottom, opacity: 0.55, isStep: false },
      ...(cal.y.scale_type === 'piecewise'
        ? [{ kind: 'y-break', px: cal.y.break_px, opacity: 1, isStep: true }]
        : []),
      { kind: 'y-next', px: cal.y.next_px, opacity: 1, isStep: true },
      { kind: 'y-top', px: cal.plot_px.top, opacity: 0.55, isStep: false },
    ]

  const footerContent = (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">X:</span>
            <ValueChip color="green" label="нижн" value={fmt(cal.x.lower_value)} />
            <ValueChip color="green" label={cal.x.manual ? 'шаг' : 'след'} value={fmt(cal.x.manual ? cal.x.step_value : cal.x.next_value)} />
            <ValueChip color="green" label="верх" value={fmt(computed.xMax)} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-blue-700 dark:text-blue-300">Y:</span>
            <ValueChip color="blue" label="нижн" value={fmt(cal.y.lower_value)} />
            <ValueChip color="blue" label={cal.y.manual ? 'шаг' : 'след'} value={fmt(cal.y.manual ? cal.y.step_value : cal.y.next_value)} />
            <ValueChip color="blue" label="верх" value={fmt(computed.yMax)} />
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={resetCalibration}
            className="text-sm border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 px-4 py-1.5 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800"
          >
            Сбросить
          </button>
          <button
            type="button"
            onClick={onClose}
            className="text-sm border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 px-4 py-1.5 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="text-sm bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 rounded-lg"
          >
            Применить
          </button>
        </div>
      </div>
      {error && <div className="text-xs text-red-600">{error}</div>}
    </div>
  )

  return (
    <Modal
      title="Калибровка подложки"
      onClose={onClose}
      fullscreen
      scrollBody
      footer={footerContent}
      bodyClassName="flex-1 min-h-0 overflow-hidden"
    >
      <div className="h-full min-h-0 flex flex-col md:flex-row">
        <aside className="w-full md:w-[360px] shrink-0 min-h-0 max-h-[45vh] md:max-h-none overflow-y-auto
          border-b md:border-b-0 md:border-r border-gray-200 dark:border-gray-700
          bg-gray-50/70 dark:bg-neutral-950/40 p-4 space-y-4">
          <p className="text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">
            По каждой оси три линии: две внешние задают габариты поля графика на картинке
            (верхняя граница может быть не подписана — она вычислится сама), а средняя ставится
            на следующую линию сетки. Введите нижнюю границу оси и значение следующей линии.
            Тяните за линию или кружок; Alt временно отключает привязку.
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

        <div className="space-y-3">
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
                    {[['log', 'Лог'], ['linear', 'Линейная'], ['piecewise', 'Кусочно'], ['manual', 'Ручная']].map(([val, label]) => {
                      const isActive = val === 'manual' ? Boolean(cfg.manual) : (!cfg.manual && cfg.scale_type === val)
                      return (
                        <button key={val} type="button"
                          onClick={() => setScaleType(axis, val)}
                          className={`text-[11px] px-2 py-1 rounded border transition-colors
                            ${isActive
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                              : 'border-gray-200 dark:border-gray-700 text-gray-500'}`}
                        >{label}</button>
                      )
                    })}
                  </div>
                </div>
                {cfg.manual ? (
                  <>
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="flex flex-col gap-1 text-[11px] text-gray-500">
                        Шкала
                        <select
                          value={cfg.scale_type === 'linear' ? 'linear' : 'log'}
                          onChange={e => setAxisValue(axis, 'scale_type', e.target.value)}
                          className="text-xs rounded border border-gray-200 dark:border-gray-700
                            bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5"
                        >
                          <option value="log">Логарифмическая</option>
                          <option value="linear">Линейная</option>
                        </select>
                      </label>
                      <NumericField
                        label="Минимум"
                        value={cfg.lower_value}
                        onChange={v => setAxisValue(axis, 'lower_value', v)}
                      />
                      <NumericField
                        label={cfg.scale_type === 'log' ? 'Шаг (×)' : 'Шаг'}
                        value={cfg.step_value}
                        onChange={v => setAxisValue(axis, 'step_value', v)}
                      />
                      <NumericField
                        label="Максимум"
                        value={cfg.upper_value}
                        onChange={v => setAxisValue(axis, 'upper_value', v)}
                      />
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">
                      Ручная шкала: минимум привязан к нижней/левой границе поля, максимум — к верхней/правой.
                      Шаг задаёт только разметку тиков и сетку.
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-end gap-3">
                      <NumericField
                        label="Нижняя граница оси"
                        value={cfg.lower_value}
                        onChange={v => setAxisValue(axis, 'lower_value', v)}
                      />
                      {cfg.scale_type === 'piecewise' && (
                        <NumericField
                          label="Излом (значение)"
                          value={cfg.break_value}
                          onChange={v => setAxisValue(axis, 'break_value', v)}
                        />
                      )}
                      <NumericField
                        label={cfg.scale_type === 'piecewise'
                          ? (isX ? 'Опорная точка правее излома' : 'Опорная точка выше излома')
                          : 'Следующее значение (шаг)'}
                        value={cfg.next_value}
                        onChange={v => setAxisValue(axis, 'next_value', v)}
                      />
                    </div>
                    {cfg.scale_type === 'piecewise' && (
                      <div className="flex flex-wrap items-end gap-3">
                        <label className="flex flex-col gap-1 text-[11px] text-gray-500">
                          Нижний участок
                          <select
                            value={cfg.low_scale_type || 'linear'}
                            onChange={e => setAxisValue(axis, 'low_scale_type', e.target.value)}
                            className="text-xs rounded border border-gray-200 dark:border-gray-700
                              bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5"
                          >
                            <option value="linear">Линейный</option>
                            <option value="log">Логарифмический</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-[11px] text-gray-500">
                          Верхний участок
                          <select
                            value={cfg.high_scale_type || 'log'}
                            onChange={e => setAxisValue(axis, 'high_scale_type', e.target.value)}
                            className="text-xs rounded border border-gray-200 dark:border-gray-700
                              bg-white dark:bg-neutral-800 text-gray-900 dark:text-white px-2 py-1.5"
                          >
                            <option value="log">Логарифмический</option>
                            <option value="linear">Линейный</option>
                          </select>
                        </label>
                        <div className="text-[11px] text-gray-400 pb-1.5">
                          линия излома: {isX ? 'x' : 'y'} ≈ {fmt(cfg.break_px)} px
                        </div>
                      </div>
                    )}
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">
                      {cfg.scale_type === 'piecewise'
                        ? `Участки: ${cfg.low_scale_type === 'log' ? 'лог' : 'лин'} → ${cfg.high_scale_type === 'log' ? 'лог' : 'лин'} · Верхняя граница (авто): ${fmt(maxVal)}`
                        : `Шаг: ${cfg.scale_type === 'log' ? `×${fmt(step)}` : fmt(step)} · Верхняя граница (авто): ${fmt(maxVal)}`}
                    </div>
                  </>
                )}
              </div>
            )
          })}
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

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => runOcr(null)}
              disabled={ocrLoading || !imageUrl}
              className="text-xs px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700
                text-white disabled:opacity-50 transition-colors"
              title="Распознать все подписи и числа на подложке"
            >
              {ocrLoading ? 'Распознавание…' : 'Распознать всё (OCR)'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOcrError(null)
                setOcrRegion(null)
                setOcrRegionMode(v => !v)
              }}
              disabled={ocrLoading || !imageUrl}
              className={`text-xs px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-50
                ${ocrRegionMode
                  ? 'border-amber-500 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300'
                  : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-amber-400'}`}
              title="Выделить рамкой или кликнуть одну подпись — OCR распознает только её"
            >
              {ocrRegionMode ? 'Отменить выделение' : 'OCR по области'}
            </button>
            <span className="text-[11px] text-gray-400">
              {ocrRegionMode
                ? 'Кликните по подписи или обведите её рамкой на подложке'
                : 'Нажмите на распознанное число, чтобы подставить его в поле X/Y'}
            </span>
          </div>
          {ocrAutoInfo && (
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
              По линиям калибровки автоматически подставлено: {ocrAutoInfo}. Проверьте и при необходимости поправьте.
            </div>
          )}
          {ocrError && (
            <div className="text-xs text-amber-700 dark:text-amber-300
              bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700
              rounded px-3 py-2">
              {ocrError}
            </div>
          )}
          {ocrCandidates.length > 0 && (
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-2 space-y-2">
              <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                Числа у осей ({ocrCandidates.length})
              </div>
              {ocrX.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 w-20 shrink-0">
                    X (снизу/сверху)
                  </span>
                  {ocrX.map(c => (
                    <div key={`ocr-x-${c.idx}`}
                      className="inline-flex items-center gap-1 rounded border border-gray-200 dark:border-gray-700
                        bg-white dark:bg-neutral-800 px-1.5 py-1 text-[11px]">
                      <span className="font-medium text-gray-700 dark:text-gray-200 tabular-nums"
                        title={`Распознано: «${c.origText}»`}>
                        {c.text}
                      </span>
                      <button type="button"
                        onClick={() => setAxisValue('x', 'lower_value', c.num)}
                        className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                        title={`В X: нижняя граница = ${c.num}`}
                      >X↓</button>
                      <button type="button"
                        onClick={() => setAxisValue('x', 'next_value', c.num)}
                        className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                        title={`В X: следующее значение = ${c.num}`}
                      >X→</button>
                    </div>
                  ))}
                </div>
              )}
              {ocrY.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-blue-700 dark:text-blue-300 w-20 shrink-0">
                    Y (слева/справа)
                  </span>
                  {ocrY.map(c => (
                    <div key={`ocr-y-${c.idx}`}
                      className="inline-flex items-center gap-1 rounded border border-gray-200 dark:border-gray-700
                        bg-white dark:bg-neutral-800 px-1.5 py-1 text-[11px]">
                      <span className="font-medium text-gray-700 dark:text-gray-200 tabular-nums"
                        title={`Распознано: «${c.origText}»`}>
                        {c.text}
                      </span>
                      <button type="button"
                        onClick={() => setAxisValue('y', 'lower_value', c.num)}
                        className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                        title={`В Y: нижняя граница = ${c.num}`}
                      >Y↓</button>
                      <button type="button"
                        onClick={() => setAxisValue('y', 'next_value', c.num)}
                        className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                        title={`В Y: следующее значение = ${c.num}`}
                      >Y→</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {ocrAllLabels.length > 0 && (
            <details className="text-[11px] text-gray-500 dark:text-gray-400">
              <summary className="cursor-pointer select-none">
                Все распознанные подписи ({ocrAllLabels.length})
              </summary>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {ocrAllLabels.map((text, i) => (
                  <span key={`ocr-text-${i}`}
                    className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-gray-300">
                    {text}
                  </span>
                ))}
              </div>
            </details>
          )}
        </div>
        </aside>

        <section className="flex-1 min-w-0 min-h-0 flex flex-col gap-2 p-3">
        {zoomToolbar}
        <div
          ref={viewportRef}
          className="flex-1 min-h-0 overflow-auto border border-gray-200 dark:border-gray-700 rounded bg-neutral-50 dark:bg-neutral-900"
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
                  {/* Распознанные OCR области */}
                  {ocrItems.map((item, i) => {
                    const box = normalizeOcrBbox(item?.bbox)
                    if (!box) return null
                    return (
                      <rect key={`ocr-box-${i}`}
                        x={box.x} y={box.y} width={box.w} height={box.h}
                        fill="rgba(245,158,11,0.08)"
                        stroke="#f59e0b"
                        strokeWidth={Math.max(0.6, strokeW * 0.7)}
                        strokeDasharray="3 2"
                        pointerEvents="none"
                      />
                    )
                  })}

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

                  {ocrRegion && (
                    <rect
                      x={ocrRegion.x1} y={ocrRegion.y1}
                      width={Math.max(0, ocrRegion.x2 - ocrRegion.x1)}
                      height={Math.max(0, ocrRegion.y2 - ocrRegion.y1)}
                      fill="rgba(245,158,11,0.16)" stroke="#d97706"
                      strokeWidth={Math.max(0.8, strokeW)}
                      strokeDasharray="5 3" pointerEvents="none"
                    />
                  )}

                  {ocrRegionMode && (
                    <rect
                      x={0} y={0} width={naturalW} height={naturalH}
                      fill="rgba(245,158,11,0.05)"
                      stroke="#f59e0b" strokeWidth={Math.max(1, strokeW)}
                      strokeDasharray="6 4"
                      pointerEvents="all"
                      style={{ cursor: 'crosshair' }}
                      onMouseDown={startOcrRegionSelect}
                    />
                  )}
                </svg>
              )}
            </div>
          </div>
        </div>
        </section>
      </div>
    </Modal>
  )
}
