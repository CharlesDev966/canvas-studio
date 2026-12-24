import { createRoot } from 'react-dom/client'
import App from './App'
import { autosave } from './save'
import './index.css'

autosave()
  .catch((e) => console.warn('Saving is unavailable', e))
  .finally(() => createRoot(document.getElementById('root')!).render(<App />))

if ((import.meta as any).env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')
