import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { create } from 'zustand'

// Which inspector sections are open, remembered between visits
const saved = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem('cloudie:sections')!) ?? {} } catch { return {} } }
export const useSections = create<Record<string, boolean>>(() => ({ transform: true, appearance: true, layers: true, effects: false, library: false, ...saved() }))
useSections.subscribe((s) => { try { localStorage.setItem('cloudie:sections', JSON.stringify(s)) } catch { /* private mode */ } })

export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const open = useSections((s) => !!s[id])
  return (
    <section className="border-b border-line">
      <h2>
        <button className="flex h-7 w-full items-center gap-1 px-2 text-left font-semibold hover:bg-hover" aria-expanded={open}
          onClick={() => useSections.setState({ [id]: !open })}>
          <ChevronRight size={12} aria-hidden className={open ? 'rotate-90' : ''} />{title}
        </button>
      </h2>
      {open && <div className="space-y-2 p-2">{children}</div>}
    </section>
  )
}

export function IconButton({ label, on, disabled, onClick, children }: { label: string; on?: boolean; disabled?: boolean; onClick: (e: React.MouseEvent) => void; children: ReactNode }) {
  return (
    <button type="button" className={`icon ${on ? 'on' : ''}`} aria-label={label} title={label} aria-pressed={on} disabled={disabled} onClick={onClick}>{children}</button>
  )
}
