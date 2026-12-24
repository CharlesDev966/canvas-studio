// One entry per page. vite.config.ts pre-renders every path listed here.
// To add a tool: add it here, map its component in App.tsx, and list it in public/sitemap.xml.
export const site = 'https://cloudie.web.app'

export const routes = {
  studio: {
    path: '/', name: 'Studio',
    title: 'Cloudie: free online vector design studio',
    description: 'Draw vector shapes, add halftone and dither print effects, and export PNG, SVG, GIF or stickers in your browser.'
  },
  backdrop: {
    path: '/backdrop', name: 'Backdrop generator',
    title: 'Backdrop Generator: gradient and pattern backgrounds | Cloudie',
    description: 'Make gradient, mesh, wave and dot backgrounds in your own colours and download them as PNG for posts, stories and screenshots.'
  }
} as const

export type RouteKey = keyof typeof routes
