import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

import { createPainter, Brush } from './painter'
import { accessories, Extras } from './accessories'

export const finishes = {
  'Matte Clay': { roughness: 0.95, metalness: 0 },
  'Glossy Plastic': { roughness: 0.15, metalness: 0 },
  'Polished Metal': { roughness: 0.18, metalness: 1 }
}
export type Finish = keyof typeof finishes

function dispose(root: THREE.Object3D) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    o.geometry.dispose()
    for (const m of [o.material].flat()) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose()
      m.dispose()
    }
  })
}

export function createViewport(host: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  host.append(renderer.domElement)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
  camera.position.set(0, 0.8, 6)
  // the environment gives metal something to reflect
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.04)
  scene.environment = env.texture
  scene.environmentIntensity = 0.6
  const key = new THREE.DirectionalLight('#fff', 1.6)
  key.position.set(3, 4, 5)
  scene.add(key, new THREE.HemisphereLight('#fff', '#8a7f75', 0.8), new THREE.AmbientLight('#fff', 0.2))

  const render = () => renderer.render(scene, camera)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.addEventListener('change', render)
  const resize = new ResizeObserver(() => {
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    render()
  })
  resize.observe(host)

  let model: THREE.Object3D | null = null
  let painter: ReturnType<typeof createPainter> | null = null
  let brush: Brush | null = null
  let style: Finish = 'Matte Clay'
  // pivot spins for the GIF, rig holds everything and is scaled to fit
  const pivot = new THREE.Group(), rig = new THREE.Group()
  scene.add(pivot.add(rig))
  let extras: THREE.Group | null = null, wanted: Extras | null = null
  const doodles = new THREE.Group()
  rig.add(doodles)
  let actions: ('paint' | 'doodle')[] = []
  let points: THREE.Vector3[] = [], tube: THREE.Mesh | null = null

  const paintFinish = (root: THREE.Object3D) => root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    for (const m of [o.material].flat()) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue
      Object.assign(m, finishes[style])
      m.roughnessMap = m.metalnessMap = null // maps would override the preset
      m.needsUpdate = true
    }
  })
  const frameRig = () => {
    pivot.rotation.y = 0
    rig.scale.setScalar(1); rig.position.set(0, 0, 0)
    const sphere = new THREE.Box3().setFromObject(rig).getBoundingSphere(new THREE.Sphere())
    const k = (1.6 * Math.min(1, camera.aspect)) / (sphere.radius || 1)
    rig.scale.setScalar(k)
    rig.position.copy(sphere.center).multiplyScalar(-k)
    rig.updateMatrixWorld(true)
  }
  const dress = () => {
    if (extras) { rig.remove(extras); dispose(extras); extras = null }
    if (!model || !wanted) return
    // measure in the rig's own space
    rig.scale.setScalar(1); rig.position.set(0, 0, 0); pivot.rotation.y = 0
    extras = accessories(model, wanted)
    paintFinish(extras)
    rig.add(extras)
    frameRig()
    render()
  }
  // on the model's surface if the pointer is over it, else level with the previous point
  const point = (x: number, y: number) => {
    const hit = hitAt(x, y)
    if (hit) return hit.point
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), points.at(-1) ? rig.localToWorld(points.at(-1)!.clone()) : new THREE.Vector3())
    return ray.ray.intersectPlane(plane, new THREE.Vector3())
  }
  const grow = () => {
    if (!brush || !points.length) return
    const radius = brush.size / 160 / rig.scale.x
    const path = points.length > 1 ? points : [points[0], points[0].clone().addScalar(radius / 10)]
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), path.length * 4, radius, 14)
    if (tube) { tube.geometry.dispose(); tube.geometry = g }
    else {
      tube = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: brush.color }))
      paintFinish(tube)
      doodles.add(tube)
    }
  }
  const cap = (at: THREE.Vector3) => {
    const end = new THREE.Mesh(new THREE.SphereGeometry(brush!.size / 160 / rig.scale.x, 16, 12), tube!.material)
    end.position.copy(at)
    tube!.add(end)
  }
  let last: [number, number] | null = null // set while a stroke is in progress
  let frame = 0
  const later = () => { frame ||= requestAnimationFrame(() => { frame = 0; render() }) }
  const ray = new THREE.Raycaster()
  const hitAt = (x: number, y: number) => {
    const r = renderer.domElement.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), camera)
    return painter && ray.intersectObjects(painter.meshes, false)[0]
  }
  // capture on the host runs before OrbitControls sees the event
  const down = (e: PointerEvent) => {
    if (last || e.button !== 0 || !brush || brush.mode === 'orbit') return
    if (brush.mode === 'doodle') {
      controls.enabled = false
      host.setPointerCapture(e.pointerId)
      points = []; tube = null
      const p = point(e.clientX, e.clientY)
      if (p) points.push(rig.worldToLocal(p.clone()))
      last = [e.clientX, e.clientY]
      grow(); later()
      return
    }
    const hit = hitAt(e.clientX, e.clientY)
    if (!hit) return // outside the model: orbit
    controls.enabled = false
    host.setPointerCapture(e.pointerId)
    painter!.begin()
    actions.push('paint')
    painter!.apply(hit, camera, brush)
    last = [e.clientX, e.clientY]
    later()
  }
  const move = (e: PointerEvent) => {
    if (last && brush?.mode === 'doodle') {
      if (Math.hypot(e.clientX - last[0], e.clientY - last[1]) < 8) return
      const p = point(e.clientX, e.clientY)
      if (p) points.push(rig.worldToLocal(p.clone()))
      last = [e.clientX, e.clientY]
      grow(); later()
      return
    }
    if (!last || !brush || brush.mode !== 'paint') return
    const [x, y] = last, steps = Math.ceil(Math.hypot(e.clientX - x, e.clientY - y) / 3)
    for (let i = 1; i <= steps; i++) {
      const hit = hitAt(x + ((e.clientX - x) * i) / steps, y + ((e.clientY - y) * i) / steps)
      if (hit) painter!.apply(hit, camera, brush)
    }
    last = [e.clientX, e.clientY]
    later()
  }
  const up = () => {
    if (last && brush?.mode === 'doodle' && tube) {
      cap(points[0]); cap(points.at(-1)!)
      actions.push('doodle')
      tube = null; points = []
      later()
    }
    last = null; controls.enabled = true
  }
  host.addEventListener('pointerdown', down, true)
  host.addEventListener('pointermove', move)
  host.addEventListener('pointerup', up)
  host.addEventListener('pointercancel', up)
  return {
    // centre the model and scale it to fit, also on narrow screens
    show(next: THREE.Object3D) {
      if (model) { rig.remove(model); dispose(model) }
      doodles.children.forEach(dispose); doodles.clear(); actions = []
      pivot.rotation.y = 0; rig.scale.setScalar(1); rig.position.set(0, 0, 0)
      const box = new THREE.Box3().setFromObject(next)
      const sphere = box.getBoundingSphere(new THREE.Sphere())
      const k = (1.5 * Math.min(1, camera.aspect)) / (sphere.radius || 1)
      model = new THREE.Group().add(next)
      model.scale.setScalar(k)
      model.position.copy(sphere.center).multiplyScalar(-k)
      rig.add(model)
      model.updateMatrixWorld(true)
      painter = createPainter(model)
      paintFinish(model)
      dress()
      frameRig()
      controls.reset()
      render()
    },
    finish(name: Finish) { style = name; paintFinish(rig); render() },
    setBrush(next: Brush) { brush = next; host.style.cursor = next.mode === 'orbit' ? 'grab' : 'crosshair' },
    fill(color: string) { painter?.fill(color); actions.push('paint'); render() },
    undo() {
      if (actions.pop() === 'doodle') {
        const gone = doodles.children.at(-1)
        if (gone) { doodles.remove(gone); dispose(gone) }
      } else painter?.undo()
      render()
    },
    dress(next: Extras) { wanted = next; dress() },
    // one full turn, scaled down to keep the GIF small
    async spin(count = 36) {
      const frames: HTMLCanvasElement[] = [], from = renderer.domElement, k = Math.min(1, 480 / Math.max(from.width, from.height))
      for (let i = 0; i < count; i++) {
        pivot.rotation.y = (i / count) * Math.PI * 2
        render()
        const frame = Object.assign(document.createElement('canvas'), { width: Math.round(from.width * k), height: Math.round(from.height * k) })
        frame.getContext('2d')!.drawImage(from, 0, 0, frame.width, frame.height)
        frames.push(frame)
        await new Promise((r) => setTimeout(r))
      }
      pivot.rotation.y = 0
      render()
      return frames
    },
    snapshot() { render(); return renderer.domElement.toDataURL('image/png') },
    dispose() {
      host.removeEventListener('pointerdown', down, true); host.removeEventListener('pointermove', move)
      host.removeEventListener('pointerup', up); host.removeEventListener('pointercancel', up)
      cancelAnimationFrame(frame)
      resize.disconnect(); controls.dispose()
      dispose(rig)
      env.dispose(); pmrem.dispose(); room.dispose()
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove()
    }
  }
}
