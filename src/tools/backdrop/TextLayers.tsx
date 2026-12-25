import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Boxes } from './BackdropCanvas'
import type { BackdropState, Headline, LayerId, Watermark } from './types'

export type UpdateLayer = (id: LayerId, patch: Partial<Headline & Watermark>) => void
interface Props { state: BackdropState; boxes: Boxes; selected: LayerId | null; onSelect: (id: LayerId | null) => void; update: UpdateLayer }

const names = { headline: 'Headline', watermark: 'Watermark' }
type Gesture = { kind: 'move' | 'size' | 'turn'; x: number; y: number; cx: number; cy: number; start: Headline | Watermark; width: number; height: number; moved: boolean }

// Invisible handles over the canvas: drag to move, corner to resize, top knob to rotate, double-click to edit.
export default function TextLayers({ state, boxes, selected, onSelect, update }: Props) {
  const [editing, setEditing] = useState<LayerId | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const lastTap = useRef({ id: '', time: 0 })
  const root = useRef<HTMLDivElement>(null)

  // arrow keys nudge the selected layer; Shift takes bigger steps
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, select')) return
      if (e.key === 'Escape') return onSelect(null)
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (!selected || !dir) return
      e.preventDefault()
      const step = e.shiftKey ? 20 : 4
      update(selected, { x: state[selected].x + (dir[0] * step) / state.width, y: state[selected].y + (dir[1] * step) / state.height })
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [selected, state, update, onSelect])

  const down = (id: LayerId, kind: Gesture['kind']) => (e: PointerEvent<HTMLElement>) => {
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    onSelect(id)
    const box = (e.currentTarget.closest('[data-layer]') as HTMLElement).getBoundingClientRect()
    const stage = root.current!.getBoundingClientRect()
    gesture.current = { kind, x: e.clientX, y: e.clientY, cx: box.left + box.width / 2, cy: box.top + box.height / 2, start: state[id], width: stage.width, height: stage.height, moved: false }
  }
  const move = (id: LayerId) => (e: PointerEvent) => {
    const g = gesture.current
    if (!g) return
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return
    g.moved = true
    if (g.kind === 'move') {
      const limit = (v: number) => Math.max(-1, Math.min(1, v))
      update(id, { x: limit(g.start.x + (e.clientX - g.x) / g.width), y: limit(g.start.y + (e.clientY - g.y) / g.height) })
    } else if (g.kind === 'size') {
      const ratio = Math.hypot(e.clientX - g.cx, e.clientY - g.cy) / Math.max(1, Math.hypot(g.x - g.cx, g.y - g.cy))
      update(id, { size: Math.round(Math.max(12, Math.min(320, g.start.size * ratio))) })
    } else {
      let angle = Math.round((Math.atan2(e.clientY - g.cy, e.clientX - g.cx) * 180) / Math.PI + 90)
      angle = ((angle + 540) % 360) - 180
      const snap = Math.round(angle / 90) * 90
      update(id, { rotation: Math.abs(angle - snap) < 4 ? snap : angle })
    }
  }
  const up = (id: LayerId) => () => {
    const g = gesture.current
    gesture.current = null
    if (!g || g.moved || g.kind !== 'move') return
    // two quick taps count as a double-click, with a mouse or a finger
    const now = Date.now()
    if (lastTap.current.id === id && now - lastTap.current.time < 400) setEditing(id)
    lastTap.current = { id, time: now }
  }

  const handle = 'absolute h-4 w-4 rounded-full border-2 border-zinc-900 bg-white touch-none'
  return (
    <div ref={root} className="pointer-events-none absolute inset-0">
      {(Object.keys(boxes) as LayerId[]).map((id) => {
        const box = boxes[id]!, on = selected === id
        return (
          <div key={id} data-layer role="button" tabIndex={0} aria-label={`${names[id]} text. Press Enter to edit.`}
            className={`pointer-events-auto absolute cursor-move touch-none rounded border ${on ? 'border-white shadow-[0_0_0_1px_#18181b]' : 'border-transparent hover:border-white/70'}`}
            style={{ left: `${((box.cx - box.w / 2) / state.width) * 100}%`, top: `${((box.cy - box.h / 2) / state.height) * 100}%`, width: `${(box.w / state.width) * 100}%`, height: `${(box.h / state.height) * 100}%`, transform: `rotate(${state[id].rotation}deg)` }}
            onFocus={() => onSelect(id)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setEditing(id) } }}
            onPointerDown={down(id, 'move')} onPointerMove={move(id)} onPointerUp={up(id)} onPointerCancel={() => { gesture.current = null }}>
            {on && <>
              <span title="Rotate" className={`${handle} -top-7 left-1/2 -translate-x-1/2 cursor-grab`} onPointerDown={down(id, 'turn')} />
              <span title="Resize" className={`${handle} -bottom-2 -right-2 cursor-nwse-resize`} onPointerDown={down(id, 'size')} />
            </>}
          </div>
        )
      })}
      {editing && (
        <div role="dialog" aria-label={`Edit ${names[editing]}`} className="pointer-events-auto absolute left-1/2 top-1/2 z-20 max-lg:fixed w-[min(90%,22rem)] -translate-x-1/2 -translate-y-1/2 space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 text-[13px] shadow-2xl"
          onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); e.stopPropagation(); setEditing(null) } }}>
          <textarea autoFocus aria-label="Edit text" rows={2} value={state[editing].text} onFocus={(e) => e.target.select()}
            className="w-full resize-none rounded-lg bg-zinc-100 dark:bg-zinc-900 px-3 py-2 outline-none ring-zinc-400 focus:ring-2" onChange={(e) => update(editing, { text: e.target.value })} />
          {editing === 'headline' && <input aria-label="Edit subtitle" placeholder="Subtitle (optional)" value={state.headline.subtitle}
            className="w-full rounded-lg bg-zinc-100 dark:bg-zinc-900 px-3 py-2 outline-none ring-zinc-400 focus:ring-2" onChange={(e) => update('headline', { subtitle: e.target.value })} />}
          <button className="w-full rounded-lg bg-zinc-900 py-1.5 font-medium text-white dark:bg-white dark:text-zinc-900" onClick={() => setEditing(null)}>Done</button>
        </div>
      )}
    </div>
  )
}
