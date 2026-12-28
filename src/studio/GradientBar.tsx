import { useEffect, useState } from 'react'
import { ArrowLeftRight, Trash2 } from 'lucide-react'
import { useStore, type Shape } from '../store'
import { useGradient, stopsOf, setStop, removeStop, reverse, newGradient, addStop } from '../gradient'
import { patchShape } from './actions'
import NumberInput from './NumberInput'
import { IconButton } from './ui'

export function Hex({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <div className="flex items-center gap-1">
      <input type="color" aria-label={`${label} swatch`} value={value} onChange={(e) => onChange(e.target.value)} className="swatch" />
      <input aria-label={`${label} hex`} className="input w-[68px] uppercase tabular-nums" value={draft} maxLength={7} spellCheck={false}
        onChange={(e) => {
          setDraft(e.target.value)
          const hex = e.target.value.replace(/^#?/, '#')
          if (/^#[0-9a-f]{6}$/i.test(hex)) onChange(hex.toLowerCase())
        }}
        onBlur={() => setDraft(value)} />
    </div>
  )
}

export default function GradientBar({ s }: { s: Shape }) {
  const picked = useGradient((g) => g.stop)
  if (!s.fill || !s.gradient) return (
    <button className="btn" onClick={() => patchShape(s.id, { fill: s.fill ?? '#8e8e93', gradient: newGradient(s) })}>Add gradient</button>
  )
  const stops = stopsOf(s), stop = stops.find((t) => t.key === picked) ?? stops[0]
  const edit = (change: Parameters<typeof setStop>[2], name: string) => patchShape(s.id, setStop(s, stop.key, change), s.id + 'stop' + stop.key + name)
  return (
    <>
      <select aria-label="Gradient type" className="input" value={s.gradient.radial ? 'radial' : 'linear'}
        onChange={(e) => patchShape(s.id, { gradient: newGradient(s, e.target.value === 'radial') })}>
        <option value="linear">Linear</option><option value="radial">Radial</option>
      </select>
      <button className="btn" onClick={() => patchShape(s.id, reverse(s), s.id + 'reverse' + Date.now())}><ArrowLeftRight size={12} aria-hidden />Reverse Gradient</button>
      <span className="sep" />
      <span className="text-muted">Stop</span>
      <Hex label="Stop color" value={stop.color} onChange={(color) => edit({ color }, 'color')} />
      <NumberInput className="w-[108px]" label="Opacity" value={stop.alpha * 100} min={0} max={100} suffix="%" onChange={(n) => edit({ alpha: n / 100 }, 'alpha')} />
      <NumberInput className="w-[96px]" label="Position" value={stop.at * 100} min={0} max={100} suffix="%"
        disabled={typeof stop.key !== 'number'} onChange={(n) => edit({ at: n / 100 }, 'at')} />
      <button className="btn" onClick={() => {
        const added = addStop(s, 0.5)
        patchShape(s.id, added.patch, s.id + 'add' + Date.now())
        useGradient.setState({ id: s.id, stop: added.key })
      }}>Add stop</button>
      <IconButton label="Delete stop (Delete)" disabled={typeof stop.key !== 'number'} onClick={() => {
        if (typeof stop.key !== 'number') return
        patchShape(s.id, removeStop(s, stop.key), s.id + 'remove' + Date.now())
        useGradient.setState({ stop: 'from' })
      }}><Trash2 size={14} aria-hidden /></IconButton>
      <button className="btn" onClick={() => patchShape(s.id, { gradient: undefined })}>Make solid</button>
    </>
  )
}
