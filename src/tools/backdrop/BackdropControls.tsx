import { useEffect, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Crosshair, Dices } from 'lucide-react'
import ColorPickerWithEyedropper from '../../components/ColorPickerWithEyedropper'
import { BackgroundFields, Row, Section, Slider, Switch, field, pill } from '../shared/ui'
import { presets, randomLook, ratios, type BackdropState, type LayerId } from './types'
import type { UpdateLayer } from './TextLayers'

export type Update = (patch: Partial<BackdropState>) => void
interface Props { state: BackdropState; update: Update }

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

export function CanvasControls({ state, update, onReset }: Props & { onReset: () => void }) {
  return <>
    <div className="flex gap-2">
      <button className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-accent py-2 text-white" onClick={() => update(randomLook(state.mode))}>
        <Dices size={18} aria-hidden /> Randomize
      </button>
      <button className="rounded-xl bg-bg px-4 py-2" onClick={onReset}>Reset</button>
    </div>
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
      <div className="grid grid-cols-5 gap-2">
        {presets.map((p) => (
          <button key={p.name} title={p.name} aria-label={p.name} className="aspect-square rounded-xl border border-line"
            style={{ background: `linear-gradient(135deg, ${p.colors.join(', ')})` }}
            onClick={() => update({ colors: p.colors, third: true, mode: state.mode === 'solid' ? 'linear' : state.mode })} />
        ))}
      </div>
      <BackgroundFields state={state} update={update} />
    </Section>
  </>
}

function Nudge({ id, state, update }: { id: LayerId; state: BackdropState; update: UpdateLayer }) {
  const layer = state[id]
  const by = (dx: number, dy: number) => update(id, { x: layer.x + dx / state.width, y: layer.y + dy / state.height })
  const button = 'grid h-9 flex-1 place-items-center rounded-xl bg-bg'
  return (
    <div role="group" aria-label={`Move ${id}`}>
      <p className="mb-1 text-muted">Move</p>
      <div className="flex gap-1">
        {([['left', ArrowLeft, -4, 0], ['up', ArrowUp, 0, -4], ['down', ArrowDown, 0, 4], ['right', ArrowRight, 4, 0]] as const).map(([name, Arrow, dx, dy]) => (
          <button key={name} className={button} aria-label={`Move ${id} ${name}`} onClick={() => by(dx, dy)}><Arrow size={16} aria-hidden /></button>
        ))}
        <button className={button} aria-label={`Reset ${id} position`} title="Back to preset spot" onClick={() => update(id, { x: 0, y: 0, rotation: 0 })}><Crosshair size={16} aria-hidden /></button>
      </div>
    </div>
  )
}

export function LayerControls({ state, update, updateLayer, hasImage, onFile, onRemove }: Props & { updateLayer: UpdateLayer; hasImage: boolean; onFile: (file?: File) => void; onRemove: () => void }) {
  const { headline, watermark } = state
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
        <Row label="Frame" value={state.frame} onPick={(frame) => update({ frame })} options={[['none', 'None'], ['mac-dark', 'Dark'], ['mac-light', 'Light'], ['glass', 'Glass']]} />
        <button className="w-full rounded-xl bg-bg py-2" onClick={onRemove}>Remove image</button>
      </>}
    </Section>
    <Section title="Headline">
      <Switch label="Show headline" checked={headline.enabled} onChange={(enabled) => updateLayer('headline', { enabled })} />
      {headline.enabled && <>
        <textarea aria-label="Headline" rows={2} className={`${field} resize-none`} value={headline.text} placeholder="Headline" onChange={(e) => updateLayer('headline', { text: e.target.value })} />
        <input aria-label="Subtitle" className={field} value={headline.subtitle} placeholder="Subtitle (optional)" onChange={(e) => updateLayer('headline', { subtitle: e.target.value })} />
        <ColorPickerWithEyedropper label="Text" value={headline.color} onChange={(color) => updateLayer('headline', { color })} />
        <Slider label="Font size" value={headline.size} min={16} max={320} unit="px" onChange={(size) => updateLayer('headline', { size })} />
        <Slider label="Rotation" value={headline.rotation} min={-180} max={180} unit="°" onChange={(rotation) => updateLayer('headline', { rotation })} />
        <Row label="Weight" value={headline.weight} onPick={(weight) => updateLayer('headline', { weight })} options={[[500, 'Medium'], [700, 'Bold'], [800, 'ExtraBold']]} />
        <Row label="Letter spacing" value={headline.spacing} onPick={(spacing) => updateLayer('headline', { spacing })} options={[[-0.03, 'Tight'], [0, 'Normal'], [0.08, 'Wide']]} />
        <Row label="Text shadow" value={headline.shadow} onPick={(shadow) => updateLayer('headline', { shadow })} options={[['none', 'None'], ['soft', 'Soft'], ['strong', 'Strong']]} />
        <Row label="Position" value={headline.position} onPick={(position) => updateLayer('headline', { position, x: 0, y: 0 })} options={[['top', 'Top'], ['center', 'Center'], ['bottom', 'Bottom']]} />
        <Nudge id="headline" state={state} update={updateLayer} />
      </>}
    </Section>
    <Section title="Watermark">
      <Switch label="Show watermark" checked={watermark.enabled} onChange={(enabled) => updateLayer('watermark', { enabled })} />
      {watermark.enabled && <>
        <input aria-label="Watermark text" className={field} value={watermark.text} onChange={(e) => updateLayer('watermark', { text: e.target.value })} />
        <ColorPickerWithEyedropper label="Mark" value={watermark.color} onChange={(color) => updateLayer('watermark', { color })} />
        <Slider label="Opacity" value={watermark.opacity} min={10} max={100} unit="%" onChange={(opacity) => updateLayer('watermark', { opacity })} />
        <Slider label="Size" value={watermark.size} min={12} max={120} unit="px" onChange={(size) => updateLayer('watermark', { size })} />
        <Row label="Corner" value={watermark.corner} onPick={(corner) => updateLayer('watermark', { corner, x: 0, y: 0 })}
          options={[['top-left', '↖'], ['top-right', '↗'], ['bottom-left', '↙'], ['bottom-right', '↘']]} />
        <Nudge id="watermark" state={state} update={updateLayer} />
      </>}
    </Section>
    <p className="text-xs text-muted">Drag text on the canvas to move it, use its handles to resize or rotate, and double-click to edit. Ctrl/⌘ + C copies, Ctrl/⌘ + S downloads.</p>
  </>
}
