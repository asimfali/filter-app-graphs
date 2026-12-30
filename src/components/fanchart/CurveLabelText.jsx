/* eslint-disable react/prop-types */
import { Fragment } from 'react'
import { splitChartLabelSegments } from '../../pages/fanchart/chartLabelText'

// Технические обозначения (Pv, Pdv, Pst, Nу, Nвал, Dном, Dрк) показываем
// нижними индексами через <tspan>. Единицы, числа, Q, t, η, n не трогаем;
// без индексов возвращаем исходную строку без обёрток.
export default function CurveLabelText({ text, fontSize = 10 }) {
  const value = String(text ?? '')
  const segments = splitChartLabelSegments(value)
  if (!segments.some(segment => segment.subscript)) return value
  const subSize = Math.max(6, fontSize * 0.72)
  const shift = fontSize * 0.25
  return (
    <>
      {segments.map((segment, index) => {
        if (segment.subscript) {
          return (
            <tspan
              key={index}
              dy={shift}
              fontSize={subSize}
              // Родительский uppercase не должен превращать «v» в «V».
              style={{ textTransform: 'none' }}
            >
              {segment.text}
            </tspan>
          )
        }
        // После индекса возвращаем базовую линию на прежний уровень.
        if (index > 0 && segments[index - 1].subscript) {
          return <tspan key={index} dy={-shift}>{segment.text}</tspan>
        }
        return <Fragment key={index}>{segment.text}</Fragment>
      })}
    </>
  )
}
