import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { Box, Link2, Unlink2 } from 'lucide-react'
import { useStore, type Shape } from '../store'
import { useBoard, sizes } from '../board'
import { facetShape, type Facet } from '../facet'
import { canOutline, textToPath } from '../fontTools'
import { canGradient, hasGradient, newGradient, stopsOf, useGradient, setStop } from '../gradient'
import { defaultAura } from '../aura'
import AuraFields from '../components/AuraFields'
import LayersPanel from '../LayersPanel'
import FxPanel from '../FxPanel'
import ExportModal from '../ExportModal'
import { ObjectTools, Arrange, Library } from '../extras'
import { patchShape } from './actions'
import { Hex } from './GradientBar'
import { TextFields } from './ContextBar'
import NumberInput from './NumberInput'
import { IconButton, Section } from './ui'

const Object3DPanel = lazy(() => import('../tools/object3d/Object3DPanel'))
const Paint3D = lazy(() => import('../tools/paint3d/Paint3D')) // three.js loads only when opened

export const pages = [['/backdrop', 'Backdrop'], ['/bento', 'Bento Grid'], ['/vector-trace', 'Trace'], ['/store-shots', 'Store'], ['/logo-grid', 'Logo']] as const

function Transform({ s }: { s: Shape }) {
  const [lock, setLock] = useState(false)
  const set = (patch: Partial<Shape>) => patchShape(s.id, patch)
  const resize = (side: 'width' | 'height', n: number) => {
    const other = side === 'width' ? 'height' : 'width'
    set({ [side]: n, ...(lock && s[side] > 0 && { [other]: s[other] * n / s[side] }) })
  }
  const frame = s.type === 'frame'
  return (
    <div className="grid grid-cols-[1fr_1fr_24px] items-center gap-1">
      <NumberInput label="X" value={s.x} onChange={(x) => set({ x })} /><NumberInput label="Y" value={s.y} onChange={(y) => set({ y })} /><span />
      <NumberInput label="W" value={s.width} min={1} onChange={(n) => resize('width', n)} />
      <NumberInput label="H" value={s.height} min={1} onChange={(n) => resize('height', n)} />
      <IconButton label="Lock aspect ratio" on={lock} onClick={() => setLock(!lock)}>{lock ? <Link2 size={14} aria-hidden /> : <Unlink2 size={14} aria-hidden />}</IconButton>
      <NumberInput label="R" title="Rotation" suffix="°" disabled={frame} value={s.rotation} min={-360} max={360} onChange={(rotation) => set({ rotation })} />
      <NumberInput label="S" title="Shear" suffix="°" disabled={frame} value={s.shear ?? 0} min={-75} max={75} step={0.5} onChange={(shear) => set({ shear: shear || undefined })} />
    </div>
  )
}

function Color({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 text-muted">{label}</span>
      {value ? <Hex label={label} value={value} onChange={onChange} /> : <span className="text-muted">None</span>}
      <button className="btn ml-auto" onClick={() => onChange(value ? null : '#8e8e93')}>{value ? 'Remove' : 'Add'}</button>
    </div>
  )
}

function Select({ label, value, options, onChange }: { label: string; value: string | number; options: (readonly [string | number, string])[]; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2"><span className="w-20 shrink-0 text-muted">{label}</span>
      <select className="input min-w-0 flex-1" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
      </select>
    </label>
  )
}

function Appearance({ s }: { s: Shape }) {
  const picked = useGradient((g) => g.stop)
  const set = (patch: Partial<Shape>) => patchShape(s.id, patch)
  const stops = hasGradient(s) ? stopsOf(s) : null
  const stop = stops && (stops.find((t) => t.key === picked) ?? stops[0])
  return (
    <>
      <div className="flex gap-1">
        <NumberInput className="flex-1" label="Opacity" suffix="%" value={s.opacity ?? 100} min={0} max={100} onChange={(opacity) => set({ opacity })} />
        <select aria-label="Blend mode" className="input flex-1" value={s.blend ?? 'normal'} onChange={(e) => set({ blend: e.target.value })}>
          {['normal', 'multiply', 'screen', 'overlay', 'soft-light', 'darken', 'lighten'].map((m) => <option key={m}>{m}</option>)}
        </select>
      </div>
      {s.type !== 'image' && <>
        {!(s.aura && s.fill) && (stop
          ? <Color label="Fill" value={stop.color} onChange={(color) => color ? patchShape(s.id, setStop(s, stop.key, { color }), s.id + 'stop' + stop.key + 'color') : set({ fill: null, gradient: undefined })} />
          : <Color label="Fill" value={s.fill} onChange={(fill) => set({ fill })} />)}
        {s.fill && !s.facet && <Select label="Fill type" value={s.aura ? 'aura' : s.gradient ? (s.gradient.radial ? 'radial' : 'linear') : 'solid'}
          options={[['solid', 'Solid'], ['linear', 'Linear gradient'], ['radial', 'Radial gradient'], ...(['rectangle', 'ellipse', 'path', 'pen', 'frame'].includes(s.type) ? [['aura', 'Aura'] as const] : [])]}
          onChange={(type) => {
            if (type === 'aura') set({ aura: defaultAura(), gradient: undefined })
            else set({ aura: undefined, gradient: type === 'solid' ? undefined : newGradient(s, type === 'radial') })
          }} />}
        {hasGradient(s) && canGradient(s) && <button className="btn w-full" onClick={() => useStore.getState().setTool('gradient')}>Edit gradient on canvas (G)</button>}
        {s.aura && s.fill && !s.facet && <>
          <AuraFields aura={s.aura} onChange={(aura) => set({ aura })} button="btn" />
          <button className="btn" onClick={() => set({ fill: null, aura: undefined })}>Remove fill</button>
        </>}
        <Color label="Stroke" value={s.stroke && s.strokeWidth ? s.stroke : null}
          onChange={(stroke) => set({ stroke, strokeWidth: stroke ? s.strokeWidth || 2 : 0 })} />
        {!!s.stroke && !!s.strokeWidth && <>
          <NumberInput label="Width" title="Stroke width" value={s.strokeWidth} min={0} step={0.5} onChange={(strokeWidth) => set({ strokeWidth, ...(!strokeWidth && { stroke: null }) })} />
          {!['text', 'frame'].includes(s.type) && <>
            <Select label="Cap" value={s.cap ?? (s.type === 'pen' ? 'round' : 'butt')} options={[['butt', 'Butt'], ['round', 'Round'], ['square', 'Square']]} onChange={(cap) => set({ cap: cap as Shape['cap'] })} />
            <Select label="Join" value={s.join ?? (s.type === 'pen' ? 'round' : 'miter')} options={[['miter', 'Miter'], ['round', 'Round'], ['bevel', 'Bevel']]} onChange={(join) => set({ join: join as Shape['join'] })} />
          </>}
        </>}
        {s.type === 'rectangle' && <NumberInput label="Radius" title="Corner radius" value={s.radius ?? 0} min={0} onChange={(radius) => set({ radius })} />}
      </>}
    </>
  )
}

function TextSection({ s }: { s: Shape }) {
  const [state, setState] = useState('')
  const set = (patch: Partial<Shape>) => patchShape(s.id, patch)
  return (
    <Section id="appearance" title="Text">
      <textarea aria-label="Content" rows={3} className="input h-auto w-full py-1" value={s.text} onChange={(e) => set({ text: e.target.value })} />
      <div className="flex flex-wrap items-center gap-1"><TextFields s={s} /></div>
      <div className="grid grid-cols-2 gap-1">
        <NumberInput label="Leading" title="Line height" value={s.lineHeight ?? 1.2} min={0.5} max={5} step={0.05} onChange={(lineHeight) => set({ lineHeight })} />
        <NumberInput label="Tracking" title="Letter spacing" value={s.spacing ?? 0} step={0.5} onChange={(spacing) => set({ spacing })} />
      </div>
      <button className="btn w-full" disabled={!canOutline(s.font) || state === 'busy'}
        onClick={() => { setState('busy'); textToPath(s).then(() => setState(''), (e: Error) => setState(e.message)) }}>Convert text to paths</button>
      {!canOutline(s.font) && <p className="text-muted">Pick an imported or Google font to convert.</p>}
      {state && state !== 'busy' && <p role="alert">{state}</p>}
    </Section>
  )
}

function Extrude({ s }: { s: Shape }) {
  const planes = { top: 90, left: 330, right: 210 } // extrude away from the viewer
  const set = (patch: Partial<Shape>) => patchShape(s.id, patch)
  const e = s.extrude ?? { depth: 0, count: 20, angle: s.iso ? planes[s.iso] : 30 }
  const extrude = (patch: Partial<typeof e>) => set({ extrude: { ...e, ...patch } })
  return (
    <>
      <h3 className="font-semibold">Isometric & Extrude</h3>
      <div className="grid grid-cols-4 gap-px">
        {([undefined, 'top', 'left', 'right'] as const).map((p) => (
          <button key={p ?? 'flat'} aria-pressed={s.iso === p} className={`btn capitalize ${s.iso === p ? 'on' : ''}`}
            onClick={() => set({ iso: p, ...(s.extrude && p && { extrude: { ...e, angle: planes[p] } }) })}>{p ?? 'flat'}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1">
        <NumberInput label="Depth" title="Extrude depth" value={e.depth} min={0} max={200} onChange={(depth) => extrude({ depth })} />
        <NumberInput label="Layers" title="Stack count" value={e.count} min={1} max={100} onChange={(count) => extrude({ count: Math.round(count) })} />
      </div>
      <Select label="Direction" value={e.angle} options={[[90, 'Down'], [30, 'Down right'], [150, 'Down left'], [330, 'Up right'], [210, 'Up left']]} onChange={(a) => extrude({ angle: Number(a) })} />
    </>
  )
}

function Faceting({ s }: { s: Shape }) {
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
    <>
      <h3 className="font-semibold">Facet / Low-Poly</h3>
      {!f ? <button className="btn w-full" onClick={() => run('make', {})}>Facet this shape</button> : <>
        {([['light', 'Light angle', 0, 360, 1], ['strength', 'Shading', 0, 1, 0.05], ['density', 'Inner points', 5, 300, 5]] as const).map(([key, label, min, max, step]) => (
          <label key={key} className="block text-muted">{label}: <span className="tabular-nums">{f[key]}</span>
            <input type="range" min={min} max={max} step={step} value={f[key]} className="w-full" onChange={(e) => run(key, { [key]: e.target.valueAsNumber })} />
          </label>
        ))}
        <div className="flex gap-1">
          <button className="btn flex-1" onClick={() => run('seed', { seed: f.seed + 1 })}>Shuffle</button>
          <button className="btn flex-1" onClick={() => patchShape(s.id, { facet: undefined })}>Remove</button>
        </div>
      </>}
    </>
  )
}

export default function Inspector({ className }: { className: string }) {
  const { shapes, selected, edit, select } = useStore()
  const [exporting, setExporting] = useState(false)
  const [paint3d, setPaint3d] = useState(false)
  const s = selected.length === 1 ? shapes.find((i) => i.id === selected[0]) : undefined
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
    select([image.id])
  }
  const reorder = (from: string, to: string) => edit((all) => {
    const next = [...all], a = next.findIndex((i) => i.id === from), b = next.findIndex((i) => i.id === to)
    if (a >= 0 && b >= 0) next.splice(b, 0, ...next.splice(a, 1))
    return next
  })
  // move the selection one step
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
  const empty = <p className="text-muted">{selected.length ? `${selected.length} objects selected.` : 'Nothing selected.'}</p>

  return (
    <aside className={`flex min-h-0 flex-col border-line bg-panel ${className}`} aria-label="Studio panels">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Section id="transform" title="Transform">{s ? <Transform key={s.id} s={s} /> : empty}<Arrange /></Section>
        <Section id="appearance" title="Appearance · Fill & Stroke">
          {s ? <Appearance key={s.id} s={s} /> : empty}
          {s?.type === 'frame' && <select aria-label="Frame preset" className="input w-full" value="" onChange={(e) => { const [, width, height] = sizes[Number(e.target.value)]; patchShape(s.id, { width, height }) }}>
            <option value="" disabled>Apply a size preset</option>
            {sizes.map(([name, w, h], i) => <option key={name} value={i}>{name}, {w}×{h}</option>)}
          </select>}
          {pair.length === 2 && image && vector && <button className="btn w-full" onClick={applyMask}>Mask with Shape</button>}
          {s?.mask && <button className="btn w-full" onClick={() => patchShape(s.id, { mask: undefined })}>Remove mask</button>}
        </Section>
        {s?.type === 'text' && <TextSection key={s.id} s={s} />}
        <Section id="layers" title="Layers"><LayersPanel shift={shift} reorder={reorder} /></Section>
        <Section id="effects" title="Effects / 3D">
          {s?.scene && <Suspense fallback={null}><Object3DPanel key={s.id} shape={s} /></Suspense>}
          {pair.some((i) => !i.hidden && i.type !== 'image' && i.type !== 'frame') && (
            <button className="btn w-full" onClick={() => import('../tools/object3d/convert').then((m) => m.convertSelection()).catch((e: Error) => alert(e.message))}><Box size={14} aria-hidden />Extrude to 3D</button>
          )}
          <div className="flex gap-1">
            <button className="btn flex-1" onClick={() => import('../tools/object3d/layer').then((m) => m.addObject()).catch(() => alert('This browser could not start 3D.'))}>3D Object</button>
            <button className="btn flex-1" onClick={() => setPaint3d(true)}>3D Paint</button>
          </div>
          {s && <>
            {!['text', 'image', 'frame'].includes(s.type) && <Faceting s={s} />}
            {!['image', 'frame'].includes(s.type) && <Extrude s={s} />}
            <ObjectTools key={s.id} s={s} />
          </>}
          <FxPanel />
        </Section>
        <Section id="library" title="Library & Tools">
          <Library />
          <nav aria-label="Other tools" className="grid grid-cols-2 gap-1">
            {pages.map(([to, name]) => <Link key={to} to={to} className="btn">{name}</Link>)}
          </nav>
        </Section>
      </div>
      <div className="border-t border-line p-2">
        <button disabled={!shapes.some((i) => !i.hidden)} onClick={() => setExporting(true)} className="btn w-full">Export {selected.length ? 'selection' : 'all'}…</button>
      </div>
      {exporting && <ExportModal onClose={() => setExporting(false)} />}
      {paint3d && <Suspense fallback={null}><Paint3D onClose={() => setPaint3d(false)} /></Suspense>}
    </aside>
  )
}
