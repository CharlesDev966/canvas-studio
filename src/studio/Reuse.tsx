import { useEffect, useMemo, useState } from 'react'
import paper from 'paper'
import { File, Move, Maximize2, RotateCw, Palette, Blend, Spline, Type, Plus, Trash2, Layers, SquareStack, Unlink, Link2, Pencil } from 'lucide-react'
import { useStore, Shape } from '../store'
import { makeItem } from '../geometry'

const uid = () => crypto.randomUUID()

function thumb(shapes: Shape[]) {
  const items = shapes.map(makeItem)
  const b = items.reduce((r, i) => r.unite(i.strokeBounds), items[0].strokeBounds).expand(6)
  const body = items.map((i) => { const svg = i.exportSVG({ asString: true }) as string; i.remove(); return svg }).join('')
  return <svg className="h-full w-full" viewBox={`${b.x} ${b.y} ${b.width} ${b.height}`} dangerouslySetInnerHTML={{ __html: body }} />
}

// Adds a copy of the layers, centred on a point of the drawing
function place(source: Shape[], at = paper.view.center) {
  const x = Math.min(...source.map((s) => s.x)), y = Math.min(...source.map((s) => s.y))
  const dx = at.x - (x + Math.max(...source.map((s) => s.x + s.width))) / 2, dy = at.y - (y + Math.max(...source.map((s) => s.y + s.height))) / 2
  const group = source.length > 1 ? uid() : undefined
  const added = source.map((s) => ({ ...s, id: uid(), x: s.x + dx, y: s.y + dy, group, clipTo: undefined }))
  const st = useStore.getState()
  st.edit((all) => [...all, ...added])
  st.setTool('select')
  st.select(added.map((s) => s.id))
}

let dragged: Shape[] | null = null
function Tile({ name, shapes }: { name: string; shapes: Shape[] }) {
  return <button draggable title={name} aria-label={`Add ${name}`} className="h-14 rounded border border-line bg-neutral-800 p-1"
    onDragStart={(e) => { dragged = shapes; e.dataTransfer.setData('text/plain', name) }} onDragEnd={() => { dragged = null }} onClick={() => place(shapes)}>{thumb(shapes)}</button>
}

const detach = () => {
  const { selected, edit } = useStore.getState()
  edit((all) => all.map((s) => (selected.includes(s.id) ? { ...s, symbol: undefined } : s)))
}

export function Symbols() {
  const { shapes, selected, sync, edit } = useStore()
  // one copy of each part stands for the symbol
  const symbols = new Map<string, Map<number, Shape>>()
  for (const s of shapes) if (s.symbol) {
    const parts = symbols.get(s.symbol.id) ?? new Map<number, Shape>()
    if (!parts.has(s.symbol.part)) parts.set(s.symbol.part, s)
    symbols.set(s.symbol.id, parts)
  }
  const create = () => {
    const id = uid(), group = selected.length > 1 ? uid() : undefined
    let part = 0
    edit((all) => all.map((s) => (selected.includes(s.id) ? { ...s, group: group ?? s.group, symbol: { id, part: part++ } } : s)))
  }
  return <div className="space-y-2">
    <div className="flex gap-1">
      <button className="btn flex-1" disabled={!selected.length} onClick={create}><SquareStack size={14} aria-hidden />Create Symbol</button>
      <button className={`btn ${sync ? 'on' : ''}`} aria-pressed={sync} onClick={() => useStore.setState({ sync: !sync })}><Link2 size={14} aria-hidden />Sync</button>
    </div>
    <div className="grid grid-cols-3 gap-1">{[...symbols].map(([id, parts], i) => <Tile key={id} name={`Symbol ${i + 1}`} shapes={[...parts.values()]} />)}</div>
    {shapes.some((s) => s.symbol && selected.includes(s.id)) && <button className="btn w-full" onClick={detach}><Unlink size={14} aria-hidden />Detach Symbol</button>}
  </div>
}

type Asset = { id: string; cat: string; name: string; shapes: Shape[] }
const make = (cat: string, name: string, d: string, width = 100, height = 100): Asset => ({ id: name, cat, name, shapes: [{ id: name, type: 'path', name, d, x: 0, y: 0, width, height, rotation: 0, fill: '#b9bbc2', stroke: null, strokeWidth: 0 }] })
const star = (n: number, inner: number) => 'M' + Array.from({ length: n * 2 }, (_, i) => { const r = i % 2 ? inner : 50, a = (i * Math.PI) / n; return `${(50 + r * Math.sin(a)).toFixed(1)} ${(50 - r * Math.cos(a)).toFixed(1)}` }).join('L') + 'Z'
const starters = [
  make('Badges & Stars', 'Star', star(5, 21)), make('Badges & Stars', 'Burst', star(16, 40)), make('Badges & Stars', 'Sparkle', star(4, 14)),
  make('Callouts & Arrows', 'Speech bubble', 'M10 0H90Q100 0 100 10V60Q100 70 90 70H40L18 92L22 70H10Q0 70 0 60V10Q0 0 10 0Z', 120, 100),
  make('Callouts & Arrows', 'Arrow', 'M0 30H60V5L100 45L60 85V60H0Z', 120, 90),
  make('Callouts & Arrows', 'Chevron', 'M0 0H45L100 50L45 100H0L55 50Z'),
  make('Device Mockups', 'Phone', 'M12 0H48Q60 0 60 12V108Q60 120 48 120H12Q0 120 0 108V12Q0 0 12 0ZM4 12V108H56V12Z', 90, 180),
  make('Device Mockups', 'Laptop', 'M15 0H105V65H15ZM20 5V60H100V5ZM0 68H120L112 76H8Z', 240, 152),
  make('Device Mockups', 'Browser', 'M0 0H140V100H0ZM4 18V96H136V18ZM8 6V12H14V6ZM18 6V12H24V6Z', 280, 200),
]
const load = (): Asset[] => { try { return JSON.parse(localStorage.getItem('assets') ?? '[]') } catch { return [] } }

export function Assets() {
  const [own, setOwn] = useState(load)
  const selected = useStore((s) => s.selected)
  const keep = (next: Asset[]) => { try { localStorage.setItem('assets', JSON.stringify(next)); setOwn(next) } catch { alert('Browser storage is full, so the asset was not saved.') } }
  const add = (cat: string) => {
    const st = useStore.getState()
    const shapes = st.shapes.filter((s) => st.selected.includes(s.id) && s.type !== 'image').map((s) => ({ ...s, symbol: undefined }))
    if (!shapes.length) return alert('Images cannot be saved as assets yet.')
    keep([...own, { id: uid(), cat, name: shapes[0].name, shapes }])
  }
  const all = [...starters, ...own]
  return <div className="space-y-1">
    {[...new Set([...all.map((a) => a.cat), 'My Assets'])].map((cat) => <details key={cat} open={cat === starters[0].cat}>
      <summary className="cursor-pointer py-1">{cat}</summary>
      <button className="btn mb-1 w-full" disabled={!selected.length} onClick={() => add(cat)}><Plus size={14} aria-hidden />Add from Selection</button>
      <div className="grid grid-cols-3 gap-1">{all.filter((a) => a.cat === cat).map((a) => <div key={a.id} className="group relative grid">
        <Tile name={a.name} shapes={a.shapes} />
        {own.includes(a) && <button aria-label={`Remove ${a.name}`} className="absolute right-0 top-0 opacity-60 hover:opacity-100" onClick={() => keep(own.filter((o) => o !== a))}><Trash2 size={11} aria-hidden /></button>}
      </div>)}</div>
    </details>)}
  </div>
}

// Names a step by what differs between the drawing before and after it
function describe(before: string, after: string): [typeof File, string] {
  const a: any[] = JSON.parse(before), b: any[] = JSON.parse(after)
  if (b.length > a.length) return [Plus, 'Add Layer']
  if (b.length < a.length) return [Trash2, 'Delete Layer']
  const old = new Map(a.map((s) => [s.id, s]))
  const s = b.find((i) => JSON.stringify(i) !== JSON.stringify(old.get(i.id)))
  const w = s && old.get(s.id)
  if (!w) return [Layers, 'Reorder Layers']
  const did = (...keys: string[]) => keys.some((k) => JSON.stringify(s[k]) !== JSON.stringify(w[k]))
  if (w.type === 'text' && s.type === 'path') return [Spline, 'Convert to Curves']
  if (did('symbol')) return s.symbol ? [SquareStack, 'Create Symbol'] : [Unlink, 'Detach Symbol']
  if (did('gradient')) return [Blend, 'Edit Gradient']
  if (did('fill')) return [Palette, 'Change Fill']
  if (did('stroke', 'strokeWidth')) return [Palette, 'Change Stroke']
  if (did('shadow', 'shadowColor', 'shadowX', 'shadowY', 'shadowAlpha')) return [SquareStack, w.shadow || w.shadowColor ? 'Edit Outer Shadow' : 'Add Outer Shadow']
  if (did('text', 'size', 'spacing', 'lineHeight', 'font', 'baseline')) return [Type, 'Edit Text']
  if (did('d', 'nodes', 'points', 'extras')) return [Spline, 'Edit Nodes']
  if (did('width', 'height')) return [Maximize2, 'Resize Layer']
  if (did('x', 'y')) return [Move, 'Move Layer']
  if (did('rotation')) return [RotateCw, 'Rotate Layer']
  return [Pencil, 'Edit Layer']
}

export function History() {
  const { past, future, shapes, gesture, jump } = useStore()
  const at = past.length
  const steps = useMemo(() => {
    if (gesture !== null) return null
    const all = [...past, JSON.stringify(shapes), ...[...future].reverse()]
    return all.map((s, i) => (i ? describe(all[i - 1], s) : ([File, past.length >= 100 ? 'Oldest kept step' : 'Document Opened'] as [typeof File, string])))
  }, [past, future, shapes, gesture])
  const total = past.length + future.length
  return <div className="space-y-1">
    <input type="range" aria-label="Scrub history" className="w-full" min={0} max={total} value={at} disabled={!total} onChange={(e) => jump(+e.target.value)} />
    <ol className="max-h-40 overflow-y-auto">{steps?.map(([Icon, label], i) => <li key={i}>
      <button className={`flex w-full items-center gap-2 rounded px-1 py-0.5 text-left ${i === at ? 'bg-hover' : ''} ${i > at ? 'opacity-40' : ''}`} aria-current={i === at ? 'step' : undefined} onClick={() => jump(i)}><Icon size={12} aria-hidden />{label}</button>
    </li>)}</ol>
  </div>
}

// canvas drop target and right-click menu
export function CanvasReuse() {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const on = (e: Event) => {
      const el = paper.view?.element, m = e as DragEvent
      if (e.type === 'pointerdown') { if (!(e.target as Element).closest('[data-menu]')) setMenu(null); return }
      if (e.target !== el) return
      const r = el.getBoundingClientRect()
      if (e.type === 'contextmenu') {
        const st = useStore.getState()
        if (!st.shapes.some((s) => s.symbol && st.selected.includes(s.id))) return
        e.preventDefault()
        setMenu({ x: m.clientX, y: m.clientY })
      } else if (dragged) {
        e.preventDefault()
        if (e.type === 'drop') { place(dragged, paper.view.viewToProject(new paper.Point(m.clientX - r.left, m.clientY - r.top))); dragged = null }
      }
    }
    const types = ['pointerdown', 'contextmenu', 'dragover', 'drop']
    types.forEach((t) => window.addEventListener(t, on, true))
    return () => types.forEach((t) => window.removeEventListener(t, on, true))
  }, [])
  return menu && <button data-menu className="btn fixed z-50 bg-panel" style={{ left: menu.x, top: menu.y }} onClick={() => { detach(); setMenu(null) }}><Unlink size={14} aria-hidden />Detach Symbol</button>
}
