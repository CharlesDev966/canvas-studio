import { useCallback, useRef, useState, type Ref } from 'react'
import JSZip from 'jszip'
import Seo from '../Seo'
import ColorPickerWithEyedropper from '../components/ColorPickerWithEyedropper'
import { download } from '../geometry'
import Stage, { type StageHandle } from '../tools/shared/Stage'
import { ToolShell, Section, Segmented, Switch, Slider, Row, BackgroundFields, button, primary, field, pill } from '../tools/shared/ui'
import { useExport } from '../tools/shared/useExport'
import { useImagePaste } from '../tools/shared/useImagePaste'
import type { Background } from '../tools/shared/paint'
import { sizes, layouts, bezels, drawSlide, renderSlide, type Shots, type Slide } from '../tools/store/draw'

const bg: Background = { mode: 'mesh', colors: ['#312e81', '#7c3aed', '#ec4899'], third: true, angle: 135, grain: 4 }
const make = (headline: string, subtitle: string, kicker: string, layout: Slide['layout'], demo: number): Slide => ({ id: crypto.randomUUID(), headline, subtitle, kicker, layout, demo, image: null, bg })
const start = (): Shots => ({
  size: 'ios69', sync: true, bg, bezel: 'black', island: true, scale: 100, offset: 0, weight: 800, color: '#ffffff', align: 'center', shadow: true,
  slides: [make('Design faster on the go', 'Everything you need in one place', 'New', 'classic', 0), make('See your progress', 'Clear insights at a glance', 'Fast', 'left', 1), make('Share it anywhere', 'Export in one tap', '', 'bottom', 2)]
})

function Shot({ state, index, handle }: { state: Shots; index: number; handle?: Ref<StageHandle> }) {
  const [width, height] = sizes[state.size]
  const draw = useCallback((scope: paper.PaperScope) => drawSlide(scope, state, index), [state, index])
  return <Stage ref={handle} width={width} height={height} label={`Slide ${index + 1} preview`} draw={draw} />
}

export default function StoreShotsPage() {
  const [state, setState] = useState(start)
  const [at, setAt] = useState(0)
  const [all, setAll] = useState(false)
  const [tab, setTab] = useState('Slides')
  const [busy, setBusy] = useState(false)
  const canvas = useRef<StageHandle>(null)
  const active = Math.min(at, state.slides.length - 1), slide = state.slides[active]
  const { toast, setToast, save, copy } = useExport(canvas, `store-shot-${active + 1}.png`)
  const update = (patch: Partial<Shots>) => setState((s) => ({ ...s, ...patch }))
  const edit = useCallback((patch: Partial<Slide>) => setState((s) => ({ ...s, slides: s.slides.map((x, i) => (i === active ? { ...x, ...patch } : x)) })), [active])
  const load = useImagePaste(useCallback((image: HTMLImageElement) => edit({ image }), [edit]), setToast)
  const add = (from?: Slide) => {
    const next = from ? { ...from, id: crypto.randomUUID() } : make('Your next big feature', 'Describe it in one line', '', 'classic', state.slides.length % 3)
    update({ slides: [...state.slides.slice(0, active + 1), next, ...state.slides.slice(active + 1)] })
    setAt(active + 1)
  }
  const zip = async () => {
    setBusy(true)
    try {
      const files = new JSZip()
      for (let i = 0; i < state.slides.length; i++) files.file(`store-shot-${i + 1}.png`, await renderSlide(state, i))
      download(await files.generateAsync({ type: 'blob' }), 'store-shots.zip')
    } catch { setToast('Could not build the ZIP. Try a smaller size.') }
    setBusy(false)
  }
  const text = (name: string, key: 'kicker' | 'headline' | 'subtitle') => (
    <label className="block text-[13px]">{name}<input className={field} value={slide[key]} onChange={(e) => edit({ [key]: e.target.value })} /></label>
  )
  const full = state.slides.length >= 5

  return (
    <main className="studio h-full overflow-auto bg-zinc-50 text-zinc-900 dark:bg-black dark:text-zinc-100 lg:flex lg:flex-col lg:overflow-hidden"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]) }}>
      <Seo page="store" />
      <ToolShell title="Store Shots" onCopy={copy} onSave={save} toast={toast} tabs={['Slides', 'Device', 'Style', 'Export']} tab={tab} onTab={setTab}
        leftName="Slides and device" left={<>
          <Section tab="Slides" title={`Slide ${active + 1}`}>
            <label className="block text-[13px]">Store size
              <select className={field} value={state.size} onChange={(e) => update({ size: e.target.value as Shots['size'] })}>
                {Object.entries(sizes).map(([id, [w, h, name]]) => <option key={id} value={id}>{name} ({w}×{h})</option>)}
              </select>
            </label>
            <label className={`${button} w-full cursor-pointer`}>Upload screenshot
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => { load(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            {text('Badge', 'kicker')}{text('Headline', 'headline')}{text('Subtitle', 'subtitle')}
          </Section>
          <Section tab="Device" title="Layout and device">
            <div className="grid grid-cols-2 gap-1">{Object.entries(layouts).map(([id, name]) => <button key={id} aria-pressed={slide.layout === id} className={pill(slide.layout === id)} onClick={() => edit({ layout: id as Slide['layout'] })}>{name}</button>)}</div>
            <div className="grid grid-cols-2 gap-1">{Object.entries(bezels).map(([id, name]) => <button key={id} aria-pressed={state.bezel === id} className={pill(state.bezel === id)} onClick={() => update({ bezel: id as Shots['bezel'] })}>{name}</button>)}</div>
            <Switch label="Dynamic Island" checked={state.island} onChange={(island) => update({ island })} />
            <Slider label="Device scale" value={state.scale} min={65} max={115} unit="%" onChange={(scale) => update({ scale })} />
            <Slider label="Vertical offset" value={state.offset} min={-20} max={20} unit="%" onChange={(offset) => update({ offset })} />
          </Section>
        </>}
        rightName="Style and export" right={<>
          <Section tab="Style" title="Background">
            <Switch label="Sync across all slides" checked={state.sync} onChange={(sync) => update(sync ? { sync, bg: slide.bg } : { sync, slides: state.slides.map((s) => ({ ...s, bg: state.bg })) })} />
            <BackgroundFields state={state.sync ? state.bg : slide.bg} update={(patch) => (state.sync ? update({ bg: { ...state.bg, ...patch } }) : edit({ bg: { ...slide.bg, ...patch } }))} />
          </Section>
          <Section tab="Style" title="Typography">
            <Row label="Weight" value={state.weight} onPick={(weight) => update({ weight })} options={[[600, 'Semi'], [700, 'Bold'], [800, 'Extra'], [900, 'Black']]} />
            <Row label="Text color" value={state.color} onPick={(color) => update({ color })} options={[['#ffffff', 'White'], ['#0f172a', 'Dark']]} />
            <ColorPickerWithEyedropper label="Text" value={state.color} onChange={(color) => update({ color })} />
            <Row label="Alignment" value={state.align} onPick={(align) => update({ align })} options={[['center', 'Center'], ['left', 'Left']]} />
            <Switch label="Text shadow" checked={state.shadow} onChange={(shadow) => update({ shadow })} />
          </Section>
          <Section tab="Export" title="Export">
            <button className={`${primary} w-full`} onClick={save}>Export current slide</button>
            <button className={`${button} w-full`} onClick={copy}>Copy PNG</button>
            <button className={`${button} w-full disabled:opacity-40`} disabled={busy} onClick={zip}>{busy ? 'Building ZIP…' : 'Download All Slides (.zip)'}</button>
          </Section>
        </>}
        preview={<>
          <div className="w-full max-w-xs"><Segmented name="Preview" value={all ? 1 : 0} onPick={(v) => setAll(!!v)} options={[[0, 'Current'], [1, 'Side by side']]} /></div>
          {all
            ? <div className="flex w-full gap-2 overflow-x-auto p-1">{state.slides.map((s, i) => <div key={s.id} onClick={() => setAt(i)} className={`w-28 shrink-0 cursor-pointer rounded-lg lg:w-44 ${i === active ? 'ring-2 ring-zinc-900 dark:ring-white' : ''}`}><Shot state={state} index={i} handle={i === active ? canvas : undefined} /></div>)}</div>
            : <div className="flex w-full justify-center [&>*]:max-h-[42vh] lg:[&>*]:max-h-[68vh]"><Shot key={slide.id} state={state} index={active} handle={canvas} /></div>}
          <div className="flex max-w-full gap-1 overflow-x-auto whitespace-nowrap">
            {state.slides.map((s, i) => <button key={s.id} className={pill(i === active)} onClick={() => setAt(i)}>Slide {i + 1}</button>)}
            <button className={`${button} disabled:opacity-40`} disabled={full} onClick={() => add()}>+ Add</button>
            <button className={`${button} disabled:opacity-40`} disabled={full} onClick={() => add(slide)}>Duplicate</button>
            <button className={`${button} disabled:opacity-40`} disabled={state.slides.length < 2} onClick={() => update({ slides: state.slides.filter((_, i) => i !== active) })}>Delete</button>
          </div>
        </>} />
    </main>
  )
}
