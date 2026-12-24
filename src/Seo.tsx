import { Helmet } from 'react-helmet-async'
import { routes, site, type RouteKey } from './routes.meta'

export default function Seo({ page }: { page: RouteKey }) {
  const { path, title, description } = routes[page]
  const url = site + path
  return (
    <Helmet>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content="website" />
      <meta property="og:url" content={url} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={`${site}/og.png`} />
      <meta name="twitter:card" content="summary_large_image" />
    </Helmet>
  )
}
