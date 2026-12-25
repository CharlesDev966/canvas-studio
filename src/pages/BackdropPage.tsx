import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Seo from '../Seo'
import { download } from '../geometry'
import BackdropCanvas, { type BackdropHandle } from '../tools/backdrop/BackdropCanvas'
import { CanvasControls, LayerControls, type Update } from '../tools/backdrop/BackdropControls'
import { initial } from '../tools/backdrop/types'

const panel = 'space-y-4 rounded-3xl border border-line bg-panel p-4 lg:w-72 lg:shrink-0 lg:overflow-auto'

export default function BackdropPage() {
  const [state, setState] = useState(initial)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [toast, setToast] = useState('')
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const canvas = useRef<BackdropHandle>(null)
  const latest = useRef(0)
  const update: Update = useCallback((patch) => setState((s) => ({ ...s, ...patch })), [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 2500)
    return () => clearTimeout(timer)
  }, [toast])

  const load = useCallback(async (file?: File | null) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return setToast('That file is not an image.')
    const ticket = ++latest.current
    const url = URL.createObjectURL(file)
    const next = new Image()
    next.src = url
    try {
      await next.decode()
      if (ticket === latest.current) setImage(next) // a newer upload or a removal wins
    } catch {
      setToast('That image could not be opened.')
    }
  }, [])
  // free the old blob URL once its image is replaced or removed
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.src) }, [image])

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'))
      if (item) { e.preventDefault(); load(item.getAsFile()) }
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [load])

  const save = async () => {
    try { download(await canvas.current!.toBlob(), 'cloudie-backdrop.png') }
    catch { setToast('Export failed. Try a smaller size.') }
  }
  const copy = async () => {
    try {
      // the blob is passed as a promise so Safari still treats this as part of the click
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvas.current!.toBlob() })])
      setToast('Copied PNG to clipboard!')
    } catch {
      setToast('Copying is not available here. Use Export PNG.')
    }
  }
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.repeat) return
      const key = e.key.toLowerCase()
      if (key === 's') { e.preventDefault(); save() }
      // leave normal copying alone while typing or with text selected
      const typing = (e.target as HTMLElement).closest?.('textarea, input:not([type=range]):not([type=color]):not([type=checkbox]):not([type=file])')
      if (key === 'c' && !typing && !window.getSelection()?.toString()) { e.preventDefault(); copy() }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])
  const toggleTheme = () => { document.documentElement.classList.toggle('dark', !dark); setDark(!dark) }
  const top = 'rounded-2xl px-3 py-2'

  return (
    <main className="flex h-full flex-col overflow-auto lg:overflow-hidden"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]) }}>
      <Seo page="backdrop" />
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-2">
        <Link to="/" className="flex items-center gap-2 text-accent"><img src="/icon-192.png" alt="" className="h-8 w-8 rounded-xl" />Studio</Link>
        <h1 className="mr-auto text-base font-semibold">Backdrop</h1>
        <button className={`${top} bg-bg`} onClick={toggleTheme}>{dark ? 'Light mode' : 'Dark mode'}</button>
        <button className={`${top} bg-bg`} onClick={copy}>Copy image</button>
        <button className={`${top} bg-accent text-white`} onClick={save}>Export PNG</button>
      </header>
      <div className="flex flex-col gap-3 p-3 lg:min-h-0 lg:flex-1 lg:flex-row">
        <aside aria-label="Size and background" className={`${panel} order-2 lg:order-1`}><CanvasControls state={state} update={update} onReset={() => setState(initial)} /></aside>
        <div className="order-1 flex min-w-0 flex-1 flex-col items-center justify-center gap-2 lg:order-2">
          <BackdropCanvas ref={canvas} state={state} image={image} />
          <p className="text-xs text-muted">{state.width} × {state.height} px</p>
        </div>
        <aside aria-label="Screenshot and text" className={`${panel} order-3`}>
          <LayerControls state={state} update={update} hasImage={!!image} onFile={load} onRemove={() => { latest.current++; setImage(null) }} />
        </aside>
      </div>
      {toast && <p role="status" className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2 rounded-2xl border border-line bg-panel px-4 py-2 shadow-xl">{toast}</p>}
    </main>
  )
}
