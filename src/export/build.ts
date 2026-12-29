import JSZip from 'jszip'
import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import { useStore } from '../store'
import { artworkSVG, boundsOf } from '../geometry'
import { embedFonts, outline, canOutline } from '../fontTools'
import { renderCanvas } from '../ExportModal'
import { useSlices, type Slice, type Output } from './slices'

export interface File { path: string; blob: Blob; w: number; h: number }
type Box = { x: number; y: number; w: number; h: number }

async function art(box: Box, ids: string[], vector: boolean) {
  const { background, outlines } = useSlices.getState()
  let shapes = useStore.getState().shapes
  if (vector && outlines) shapes = await Promise.all(shapes.map((s) => s.type === 'text' && canOutline(s.font) ? outline(s) : s))
  const raw = artworkSVG({ shapes, ids, box })
  if (!raw) throw new Error('Nothing to export here')
  raw.background = background
  if (background) raw.svg = raw.svg.replace(/(<svg[^>]*>)/, `$1<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="#fff"/>`)
  return { ...raw, svg: (await embedFonts(raw.svg, raw.texts.filter((t) => t.type === 'text'))).svg }
}

async function gif(box: Box, ids: string[], scale: number) {
  const { fps, seconds, loops } = useSlices.getState(), { shapes } = useStore.getState()
  const frames = shapes.filter((s) => s.type === 'frame' && !s.hidden)
  const sources = frames.length > 1 ? frames.map((f) => { const b = boundsOf(f); return { box: { x: b.x, y: b.y, w: b.width, h: b.height }, ids: [f.id] } }) : [{ box, ids }]
  const w = Math.round(box.w * scale), h = Math.round(box.h * scale)
  if (w > 2048 || h > 2048) throw new Error('GIF is limited to 2048 px')
  const pictures: Uint8ClampedArray[] = []
  for (const s of sources) {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), ctx = c.getContext('2d')!
    ctx.drawImage(await renderCanvas(await art(s.box, s.ids, false), w / s.box.w), 0, 0, w, h)
    pictures.push(ctx.getImageData(0, 0, w, h).data)
  }
  const out = GIFEncoder(), count = sources.length > 1 ? Math.max(1, Math.min(600, Math.round(fps * seconds))) : 1
  for (let i = 0; i < count; i++) {
    const data = pictures[i % pictures.length]
    const palette: number[][] = quantize(data, 256, { format: 'rgba4444', oneBitAlpha: true })
    const clear = palette.findIndex((c) => c[3] === 0)
    out.writeFrame(applyPalette(data, palette, 'rgba4444'), w, h, { palette, delay: 1000 / fps, repeat: loops === 1 ? -1 : loops ? loops - 1 : 0, dispose: 2, transparent: clear >= 0, transparentIndex: Math.max(0, clear) })
  }
  out.finish()
  return new Blob([out.bytes()], { type: 'image/gif' })
}

async function one(slice: Slice, o: Output): Promise<File> {
  const box = { x: slice.x, y: slice.y, w: slice.w, h: slice.h }
  const ids = slice.shapeIds ?? useStore.getState().shapes.map((s) => s.id)
  const scale = o.format === 'SVG' ? 1 : o.width ? o.width / box.w : o.scale
  const w = Math.ceil(box.w * scale), h = Math.ceil(box.h * scale)
  if (w > 8192 || h > 8192) throw new Error(`${slice.name} is larger than 8192 px`)
  let blob: Blob
  if (o.format === 'SVG') blob = new Blob([(await art(box, ids, true)).svg], { type: 'image/svg+xml' })
  else if (o.format === 'GIF') blob = await gif(box, ids, scale)
  else {
    const canvas = await renderCanvas(await art(box, ids, false), scale)
    blob = await new Promise<Blob>((done, fail) => canvas.toBlob((b) => b ? done(b) : fail(new Error('Could not encode')), o.format === 'WebP' ? 'image/webp' : 'image/png', 0.92))
  }
  const name = slice.name.replace(/[^\w -]+/g, '_').trim() || 'slice'
  const suffix = o.format === 'SVG' ? '' : o.width ? `-${o.width}w` : o.scale > 1 ? `@${o.scale}x` : ''
  const ext = blob.type.split('/')[1].replace('+xml', '') // Safari hands back PNG for WebP
  return { path: `${name}/${name}${suffix}.${ext}`, blob, w, h }
}

export async function build(slices: Slice[]) {
  const files: File[] = []
  for (const s of slices) for (const o of s.outputs) {
    const file = await one(s, o)
    for (let n = 2, path = file.path; files.some((f) => f.path === file.path); n++) file.path = path.replace('/', `/${n}-`)
    files.push(file)
  }
  return files
}

export async function bundle(files: File[]) {
  if (files.length === 1) return { blob: files[0].blob, name: files[0].path.split('/')[1] }
  const zip = new JSZip()
  for (const f of files) zip.file(f.path, f.blob)
  return { blob: await zip.generateAsync({ type: 'blob' }), name: 'export.zip' }
}
