import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import prerender from '@prerenderer/rollup-plugin'
import { routes } from './src/routes.meta'

const pages: string[] = Object.values(routes).map((r) => r.path)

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

export default defineConfig({ plugins: [react(), staticPages()] })
