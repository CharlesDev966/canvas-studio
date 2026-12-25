import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useState } from 'react'
import ColorPickerWithEyedropper from '../../components/ColorPickerWithEyedropper'
import type { Background } from './paint'

export const field = 'w-full min-w-0 rounded-xl bg-bg px-3 py-2 outline-none focus:ring-2 ring-accent'
export const pill = (on: boolean) => `rounded-xl px-2 py-2 ${on ? 'bg-accent text-white' : 'bg-bg'}`
export const panel = 'space-y-4 rounded-3xl border border-line bg-panel p-4 lg:w-72 lg:shrink-0 lg:overflow-auto'

export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-2 border-b border-line pb-4 last:border-0">
    <h2 className="font-semibold">{title}</h2>
    {children}
  </section>
)

export function Row<T extends string | number>({ label, options, value, onPick }: { label: string; options: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1 text-muted">{label}</p>
      <div className="flex gap-1">
        {options.map(([id, name]) => <button key={id} aria-pressed={value === id} className={`flex-1 ${pill(value === id)}`} onClick={() => onPick(id)}>{name}</button>)}
      </div>
    </div>
  )
}

export function Slider({ label, value, min, max, unit = '', onChange }: { label: string; value: number; min: number; max: number; unit?: string; onChange: (n: number) => void }) {
  return (
    <label className="block text-muted">{label}: {Math.round(value)}{unit}
      <input type="range" min={min} max={max} value={value} className="w-full" onChange={(e) => onChange(e.target.valueAsNumber)} />
    </label>
  )
}

export const Switch = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) => (
  <label className="flex cursor-pointer items-center justify-between gap-2">
    {label}
    <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
  </label>
)

export function BackgroundFields({ state, update }: { state: Background; update: (patch: Partial<Background>) => void }) {
  return <>
    <Row label="Fill" value={state.mode} onPick={(mode) => update({ mode })} options={[['solid', 'Solid'], ['linear', 'Linear'], ['mesh', 'Mesh']]} />
    {state.colors.slice(0, state.mode === 'solid' ? 1 : state.third ? 3 : 2).map((color, i) => (
      <ColorPickerWithEyedropper key={i} label={`Color ${i + 1}`} value={color}
        onChange={(hex) => update({ colors: state.colors.map((old, j) => (j === i ? hex : old)) as Background['colors'] })} />
    ))}
    {state.mode !== 'solid' && <>
      <Switch label="Use a third color" checked={state.third} onChange={(third) => update({ third })} />
      <Slider label="Gradient angle" value={state.angle} min={0} max={360} unit="°" onChange={(angle) => update({ angle })} />
    </>}
    <Slider label="Grain" value={state.grain} min={0} max={30} unit="%" onChange={(grain) => update({ grain })} />
  </>
}

export function ToolShell({ title, onCopy, onSave, toast, children }: { title: string; onCopy: () => void; onSave: () => void; toast: string; children: ReactNode }) {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const toggle = () => { document.documentElement.classList.toggle('dark', !dark); setDark(!dark) }
  const top = 'rounded-2xl px-3 py-2'
  return <>
    <header className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-2">
      <Link to="/" className="flex items-center gap-2 text-accent"><img src="/icon-192.png" alt="" className="h-8 w-8 rounded-xl" />Studio</Link>
      <h1 className="mr-auto text-base font-semibold">{title}</h1>
      <button className={`${top} bg-bg`} onClick={toggle}>{dark ? 'Light mode' : 'Dark mode'}</button>
      <button className={`${top} bg-bg`} onClick={onCopy}>Copy image</button>
      <button className={`${top} bg-accent text-white`} onClick={onSave}>Export PNG</button>
    </header>
    <div className="flex flex-col gap-3 p-3 lg:min-h-0 lg:flex-1 lg:flex-row">{children}</div>
    {toast && <p role="status" className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2 rounded-2xl border border-line bg-panel px-4 py-2 shadow-xl">{toast}</p>}
  </>
}
