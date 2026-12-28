// Arithmetic for number fields: + - * / ( ) and decimals. No eval.
export function evaluate(input: string): number | null {
  const tokens = input.replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').match(/\d*\.?\d+|[-+*/()]|\S/g)
  if (!tokens) return null
  let i = 0
  const value = (): number => {
    const t = tokens[i++]
    if (t === '-') return -value()
    if (t === '+') return value()
    if (t === '(') { const v = sum(); return tokens[i++] === ')' ? v : NaN }
    return /^\d*\.?\d+$/.test(t ?? '') ? Number(t) : NaN
  }
  const product = (): number => {
    let v = value()
    while (tokens[i] === '*' || tokens[i] === '/') v = tokens[i++] === '*' ? v * value() : v / value()
    return v
  }
  const sum = (): number => {
    let v = product()
    while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v + product() : v - product()
    return v
  }
  const out = sum()
  return i === tokens.length && Number.isFinite(out) ? out : null
}
