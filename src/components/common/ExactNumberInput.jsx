/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from 'react'

// Числовой ввод без ползунка: значение можно набрать точно, в т.ч. несколько
// цифр подряд, не перезаписывая поле на каждом символе.
export default function ExactNumberInput({
  value,
  min = -Infinity,
  max = Infinity,
  step = 1,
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
    const v = parseFloat(String(raw).replace(',', '.'))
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
      type="number"
      min={Number.isFinite(min) ? min : undefined}
      max={Number.isFinite(max) ? max : undefined}
      {...rest}
      step={step}
      value={draft}
      title={title}
      className={className}
      onFocus={() => { focusedRef.current = true }}
      onChange={e => {
        const raw = e.target.value
        setDraft(raw)
        const v = parseFloat(raw.replace(',', '.'))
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
