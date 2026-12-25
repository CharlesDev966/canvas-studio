export type Shape = 'square' | 'quarter' | 'half' | 'circle' | 'triangle'
export type Cell = { shape: Shape; rot: number; color: string }
export type Cells = Record<string, Cell>
export type Grid = number | 'iso'
export type Mirror = 'off' | 'h' | 'v' | 'both'

// isometric lattice: 10 columns of triangles with vertical edges, 17 half-steps tall
const COLS = 10, ROWS = 17, W = 72, S = (W * 2) / Math.sqrt(3)
const OX = (800 - COLS * W) / 2, OY = (800 - ((ROWS + 1) * S) / 2) / 2
export function isoPoints(c: number, r: number) {
  const x = OX + c * W, y = OY + (r * S) / 2
  return (c + r) % 2 === 0 ? [[x, y], [x, y + S], [x + W, y + S / 2]] : [[x + W, y], [x + W, y + S], [x, y + S / 2]]
}
export const isoKeys = Array.from({ length: COLS * ROWS }, (_, i) => `${i % COLS},${Math.floor(i / COLS)}`)

export function cellAt(grid: Grid, x: number, y: number) {
  if (grid !== 'iso') {
    const c = Math.floor((x * grid) / 800), r = Math.floor((y * grid) / 800)
    return c >= 0 && r >= 0 && c < grid && r < grid ? `${c},${r}` : null
  }
  return isoKeys.find((key) => {
    const [a, b, c] = isoPoints(...(key.split(',').map(Number) as [number, number]))
    const side = (p: number[], q: number[]) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])
    const s = [side(a, b), side(b, c), side(c, a)]
    return s.every((v) => v >= 0) || s.every((v) => v <= 0)
  }) ?? null
}

// the cell and its reflections, with shape orientation flipped to match
export function mirrored(grid: Grid, key: string, cell: Cell | null, mirror: Mirror): [string, Cell | null][] {
  const [c, r] = key.split(',').map(Number)
  const flip = (axis: 'x' | 'y', rot: number, shape: Shape) => {
    const table = shape === 'half' ? (axis === 'x' ? [0, 3, 2, 1] : [2, 1, 0, 3]) : axis === 'x' ? [1, 0, 3, 2] : [3, 2, 1, 0]
    return table[rot]
  }
  const cols = grid === 'iso' ? COLS : grid, rows = grid === 'iso' ? ROWS : grid
  let out: [number, number, Cell | null][] = [[c, r, cell]]
  if (mirror === 'h' || mirror === 'both') out = out.concat(out.map(([a, b, v]) => [cols - 1 - a, b, v && { ...v, rot: flip('x', v.rot, v.shape) }]))
  if (mirror === 'v' || mirror === 'both') out = out.concat(out.map(([a, b, v]) => [a, rows - 1 - b, v && { ...v, rot: flip('y', v.rot, v.shape) }]))
  return out.map(([a, b, v]) => [`${a},${b}`, v])
}

export function pathOf(grid: Grid, key: string, cell: Cell, gap: number) {
  const [c, r] = key.split(',').map(Number)
  if (grid === 'iso') {
    const p = isoPoints(c, r), mx = (p[0][0] + p[1][0] + p[2][0]) / 3, my = (p[0][1] + p[1][1] + p[2][1]) / 3
    const k = 1 - gap / (S * 0.29)
    return 'M' + p.map(([x, y]) => `${mx + (x - mx) * k} ${my + (y - my) * k}`).join('L') + 'Z'
  }
  const step = 800 / grid, size = step - gap, x = c * step + gap / 2, y = r * step + gap / 2
  const at = (u: number, v: number) => {
    for (let i = 0; i < cell.rot; i++) [u, v] = [1 - v, u]
    return `${x + u * size} ${y + v * size}`
  }
  const arc = (radius: number, u: number, v: number) => `A${radius * size} ${radius * size} 0 0 1 ${at(u, v)}`
  return {
    square: () => `M${at(0, 0)}L${at(1, 0)}L${at(1, 1)}L${at(0, 1)}Z`,
    quarter: () => `M${at(0, 0)}L${at(1, 0)}${arc(1, 0, 1)}Z`,
    half: () => `M${at(0, 1)}${arc(0.5, 0.5, 0.5)}${arc(0.5, 1, 1)}Z`,
    circle: () => `M${at(0, 0.5)}${arc(0.5, 1, 0.5)}${arc(0.5, 0, 0.5)}Z`,
    triangle: () => `M${at(0, 0)}L${at(1, 0)}L${at(0, 1)}Z`
  }[cell.shape]()
}

// "q0" = quarter rotated 0, "." = empty
const read = (rows: string[], color: string) => {
  const cells: Cells = {}, names: Record<string, Shape> = { s: 'square', q: 'quarter', h: 'half', c: 'circle', t: 'triangle' }
  rows.forEach((row, r) => row.split(' ').forEach((code, c) => { if (code !== '..') cells[`${c},${r}`] = { shape: names[code[0]], rot: Number(code[1]), color } }))
  return cells
}
const cube = () => {
  const cells: Cells = {}, cx = OX + 5 * W, cy = OY + (9 * S) / 2
  isoKeys.forEach((key) => {
    const p = isoPoints(...(key.split(',').map(Number) as [number, number]))
    const x = (p[0][0] + p[1][0] + p[2][0]) / 3 - cx, y = (p[0][1] + p[1][1] + p[2][1]) / 3 - cy
    if (Math.max(Math.abs(x), Math.abs(x / 2 + (y * Math.sqrt(3)) / 2), Math.abs(-x / 2 + (y * Math.sqrt(3)) / 2)) > (3 * S * Math.sqrt(3)) / 2) return
    const angle = (Math.atan2(y, x) * 180) / Math.PI
    cells[key] = { shape: 'triangle', rot: 0, color: angle < -30 && angle > -150 ? '#818cf8' : angle >= -30 && angle < 90 ? '#3730a3' : '#4f46e5' }
  })
  return cells
}
export const templates: [string, Grid, () => Cells][] = [
  ['Monogram', 6, () => read(['.. .. .. .. .. ..', '.. q2 s0 s0 q3 ..', '.. s0 .. .. .. ..', '.. s0 .. .. .. ..', '.. q1 s0 s0 q0 ..'].map((r, i) => (i ? r : r)), '#111827')],
  ['Bauhaus Wave', 6, () => read(['.. .. .. .. .. ..', 'q2 q3 .. q2 q3 ..', 'q1 s0 q3 q1 s0 q3', '.. q1 s0 q3 q1 s0', 'h0 h0 h0 h0 h0 h0'], '#e11d48')],
  ['Iso Cube', 'iso', cube]
]
