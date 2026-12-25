import { useCallback, useEffect, useMemo, useState } from 'react'
import Seo from '../Seo'
import { ToolShell, Section, Segmented, Switch, button, primary, label } from '../tools/shared/ui'
import { useImagePaste } from '../tools/shared/useImagePaste'
import { trace, toSvg, samples, type Mode, type Options, type Result } from '../tools/trace/engine'
import { KEY } from '../tools/trace/openInStudio'

const presets: Record<Mode, Partial<Options>> = {
  bw: { colors: 2, precision: 1, noise: 8, blur: 0 },
  flat: { colors: 6, precision: 1, noise: 8, blur: 1 },
  detailed: { colors: 16, precision: 0.5, noise: 4, blur: 0 },
  line: { colors: 2, precision: 1, noise: 8, blur: 0 }
}

function Range({ name, value, min, max, step = 1, onChange }: { name: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  return (
    <label className={`block ${label}`}>
      <span className="flex justify-between"><span>{name}</span><span className="font-mono text-xs tabular-nums">{value}</span></span>
      <input type="range" className="w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(e.target.valueAsNumber)} />
    </label>
  )
}

export default function VectorTracePage() {
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [o, setO] = useState<Options>({ mode: 'flat', colors: 6, precision: 1, noise: 8, blur: 1, removeBg: false })
  const [result, setResult] = useState<Result | null>(null)
  const [view, setView] = useState<'traced' | 'side' | 'wire'>('traced')
  const [wireframe, setWireframe] = useState(false)
  const [tab, setTab] = useState('Presets')
  const [toast, setToast] = useState('')
  const update = (patch: Partial<Options>) => setO((old) => ({ ...old, ...patch }))
  const load = useImagePaste(setImage, setToast)

  useEffect(() => {
    if (!image) return
    const timer = setTimeout(() => {
      try { setResult(trace(image, o)) } catch { setToast('That image could not be traced.') }
    }, 150)
    return () => clearTimeout(timer)
  }, [image, o])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2500); return () => clearTimeout(t) }, [toast])

  const svg = useMemo(() => (result ? toSvg(result, result.fills) : ''), [result])
  const shown = useMemo(() => (!result ? '' : view === 'wire' ? toSvg(result, result.wire) : toSvg(result, result.fills + (wireframe ? result.wire : ''))), [result, view, wireframe])
  const size = useMemo(() => (svg ? (new Blob([svg]).size / 1024).toFixed(1) : '0'), [svg])
  const ready = !!result?.paths
  const sample = (src: string) => { const img = new Image(); img.onload = () => setImage(img); img.src = src }

  const copy = () => { if (ready) navigator.clipboard.writeText(svg).then(() => setToast('Copied SVG!'), () => setToast('Copying was blocked.')) }
  const download = () => {
    if (!ready) return
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    Object.assign(document.createElement('a'), { href: url, download: 'cloudie-traced.svg' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const open = () => {
    try { localStorage.setItem(KEY, svg) } catch { return setToast('Too large to hand over. Raise the noise filter or use fewer colors.') }
    location.assign('/')
  }
  const frame = 'max-h-[34vh] min-w-0 flex-1 object-contain lg:max-h-[65vh]'

  return (
    <main className="studio h-full overflow-auto bg-zinc-50 text-zinc-900 dark:bg-black dark:text-zinc-100 lg:flex lg:flex-col lg:overflow-hidden"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]) }}>
      <Seo page="trace" />
      <ToolShell title="Vector Trace" onCopy={copy} onSave={download} toast={toast} copyName="Copy SVG code" saveName="SVG"
        tabs={['Presets', 'Adjust', 'Export']} tab={tab} onTab={setTab}
        leftName="Image and presets" left={<>
          <Section tab="Presets" title="Image">
            <label className={`${button} w-full cursor-pointer`}>Upload PNG, JPG or WebP
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { load(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <div className="flex gap-2">{samples.map(([name, src]) => <button key={name} className={`${button} !h-auto flex-1 flex-col !p-1`} onClick={() => sample(src)}><img src={src} alt="" className="h-10 w-10 rounded" />{name}</button>)}</div>
          </Section>
          <Section tab="Presets" title="Trace preset">
            <Segmented name="Trace preset" value={o.mode} onPick={(mode) => update({ mode, ...presets[mode] })} options={[['bw', 'B&W Logo'], ['flat', 'Flat Color'], ['detailed', 'Detailed'], ['line', 'Line Art']]} />
          </Section>
        </>}
        rightName="Adjust and export" right={<>
          <Section tab="Adjust" title="Fine-tune">
            {(o.mode === 'flat' || o.mode === 'detailed') && <Range name="Colors" value={o.colors} min={2} max={24} onChange={(colors) => update({ colors })} />}
            <Range name="Curve tolerance" value={o.precision} min={0.1} max={5} step={0.1} onChange={(precision) => update({ precision })} />
            <Range name="Noise filter" value={o.noise} min={0} max={50} onChange={(noise) => update({ noise })} />
            <Range name="Blur pre-smooth" value={o.blur} min={0} max={5} onChange={(blur) => update({ blur })} />
            <Switch label="Remove Background" checked={o.removeBg} onChange={(removeBg) => update({ removeBg })} />
            <Switch label="Show Vector Wireframe" checked={wireframe} onChange={setWireframe} />
          </Section>
          <Section tab="Export" title="Export">
            <button className={`${primary} w-full disabled:opacity-40`} disabled={!ready} onClick={download}>Download SVG</button>
            <button className={`${button} w-full disabled:opacity-40`} disabled={!ready} onClick={copy}>Copy SVG Code</button>
            <button className={`${button} w-full disabled:opacity-40`} disabled={!ready} onClick={open}>Open in Studio</button>
          </Section>
        </>}
        preview={<>
          <div className="w-full max-w-sm"><Segmented name="Preview" value={view} onPick={setView} options={[['traced', 'Traced SVG'], ['side', 'Side-by-Side'], ['wire', 'Wireframe']]} /></div>
          <div className="flex min-h-[180px] w-full items-center justify-center gap-2 rounded-lg p-2" style={{ background: 'repeating-conic-gradient(#e4e4e7 0 25%, #fff 0 50%) 0 0 / 20px 20px' }}>
            {!image ? <p className="text-center text-[13px] text-zinc-600">Upload, paste with Ctrl/⌘ + V, or try a sample.</p> : <>
              {view === 'side' && <img src={image.src} alt="Original" className={frame} />}
              {shown ? <img src={'data:image/svg+xml,' + encodeURIComponent(shown)} alt="Traced result" className={frame} /> : <p className="text-[13px] text-zinc-600">Tracing…</p>}
            </>}
          </div>
          <p className="font-mono text-xs text-zinc-500">Paths: {result?.paths ?? 0} | Nodes: {result?.nodes ?? 0} | Size: {size} KB</p>
        </>} />
    </main>
  )
}
