import { useState } from 'react'
import { useStore } from '../store'
import { useBoard } from '../board'
import { download } from '../geometry'
import NumberInput from '../studio/NumberInput'
import { useSlices, allSlices, update, sliceLayers, formats, type Output } from './slices'
import { build, bundle, type File } from './build'

export default function Panel({ className }: { className: string }) {
  const st = useSlices()
  const shapes = useStore((s) => s.shapes)
  useBoard()
  const [files, setFiles] = useState<File[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const slices = allSlices(), current = slices.find((s) => s.id === st.active) ?? slices[0]
  const chosen = slices.filter((s) => !s.off && s.outputs.length)
  const outputs = (list: Output[]) => update(current.id, { outputs: list })
  const change = (i: number, c: Partial<Output>) => outputs(current.outputs.map((o, j) => j === i ? { ...o, ...c } : o))
  const layers = [...new Map([...shapes].reverse().map((s) => [s.group ?? s.id, s])).entries()]
  const check = (label: string, key: 'background' | 'outlines') =>
    <label className="flex items-center gap-2"><input type="checkbox" checked={st[key]} onChange={(e) => useSlices.setState({ [key]: e.target.checked })} />{label}</label>
  const preview = async () => {
    setBusy(true); setError('')
    try { setFiles(await build(chosen)) } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  return (
    <aside className={`space-y-3 overflow-y-auto border-line bg-panel p-2 ${className}`} aria-label="Export options">
      <section>
        <h3 className="font-semibold">Slices</h3>
        {slices.map((s) => (
          <div key={s.id} className={`flex items-center gap-1 ${s.id === current.id ? 'text-accent' : ''}`}>
            <input type="checkbox" aria-label={`Export ${s.name}`} checked={!s.off} onChange={() => update(s.id, { off: !s.off })} />
            <button className="min-w-0 flex-1 truncate text-left" onClick={() => useSlices.setState({ active: s.id })}>{s.name}</button>
            {s.id !== 'artboard' && <button aria-label={`Delete ${s.name}`} onClick={() => useSlices.setState({ slices: st.slices.filter((i) => i.id !== s.id) })}>×</button>}
          </div>
        ))}
      </section>
      <section className="space-y-1">
        <h3 className="font-semibold">Export options</h3>
        {current.id !== 'artboard' && <input aria-label="Slice name" className="input w-full" value={current.name} onChange={(e) => update(current.id, { name: e.target.value })} />}
        {current.outputs.map((o, i) => (
          <div key={i} className="flex gap-1">
            <select aria-label="Format" className="input" value={o.format} onChange={(e) => change(i, { format: e.target.value as Output['format'] })}>{formats.map((f) => <option key={f}>{f}</option>)}</select>
            <select aria-label="Size" className="input" disabled={o.format === 'SVG'} value={o.width ? 'w' : o.scale} onChange={(e) => change(i, e.target.value === 'w' ? { width: 512 } : { scale: Number(e.target.value), width: undefined })}>
              <option value={1}>1x</option><option value={2}>2x</option><option value={3}>3x</option><option value="w">Width</option>
            </select>
            {!!o.width && <NumberInput className="flex-1" label="W" value={o.width} min={1} max={8192} onChange={(width) => change(i, { width })} />}
            <button aria-label="Remove output" onClick={() => outputs(current.outputs.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        <button className="btn" onClick={() => outputs([...current.outputs, { format: 'PNG', scale: Math.min(3, current.outputs.length + 1) }])}>Add output</button>
        {check('Artboard background (white)', 'background')}
        {check('SVG: convert text to outlines', 'outlines')}
        {current.outputs.some((o) => o.format === 'GIF') && <div className="grid grid-cols-2 gap-1">
          <NumberInput label="FPS" value={st.fps} min={1} max={50} onChange={(fps) => useSlices.setState({ fps })} />
          <NumberInput label="Seconds" value={st.seconds} min={1} max={30} onChange={(seconds) => useSlices.setState({ seconds })} />
          <NumberInput label="Loops" title="0 loops forever" value={st.loops} min={0} max={100} onChange={(loops) => useSlices.setState({ loops })} />
        </div>}
      </section>
      <button className="btn w-full" disabled={!chosen.length || busy} onClick={preview}>{busy ? 'Rendering…' : `Export Selected Slices (${chosen.length})`}</button>
      {error && <p role="alert" className="text-red-400">{error}</p>}
      <section>
        <h3 className="font-semibold">Layers</h3>
        {layers.map(([key, s]) => (
          <div key={key} className="flex items-center gap-1">
            <span className="min-w-0 flex-1 truncate">{s.group ? 'Group' : s.name}</span>
            <button className="btn" onClick={() => sliceLayers(shapes.filter((i) => (i.group ?? i.id) === key).map((i) => i.id), s.group ? 'Group' : s.name)}>Create Slice</button>
          </div>
        ))}
      </section>
      {files && <div role="dialog" aria-modal="true" aria-label="Export preview" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
        <div className="max-h-full w-full max-w-md space-y-2 overflow-y-auto rounded-lg border border-line bg-panel p-3">
          {files.map((f) => <div key={f.path} className="flex gap-2"><span className="min-w-0 flex-1 truncate">{f.path}</span><span className="text-muted">{f.w} × {f.h}, {(f.blob.size / 1024).toFixed(1)} KB</span></div>)}
          <div className="flex justify-end gap-2">
            <button className="btn" onClick={() => setFiles(null)}>Cancel</button>
            <button className="btn" autoFocus onClick={async () => { const out = await bundle(files); download(out.blob, out.name); setFiles(null) }}>Download{files.length > 1 ? ' zip' : ''}</button>
          </div>
        </div>
      </div>}
    </aside>
  )
}
