import { GIFEncoder, quantize, applyPalette } from 'gifenc'

// A single-frame GIF. GIF only has on/off transparency.
export function gif(canvas: HTMLCanvasElement): Blob {
  const { width, height } = canvas
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
  const palette: number[][] = quantize(data, 256, { format: 'rgba4444', oneBitAlpha: true })
  const clear = palette.findIndex((c) => c[3] === 0)
  const out = GIFEncoder()
  out.writeFrame(applyPalette(data, palette, 'rgba4444'), width, height, { palette, transparent: clear >= 0, transparentIndex: Math.max(0, clear) })
  out.finish()
  return new Blob([out.bytes()], { type: 'image/gif' })
}

// 512x512 die-cut sticker: the art centred, with a white outline around its shape.
export function sticker(art: HTMLCanvasElement): Promise<Blob> {
  const side = 512, border = 10, room = side - 2 * (border + 6)
  const fit = room / Math.max(art.width, art.height)
  const w = art.width * fit, h = art.height * fit, x = (side - w) / 2, y = (side - h) / 2
  const make = () => Object.assign(document.createElement('canvas'), { width: side, height: side })

  const outline = make(), o = outline.getContext('2d')!
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2
    o.drawImage(art, x + Math.cos(a) * border, y + Math.sin(a) * border, w, h)
  }
  o.globalCompositeOperation = 'source-in'
  o.fillStyle = '#fff'
  o.fillRect(0, 0, side, side)

  const result = make(), r = result.getContext('2d')!
  r.drawImage(outline, 0, 0)
  r.drawImage(art, x, y, w, h)
  // browsers without WebP encoding hand back a PNG
  return new Promise((done, fail) => result.toBlob((b) => (b ? done(b) : fail(new Error('No sticker'))), 'image/webp', 0.9))
}

// Looping transparent GIF from equally sized frames
export function spinGif(frames: HTMLCanvasElement[], delay = 60): Blob {
  const out = GIFEncoder()
  for (const f of frames) {
    const { data } = f.getContext('2d')!.getImageData(0, 0, f.width, f.height)
    const palette: number[][] = quantize(data, 256, { format: 'rgba4444', oneBitAlpha: true })
    const clear = palette.findIndex((c) => c[3] === 0)
    out.writeFrame(applyPalette(data, palette, 'rgba4444'), f.width, f.height, { palette, delay, dispose: 2, transparent: clear >= 0, transparentIndex: Math.max(0, clear) })
  }
  out.finish()
  return new Blob([out.bytes()], { type: 'image/gif' })
}
