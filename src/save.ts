import { useStore, Shape } from './store'
import { useBoard, sizes } from './board'
import { images } from './geometry'
import { modelFiles } from './tools/object3d/scene'
import { useLibrary, loadFont, Asset, Font } from './library'

// page sizes that older saves stored by position
const legacy = [[1080, 1080], [1290, 2796], [800, 600], [1080, 1350], [1080, 1920], [1920, 1080], [1280, 720], [1200, 630], [1050, 600], [2480, 3508]]

interface Doc { models?: [string, string][]; shapes: Shape[]; images: [string, string][]; w?: number; h?: number; size?: number; assets?: Asset[]; fonts?: Font[] }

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
    doc.models?.forEach(([k, v]) => modelFiles.set(k, v))
    await Promise.all(doc.images.map(async ([key, src]) => {
      const img = new Image()
      img.src = src
      await img.decode().catch(() => {})
      images.set(key, img)
    }))
    await Promise.all((doc.fonts ?? []).map((f) => loadFont(f).catch(() => {})))
    useLibrary.setState({ assets: doc.assets ?? [], fonts: doc.fonts ?? [] })
    useStore.setState({ shapes: doc.shapes })
    const [w, h] = doc.w && doc.h ? [doc.w, doc.h] : legacy[doc.size ?? 0] ?? legacy[0]
    useBoard.setState({ w, h })
  }
  let timer = 0
  const write = () => {
    clearTimeout(timer); timer = 0
    const { shapes } = useStore.getState()
    const { assets, fonts } = useLibrary.getState()
    const used = [...shapes, ...assets.flatMap((a) => a.shapes)].flatMap((s): [string, string][] => [s.image, s.original].flatMap((k): [string, string][] => (k ? [[k, images.get(k)!.src]] : [])))
    db.transaction('doc', 'readwrite').objectStore('doc').put({ models: [...shapes, ...assets.flatMap((a) => a.shapes)].flatMap((s): [string, string][] => (s.scene?.file ? [[s.scene.file, modelFiles.get(s.scene.file)!]] : [])), assets, fonts, shapes, images: used, w: useBoard.getState().w, h: useBoard.getState().h }, 'current')
  }
  const later = () => { clearTimeout(timer); timer = window.setTimeout(write, 400) }
  useStore.subscribe((now, old) => { if (now.shapes !== old.shapes) later() })
  useBoard.subscribe(later)
  useLibrary.subscribe(later)
  window.addEventListener('pagehide', () => { if (timer) write() })
}
