import type { PointerEvent } from 'react'
import type { Aura } from '../../aura'

// HTML dots over the preview: never part of the exported canvas.
export default function AuraHandles({ aura, onChange }: { aura: Aura; onChange: (next: Aura) => void }) {
  const drag = (i: number) => (e: PointerEvent<HTMLButtonElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const r = e.currentTarget.parentElement!.getBoundingClientRect()
    const clamp = (v: number) => Math.max(0, Math.min(1, v))
    move(i, clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height))
  }
  const move = (i: number, x: number, y: number) => onChange({ ...aura, orbs: aura.orbs.map((o, j) => (j === i ? { ...o, x, y } : o)) })
  return (
    <div className="pointer-events-none absolute inset-0">
      {aura.orbs.map((o, i) => (
        <button key={i} aria-label={`Orb ${i + 1} position. Arrow keys move it.`}
          className="pointer-events-auto absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.35)] active:cursor-grabbing"
          style={{ left: `${o.x * 100}%`, top: `${o.y * 100}%`, background: o.color }}
          onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={drag(i)}
          onKeyDown={(e) => {
            const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
            if (!dir) return
            e.preventDefault()
            e.stopPropagation()
            const step = e.shiftKey ? 0.05 : 0.01
            move(i, Math.max(0, Math.min(1, o.x + dir[0] * step)), Math.max(0, Math.min(1, o.y + dir[1] * step)))
          }} />
      ))}
    </div>
  )
}
