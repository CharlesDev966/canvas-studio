import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { artworkSVG, download } from './geometry'
import { applyFx, useFx } from './fx'

type Art = NonNullable<ReturnType<typeof artworkSVG>>
const size = (art: Art, scale: number) => [Math.max(1, Math.ceil(art.width * scale)), Math.max(1, Math.ceil(art.height * scale))]

// Rasterises the vector art at the target scale, then runs the same filter as the live preview.
async function renderPNG(art: Art, scale: number): Promise<Blob> {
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
    const fx = useFx.getState()
    if (fx.mode !== 'off') ctx.putImageData(applyFx(ctx.getImageData(0, 0, w, h), fx, scale, -art.x * scale, -art.y * scale), 0, 0)
    return await new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('No PNG'))), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

export default function ExportModal({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const art = useMemo(artworkSVG, [])
  const mode = useFx((s) => s.mode)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { if (!ref.current!.open) ref.current!.showModal() }, [])

  const png = async (scale: number) => {
    setBusy(true); setError('')
    try { download(await renderPNG(art!, scale), `${art!.name ?? 'canvas'}@${scale}x.png`) }
    catch { setError('PNG export failed. Try a smaller scale.') }
    setBusy(false)
  }
  const button = 'w-full rounded-xl bg-bg px-3 py-2 disabled:opacity-40'

  return createPortal(
    <dialog ref={ref} onClose={onClose} aria-labelledby="export-title"
      className="w-72 rounded-3xl border border-line bg-panel p-4 text-fg shadow-xl backdrop:bg-black/50">
      <h2 id="export-title" className="mb-3 text-base font-semibold">Export</h2>
      {!art ? <p className="text-muted">Nothing visible to export.</p> : <>
        <button className={button} onClick={() => download(new Blob([art.svg], { type: 'image/svg+xml' }), `${art.name ?? 'canvas'}.svg`)}>Download SVG</button>
        <p className="mb-4 mt-1 text-muted">Vector, without print effects.</p>
        <div className="space-y-2">
          {[1, 2, 3].map((scale) => {
            const [w, h] = size(art, scale)
            return (
              <button key={scale} className={button} disabled={busy || w > 8192 || h > 8192} onClick={() => png(scale)}>
                Download {scale}x PNG ({w} × {h})
              </button>
            )
          })}
        </div>
        <p className="mt-1 text-muted">{mode === 'off' ? 'Transparent background, no print effect.' : 'Print effect and paper colour baked in.'}</p>
      </>}
      {busy && <p role="status" className="mt-2">Rendering…</p>}
      {error && <p role="alert" className="mt-2">{error}</p>}
      <button className="mt-4 w-full text-accent" onClick={() => ref.current!.close()}>Close</button>
    </dialog>,
    document.body
  )
}
