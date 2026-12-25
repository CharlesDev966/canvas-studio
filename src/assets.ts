// Imported pixels live outside the shapes, so undo snapshots stay small.
export const assets = new Map<string, HTMLImageElement>()

const MAX = 4096

// Every import is redrawn to a bitmap: this caps the size and drops any script inside an SVG.
export async function importImage(file: File): Promise<{ id: string; width: number; height: number }> {
  const url = URL.createObjectURL(file)
  try {
    const source = new Image()
    source.src = url
    await source.decode()
    const vector = file.type === 'image/svg+xml'
    const w = source.naturalWidth || 300, h = source.naturalHeight || 300
    const scale = vector ? 2048 / Math.max(w, h) : Math.min(1, MAX / Math.max(w, h))
    const canvas = Object.assign(document.createElement('canvas'), {
      width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale))
    })
    canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height)
    const image = new Image()
    image.src = file.type === 'image/jpeg' ? canvas.toDataURL('image/jpeg', 0.92) : canvas.toDataURL('image/png')
    await image.decode()
    const id = crypto.randomUUID()
    assets.set(id, image)
    return { id, width: w, height: h }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export const isImage = (f: File) => /^image\/(png|jpeg|svg\+xml|webp|gif)$/.test(f.type)
