import type { ReactNode } from 'react'

export const paths = {
  undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 016 6',
  redo: 'M15 7l5 5-5 5M20 12H10a6 6 0 00-6 6',
  snap: 'M6 4v8a6 6 0 0012 0V4h-4v8a2 2 0 01-4 0V4zM6 8h4M14 8h4',
  grid: 'M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  moon: 'M20 14A8 8 0 0110 4a8 8 0 1010 10z',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  props: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6',
  pencil: 'M3 17c4-8 6 4 10-3s5-6 8-9',
  node: 'M6 3l13 9-6 1-3 6z', // the arrow is the canvas cursor; the toolbar draws the richer icon below
  frame: 'M7 3v18M17 3v18M3 7h18M3 17h18',
  select: 'M5 3l14 7-6 2-3 6z',
  rectangle: 'M4 5h16v14H4z',
  ellipse: 'M12 4a8 8 0 100 16 8 8 0 000-16z',
  pen: 'M18 1l5 5-4 4-5-5zM12.5 5.5l6 6-3 7L1.6 23l8.2-8.2a2 2 0 10-.6-.6L1 22.400L5.500 8.500zM11 12a1 1 0 100 2 1 1 0 000-2z',
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  facet: 'M12 3l9 16H3zM12 3v10l-9 6M12 13l9 6',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01',
  chevron: 'M6 9l6 6 6-6',
  mouse: 'M12 3a5 5 0 015 5v8a5 5 0 01-10 0V8a5 5 0 015-5zM12 7v4'
}

const body = 'M5.3 10.5h13.4A2.3 2.3 0 0121 12.8v7.4a2.3 2.3 0 01-2.3 2.3H5.3A2.3 2.3 0 013 20.2v-7.4a2.3 2.3 0 012.3-2.3zM12 13.6a1.7 1.7 0 00-.9 3.1v2.2a.9.9 0 001.8 0v-2.2a1.7 1.7 0 00-.9-3.1z'

// Hand-drawn icons that mix strokes and solid shapes
const art: Record<string, ReactNode> = {
  // pen nib riding a bezier curve, with its two handles
  node: <>
    <path d="M3 10.5h18" strokeWidth="1.5" />
    <path d="M19 4.5c0 4-4 6-7 6s-7 2-7 8.5" strokeWidth="1.6" />
    <circle cx="19" cy="4" r="1.9" fill="currentColor" stroke="none" />
    <circle cx="5" cy="19" r="1.9" fill="currentColor" stroke="none" />
    <rect x="10.2" y="8.7" width="3.6" height="3.6" fill="currentColor" stroke="none" />
    <path d="M12 21.5l-3.4-6 1.4-2.2h4l1.4 2.2zM12 14.6a1 1 0 100 2 1 1 0 000-2z" fill="currentColor" fillRule="evenodd" stroke="none" />
  </>,
  // solid padlock, shackle closed
  lock: <>
    <path d="M7 11V7.5a5 5 0 0110 0V11" strokeWidth="2.6" />
    <path d={body} fill="currentColor" fillRule="evenodd" stroke="none" />
  </>,
  // same padlock with the shackle lifted
  unlock: <>
    <path d="M7 11V7.5a5 5 0 019.4-2.4" strokeWidth="2.6" />
    <path d={body} fill="currentColor" fillRule="evenodd" stroke="none" />
  </>
}

export type IconName = keyof typeof paths | 'lock' | 'unlock'

export default function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const solid = name === 'pen'
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill={solid ? 'currentColor' : 'none'} fillRule="evenodd" stroke={solid ? 'none' : 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {art[name] ?? <path d={paths[name as keyof typeof paths]} />}
    </svg>
  )
}
