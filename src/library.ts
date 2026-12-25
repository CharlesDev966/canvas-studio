import { create } from 'zustand'
import type { Shape } from './store'

export type Asset = { name: string; shapes: Shape[] }
export type Font = { name: string; data: ArrayBuffer }
export const useLibrary = create<{ assets: Asset[]; fonts: Font[]; google: { family: string; weights: number[] }[] }>(() => ({ assets: [], fonts: [], google: [] }))

export async function loadFont(font: Font) {
  ;(document.fonts as unknown as Set<FontFace>).add(await new FontFace(font.name, font.data).load())
}
export async function importFont(file: File) {
  const font = { name: 'f-' + file.name.replace(/\.\w+$/, '').replace(/[^a-z0-9]+/gi, '-'), data: await file.arrayBuffer() }
  try { await loadFont(font) } catch { return alert('That file is not a usable font.') }
  useLibrary.setState((s) => ({ fonts: [...s.fonts.filter((f) => f.name !== font.name), font] }))
}
