import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js'
import { extrudeModel } from './extrude'
import { primitives } from '../paint3d/models'
import { Scene3D, modelFiles } from './scene'

function star() {
  const s = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.55 : 1.1, a = (i * Math.PI) / 5 + Math.PI / 2
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r)
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelThickness: 0.15, bevelSize: 0.1, bevelSegments: 8 })
}
const shapes: Record<string, () => THREE.BufferGeometry> = {
  'Torus Knot': () => new THREE.TorusKnotGeometry(0.8, 0.28, 180, 32),
  'Rounded Cube': () => new RoundedBoxGeometry(1.6, 1.6, 1.6, 8, 0.3),
  Sphere: () => new THREE.SphereGeometry(1, 64, 48),
  Capsule: () => new THREE.CapsuleGeometry(0.7, 0.8, 16, 48),
  Cone: () => new THREE.ConeGeometry(1, 1.8, 64),
  Torus: () => new THREE.TorusGeometry(0.85, 0.36, 48, 128),
  Pill: () => new THREE.CapsuleGeometry(0.45, 1.6, 16, 48).rotateZ(Math.PI / 4),
  Star: star
}
export const models = ['Monkey', ...Object.keys(shapes)]
export const materials = ['Matte Clay', 'Glossy', 'Chrome', 'Frosted Glass', 'Toon']
export const lights: Record<string, [string, number, number, number, number][]> = {
  'Soft Studio': [['#ffffff', 1.6, 3, 4, 5], ['#cfe0ff', 0.7, -5, 1, 3]],
  'Dramatic Rim': [['#ffffff', 0.7, 2, 3, 4], ['#00e5ff', 6, -4, 2, -3], ['#ff2bbd', 5, 4, 1, -3]],
  'Warm Sunset': [['#ffb066', 2.4, -4, 2, 3], ['#7b5cff', 1.2, 4, 0, 1], ['#ff6a3d', 3, 2, 3, -4]]
}

function material(s: Scene3D, color: string, map: THREE.Texture | null) {
  const base = { color, map }
  if (s.material === 'Toon') {
    const steps = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat)
    steps.needsUpdate = true
    return new THREE.MeshToonMaterial({ ...base, gradientMap: steps })
  }
  if (s.material === 'Matte Clay') return new THREE.MeshStandardMaterial({ ...base, roughness: 0.75 })
  if (s.material === 'Chrome') return new THREE.MeshStandardMaterial({ ...base, metalness: 0.9, roughness: 0.2 })
  if (s.material === 'Frosted Glass') return new THREE.MeshPhysicalMaterial({ ...base, transmission: 0.85, roughness: 0.25, ior: 1.45, thickness: 0.8 })
  return new THREE.MeshPhysicalMaterial({ ...base, clearcoat: 1, roughness: 0.18 })
}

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

async function build(s: Scene3D): Promise<THREE.Object3D> {
  if (s.extrude) return extrudeModel(s.extrude)
  if (s.file) {
    const data = await (await fetch(modelFiles.get(s.file)!)).arrayBuffer()
    if (s.model.toLowerCase().endsWith('.obj')) return new OBJLoader().parse(new TextDecoder().decode(data))
    return (await new GLTFLoader().parseAsync(data, '')).scene
  }
  return s.model === 'Monkey' ? primitives.Monkey() : new THREE.Mesh(shapes[s.model](), new THREE.MeshStandardMaterial())
}

// One WebGL context for all layers, and the last model kept so dragging stays smooth
let gl: { renderer: THREE.WebGLRenderer; env: THREE.WebGLRenderTarget } | null = null
let cache: { key: string; object: Promise<THREE.Object3D> } | null = null

function context() {
  if (gl) return gl
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.04)
  room.dispose(); pmrem.dispose()
  return (gl = { renderer, env })
}

export function release() {
  cache?.object.then(dispose).catch(() => {})
  cache = null
  gl?.env.dispose(); gl?.renderer.dispose(); gl?.renderer.forceContextLoss()
  gl = null
}

export async function renderScene(s: Scene3D, size = 512 * s.scale): Promise<string> {
  const key = s.extrude ? JSON.stringify(s.extrude) : s.file ?? s.model
  if (cache?.key !== key) {
    cache?.object.then(dispose).catch(() => {})
    cache = { key, object: build(s) }
  }
  const object = await cache.object
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const old = [o.material].flat()[0] as THREE.MeshStandardMaterial
    // the monkey keeps its own eye, face and nose colours
    const own = o.userData.part ? (o.userData.own ??= `#${old.color.getHexString()}`) : s.color
    o.material = material(s, own, old.map ?? null)
    ;(old as unknown as THREE.MeshToonMaterial).gradientMap?.dispose()
    old.dispose()
  })
  const { renderer, env } = context()
  renderer.setSize(size, size, false)
  const scene = new THREE.Scene()
  scene.environment = env.texture
  scene.environmentIntensity = s.light === 'Dramatic Rim' ? 0.35 : 0.7
  for (const [color, power, x, y, z] of lights[s.light]) {
    const l = new THREE.DirectionalLight(color, power)
    l.position.set(x, y, z)
    scene.add(l)
  }
  // centre, fit into a unit sphere, then rotate about that centre
  object.position.set(0, 0, 0); object.scale.setScalar(1)
  const sphere = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere())
  const k = 1 / (sphere.radius || 1)
  object.scale.setScalar(k)
  object.position.copy(sphere.center).multiplyScalar(-k)
  const turn = new THREE.Group().add(object)
  turn.rotation.set(THREE.MathUtils.degToRad(s.rx), THREE.MathUtils.degToRad(s.ry), 0)
  scene.add(turn)
  let shadow: THREE.Mesh | null = null
  if (s.shadow) {
    const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#0008'); g.addColorStop(1, '#0000')
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128)
    shadow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }))
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = new THREE.Box3().setFromObject(turn).min.y - 0.03
    ;(shadow.material as THREE.Material).userData.outlineParameters = { visible: false }
    scene.add(shadow)
  }
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
  camera.position.z = 4.6 / s.zoom
  if (s.material === 'Toon') new OutlineEffect(renderer, { defaultThickness: 0.006 }).render(scene, camera)
  else renderer.render(scene, camera)
  const url = renderer.domElement.toDataURL('image/png')
  turn.remove(object)
  if (shadow) dispose(shadow)
  return url
}
