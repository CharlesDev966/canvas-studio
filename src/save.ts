import { useStore, Shape } from './store'
import { useBoard, sizes } from './board'
import { images } from './geometry'
import { useLibrary, loadFont, Asset, Font } from './library'

interface Doc { shapes: Shape[]; images: [string, string][]; size: number; assets?: Asset[]; fonts?: Font[] }

const open = () => new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open('canvas-studio', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('doc')
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})

// Restore the last drawing, then save after every change
export async function autosave() {
  const db = await open()
  const doc = await new Promise<Doc | undefined>((resolve, reject) => {
    const req = db.transaction('doc').objectStore('doc').get('current')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  if (doc) {
    await Promise.all(doc.images.map(async ([key, src]) => {
      const img = new Image()
      img.src = src
      await img.decode().catch(() => {})
      images.set(key, img)
    }))
    await Promise.all((doc.fonts ?? []).map((f) => loadFont(f).catch(() => {})))
    useLibrary.setState({ assets: doc.assets ?? [], fonts: doc.fonts ?? [] })
    useStore.setState({ shapes: doc.shapes })
    useBoard.setState({ size: sizes[doc.size] ? doc.size : 0 })
  }
  let timer = 0
  const write = () => {
    clearTimeout(timer); timer = 0
    const { shapes } = useStore.getState()
    const { assets, fonts } = useLibrary.getState()
    const used = [...shapes, ...assets.flatMap((a) => a.shapes)].flatMap((s): [string, string][] => [s.image, s.original].flatMap((k): [string, string][] => (k ? [[k, images.get(k)!.src]] : [])))
    db.transaction('doc', 'readwrite').objectStore('doc').put({ assets, fonts, shapes, images: used, size: useBoard.getState().size }, 'current')
  }
  const later = () => { clearTimeout(timer); timer = window.setTimeout(write, 400) }
  useStore.subscribe((now, old) => { if (now.shapes !== old.shapes) later() })
  useBoard.subscribe(later)
  useLibrary.subscribe(later)
  window.addEventListener('pagehide', () => { if (timer) write() })
}
