import * as THREE from 'three'

export interface Extras { body: boolean; head: 'None' | 'Baseball Cap' | 'Crown' | 'Headphones' | 'Antenna'; eyes: 'None' | 'Round Glasses' | 'Visor / VR Goggles'; bodyColor: string; headColor: string; eyeColor: string }

// Sized from the head's bounds, so they fit any model
export function accessories(head: THREE.Object3D, o: Extras) {
  head.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(head), c = box.getCenter(new THREE.Vector3()), h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5)
  const r = Math.min(h.x, h.y), top = c.y + h.y, group = new THREE.Group()
  const add = (g: THREE.BufferGeometry, color: string, x: number, y: number, z = c.z) => {
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide }))
    m.position.set(c.x + x, y, z)
    group.add(m)
    return m
  }
  const ball = (s: number) => new THREE.SphereGeometry(s * r, 32, 24)
  const rod = (a: number, b: number, len: number) => new THREE.CylinderGeometry(a * r, b * r, len * r, 32)

  if (o.body) {
    const y = c.y - h.y - 0.45 * r
    add(new THREE.CapsuleGeometry(0.5 * r, 0.35 * r, 8, 32), o.bodyColor, 0, y)
    for (const s of [-1, 1]) {
      add(new THREE.CapsuleGeometry(0.15 * r, 0.45 * r, 6, 16), o.bodyColor, s * 0.62 * r, y).rotation.z = s * 0.6
      add(ball(0.24), o.bodyColor, s * 0.28 * r, y - 0.7 * r, c.z + 0.1 * r).scale.set(1, 0.6, 1.3)
    }
  }
  if (o.head === 'Baseball Cap') {
    add(new THREE.SphereGeometry(0.78 * r, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), o.headColor, 0, top - 0.38 * r).scale.y = 0.75
    add(new THREE.CylinderGeometry(0.55 * r, 0.55 * r, 0.06 * r, 32, 1, false, -Math.PI / 2, Math.PI), o.headColor, 0, top - 0.36 * r, c.z + 0.65 * r)
  } else if (o.head === 'Crown') {
    add(new THREE.CylinderGeometry(0.55 * r, 0.5 * r, 0.25 * r, 40, 1, true), o.headColor, 0, top)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      add(new THREE.ConeGeometry(0.13 * r, 0.3 * r, 16), o.headColor, Math.sin(a) * 0.53 * r, top + 0.26 * r, c.z + Math.cos(a) * 0.53 * r)
    }
  } else if (o.head === 'Headphones') {
    add(new THREE.TorusGeometry(h.x, 0.08 * r, 16, 64, Math.PI), o.headColor, 0, c.y).scale.y = (h.y * 1.1) / h.x
    for (const s of [-1, 1]) add(rod(0.32, 0.32, 0.25), o.headColor, s * h.x, c.y).rotation.z = Math.PI / 2
  } else if (o.head === 'Antenna') {
    add(rod(0.04, 0.04, 0.6), o.headColor, 0, top + 0.25 * r)
    add(ball(0.14), o.headColor, 0, top + 0.6 * r)
  }
  if (o.eyes !== 'None') {
    const y = c.y + 0.12 * r
    // find the face's surface in front of each eye
    const depth = [-0.36, 0.36].map((x) => new THREE.Raycaster(new THREE.Vector3(c.x + x * r, y, 20), new THREE.Vector3(0, 0, -1)).intersectObject(head, true)[0]?.point.z ?? c.z + h.z)
    const front = Math.max(...depth) + 0.08 * r
    if (o.eyes === 'Round Glasses') {
      for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.27 * r, 0.04 * r, 16, 48), o.eyeColor, s * 0.36 * r, y, front)
      add(rod(0.03, 0.03, 0.2), o.eyeColor, 0, y, front).rotation.z = Math.PI / 2
    } else add(new THREE.CylinderGeometry(r, r, 0.42 * r, 48, 1, true, -0.85, 1.7), o.eyeColor, 0, y, front + 0.05 * r - r)
  }
  return group
}
