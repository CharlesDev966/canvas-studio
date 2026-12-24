import { images } from './geometry'

// Clears the area connected to the edges whose colour matches a corner. Returns a new image key.
export async function removeBackground(key: string, tolerance: number) {
  const img = images.get(key)!
  const w = img.naturalWidth || img.width || 300, h = img.naturalHeight || img.height || 300
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h), px = data.data
  const corners = [0, w - 1, w * (h - 1), w * h - 1].map((i) => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]])
  const seen = new Uint8Array(w * h), queue = new Int32Array(w * h)
  let end = 0
  const visit = (i: number) => {
    if (seen[i]) return
    seen[i] = 1
    const o = i * 4
    if (px[o + 3] === 0 || corners.some(([r, g, b]) => Math.hypot(px[o] - r, px[o + 1] - g, px[o + 2] - b) <= tolerance)) queue[end++] = i
  }
  for (let x = 0; x < w; x++) { visit(x); visit(w * (h - 1) + x) }
  for (let y = 0; y < h; y++) { visit(w * y); visit(w * y + w - 1) }
  for (let at = 0; at < end; at++) {
    const i = queue[at], x = i % w
    px[i * 4 + 3] = 0
    if (x > 0) visit(i - 1)
    if (x < w - 1) visit(i + 1)
    if (i >= w) visit(i - w)
    if (i < w * (h - 1)) visit(i + w)
  }
  ctx.putImageData(data, 0, 0)
  const result = new Image()
  result.src = canvas.toDataURL('image/png')
  await result.decode()
  const next = crypto.randomUUID()
  images.set(next, result)
  return next
}
