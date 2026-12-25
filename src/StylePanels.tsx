import { Shape, Gradient, TextStyle } from './store'
import { fonts, defaultStyle, fitText } from './text'

type Set = (patch: Partial<Shape>) => void
const field = 'w-full min-w-0 rounded-xl bg-bg px-3 py-2 text-fg outline-none focus:ring-2 ring-accent'
const pill = (on: boolean) => `flex-1 rounded-xl py-2 capitalize ${on ? 'bg-accent text-white' : 'bg-bg'}`

export function GradientSection({ s, set }: { s: Shape; set: Set }) {
  const g = s.gradient
  const start = (type: Gradient['type']) => set({
    gradient: g ? { ...g, type } : { type, angle: 90, stops: [
      { offset: 0, color: s.fill ?? '#ffffff', opacity: 1 }, { offset: 1, color: '#3e91ff', opacity: 1 }
    ] }
  })
  const stop = (i: number, patch: Partial<Gradient['stops'][number]>) =>
    set({ gradient: { ...g!, stops: g!.stops.map((st, n) => (n === i ? { ...st, ...patch } : st)) } })
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Gradient</h3>
      <div className="flex gap-1">
        <button aria-pressed={!g} className={pill(!g)} onClick={() => set({ gradient: undefined })}>None</button>
        {(['linear', 'radial'] as const).map((t) => (
          <button key={t} aria-pressed={g?.type === t} className={pill(g?.type === t)} onClick={() => start(t)}>{t}</button>
        ))}
      </div>
      {g && <>
        {g.type === 'linear' && (
          <label className="block text-muted">Angle: {g.angle}°
            <input type="range" min={0} max={360} value={g.angle} className="w-full" onChange={(e) => set({ gradient: { ...g, angle: e.target.valueAsNumber } })} />
          </label>
        )}
        {g.stops.map((st, i) => (
          <div key={i} className="space-y-1 rounded-xl bg-bg p-2">
            <div className="flex items-center justify-between">
              <input type="color" aria-label={`Stop ${i + 1} colour`} value={st.color} className="h-7 w-10 cursor-pointer bg-transparent" onChange={(e) => stop(i, { color: e.target.value })} />
              <button className="text-accent disabled:opacity-40" disabled={g.stops.length < 3} onClick={() => set({ gradient: { ...g, stops: g.stops.filter((_, n) => n !== i) } })}>Remove</button>
            </div>
            {([['offset', 'Position'], ['opacity', 'Opacity']] as const).map(([key, label]) => (
              <label key={key} className="block text-muted">{label}: {Math.round(st[key] * 100)}%
                <input type="range" min={0} max={1} step={0.01} value={st[key]} className="w-full" onChange={(e) => stop(i, { [key]: e.target.valueAsNumber })} />
              </label>
            ))}
          </div>
        ))}
        <button className="w-full rounded-xl bg-bg py-2" onClick={() => set({ gradient: { ...g, stops: [...g.stops, { offset: 0.5, color: '#ffffff', opacity: 1 }] } })}>Add stop</button>
      </>}
    </section>
  )
}

export function TextSection({ s, set }: { s: Shape; set: Set }) {
  const st = s.style ?? defaultStyle
  // every text change also resizes the box
  const apply = (patch: Partial<TextStyle>, text = s.text) => {
    const next = fitText({ ...s, text, style: { ...st, ...patch } })
    set({ text, style: next.style, x: next.x, width: next.width, height: next.height })
  }
  const number = (key: 'fontSize' | 'letterSpacing', label: string, min: number, max: number) => (
    <label className="block text-muted">{label}
      <input type="number" min={min} max={max} value={Math.round(st[key] * 10) / 10} className={`${field} mt-1`}
        onChange={(e) => { const n = e.target.valueAsNumber; if (Number.isFinite(n)) apply({ [key]: Math.max(min, Math.min(max, n)) }) }} />
    </label>
  )
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Text</h3>
      <textarea aria-label="Content" rows={3} className={field} value={s.text} onChange={(e) => apply({}, e.target.value)} />
      <label className="block text-muted">Font
        <select className={`${field} mt-1`} value={st.fontFamily} onChange={(e) => apply({ fontFamily: e.target.value })}>
          {fonts.map((f) => <option key={f}>{f}</option>)}
        </select>
      </label>
      <label className="block text-muted">Weight
        <select className={`${field} mt-1`} value={st.fontWeight} onChange={(e) => apply({ fontWeight: Number(e.target.value) })}>
          {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => <option key={w}>{w}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        {number('fontSize', 'Size', 1, 1000)}
        {number('letterSpacing', 'Spacing', -20, 200)}
      </div>
      <div className="flex gap-1">
        {(['left', 'center', 'right'] as const).map((a) => (
          <button key={a} aria-pressed={st.align === a} className={pill(st.align === a)} onClick={() => apply({ align: a })}>{a}</button>
        ))}
      </div>
    </section>
  )
}
