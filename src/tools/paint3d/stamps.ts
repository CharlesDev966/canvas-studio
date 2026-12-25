// Vector decals drawn in a -1..1 box, y pointing down
type Ctx = CanvasRenderingContext2D
const oval = (c: Ctx, x: number, y: number, rx: number, ry: number, fill: string) => {
  c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill()
}
const curve = (c: Ctx, x: number, y: number, r: number, from: number, to: number) => {
  c.strokeStyle = '#1c1412'; c.lineWidth = 0.13; c.lineCap = 'round'
  c.beginPath(); c.arc(x, y, r, from * Math.PI, to * Math.PI); c.stroke()
}
const pair = (draw: (x: number) => void) => [-0.55, 0.55].forEach(draw)

export const stamps = {
  'Cute Eyes': (c: Ctx) => pair((x) => {
    oval(c, x, 0, 0.3, 0.4, '#1c1412'); oval(c, x + 0.1, -0.15, 0.11, 0.13, '#fff'); oval(c, x - 0.09, 0.17, 0.05, 0.05, '#fff')
  }),
  'Happy Eyes': (c: Ctx) => pair((x) => curve(c, x, 0.15, 0.3, 1.1, 1.9)),
  Sunglasses: (c: Ctx) => {
    c.fillStyle = '#111'
    c.fillRect(-1, -0.33, 2, 0.11)
    pair((x) => { c.beginPath(); c.roundRect(x - 0.42, -0.3, 0.84, 0.56, [0.08, 0.08, 0.28, 0.28]); c.fill() })
    pair((x) => oval(c, x - 0.16, -0.14, 0.13, 0.05, '#ffffff66'))
  },
  Smile: (c: Ctx) => curve(c, 0, -0.45, 0.8, 0.22, 0.78),
  'Blush Cheeks': (c: Ctx) => pair((x) => oval(c, x * 1.2, 0, 0.3, 0.18, '#ff5c8a80')),
  Star: (c: Ctx) => {
    c.fillStyle = '#ffd23f'; c.beginPath()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.42 : 1, a = (i * Math.PI) / 5 - Math.PI / 2
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    }
    c.fill()
  }
}
export type StampName = keyof typeof stamps
