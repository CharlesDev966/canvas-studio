import AutoOutline from './AutoOutline'
import { Fragment, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import Seo from './Seo'
import Canvas from './Canvas'
import SizeMenu from './SizeMenu'
import { facetShape, Facet } from './facet'
import { useStore, Tool, Shape } from './store'
import { applyBoolean, booleanOps, withKids, textSize } from './geometry'
import FxPanel from './FxPanel'
import { canOutline, textToPath } from './fontTools'
import { restoreGoogleFonts, weightName } from './googleFonts'

restoreGoogleFonts()
import AuraFields from './components/AuraFields'
import { defaultAura } from './aura'
import ExportModal from './ExportModal'
import Icon, { type IconName } from './icons'
import { toNodes } from './pen'
import { ObjectTools, Arrange, Library } from './extras'
import { useLibrary } from './library'
import { useBoard, useView, sizes } from './board'

// bottom sheet on phones, floating side panel from 768px up
const sheet = 'fixed inset-x-0 bottom-0 z-30 overflow-auto rounded-t-3xl border border-line bg-panel shadow-xl pb-[calc(1rem+env(safe-area-inset-bottom))] md:absolute md:inset-x-auto md:top-[calc(4rem+env(safe-area-inset-top))] md:bottom-24 md:max-h-none md:rounded-3xl md:pb-4'
const Paint3D = lazy(() => import('./tools/paint3d/Paint3D')) // three.js loads only when opened
const isWide = () => window.matchMedia('(min-width: 768px)').matches

function Tap({ icon, label, ...rest }: { icon: IconName; label: string; on?: boolean; disabled?: boolean; onClick: () => void }) {
  const { on, ...props } = rest
  return (
    <button {...props} aria-label={label} title={label} aria-pressed={on}
      className={`grid h-9 w-9 shrink-0 place-items-center whitespace-nowrap rounded-2xl disabled:opacity-40 ${on ? 'bg-accent text-white' : 'hover:bg-bg'}`}>
      <Icon name={icon} />
    </button>
  )
}

const card = 'absolute bg-panel border border-line rounded-3xl shadow-xl shadow-black/10'
const field = 'w-full min-w-0 rounded-xl bg-bg px-3 py-2 outline-none focus:ring-2 ring-accent'
const tools: [Tool, string, string][] = [
  ['select', 'Select', 'V'], ['rectangle', 'Rectangle', 'R'], ['ellipse', 'Ellipse', 'O'], ['pen', 'Pen', 'P'], ['pencil', 'Pencil', 'B'], ['node', 'Node tool', 'N'], ['text', 'Text', 'T'], ['facet', 'Facet', 'L'], ['frame', 'Frame', 'F']
]

function NumberField({ label, value, min, onCommit }: { label: string; value: number; min?: number; onCommit: (n: number) => void }) {
  const shown = Math.round(value * 100) / 100
  return (
    <label className="block text-muted">
      {label}
      <input
        key={shown} type="number" defaultValue={shown} className={`${field} mt-1 text-fg`}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={(e) => {
          const n = e.currentTarget.valueAsNumber
          if (Number.isFinite(n) && n !== shown) onCommit(min === undefined ? n : Math.max(min, n))
        }}
      />
    </label>
  )
}

function ColorField({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 text-muted">{label}</span>
      <input type="color" aria-label={label} value={value ?? '#000000'} onChange={(e) => onChange(e.target.value)}
        className={`h-8 w-8 cursor-pointer bg-transparent ${value ? '' : 'opacity-30'}`} />
      <span className="flex-1">{value ?? 'None'}</span>
      <button className="text-accent" onClick={() => onChange(value ? null : '#8e8e93')}>{value ? 'Remove' : 'Add'}</button>
    </div>
  )
}

const planeAngles = { top: 90, left: 330, right: 210 } // extrude away from the viewer

function IsoSection({ s, set }: { s: Shape; set: (patch: Partial<Shape>) => void }) {
  const e = s.extrude ?? { depth: 0, count: 20, angle: s.iso ? planeAngles[s.iso] : 30 }
  const extrude = (patch: Partial<typeof e>) => set({ extrude: { ...e, ...patch } })
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Isometric & Extrude</h3>
      <div className="grid grid-cols-4 gap-1">
        {([undefined, 'top', 'left', 'right'] as const).map((p) => (
          <button key={p ?? 'flat'} aria-pressed={s.iso === p} className={`rounded-xl py-2 capitalize ${s.iso === p ? 'bg-accent text-white' : 'bg-bg'}`}
            onClick={() => set({ iso: p, ...(s.extrude && p && { extrude: { ...e, angle: planeAngles[p] } }) })}>
            {p ?? 'flat'}
          </button>
        ))}
      </div>
      {([['depth', 'Extrude depth', 0, 200], ['count', 'Stack count', 1, 100]] as const).map(([key, label, min, max]) => (
        <label key={key} className="block text-muted">{label}: {e[key]}
          <input type="range" min={min} max={max} value={e[key]} className="w-full" onChange={(ev) => extrude({ [key]: ev.target.valueAsNumber })} />
        </label>
      ))}
      <label className="block text-muted">Direction
        <select value={e.angle} className={`${field} mt-1 text-fg`} onChange={(ev) => extrude({ angle: Number(ev.target.value) })}>
          <option value={90}>Down</option><option value={30}>Down right</option><option value={150}>Down left</option>
          <option value={330}>Up right</option><option value={210}>Up left</option>
        </select>
      </label>
    </section>
  )
}

function FacetSection({ s }: { s: Shape }) {
  const edit = useStore((st) => st.edit)
  const run = (key: string, patch: Partial<Facet>) => {
    try {
      // light and strength only repaint; anything else rebuilds the mesh
      const next = s.facet && (key === 'light' || key === 'strength') ? { ...s, facet: { ...s.facet, ...patch } } : facetShape(s, patch)
      edit((all) => all.map((i) => (i.id === s.id ? next : i)), s.id + key)
    } catch { alert('Could not triangulate this shape.') }
  }
  const f = s.facet
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Facet / Low-Poly</h3>
      {!f ? <button className="w-full rounded-xl bg-bg py-2" onClick={() => run('make', {})}>Facet this shape</button> : <>
        {([['light', 'Light angle', 0, 360, 1], ['strength', 'Shading', 0, 1, 0.05], ['density', 'Inner points', 5, 300, 5]] as const).map(([key, label, min, max, step]) => (
          <label key={key} className="block text-muted">{label}: {f[key]}{key === 'light' && '°'}
            <input type="range" min={min} max={max} step={step} value={f[key]} className="w-full" onChange={(e) => run(key, { [key]: e.target.valueAsNumber })} />
          </label>
        ))}
        <div className="flex gap-2">
          <button className="flex-1 rounded-xl bg-bg py-2" onClick={() => run('seed', { seed: f.seed + 1 })}>Shuffle</button>
          <button className="flex-1 rounded-xl bg-bg py-2" onClick={() => edit((all) => all.map((i) => (i.id === s.id ? { ...i, facet: undefined } : i)))}>Remove</button>
        </div>
      </>}
    </section>
  )
}

function Properties() {
  const fonts = useLibrary((l) => l.fonts)
  const google = useLibrary((l) => l.google)
  const [outlining, setOutlining] = useState('')
  const { shapes, selected, edit } = useStore()
  const [exporting, setExporting] = useState(false)
  const s = selected.length === 1 ? shapes.find((i) => i.id === selected[0]) : undefined
  const operands = shapes.filter((i) => selected.includes(i.id) && !i.hidden && !['text', 'image', 'frame'].includes(i.type)).length
  const set = (patch: Partial<Shape>) => s && edit((all) => {
    // resize the text box with its layout so letters are never squashed
    if (s.type === 'text' && ['text', 'font', 'weight', 'lineHeight', 'spacing', 'size', 'align'].some((k) => k in patch)) {
      const old = textSize(s), next = textSize({ ...s, ...patch })
      patch = { ...patch, width: s.width * next.width / old.width, height: s.height * next.height / old.height }
    }
    // moving a frame by number carries its contents
    const kids = s.type === 'frame' ? withKids(all, [s.id]) : []
    const dx = (patch.x ?? s.x) - s.x, dy = (patch.y ?? s.y) - s.y
    return all.map((i) => i.id === s.id ? { ...i, ...patch } : kids.includes(i.id) ? { ...i, x: i.x + dx, y: i.y + dy } : i)
  }, s.id + Object.keys(patch))
  const pair = shapes.filter((i) => selected.includes(i.id))
  const image = pair.find((i) => i.type === 'image' && !i.mask)
  const vector = pair.find((i) => ['rectangle', 'ellipse', 'path', 'pen'].includes(i.type))
  const applyMask = () => {
    if (!image || !vector) return
    // store the shape in the image's own unrotated space
    const a = -image.rotation * Math.PI / 180, cx = image.x + image.width / 2, cy = image.y + image.height / 2
    const dx = vector.x + vector.width / 2 - cx, dy = vector.y + vector.height / 2 - cy
    const mask: Shape = { ...vector, rotation: vector.rotation - image.rotation, iso: undefined, extrude: undefined, facet: undefined,
      x: (cx + dx * Math.cos(a) - dy * Math.sin(a) - vector.width / 2 - image.x) / image.width,
      y: (cy + dx * Math.sin(a) + dy * Math.cos(a) - vector.height / 2 - image.y) / image.height,
      width: vector.width / image.width, height: vector.height / image.height }
    edit((all) => all.filter((i) => i.id !== vector.id).map((i) => i.id === image.id ? { ...i, mask } : i))
    useStore.getState().select([image.id])
  }
  return (
    <aside className={`${sheet} max-h-[40vh] p-4 md:left-auto md:right-3 md:w-60`}>
      <h2 className="mb-3 text-base font-semibold">Properties</h2>
      {!s ? <p className="text-muted">{selected.length ? `${selected.length} shapes selected.` : 'Select a shape to edit it.'}</p> : (
        <div key={s.id} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="X" value={s.x} onCommit={(x) => set({ x })} />
            <NumberField label="Y" value={s.y} onCommit={(y) => set({ y })} />
            <NumberField label="Width" value={s.width} min={1} onCommit={(width) => set({ width })} />
            <NumberField label="Height" value={s.height} min={1} onCommit={(height) => set({ height })} />
            <NumberField label="Rotation" value={s.rotation} onCommit={(rotation) => set({ rotation })} />
            <NumberField label="Stroke width" value={s.strokeWidth} min={0} onCommit={(strokeWidth) => set({ strokeWidth })} />
          </div>
          {!(s.aura && s.fill) && <ColorField label="Fill" value={s.fill} onChange={(fill) => set({ fill })} />}
          {s.fill && !s.facet && <div className="flex gap-2">
            <select aria-label="Fill type" className={field} value={s.aura ? 'aura' : s.gradient ? (s.gradient.radial ? 'radial' : 'linear') : 'solid'}
              onChange={(e) => {
                const type = e.target.value
                if (type === 'aura') set({ aura: defaultAura(), gradient: undefined })
                else set({ aura: undefined, gradient: type === 'solid' ? undefined : { radial: type === 'radial', to: s.gradient?.to ?? '#ffffff' } })
              }}>
              <option value="solid">Solid</option><option value="linear">Linear gradient</option><option value="radial">Radial gradient</option>
              {['rectangle', 'ellipse', 'path', 'pen', 'frame'].includes(s.type) && <option value="aura">Aura</option>}
            </select>
            {s.gradient && <input type="color" aria-label="Gradient end color" value={s.gradient.to} onChange={(e) => set({ gradient: { ...s.gradient!, to: e.target.value } })} />}
          </div>}
          {s.aura && s.fill && !s.facet && <>
            <AuraFields aura={s.aura} onChange={(aura) => set({ aura })} button="rounded-xl bg-bg" />
            <button className="text-accent" onClick={() => set({ fill: null, aura: undefined })}>Remove fill</button>
          </>}
          {s.fill && s.gradient && !s.facet && (() => {
            const g = s.gradient, mid = g.mid ?? []
            const save = (next: typeof mid) => set({ gradient: { ...g, mid: next } })
            const change = (i: number, patch: Partial<typeof mid[number]>) => save(mid.map((m, j) => j === i ? { ...m, ...patch } : m))
            return <div className="space-y-2">
              {mid.map((m, i) => <div key={i} className="flex items-center gap-2">
                <input type="color" aria-label={`Stop ${i + 1} color`} value={m.color} onChange={(e) => change(i, { color: e.target.value })} />
                <input type="range" aria-label={`Stop ${i + 1} position`} min={0.01} max={0.99} step={0.01} value={m.at} className="min-w-0 flex-1" onChange={(e) => change(i, { at: e.target.valueAsNumber })} />
                <button className="text-accent" onClick={() => save(mid.filter((_, j) => j !== i))}>Remove</button>
              </div>)}
              <button className="w-full rounded-xl bg-bg py-2" onClick={() => save([...mid, { color: '#3e91ff', at: 0.5 }])}>Add color stop</button>
            </div>
          })()}
          <ColorField label="Stroke" value={s.stroke} onChange={(stroke) => set({ stroke })} />
          {s.type === 'text' && (
            <label className="block text-muted">Content
              <textarea rows={3} className={`${field} mt-1 text-fg`} value={s.text} onChange={(e) => set({ text: e.target.value })} />
            </label>
          )}
          {s.type === 'text' && <div className="flex gap-2">
            <select aria-label="Font" className={field} value={s.font ?? 'sans-serif'} onChange={(e) => {
              const font = e.target.value, weights = google.find((f) => f.family === font)?.weights, weight = s.weight ?? 400
              set({ font, ...(weights && { weight: weights.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a)) }) })
            }}>
              {['sans-serif', 'serif', 'monospace', 'cursive', ...fonts.map((f) => f.name), ...google.map((f) => f.family)].map((f) => <option key={f}>{f}</option>)}
            </select>
            <select aria-label="Weight" className={field} value={s.weight ?? 400} onChange={(e) => set({ weight: Number(e.target.value) })}>
              {(google.find((f) => f.family === s.font)?.weights ?? [300, 400, 700, 900]).map((w) => <option key={w} value={w}>{weightName(w)}</option>)}
            </select>
          </div>}
          {s.type === 'text' && <>
            <button className="w-full rounded-xl bg-bg py-2 disabled:opacity-40" disabled={!canOutline(s.font) || outlining === 'busy'}
              onClick={() => { setOutlining('busy'); textToPath(s).then(() => setOutlining(''), (e: Error) => setOutlining(e.message)) }}>Convert text to paths</button>
            {!canOutline(s.font) && <p className="text-muted">Pick an imported or Google font to convert.</p>}
            {outlining && outlining !== 'busy' && <p role="alert">{outlining}</p>}
          </>}
          {s.type === 'text' && <div className="grid grid-cols-2 gap-2">
            <NumberField label="Font size" value={s.size ?? 24} min={4} onCommit={(size) => set({ size })} />
            <label className="block text-muted">Alignment
              <select className={`${field} mt-1 text-fg`} value={s.align ?? 'left'} onChange={(e) => set({ align: e.target.value as Shape['align'] })}>
                <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
              </select>
            </label>
            <NumberField label="Line height" value={s.lineHeight ?? 1.2} min={0.5} onCommit={(lineHeight) => set({ lineHeight })} />
            <NumberField label="Letter spacing" value={s.spacing ?? 0} onCommit={(spacing) => set({ spacing })} />
          </div>}
          {!['text', 'image', 'frame'].includes(s.type) && <div className="grid grid-cols-2 gap-2">
            <label className="block text-muted">Stroke cap
              <select className={`${field} mt-1 text-fg`} value={s.cap ?? (s.type === 'pen' ? 'round' : 'butt')} onChange={(e) => set({ cap: e.target.value as Shape['cap'] })}>
                <option value="butt">Butt</option><option value="round">Round</option><option value="square">Square</option>
              </select>
            </label>
            <label className="block text-muted">Stroke join
              <select className={`${field} mt-1 text-fg`} value={s.join ?? (s.type === 'pen' ? 'round' : 'miter')} onChange={(e) => set({ join: e.target.value as Shape['join'] })}>
                <option value="miter">Miter</option><option value="round">Round</option><option value="bevel">Bevel</option>
              </select>
            </label>
          </div>}
          {!['text', 'image', 'frame'].includes(s.type) && <FacetSection s={s} />}
          {!['image', 'frame'].includes(s.type) && <IsoSection s={s} set={set} />}
          <ObjectTools s={s} />
          {s.type === 'frame' && <select aria-label="Frame preset" className={field} value="" onChange={(e) => { const [, width, height] = sizes[Number(e.target.value)]; set({ width, height }) }}>
            <option value="" disabled>Apply a size preset</option>
            {sizes.map(([name, w, h], i) => <option key={name} value={i}>{name}, {w}×{h}</option>)}
          </select>}
        </div>
      )}
      <Arrange />
      {pair.length === 2 && image && vector && <button className="mt-3 w-full rounded-xl bg-accent py-2 text-white" onClick={applyMask}>Mask with Shape</button>}
      {s?.mask && <button className="mt-3 w-full rounded-xl bg-bg py-2" onClick={() => set({ mask: undefined })}>Remove mask</button>}
      <h3 className="mb-2 mt-4 font-semibold">Boolean</h3>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(booleanOps) as (keyof typeof booleanOps)[]).map((op) => (
          <button key={op} disabled={operands < 2} onClick={() => applyBoolean(op)} className="rounded-xl bg-bg px-2 py-2 disabled:opacity-40">{op}</button>
        ))}
      </div>
      <button disabled={!shapes.some((i) => !i.hidden)} onClick={() => setExporting(true)} className="mt-4 w-full rounded-xl bg-accent px-3 py-2 text-white disabled:opacity-40">
        Export {selected.length ? 'selection' : 'all'}…
      </button>
      {exporting && <ExportModal onClose={() => setExporting(false)} />}
      <FxPanel />
    </aside>
  )
}

const nodeActions: [string, string, string][] = [
  ['corner', 'Corner', 'Sharp point, no handles (Shift+C)'], ['smooth', 'Smooth', 'Round the point into a curve (Shift+S)'],
  ['symmetric', 'Symmetric', 'Both handles equal and opposite (Shift+Y)'], ['auto', 'Auto', 'Curve follows its neighbours by itself (Shift+A)'],
  ['insert', 'Add node', 'Add a node between picked nodes (Insert)'], ['delete', 'Delete', 'Delete picked nodes (Delete)']
]

// Shown while the node tool has an editable shape. Nothing picked means the buttons act on every node.
function NodeBar() {
  const { tool, shapes, selected } = useStore()
  const one = selected.length === 1 ? shapes.find((i) => i.id === selected[0]) : undefined
  if (tool !== 'node' || !one || !toNodes(one)) return null
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-10 flex justify-center">
      <div role="toolbar" aria-label="Node actions" className="pointer-events-auto flex max-w-[94vw] flex-col items-center gap-1 rounded-3xl border border-line bg-panel px-2 py-2 shadow-xl shadow-black/10">
        <div className="flex max-w-full gap-1 overflow-x-auto">
          {nodeActions.map(([id, label, tip], i) => (
            <span key={id} className="flex shrink-0 items-center gap-1">
              {i === 4 && <span aria-hidden className="mx-1 h-5 w-px bg-line" />}
              <button title={tip} onClick={() => window.dispatchEvent(new CustomEvent('node-action', { detail: id }))}
                className="whitespace-nowrap rounded-2xl px-3 py-2 hover:bg-bg">{label}</button>
            </span>
          ))}
        </div>
        <p className="hidden px-2 text-xs text-muted md:block">Drag a curve to bend it · double-click a curve to add a node · double-click a node to switch corner and smooth</p>
      </div>
    </div>
  )
}

export default function Studio() {
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 's') return
      e.preventDefault()
      if (!document.querySelector('dialog[open]')) setSaving(true)
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])
  const { tool, setTool, shapes, selected, select, edit, snap, toggleSnap, undo, redo, past, future } = useStore()
  const [paint3d, setPaint3d] = useState(false)
  const grid = useBoard((b) => b.grid)
  const reorder = (from: string, to: string) => edit((all) => {
    const next = [...all], a = next.findIndex((i) => i.id === from), b = next.findIndex((i) => i.id === to)
    if (a >= 0 && b >= 0) next.splice(b, 0, ...next.splice(a, 1))
    return next
  })
  const [open, setOpen] = useState(isWide)
  const { bar, wheel } = useView()
  const picked = selected.join()
  // move the selection one step, or delete one layer
  const shift = (ids: string[], step: 1 | -1) => edit((all) => {
    const next = [...all]
    const order = next.map((_, i) => i)
    if (step > 0) order.reverse()
    for (const i of order) {
      const j = i + step
      if (ids.includes(next[i]?.id) && next[j] && !ids.includes(next[j].id)) [next[i], next[j]] = [next[j], next[i]]
    }
    return next
  })
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches('input, textarea')) return
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') { e.preventDefault(); setOpen((o) => !o) }
      if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); shift(useStore.getState().selected, e.key === 'PageUp' ? 1 : -1) }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const [props, setProps] = useState(isWide)
  // phones show one sheet at a time
  useEffect(() => { if (props) window.dispatchEvent(new Event('canvas-reveal')) }, [props, picked])
  const toggleLayers = () => { setOpen(!open); if (!isWide()) setProps(false) }
  const toggleProps = () => { setProps(!props); if (!isWide()) setOpen(false) }
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const toggleTheme = () => { document.documentElement.classList.toggle('dark', !dark); setDark(!dark) }

  return (
    <main className="relative h-full">
      <Seo page="studio" />
      <Canvas />
      {paint3d && <Suspense fallback={null}><Paint3D onClose={() => setPaint3d(false)} /></Suspense>}
      {saving && <ExportModal onClose={() => setSaving(false)} />}
      <h1 className="sr-only">Cloudie vector design studio</h1>
      <p className="sr-only">Draw shapes, add print effects and export PNG, SVG, GIF or stickers in your browser.</p>
      <div className="absolute right-3 top-3 z-10 hidden gap-2 min-[1760px]:flex">
        {([['/backdrop', 'Backdrop'], ['/bento', 'Bento Grid'], ['/vector-trace', 'Trace'], ['/store-shots', 'Store'], ['/logo-grid', 'Logo']] as const).map(([to, name]) => (
          <Link key={to} to={to} className="rounded-3xl border border-line bg-panel px-4 py-2 shadow-xl shadow-black/10">{name}</Link>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-x-2 top-[calc(0.5rem+env(safe-area-inset-top))] z-20 flex flex-col items-center md:inset-x-0">
        <header className={`pointer-events-auto flex items-center gap-2 rounded-3xl border border-line bg-panel px-3 py-2 shadow-xl shadow-black/10 ${bar ? 'w-full justify-between overflow-x-auto md:w-auto md:max-w-[94vw]' : ''}`}>
          <img src="/icon-192.png" alt="Cloudie" className="hidden h-8 w-8 shrink-0 rounded-xl md:block" />
          <Tap icon="layers" label="Layers" on={open} onClick={toggleLayers} />
          {bar && <>
            <Tap icon="undo" label="Undo" disabled={!past.length} onClick={undo} />
            <Tap icon="redo" label="Redo" disabled={!future.length} onClick={redo} />
            <Tap icon="snap" label="Snap to grid" on={snap} onClick={toggleSnap} />
            <Tap icon="grid" label="Show grid" on={grid} onClick={() => useBoard.setState({ grid: !grid })} />
            <SizeMenu />
            <Tap icon={dark ? 'sun' : 'moon'} label={dark ? 'Light mode' : 'Dark mode'} onClick={toggleTheme} />
          </>}
          <Tap icon="props" label="Properties" on={props} onClick={toggleProps} />
        </header>
        <button aria-label={bar ? 'Collapse top bar' : 'Expand top bar'} aria-expanded={bar} title={bar ? 'Collapse top bar' : 'Expand top bar'}
          onClick={() => useView.setState({ bar: !bar })}
          className="pointer-events-auto -mt-px grid h-5 w-12 place-items-center rounded-b-2xl border border-t-0 border-line bg-panel text-muted shadow-lg shadow-black/10 hover:text-fg">
          <span className={bar ? 'rotate-180' : ''}><Icon name="chevron" size={14} /></span>
        </button>
      </div>
      {open && <div aria-hidden className="fixed inset-0 z-20 bg-black/30 md:hidden" onClick={() => { setOpen(false); setProps(false) }} />}
      {open && (
        <nav className={`${sheet} max-h-[55vh] p-2 md:left-3 md:right-auto md:w-60`}>
          <h2 className="p-2 text-base font-semibold">Layers</h2>
          {!shapes.length && <p className="px-2 text-muted">Draw a shape to add a layer.</p>}
          {[...shapes].reverse().map((s) => (
            <div key={s.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', s.id)}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); reorder(e.dataTransfer.getData('text/plain'), s.id) }}
              className={`flex items-center rounded-2xl ${selected.includes(s.id) ? 'bg-accent text-white' : 'hover:bg-bg'}`}>
              <button className={`min-w-0 flex-1 truncate px-3 py-2 text-left ${s.hidden ? 'opacity-40' : ''}`}
                onClick={(e) => !s.locked && select(!e.shiftKey ? [s.id] : selected.includes(s.id) ? selected.filter((i) => i !== s.id) : [...selected, s.id])}>
                {s.name}
              </button>
              {([['▲', 'Move up', () => shift([s.id], 1)], ['▼', 'Move down', () => shift([s.id], -1)],
                [<span className={s.locked ? '' : 'opacity-60'}><Icon name={s.locked ? 'lock' : 'unlock'} size={14} /></span>, s.locked ? 'Unlock' : 'Lock', () => { edit((all) => all.map((i) => (i.id === s.id ? { ...i, locked: !i.locked } : i))); select(selected.filter((i) => i !== s.id)) }],
                ['✕', 'Delete', () => { edit((all) => all.filter((i) => i.id !== s.id)); select(selected.filter((i) => i !== s.id)) }]] as [ReactNode, string, () => void][]).map(([icon, label, run]) => (
                <button key={label} className="grid place-items-center px-1 py-2 text-xs" aria-label={`${label} ${s.name}`} title={label} onClick={run}>{icon}</button>
              ))}
              <button className="px-2 py-2 text-xs" aria-label={`${s.hidden ? 'Show' : 'Hide'} ${s.name}`}
                onClick={() => { edit((all) => all.map((i) => (i.id === s.id ? { ...i, hidden: !i.hidden } : i))); select(selected.filter((i) => i !== s.id)) }}>
                {s.hidden ? 'Show' : 'Hide'}
              </button>
            </div>
          ))}
          <Library />
          <h2 className="mb-1 mt-4 font-semibold">Tools</h2>
          <button onClick={() => setPaint3d(true)} className="mb-2 block w-full rounded-2xl bg-bg px-3 py-2 text-left">3D Paint<span className="block text-xs text-muted">Render 3D models onto the canvas</span></button>
          {([['/backdrop', 'Backdrop', 'Frame screenshots on gradients'], ['/bento', 'Bento Grid', 'Stats and images in one graphic'], ['/vector-trace', 'Vector Trace', 'Turn images into editable SVG'], ['/store-shots', 'Store Shots', 'App Store and Play screenshots'], ['/logo-grid', 'Logo Grid', 'Geometric logo maker']] as const).map(([to, name, about]) => (
            <Link key={to} to={to} className="mb-2 block rounded-2xl bg-bg px-3 py-2">{name}<span className="block text-xs text-muted">{about}</span></Link>
          ))}
        </nav>
      )}
      {props && <Properties />}
      <div className="absolute bottom-4 left-3 z-10 hidden gap-1 rounded-3xl border border-line bg-panel p-1 shadow-xl shadow-black/10 md:flex">
        {([['Zoom out (-)', '−', 0.8], ['Zoom in (+)', '+', 1.25]] as const).map(([label, sign, factor]) => (
          <button key={label} aria-label={label} title={label} className="h-10 w-10 rounded-2xl text-xl hover:bg-bg"
            onClick={() => window.dispatchEvent(new CustomEvent('canvas-zoom', { detail: factor }))}>{sign}</button>
        ))}
        <button aria-label="Mouse wheel" aria-pressed={wheel === 'zoom'} title={wheel === 'zoom' ? 'Mouse wheel zooms. Click to make it scroll.' : 'Mouse wheel scrolls. Click to make it zoom.'}
          className={`grid h-10 w-10 place-items-center rounded-2xl ${wheel === 'zoom' ? 'bg-accent text-white' : 'hover:bg-bg'}`}
          onClick={() => useView.setState({ wheel: wheel === 'zoom' ? 'scroll' : 'zoom' })}><Icon name="mouse" /></button>
      </div>
      <NodeBar />
      <AutoOutline />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div role="toolbar" aria-label="Tools" className="pointer-events-auto flex max-w-[94vw] flex-nowrap gap-1 overflow-x-auto rounded-3xl border border-line bg-panel px-2 py-2 shadow-xl shadow-black/10">
          {tools.map(([id, label, key]) => (
            <Fragment key={id}>
              <button title={`${label} (${key})`} aria-label={label} aria-pressed={tool === id} onClick={() => setTool(id)}
                className={`shrink-0 whitespace-nowrap rounded-2xl p-3 ${tool === id ? 'bg-accent text-white' : 'hover:bg-bg'}`}>
                <Icon name={id} />
              </button>
              {/* second in the row, so it is on screen on narrow phones */}
              {id === 'select' && (
                <label title="Import image" className="shrink-0 cursor-pointer rounded-2xl p-3 ring-accent focus-within:ring-2 hover:bg-bg">
                  <Icon name="image" />
                  <input type="file" accept="image/*" multiple aria-label="Import image" className="sr-only"
                    onChange={(e) => {
                      window.dispatchEvent(new CustomEvent('canvas-import', { detail: Array.from(e.target.files ?? []) }))
                      e.target.value = ''
                    }} />
                </label>
              )}
            </Fragment>
          ))}
        </div>
      </div>
    </main>
  )
}
