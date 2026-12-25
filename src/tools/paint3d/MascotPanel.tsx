import { useEffect, useState } from 'react'
import type { Extras } from './accessories'

const pill = (on: boolean) => `rounded-xl px-2 py-2 ${on ? 'bg-accent text-white' : 'bg-bg'}`
const colors = ['#e63946', '#1d6fdc', '#ffd23f', '#2a9d5c', '#1c1c1e', '#ffffff']

export default function MascotPanel({ onChange }: { onChange: (e: Extras) => void }) {
  const [o, setO] = useState<Extras>({ body: false, head: 'None', eyes: 'None', bodyColor: '#1d6fdc', headColor: '#e63946', eyeColor: '#1c1c1e' })
  useEffect(() => onChange(o), [o])
  const set = (patch: Partial<Extras>) => setO((v) => ({ ...v, ...patch }))
  const row = <T,>(title: string, options: [string, T][], current: T, pick: (v: T) => void, key: 'bodyColor' | 'headColor' | 'eyeColor') => (
    <div className="space-y-1">
      <p className="text-muted">{title}</p>
      <div className="grid grid-cols-2 gap-1">
        {options.map(([name, v]) => <button key={name} className={pill(current === v)} onClick={() => pick(v)}>{name}</button>)}
      </div>
      <div className="flex gap-2">
        {colors.map((c) => <button key={c} aria-label={`${title} colour ${c}`} style={{ background: c }} onClick={() => set({ [key]: c })} className={`h-6 w-6 rounded-full border border-line ${o[key] === c ? 'ring-2 ring-accent' : ''}`} />)}
      </div>
    </div>
  )
  const same = <T extends string>(list: T[]) => list.map((v): [string, T] => [v, v])
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Accessories</h3>
      {row('Body', [['Head Only', false], ['Vinyl Toy Body', true]], o.body, (body) => set({ body }), 'bodyColor')}
      {row('Headwear', same<Extras['head']>(['None', 'Baseball Cap', 'Crown', 'Headphones', 'Antenna']), o.head, (head) => set({ head }), 'headColor')}
      {row('Eyewear', same<Extras['eyes']>(['None', 'Round Glasses', 'Visor / VR Goggles']), o.eyes, (eyes) => set({ eyes }), 'eyeColor')}
    </section>
  )
}
