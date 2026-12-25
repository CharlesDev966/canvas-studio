// Clears the area connected to the edges whose colour matches a corner, off the main thread.
self.onmessage = async ({ data: { bitmap, tolerance } }) => {
  try {
    const w = bitmap.width, h = bitmap.height
    const canvas = new OffscreenCanvas(w, h), ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bitmap, 0, 0)
    const data = ctx.getImageData(0, 0, w, h), px = data.data
    const corners = [0, w - 1, w * (h - 1), w * h - 1].map((i) => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]])
    const limit = tolerance * tolerance
    const seen = new Uint8Array(w * h), queue = new Int32Array(w * h)
    let end = 0
    const visit = (i: number) => {
      if (seen[i]) return
      seen[i] = 1
      const o = i * 4
      let match = px[o + 3] === 0
      for (let c = 0; c < 4 && !match; c++) {
        const r = px[o] - corners[c][0], g = px[o + 1] - corners[c][1], b = px[o + 2] - corners[c][2]
        match = r * r + g * g + b * b <= limit // squared: much cheaper than Math.hypot
      }
      if (match) queue[end++] = i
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
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    const reader = new FileReader()
    reader.onload = () => self.postMessage({ url: reader.result })
    reader.readAsDataURL(blob)
  } catch {
    self.postMessage({ url: null })
  }
}
