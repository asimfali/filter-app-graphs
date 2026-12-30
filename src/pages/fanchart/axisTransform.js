// Пересчёт дополнительных (производных) осей от первичной оси.
// Формула задаёт значение производной оси y по значению базовой оси x
// и температуре t (°C): y = f(x, t). Разбор безопасный, без eval.

const FUNCTIONS = {
  sqrt: { arity: 1, fn: Math.sqrt },
  abs: { arity: 1, fn: Math.abs },
}

// Переменные формул. D — диаметр рабочего колеса (Dрк) графика; допускаем
// несколько написаний (D, Dрк, D_RK, diam_RK).
const VAR_ALIASES = {
  x: 'x',
  t: 't',
  t0: 't0',
  d: 'D',
  dрк: 'D',
  d_rk: 'D',
  drk: 'D',
  diam_rk: 'D',
}

function canonicalVar(name) {
  const key = String(name ?? '').toLowerCase()
  return VAR_ALIASES[key] || null
}

const formulaCache = new Map()

function tokenize(source) {
  const tokens = []
  let i = 0
  while (i < source.length) {
    const ch = source[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (/[0-9.]/.test(ch)) {
      const match = source.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/)
      if (!match) throw new Error(`Некорректное число в позиции ${i + 1}`)
      tokens.push({ type: 'num', value: Number(match[0]) })
      i += match[0].length
      continue
    }
    if (/[A-Za-zА-Яа-яЁё_]/.test(ch)) {
      const match = source.slice(i).match(/^[A-Za-zА-Яа-яЁё_][A-Za-zА-Яа-яЁё0-9_]*/)
      tokens.push({ type: 'id', value: match[0] })
      i += match[0].length
      continue
    }
    if ('+-*/^()'.includes(ch)) {
      tokens.push({ type: 'op', value: ch })
      i++
      continue
    }
    throw new Error(`Недопустимый символ «${ch}»`)
  }
  tokens.push({ type: 'eof', value: '' })
  return tokens
}

class FormulaParser {
  constructor(tokens) {
    this.tokens = tokens
    this.pos = 0
  }

  peek() {
    return this.tokens[this.pos]
  }

  consume(value) {
    const tok = this.peek()
    if (tok.type === 'op' && tok.value === value) {
      this.pos++
      return true
    }
    return false
  }

  expectOp(value) {
    if (!this.consume(value)) {
      const tok = this.peek()
      throw new Error(`Ожидается «${value}», получено «${tok.value || 'конец формулы'}»`)
    }
  }

  parse() {
    if (this.peek().type === 'eof') throw new Error('Пустая формула')
    const node = this.parseAddSub()
    if (this.peek().type !== 'eof') {
      throw new Error(`Лишний символ «${this.peek().value}»`)
    }
    return node
  }

  parseAddSub() {
    let node = this.parseMulDiv()
    for (;;) {
      if (this.consume('+')) node = { type: 'binary', op: '+', left: node, right: this.parseMulDiv() }
      else if (this.consume('-')) node = { type: 'binary', op: '-', left: node, right: this.parseMulDiv() }
      else return node
    }
  }

  parseMulDiv() {
    let node = this.parseUnary()
    for (;;) {
      if (this.consume('*')) node = { type: 'binary', op: '*', left: node, right: this.parseUnary() }
      else if (this.consume('/')) node = { type: 'binary', op: '/', left: node, right: this.parseUnary() }
      else return node
    }
  }

  parseUnary() {
    if (this.consume('-')) return { type: 'unary', op: '-', arg: this.parseUnary() }
    if (this.consume('+')) return this.parseUnary()
    return this.parsePower()
  }

  parsePower() {
    const base = this.parsePrimary()
    if (this.consume('^')) {
      return { type: 'binary', op: '^', left: base, right: this.parseUnary() }
    }
    return base
  }

  parsePrimary() {
    const tok = this.peek()
    if (tok.type === 'num') {
      this.pos++
      return { type: 'num', value: tok.value }
    }
    if (tok.type === 'id') {
      this.pos++
      const varName = canonicalVar(tok.value)
      if (varName) {
        return { type: 'var', name: varName }
      }
      const fn = FUNCTIONS[tok.value]
      if (!fn) throw new Error(`Неизвестная переменная «${tok.value}»`)
      this.expectOp('(')
      const arg = this.parseAddSub()
      this.expectOp(')')
      return { type: 'call', fn: fn.fn, arg }
    }
    if (this.consume('(')) {
      const node = this.parseAddSub()
      this.expectOp(')')
      return node
    }
    throw new Error(`Ожидается выражение, получено «${tok.value || 'конец формулы'}»`)
  }
}

function collectVars(node, vars) {
  if (node.type === 'var') {
    vars[node.name] = true
    return
  }
  if (node.type === 'unary' || node.type === 'call') {
    collectVars(node.arg, vars)
    return
  }
  if (node.type === 'binary') {
    collectVars(node.left, vars)
    collectVars(node.right, vars)
  }
}

function compileNode(node) {
  if (node.type === 'num') return () => node.value
  if (node.type === 'var') {
    if (node.name === 'x') return x => x
    if (node.name === 't') return (x, t) => t
    if (node.name === 't0') return (x, t, t0) => t0
    return (x, t, t0, extra) => (extra ? extra[node.name] : undefined)
  }
  if (node.type === 'unary') {
    const arg = compileNode(node.arg)
    return (x, t, t0, extra) => -arg(x, t, t0, extra)
  }
  if (node.type === 'call') {
    const arg = compileNode(node.arg)
    return (x, t, t0, extra) => node.fn(arg(x, t, t0, extra))
  }
  const left = compileNode(node.left)
  const right = compileNode(node.right)
  switch (node.op) {
    case '+': return (x, t, t0, e) => left(x, t, t0, e) + right(x, t, t0, e)
    case '-': return (x, t, t0, e) => left(x, t, t0, e) - right(x, t, t0, e)
    case '*': return (x, t, t0, e) => left(x, t, t0, e) * right(x, t, t0, e)
    case '/': return (x, t, t0, e) => left(x, t, t0, e) / right(x, t, t0, e)
    case '^': return (x, t, t0, e) => left(x, t, t0, e) ** right(x, t, t0, e)
    default: return () => NaN
  }
}

export function compileAxisFormula(formula) {
  const key = String(formula ?? '').trim()
  if (formulaCache.has(key)) return formulaCache.get(key)
  let result
  try {
    const ast = new FormulaParser(tokenize(key)).parse()
    const vars = {}
    collectVars(ast, vars)
    result = { evaluate: compileNode(ast), error: null, vars }
  } catch (e) {
    result = { evaluate: null, error: e?.message || 'Некорректная формула', vars: {} }
  }
  formulaCache.set(key, result)
  return result
}

/**
 * Строит преобразование производной оси относительно базовой.
 * Возвращает { evaluate, inverse, min, max, error } или null, если
 * у оси нет настроек пересчёта.
 */
export function createDerivedTransform(axis, baseAxis, formulaVars = {}) {
  const derived = axis?.derived
  if (!derived || !baseAxis) return null
  const formula = String(derived.formula ?? '').trim()
  if (!formula) return { error: 'Задайте формулу пересчёта' }
  const compiled = compileAxisFormula(formula)
  if (compiled.error) return { error: compiled.error }
  const extraVars = {}
  if (compiled.vars?.D) {
    const raw = formulaVars?.D ?? formulaVars?.d ?? formulaVars?.diam_RK ?? formulaVars?.diam_rk
    const d = Number(raw)
    if (raw == null || raw === '' || !Number.isFinite(d) || d === 0) {
      return { error: 'Не задан диаметр РК (Dрк) у графика' }
    }
    extraVars.D = d
  }

  const toNumberOrNull = (value) => {
    if (value === null || value === undefined || value === '') return null
    const n = Number(value)
    return Number.isFinite(n) ? n : null
  }
  const temperature = toNumberOrNull(axis.temperature) ?? toNumberOrNull(derived.params?.t)
  const baseTemperature = toNumberOrNull(baseAxis.temperature)
  if (compiled.vars?.t && temperature == null) {
    return { error: 'Укажите температуру этой оси' }
  }
  if (compiled.vars?.t0 && baseTemperature == null) {
    return { error: 'Укажите температуру основной оси' }
  }
  const tValue = temperature ?? 0
  const t0Value = baseTemperature ?? 0
  const evaluate = x => compiled.evaluate(x, tValue, t0Value, extraVars)

  const baseMin = Number(baseAxis.min)
  const baseMax = Number(baseAxis.max)
  if (!Number.isFinite(baseMin) || !Number.isFinite(baseMax) || !(baseMin < baseMax)) {
    return { error: 'Некорректные границы основной оси' }
  }
  if (baseAxis.scale_type === 'log' && !(baseMin > 0 && baseMax > 0)) {
    return { error: 'Для логарифмической шкалы основной оси значения должны быть положительными' }
  }

  const samples = 64
  let prev = evaluate(baseMin)
  if (!Number.isFinite(prev)) {
    return { error: 'Формула не определена на границах основной оси' }
  }
  for (let i = 1; i <= samples; i++) {
    const x = baseMin + (baseMax - baseMin) * i / samples
    const y = evaluate(x)
    if (!Number.isFinite(y)) {
      return { error: 'Формула не определена на домене основной оси' }
    }
    if (!(y > prev)) {
      return { error: 'Формула должна строго возрастать на домене основной оси' }
    }
    prev = y
  }

  const min = evaluate(baseMin)
  const max = evaluate(baseMax)
  if (axis.scale_type === 'log' && !(min > 0 && max > 0)) {
    return { error: 'Для логарифмической шкалы значения должны быть положительными' }
  }

  const inverse = (value) => {
    if (!Number.isFinite(value)) return NaN
    if (value <= min) return baseMin
    if (value >= max) return baseMax
    let lo = baseMin
    let hi = baseMax
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2
      if (evaluate(mid) < value) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }

  return { evaluate, inverse, min, max, error: null }
}
