const paths = {
  pencil: 'M3 17c4-8 6 4 10-3s5-6 8-9',
  direct: 'M6 3l13 9-6 1-3 6z',
  frame: 'M7 3v18M17 3v18M3 7h18M3 17h18',
  select: 'M5 3l14 7-6 2-3 6z',
  rectangle: 'M4 5h16v14H4z',
  ellipse: 'M12 4a8 8 0 100 16 8 8 0 000-16z',
  pen: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3',
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  facet: 'M12 3l9 16H3zM12 3v10l-9 6M12 13l9 6'
}
export default function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={paths[name]} />
    </svg>
  )
}
