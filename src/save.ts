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
  req.onsuccess = () => {
    req.result.onversionchange = () => req.result.close() // never hold up a newer version in another tab
    resolve(req.result)
  }
  req.onerror = () => reject(req.error)
  req.onblocked = () => reject(new Error('Saved work is locked by another tab.'))
})

// wait for a drag in progress to finish, so it can't overwrite what is restored
const idle = () => new Promise<void>((done) => {
  if (useStore.getState().gesture === null) return done()
  const stop = useStore.subscribe((s) => { if (s.gesture === null) { stop(); done() } })
})

// The app is already usable while this runs, so keep anything made in the meantime.
function merge(doc: Doc) {
  const under = (json: string) => JSON.stringify([...doc.shapes, ...JSON.parse(json)]) // so undo keeps the saved layers
  useStore.setState((s) => ({ shapes: [...doc.shapes, ...s.shapes], past: s.past.map(under), future: s.future.map(under) }))
  useLibrary.setState((s) => ({ assets: [...(doc.assets ?? []), ...s.assets], fonts: [...(doc.fonts ?? []).filter((f) => !s.fonts.some((n) => n.name === f.name)), ...s.fonts] }))
  const [w, h] = doc.w && doc.h ? [doc.w, doc.h] : legacy[doc.size ?? 0] ?? legacy[0]
  useBoard.setState({ w, h })
}

// Restore the last drawing, then save after every change
export async function autosave() {
  const db = await open()
  const doc = await new Promise<Doc | undefined>((resolve, reject) => {
    const tx = db.transaction('doc')
    const req = tx.objectStore('doc').get('current')
    tx.oncomplete = () => resolve(req.result)
    tx.onabort = tx.onerror = () => reject(tx.error ?? req.error)
  })
  if (doc) {
    doc.models?.forEach(([k, v]) => modelFiles.set(k, v))
    await Promise.all((doc.images ?? []).map(async ([key, src]) => {
      const img = new Image()
      img.src = src
      await img.decode().catch(() => {})
      images.set(key, img)
    }))
    await Promise.all((doc.fonts ?? []).map((f) => loadFont(f).catch(() => {})))
    await idle()
    merge(doc)
  }
  let timer = 0
  const save = () => {
    const { shapes } = useStore.getState()
    const { assets, fonts } = useLibrary.getState()
    const used = [...shapes, ...assets.flatMap((a) => a.shapes)].flatMap((s): [string, string][] => [s.image, s.original].flatMap((k): [string, string][] => (k && images.has(k) ? [[k, images.get(k)!.src]] : [])))
    const tx = db.transaction('doc', 'readwrite')
    tx.onabort = () => console.warn('Could not save', tx.error) // for example, storage is full
    tx.objectStore('doc').put({ models: [...shapes, ...assets.flatMap((a) => a.shapes)].flatMap((s): [string, string][] => (s.scene?.file && modelFiles.has(s.scene.file) ? [[s.scene.file, modelFiles.get(s.scene.file)!]] : [])), assets, fonts, shapes, images: used, w: useBoard.getState().w, h: useBoard.getState().h }, 'current')
  }
  const write = () => {
    clearTimeout(timer); timer = 0
    try { save() } catch (e) { console.warn('Could not save', e) }
  }
  const later = () => { clearTimeout(timer); timer = window.setTimeout(write, 400) }
  useStore.subscribe((now, old) => { if (now.shapes !== old.shapes) later() })
  useBoard.subscribe(later)
  useLibrary.subscribe(later)
  window.addEventListener('pagehide', () => { if (timer) write() })
  if (useStore.getState().shapes.length) later() // includes anything drawn while loading
}
