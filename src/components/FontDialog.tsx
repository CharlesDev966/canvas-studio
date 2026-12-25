import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { importFont } from '../library'
import { addGoogleFont, loadStyles, lookUp, parseFontInput, weightName, type Found } from '../googleFonts'

export default function FontDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [input, setInput] = useState('')
  const [fonts, setFonts] = useState<Found[]>([])
  const [sample, setSample] = useState('The quick brown fox jumps over the lazy dog')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const latest = useRef(0)
  useEffect(() => { if (!ref.current!.open) ref.current!.showModal() }, [])

  // preview as you type or paste, once typing pauses
  useEffect(() => {
    const run = ++latest.current
    setFonts([]); setStatus(''); setBusy(false)
    if (input.trim().length < 2) return
    const timer = setTimeout(async () => {
      setBusy(true); setStatus('Looking up…')
      try {
        const next = await Promise.all(parseFontInput(input).map((w) => lookUp(w.family)))
        await Promise.all(next.map(loadStyles))
        if (run === latest.current) { setFonts(next); setStatus('') }
      } catch (e) {
        if (run === latest.current) setStatus((e as Error).message)
      }
      if (run === latest.current) setBusy(false)
    }, 600)
    return () => clearTimeout(timer)
  }, [input])

  const add = async () => {
    setBusy(true); setStatus('Adding…')
    try {
      for (const f of fonts) await addGoogleFont(f)
      ref.current!.close()
    } catch (e) { setStatus((e as Error).message); setBusy(false) }
  }
  const field = 'w-full rounded-xl bg-bg px-3 py-2 outline-none focus:ring-2 ring-accent'

  return createPortal(
    <dialog ref={ref} onClose={onClose} aria-labelledby="font-title"
      className="max-h-[85vh] w-[min(92vw,26rem)] overflow-auto rounded-3xl border border-line bg-panel p-4 text-fg shadow-xl backdrop:bg-black/50">
      <h2 id="font-title" className="mb-3 text-base font-semibold">Import font</h2>
      <label className="block text-muted">Paste Google Font link or name
        <input autoFocus className={`${field} mt-1 text-fg`} value={input} placeholder="Space Grotesk, or a fonts.google.com link"
          onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && fonts.length && !busy && add()} />
      </label>
      <p role="status" className="mt-2 text-muted">{status}</p>
      {fonts.length > 0 && <div className="space-y-3">
        <input aria-label="Preview text" className={field} value={sample} onChange={(e) => setSample(e.target.value)} />
        {fonts.map((f) => (
          <div key={f.family}>
            <h3 className="font-semibold">{f.family}</h3>
            {f.weights.map((w) => (
              <div key={w} className="mt-2">
                <p className="text-xs text-muted">{w} {weightName(w)}</p>
                <p className="break-words text-xl" style={{ fontFamily: `"${f.family}"`, fontWeight: w }}>{sample}</p>
              </div>
            ))}
          </div>
        ))}
      </div>}
      <button className="mt-3 w-full rounded-xl bg-accent px-3 py-2 text-white disabled:opacity-40" disabled={busy || !fonts.length} onClick={add}>Add to Project</button>
      <label className="mt-3 block cursor-pointer rounded-xl bg-bg px-3 py-2 text-center focus-within:ring-2 ring-accent">
        Upload a font file (.ttf, .otf, .woff, .woff2)
        <input type="file" accept=".ttf,.otf,.woff,.woff2" className="sr-only" onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) { await importFont(file); ref.current!.close() } }} />
      </label>
      <button className="mt-3 w-full text-accent" onClick={() => ref.current!.close()}>Close</button>
    </dialog>,
    document.body
  )
}
