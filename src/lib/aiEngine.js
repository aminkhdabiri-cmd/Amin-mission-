// ─────────────────────────────────────────────────────────────────────────────
// AI3DEngine — providers: Meshy (API v2), Tripo3D (API v3), and Mock (offline).
//
// CORS strategy (all automatic, no user setup):
//  • Bridge URL (optional, from Settings) → POST {url,method,headers,body}.
//    Accepts either a JSON proxy ({status,body}) or a raw same-path proxy
//    (e.g. Cloudflare Worker / Vercel function that forwards directly).
//  • Same-origin '/__api/{provider}/...' — the Vite dev/preview server and the
//    bundled Node server proxy to the real API, so no browser CORS at all.
//  • Direct call as last resort (works only where CORS is allowed).
//
// Keys live ONLY in localStorage and are sent to the chosen provider (through
// the route above) — never to any other host.
// ─────────────────────────────────────────────────────────────────────────────

export const PROVIDERS = {
  mock: { id: 'mock', label: 'Mock (offline demo)', needsKey: false },
  meshy: { id: 'meshy', label: 'Meshy AI', needsKey: true },
  tripo: { id: 'tripo', label: 'Tripo3D', needsKey: true },
}

const KEY_STORE = 'truckforge.apiKeys'
const PROXY_STORE = 'truckforge.proxyUrl'

export function loadApiKeys() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY_STORE) || '{}')
    const out = {}
    for (const [k, v] of Object.entries(raw)) {
      const cleaned = cleanToken(v)
      if (cleaned) out[k] = cleaned
    }
    return out
  } catch { return {} }
}
export function saveApiKey(provider, key) {
  const keys = loadApiKeys()
  const cleaned = cleanToken(key)
  if (cleaned) keys[provider] = cleaned; else delete keys[provider]
  localStorage.setItem(KEY_STORE, JSON.stringify(keys))
}
export function loadProxyUrl() { return localStorage.getItem(PROXY_STORE) || '' }
export function saveProxyUrl(url) {
  const clean = cleanToken(url)
  if (clean) localStorage.setItem(PROXY_STORE, clean); else localStorage.removeItem(PROXY_STORE)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export const PIPELINE_STAGES = [
  { id: 'upload', label: 'Uploading reference images' },
  { id: 'reconstruct', label: 'Reconstructing 3D geometry (multi-view)' },
  { id: 'texture', label: 'Generating PBR textures' },
  { id: 'rig', label: 'Rigging & game-ready cleanup' },
  { id: 'done', label: 'Completed' },
]

const API_HOSTS = {
  'https://api.meshy.ai': '/__api/meshy',
  'https://openapi.tripo3d.ai': '/__api/tripo',
}

const proxyEndpoint = (url) => {
  for (const [host, prefix] of Object.entries(API_HOSTS)) {
    if (url.startsWith(host)) return prefix + url.slice(host.length)
  }
  return url
}

const isCorsError = (msg) => /failed to fetch|network|load failed|blocked/i.test(msg || '')

// ── Input sanitising ────────────────────────────────────────────────────────
// Pasting from RTL docs/apps can embed invisible bidi marks (U+200E/200F,
// U+202A-202E, U+2066-2069), zero-width spaces, and even Persian/Arabic
// punctuation. HTTP headers only allow ISO-8859-1, so any such character makes
// fetch() throw: "Failed to read the 'headers' property ... non ISO-8859-1".
// Strip everything that is not printable ASCII from keys/tokens.
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u00AD]/g

export function cleanToken(value) {
  if (typeof value !== 'string') return ''
  let out = value
    .replace(INVISIBLE, '')        // bidi/zero-width marks
    .replace(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g, '') // Arabic/Persian
    .replace(/[\u2010-\u2015\u2018\u2019\u201C\u201D\u2026\u00AB\u00BB]/g, '') // smart punctuation
    .replace(/[^\x20-\x7E]/g, '')  // anything else outside printable ASCII
    .trim()
  // If the value arrived glued to a sentence ("کلید: tsk_xxx"), keep just the
  // token-shaped part: provider prefixes are the only reliable anchor.
  const embedded = out.match(/\b((?:tsk|msy)_[A-Za-z0-9_]{10,})/)
  if (embedded) return embedded[1]
  // Otherwise drop obvious label leftovers like "key: ", "API-KEY=", quotes.
  out = out.replace(/^[A-Za-z ]{0,12}[:=]\s*/, '').replace(/^["'`]+|["'`]+$/g, '').trim()
  return out
}

// Make every header value ASCII-safe before it reaches fetch().
function sanitizeHeaders(headers = {}) {
  const out = {}
  for (const [k, v] of Object.entries(headers)) {
    if (v == null) continue
    const key = cleanToken(k)
    out[key] = /^bearer\s+/i.test(String(v))
      ? `Bearer ${cleanToken(String(v).replace(/^bearer\s+/i, ''))}`
      : cleanToken(String(v))
  }
  return out
}

// Validate a token and explain precisely what is wrong.
export function validateKey(provider, rawKey) {
  const key = cleanToken(rawKey)
  if (!key) return { ok: false, reason: 'کلید خالی است.' }
  if (provider === 'tripo' && !/^tsk_[A-Za-z0-9_]+$/.test(key))
    return { ok: false, reason: 'کلید Tripo باید با tsk_ شروع شود و فقط حروف/عدد لاتین داشته باشد.' }
  if (provider === 'meshy' && !/^msy_[A-Za-z0-9_]+$/.test(key))
    return { ok: false, reason: 'کلید Meshy باید با msy_ شروع شود.' }
  if (rawKey !== key.trim())
    return { ok: true, sanitized: true, key, reason: 'کاراکترهای نامرئی/غیرلاتین از کلید پاک شدند.' }
  return { ok: true, key }
}

// Low-level fetch with automatic routing.
async function apiFetch(url, { method = 'GET', headers = {}, body = null, proxyUrl = '', raw = false } = {}) {
  headers = sanitizeHeaders(headers)   // never let a non-ASCII char reach fetch()
  // 1) user bridge
  if (proxyUrl) {
    const target = raw ? proxyUrl : proxyEndpoint(url) // raw proxies keep the path
    const res = await fetch(target, { method, headers, body })
    if (!res.ok) {
      // bridge may wrap the upstream response as {status, body}
      return res
    }
    const text = await res.clone().text()
    try {
      const wrapped = JSON.parse(text)
      if (wrapped && typeof wrapped === 'object' && 'status' in wrapped && 'body' in wrapped) {
        const data = wrapped.body
        const plain = typeof data === 'string' ? data : JSON.stringify(data)
        return {
          ok: wrapped.status >= 200 && wrapped.status < 300,
          status: wrapped.status,
          json: async () => (typeof data === 'string' ? JSON.parse(data || '{}') : data),
          text: async () => plain,
        }
      }
    } catch { /* not wrapped → use raw response below */ }
    return {
      ok: res.ok, status: res.status,
      json: async () => JSON.parse(text || '{}'),
      text: async () => text,
    }
  }

  // 2) same-origin server proxy (Vite dev/preview or bundled Node server)
  try {
    const res = await fetch(proxyEndpoint(url), { method, headers, body })
    if (res.status !== 404 && res.status !== 405) return res
  } catch { /* fall through */ }

  // 3) direct (may be blocked by CORS)
  return fetch(url, { method, headers, body })
}

/**
 * Run generation. Returns { modelUrl, taskId, mock, color }.
 */
export async function runGeneration({ provider, apiKey: rawApiKey, images, game, hasInterior, proxyUrl: rawProxy, onProgress }) {
  const apiKey = cleanToken(rawApiKey)
  const proxyUrl = cleanToken(rawProxy)
  const taskTag = `${provider}-${Date.now().toString(36)}`
  const color = pickColor(images.length)

  if (provider === 'mock' || !apiKey) {
    const stages = [12, 38, 62, 84, 100]
    for (let i = 0; i < stages.length; i++) {
      onProgress({
        stage: i, progress: stages[i],
        status: i < stages.length - 1 ? 'processing' : 'completed',
        note: i === 0 ? 'Mock mode — no API key required' : undefined,
      })
      await sleep(1400 + Math.random() * 500)
    }
    return { modelUrl: null, taskId: taskTag, mock: true, color }
  }

  try {
    if (provider === 'meshy') return await runMeshy({ apiKey, images, proxyUrl, onProgress, color })
    if (provider === 'tripo') return await runTripo({ apiKey, images, proxyUrl, onProgress, color })
  } catch (err) {
    const label = PROVIDERS[provider]?.label || provider
    if (isCorsError(err.message)) {
      throw new Error(
        `${label}: the browser could not reach the API (CORS). ` +
        `Run the app with the bundled server (npm run dev / npm run serve) so requests are proxied server-side, ` +
        `or paste a Bridge URL in API Settings. Mock mode always works.`
      )
    }
    throw new Error(`${label}: ${err.message}`)
  }
  throw new Error('Unknown provider')
}

function pickColor(seed) {
  const palette = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2']
  return palette[seed % palette.length]
}

async function readJson(res) {
  const text = await res.text()
  try { return JSON.parse(text) } catch { return { __raw: text } }
}

// ── Meshy API v2 ────────────────────────────────────────────────────────────
// POST /openapi/v2/image-to-3d { image_url, texture_model }
// GET  /openapi/v2/tasks/{id} → status SUCCEEDED, output.model_urls.glb
async function runMeshy({ apiKey, images, proxyUrl, onProgress, color }) {
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }
  const body = JSON.stringify({
    image_url: images[0]?.dataUrl,
    texture_model: 'meshy-7',
    target_formats: ['glb'],
    should_texture: true,
    enable_pbr: true,
  })
  const create = await apiFetch('https://api.meshy.ai/openapi/v2/image-to-3d', { method: 'POST', headers, body, proxyUrl })
  const created = await readJson(create)
  if (!create.ok) throw new Error(`HTTP ${create.status} — ${String(created?.message || created?.__raw || '').slice(0, 180)}`)
  const id = created.result || created.id
  if (!id) throw new Error('No task id returned')
  onProgress({ stage: 0, progress: 8, status: 'processing' })

  for (let i = 0; i < 80; i++) {
    await sleep(4000)
    const poll = await apiFetch(`https://api.meshy.ai/openapi/v2/tasks/${id}`, { headers: { Authorization: `Bearer ${apiKey}` }, proxyUrl })
    const data = await readJson(poll)
    if (!poll.ok) throw new Error(`poll HTTP ${poll.status}`)
    const status = data.status
    const upstream = Number(data.progress) || 0
    onProgress({
      stage: status === 'SUCCEEDED' ? 4 : 1,
      progress: status === 'SUCCEEDED' ? 100 : Math.max(10, Math.min(96, upstream)),
      status: status === 'SUCCEEDED' ? 'completed' : 'processing',
    })
    if (status === 'SUCCEEDED') {
      const url = data.output?.model_urls?.glb || data.model_urls?.glb
      if (!url) throw new Error('Task succeeded but returned no GLB URL')
      return { modelUrl: url, taskId: id, mock: false, color }
    }
    if (['FAILED', 'CANCELED', 'EXPIRED'].includes(status)) {
      throw new Error(String(data.task_error?.message || `task ${status}`).slice(0, 200))
    }
  }
  throw new Error('Timed out while polling the task')
}

// ── Tripo3D API v3 ──────────────────────────────────────────────────────────
// POST /v3/files (multipart) → file_token
// POST /v3/generation/image-to-model { input: file_token, model }
// GET  /v3/tasks/{id} → status success, output.model_url
async function runTripo({ apiKey, images, proxyUrl, onProgress, color }) {
  const auth = { Authorization: `Bearer ${apiKey}` }
  onProgress({ stage: 0, progress: 6, status: 'processing' })

  // 1) Upload the primary photo (multipart, streams the File — no size limit issue)
  let fileToken = null
  const file = images[0]?.file
  if (file) {
    const form = new FormData()
    form.append('file', file, file.name || 'reference.png')
    const up = await apiFetch('https://openapi.tripo3d.ai/v3/files', { method: 'POST', headers: auth, body: form, proxyUrl })
    const upJson = await readJson(up)
    if (!up.ok) throw new Error(`upload HTTP ${up.status} — ${String(upJson?.message || upJson?.__raw || '').slice(0, 180)}`)
    fileToken = upJson?.data?.file_token
  }
  if (!fileToken && images[0]?.dataUrl?.startsWith('http')) fileToken = images[0].dataUrl

  onProgress({ stage: 1, progress: 18, status: 'processing' })

  // 2) Create the image-to-3D task
  const create = await apiFetch('https://openapi.tripo3d.ai/v3/generation/image-to-model', {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: fileToken, model: 'v3.1-20260211', texture: true, pbr: true }),
    proxyUrl,
  })
  const created = await readJson(create)
  if (!create.ok) throw new Error(`HTTP ${create.status} — ${String(created?.message || created?.__raw || '').slice(0, 180)}`)
  const id = created?.data?.task_id
  if (!id) throw new Error('No task id returned')

  // 3) Poll
  for (let i = 0; i < 80; i++) {
    await sleep(3500)
    const poll = await apiFetch(`https://openapi.tripo3d.ai/v3/tasks/${id}`, { headers: auth, proxyUrl })
    const data = (await readJson(poll))?.data || {}
    const status = data.status
    onProgress({
      stage: status === 'success' ? 4 : 2,
      progress: status === 'success' ? 100 : Math.max(20, Math.min(96, Number(data.progress) || 20 + i * 2)),
      status: status === 'success' ? 'completed' : 'processing',
    })
    if (status === 'success') {
      const url = data.output?.model_url || data.output?.pbr_model?.url
      if (!url) throw new Error('Task succeeded but returned no model URL')
      return { modelUrl: url, taskId: id, mock: false, color }
    }
    if (['failed', 'cancelled', 'banned', 'expired', 'unknown'].includes(status)) {
      throw new Error(String(data?.message || `task ${status}`).slice(0, 200))
    }
  }
  throw new Error('Timed out while polling the task')
}
