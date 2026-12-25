import * as THREE from 'three'
import { stamps, StampName } from './stamps'

export interface Brush {
  mode: 'paint' | 'stamp' | 'orbit' | 'doodle'; color: string; size: number; softness: number; opacity: number; erase: boolean; stamp: StampName
}
interface Surface { canvas: HTMLCanvasElement; base: HTMLCanvasElement; texture: THREE.CanvasTexture }

const SIZE = 1024
const blank = () => Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE })
const copy = (from: HTMLCanvasElement) => { const c = blank(); c.getContext('2d')!.drawImage(from, 0, 0); return c }

export function createPainter(model: THREE.Object3D) {
  const surfaces = new Map<THREE.MeshStandardMaterial | 'atlas', Surface>()
  const owner = new Map<THREE.Object3D, Surface>()
  let firstMaterial: THREE.MeshStandardMaterial | undefined

  // Meshes sharing a material share a canvas. The built-in atlas parts share one too.
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material) || !o.geometry.attributes.uv) return
    let m = o.material as THREE.MeshStandardMaterial
    const own = `#${m.color.getHexString()}`
    const key = o.geometry.userData.grid ? 'atlas' : m
    let s = surfaces.get(key)
    if (!s) {
      if (!(m instanceof THREE.MeshStandardMaterial)) return
      const base = blank(), ctx = base.getContext('2d')!, old = m.map
      ctx.fillStyle = `#${m.color.getHexString()}`
      ctx.fillRect(0, 0, SIZE, SIZE)
      if (old?.image) try { ctx.drawImage(old.image as CanvasImageSource, 0, 0, SIZE, SIZE) } catch { /* compressed texture */ }
      const canvas = copy(base), texture = new THREE.CanvasTexture(canvas)
      if (old) {
        texture.flipY = old.flipY; texture.wrapS = old.wrapS; texture.wrapT = old.wrapT; texture.channel = old.channel
        texture.offset.copy(old.offset); texture.repeat.copy(old.repeat)
      }
      m.color.set('#fff')
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = 4
      texture.updateMatrix()
      s = { canvas, base, texture }
      surfaces.set(key, s)
    }
    const cell = o.geometry.userData.cell as [number, number] | undefined
    if (cell) { // each extruded part keeps its own colour
      const side = SIZE / o.geometry.userData.grid[0]
      for (const c of [s.base, s.canvas]) {
        const ctx = c.getContext('2d')!
        ctx.fillStyle = own
        ctx.fillRect(cell[0] * side, SIZE - (cell[1] + 1) * side, side, side)
      }
      s.texture.needsUpdate = true
    }
    if (key === 'atlas') { o.material.dispose(); m = o.material = firstMaterial ??= m }
    m.map = s.texture
    m.needsUpdate = true
    owner.set(o, s)
  })

  let history: [Surface, HTMLCanvasElement][][] = []
  let stroke = new Set<Surface>()
  const remember = (list: Surface[]) => {
    const fresh = list.filter((s) => !stroke.has(s))
    if (!fresh.length) return
    if (!stroke.size) history = [...history.slice(-9), []]
    fresh.forEach((s) => { stroke.add(s); history.at(-1)!.push([s, copy(s.canvas)]) })
  }

  return {
    meshes: [...owner.keys()],
    begin() { stroke = new Set() },
    // Draws in a frame lying flat on the surface and facing the camera, so UV stretch doesn't distort it
    apply(hit: THREE.Intersection, camera: THREE.Camera, brush: Brush) {
      const mesh = hit.object as THREE.Mesh, s = owner.get(mesh), face = hit.face
      const attr = mesh.geometry.attributes[s?.texture.channel ? 'uv1' : 'uv']
      const uv = s?.texture.channel ? hit.uv1 : hit.uv
      if (!s || !face || !uv) return
      const flip = s.texture.flipY
      const pixel = (p: THREE.Vector2) => new THREE.Vector2(p.x * SIZE, (flip ? 1 - p.y : p.y) * SIZE)
      const corner = [face.a, face.b, face.c].map((i) => ({
        at: mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld),
        px: pixel(new THREE.Vector2().fromBufferAttribute(attr as THREE.BufferAttribute, i).applyMatrix3(s.texture.matrix))
      }))
      const e1 = corner[1].at.sub(corner[0].at), e2 = corner[2].at.sub(corner[0].at)
      const d1 = corner[1].px.sub(corner[0].px), d2 = corner[2].px.sub(corner[0].px)
      const normal = new THREE.Vector3().crossVectors(e1, e2).normalize()
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).projectOnPlane(normal).normalize()
      const down = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).negate().projectOnPlane(normal).projectOnPlane(right).normalize()
      const a = e1.dot(e1), b = e1.dot(e2), c = e2.dot(e2), det = a * c - b * b
      if (!det) return
      const map = (t: THREE.Vector3) => {
        const p = t.dot(e1), q = t.dot(e2)
        return d1.clone().multiplyScalar((c * p - b * q) / det).addScaledVector(d2, (a * q - b * p) / det)
      }
      const x = map(right), y = map(down)
      if (!(x.length() < 6000 && y.length() < 6000)) return // pinched UVs, such as a pole
      const q = uv.clone().applyMatrix3(s.texture.matrix)
      const at = pixel(q.set(q.x - Math.floor(q.x), q.y - Math.floor(q.y)))

      remember([s])
      const ctx = s.canvas.getContext('2d')!
      ctx.save()
      const grid = mesh.geometry.userData.grid as [number, number] | undefined
      if (grid) { // never bleed into a neighbouring part's tile
        const w = SIZE / grid[0], h = SIZE / grid[1]
        ctx.beginPath(); ctx.rect(Math.floor(at.x / w) * w, Math.floor(at.y / h) * h, w, h); ctx.clip()
      }
      ctx.setTransform(x.x, x.y, y.x, y.y, at.x, at.y)
      const r = brush.size / 100
      ctx.globalAlpha = brush.opacity / 100
      if (brush.mode === 'stamp') {
        ctx.globalAlpha = 1
        ctx.scale(r * 3, r * 3)
        stamps[brush.stamp](ctx)
      } else {
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2)
        if (brush.erase) {
          ctx.resetTransform()
          ctx.fillStyle = ctx.createPattern(s.base, 'no-repeat')!
        } else {
          const g = ctx.createRadialGradient(0, 0, r * (1 - brush.softness / 100) * 0.99, 0, 0, r)
          g.addColorStop(0, brush.color); g.addColorStop(1, `${brush.color}00`)
          ctx.fillStyle = g
        }
        ctx.fill()
      }
      ctx.restore()
      s.texture.needsUpdate = true
    },
    fill(color: string) {
      stroke = new Set()
      remember([...surfaces.values()])
      surfaces.forEach((s) => {
        const ctx = s.canvas.getContext('2d')!
        ctx.fillStyle = color; ctx.fillRect(0, 0, SIZE, SIZE)
        s.texture.needsUpdate = true
      })
    },
    undo() {
      history.pop()?.forEach(([s, before]) => {
        const ctx = s.canvas.getContext('2d')!
        ctx.clearRect(0, 0, SIZE, SIZE); ctx.drawImage(before, 0, 0)
        s.texture.needsUpdate = true
      })
    }
  }
}
