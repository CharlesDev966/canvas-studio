import ColorPickerWithEyedropper from '../../components/ColorPickerWithEyedropper'
import { BackgroundFields, Row, Section, Slider, Switch, button, field, label as text, pill } from '../shared/ui'
import { icons } from './icons'
import { templates, type BentoState, type TemplateId, type Tile } from './types'

export function GridControls({ state, update }: { state: BentoState; update: (patch: Partial<BentoState>) => void }) {
  return <>
    <Section tab="Layout" title="Layout">
      <div className="grid grid-cols-2 gap-1">
        {(Object.keys(templates) as TemplateId[]).map((id) => (
          <button key={id} aria-pressed={state.template === id} className={pill(state.template === id)} onClick={() => update({ template: id })}>{templates[id].name}</button>
        ))}
      </div>
      <Row label="Canvas" value={state.format} onPick={(format) => update({ format })} options={[['square', '1200×1200'], ['wide', '1600×900']]} />
      <Slider label="Outer padding" value={state.padding} min={16} max={64} unit="px" onChange={(padding) => update({ padding })} />
      <Slider label="Grid gap" value={state.gap} min={8} max={32} unit="px" onChange={(gap) => update({ gap })} />
      <Slider label="Corner radius" value={state.radius} min={12} max={36} unit="px" onChange={(radius) => update({ radius })} />
    </Section>
    <Section tab="Background" title="Background"><BackgroundFields state={state} update={update} /></Section>
  </>
}

interface Props { tiles: Tile[]; selected: number | null; onSelect: (i: number) => void; update: (patch: Partial<Tile>) => void; onFile: (file?: File) => void }
const modes = { stat: 'Stat', image: 'Image', feature: 'Text', accent: 'Accent' }

export function TileControls({ tiles, selected, onSelect, update, onFile }: Props) {
  const t = selected === null ? null : tiles[selected]
  const input = (key: 'value' | 'label' | 'badge' | 'title' | 'icon', name: string) => (
    <label className={`block ${text}`}>{name}
      <input className={`${field} mt-1`} value={t![key]} onChange={(e) => update({ [key]: e.target.value })} />
    </label>
  )
  return <>
    <Section tab="Content" title="Tiles">
      <div className="grid grid-cols-2 gap-1">
        {tiles.map((tile, i) => (
          <button key={i} aria-pressed={selected === i} className={`truncate ${pill(selected === i)}`} onClick={() => onSelect(i)}>{i + 1}. {modes[tile.mode]}</button>
        ))}
      </div>
      {!t && <p className="text-[13px] text-zinc-500">Click a tile on the canvas, or pick one here.</p>}
    </Section>
    {!t && <Section tab="Style" title="Style"><p className="text-[13px] text-zinc-500">Select a tile to style it.</p></Section>}
    {t && <>
      <Section tab="Content" title={`Tile ${selected! + 1}`}>
        <Row label="Content" value={t.mode} onPick={(mode) => update({ mode })} options={[['stat', 'Stat'], ['image', 'Image'], ['feature', 'Text'], ['accent', 'Accent']]} />
        {t.mode === 'stat' && <>{input('value', 'Number')}{input('label', 'Label')}{input('badge', 'Badge (optional)')}</>}
        {t.mode === 'feature' && <>
          {input('title', 'Title')}
          <label className={`block ${text}`}>Description
            <textarea rows={2} className={`${field} mt-1 resize-none`} value={t.desc} onChange={(e) => update({ desc: e.target.value })} />
          </label>
          <div className="grid grid-cols-5 gap-1">
            {Object.entries(icons).map(([name, Icon]) => (
              <button key={name} aria-label={name} aria-pressed={t.icon === name} className={`grid place-items-center ${pill(t.icon === name)}`} onClick={() => update({ icon: name })}><Icon size={16} aria-hidden /></button>
            ))}
          </div>
          {input('icon', 'Icon name or emoji')}
        </>}
        {t.mode === 'image' && <>
          <label className="block cursor-pointer rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 p-4 text-center text-[13px] font-medium ring-zinc-400 focus-within:ring-2">
            {t.image ? 'Replace image' : 'Upload image'}<span className="block text-xs font-normal text-zinc-500">or paste with Ctrl+V / ⌘V</span>
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          <Row label="Fit" value={t.fit} onPick={(fit) => update({ fit })} options={[['cover', 'Cover'], ['contain', 'Contain']]} />
          {t.image && <button className={`${button} w-full`} onClick={() => update({ image: null })}>Remove image</button>}
        </>}
      </Section>
      <Section tab="Style" title="Style">
        <ColorPickerWithEyedropper label="Tile" value={t.bg} onChange={(bg) => update({ bg })} />
        <Switch label="Gradient" checked={t.gradient} onChange={(gradient) => update({ gradient })} />
        {t.gradient && <ColorPickerWithEyedropper label="Tile 2" value={t.bg2} onChange={(bg2) => update({ bg2 })} />}
        <Switch label="Frosted glass" checked={t.glass} onChange={(glass) => update({ glass })} />
        <Row label="Text" value={t.textColor} onPick={(textColor) => update({ textColor })} options={[['#ffffff', 'Light'], ['#141416', 'Dark']]} />
        <ColorPickerWithEyedropper label="Text" value={t.textColor} onChange={(textColor) => update({ textColor })} />
        <Row label="Align" value={t.align} onPick={(align) => update({ align })} options={[['left', 'Left'], ['center', 'Center']]} />
      </Section>
    </>}
  </>
}
