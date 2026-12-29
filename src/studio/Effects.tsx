import { useStore, type Shape } from '../store'
import NumberInput from './NumberInput'

export default function Effects({ s }: { s: Shape }) {
  const set = (change: Partial<Shape>) => useStore.getState().edit((all) => all.map((i) => i.id === s.id ? { ...i, ...change } : i), s.id + Object.keys(change))
  const num = (label: string, value: number, min: number, max: number, onChange: (v: number) => void) =>
    <NumberInput label={label} value={value} min={min} max={max} onChange={onChange} />
  const toggle = (label: string, on: boolean, change: Partial<Shape>) =>
    <label className="flex items-center gap-2"><input type="checkbox" checked={on} disabled={s.locked} onChange={() => set(change)} />{label}</label>
  const colour = (label: string, value: string, onChange: (v: string) => void) =>
    <input type="color" aria-label={label} value={value} className="h-6 w-full bg-transparent" onChange={(e) => onChange(e.target.value)} />
  const glow = s.glow, setGlow = (change: Partial<NonNullable<Shape['glow']>>) => set({ glow: { ...glow!, ...change } })
  return (
    <div className="space-y-1">
      {toggle('Outer Shadow', !!s.shadow, { shadow: s.shadow ? 0 : 12 })}
      {!!s.shadow && <div className="grid grid-cols-2 gap-1">
        {num('Opacity', s.shadowAlpha ?? 35, 0, 100, (shadowAlpha) => set({ shadowAlpha }))}
        {num('Radius', s.shadow, 1, 100, (shadow) => set({ shadow }))}
        {num('X', s.shadowX ?? 0, -200, 200, (shadowX) => set({ shadowX }))}
        {num('Y', Math.round(s.shadowY ?? s.shadow / 3), -200, 200, (shadowY) => set({ shadowY }))}
        {colour('Shadow color', s.shadowColor ?? '#000000', (shadowColor) => set({ shadowColor }))}
      </div>}
      {toggle('Outer Glow', !!glow, { glow: glow ? undefined : { radius: 20, intensity: 80, color: '#3b82f6' } })}
      {glow && <div className="grid grid-cols-2 gap-1">
        {num('Radius', glow.radius, 1, 100, (radius) => setGlow({ radius }))}
        {num('Intensity', glow.intensity, 0, 100, (intensity) => setGlow({ intensity }))}
        {colour('Glow color', glow.color, (color) => setGlow({ color }))}
      </div>}
      {toggle('Gaussian Blur', !!s.blur, { blur: s.blur ? 0 : 6 })}
      {!!s.blur && num('Radius', s.blur, 1, 40, (blur) => set({ blur }))}
    </div>
  )
}
