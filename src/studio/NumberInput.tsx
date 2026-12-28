import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { evaluate } from './math'

interface Props {
  label: string; value: number; onChange: (n: number) => void
  min?: number; max?: number; step?: number; suffix?: string; title?: string; disabled?: boolean; className?: string
}

// Drag the label to scrub (Shift ×10, Alt ×0.1), or type a number or sum
export default function NumberInput({ label, value, onChange, min = -Infinity, max = Infinity, step = 1, suffix, title, disabled, className = '' }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const drag = useRef<{ x: number; value: number; moved: boolean } | null>(null)
  const cancelled = useRef(false)
  const shown = String(Math.round(value * 100) / 100)
  const clamp = (n: number) => Math.round(Math.max(min, Math.min(max, n)) * 100) / 100
  const stop = () => { if (drag.current?.moved) useStore.getState().end(); drag.current = null }
  useEffect(() => stop, [])
  const commit = () => {
    if (draft !== null && !cancelled.current) {
      const n = evaluate(draft)
      if (n !== null && clamp(n) !== Number(shown)) onChange(clamp(n))
    }
    cancelled.current = false
    setDraft(null)
  }
  return (
    <div className={`field ${disabled ? 'opacity-40' : ''} ${className}`} title={title ?? label}>
      <span className="scrub" aria-hidden
        onPointerDown={(e) => {
          if (disabled || e.button !== 0) return
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, value, moved: false }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const dx = e.clientX - d.x
          if (!d.moved) {
            if (Math.abs(dx) < 3) return
            d.moved = true
            useStore.getState().begin()
          }
          // accumulate, so changing Shift or Alt mid-drag never makes the number jump
          d.x = e.clientX
          d.value = Math.max(min, Math.min(max, d.value + dx * step * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1)))
          onChange(clamp(d.value))
        }}
        onPointerUp={stop} onPointerCancel={stop}>{label}</span>
      <input aria-label={title ?? label} inputMode="text" disabled={disabled} value={draft ?? shown} spellCheck={false}
        onFocus={(e) => { setDraft(shown); const el = e.currentTarget; requestAnimationFrame(() => el.select()) }}
        onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          else if (e.key === 'Escape') { cancelled.current = true; e.currentTarget.blur() }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const n = clamp((evaluate(draft ?? shown) ?? value) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1))
            setDraft(String(n))
            onChange(n)
          }
        }} />
      {suffix && <span aria-hidden className="pr-1 text-muted">{suffix}</span>}
    </div>
  )
}
