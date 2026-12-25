import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import prerender from '@prerenderer/rollup-plugin'
import { routes } from './src/routes.meta'

const pages: string[] = Object.values(routes).map((r) => r.path)

// Writes a service worker that stores every built file, so the app opens offline
const offline = (): Plugin => ({
  name: 'offline',
  generateBundle(_, bundle) {
    // pages are cached by their clean URL: cached redirects from *.html would break offline loading
    const files = [...new Set([...pages, '/manifest.webmanifest', '/icon-180.png', '/icon-192.png', '/icon-512.png', ...Object.keys(bundle).filter((f) => !f.endsWith('.html')).map((f) => '/' + f)])]
    const version = `cloudie-${Date.now()}`
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const V = '${version}', FILES = ${JSON.stringify(files)}
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())))
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', (e) => {
  const r = e.request
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return
  const saved = () => caches.match(r, { ignoreVary: true, ignoreSearch: r.mode === 'navigate' }).then((hit) => hit || (r.mode === 'navigate' ? caches.match('/') : hit))
  // pages try the network first so updates arrive; other files come from the cache
  e.respondWith(r.mode === 'navigate' ? fetch(r).catch(saved) : saved().then((hit) => hit || fetch(r)))
})
` })
  }
})

// Saves each route as static HTML in dist/, using headless Chrome
const staticPages = () => prerender({
  routes: pages,
  renderer: '@prerenderer/renderer-puppeteer',
  rendererOptions: {
    // Not renderAfterElementExists: it can fail with "Promise was collected" on slower machines
    renderAfterDocumentEvent: 'prerender-ready',
    timeout: 90000,
    inject: { prerender: true },
    headless: true,
    // Ubuntu-based systems block Chrome's sandbox; only our own build is loaded here
    launchOptions: { args: ['--no-sandbox'], executablePath: process.env.PUPPETEER_EXECUTABLE_PATH }
  }
})

export default defineConfig({ plugins: [react(), offline(), staticPages()] })
