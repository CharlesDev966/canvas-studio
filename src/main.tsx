import './paperSetup'
import { createRoot } from 'react-dom/client'
import { HelmetProvider } from 'react-helmet-async'
import App from './App'
import { autosave } from './save'
import { importPending } from './tools/trace/openInStudio'
import './index.css'

const prerendering = !!(window as any).__PRERENDER_INJECTED

// tell the pre-render pass once the page has its content and SEO tags
// (watch before rendering, so no change can be missed)
if (prerendering) {
  const ready = new MutationObserver(() => {
    if (!document.querySelector('meta[name="description"]') || !document.querySelector('#root h1')) return
    ready.disconnect()
    document.dispatchEvent(new Event('prerender-ready'))
  })
  ready.observe(document.documentElement, { childList: true, subtree: true })
}

// render first: browser storage must never decide whether the app starts
createRoot(document.getElementById('root')!).render(<HelmetProvider><App /></HelmetProvider>)

function notice(text: string) {
  const box = document.createElement('div')
  box.setAttribute('role', 'status')
  box.style.cssText = 'position:fixed;left:50%;bottom:40px;transform:translateX(-50%);z-index:1000;max-width:90vw;display:flex;gap:12px;align-items:center;padding:8px 12px;border-radius:8px;background:#27272a;color:#fafafa;border:1px solid #f59e0b;font:13px system-ui,sans-serif'
  const close = Object.assign(document.createElement('button'), { textContent: '✕', onclick: () => box.remove() })
  close.setAttribute('aria-label', 'Dismiss')
  box.append(text, close)
  document.body.append(box)
  return box
}

// restore the saved drawing in the background, then bring in any trace waiting for the studio
function restore() {
  const studio = location.pathname === '/'
  let warning: HTMLElement | undefined
  const boot = autosave().then(importPending).then(
    () => warning?.remove(),
    (e) => {
      console.warn('Could not restore or save', e)
      warning?.remove()
      if (studio) warning = notice('Saving is unavailable in this browser right now. Your changes will not be kept.')
    }
  )
  const slow = new Promise<'slow'>((done) => setTimeout(done, 3000, 'slow'))
  Promise.race([boot, slow]).then((result) => {
    // the restore carries on; if it finishes, it merges with whatever was drawn meanwhile
    if (result === 'slow' && studio) warning = notice('Your saved drawing is slow to load, so changes are not being saved yet. Try closing other Cloudie tabs.')
  })
}

if (!prerendering) {
  restore()
  // earlier versions installed a service worker that could stall page loads: remove it and its caches
  navigator.serviceWorker?.getRegistrations().then((all) => all.forEach((r) => r.unregister())).catch(() => {})
  window.caches?.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('cloudie-')).map((k) => caches.delete(k)))).catch(() => {})
}
