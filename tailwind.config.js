const v = (n) => `var(--${n})`
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: { colors: { bg: v('bg'), panel: v('panel'), fg: v('fg'), muted: v('muted'), line: v('line'), hover: v('hover'), accent: v('accent') } } }
}
