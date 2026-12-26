import { useStore, Shape } from '../../store'
import { useBoard } from '../../board'
import { images } from '../../geometry'
import { renderScene } from './render'
import { Scene3D, defaults } from './scene'

async function picture(scene: Scene3D) {
  const img = new Image()
  img.src = await renderScene(scene)
  await img.decode()
  const key = crypto.randomUUID()
  images.set(key, img)
  return key
}

export async function addObject() {
  const image = await picture(defaults)
  const { w, h } = useBoard.getState(), side = Math.round(Math.min(w, h) * 0.6), id = crypto.randomUUID()
  const shape: Shape = { id, type: 'image', name: '3D Object', x: (w - side) / 2, y: (h - side) / 2, width: side, height: side, rotation: 0, fill: null, stroke: null, strokeWidth: 0, image, scene: defaults }
  useStore.getState().edit((all) => [...all, shape])
  useStore.setState({ selected: [id] })
}

export async function update(id: string, scene: Scene3D) {
  const image = await picture(scene)
  useStore.getState().edit((all) => all.map((s) => (s.id === id ? { ...s, scene, image, original: undefined } : s)))
}
