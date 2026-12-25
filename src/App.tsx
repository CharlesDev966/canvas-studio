import { useState } from 'react'
import Canvas from './Canvas'
import { facetShape, Facet } from './facet'
import { useStore, Tool, Shape } from './store'
import { applyBoolean, booleanOps } from './geometry'
import FxPanel from './FxPanel'
import ExportModal from './ExportModal'
import { GradientSection, TextSection } from './StylePanels'
import { framePresets, withGroups } from './ops'

const card = 'absolute bg-panel border border-line rounded-3xl shadow-xl shadow-black/10'
const field = 'w-full min-w-0 rounded-xl bg-bg px-3 py-2 outline-none focus:ring-2 ring-accent'
const tools: [Tool, string, string][] = [
  ['select', 'Select', 'V'], ['frame', 'Frame', 'A'], ['rectangle', 'Rectangle', 'R'], ['ellipse', 'Ellipse', 'O'], ['pen', 'Pen', 'P'], ['text', 'Text', 'T'], ['facet', 'Facet', 'F']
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
  const { shapes, selected, edit } = useStore()
  const [exporting, setExporting] = useState(false)
  const s = selected.length === 1 ? shapes.find((i) => i.id === selected[0]) : undefined
  const operands = shapes.filter((i) => selected.includes(i.id) && !i.hidden && i.type !== 'text' && i.type !== 'frame').length
  const set = (patch: Partial<Shape>) => s && edit((all) => all.map((i) => (i.id === s.id ? { ...i, ...patch } : i)), s.id + Object.keys(patch))
  return (
    <aside className={`${card} right-3 top-16 bottom-24 w-60 overflow-auto p-4`}>
      <h2 className="mb-3 text-base font-semibold">Properties</h2>
      {!s ? <p className="text-muted">{selected.length ? `${selected.length} shapes selected.` : 'Select a shape to edit it.'}</p> : (
        <div key={s.id} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="X" value={s.x} onCommit={(x) => set({ x })} />
            <NumberField label="Y" value={s.y} onCommit={(y) => set({ y })} />
            <NumberField label="Width" value={s.width} min={1} onCommit={(width) => set({ width })} />
            <NumberField label="Height" value={s.height} min={1} onCommit={(height) => set({ height })} />
            {s.type !== 'frame' && <NumberField label="Rotation" value={s.rotation} onCommit={(rotation) => set({ rotation })} />}
            <NumberField label="Stroke width" value={s.strokeWidth} min={0} onCommit={(strokeWidth) => set({ strokeWidth })} />
          </div>
          {(s.type === 'rectangle' || s.type === 'image') && !s.facet && (
            <NumberField label="Corner radius" value={s.radius ?? 0} min={0} onCommit={(radius) => set({ radius })} />
          )}
          {!s.gradient && <ColorField label="Fill" value={s.fill} onChange={(fill) => set({ fill })} />}
          {!s.facet && s.type !== 'pen' && <GradientSection s={s} set={set} />}
          <ColorField label="Stroke" value={s.stroke} onChange={(stroke) => set({ stroke })} />
          {s.type === 'text' && <TextSection s={s} set={set} />}
          {s.image && <button className="w-full rounded-xl bg-bg py-2" onClick={() => set({ image: undefined, ...(s.type === 'image' && { type: 'rectangle', fill: '#b9bbc2' }) })}>Remove image</button>}
          {s.type !== 'text' && s.type !== 'frame' && !s.image && <FacetSection s={s} />}
          {s.type !== 'frame' && <IsoSection s={s} set={set} />}
        </div>
      )}
      <h3 className="mb-2 mt-4 font-semibold">Boolean</h3>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(booleanOps) as (keyof typeof booleanOps)[]).map((op) => (
          <button key={op} disabled={operands < 2} onClick={() => applyBoolean(op)} className="rounded-xl bg-bg px-2 py-2 disabled:opacity-40">{op}</button>
        ))}
      </div>
      <button disabled={!shapes.some((i) => !i.hidden)} onClick={() => setExporting(true)} className="mt-4 w-full rounded-xl bg-accent px-3 py-2 text-white disabled:opacity-40">
        Export {s?.type === 'frame' ? 'frame' : selected.length ? 'selection' : 'all'}…
      </button>
      {exporting && <ExportModal onClose={() => setExporting(false)} />}
      <FxPanel />
    </aside>
  )
}

export default function App() {
  const { tool, setTool, shapes, selected, select, edit, snap, toggleSnap, undo, redo, past, future } = useStore()
  const reorder = (from: string, to: string) => edit((all) => {
    const next = [...all], a = next.findIndex((i) => i.id === from), b = next.findIndex((i) => i.id === to)
    if (a >= 0 && b >= 0) next.splice(b, 0, ...next.splice(a, 1))
    return next
  })
  const [open, setOpen] = useState(true)
  const [dark, setDark] = useState(true)
  const toggleTheme = () => { document.documentElement.classList.toggle('dark', !dark); setDark(!dark) }

  return (
    <main className="relative h-full">
      <Canvas />
      <button className={`${card} left-3 top-3 px-4 py-2`} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide layers' : 'Show layers'}
      </button>
      <button className={`${card} right-3 top-3 px-4 py-2`} onClick={toggleTheme}>{dark ? 'Light mode' : 'Dark mode'}</button>
      {open && (
        <nav className={`${card} left-3 top-16 bottom-24 w-52 overflow-auto p-2`}>
          <h2 className="p-2 text-base font-semibold">Layers</h2>
          {!shapes.length && <p className="px-2 text-muted">Draw a shape to add a layer.</p>}
          {[...shapes].reverse().filter((s) => !s.parent).flatMap((s) => [s, ...[...shapes].reverse().filter((c) => c.parent === s.id)]).map((s) => (
            <div key={s.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', s.id)}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); reorder(e.dataTransfer.getData('text/plain'), s.id) }}
              className={`flex items-center rounded-2xl ${selected.includes(s.id) ? 'bg-accent text-white' : 'hover:bg-bg'}`}>
              <button className={`min-w-0 flex-1 truncate px-3 py-2 text-left ${s.hidden ? 'opacity-40' : ''}`}
                onClick={(e) => select(!e.shiftKey ? withGroups(shapes, [s.id]) : selected.includes(s.id) ? selected.filter((i) => i !== s.id) : [...selected, s.id])}>
                <span className={s.parent ? 'pl-3' : ''}>{s.group && '⧉ '}{s.name}</span>
              </button>
              <button className="px-2 py-2 text-xs" aria-label={`${s.hidden ? 'Show' : 'Hide'} ${s.name}`}
                onClick={() => { edit((all) => all.map((i) => (i.id === s.id ? { ...i, hidden: !i.hidden } : i))); select(selected.filter((i) => i !== s.id)) }}>
                {s.hidden ? 'Show' : 'Hide'}
              </button>
            </div>
          ))}
        </nav>
      )}
      <Properties />
      <div className={`${card} left-1/2 top-3 flex -translate-x-1/2 gap-1 p-1`}>
        <button className="rounded-2xl px-3 py-1 disabled:opacity-40" disabled={!past.length} onClick={undo}>Undo</button>
        <button className="rounded-2xl px-3 py-1 disabled:opacity-40" disabled={!future.length} onClick={redo}>Redo</button>
        <button className={`rounded-2xl px-3 py-1 ${snap ? 'bg-accent text-white' : ''}`} aria-pressed={snap} onClick={toggleSnap}>Snap to grid</button>
      </div>
      <div role="toolbar" aria-label="Tools" className={`${card} bottom-4 left-1/2 flex -translate-x-1/2 gap-1 whitespace-nowrap p-2`}>
        {tools.map(([id, label, key]) => (
          <button key={id} title={`${label} (${key})`} aria-pressed={tool === id} onClick={() => setTool(id)}
            className={`rounded-2xl px-4 py-2 ${tool === id ? 'bg-accent text-white' : 'hover:bg-bg'}`}>
            {label}
          </button>
        ))}
        <select aria-label="Add frame" value="" className="rounded-2xl bg-bg px-2"
          onChange={(e) => window.dispatchEvent(new CustomEvent('studio:frame', { detail: Number(e.target.value) }))}>
          <option value="" disabled>Add frame…</option>
          {framePresets.map((f, i) => <option key={f.name} value={i}>{f.name} ({f.width}×{f.height})</option>)}
        </select>
        <label className="cursor-pointer rounded-2xl px-4 py-2 hover:bg-bg focus-within:ring-2 ring-accent">
          Image
          <input type="file" multiple accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif" className="sr-only"
            onChange={(e) => { window.dispatchEvent(new CustomEvent('studio:images', { detail: [...(e.target.files ?? [])] })); e.target.value = '' }} />
        </label>
      </div>
    </main>
  )
}
