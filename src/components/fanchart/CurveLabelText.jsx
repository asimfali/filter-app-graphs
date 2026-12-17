/* eslint-disable react/prop-types */

// Рисует текст метки кривой в SVG: в «Nу» буква «у» становится нижним индексом.
export default function CurveLabelText({ text, fontSize = 10 }) {
  const value = String(text ?? '')
  const match = value.match(/N([уy])/)
  if (!match) return value
  const before = value.slice(0, match.index)
  const after = value.slice(match.index + 2)
  const subSize = Math.max(6, fontSize * 0.72)
  const shift = fontSize * 0.25
  return (
    <>
      {before}N
      <tspan dy={shift} fontSize={subSize}>{match[1]}</tspan>
      <tspan dy={-shift}>{after}</tspan>
    </>
  )
}
