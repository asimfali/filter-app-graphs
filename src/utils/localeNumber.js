// Разбор чисел из полей ввода: принимает и «0.1», и «0,1» (и пробелы-разделители).
export function parseLocaleNumber(value) {
  if (typeof value === 'number') return value
  const raw = String(value ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(',', '.')
  if (!raw) return NaN
  return Number(raw)
}

export function parseIntLocale(value, radix = 10) {
  const n = parseLocaleNumber(value)
  return Number.isFinite(n) ? parseInt(String(n), radix) : NaN
}
