import {
  AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
  AlignLeft, AlignCenter, AlignRight, Combine, SquareMinus, Blend, SquareX, Group, Ungroup
} from 'lucide-react'
import { useStore, type Shape } from '../store'
import { useBoard } from '../board'
import { useLibrary } from '../library'
import { applyBoolean, booleanOps } from '../geometry'
import { canGradient, hasGradient } from '../gradient'
import { toSubs, canCorner } from '../vector'
import CornerBar from './corners'
import { weightName } from '../googleFonts'
import { align, alignments, patchShape } from './actions'
import GradientBar from './GradientBar'
import NumberInput from './NumberInput'
import { IconButton } from './ui'
import { tools } from './ToolStrip'

const alignIcons = [AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal]
const booleanIcons = { Unite: Combine, Subtract: SquareMinus, Intersect: Blend, Exclude: SquareX }
const nodeActions: [string, string, string][] = [
  ['corner', 'Sharp', 'Zero handles (Shift+C)'], ['smooth', 'Smooth', 'Handles in line, lengths independent (Shift+S)'],
  ['symmetric', 'Symmetric', 'Handles mirrored in angle and length (Shift+Y)'], ['auto', 'Auto', 'Curve follows its neighbours by itself (Shift+A)'],
  ['break', 'Break Curve', 'Split the path at the picked node'], ['close', 'Close Curve', 'Join the open ends'],
  ['simplify', 'Smooth Curve', 'Remove redundant nodes'],
  ['insert', 'Add node', 'Add a node between picked nodes (Insert)'], ['delete', 'Delete', 'Delete picked nodes (Delete)']
]

export function TextFields({ s }: { s: Shape }) {
  const fonts = useLibrary((l) => l.fonts), google = useLibrary((l) => l.google)
  const set = (patch: Partial<Shape>) => patchShape(s.id, patch)
  return (
    <>
      <select aria-label="Font" className="input w-32" value={s.font ?? 'sans-serif'} onChange={(e) => {
        const font = e.target.value, weights = google.find((f) => f.family === font)?.weights, weight = s.weight ?? 400
        set({ font, ...(weights && { weight: weights.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a)) }) })
      }}>
        {['sans-serif', 'serif', 'monospace', 'cursive', ...fonts.map((f) => f.name), ...google.map((f) => f.family)].map((f) => <option key={f}>{f}</option>)}
      </select>
      <select aria-label="Weight" className="input" value={s.weight ?? 400} onChange={(e) => set({ weight: Number(e.target.value) })}>
        {(google.find((f) => f.family === s.font)?.weights ?? [300, 400, 700, 900]).map((w) => <option key={w} value={w}>{weightName(w)}</option>)}
      </select>
      <NumberInput className="w-[104px]" label="Font size" value={s.size ?? 24} min={4} max={2000} onChange={(size) => set({ size })} />
      <div className="flex">
        {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([a, Icon]) => (
          <IconButton key={a} label={`Align text ${a}`} on={(s.align ?? 'left') === a} onClick={() => set({ align: a })}><Icon size={14} aria-hidden /></IconButton>
        ))}
      </div>
    </>
  )
}

export default function ContextBar() {
  const { tool, shapes, selected, edit } = useStore()
  const { w, h } = useBoard()
  const picked = shapes.filter((s) => selected.includes(s.id) && !s.hidden)
  const one = picked.length === 1 ? picked[0] : undefined
  const operands = picked.filter((s) => !['text', 'image', 'frame'].includes(s.type)).length
  const gradient = !!one && !one.locked && canGradient(one) && (tool === 'gradient' || (tool === 'select' && hasGradient(one)))
  const info = tools.find((t) => t.id === tool)!
  const group = (value: string | undefined) => edit((all) => all.map((s) => selected.includes(s.id) ? { ...s, group: value, compound: undefined } : s))

  return (
    <div role="toolbar" aria-label="Context" className="bar z-10 h-9 shrink-0 overflow-x-auto border-b border-line px-2">
      <span className="w-[88px] shrink-0 truncate font-semibold">{gradient ? 'Gradient' : one && tool === 'select' ? one.name : info.name}</span>
      <span className="sep" />
      {gradient ? <GradientBar s={one} />
        : tool === 'corner' && one && canCorner(one) ? <CornerBar s={one} />
        : tool === 'node' && one && toSubs(one) ? nodeActions.map(([id, label, tip]) => (
          <button key={id} className="btn" title={tip} onClick={() => window.dispatchEvent(new CustomEvent('node-action', { detail: id }))}>{label}</button>
        ))
        : picked.length && (tool === 'select' || tool === 'text') ? <>
          {one?.type === 'text' && <><TextFields s={one} /><span className="sep" /></>}
          <div className="flex">
            {alignments.map((a, i) => {
              const Icon = alignIcons[i]
              return <IconButton key={a} label={`Align ${a}${picked.length > 1 ? '' : ' to page'}`} onClick={() => align(a)}><Icon size={14} aria-hidden /></IconButton>
            })}
          </div>
          {picked.length > 1 && <>
            <span className="sep" />
            <div className="flex">
              {(Object.keys(booleanOps) as (keyof typeof booleanOps)[]).map((op) => {
                const Icon = booleanIcons[op]
                return <IconButton key={op} label={`${op} (Alt-click keeps the shapes editable)`} disabled={operands < 2} onClick={(e) => applyBoolean(op, e.altKey)}><Icon size={14} aria-hidden /></IconButton>
              })}
            </div>
            <span className="sep" />
            <IconButton label="Group (Ctrl+G)" onClick={() => group(crypto.randomUUID())}><Group size={14} aria-hidden /></IconButton>
          </>}
          {picked.some((s) => s.group) && <IconButton label="Ungroup (Ctrl+Shift+G)" onClick={() => group(undefined)}><Ungroup size={14} aria-hidden /></IconButton>}
          {one && canGradient(one) && !hasGradient(one) && <GradientBar s={one} />}
        </>
        : <span className="whitespace-nowrap text-muted">{tool === 'select' ? `Page ${w} × ${h}` : tool === 'gradient' ? 'Drag across a shape to apply a gradient' : info.hint}</span>}
    </div>
  )
}
