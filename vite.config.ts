import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Writes a service worker that stores every built file, so the app opens offline
const offline = (): Plugin => ({
  name: 'offline',
  generateBundle(_, bundle) {
    const files = [...new Set(['/', '/index.html', '/manifest.webmanifest', '/icon-180.png', '/icon-192.png', '/icon-512.png', ...Object.keys(bundle).map((f) => '/' + f)])]
    const version = `cloudie-${Date.now()}`
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const V = '${version}', FILES = ${JSON.stringify(files)}
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())))
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', (e) => {
  const r = e.request
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return
  const saved = () => caches.match(r.mode === 'navigate' ? '/index.html' : r, { ignoreVary: true })
  // pages try the network first so updates arrive; other files come from the cache
  e.respondWith(r.mode === 'navigate' ? fetch(r).catch(saved) : saved().then((hit) => hit || fetch(r)))
})
` })
  }
})

export default defineConfig({ plugins: [react(), offline()] })
