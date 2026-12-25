import ImageTracer, { type Segment } from 'imagetracerjs'

export type Mode = 'bw' | 'flat' | 'detailed' | 'line'
export interface Options { mode: Mode; colors: number; precision: number; noise: number; blur: number; removeBg: boolean }
export interface Result { width: number; height: number; fills: string; wire: string; paths: number; nodes: number }

const end = (s: Segment) => (s.type === 'Q' ? [s.x3!, s.y3!] : [s.x2, s.y2])
const forward = (list: Segment[]) => `M${list[0].x1} ${list[0].y1}` + list.map((s) => (s.type === 'Q' ? `Q${s.x2} ${s.y2} ${s.x3} ${s.y3}` : `L${s.x2} ${s.y2}`)).join('') + 'Z'
// holes run backwards so they stay holes under the default fill rule
const backward = (list: Segment[]) => `M${end(list[list.length - 1]).join(' ')}` + [...list].reverse().map((s) => (s.type === 'Q' ? `Q${s.x2} ${s.y2} ${s.x1} ${s.y1}` : `L${s.x1} ${s.y1}`)).join('') + 'Z'

export const toSvg = (r: Result, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r.width} ${r.height}" width="${r.width}" height="${r.height}">${body}</svg>`

export function trace(image: HTMLImageElement, o: Options): Result {
  const k = Math.min(1, 800 / Math.max(image.width, image.height))
  const width = Math.max(1, Math.round(image.width * k)), height = Math.max(1, Math.round(image.height * k))
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const mono = o.mode === 'bw' || o.mode === 'line'
  if (mono) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height) }
  ctx.drawImage(image, 0, 0, width, height)
  const data = ctx.getImageData(0, 0, width, height), px = data.data
  if (mono) for (let i = 0; i < px.length; i += 4) {
    px[i] = px[i + 1] = px[i + 2] = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114 < 128 ? 0 : 255
  }
  const corners = [0, width - 1, width * (height - 1), width * height - 1].map((i) => Array.from(px.slice(i * 4, i * 4 + 4)))
  const traced = ImageTracer.imagedataToTracedata(data, {
    ltres: o.precision, qtres: o.precision, pathomit: o.noise, blurradius: o.blur, blurdelta: 64, linefilter: o.mode !== 'detailed',
    ...(mono ? { pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }], colorsampling: 0, colorquantcycles: 1 }
      : { numberofcolors: o.colors, colorsampling: 2, colorquantcycles: 3 })
  })
  const nearest = (c: number[]) => {
    const gaps = traced.palette.map((p) => Math.hypot(p.r - c[0], p.g - c[1], p.b - c[2], p.a - c[3]))
    return gaps.indexOf(Math.min(...gaps))
  }
  const votes = corners.map(nearest)
  const background = votes.reduce((a, b) => (votes.filter((v) => v === b).length > votes.filter((v) => v === a).length ? b : a))
  let fills = '', outline = '', dots = '', paths = 0, nodes = 0
  traced.layers.forEach((layer, index) => {
    const { r, g, b, a } = traced.palette[index]
    // line art and black-and-white only draw the dark shapes, unless the white is wanted
    if (a < 20 || (o.removeBg && index === background) || (o.mode === 'line' && index !== 0)) return
    const color = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
    const paint = o.mode === 'line' ? 'fill="none" stroke="#000000" stroke-width="1.5"' : `fill="${color}"${a < 255 ? ` fill-opacity="${(a / 255).toFixed(2)}"` : ''}`
    for (const path of layer) {
      if (path.isholepath || !path.segments.length) continue
      const holes = path.holechildren.map((i) => layer[i].segments).filter((s) => s.length)
      const d = forward(path.segments) + holes.map(backward).join('')
      const all = [path.segments, ...holes].flat()
      fills += `<path ${paint} d="${d}"/>`
      outline += `<path fill="none" stroke="${paths % 2 ? '#ec4899' : '#3b82f6'}" stroke-width="1" vector-effect="non-scaling-stroke" d="${d}"/>`
      dots += all.map((s) => `M${s.x1} ${s.y1}h0`).join('')
      paths++; nodes += all.length
    }
  })
  const wire = outline + `<path fill="none" stroke="#3b82f6" stroke-width="4" stroke-linecap="round" vector-effect="non-scaling-stroke" d="${dots}"/>`
  return { width, height, fills, wire, paths, nodes }
}

const icon = (body: string) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/>${body}</svg>`)
export const samples: [string, string][] = [
  ['Star', icon('<path d="M50 8l12 28 30 3-23 20 7 30-26-16-26 16 7-30L8 39l30-3z" fill="#111"/>')],
  ['Rings', icon('<circle cx="38" cy="50" r="26" fill="none" stroke="#2563eb" stroke-width="9"/><circle cx="62" cy="50" r="26" fill="none" stroke="#db2777" stroke-width="9"/>')],
  ['Sunset', icon('<circle cx="50" cy="50" r="40" fill="#f59e0b"/><path d="M13 65l24-27 16 19 11-11 23 24a40 40 0 01-74-5z" fill="#1e3a8a"/>')]
]
