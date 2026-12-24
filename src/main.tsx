import { createRoot } from 'react-dom/client'
import { HelmetProvider } from 'react-helmet-async'
import App from './App'
import { autosave } from './save'
import './index.css'

autosave()
  .catch((e) => console.warn('Saving is unavailable', e))
  .finally(() => createRoot(document.getElementById('root')!).render(<HelmetProvider><App /></HelmetProvider>))

// the pre-render pass must not install a service worker
if ((import.meta as any).env.PROD && 'serviceWorker' in navigator && !(window as any).__PRERENDER_INJECTED) navigator.serviceWorker.register('/sw.js')
