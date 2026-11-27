// Cloudflare Worker entry: serves /api/family-db and /api/families, and hands everything else to the
// static assets (Vite build in ./dist).
import {
  familyDbStore,
  onRequestExport,
  onRequestGet,
  onRequestPut,
  registryStore,
  secretLookup,
  type Env as FamilyDbEnv,
} from './family-db'
import { handleFamiliesApi } from './family-registry'

interface Env extends FamilyDbEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname.startsWith('/api/families')) {
      try {
        const result = await handleFamiliesApi(
          {
            method: request.method,
            pathname: url.pathname,
            searchParams: url.searchParams,
            header: (name) => request.headers.get(name) ?? '',
            text: () => request.text(),
          },
          registryStore(env),
          familyDbStore(env),
          secretLookup(env),
        )
        if (result) {
          return new Response(JSON.stringify(result.payload), {
            status: result.status,
            headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...result.headers },
          })
        }
      } catch (error) {
        const detail = error instanceof Error ? ` ${error.message}` : ''
        return new Response(JSON.stringify({ error: `Không thể xử lý danh sách gia phả.${detail}` }), {
          status: 500,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        })
      }
    }

    if (url.pathname === '/api/family-db/export') {
      if (request.method === 'POST') {
        return onRequestExport({ request, env })
      }

      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } })
    }

    if (url.pathname === '/api/family-db') {
      if (request.method === 'GET') {
        return onRequestGet({ request, env })
      }

      if (request.method === 'PUT') {
        return onRequestPut({ request, env })
      }

      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, PUT' } })
    }

    return env.ASSETS.fetch(request)
  },
}
