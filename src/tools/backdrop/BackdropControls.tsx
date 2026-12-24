import { useEffect, useState, type ReactNode } from 'react'
import { presets, ratios, type BackdropState } from './types'

export type Update = (patch: Partial<BackdropState>) => void
interface Props { state: BackdropState; update: Update }

const field = 'w-full min-w-0 rounded-xl bg-bg px-3 py-2 outline-none focus:ring-2 ring-accent'
const pill = (on: boolean) => `rounded-xl px-2 py-2 ${on ? 'bg-accent text-white' : 'bg-bg'}`

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-2 border-b border-line pb-4 last:border-0">
    <h2 className="font-semibold">{title}</h2>
    {children}
  </section>
)

function Choices<T extends string>({ options, value, onPick }: { options: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1">
      {options.map(([id, label]) => <button key={id} aria-pressed={value === id} className={pill(value === id)} onClick={() => onPick(id)}>{label}</button>)}
    </div>
  )
}

function Slider({ label, value, min, max, unit, onChange }: { label: string; value: number; min: number; max: number; unit: string; onChange: (n: number) => void }) {
  return (
    <label className="block text-muted">{label}: {value}{unit}
      <input type="range" min={min} max={max} value={value} className="w-full" onChange={(e) => onChange(e.target.valueAsNumber)} />
    </label>
  )
}

// Applies on blur or Enter, so typing "1200" does not resize the canvas at "1".
function Dimension({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const commit = () => {
    const n = Math.round(Number(draft))
    const next = n ? Math.min(4096, Math.max(100, n)) : value
    setDraft(String(next))
    onCommit(next)
  }
  return (
    <label className="block text-muted">{label}
      <input type="number" min={100} max={4096} value={draft} className={`${field} mt-1 text-fg`}
        onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
    </label>
  )
}

export function CanvasControls({ state, update }: Props) {
  return <>
    <Section title="Size">
      <div className="grid grid-cols-2 gap-1">
        {ratios.map(([name, ratio, width, height]) => {
          const on = state.width === width && state.height === height
          return (
            <button key={name} aria-pressed={on} className={pill(on)} onClick={() => update({ width, height })}>
              <span className="block">{name}</span><span className="block text-xs opacity-70">{ratio}</span>
            </button>
          )
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Dimension label="Width" value={state.width} onCommit={(width) => update({ width })} />
        <Dimension label="Height" value={state.height} onCommit={(height) => update({ height })} />
      </div>
    </Section>
    <Section title="Background">
      <div className="flex gap-1">
        {([['solid', 'Solid'], ['linear', 'Linear'], ['mesh', 'Mesh']] as const).map(([id, label]) => (
          <button key={id} aria-pressed={state.mode === id} className={`flex-1 ${pill(state.mode === id)}`} onClick={() => update({ mode: id })}>{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-5 gap-2">
        {presets.map((p) => (
          <button key={p.name} title={p.name} aria-label={p.name} className="aspect-square rounded-xl border border-line"
            style={{ background: `linear-gradient(135deg, ${p.colors.join(', ')})` }}
            onClick={() => update({ colors: p.colors, third: true, mode: state.mode === 'solid' ? 'linear' : state.mode })} />
        ))}
      </div>
      <div className="flex gap-2">
        {state.colors.slice(0, state.mode === 'solid' ? 1 : state.third ? 3 : 2).map((color, i) => (
          <input key={i} type="color" aria-label={`Color ${i + 1}`} value={color} className="h-9 min-w-0 flex-1 cursor-pointer bg-transparent"
            onChange={(e) => update({ colors: state.colors.map((old, j) => (j === i ? e.target.value : old)) as BackdropState['colors'] })} />
        ))}
      </div>
      {state.mode !== 'solid' && <>
        <label className="flex items-center gap-2 text-muted">
          <input type="checkbox" checked={state.third} onChange={(e) => update({ third: e.target.checked })} /> Use a third color
        </label>
        <Slider label="Gradient angle" value={state.angle} min={0} max={360} unit="°" onChange={(angle) => update({ angle })} />
      </>}
      <Slider label="Grain" value={state.grain} min={0} max={30} unit="%" onChange={(grain) => update({ grain })} />
    </Section>
  </>
}

export function LayerControls({ state, update, hasImage, onFile, onRemove }: Props & { hasImage: boolean; onFile: (file?: File) => void; onRemove: () => void }) {
  return <>
    <Section title="Screenshot">
      <label className="block cursor-pointer rounded-xl border border-dashed border-muted p-4 text-center focus-within:ring-2 ring-accent">
        {hasImage ? 'Replace image' : 'Upload image'}
        <span className="block text-xs text-muted">or drop it here, or paste with Ctrl+V / ⌘V</span>
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      {hasImage && <>
        <Slider label="Scale" value={state.scale} min={40} max={95} unit="%" onChange={(scale) => update({ scale })} />
        <Slider label="Corner radius" value={state.radius} min={0} max={40} unit="px" onChange={(radius) => update({ radius })} />
        <Slider label="Drop shadow" value={state.shadow} min={0} max={100} unit="%" onChange={(shadow) => update({ shadow })} />
        <Choices value={state.frame} onPick={(frame) => update({ frame })}
          options={[['none', 'No frame'], ['mac-dark', 'macOS dark'], ['mac-light', 'macOS light'], ['glass', 'Glass border']]} />
        <button className="w-full rounded-xl bg-bg py-2" onClick={onRemove}>Remove image</button>
      </>}
    </Section>
    <Section title="Text">
      <div className="flex gap-1">
        {([['off', 'Off'], ['headline', 'Headline'], ['watermark', 'Watermark']] as const).map(([id, label]) => (
          <button key={id} aria-pressed={state.textKind === id} className={`flex-1 ${pill(state.textKind === id)}`}
            onClick={() => update({ textKind: id, textSize: id === 'watermark' ? 28 : 64 })}>{label}</button>
        ))}
      </div>
      {state.textKind !== 'off' && <>
        <input aria-label="Text" className={field} value={state.text} onChange={(e) => update({ text: e.target.value })} />
        <Choices value={state.textColor} onPick={(textColor) => update({ textColor })} options={[['white', 'White'], ['dark', 'Dark']]} />
        <Slider label="Font size" value={state.textSize} min={16} max={160} unit="px" onChange={(textSize) => update({ textSize })} />
      </>}
    </Section>
  </>
}
