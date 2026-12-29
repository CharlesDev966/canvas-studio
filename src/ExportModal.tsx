import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { artworkSVG, download } from './geometry'
import { embedFonts } from './fontTools'
import { applyFx, useFx } from './fx'
import { gif, sticker } from './formats'

type Art = NonNullable<ReturnType<typeof artworkSVG>>
const size = (art: Art, scale: number) => [Math.max(1, Math.ceil(art.width * scale)), Math.max(1, Math.ceil(art.height * scale))]

// Rasterises the vector art at the target scale, then runs the same filter as the live preview.
export async function renderCanvas(art: Art, scale: number): Promise<HTMLCanvasElement> {
  const [w, h] = size(art, scale)
  const sized = art.svg.replace(/width="[^"]*" height="[^"]*"/, `width="${w}" height="${h}" preserveAspectRatio="xMinYMin meet"`)
  const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(image, 0, 0, w, h)
    // Safari can report an SVG as ready before the pictures inside it are, so draw again shortly after
    if (art.svg.includes('<image')) {
      await new Promise((done) => setTimeout(done, 300))
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(image, 0, 0, w, h)
    }
    // never hand over an empty file
    const pixels = ctx.getImageData(0, 0, w, h).data
    let visible = false
    for (let i = 3; i < pixels.length && !visible; i += 4) visible = pixels[i] > 0
    if (!visible) throw new Error('empty')
    const fx = useFx.getState()
    if (fx.mode !== 'off') ctx.putImageData(applyFx(ctx.getImageData(0, 0, w, h), fx, scale, -art.x * scale, -art.y * scale), 0, 0)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

const formats = ['PNG', 'SVG', 'GIF', 'Sticker'] as const
type Format = (typeof formats)[number]

export default function ExportModal({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const raw = useMemo(artworkSVG, [])
  const [art, setArt] = useState<Art | null>(null)
  const [missing, setMissing] = useState<string[]>([])
  useEffect(() => {
    if (raw) embedFonts(raw.svg, raw.texts).then(({ svg, failed }) => { setArt({ ...raw, svg }); setMissing(failed) })
  }, [raw])
  const mode = useFx((s) => s.mode)
  const [format, setFormat] = useState<Format>('PNG')
  const [scale, setScale] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!ref.current!.open) ref.current!.showModal()
    }, [])
  useEffect(() => { if (art) ref.current!.querySelector<HTMLButtonElement>('[data-save]')?.focus() }, [!!art]) // Enter downloads straight away

  const scaled = format === 'PNG' || format === 'GIF'
  const fits = (n: number) => !!art && size(art, n).every((v) => v <= (format === 'GIF' ? 4096 : 8192))

  const save = async () => {
    setBusy(true); setError('')
    try {
      if (format === 'SVG') download(new Blob([art!.svg], { type: 'image/svg+xml' }), 'cloudie.svg')
      else if (format === 'Sticker') {
        // render close to sticker size so the art stays sharp
        const blob = await sticker(await renderCanvas(art!, 512 / Math.max(art!.width, art!.height)))
        download(blob, `cloudie-sticker.${blob.type === 'image/webp' ? 'webp' : 'png'}`)
      } else {
        const canvas = await renderCanvas(art!, scale)
        const blob = format === 'GIF' ? gif(canvas) : await new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('No PNG'))), 'image/png'))
        download(blob, `cloudie@${scale}x.${format.toLowerCase()}`)
      }
    } catch (e) { setError((e as Error).message === 'empty' ? 'The export came out empty. Remove the picture, import it again and retry.' : `${format} export failed. Try a smaller scale.`) }
    setBusy(false)
  }
  const fx = mode === 'off' ? '' : ' Print effect included.'
  const notes: Record<Format, string> = {
    PNG: (mode === 'off' ? 'Transparent background.' : 'Print effect and paper colour included.'),
    SVG: 'Vector file, without print effects.',
    GIF: 'Still image, up to 256 colours.' + fx,
    Sticker: '512 × 512 with a white outline.' + fx
  }
  const choice = (on: boolean) => `flex-1 rounded-xl py-2 disabled:opacity-40 ${on ? 'bg-accent text-white' : 'bg-bg'}`

  return createPortal(
    <dialog ref={ref} onClose={onClose} aria-labelledby="export-title"
      className="w-72 rounded-3xl border border-line bg-panel p-4 text-fg shadow-xl backdrop:bg-black/50">
      <h2 id="export-title" className="mb-3 text-base font-semibold">Export</h2>
      {!art ? <p className="text-muted">{raw ? 'Preparing fonts…' : 'Nothing visible to export.'}</p> : <>
        {missing.length > 0 && <p role="alert" className="mb-2">Could not embed {missing.join(', ')}. The export will use a fallback font.</p>}
        <div className="flex gap-1">
          {formats.map((f) => <button key={f} aria-pressed={format === f} className={choice(format === f)} onClick={() => { setFormat(f); setScale(1); setError('') }}>{f}</button>)}
        </div>
        {scaled && <div className="mt-2 flex gap-1">
          {[1, 2, 3].map((n) => <button key={n} aria-pressed={scale === n} disabled={!fits(n)} className={choice(scale === n)} onClick={() => setScale(n)}>{n}x</button>)}
        </div>}
        <p className="my-3 text-muted">{scaled && `${size(art, scale).join(' × ')} px. `}{notes[format]}</p>
        <button data-save className="w-full rounded-xl bg-accent px-3 py-2 text-white disabled:opacity-40" disabled={busy || (scaled && !fits(scale))} onClick={save}>
          {busy ? 'Rendering…' : `Download ${format}`}
        </button>
      </>}
      {error && <p role="alert" className="mt-2">{error}</p>}
      <button className="mt-4 w-full text-accent" onClick={() => ref.current!.close()}>Close</button>
    </dialog>,
    document.body
  )
}
