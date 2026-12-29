import { useState } from 'react'
import { MousePointer2, Spline, PenTool, Pencil, Type, Blend, Square, Circle, Frame, Triangle, ImagePlus, Scan } from 'lucide-react'
import { useStore, type Tool } from '../store'

export const tools: { id: Tool; name: string; key: string; Icon: typeof Square; hint: string }[] = [
  { id: 'select', name: 'Move', key: 'V', Icon: MousePointer2, hint: 'Shift straight line · Alt no snapping (on press: copy) · Alt-hover measures · Space pan' },
  { id: 'node', name: 'Node', key: 'A', Icon: Spline, hint: 'Drag a curve to bend · double-click node: sharp/smooth · Shift add · Alt one handle' },
  { id: 'corner', name: 'Corner', key: 'C', Icon: Scan, hint: 'Drag a dot inward to round · Shift pick several · Delete squares off · red means at maximum' },
  { id: 'pen', name: 'Pen', key: 'P', Icon: PenTool, hint: 'Click for corners, drag for curves · Shift 45° · Alt break handle · Enter finish' },
  { id: 'pencil', name: 'Pencil', key: 'B', Icon: Pencil, hint: 'Drag to draw freehand' },
  { id: 'text', name: 'Text', key: 'T', Icon: Type, hint: 'Click to place text' },
  { id: 'gradient', name: 'Fill (gradient)', key: 'G', Icon: Blend, hint: 'Drag across a shape to set the line · double-click line adds stop · Shift 15° · Del remove stop' },
  { id: 'rectangle', name: 'Rectangle', key: 'R', Icon: Square, hint: 'Drag to draw · click for 100 × 100' },
  { id: 'ellipse', name: 'Ellipse', key: 'O', Icon: Circle, hint: 'Drag to draw · click for 100 × 100' },
  { id: 'frame', name: 'Frame', key: 'F', Icon: Frame, hint: 'Drag to draw a frame · click for a page-sized one' },
  { id: 'facet', name: 'Facet', key: 'L', Icon: Triangle, hint: 'Click points · Enter or first point to close · Esc cancel' }
]

export default function ToolStrip() {
  const { tool, setTool } = useStore()
  const [tip, setTip] = useState<{ text: string; key?: string; top: number } | null>(null)
  const hover = (text: string, key?: string) => ({
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === 'mouse' && setTip({ text, key, top: e.currentTarget.getBoundingClientRect().top + 4 }),
    onPointerLeave: () => setTip(null)
  })
  const button = 'grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[3px]'
  return (
    <div role="toolbar" aria-label="Tools" aria-orientation="vertical"
      className="z-10 flex w-10 shrink-0 flex-col items-center gap-0.5 overflow-y-auto border-r border-line bg-panel py-1">
      {tools.map(({ id, name, key, Icon }) => (
        <button key={id} type="button" aria-label={name} aria-pressed={tool === id} aria-keyshortcuts={key} onClick={() => setTool(id)} {...hover(name, key)}
          className={`${button} ${tool === id ? 'bg-accent text-white' : 'hover:bg-hover'}`}>
          <Icon size={16} aria-hidden />
        </button>
      ))}
      <label className={`${button} mt-1 ring-accent focus-within:ring-1 hover:bg-hover`} {...hover('Place image')}>
        <ImagePlus size={16} aria-hidden />
        <input type="file" accept="image/*" multiple aria-label="Place image" className="sr-only"
          onChange={(e) => {
            window.dispatchEvent(new CustomEvent('canvas-import', { detail: Array.from(e.target.files ?? []) }))
            e.target.value = ''
          }} />
      </label>
      {tip && (
        <div role="tooltip" style={{ top: tip.top }} className="pointer-events-none fixed left-11 z-50 flex items-center gap-2 whitespace-nowrap border border-line bg-panel px-2 py-1">
          {tip.text}{tip.key && <kbd className="border border-line bg-bg px-1 font-sans text-muted">{tip.key}</kbd>}
        </div>
      )}
    </div>
  )
}
