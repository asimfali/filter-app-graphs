// Разбивает техническую подпись FanChart на обычные и нижнеиндексные части.
// Таблица совпадает с сайтовым lib/catalog/fanChartLabelText.ts.
// Единицы измерения, числа и обозначения вроде Q / t / η / n не трогаем.

const LETTER_RE = /[A-Za-zА-Яа-яЁё]/
const DIGIT_RE = /\d/

const TOKENS = {
  Pdv: { base: 'P', subscript: 'dv' },
  Pst: { base: 'P', subscript: 'st' },
  Pv: { base: 'P', subscript: 'v' },
  Nвал: { base: 'N', subscript: 'вал' },
  Nу: { base: 'N', subscript: 'у' },
  Ny: { base: 'N', subscript: 'y' },
  Dном: { base: 'D', subscript: 'ном' },
  Dрк: { base: 'D', subscript: 'рк' },
}

// Длинные обозначения — раньше коротких, иначе Pdv разрежется как Pv.
const TOKEN_RE = /Pdv|Pst|Pv|Nвал|N[уy]|Dном|Dрк/g

function pushSegment(segments, text, subscript) {
  if (!text) return
  const last = segments[segments.length - 1]
  if (last && last.subscript === subscript) {
    last.text += text
    return
  }
  segments.push({ text, subscript })
}

/**
 * @param {string} text
 * @returns {Array<{text: string, subscript: boolean}>}
 */
export function splitChartLabelSegments(text) {
  const value = String(text ?? '')
  const segments = []
  let lastIndex = 0
  for (const match of value.matchAll(TOKEN_RE)) {
    const raw = match[0]
    const start = match.index
    if (start === undefined) continue
    const end = start + raw.length
    if (start > lastIndex) {
      pushSegment(segments, value.slice(lastIndex, start), false)
    }
    const previous = start > 0 ? value[start - 1] : ''
    const next = end < value.length ? value[end] : ''
    // Обозначение внутри слова или перед цифрой не трогаем:
    // PvRef, Pv2, Nузел, Dном2 остаются как есть.
    const blocked = Boolean(
      (previous && LETTER_RE.test(previous))
      || (next && (LETTER_RE.test(next) || DIGIT_RE.test(next))),
    )
    const token = TOKENS[raw]
    if (!token || blocked) {
      pushSegment(segments, raw, false)
    } else {
      pushSegment(segments, token.base, false)
      pushSegment(segments, token.subscript, true)
    }
    lastIndex = end
  }
  if (lastIndex < value.length) {
    pushSegment(segments, value.slice(lastIndex), false)
  }
  return segments
}
