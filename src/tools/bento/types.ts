import type { Background } from '../shared/paint'

export type TileMode = 'stat' | 'image' | 'feature' | 'accent'
export interface Tile {
  mode: TileMode
  value: string; label: string; badge: string // stat
  title: string; desc: string; icon: string // feature: icon is a name from `icons`, or any emoji
  image: HTMLImageElement | null; fit: 'cover' | 'contain'
  bg: string; bg2: string; gradient: boolean; glass: boolean
  textColor: string; align: 'left' | 'center'
}

const base: Tile = {
  mode: 'stat', value: '10k+', label: 'Happy users', badge: '', title: 'Feature', desc: 'Say what makes it great.', icon: 'Sparkles',
  image: null, fit: 'cover', bg: '#17171f', bg2: '#5b4bc4', gradient: false, glass: false, textColor: '#ffffff', align: 'left'
}
const tile = (patch: Partial<Tile>): Tile => ({ ...base, ...patch })
const stat = (value: string, label: string, patch: Partial<Tile> = {}) => tile({ mode: 'stat', value, label, ...patch })
const feature = (title: string, desc: string, icon: string, patch: Partial<Tile> = {}) => tile({ mode: 'feature', title, desc, icon, ...patch })
const picture = (patch: Partial<Tile> = {}) => tile({ mode: 'image', bg: '#23232e', ...patch })
const accent = (bg: string, bg2: string) => tile({ mode: 'accent', bg, bg2, gradient: true })
const light = { bg: '#ffffff', textColor: '#141416' }

// cells are [column, row, columns wide, rows tall]
export const templates = {
  classic: {
    name: 'Classic 4-Tile', cols: 3, rows: 3,
    cells: [[0, 0, 2, 2], [2, 0, 1, 1], [2, 1, 1, 1], [0, 2, 3, 1]],
    tiles: [feature('Design faster', 'One canvas for everything you share.', 'Rocket', { bg: '#41128a', bg2: '#8b3dff', gradient: true }), stat('99.9%', 'Uptime', light), stat('$4.2k', 'Saved yearly', { badge: 'New' }), stat('10k+', 'Creators on board', { bg: '#064e3b', align: 'center' })]
  },
  launch: {
    name: 'Product Launch', cols: 4, rows: 3,
    cells: [[0, 0, 3, 2], [3, 0, 1, 1], [3, 1, 1, 1], [0, 2, 2, 1], [2, 2, 2, 1]],
    tiles: [picture(), stat('2x', 'Faster', light), stat('50+', 'Templates'), feature('Private', 'Runs in your browser.', 'Shield'), feature('Instant', 'Export in one click.', 'Zap', { bg: '#0381fe' })]
  },
  creator: {
    name: 'Creator Profile', cols: 4, rows: 3,
    cells: [[0, 0, 2, 2], [2, 0, 1, 1], [3, 0, 1, 1], [2, 1, 1, 1], [3, 1, 1, 1], [0, 2, 4, 1]],
    tiles: [feature('Your name', 'Designer and builder. Add your photo by switching this tile to Image.', '👋', light), stat('12k', 'Followers'), stat('340', 'Posts', { bg: '#0381fe' }), stat('1.8M', 'Views'), accent('#ff5f6d', '#ff9966'), feature('New drop this week', 'Follow along for more.', 'Star', { align: 'center', bg: '#302b63' })]
  },
  minimal: {
    name: 'Minimal 3-Tile', cols: 2, rows: 2,
    cells: [[0, 0, 1, 2], [1, 0, 1, 1], [1, 1, 1, 1]],
    tiles: [picture(), stat('100%', 'Free to use', light), accent('#1a2a6c', '#2b86c5')]
  }
}
export type TemplateId = keyof typeof templates

export interface BentoState extends Background {
  format: 'square' | 'wide'
  template: TemplateId
  padding: number; gap: number; radius: number
  tiles: Record<TemplateId, Tile[]> // each layout keeps its own edits
}

export const formats = { square: [1200, 1200], wide: [1600, 900] } as const

export const initial: BentoState = {
  format: 'square', template: 'classic', padding: 40, gap: 20, radius: 24,
  mode: 'linear', colors: ['#0f0c29', '#302b63', '#5b4bc4'], third: false, angle: 135, grain: 0,
  tiles: Object.fromEntries(Object.entries(templates).map(([id, t]) => [id, t.tiles])) as Record<TemplateId, Tile[]>
}

export function tileRects(s: BentoState) {
  const [width, height] = formats[s.format]
  const { cols, rows, cells } = templates[s.template]
  const cw = (width - s.padding * 2 - s.gap * (cols - 1)) / cols
  const ch = (height - s.padding * 2 - s.gap * (rows - 1)) / rows
  return cells.map(([c, r, w, h]) => ({
    x: s.padding + c * (cw + s.gap), y: s.padding + r * (ch + s.gap),
    width: w * cw + (w - 1) * s.gap, height: h * ch + (h - 1) * s.gap
  }))
}
