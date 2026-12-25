import { createRoot } from 'react-dom/client'
import { HelmetProvider } from 'react-helmet-async'
import App from './App'
import { autosave } from './save'
import { importPending } from './tools/trace/openInStudio'
import './index.css'
import { initClickFx } from './clickfx'

initClickFx()

autosave()
  .catch((e) => console.warn('Saving is unavailable', e))
  .then(importPending)
  .catch((e) => console.warn('Could not import the trace', e))
  .finally(() => createRoot(document.getElementById('root')!).render(<HelmetProvider><App /></HelmetProvider>))

// tell the pre-render pass once the page has its content and SEO tags
if ((window as any).__PRERENDER_INJECTED) {
  const ready = new MutationObserver(() => {
    if (!document.querySelector('meta[name="description"]') || !document.querySelector('#root h1')) return
    ready.disconnect()
    document.dispatchEvent(new Event('prerender-ready'))
  })
  ready.observe(document.documentElement, { childList: true, subtree: true })
}

// the pre-render pass must not install a service worker
if ((import.meta as any).env.PROD && 'serviceWorker' in navigator && !(window as any).__PRERENDER_INJECTED) navigator.serviceWorker.register('/sw.js')
