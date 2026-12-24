import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { sizes } from '../board'
import { download } from '../geometry'

const styles = ['Gradient', 'Mesh', 'Waves', 'Dots'] as const
type Style = (typeof styles)[number]

function paint(canvas: HTMLCanvasElement, style: Style, colors: string[], seed: number) {
  const ctx = canvas.getContext('2d')!
  const { width: w, height: h } = canvas
  let n = seed
  const random = () => (n = (n * 16807) % 2147483647) / 2147483647
  const [a, b, c] = colors

  if (style === 'Gradient') {
    const angle = random() * Math.PI * 2, r = Math.hypot(w, h) / 2
    const dx = Math.cos(angle) * r, dy = Math.sin(angle) * r
    const g = ctx.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy)
    g.addColorStop(0, a); g.addColorStop(0.5, b); g.addColorStop(1, c)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    return
  }
  ctx.fillStyle = a
  ctx.fillRect(0, 0, w, h)
  if (style === 'Mesh') {
    for (let i = 0; i < 6; i++) {
      const x = random() * w, y = random() * h, r = Math.max(w, h) * (0.3 + random() * 0.45)
      const color = i % 2 ? c : b
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, color); g.addColorStop(1, color + '00')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
    }
  } else if (style === 'Waves') {
    for (let i = 0; i < 5; i++) {
      const base = h * (0.25 + i * 0.15), swell = h * (0.03 + random() * 0.07)
      const phase = random() * Math.PI * 2, turns = 1 + random() * 1.5
      ctx.beginPath()
      ctx.moveTo(0, h)
      for (let x = 0; x <= w + 8; x += 8) ctx.lineTo(x, base + Math.sin((x / w) * turns * Math.PI * 2 + phase) * swell)
      ctx.lineTo(w, h)
      ctx.globalAlpha = 0.6
      ctx.fillStyle = i % 2 ? c : b
      ctx.fill()
    }
    ctx.globalAlpha = 1
  } else {
    const gap = Math.min(w, h) / (14 + Math.floor(random() * 10))
    const cx = random() * w, cy = random() * h, far = Math.hypot(w, h)
    for (let y = gap / 2, row = 0; y < h + gap; y += gap, row++) {
      for (let x = row % 2 ? gap : gap / 2; x < w + gap; x += gap) {
        const t = Math.hypot(x - cx, y - cy) / far
        ctx.beginPath()
        ctx.arc(x, y, gap * 0.45 * Math.max(0.12, 1 - t), 0, Math.PI * 2)
        ctx.fillStyle = t < 0.4 ? c : b
        ctx.fill()
      }
    }
  }
}

export default function Backdrop() {
  const ref = useRef<HTMLCanvasElement>(null)
  const [style, setStyle] = useState<Style>('Mesh')
  const [colors, setColors] = useState(['#0b1f4d', '#0381fe', '#9fe3ff'])
  const [size, setSize] = useState(0)
  const [seed, setSeed] = useState(7)
  const [, width, height] = sizes[size]

  // canvas work stays in an effect, so it only ever runs in a browser
  useEffect(() => {
    const canvas = ref.current!
    canvas.width = width; canvas.height = height
    paint(canvas, style, colors, seed)
  }, [style, colors, seed, width, height])

  const choice = (on: boolean) => `rounded-xl px-3 py-2 ${on ? 'bg-accent text-white' : 'bg-bg'}`
  return (
    <main className="h-full overflow-auto p-4">
      <div className="mx-auto max-w-5xl">
        <nav className="mb-4 flex items-center gap-2">
          <img src="/icon-192.png" alt="" className="h-8 w-8 rounded-xl" />
          <Link to="/" className="text-accent">Back to the studio</Link>
        </nav>
        <h1 className="text-2xl font-semibold">Backdrop generator</h1>
        <p className="mb-4 max-w-prose text-muted">Pick a style and three colours, shuffle until you like it, then download a PNG background.</p>
        <div className="flex flex-col gap-4 md:flex-row">
          <div className="flex min-w-0 flex-1 items-start justify-center">
            <canvas ref={ref} role="img" aria-label={`${style} backdrop preview`} className="h-auto max-h-[70vh] w-auto max-w-full rounded-2xl" />
          </div>
          <div className="space-y-3 rounded-3xl border border-line bg-panel p-4 md:w-64 md:self-start">
            <div className="grid grid-cols-2 gap-2">
              {styles.map((s) => <button key={s} aria-pressed={style === s} className={choice(style === s)} onClick={() => setStyle(s)}>{s}</button>)}
            </div>
            <div className="flex justify-between">
              {colors.map((color, i) => (
                <input key={i} type="color" aria-label={`Colour ${i + 1}`} value={color} className="h-10 w-16 cursor-pointer bg-transparent"
                  onChange={(e) => setColors(colors.map((old, j) => (j === i ? e.target.value : old)))} />
              ))}
            </div>
            <select aria-label="Size" className="w-full rounded-xl bg-bg px-3 py-2" value={size} onChange={(e) => setSize(Number(e.target.value))}>
              {sizes.map(([name, w, h], i) => <option key={name} value={i}>{name}, {w}×{h}</option>)}
            </select>
            <button className="w-full rounded-xl bg-bg py-2" onClick={() => setSeed(1 + Math.floor(Math.random() * 1e9))}>Shuffle</button>
            <button className="w-full rounded-xl bg-accent py-2 text-white" onClick={() => ref.current!.toBlob((blob) => blob && download(blob, `cloudie-backdrop-${width}x${height}.png`))}>
              Download PNG
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}
