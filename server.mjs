// Minimal production server for the built app.
// Serves dist/ AND proxies provider APIs (/__api/{meshy,tripo}) so live
// generation works without browser CORS. Runs anywhere Node 18+ is available
// (the GitHub Pages deploy is static-only and relies on Mock mode or a Bridge).
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join, extname, normalize } from 'node:path'
import { Readable } from 'node:stream'

const PORT = Number(process.env.PORT) || 4173
const DIST = join(process.cwd(), 'dist')

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.scs': 'application/octet-stream',
}

const UPSTREAM = {
  '/__api/meshy': 'https://api.meshy.ai',
  '/__api/tripo': 'https://openapi.tripo3d.ai',
}

async function proxy(req, res) {
  const prefix = Object.keys(UPSTREAM).find((p) => req.url.startsWith(p))
  const target = UPSTREAM[prefix] + req.url.slice(prefix.length)

  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) {
    if (['host', 'connection', 'content-length', 'origin', 'referer'].includes(k)) continue
    if (typeof v === 'string') headers.set(k, v)
  }

  let body
  if (!['GET', 'HEAD'].includes(req.method)) {
    const chunks = []
    for await (const c of req) chunks.push(c)
    body = Buffer.concat(chunks)
    if (!headers.has('content-type') && req.headers['content-type']) headers.set('content-type', req.headers['content-type'])
  }

  try {
    const upstream = await fetch(target, { method: req.method, headers, body })
    const buf = Buffer.from(await upstream.arrayBuffer())
    // Expose nothing about our origin; allow the app itself only.
    res.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') || 'application/json',
      'content-length': buf.length,
      'access-control-allow-origin': '*',
      'cache-control': 'no-store',
    })
    res.end(buf)
  } catch (err) {
    res.writeHead(502, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: 'upstream unreachable', detail: String(err.message) }))
  }
}

async function serveStatic(req, res) {
  let path = decodeURIComponent(req.url.split('?')[0])
  if (path === '/') path = '/index.html'
  const file = normalize(join(DIST, path))
  if (!file.startsWith(DIST)) { res.writeHead(403).end('Forbidden'); return }
  try {
    const s = await stat(file)
    if (s.isDirectory()) throw new Error('dir')
    const buf = await readFile(file)
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'public, max-age=3600' })
    res.end(buf)
  } catch {
    try {
      const html = await readFile(join(DIST, 'index.html'))
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(html)
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' })
      res.end('Not built — run "npm run build" first.')
    }
  }
}

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'access-control-allow-headers': 'authorization,content-type',
    })
    return res.end()
  }
  if (req.url.startsWith('/__api/')) return proxy(req, res)
  return serveStatic(req, res)
}).listen(PORT, '0.0.0.0', () => console.log(`TruckForge AI → http://0.0.0.0:${PORT}`))
