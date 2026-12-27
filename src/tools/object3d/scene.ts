// Saved on the layer, so a placed 3D object can be re-posed later
export interface Extrusion {
  parts: { d: string; rule: string }[]
  style: 'flat' | 'rounded' | 'puffy' | 'neon'; depth: number; bevel: number; segments: number
}
export interface Scene3D {
  extrude?: Extrusion
  model: string; file?: string // key into modelFiles for imports
  rx: number; ry: number; zoom: number
  material: string; color: string; light: string; shadow: boolean; scale: number
}
// imported model files (data URLs), kept out of undo history
export const modelFiles = new Map<string, string>()
export const defaults: Scene3D = { model: 'Monkey', rx: 12, ry: 30, zoom: 1, material: 'Glossy', color: '#ff6b4a', light: 'Soft Studio', shadow: true, scale: 2 }
