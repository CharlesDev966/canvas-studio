import paper from 'paper'
import { useLibrary } from './library'
import { useStore, Shape } from './store'
import { textItem, shapeMatrix, alongPath } from './geometry'
import { rebase } from './gradient'
import { binary, cssFamily, facesFor } from './googleFonts'

const base64 = (data: ArrayBuffer) => new Promise<string>((done) => {
  const reader = new FileReader()
  reader.onload = () => done((reader.result as string).split(',')[1])
  reader.readAsDataURL(new Blob([data]))
})

// An SVG drawn as an image cannot load web fonts, so the files travel inside it.
export async function embedFonts(svg: string, texts: Shape[]) {
  const { google, fonts } = useLibrary.getState()
  const rules = new Map<string, string>()
  const failed = new Set<string>()
  for (const s of texts) {
    const family = s.font ?? ''
    const own = fonts.find((f) => f.name === family)
    if (own) rules.set(family, `@font-face{font-family:"${family}";src:url(data:font/ttf;base64,${await base64(own.data)})}`)
    if (!google.some((f) => f.family === family)) continue
    try {
      for (const f of await facesFor(family, s.weight ?? 400, s.text ?? '')) {
        rules.set(`${family}|${f.weight}|${f.url}|${f.range}`, `@font-face{font-family:"${family}";font-weight:${f.weight};src:url(data:font/woff2;base64,${await base64(binary(f.url)!)});unicode-range:${f.range}}`)
      }
    } catch { failed.add(family) }
  }
  return { svg: rules.size ? svg.replace(/(<svg[^>]*>)/, (tag) => `${tag}<style>${[...rules.values()].join('')}</style>`) : svg, failed: [...failed] }
}

export const canOutline = (family = '') => {
  const { google, fonts } = useLibrary.getState()
  return google.some((f) => f.family === family) || fonts.some((f) => f.name === family)
}

async function parsers(s: Shape) {
  const family = s.font!, weight = s.weight ?? 400
  const own = useLibrary.getState().fonts.find((f) => f.name === family)
  const files = own ? [own.data] : (await facesFor(family, weight, s.text ?? '')).map((f) => binary(f.url)!)
  const opentype = await import('opentype.js')
  return Promise.all(files.map(async (data) => {
    if (new DataView(data).getUint32(0) === 0x774f4632) { // WOFF2: unpack to TrueType first
      const { default: decompress } = await import('woff2-encoder/decompress')
      data = (await decompress(data)).slice().buffer
    }
    const font = opentype.parse(data) as any
    const axis = font.tables.fvar?.axes.find((a: any) => a.tag === 'wght')
    if (axis) font.variation.set({ wght: Math.max(axis.minValue, Math.min(axis.maxValue, weight)) })
    return font
  }))
}

export async function textToPath(s: Shape) {
  const next = await outline(s)
  useStore.getState().edit((all) => all.map((i) => (i.id === s.id ? next : i)))
}

// The text as a path layer, without changing the drawing
export async function outline(s: Shape): Promise<Shape> {
  if (/[\u0590-\u08ff\u0900-\u109f\ufb1d-\ufefc]/.test(s.text ?? '')) throw new Error('Outlines are not supported for this script yet.')
  const fonts = await parsers(s)
  const size = s.size ?? 24, weight = s.weight ?? 400, gap = s.spacing ?? 0, lead = size * (s.lineHeight ?? 1.2)
  const ruler = document.createElement('canvas').getContext('2d')!
  ruler.font = `${weight} ${size}px ${cssFamily(s.font!)}`
  if (s.onPath) {
    const whole = new paper.CompoundPath('')
    for (const { c, w, angle, point } of alongPath(s)) {
      const font = fonts.find((f) => f.charToGlyph(c).index !== 0)
      if (!c.trim() || !font) continue
      const glyph = new paper.CompoundPath(font.getPath(c, point.x - w / 2, point.y, size).toPathData(3))
      glyph.rotate(angle, point)
      whole.addChildren(glyph.removeChildren())
      glyph.remove()
    }
    const b = whole.bounds, pathData = whole.pathData
    whole.remove()
    if (!pathData) throw new Error('There is no text to convert.')
    return rebase(s, { ...s, type: 'path', name: `${s.name} outlines`, d: pathData, fillRule: 'nonzero', text: undefined, onPath: undefined, x: b.x, y: b.y, width: b.width, height: b.height })
  }
  const d = (s.text ?? '').split('\n').flatMap((line, row) => {
    const chars = Array.from(line)
    const shift = -(ruler.measureText(line).width + gap * Math.max(0, chars.length - 1)) * ({ left: 0, center: 0.5, right: 1 }[s.align ?? 'left'])
    return chars.map((c, i) => {
      if (!c.trim()) return ''
      const font = fonts.find((f) => f.charToGlyph(c).index !== 0)
      if (!font) throw new Error(`The font has no glyph for "${c}".`)
      // positions come from the canvas, so outlines sit where the text did
      return font.getPath(c, shift + ruler.measureText(chars.slice(0, i).join('')).width + i * gap, row * lead, size).toPathData(3)
    })
  }).join('')
  if (!d) throw new Error('There is no text to convert.')

  // the text is stretched to its box, so the outlines get the same mapping
  const natural = textItem(s), from = natural.bounds.clone()
  natural.remove()
  const path = new paper.CompoundPath(d)
  path.translate(from.topLeft.multiply(-1))
  path.scale(s.width / from.width, s.height / from.height, new paper.Point(0, 0))
  path.translate(new paper.Point(s.x, s.y - (s.baseline ?? 0)))
  const b = path.bounds, pathData = path.pathData
  path.remove()
  // shear, rotation and isometry turn about the box centre, which has moved
  const centre = shapeMatrix(s).transform(b.center)
  const next: Shape = { ...s, type: 'path', name: `${s.name} outlines`, d: pathData, fillRule: 'nonzero', text: undefined, x: centre.x - b.width / 2, y: centre.y - b.height / 2, width: b.width, height: b.height }
  return rebase(s, next)
}
