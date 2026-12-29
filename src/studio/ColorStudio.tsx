import { useEffect, useState, type PointerEvent as PE } from 'react'
import { useStore, Shape } from '../store'

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const toHex = (h: number, s: number, l: number) => '#' + [0, 8, 4].map((n) => {
  const k = (n + h / 30) % 12
  return Math.round(255 * (l - s * Math.min(l, 1 - l) * clamp(Math.min(k - 3, 9 - k), -1))).toString(16).padStart(2, '0')
}).join('')
function toHsl(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b), l = max - d / 2
  const h = !d ? 0 : 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)
  return [h, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]
}
const patch = (p: (s: Shape) => Partial<Shape>, key?: string) => {
  const { selected, edit } = useStore.getState()
  edit((all) => all.map((s) => (selected.includes(s.id) && !s.locked ? { ...s, ...p(s) } : s)), key)
}
const drag = (fn: (x: number, y: number) => void) => ({
  onPointerDown: (e: PE<HTMLElement>) => { e.currentTarget.setPointerCapture(e.pointerId); useStore.getState().begin(); move(e, fn) },
  onPointerMove: (e: PE<HTMLElement>) => { if (e.buttons) move(e, fn) },
  onLostPointerCapture: () => (useStore.getState() as any).end(),
})
const move = (e: PE<HTMLElement>, fn: (x: number, y: number) => void) => {
  const r = e.currentTarget.getBoundingClientRect()
  fn((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
}

// drag the label sideways or type a value
function Scrub({ label, value, min, max, step = 1, set }: { label: string; value: number; min: number; max: number; step?: number; set: (v: number) => void }) {
  const put = (v: number) => set(clamp(Math.round(v / step) * step, min, max))
  return <label className="flex items-center gap-1 text-[11px]">
    <span className="w-12 cursor-ew-resize touch-none select-none" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); useStore.getState().begin() }}
      onPointerMove={(e) => { if (e.buttons) put(value + e.movementX * step) }} onLostPointerCapture={() => (useStore.getState() as any).end()}>{label}</span>
    <input type="number" className="w-full min-w-0 rounded border border-line bg-transparent px-1" value={+value.toFixed(2)} min={min} max={max} step={step} onChange={(e) => put(+e.target.value)} />
  </label>
}

export default function ColorStudio() {
  const { shapes, selected } = useStore()
  const s = shapes.find((i) => selected.includes(i.id))
  const [target, setTarget] = useState<'fill' | 'stroke'>('fill')
  const [hsl, setHsl] = useState([0, 0, 0.5])
  const [saved, setSaved] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('swatches') ?? '[]') } catch { return [] } })
  const color = s?.[target] ?? null
  useEffect(() => { if (color?.length === 7 && color !== toHex(hsl[0], hsl[1], hsl[2])) setHsl(toHsl(color)) }, [color])

  const paint = (c: string | null) => patch((i) => (target === 'fill'
    ? { fill: c, gradient: undefined, aura: undefined }
    : { stroke: c, strokeWidth: c && !i.strokeWidth ? 2 : i.strokeWidth }), 'color')
  const pick = (h: number, sat: number, l: number) => { setHsl([h, sat, l]); paint(toHex(h, sat, l)) }

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).matches('input, textarea, select')) return
      if (e.key.toLowerCase() === 'x') setTarget((t) => (t === 'fill' ? 'stroke' : 'fill'))
      if (e.key === '/') { e.preventDefault(); paint(null) }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [target])

  if (!s) return <p className="border-b border-line p-2 text-[11px]">Select a layer to edit its color.</p>
  const [h, sat, l] = hsl
  const used = [...new Set([...shapes.flatMap((i) => [i.fill, i.stroke]), ...saved].filter(Boolean) as string[])].slice(0, 36)
  const ring = (kind: 'fill' | 'stroke', pos: string) => <button aria-label={`${kind} color (X switches)`} aria-pressed={target === kind} onClick={() => setTarget(kind)}
    className={`absolute h-7 w-7 rounded-full ${pos} ${target === kind ? 'z-10 outline outline-2 outline-sky-400' : ''}`}
    style={kind === 'fill' ? { background: s.fill ?? 'linear-gradient(45deg,#fff 45%,#e33 45% 55%,#fff 55%)' } : { border: `6px solid ${s.stroke ?? '#777'}`, borderStyle: s.stroke ? 'solid' : 'dashed' }} />

  return <section aria-label="Color Studio" className="max-h-[70%] shrink-0 space-y-2 overflow-y-auto border-b border-line p-2">
    <div className="flex gap-2">
      <div className="relative h-11 w-11 shrink-0">{ring('fill', 'left-0 top-0')}{ring('stroke', 'bottom-0 right-0')}
        <button aria-label="No color (/)" className="absolute bottom-0 left-0 text-xs" onClick={() => paint(null)}>⊘</button></div>
      <div className="relative mx-auto h-36 w-36 touch-none rounded-full" style={{ background: 'conic-gradient(red,#ff0,#0f0,#0ff,#00f,#f0f,red)' }}
        {...drag((x, y) => pick((Math.atan2(y - 0.5, x - 0.5) * 180 / Math.PI + 450) % 360, sat || 1, l))}>
        <div className="absolute inset-3 rounded-full bg-panel" />
        <i className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white" style={{ left: `${50 + 46 * Math.sin(h * Math.PI / 180)}%`, top: `${50 - 46 * Math.cos(h * Math.PI / 180)}%` }} />
        <div className="absolute inset-8 touch-none" style={{ background: `linear-gradient(transparent 50%,#000),linear-gradient(#fff,transparent 50%),linear-gradient(90deg,#808080,hsl(${h} 100% 50%))` }}
          onPointerDownCapture={(e) => e.stopPropagation()}>
          <div className="absolute inset-0" {...(() => { const d = drag((x, y) => pick(h, clamp(x), 1 - clamp(y))); return { ...d, onPointerDown: (e: PE<HTMLElement>) => { e.stopPropagation(); d.onPointerDown(e) }, onPointerMove: (e: PE<HTMLElement>) => { e.stopPropagation(); d.onPointerMove(e) } } })()} />
          <i className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white mix-blend-difference" style={{ left: `${sat * 100}%`, top: `${(1 - l) * 100}%` }} />
        </div>
      </div>
    </div>
    <div className="grid grid-cols-2 gap-1">
      <Scrub label="H" value={Math.round(h)} min={0} max={360} set={(v) => pick(v, sat, l)} />
      <Scrub label="S" value={Math.round(sat * 100)} min={0} max={100} set={(v) => pick(h, v / 100, l)} />
      <Scrub label="L" value={Math.round(l * 100)} min={0} max={100} set={(v) => pick(h, sat, v / 100)} />
      <Scrub label="Opacity" value={Math.round((s.opacity ?? 1) * 100)} min={0} max={100} set={(v) => patch(() => ({ opacity: v / 100 }), 'opacity')} />
      <input key={color} aria-label="Hex" className="col-span-2 rounded border border-line bg-transparent px-1 text-[11px]" defaultValue={color ?? ''}
        onChange={(e) => { const m = e.target.value.match(/^#?([0-9a-f]{6})$/i); if (m) paint('#' + m[1].toLowerCase()) }} />
    </div>
    <div className="flex flex-wrap gap-0.5">
      {used.map((c) => <button key={c} aria-label={c} title={c} className="h-[14px] w-[14px] border border-line" style={{ background: c }} onClick={() => paint(c)} />)}
      <button aria-label="Save swatch" className="h-[14px] w-[14px] border border-line text-[11px] leading-3" onClick={() => { if (!color) return; const next = [...new Set([color, ...saved])].slice(0, 24); setSaved(next); try { localStorage.setItem('swatches', JSON.stringify(next)) } catch { /* private mode */ } }}>+</button>
    </div>
    {s.type === 'text' && <div className="grid grid-cols-2 gap-1">
      <Scrub label="Size" value={s.size ?? 24} min={4} max={800} set={(v) => patch((i) => { const k = v / (i.size ?? 24); return { size: v, ...(i.onPath ? {} : { width: i.width * k, height: i.height * k }) } }, 'size')} />
      <Scrub label="Tracking" value={s.spacing ?? 0} min={-50} max={200} step={0.5} set={(v) => patch(() => ({ spacing: v }), 'spacing')} />
      <Scrub label="Leading" value={s.lineHeight ?? 1.2} min={0.5} max={4} step={0.05} set={(v) => patch((i) => ({ lineHeight: v, ...(i.onPath ? {} : { height: i.height * (1 + (v - (i.lineHeight ?? 1.2)) * ((i.text ?? '').split('\n').length - 1) / (((i.text ?? '').split('\n').length - 1) * (i.lineHeight ?? 1.2) + 1.2)) }) }), 'leading')} />
      <Scrub label="Baseline" value={s.baseline ?? 0} min={-400} max={400} set={(v) => patch(() => ({ baseline: v }), 'baseline')} />
    </div>}
  </section>
}
