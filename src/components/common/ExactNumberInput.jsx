/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from 'react'
import { parseLocaleNumber } from '../../utils/localeNumber'

// Числовой ввод без ползунка: значение можно набрать точно, в т.ч. несколько
// цифр подряд и дробное через точку или запятую («0.1» / «0,1»).
export default function ExactNumberInput({
  value,
  min = -Infinity,
  max = Infinity,
  step = 1,
  allowEmpty = false,
  onCommit,
  className = '',
  title,
  ...rest
}) {
  const [draft, setDraft] = useState(String(value ?? ''))
  const focusedRef = useRef(false)

  useEffect(() => {
    if (!focusedRef.current) setDraft(String(value ?? ''))
  }, [value])

  const commit = (raw) => {
    if (allowEmpty && String(raw).trim() === '') {
      setDraft('')
      if (value !== null && value !== '') onCommit?.(null)
      return
    }
    const v = parseLocaleNumber(raw)
    if (!Number.isFinite(v)) {
      setDraft(String(value ?? ''))
      return
    }
    const clamped = Math.max(min, Math.min(max, v))
    setDraft(String(clamped))
    if (clamped !== value) onCommit?.(clamped)
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      {...rest}
      data-step={step}
      value={draft}
      title={title}
      className={className}
      onFocus={() => { focusedRef.current = true }}
      onChange={e => {
        const raw = e.target.value
        setDraft(raw)
        if (allowEmpty && raw.trim() === '') return
        const v = parseLocaleNumber(raw)
        if (Number.isFinite(v) && v >= min && v <= max) onCommit?.(v)
      }}
      onBlur={e => {
        focusedRef.current = false
        commit(e.target.value)
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          commit(e.currentTarget.value)
          e.currentTarget.blur()
        }
      }}
    />
  )
}
