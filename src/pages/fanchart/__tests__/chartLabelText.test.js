import { describe, it, expect } from 'vitest'
import { splitChartLabelSegments } from '../chartLabelText'

// Удобное представление: нижнеиндексные части записаны как "_v".
function compact(text) {
  return splitChartLabelSegments(text)
    .map(segment => (segment.subscript ? `_${segment.text}` : segment.text))
    .join('')
}

describe('chartLabelText — нижние индексы технических обозначений', () => {
  it('давление: Pv, Pdv и Pst получают нижний индекс', () => {
    expect(compact('Pv, Па')).toBe('P_v, Па')
    expect(compact('Pdv, Па')).toBe('P_dv, Па')
    expect(compact('Pst, Па')).toBe('P_st, Па')
  })

  it('мощность: Nу/Ny и Nвал получают нижний индекс', () => {
    expect(compact('Nу=5,5 кВт')).toBe('N_у=5,5 кВт')
    expect(compact('Ny=0,25 кВт')).toBe('N_y=0,25 кВт')
    expect(compact('Nвал, кВт')).toBe('N_вал, кВт')
  })

  it('диаметр: Dном и Dрк получают нижний индекс, в том числе после дроби', () => {
    expect(compact('D=1,05Dном')).toBe('D=1,05D_ном')
    expect(compact('D/Dном')).toBe('D/D_ном')
    expect(compact('Dрк=250')).toBe('D_рк=250')
  })

  it('единицы, числа, Q, t, η и n не меняются', () => {
    for (const text of ['Q, тыс.м³/ч', 't=400°C', 'η=0,77', 'n=2850 об/мин', 'P=500 Па']) {
      expect(splitChartLabelSegments(text)).toEqual([{ text, subscript: false }])
    }
  })

  it('обозначение внутри слова или перед цифрой не режется', () => {
    for (const text of ['PvRef', 'Pv2', 'Nузел', 'Dном2']) {
      expect(splitChartLabelSegments(text)).toEqual([{ text, subscript: false }])
    }
  })

  it('несколько обозначений в одной строке и пустая строка', () => {
    expect(compact('Pv + Pdv')).toBe('P_v + P_dv')
    expect(compact('D/Dном — Nвал')).toBe('D/D_ном — N_вал')
    expect(splitChartLabelSegments('')).toEqual([])
  })

  it('соседние обычные сегменты склеиваются, индексы остаются отдельными', () => {
    expect(splitChartLabelSegments('Pdv, Па')).toEqual([
      { text: 'P', subscript: false },
      { text: 'dv', subscript: true },
      { text: ', Па', subscript: false },
    ])
  })
})
