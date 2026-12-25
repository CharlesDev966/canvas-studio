import { useEffect, useState } from 'react'
import JSZip from 'jszip'
import { Link } from 'react-router-dom'
import Seo from '../Seo'
import { download } from '../geometry'
import { button, primary } from '../tools/shared/ui'

export const ICON_KEY = 'cloudie:icon'
const icons: [string, number][] = [['favicon-16.png', 16], ['favicon-32.png', 32], ['favicon-48.png', 48], ['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512], ['icon-1024.png', 1024]]

export default function IconPackPage() {
  const [src, setSrc] = useState('')
  useEffect(() => {
    const svg = localStorage.getItem(ICON_KEY)
    if (svg) setSrc('data:image/svg+xml,' + encodeURIComponent(svg))
  }, [])
  const zip = async () => {
    const img = new Image(); img.src = src; await img.decode()
    const files = new JSZip()
    for (const [name, size] of icons) {
      const c = Object.assign(document.createElement('canvas'), { width: size, height: size })
      const k = size / Math.max(img.width, img.height)
      c.getContext('2d')!.drawImage(img, (size - img.width * k) / 2, (size - img.height * k) / 2, img.width * k, img.height * k)
      files.file(name, await new Promise<Blob>((done) => c.toBlob((b) => done(b!))))
    }
    download(await files.generateAsync({ type: 'blob' }), 'icon-pack.zip')
  }
  return (
    <main className="studio h-full overflow-auto bg-zinc-50 p-6 text-zinc-900 dark:bg-black dark:text-zinc-100">
      <Seo page="icons" />
      <div className="mx-auto max-w-md space-y-4">
        <Link to="/" className="text-[13px] text-zinc-500">← Studio</Link>
        <h1 className="text-lg font-semibold">Icon Pack</h1>
        <p className="text-[13px] text-zinc-500">Make favicons and app icons from an SVG or PNG.</p>
        <label className={`${button} w-full cursor-pointer`}>Upload a logo
          <input type="file" accept="image/svg+xml,image/png" className="sr-only" onChange={(e) => {
            const file = e.target.files?.[0]; if (!file) return
            const r = new FileReader(); r.onload = () => setSrc(r.result as string); r.readAsDataURL(file)
          }} />
        </label>
        {src && <div className="flex flex-wrap items-end gap-3">{[16, 32, 48, 96, 180].map((s) => <img key={s} src={src} alt={`${s}px preview`} style={{ width: s, height: s }} className="object-contain" />)}</div>}
        <button className={`${primary} w-full disabled:opacity-40`} disabled={!src} onClick={zip}>Download icon pack (.zip)</button>
      </div>
    </main>
  )
}
