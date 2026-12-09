export function onRequest({ request, env }) {
  if (!env.RENDER_API_ORIGIN) {
    return Response.json({ detail: 'API origin is not configured' }, { status: 503 })
  }

  const upstream = new URL(env.RENDER_API_ORIGIN)
  const incoming = new URL(request.url)
  upstream.pathname = incoming.pathname
  upstream.search = incoming.search

  const headers = new Headers(request.headers)
  headers.delete('host')
  headers.delete('cookie')

  return fetch(new Request(upstream, request), { headers, redirect: 'manual' })
}
