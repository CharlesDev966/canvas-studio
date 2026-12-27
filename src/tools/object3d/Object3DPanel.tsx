import { useEffect, useRef, useState } from 'react'
import type { Shape } from '../../store'
import { images } from '../../geometry'
import { renderScene, release, models, materials, lights } from './render'
import { update } from './layer'
import { Scene3D, Extrusion, modelFiles } from './scene'

const styles: [string, Partial<Extrusion>, string?][] = [
  ['Flat Extrude', { style: 'flat', depth: 24, bevel: 0 }],
  ['Rounded Bevel', { style: 'rounded', depth: 24, bevel: 6, segments: 8 }, 'Glossy'],
  ['Puffy Sticker', { style: 'puffy', depth: 8, bevel: 14, segments: 12 }, 'Glossy'],
  ['Neon Outline', { style: 'neon', bevel: 3 }]
]

const pill = (on: boolean) => `rounded-xl px-2 py-2 ${on ? 'bg-accent text-white' : 'bg-bg'}`
const angles: [string, number, number][] = [['Front', 0, 0], ['Isometric', 35, 45], ['3/4 Hero', 12, 30], ['Top', 90, 0]]

export default function Object3DPanel({ shape }: { shape: Shape }) {
  const saved = shape.scene!
  const [draft, setDraft] = useState(saved)
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const drag = useRef<{ x: number; y: number; from: Scene3D; now: Scene3D } | null>(null)
  const busy = useRef(false)
  useEffect(() => { setDraft(saved); setPreview('') }, [saved])
  useEffect(() => release, [])

  const fail = () => setError('Could not render that model. A .glb or .obj works best.')
  const apply = (patch: Partial<Scene3D>) => {
    const next = { ...draft, ...patch }
    setDraft(next); setError('')
    update(shape.id, next).catch(() => { setDraft(saved); fail() })
  }
  const group = (title: string, names: string[], key: 'model' | 'material' | 'light') => (
    <div>
      <p className="mb-1 text-muted">{title}</p>
      <div className="grid grid-cols-2 gap-1">
        {names.map((n) => <button key={n} className={pill(draft[key] === n)} onClick={() => apply(key === 'model' ? { model: n, file: undefined } : { [key]: n })}>{n}</button>)}
      </div>
    </div>
  )

  return (
    <section className="space-y-2">
      <h3 className="font-semibold">3D Object</h3>
      <img src={preview || images.get(shape.image!)?.src} alt="Drag to rotate the model" draggable={false}
        className="w-full cursor-grab touch-none rounded-2xl bg-bg"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, from: draft, now: draft } }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          d.now = { ...d.from, ry: d.from.ry + (e.clientX - d.x), rx: Math.max(-90, Math.min(90, d.from.rx + (e.clientY - d.y))) }
          if (busy.current) return
          busy.current = true
          renderScene(d.now, 384).then((url) => drag.current && setPreview(url)).catch(fail).finally(() => (busy.current = false))
        }}
        onPointerUp={() => { const d = drag.current; drag.current = null; if (d && d.now !== d.from) apply(d.now) }} />
      <p className="text-muted">Drag the picture to rotate</p>
      <div className="grid grid-cols-2 gap-1">
        {angles.map(([n, rx, ry]) => <button key={n} className={pill(draft.rx === rx && draft.ry === ry)} onClick={() => apply({ rx, ry })}>{n}</button>)}
      </div>
      {draft.extrude ? <>
        <div className="grid grid-cols-2 gap-1">
          {styles.map(([n, patch, material]) => <button key={n} className={pill(draft.extrude!.style === patch.style)} onClick={() => apply({ extrude: { ...draft.extrude!, ...patch }, material: material ?? draft.material })}>{n}</button>)}
        </div>
        {([['depth', 'Depth', 1, 100], ['bevel', draft.extrude.style === 'neon' ? 'Tube thickness' : 'Bevel', 0, 20], ['segments', 'Bevel smoothness', 4, 12]] as const)
          .filter(([key]) => draft.extrude!.style === 'neon' ? key === 'bevel' : key === 'depth' || draft.extrude!.style !== 'flat').map(([key, name, min, max]) => (
          <label key={key} className="block text-muted">{name}: {draft.extrude![key]}
            <input type="range" className="w-full" min={min} max={max} value={draft.extrude![key]} onChange={(e) => setDraft({ ...draft, extrude: { ...draft.extrude!, [key]: e.target.valueAsNumber } })} onPointerUp={() => apply({})} onKeyUp={() => apply({})} />
          </label>
        ))}
      </> : <>
      {group('Model', models, 'model')}
      <label className={`${pill(!!draft.file)} block cursor-pointer text-center`}>{draft.file ? draft.model : 'Import .glb / .gltf / .obj'}
        <input type="file" accept=".glb,.gltf,.obj" className="hidden" onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          const reader = new FileReader()
          reader.onload = () => { const key = crypto.randomUUID(); modelFiles.set(key, reader.result as string); apply({ model: file.name, file: key }) }
          reader.readAsDataURL(file)
        }} />
      </label>
      </>}
      {group('Material', materials, 'material')}
      <label className="flex items-center gap-2 text-muted">Colour
        <input type="color" value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} onBlur={() => draft.color !== saved.color && apply({})} />
      </label>
      {group('Lighting', Object.keys(lights), 'light')}
      <label className="block text-muted">Zoom
        <input type="range" className="w-full" min={0.5} max={1.5} step={0.05} value={draft.zoom} onChange={(e) => setDraft({ ...draft, zoom: e.target.valueAsNumber })} onPointerUp={() => apply({})} onKeyUp={() => apply({})} />
      </label>
      <div className="grid grid-cols-2 gap-1">
        <button className={pill(draft.shadow)} aria-pressed={draft.shadow} onClick={() => apply({ shadow: !draft.shadow })}>Ground shadow</button>
        <button className={pill(draft.scale === 3)} aria-pressed={draft.scale === 3} onClick={() => apply({ scale: draft.scale === 3 ? 2 : 3 })}>3× sharp</button>
      </div>
      <p role="alert" className="text-muted">{error}</p>
    </section>
  )
}
