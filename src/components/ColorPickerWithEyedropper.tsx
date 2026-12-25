import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { Pipette } from 'lucide-react'

// Set while waiting for a click on a tool's canvas (browsers without the EyeDropper API).
export const useDropper = create<{ apply: ((hex: string) => void) | null; owner: string }>(() => ({ apply: null, owner: '' }))
export const stopPicking = () => useDropper.setState({ apply: null, owner: '' })

export default function ColorPickerWithEyedropper({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const [draft, setDraft] = useState(value)
  const picking = useDropper((s) => s.owner === label)
  useEffect(() => setDraft(value), [value])
  useEffect(() => () => { if (useDropper.getState().owner === label) stopPicking() }, [label])

  const pick = async () => {
    const Native = (window as any).EyeDropper
    if (Native) {
      try { onChange((await new Native().open()).sRGBHex) } catch { /* cancelled with Escape */ }
    } else if (picking) stopPicking()
    else {
      useDropper.setState({ apply: onChange, owner: label })
      document.querySelector('[data-stage]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }
  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="w-16 shrink-0 text-muted">{label}</span>
        <input type="color" aria-label={`${label} swatch`} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-9 shrink-0 cursor-pointer bg-transparent" />
        <input aria-label={`${label} hex`} value={draft} maxLength={7} spellCheck={false} className="w-full min-w-0 rounded-xl bg-bg px-2 py-2 font-mono outline-none ring-accent focus:ring-2"
          onChange={(e) => { setDraft(e.target.value); if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase()) }}
          onBlur={() => setDraft(value)} />
        <button type="button" aria-label={`Pick ${label} from screen`} aria-pressed={picking} title="Eyedropper" onClick={pick}
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${picking ? 'bg-accent text-white' : 'bg-bg'}`}>
          <Pipette size={16} aria-hidden />
        </button>
      </div>
      {picking && <p role="status" className="mt-1 text-xs text-accent">Click the canvas to sample a color. Esc cancels.</p>}
    </div>
  )
}
