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
    path: '/backdrop', name: 'Backdrop',
    title: 'Backdrop: beautiful screenshot backgrounds | Cloudie',
    description: 'Put screenshots on gradient and mesh backgrounds with window frames, shadows and text, then export a full-resolution PNG.'
  },
  bento: {
    path: '/bento', name: 'Bento Grid',
    title: 'Bento Grid Generator: stats and screenshots in one image | Cloudie',
    description: 'Build bento grid graphics with stats, screenshots and feature tiles, then export a high-resolution PNG.'
  },
  trace: {
    path: '/vector-trace', name: 'Vector Trace',
    title: 'Vector Trace: free image to SVG converter | Cloudie',
    description: 'Turn PNG, JPG and WebP images into clean, editable SVG in your browser. Trace logos, line art and flat color, then export or edit.'
  },
  store: {
    path: '/store-shots', name: 'Store Shots',
    title: 'Store Shots: App Store and Google Play screenshot generator | Cloudie',
    description: 'Make App Store and Google Play screenshot sets with device frames, gradients and headlines, then download every slide at full resolution.'
  },
  logo: {
    path: '/logo-grid', name: 'Logo Grid',
    title: 'Logo Grid: geometric grid logo maker | Cloudie',
    description: 'Build geometric logos on square and isometric grids with mirroring, then export clean SVG or PNG.'
  },
  icons: {
    path: '/icon-pack', name: 'Icon Pack',
    title: 'Icon Pack: favicon and app icon generator | Cloudie',
    description: 'Turn an SVG or PNG logo into favicons and app icons in one ZIP, right in your browser.'
  }
} as const

export type RouteKey = keyof typeof routes
