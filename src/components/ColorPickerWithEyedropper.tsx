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
    }
  }
  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="w-14 shrink-0 text-[13px] text-zinc-600 dark:text-zinc-400">{label}</span>
        <input type="color" aria-label={`${label} swatch`} value={value} onChange={(e) => onChange(e.target.value)}
          className="h-7 w-7 shrink-0 cursor-pointer appearance-none overflow-hidden rounded-md border border-black/10 dark:border-white/15" />
        <input aria-label={`${label} hex`} value={draft.toUpperCase()} maxLength={7} spellCheck={false}
          className="h-7 w-full min-w-0 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 font-mono text-xs tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
          onChange={(e) => { setDraft(e.target.value); if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase()) }}
          onBlur={() => setDraft(value)} />
        <button type="button" aria-label={`Pick ${label} from screen`} aria-pressed={picking} title="Eyedropper" onClick={pick}
          className={`grid h-7 w-7 shrink-0 place-items-center rounded-md border outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 ${picking ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900' : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'}`}>
          <Pipette size={14} aria-hidden />
        </button>
      </div>
      {picking && <p role="status" className="mt-1 text-xs text-zinc-500">Click the canvas to sample a color. Esc cancels.</p>}
    </div>
  )
}
