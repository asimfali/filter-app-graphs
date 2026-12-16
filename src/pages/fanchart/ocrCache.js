// Кэш результатов OCR подложки по URL изображения: чтобы не гонять tesseract
// заново при повторном открытии калибровки и чтобы подписи были доступны
// в редакторе (выбор метки кривой, выносок и т.п.).

const memory = new Map()
const KEY_PREFIX = 'fanchart_ocr_v1:'

function storageKey(imageUrl) {
  return `${KEY_PREFIX}${String(imageUrl || '')}`
}

export function getCachedOcr(imageUrl) {
  if (!imageUrl) return []
  const url = String(imageUrl)
  if (memory.has(url)) return memory.get(url)
  if (url.startsWith('blob:')) return []
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(storageKey(url))
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          memory.set(url, parsed)
          return parsed
        }
      }
    }
  } catch {
    // localStorage недоступен/переполнен — работаем только в памяти
  }
  return []
}

export function setCachedOcr(imageUrl, items) {
  if (!imageUrl || !Array.isArray(items)) return
  const url = String(imageUrl)
  memory.set(url, items)
  if (url.startsWith('blob:')) return
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(storageKey(url), JSON.stringify(items))
    }
  } catch {
    // ignore quota/private mode
  }
}

export function mergeOcrItems(base, incoming) {
  const out = Array.isArray(base) ? [...base] : []
  const bboxOf = (item) => {
    const b = item?.bbox
    if (Array.isArray(b) && b.length >= 4) {
      const [x1, y1, x2, y2] = b.map(Number)
      if ([x1, y1, x2, y2].every(Number.isFinite)) {
        return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]
      }
    }
    return null
  }
  const overlaps = (a, b) => {
    if (!a || !b) return false
    const ix1 = Math.max(a[0], b[0])
    const iy1 = Math.max(a[1], b[1])
    const ix2 = Math.min(a[2], b[2])
    const iy2 = Math.min(a[3], b[3])
    if (ix2 <= ix1 || iy2 <= iy1) return false
    const inter = (ix2 - ix1) * (iy2 - iy1)
    const areaA = Math.max(1, (a[2] - a[0]) * (a[3] - a[1]))
    const areaB = Math.max(1, (b[2] - b[0]) * (b[3] - b[1]))
    return inter / Math.min(areaA, areaB) >= 0.35
  }
  for (const item of incoming || []) {
    const b = bboxOf(item)
    const idx = out.findIndex(existing => overlaps(bboxOf(existing), b))
    if (idx >= 0) out[idx] = item
    else out.push(item)
  }
  return out
}

export function uniqueOcrLabels(items) {
  const seen = new Set()
  const labels = []
  for (const item of items || []) {
    const text = String(item?.text ?? '').trim()
    if (!text || seen.has(text)) continue
    seen.add(text)
    labels.push(text)
  }
  return labels
}
