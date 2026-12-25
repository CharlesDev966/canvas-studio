import { lazy, Suspense, type ComponentType } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Studio from './Studio'
import { routes, type RouteKey } from './routes.meta'

const pages: Record<RouteKey, ComponentType> = {
  studio: Studio,
  backdrop: lazy(() => import('./pages/BackdropPage')),
  bento: lazy(() => import('./pages/BentoPage')),
  trace: lazy(() => import('./pages/VectorTracePage')),
  store: lazy(() => import('./pages/StoreShotsPage')),
  logo: lazy(() => import('./pages/LogoGridPage')),
  icons: lazy(() => import('./pages/IconPackPage'))
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {(Object.keys(routes) as RouteKey[]).map((key) => {
          const Page = pages[key]
          return <Route key={key} path={routes[key].path} element={<Suspense fallback={null}><Page /></Suspense>} />
        })}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
