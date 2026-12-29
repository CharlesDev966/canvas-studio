import { create } from 'zustand'
import { useStore, type Shape } from '../store'
import { cornerTypes } from '../corners'
import { bake, cornersOf, isLive, setCorners } from '../vector'
import NumberInput from './NumberInput'

// Corners picked on the canvas (none means all of them)
export const useCorners = create<{ picked: number[] }>(() => ({ picked: [] }))

export default function CornerBar({ s }: { s: Shape }) {
  const picked = useCorners((c) => c.picked)
  const found = cornersOf(s)
  const list = found?.list.filter((c) => !picked.length || picked.includes(c.index)) ?? []
  if (!list.length) return <span className="text-muted">No sharp corners on this shape.</span>
  const set = (change: { r?: number; type?: number }) =>
    useStore.getState().edit((all) => all.map((i) => i.id === s.id ? setCorners(i, picked, change).shape : i), s.id + 'corner' + Object.keys(change))
  return (
    <>
      <span className="text-muted">{picked.length ? `${picked.length} picked` : 'All corners'}</span>
      <label className="flex items-center gap-1"><span className="text-muted">Corner Type</span>
        <select aria-label="Corner type" className="input" value={list[0].type} onChange={(e) => set({ type: Number(e.target.value) })}>
          {cornerTypes.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </label>
      <NumberInput className="w-[124px]" label="Radius" title="Radius (px)" suffix="px" value={list[0].r} min={0} max={10000} onChange={(r) => set({ r })} />
      <button className="btn" disabled={!isLive(s)} onClick={() => useStore.getState().edit((all) => all.map((i) => i.id === s.id ? bake(i) : i))}>Bake Appearance</button>
    </>
  )
}
