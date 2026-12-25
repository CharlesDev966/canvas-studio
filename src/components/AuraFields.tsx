import { Plus, Shuffle, X } from 'lucide-react'
import { MAX_ORBS, MIN_ORBS, auraPresets, shuffleAura, type Aura, type Orb } from '../aura'

interface Props { aura: Aura; onChange: (next: Aura) => void; button: string; grain?: boolean }
const swatch = 'h-8 w-8 shrink-0 cursor-pointer bg-transparent'

export default function AuraFields({ aura, onChange, button, grain = true }: Props) {
  const orb = (i: number, patch: Partial<Orb>) => onChange({ ...aura, orbs: aura.orbs.map((o, j) => (j === i ? { ...o, ...patch } : o)) })
  return (
    <div className="space-y-2 text-[13px]">
      <div role="group" aria-label="Aura presets" className="grid grid-cols-6 gap-1.5">
        {auraPresets.map((p) => (
          <button key={p.name} title={p.name} aria-label={p.name} onClick={() => onChange({ ...structuredClone(p.aura), grain: aura.grain })}
            className="aspect-square rounded-md border border-black/15 dark:border-white/20"
            style={{ background: [...p.aura.orbs.map((o) => `radial-gradient(circle at ${o.x * 100}% ${o.y * 100}%, ${o.color}, transparent 70%)`), p.aura.base].join(', ') }} />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <input type="color" aria-label="Base color" className={swatch} value={aura.base} onChange={(e) => onChange({ ...aura, base: e.target.value })} />
        <span className="flex-1">Base</span>
        <button className={`${button} px-2 py-1`} onClick={() => onChange({ ...aura, base: '#060907' })}>Obsidian</button>
        <button className={`${button} px-2 py-1`} onClick={() => onChange({ ...aura, base: '#ffffff' })}>White</button>
      </div>
      {aura.orbs.map((o, i) => (
        <div key={i} className="flex items-center gap-2">
          <input type="color" aria-label={`Orb ${i + 1} color`} className={swatch} value={o.color} onChange={(e) => orb(i, { color: e.target.value })} />
          <input type="range" aria-label={`Orb ${i + 1} spread`} title="Spread" className="min-w-0 flex-1" min={20} max={100} value={o.spread} onChange={(e) => orb(i, { spread: e.target.valueAsNumber })} />
          <span className="w-9 text-right tabular-nums">{Math.round(o.spread)}%</span>
          <button aria-label={`Remove orb ${i + 1}`} className="p-1 disabled:opacity-30" disabled={aura.orbs.length <= MIN_ORBS}
            onClick={() => onChange({ ...aura, orbs: aura.orbs.filter((_, j) => j !== i) })}><X size={14} aria-hidden /></button>
        </div>
      ))}
      <div className="flex gap-2">
        <button className={`${button} flex flex-1 items-center justify-center gap-1.5 py-1.5 disabled:opacity-40`} disabled={aura.orbs.length >= MAX_ORBS}
          onClick={() => onChange({ ...aura, orbs: [...aura.orbs, { x: 0.5, y: 0.5, spread: 50, color: aura.orbs[aura.orbs.length % 2]?.color ?? '#10b968' }] })}><Plus size={14} aria-hidden />Add orb</button>
        <button className={`${button} flex flex-1 items-center justify-center gap-1.5 py-1.5`} onClick={() => onChange(shuffleAura(aura))}><Shuffle size={14} aria-hidden />Shuffle</button>
      </div>
      {grain && <label className="block">
        <span className="flex justify-between"><span>Subtle grain</span><span className="tabular-nums">{aura.grain}%</span></span>
        <input type="range" className="w-full" min={0} max={30} value={aura.grain} onChange={(e) => onChange({ ...aura, grain: e.target.valueAsNumber })} />
      </label>}
    </div>
  )
}
