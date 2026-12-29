import { useLibrary } from './library'

export interface Face { weight: number; url: string; range: string }
export interface Found { family: string; weights: number[]; faces: Face[] }
export interface Wanted { family: string; weights?: number[] }
const KEY = 'cloudie.googleFonts', ALL = [100, 200, 300, 400, 500, 600, 700, 800, 900]
export const weightName = (w: number) => ['Thin', 'ExtraLight', 'Light', 'Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold', 'Black'][w / 100 - 1] ?? ''
export const cssFamily = (name: string) => (['sans-serif', 'serif', 'monospace', 'cursive'].includes(name) ? name : `"${name}"`)

export const cssUrl = (family: string, weights?: number[]) =>
  `https://fonts.googleapis.com/css2?family=${family.trim().replace(/ +/g, '+')}${weights?.length ? `:wght@${weights.join(';')}` : ''}&display=swap`

// Accepts a css/css2 embed link (also inside <link> or @import), a specimen page link, or a family name.
export function parseFontInput(input: string): Wanted[] {
  const text = input.trim().replace(/&amp;/g, '&')
  const link = text.match(/(?:https?:\/\/)?fonts\.(?:googleapis|google)\.com\/[^\s"')<>]*/i)?.[0]
  if (!link) {
    if (/^[a-z0-9][a-z0-9 ]*$/i.test(text)) return [{ family: text.replace(/ +/g, ' ') }]
    throw new Error('Paste a fonts.google.com or fonts.googleapis.com link, or type a font name.')
  }
  const url = new URL(/^https?:/i.test(link) ? link : `https://${link}`)
  const specimen = url.pathname.match(/\/specimen\/([^/]+)/)?.[1]
  if (specimen) return [{ family: decodeURIComponent(specimen.replace(/\+/g, ' ')) }]
  // the old /css API separates families with "|" and weights with ","
  const families = [...url.searchParams.getAll('family'), ...url.searchParams.getAll('selection.family')].flatMap((v) => v.split('|')).filter(Boolean).map((v) => {
    const [family, spec = ''] = v.split(':')
    const weights = (spec.includes('@') ? spec.split('@')[1].split(';').map((t) => t.split(',').at(-1)!) : spec.split(','))
      .map(Number).filter((n) => ALL.includes(n))
    return { family, weights: [...new Set(weights)] }
  })
  if (!families.length) throw new Error('That link does not name a font. Copy the embed or specimen page link.')
  return families
}

function parseCss(css: string, weight: number) {
  const family = css.match(/font-family:\s*['"]([^'"]+)['"]/)?.[1]
  const faces = [...css.matchAll(/@font-face\s*{([^}]*)}/g)].flatMap(([, body]): Face[] => {
    const url = body.match(/url\(\s*['"]?([^)'"]+)/)?.[1]
    if (!url || /font-style:\s*italic/.test(body)) return []
    return [{ weight, url, range: body.match(/unicode-range:\s*([^;]+)/)?.[1] ?? 'U+0-10FFFF' }]
  })
  return { family, faces }
}

const found = new Map<string, Found>()
const pending = new Map<string, Promise<Found>>()

/** Weights learned when the font was added, so later visits don't ask for ones it lacks. */
function savedWeights(name: string): number[] | undefined {
  try {
    const weights = JSON.parse(localStorage.getItem(KEY) ?? '[]').find((f: Wanted) => f.family === name)?.weights
    return weights?.length ? weights : undefined
  } catch { return undefined }
}

export function lookUp(name: string): Promise<Found> {
  const known = found.get(name)
  if (known) return Promise.resolve(known)
  let request = pending.get(name) // callers that arrive together share one set of requests
  if (!request) {
    request = probe(name, savedWeights(name) ?? ALL).finally(() => pending.delete(name))
    pending.set(name, request)
  }
  return request
}

// Asks for each weight on its own, because one missing weight fails a combined request.
async function probe(name: string, wanted: number[]): Promise<Found> {
  const title = name.replace(/\b[a-z]/g, (c) => c.toUpperCase())
  for (const attempt of new Set([name, title])) {
    const results = await Promise.all(wanted.map(async (w) => {
      try {
        const res = await fetch(cssUrl(attempt, [w]))
        return res.ok ? parseCss(await res.text(), w) : null
      } catch { return null }
    }))
    const hits = results.filter((r) => r && r.faces.length)
    if (!hits.length) continue
    const out: Found = { family: hits[0]!.family ?? attempt, faces: hits.flatMap((r) => r!.faces), weights: [...new Set(hits.flatMap((r) => r!.faces.map((f) => f.weight)))] }
    found.set(out.family, out)
    return out
  }
  throw new Error(navigator.onLine ? `Google Fonts has no font called "${name}", or it could not be reached. Check the spelling.` : 'You are offline. Connect to add a Google font.')
}

export async function loadStyles(font: Found) {
  const href = cssUrl(font.family, font.weights)
  let link = Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[data-google-font]')).find((l) => l.dataset.googleFont === font.family)
  if (!link) {
    link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href })
    link.dataset.googleFont = font.family
    const ready = new Promise((done, fail) => { link!.onload = done; link!.onerror = () => { link!.remove(); fail(new Error('The stylesheet did not load.')) } })
    document.head.append(link)
    await ready
  }
  await Promise.all(font.weights.map((w) => document.fonts.load(`${w} 32px "${font.family}"`)))
}

const binaries = new Map<string, ArrayBuffer>()
export const binary = (url: string) => binaries.get(url)

const covers = (range: string, codes: number[]) => range.split(',').some((part) => {
  const [a, b] = part.trim().slice(2).split('-')
  const from = parseInt(a.replace(/\?/g, '0'), 16), to = parseInt((b ?? a).replace(/\?/g, 'F'), 16)
  return codes.some((c) => c >= from && c <= to)
})

// Downloads and keeps the font files that draw this text at this weight (Latin always).
export async function facesFor(family: string, weight: number, text: string): Promise<Face[]> {
  const font = await lookUp(family)
  const nearest = font.weights.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a))
  const codes = Array.from('A' + text, (c) => c.codePointAt(0)!)
  const faces = font.faces.filter((f) => f.weight === nearest && covers(f.range, codes))
  await Promise.all(faces.map(async (f) => {
    if (binaries.has(f.url)) return
    const res = await fetch(f.url)
    if (!res.ok) throw new Error(`Could not download ${family}.`)
    binaries.set(f.url, await res.arrayBuffer())
  }))
  return faces
}

const remember = (google: { family: string; weights: number[] }[]) => {
  useLibrary.setState({ google })
  try { localStorage.setItem(KEY, JSON.stringify(google)) } catch { /* private mode: keep for this visit */ }
}

export async function addGoogleFont(font: Found) {
  await loadStyles(font)
  await Promise.all(font.weights.map((w) => facesFor(font.family, w, '')))
  remember([...useLibrary.getState().google.filter((f) => f.family !== font.family), { family: font.family, weights: font.weights }])
}
export const removeGoogleFont = (family: string) => remember(useLibrary.getState().google.filter((f) => f.family !== family))

export function restoreGoogleFonts() {
  let saved: { family: string; weights: number[] }[] = []
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { return }
  if (!Array.isArray(saved) || !saved.length) return
  useLibrary.setState({ google: saved })
  saved.forEach((f) => lookUp(f.family).then(async (font) => {
    await loadStyles(font)
    await Promise.all(font.weights.map((w) => facesFor(font.family, w, '')))
  }).catch(() => {})) // offline: the entry stays and loads next time
}
