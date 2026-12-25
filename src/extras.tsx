import { useStore, Shape } from './store'
import { useBoard } from './board'
import { useLibrary } from './library'
import FontDialog from './components/FontDialog'
import { removeGoogleFont } from './googleFonts'
import { toNodes, fit } from './pen'
import { owners } from './geometry'
import { useState } from 'react'
import { removeBackground } from './cutout'

const btn = 'w-full rounded-xl bg-bg px-2 py-2 disabled:opacity-40'
const change = (id: string, patch: Partial<Shape>, key?: string) => useStore.getState().edit((all) => all.map((i) => (i.id === id ? { ...i, ...patch } : i)), key)

export function ObjectTools({ s }: { s: Shape }) {
  const { tool, setTool, shapes, edit } = useStore()
  const { w: width, h: height } = useBoard()
  const [busy, setBusy] = useState(false)
  const [tolerance, setTolerance] = useState(40)
  // always starts from the original, so the strength can be retried
  const cut = async () => {
    const original = s.original ?? s.image!
    setBusy(true)
    try { change(s.id, { original, image: await removeBackground(original, tolerance) }) }
    catch { alert('Could not remove the background.') }
    finally { setBusy(false) }
  }
  const nodes = toNodes(s)
  const slider = (label: string, value: number, min: number, max: number, patch: (n: number) => Partial<Shape>) => (
    <label className="block text-muted">{label}: {value}
      <input type="range" className="w-full" min={min} max={max} value={value} onChange={(e) => change(s.id, patch(e.target.valueAsNumber), s.id + label)} />
    </label>
  )
  const background = () => {
    const frame = owners(shapes).get(s.id)
    const page = frame ?? { x: 0, y: 0, width, height }
    const next = { ...s, x: page.x, y: page.y, width: page.width, height: page.height, rotation: 0, radius: 0, locked: true }
    edit((all) => [next, ...all.filter((i) => i.id !== s.id)])
    useStore.getState().select([])
  }
  return (
    <section className="space-y-2">
      {nodes && tool !== 'node' && <button className={btn} onClick={() => setTool('node')}>Edit nodes</button>}
      {nodes && tool === 'node' && <button className={btn} disabled={s.type === 'pen' && !!s.nodes} onClick={() => change(s.id, fit(nodes.nodes, nodes.closed))}>Convert to path</button>}
      {s.type === 'rectangle' && <button className={btn} onClick={background}>Set as page background</button>}
      {s.type === 'image' && <>
        <h3 className="font-semibold">Background</h3>
        <label className="block text-muted">Strength: {tolerance}
          <input type="range" className="w-full" min={5} max={150} value={tolerance} onChange={(e) => setTolerance(e.target.valueAsNumber)} />
        </label>
        <button className={btn} disabled={busy} onClick={cut}>{busy ? 'Removing…' : 'Remove background'}</button>
        {s.original && <button className={btn} onClick={() => change(s.id, { image: s.original, original: undefined })}>Restore background</button>}
      </>}
      <h3 className="font-semibold">Effects</h3>
      {slider('Gaussian blur', s.blur ?? 0, 0, 40, (blur) => ({ blur }))}
      {slider('Shadow', s.shadow ?? 0, 0, 60, (shadow) => ({ shadow }))}
      <h3 className="font-semibold">Overlay</h3>
      <select aria-label="Blend mode" className={btn} value={s.blend ?? 'normal'} onChange={(e) => change(s.id, { blend: e.target.value })}>
        {['normal', 'multiply', 'screen', 'overlay', 'soft-light', 'darken', 'lighten'].map((m) => <option key={m}>{m}</option>)}
      </select>
      {slider('Opacity', s.opacity ?? 100, 0, 100, (opacity) => ({ opacity }))}
      {s.type !== 'frame' && <>
        <h3 className="font-semibold">3D rotation</h3>
        {slider('Tilt X', s.tiltX ?? 0, -75, 75, (tiltX) => ({ tiltX }))}
        {slider('Turn Y', s.tiltY ?? 0, -75, 75, (tiltY) => ({ tiltY }))}
      </>}
    </section>
  )
}

export function Arrange() {
  const { selected, edit } = useStore()
  const run = (axis: 'x' | 'y') => edit((all) => {
    const size = axis === 'x' ? 'width' : 'height', cross = axis === 'x' ? 'y' : 'x'
    const list = all.filter((s) => selected.includes(s.id) && !s.locked).sort((a, b) => a[axis] - b[axis])
    if (!list.length) return all
    let at = list[0][axis]
    const start = Math.min(...list.map((s) => s[cross]))
    const moved = new Map(list.map((s) => { const next = { ...s, [axis]: at, [cross]: start }; at += s[size] + 16; return [s.id, next] }))
    return all.map((s) => moved.get(s.id) ?? s)
  })
  if (selected.length < 2) return null
  return (
    <div className="mt-3 space-y-2">
      <h3 className="font-semibold">Auto layout</h3>
      <div className="flex gap-2"><button className={btn} onClick={() => run('x')}>Row</button><button className={btn} onClick={() => run('y')}>Column</button></div>
    </div>
  )
}

export function Library() {
  const { assets, fonts, google } = useLibrary()
  const [importing, setImporting] = useState(false)
  const { shapes, selected, edit, select } = useStore()
  const save = () => {
    const list = shapes.filter((s) => selected.includes(s.id))
    useLibrary.setState({ assets: [...assets, { name: list[0].name, shapes: list }] })
  }
  const insert = (list: Shape[]) => {
    const group = list.length > 1 ? crypto.randomUUID() : undefined
    const added = list.map((s) => ({ ...s, id: crypto.randomUUID(), group, locked: false, x: s.x + 20, y: s.y + 20 }))
    edit((all) => [...all, ...added])
    select(added.map((s) => s.id))
  }
  return (
    <section className="mt-4 space-y-2 px-2 pb-2">
      <h2 className="text-base font-semibold">Assets</h2>
      <button className={btn} disabled={!selected.length} onClick={save}>Save selection as asset</button>
      {assets.map((a, i) => (
        <div key={i} className="flex items-center gap-2">
          <button className="min-w-0 flex-1 truncate text-left" onClick={() => insert(a.shapes)}>{a.name}</button>
          <button className="text-accent" aria-label={`Delete asset ${a.name}`} onClick={() => useLibrary.setState({ assets: assets.filter((_, j) => j !== i) })}>✕</button>
        </div>
      ))}
      <button className={btn} onClick={() => setImporting(true)}>Import font ({fonts.length + google.length})</button>
      {google.map((f) => <div key={f.family} className="flex items-center justify-between gap-2">
        <span className="truncate" style={{ fontFamily: `"${f.family}"` }}>{f.family}</span>
        <button aria-label={`Remove ${f.family}`} className="text-accent" onClick={() => removeGoogleFont(f.family)}>×</button>
      </div>)}
      {importing && <FontDialog onClose={() => setImporting(false)} />}
    </section>
  )
}
