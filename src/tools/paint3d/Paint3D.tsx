import { useEffect, useRef, useState } from 'react'
import { primitives, loadGltf } from './models'
import { createViewport, finishes, Finish } from './viewport'
import type { Brush } from './painter'
import MascotPanel from './MascotPanel'
import { svgToModel } from './svg3d'
import { selectionSvg } from './canvasSvg'
import { spinGif } from '../../formats'
import { stamps, StampName } from './stamps'

const swatches = { Skin: ['#ffdbac', '#e0a878', '#c68642', '#8d5524'], Vinyl: ['#e63946', '#1d6fdc', '#2a9d5c', '#ffffff'], Neon: ['#39ff14', '#ff2bd6', '#00f0ff', '#fff01f'] }

const pill = (on: boolean) => `rounded-xl px-3 py-2 disabled:opacity-40 ${on ? 'bg-accent text-white' : 'bg-bg'}`

export default function Paint3D({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<ReturnType<typeof createViewport> | null>(null)
  const request = useRef(0)
  const [model, setModel] = useState('Monkey')
  const [finish, setFinish] = useState<Finish>('Matte Clay')
  const [status, setStatus] = useState('')
  const [ready, setReady] = useState(false) // a ref alone would not re-render the button
  const [brush, setBrush] = useState<Brush>({ mode: 'paint', color: '#e63946', size: 10, softness: 30, opacity: 100, erase: false, stamp: 'Cute Eyes' })
  const set = (patch: Partial<Brush>) => setBrush((b) => ({ ...b, ...patch }))
  useEffect(() => view.current?.setBrush(brush), [brush])

  const show = async (name: string, load: () => ReturnType<typeof loadGltf> | ReturnType<(typeof primitives)['Cube']>, apply = finish) => {
    const id = ++request.current
    setStatus('Loading…')
    try {
      const object = await load()
      if (id !== request.current || !view.current) return // a newer pick won
      view.current.show(object)
      view.current.finish(apply)
      setModel(name)
      setStatus('')
    } catch {
      if (id === request.current) setStatus(name === 'Dog' ? 'No dog model found. Add public/models/dog.glb.' : 'Could not load that file. A .glb works best.')
    }
  }

  useEffect(() => {
    dialog.current!.showModal()
    try {
      view.current = createViewport(host.current!)
      view.current.setBrush(brush)
      setReady(true)
      show('Monkey', async () => primitives.Monkey())
    } catch { setStatus('This browser could not start WebGL.') }
    return () => { request.current++; view.current?.dispose(); view.current = null }
  }, [])

  const [svg, setSvg] = useState<string | null>(null)
  const [shape, setShape] = useState({ depth: 14, round: 6 })
  const extrude = (source: string, next = shape) => { setSvg(source); show('SVG', async () => svgToModel(source, next.depth, next.round)) }
  const exportSpin = async () => {
    setStatus('Loading…')
    const gif = spinGif(await view.current!.spin())
    const url = URL.createObjectURL(gif)
    Object.assign(document.createElement('a'), { href: url, download: `${model}-spin.gif` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setStatus('')
  }
  const add = async () => {
    const blob = await (await fetch(view.current!.snapshot())).blob()
    window.dispatchEvent(new CustomEvent('canvas-import', { detail: [new File([blob], `3D ${model}.png`, { type: 'image/png' })] }))
    onClose()
  }

  return (
    <dialog ref={dialog} onClose={onClose} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); view.current?.undo() } }} aria-label="3D Paint"
      className="m-auto h-[94vh] max-h-none w-[96vw] max-w-none rounded-3xl border border-line bg-panel p-0 text-fg backdrop:bg-black/40">
      <div className="flex h-full flex-col md:flex-row">
        <div ref={host} className="relative min-h-0 min-w-0 flex-1 touch-none overflow-hidden bg-bg [&>canvas]:absolute" />
        <aside className="max-h-[45%] space-y-3 overflow-auto p-3 md:max-h-none md:w-64">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">3D Paint</h2>
            <button className={pill(false)} onClick={onClose}>Close</button>
          </div>
          <h3 className="text-muted">Model</h3>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(primitives) as (keyof typeof primitives)[]).map((name) => (
              <button key={name} className={pill(model === name)} onClick={() => show(name, async () => primitives[name]())}>{name}</button>
            ))}
            <button className={pill(model === 'Dog')} onClick={() => show('Dog', () => loadGltf('/models/dog.glb'))}>Dog</button>
            <label className={`${pill(false)} cursor-pointer text-center`}>Upload
              <input type="file" accept=".glb,.gltf" className="hidden" onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) show(file.name.replace(/\.[^.]+$/, ''), async () => loadGltf(await file.arrayBuffer()))
              }} />
            </label>
          </div>
          <button className={`${pill(false)} w-full`} onClick={() => import('../object3d/convert').then((m) => m.convertSelection()).then(onClose, (e: Error) => setStatus(e.message))}>From 2D Selection (re-editable)</button>
          <h3 className="text-muted">SVG to 3D</h3>
          <div className="grid grid-cols-2 gap-2">
            <label className={`${pill(false)} cursor-pointer text-center`}>Import .svg
              <input type="file" accept=".svg" className="hidden" onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) extrude(await file.text())
              }} />
            </label>
            <button className={pill(false)} onClick={() => { const s = selectionSvg(); s ? extrude(s) : setStatus('Select a shape on the canvas first.') }}>From canvas</button>
          </div>
          {model === 'SVG' && svg && ([['depth', 'Extrude Depth', 2, 60], ['round', 'Bevel Roundness', 0, 20]] as const).map(([key, name, min, max]) => (
            <label key={key} className="block text-muted">{name}: {shape[key]}
              <input type="range" className="w-full" min={min} max={max} value={shape[key]} onChange={(e) => setShape({ ...shape, [key]: e.target.valueAsNumber })}
                onPointerUp={() => extrude(svg)} onKeyUp={() => extrude(svg)} />
            </label>
          ))}
          <div className="grid grid-cols-2 gap-2">
            {(['paint', 'stamp', 'doodle', 'orbit'] as const).map((mode) => (
              <button key={mode} className={`${pill(brush.mode === mode)} capitalize`} aria-pressed={brush.mode === mode} onClick={() => set({ mode })}>{mode}</button>
            ))}
          </div>
          {brush.mode === 'stamp' && <div className="grid grid-cols-2 gap-2">
            {(Object.keys(stamps) as StampName[]).map((stamp) => (
              <button key={stamp} className={pill(brush.stamp === stamp)} onClick={() => set({ stamp })}>{stamp}</button>
            ))}
          </div>}
          {(brush.mode === 'paint' || brush.mode === 'doodle') && <>
            <label className="flex items-center gap-2 text-muted">Color <input type="color" value={brush.color} onChange={(e) => set({ color: e.target.value, erase: false })} /></label>
            {Object.entries(swatches).map(([group, colors]) => (
              <div key={group} className="flex items-center gap-2">
                <span className="w-10 text-muted">{group}</span>
                {colors.map((color) => (
                  <button key={color} aria-label={`${group} ${color}`} onClick={() => set({ color, erase: false })} style={{ background: color }}
                    className={`h-7 w-7 rounded-full border border-line ${brush.color === color ? 'ring-2 ring-accent' : ''}`} />
                ))}
              </div>
            ))}
          </>}
          {brush.mode !== 'orbit' && ([['size', 'Size', 2, 50], ['softness', 'Softness', 0, 100], ['opacity', 'Opacity', 5, 100]] as const)
            .filter(([key]) => brush.mode === 'paint' || key === 'size').map(([key, name, min, max]) => (
              <label key={key} className="block text-muted">{name}: {brush[key]}
                <input type="range" className="w-full" min={min} max={max} value={brush[key]} onChange={(e) => set({ [key]: e.target.valueAsNumber })} />
              </label>
            ))}
          <div className="grid grid-cols-3 gap-2">
            <button className={pill(brush.erase && brush.mode === 'paint')} onClick={() => set({ erase: !brush.erase, mode: 'paint' })}>Eraser</button>
            <button className={pill(false)} onClick={() => view.current?.fill(brush.color)}>Fill All</button>
            <button className={pill(false)} onClick={() => view.current?.undo()}>Undo</button>
          </div>
          <MascotPanel onChange={(o) => view.current?.dress(o)} />
          <h3 className="text-muted">Finish</h3>
          {(Object.keys(finishes) as Finish[]).map((name) => (
            <button key={name} className={`${pill(finish === name)} block w-full`} onClick={() => { setFinish(name); view.current?.finish(name) }}>{name}</button>
          ))}
          <p role="status" className="text-muted">{status}</p>
          <button className={`${pill(true)} w-full`} disabled={!ready || status === 'Loading…'} onClick={add}>Add to Canvas</button>
          <button className={`${pill(false)} w-full`} disabled={!ready || status === 'Loading…'} onClick={exportSpin}>Export 360° Spin GIF</button>
        </aside>
      </div>
    </dialog>
  )
}
