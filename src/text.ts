import type { Shape, TextStyle } from './store'

// System fonts only, so exports never depend on a download.
export const fonts = ['system-ui', 'Arial', 'Verdana', 'Georgia', 'Times New Roman', 'Courier New', 'Impact']
export const defaultStyle: TextStyle = { fontFamily: 'system-ui', fontSize: 32, fontWeight: 400, letterSpacing: 0, align: 'left' }

const ctx = document.createElement('canvas').getContext('2d')!

export function measure(text: string, st: TextStyle) {
  ctx.font = `${st.fontWeight} ${st.fontSize}px "${st.fontFamily}"`
  const lines = (text || ' ').split('\n')
  const widths = lines.map((l) => ctx.measureText(l).width + st.letterSpacing * Math.max(0, [...l].length - 1))
  return { lines, widths, width: Math.max(1, ...widths), lineHeight: st.fontSize * 1.2 }
}

// Resize a text box to its content, keeping the aligned edge where it was.
export function fitText(s: Shape): Shape {
  const st = s.style ?? defaultStyle
  const m = measure(s.text ?? '', st)
  const anchor = st.align === 'left' ? 0 : st.align === 'center' ? 0.5 : 1
  return { ...s, style: st, x: s.x + (s.width ? (s.width - m.width) * anchor : 0), width: m.width, height: m.lines.length * m.lineHeight }
}

// Offset of the start of each glyph, for letter spacing.
export function glyphs(line: string, st: TextStyle) {
  ctx.font = `${st.fontWeight} ${st.fontSize}px "${st.fontFamily}"`
  const chars = [...line]
  return chars.map((ch, i) => ({ ch, x: ctx.measureText(chars.slice(0, i).join('')).width + st.letterSpacing * i }))
}
