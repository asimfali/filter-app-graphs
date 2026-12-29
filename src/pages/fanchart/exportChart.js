import gostFontUrl from '../../assets/fonts/GOST2.304-81TypeB-Regular.woff?url'

export function safeExportFileName(name, fallback = 'graph') {
  const clean = String(name ?? '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
  return clean || fallback
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'))
    reader.readAsDataURL(blob)
  })
}

export function prepareSvgClone(svgEl, options = {}) {
  const clone = svgEl.cloneNode(true)
  const width = Number(svgEl.getAttribute('width')) || 800
  const height = Number(svgEl.getAttribute('height')) || 600
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink')
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  clone.setAttribute('viewBox', `0 0 ${width} ${height}`)

  // Убираем интерактивные/служебные элементы (точки-маркеры, тултипы,
  // подсказки перетаскивания, выбранную точку, трассировку, OCR-рамки).
  clone.querySelectorAll('[data-export-ignore="true"]').forEach(el => el.remove())

  // Восстанавливаем полную непрозрачность кривых/подписей, если в редакторе
  // была выделена одна кривая и остальные приглушены.
  clone.querySelectorAll('[data-export-opacity]').forEach(el => {
    const value = el.getAttribute('data-export-opacity')
    if (value != null) el.setAttribute('opacity', value)
  })

  // Фон для печати/просмотра отдельного SVG (по умолчанию белый).
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  bg.setAttribute('x', '0')
  bg.setAttribute('y', '0')
  bg.setAttribute('width', String(width))
  bg.setAttribute('height', String(height))
  bg.setAttribute('fill', options.background || '#ffffff')
  clone.insertBefore(bg, clone.firstChild)
  return { clone, width, height }
}

async function embedSvgImages(clone) {
  const images = [...clone.querySelectorAll('image')]
  await Promise.all(images.map(async img => {
    const href = img.getAttribute('href') || img.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
    if (!href || href.startsWith('data:')) return
    try {
      const res = await fetch(href, { credentials: 'same-origin' })
      if (!res.ok) return
      const dataUrl = await blobToDataUrl(await res.blob())
      img.setAttribute('href', dataUrl)
      img.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', dataUrl)
    } catch {
      // если картинку не удалось встроить — оставляем ссылку как есть
    }
  }))
}

async function buildFontStyle() {
  try {
    const res = await fetch(gostFontUrl)
    if (!res.ok) return null
    const dataUrl = await blobToDataUrl(await res.blob())
    return `@font-face { font-family: 'GOST Type B'; src: url(${dataUrl}) format('woff'); font-weight: 400; font-style: normal; } .font-gost { font-family: 'GOST Type B', sans-serif; }`
  } catch {
    return null
  }
}

export async function buildExportSvg(svgEl, options = {}) {
  const { clone } = prepareSvgClone(svgEl, options)
  await embedSvgImages(clone)
  const styleText = await buildFontStyle()
  if (styleText) {
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
    style.textContent = styleText
    clone.insertBefore(style, clone.firstChild)
  }
  const xml = new XMLSerializer().serializeToString(clone)
  return `<?xml version="1.0" encoding="UTF-8"?>\n${xml}\n`
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function exportChartSvg(svgEl, filename = 'graph.svg', options = {}) {
  const svgText = await buildExportSvg(svgEl, options)
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
  downloadBlob(blob, filename.endsWith('.svg') ? filename : `${filename}.svg`)
  return blob
}

function loadImageFromUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Не удалось отрисовать SVG в изображение'))
    img.src = url
  })
}

export async function rasterizeSvgToPng(svgText, { width = 2480, dpi = 300, background = '#ffffff' } = {}) {
  const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(svgBlob)
  try {
    const img = await loadImageFromUrl(url)
    const naturalW = img.naturalWidth || width
    const naturalH = img.naturalHeight || Math.round(width * 0.75)
    const scale = width / naturalW
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(naturalW * scale))
    canvas.height = Math.max(1, Math.round(naturalH * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas недоступен')
    ctx.fillStyle = background || '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const pngBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!pngBlob) throw new Error('Не удалось подготовить PNG для PDF')
    return { blob: pngBlob, width: canvas.width, height: canvas.height, dpi }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function exportChartPdfCmyk(
  svgEl,
  baseName,
  api,
  { width = 2480, dpi = 300, background = '#ffffff' } = {},
) {
  const svgText = await buildExportSvg(svgEl, { background })
  const { blob } = await rasterizeSvgToPng(svgText, { width, dpi, background })
  const filename = safeExportFileName(baseName, 'graph')
  const res = await api.fanChartExportPdfCmyk(blob, { dpi, filename })
  if (!res?.ok || !res.blob) {
    const msg = res?.data?.error?.message
      || res?.data?.detail
      || 'Не удалось получить PDF с сервера'
    throw new Error(msg)
  }
  downloadBlob(res.blob, `${filename}.pdf`)
  return res.blob
}
