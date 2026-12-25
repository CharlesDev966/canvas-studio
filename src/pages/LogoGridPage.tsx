import { useEffect, useRef, useState } from 'react'
import paper from 'paper'
import Seo from '../Seo'
import ColorPickerWithEyedropper from '../components/ColorPickerWithEyedropper'
import { download } from '../geometry'
import { ToolShell, Section, Switch, Slider, Row, button, primary, pill } from '../tools/shared/ui'
import { cellAt, mirrored, pathOf, isoKeys, isoPoints, templates, type Cell, type Cells, type Grid, type Mirror, type Shape } from '../tools/logo/grid'
import { KEY } from '../tools/trace/openInStudio'
import { ICON_KEY } from './IconPackPage'

const swatches = ['#111827', '#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#e11d48', '#ffffff']
const tools: [Shape | 'erase', string][] = [['square', 'Square'], ['quarter', 'Quarter Circle'], ['half', 'Half Circle'], ['circle', 'Full Circle'], ['triangle', 'Triangle'], ['erase', 'Eraser']]

function guidePaths(grid: Grid, golden: boolean) {
  let d = ''
  if (grid === 'iso') d = isoKeys.map((k) => 'M' + isoPoints(...(k.split(',').map(Number) as [number, number])).join('L') + 'Z').join('')
  else for (let i = 0; i <= grid; i++) d += `M${(i * 800) / grid} 0V800M0 ${(i * 800) / grid}H800`
  if (golden) {
    for (let i = 0, r = 360; i < 4; i++, r /= 1.618) d += `M${400 - r} 400a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`
    d += 'M0 0L800 800M800 0L0 800M400 0V800M0 400H800'
  }
  return d
}

export default function LogoGridPage() {
  const [grid, setGrid] = useState<Grid>(8)
  const [doc, setDoc] = useState<{ past: Record<string, Cells>[]; now: Record<string, Cells>; future: Record<string, Cells>[] }>({ past: [], now: {}, future: [] })
  const [tool, setTool] = useState<Shape | 'erase'>('quarter')
  const [rot, setRot] = useState(0)
  const [mirror, setMirror] = useState<Mirror>('off')
  const [guides, setGuides] = useState(true)
  const [golden, setGolden] = useState(false)
  const [multi, setMulti] = useState(false)
  const [color, setColor] = useState('#4f46e5')
  const [back, setBack] = useState<'none' | '#ffffff' | '#111111'>('none')
  const [gap, setGap] = useState(0)
  const [merge, setMerge] = useState(false)
  const [keepGrid, setKeepGrid] = useState(false)
  const [tab, setTab] = useState('Shapes')
  const [toast, setToast] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const scope = useRef<paper.PaperScope>()
  const stroke = useRef<Set<string> | null>(null)
  const cells = doc.now[grid] ?? {}

  // one path per cell, or one united path per colour
  const shapes = () => {
    const list = Object.entries(cells).map(([key, cell]) => ({ d: pathOf(grid, key, cell, gap), color: multi ? cell.color : color }))
    if (!merge || !scope.current) return list
    scope.current.activate()
    const groups = new Map<string, paper.PathItem>()
    for (const { d, color } of list) {
      const next = new scope.current.CompoundPath({ pathData: d, insert: false }) as unknown as paper.PathItem
      const old = groups.get(color)
      groups.set(color, old ? old.unite(next, { insert: false }) : next)
    }
    paper.activate()
    return [...groups].map(([color, item]) => ({ color, d: item.pathData }))
  }
  const svg = (background: boolean, lines: boolean) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800">${background && back !== 'none' ? `<rect width="800" height="800" fill="${back}"/>` : ''}${shapes().map((s) => `<path fill="${s.color}" d="${s.d}"/>`).join('')}${lines ? `<path fill="none" stroke="#94a3b8" stroke-width="1" d="${guidePaths(grid, golden)}"/>` : ''}</svg>`

  useEffect(() => {
    const own = new paper.PaperScope()
    canvas.current!.setAttribute('hidpi', 'off')
    own.setup(canvas.current!)
    own.view.viewSize = new own.Size(800, 800)
    scope.current = own
    paper.activate()
    return () => { own.project.remove() }
  }, [])
  useEffect(() => {
    const own = scope.current!
    const list = shapes()
    own.activate()
    own.project.activeLayer.removeChildren()
    for (const s of list) new own.CompoundPath({ pathData: s.d, fillColor: s.color })
    if (guides) new own.CompoundPath({ pathData: guidePaths(grid, golden), strokeColor: new own.Color(0.5, 0.6, 0.7, 0.45), strokeWidth: 1 })
    own.view.update()
    paper.activate()
  })

  const commit = (next: Cells) => setDoc((d) => ({ past: [...d.past.slice(-99), d.now], now: { ...d.now, [grid]: next }, future: [] }))
  const undo = () => setDoc((d) => (d.past.length ? { past: d.past.slice(0, -1), now: d.past[d.past.length - 1], future: [d.now, ...d.future] } : d))
  const redo = () => setDoc((d) => (d.future.length ? { past: [...d.past, d.now], now: d.future[0], future: d.future.slice(1) } : d))

  const paint = (e: React.PointerEvent, first: boolean) => {
    const r = canvas.current!.getBoundingClientRect()
    const key = cellAt(grid, ((e.clientX - r.left) * 800) / r.width, ((e.clientY - r.top) * 800) / r.height)
    if (!key || !stroke.current || stroke.current.has(key)) return
    const old = cells[key], shape = grid === 'iso' ? 'triangle' : (tool as Shape)
    let next: Cell | null = tool === 'erase' ? null : { shape, rot, color }
    // tapping the same shape again turns it (isometric triangles toggle off)
    if (first && next && old?.shape === shape && (!multi || old.color === color)) next = grid === 'iso' ? null : { ...old, rot: (old.rot + 1) % 4 }
    const all = { ...cells }
    for (const [k, value] of mirrored(grid, key, next, mirror)) {
      stroke.current.add(k)
      if (value) all[k] = value
      else delete all[k]
    }
    // a whole drag is a single undo step
    if (first) commit(all)
    else setDoc((d) => ({ ...d, now: { ...d.now, [grid]: all } }))
  }

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      if (!(e.ctrlKey || e.metaKey) || (k !== 'z' && k !== 'y')) return
      e.preventDefault()
      if (k === 'y' || e.shiftKey) redo()
      else undo()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2500); return () => clearTimeout(t) }, [toast])

  const empty = !Object.keys(cells).length
  const need = (run: () => void) => () => (empty ? setToast('Place a shape first.') : run())
  const saveSvg = need(() => download(new Blob([svg(true, keepGrid)], { type: 'image/svg+xml' }), 'cloudie-logo.svg'))
  const savePng = need(() => {
    const img = new Image()
    img.onload = () => {
      const out = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 })
      out.getContext('2d')!.drawImage(img, 0, 0, 1024, 1024)
      out.toBlob((b) => b && download(b, 'cloudie-logo.png'))
    }
    img.src = 'data:image/svg+xml,' + encodeURIComponent(svg(true, keepGrid))
  })
  const copy = need(() => { navigator.clipboard.writeText(svg(true, keepGrid)).then(() => setToast('Copied SVG!'), () => setToast('Copying was blocked.')) })
  const send = (key: string, path: string) => need(() => {
    try { localStorage.setItem(key, svg(false, false)) } catch { return setToast('Could not hand the logo over.') }
    location.assign(path)
  })

  return (
    <main className="studio h-full overflow-auto bg-zinc-50 text-zinc-900 dark:bg-black dark:text-zinc-100 lg:flex lg:flex-col lg:overflow-hidden">
      <Seo page="logo" />
      <ToolShell title="Logo Grid" onCopy={copy} onSave={saveSvg} toast={toast} copyName="Copy SVG" saveName="SVG"
        tabs={['Grid', 'Shapes', 'Style', 'Export']} tab={tab} onTab={setTab}
        leftName="Grid and shapes" left={<>
          <Section tab="Grid" title="Grid">
            <Row label="Grid" value={grid === 'iso' ? 0 : grid} onPick={(n) => setGrid(n || 'iso')} options={[[6, '6×6'], [8, '8×8'], [10, '10×10'], [12, '12×12'], [0, 'Iso']]} />
            <Row label="Mirror" value={mirror} onPick={setMirror} options={[['off', 'Off'], ['h', 'Horiz.'], ['v', 'Vert.'], ['both', '4-Way']]} />
            <Switch label="Show Construction Guides" checked={guides} onChange={setGuides} />
            <Switch label="Golden ratio guides" checked={golden} onChange={setGolden} />
          </Section>
          <Section tab="Shapes" title="Shapes">
            <div className="grid grid-cols-2 gap-1">{tools.map(([id, name]) => <button key={id} aria-pressed={tool === id} className={pill(tool === id)} onClick={() => setTool(id)}>{name}</button>)}</div>
            <Row label="Orientation" value={rot} onPick={setRot} options={[[0, '0°'], [1, '90°'], [2, '180°'], [3, '270°']]} />
            <div className="grid grid-cols-3 gap-1">
              <button className={button} onClick={undo}>Undo</button><button className={button} onClick={redo}>Redo</button><button className={button} onClick={() => commit({})}>Clear</button>
            </div>
            <div className="flex flex-wrap gap-1">{templates.map(([name, g, make]) => <button key={name} className={button} onClick={() => { setGrid(g); setMulti(g === 'iso'); if (g !== 'iso') setColor(Object.values(make())[0].color); setDoc((d) => ({ past: [...d.past, d.now], now: { ...d.now, [g]: make() }, future: [] })) }}>{name}</button>)}</div>
          </Section>
        </>}
        rightName="Style and export" right={<>
          <Section tab="Style" title="Color">
            <Row label="Mode" value={multi ? 1 : 0} onPick={(v) => setMulti(!!v)} options={[[0, 'Single color'], [1, 'Multi-color']]} />
            <ColorPickerWithEyedropper label="Fill" value={color} onChange={setColor} />
            <div className="flex gap-1">{swatches.map((c) => <button key={c} aria-label={c} onClick={() => setColor(c)} className="h-7 w-7 rounded-full border border-zinc-300" style={{ background: c }} />)}</div>
            <Row label="Canvas" value={back} onPick={setBack} options={[['none', 'Transparent'], ['#ffffff', 'Light'], ['#111111', 'Dark']]} />
            <Slider label="Tile gap" value={gap} min={0} max={8} unit="px" onChange={setGap} />
            <Switch label="Merge Adjacent Shapes (Unite)" checked={merge} onChange={setMerge} />
          </Section>
          <Section tab="Export" title="Export">
            <Switch label="Export with Grid Lines" checked={keepGrid} onChange={setKeepGrid} />
            <button className={`${primary} w-full`} onClick={saveSvg}>Download SVG</button>
            <button className={`${button} w-full`} onClick={savePng}>Download PNG (1024)</button>
            <button className={`${button} w-full`} onClick={send(ICON_KEY, '/icon-pack')}>Open in Icon Pack</button>
            <button className={`${button} w-full`} onClick={send(KEY, '/')}>Open in Studio</button>
          </Section>
        </>}
        preview={
          <div className="aspect-square w-full max-w-[min(42vh,100%)] rounded-lg shadow-lg ring-1 ring-black/10 lg:max-w-[min(72vh,100%)]"
            style={{ background: back === 'none' ? 'repeating-conic-gradient(#e4e4e7 0 25%, #fff 0 50%) 0 0 / 20px 20px' : back }}>
            <canvas ref={canvas} aria-label="Logo grid" className="!h-full !w-full touch-none"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); stroke.current = new Set(); paint(e, true) }}
              onPointerMove={(e) => stroke.current && paint(e, false)}
              onPointerUp={() => { stroke.current = null }} onPointerCancel={() => { stroke.current = null }} />
          </div>
        } />
    </main>
  )
}
