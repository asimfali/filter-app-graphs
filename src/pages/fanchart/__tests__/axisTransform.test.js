import { describe, it, expect } from 'vitest'
import { compileAxisFormula, createDerivedTransform } from '../axisTransform'

describe('axisTransform — формулы пересчёта осей', () => {
  it('вычисляет формулу с переменными x и t', () => {
    const compiled = compileAxisFormula('x * (273.15 + 20) / (273.15 + t)')
    expect(compiled.error).toBeNull()
    expect(compiled.evaluate(1000, 40)).toBeCloseTo(1000 * 293.15 / 313.15, 6)
  })

  it('поддерживает степень и функции', () => {
    const compiled = compileAxisFormula('sqrt(x^2 + 1)')
    expect(compiled.error).toBeNull()
    expect(compiled.evaluate(3, 20)).toBeCloseTo(Math.sqrt(10), 6)
  })

  it('сообщает об ошибках синтаксиса и неизвестных переменных', () => {
    expect(compileAxisFormula('x +').error).toBeTruthy()
    expect(compileAxisFormula('y * 2').error).toBeTruthy()
    expect(compileAxisFormula('').error).toBeTruthy()
  })

  it('поддерживает температуру основной оси t0', () => {
    const base = { id: 'y', scale_type: 'log', min: 100, max: 5000, temperature: 20 }
    const axis = {
      scale_type: 'log',
      temperature: 400,
      derived: { formula: 'x * (273.15 + t0) / (273.15 + t)' },
    }
    const tr = createDerivedTransform(axis, base)
    expect(tr.error).toBeNull()
    expect(tr.max).toBeCloseTo(5000 * 293.15 / 673.15, 6)
  })

  it('требует температуру, если она используется в формуле', () => {
    const base = { id: 'y', scale_type: 'log', min: 100, max: 5000 }
    const axis = {
      scale_type: 'log',
      temperature: null,
      derived: { formula: 'x * (273.15 + 20) / (273.15 + t)' },
    }
    expect(createDerivedTransform(axis, base).error).toMatch(/температуру/)
    const axisWithBase = {
      scale_type: 'log',
      temperature: 400,
      derived: { formula: 'x * (273.15 + t0) / (273.15 + t)' },
    }
    expect(createDerivedTransform(axisWithBase, base).error).toMatch(/основной оси/)
  })

  it('строит прямой и обратный пересчёт с границами по базовой оси', () => {
    const base = { id: 'y', scale_type: 'log', min: 100, max: 5000 }
    const axis = {
      scale_type: 'log',
      temperature: 40,
      derived: { formula: 'x * (273.15 + 20) / (273.15 + t)' },
    }
    const tr = createDerivedTransform(axis, base)
    const k = 293.15 / 313.15
    expect(tr.error).toBeNull()
    expect(tr.min).toBeCloseTo(100 * k, 6)
    expect(tr.max).toBeCloseTo(5000 * k, 6)
    expect(tr.evaluate(1000)).toBeCloseTo(1000 * k, 6)
    expect(tr.inverse(tr.evaluate(1000))).toBeCloseTo(1000, 5)
  })

  it('поддерживает квадратичную зависимость', () => {
    const base = { id: 'x', scale_type: 'log', min: 1, max: 10 }
    const axis = { scale_type: 'log', temperature: 20, derived: { formula: 'x^2' } }
    const tr = createDerivedTransform(axis, base)
    expect(tr.error).toBeNull()
    expect(tr.min).toBeCloseTo(1)
    expect(tr.max).toBeCloseTo(100)
    expect(tr.evaluate(3)).toBeCloseTo(9)
    expect(tr.inverse(9)).toBeCloseTo(3, 5)
  })

  it('отклоняет немонотонные, пустые и неположительные для log формулы', () => {
    const base = { id: 'y', scale_type: 'log', min: 100, max: 5000, temperature: 20 }
    expect(createDerivedTransform(
      { scale_type: 'log', temperature: 40, derived: { formula: '1 / x' } }, base,
    ).error).toBeTruthy()
    expect(createDerivedTransform(
      { scale_type: 'log', temperature: 40, derived: { formula: 'x - x' } }, base,
    ).error).toBeTruthy()
    expect(createDerivedTransform(
      { scale_type: 'log', temperature: 40, derived: { formula: '' } }, base,
    ).error).toBeTruthy()
  })

  it('отклоняет пересчёт от log-оси с min<=0', () => {
    const brokenBase = { id: 'y', scale_type: 'log', min: 0, max: 5000, temperature: 20 }
    const derived = {
      scale_type: 'log', temperature: 40, derived: { formula: 'x * 2' },
    }
    const tr = createDerivedTransform(derived, brokenBase)
    expect(tr.error).toMatch(/больше 0|положительн/)
  })
})

describe('axisTransform — переменная D (Dрк)', () => {
  const base = { min: 80, max: 333, scale_type: 'log', temperature: 20 }
  const makeAxis = (formula) => ({
    derived: { base_axis: 'y', formula },
    temperature: 600,
  })

  it('подставляет D из переменных формулы', () => {
    const tr = createDerivedTransform(makeAxis('x * (273.15 + t0) / (273.15 + t) / D'), base, { D: 2 })
    expect(tr.error).toBeNull()
    expect(tr.min).toBeCloseTo(80 * 293.15 / 873.15 / 2, 6)
    expect(tr.max).toBeCloseTo(333 * 293.15 / 873.15 / 2, 6)
  })

  it('принимает алиасы Dрк / D_RK в формуле', () => {
    for (const alias of ['Dрк', 'D_RK', 'diam_RK', 'd']) {
      const tr = createDerivedTransform(makeAxis(`x / ${alias}`), base, { D: 2 })
      expect(tr.error).toBeNull()
      expect(tr.min).toBeCloseTo(40, 6)
    }
  })

  it('сообщает, если в формуле используется D, а диаметр не задан', () => {
    const tr = createDerivedTransform(makeAxis('x / D'), base, {})
    expect(tr.error).toMatch(/Dрк/)
    expect(createDerivedTransform(makeAxis('x / D'), base, { D: 0 }).error).toMatch(/Dрк/)
  })
})
