import { createContext, useContext, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Copy, Download, Moon, Sun } from 'lucide-react'
import ColorPickerWithEyedropper from '../../components/ColorPickerWithEyedropper'
import type { Background } from './paint'
import AuraFields from '../../components/AuraFields'
import { defaultAura } from '../../aura'

export const hairline = 'border border-zinc-200 dark:border-zinc-800'
const ring = 'outline-none focus-visible:ring-2 focus-visible:ring-zinc-400'
export const field = `w-full min-w-0 rounded-lg ${hairline} bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-[13px] text-zinc-900 dark:text-zinc-100 ${ring}`
export const button = `inline-flex h-8 items-center justify-center gap-1.5 rounded-lg ${hairline} bg-white dark:bg-zinc-900 px-3 text-[13px] font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 ${ring}`
const solid = 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
export const primary = `inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border ${solid} px-3 text-[13px] font-medium hover:opacity-90 ${ring}`
export const pill = (on: boolean) => `rounded-lg border px-2 py-1.5 text-[13px] ${ring} ${on ? solid : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900'}`
export const label = 'text-[13px] text-zinc-600 dark:text-zinc-400'
const value = 'font-mono text-xs tabular-nums text-zinc-900 dark:text-zinc-100'
export const panel = `lg:w-72 lg:shrink-0 lg:overflow-auto lg:rounded-xl lg:border lg:border-zinc-200 lg:dark:border-zinc-800 lg:bg-white/80 lg:dark:bg-zinc-950/80 lg:backdrop-blur-md`

// On phones only the sections of the chosen tab are shown; large screens show them all.
const ActiveTab = createContext('')

export function Section({ tab, title, children }: { tab: string; title: string; children: ReactNode }) {
  const active = useContext(ActiveTab)
  return (
    <section data-tab={tab} className={`space-y-3 border-b border-zinc-200 dark:border-zinc-800 p-4 last:border-0 ${active === tab ? '' : 'max-lg:hidden'}`}>
      <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-500">{title}</h2>
      {children}
    </section>
  )
}

export const Segmented = <T extends string | number>({ name, options, value: current, onPick }: { name: string; options: [T, ReactNode][]; value: T; onPick: (v: T) => void }) => (
  <div role="group" aria-label={name} className="flex h-8 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-0.5">
    {options.map(([id, text]) => (
      <button key={id} aria-pressed={current === id} onClick={() => onPick(id)}
        className={`min-w-0 flex-1 truncate rounded-md px-1 text-xs font-medium transition ${ring} ${current === id ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'}`}>
        {text}
      </button>
    ))}
  </div>
)

export function Row<T extends string | number>({ label: name, options, value: current, onPick }: { label: string; options: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="space-y-1.5">
      <p className={label}>{name}</p>
      <Segmented name={name} options={options} value={current} onPick={onPick} />
    </div>
  )
}

export function Slider({ label: name, value: current, min, max, unit = '', onChange }: { label: string; value: number; min: number; max: number; unit?: string; onChange: (n: number) => void }) {
  return (
    <label className={`block ${label}`}>
      <span className="flex justify-between"><span>{name}</span><span className={value}>{Math.round(current)}{unit}</span></span>
      <input type="range" min={min} max={max} value={current} onChange={(e) => onChange(e.target.valueAsNumber)} />
    </label>
  )
}

export const Switch = ({ label: name, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) => (
  <label className={`relative flex min-h-[28px] cursor-pointer items-center justify-between gap-2 ${label}`}>
    {name}
    <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
    <span aria-hidden className="relative h-[18px] w-8 shrink-0 rounded-full bg-zinc-300 dark:bg-zinc-700 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-3.5 after:w-3.5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-zinc-900 peer-checked:after:translate-x-3.5 peer-focus-visible:ring-2 peer-focus-visible:ring-zinc-400 dark:peer-checked:bg-white dark:peer-checked:after:bg-zinc-900" />
  </label>
)

export function BackgroundFields({ state, update }: { state: Background; update: (patch: Partial<Background>) => void }) {
  return <>
    <Row label="Fill" value={state.mode} onPick={(mode) => update(mode === 'aura' && !state.aura ? { mode, aura: defaultAura() } : { mode })} options={[['solid', 'Solid'], ['linear', 'Linear'], ['mesh', 'Mesh'], ['aura', 'Aura']]} />
    {state.mode === 'aura' && state.aura ? <AuraFields aura={state.aura} onChange={(aura) => update({ aura })} button={`rounded-lg ${hairline}`} grain={false} /> : <>
      {state.colors.slice(0, state.mode === 'solid' ? 1 : state.third ? 3 : 2).map((color, i) => (
        <ColorPickerWithEyedropper key={i} label={`Color ${i + 1}`} value={color}
          onChange={(hex) => update({ colors: state.colors.map((old, j) => (j === i ? hex : old)) as Background['colors'] })} />
      ))}
      {state.mode !== 'solid' && <>
        <Switch label="Use a third color" checked={state.third} onChange={(third) => update({ third })} />
        <Slider label="Gradient angle" value={state.angle} min={0} max={360} unit="°" onChange={(angle) => update({ angle })} />
      </>}
    </>}
    <Slider label={state.mode === 'aura' ? 'Subtle grain' : 'Grain'} value={state.grain} min={0} max={30} unit="%" onChange={(grain) => update({ grain })} />
  </>
}

interface ShellProps {
  title: string; onCopy: () => void; onSave: () => void; toast: string
  tabs: string[]; tab: string; onTab: (tab: string) => void
  copyName?: string; saveName?: string
  preview: ReactNode; left: ReactNode; right: ReactNode; leftName: string; rightName: string
}

export function ToolShell({ title, onCopy, onSave, toast, tabs, tab, onTab, preview, left, right, leftName, rightName, copyName = 'Copy image', saveName = 'PNG' }: ShellProps) {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const toggle = () => { document.documentElement.classList.toggle('dark', !dark); setDark(!dark) }
  return (
    <ActiveTab.Provider value={tab}>
      <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-950/80 px-3 backdrop-blur-md">
        <Link to="/" aria-label="Back to the studio" className={`flex items-center gap-2 text-[13px] text-zinc-500 ${ring}`}>
          <img src="/icon-192.png" alt="" className="h-6 w-6 rounded-md" /><span className="max-sm:hidden">Studio</span>
        </Link>
        <span aria-hidden className="text-zinc-300 dark:text-zinc-700">/</span>
        <h1 className="mr-auto truncate text-[13px] font-semibold">{title}</h1>
        <button className={`${button} w-8 !px-0`} aria-label={dark ? 'Light mode' : 'Dark mode'} title={dark ? 'Light mode' : 'Dark mode'} onClick={toggle}>
          {dark ? <Sun size={15} aria-hidden /> : <Moon size={15} aria-hidden />}
        </button>
        <button className={button} aria-label={copyName} title={copyName} onClick={onCopy}><Copy size={15} aria-hidden /><span className="max-sm:hidden">Copy</span></button>
        <button className={primary} aria-label={`Export ${saveName}`} title={`Export ${saveName}`} onClick={onSave}><Download size={15} aria-hidden />Export</button>
      </header>
      <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row lg:gap-3 lg:p-3">
        {/* phones: the preview and tabs stay put while the controls scroll underneath */}
        <div className="sticky top-12 z-20 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-950/90 backdrop-blur lg:static lg:order-2 lg:flex lg:min-w-0 lg:flex-1 lg:flex-col lg:justify-center lg:border-0 lg:!bg-transparent lg:backdrop-blur-none">
          <div className="flex flex-col items-center gap-2 p-3 lg:p-0">{preview}</div>
          <div className="px-3 pb-2 lg:hidden">
            <Segmented name="Control groups" options={tabs.map((t) => [t, t])} value={tab} onPick={onTab} />
          </div>
        </div>
        <aside aria-label={leftName} className={`${panel} lg:order-1`}>{left}</aside>
        <aside aria-label={rightName} className={`${panel} lg:order-3`}>{right}</aside>
      </div>
      {toast && <p role="status" className={`fixed bottom-4 left-1/2 z-40 w-max max-w-[92vw] -translate-x-1/2 rounded-lg ${hairline} bg-white dark:bg-zinc-900 px-3 py-2 text-[13px] shadow-lg`}>{toast}</p>}
    </ActiveTab.Provider>
  )
}
