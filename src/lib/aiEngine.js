// ─────────────────────────────────────────────────────────────────────────────
// AI3DEngine — modular client for Meshy / Tripo3D + fully offline Mock mode.
//
// Mock mode (default, no API key) simulates the whole async pipeline:
//   pending → processing (upload → reconstruct → texture → rig) → completed
// so the UI, 3D preview and .scs download flows can be tested end-to-end.
//
// Live mode: set a provider + API key in Settings. The key is stored ONLY in
// localStorage (never sent anywhere except the provider's own API).
// ─────────────────────────────────────────────────────────────────────────────

export const PROVIDERS = {
  mock: { id: 'mock', label: 'Mock (offline demo)', needsKey: false },
  meshy: { id: 'meshy', label: 'Meshy AI', needsKey: true },
  tripo: { id: 'tripo', label: 'Tripo3D', needsKey: true },
}

const KEY_STORE = 'truckforge.apiKeys'

export function loadApiKeys() {
  try { return JSON.parse(localStorage.getItem(KEY_STORE) || '{}') } catch { return {} }
}
export function saveApiKey(provider, key) {
  const keys = loadApiKeys()
  if (key) keys[provider] = key; else delete keys[provider]
  localStorage.setItem(KEY_STORE, JSON.stringify(keys))
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Convert an uploaded File to a data-URL (what Meshy/Tripo accept as image_url).
export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = reject
    r.readAsDataURL(file)
  })
}

export const PIPELINE_STAGES = [
  { id: 'upload', label: 'Uploading reference images' },
  { id: 'reconstruct', label: 'Reconstructing 3D geometry (multi-view)' },
  { id: 'texture', label: 'Generating PBR textures' },
  { id: 'rig', label: 'Rigging & game-ready cleanup' },
  { id: 'done', label: 'Completed' },
]

/**
 * Run the generation pipeline.
 * @param {{provider:string, apiKey:string, images:{slot:string,dataUrl:string}[], game:string, hasInterior:boolean, onProgress:(p:{stage:number,progress:number,status:string,note?:string})=>void}} opts
 * @returns {Promise<{modelUrl:string|null, taskId:string, mock:boolean, color:string}>}
 */
export async function runGeneration({ provider, apiKey, images, game, hasInterior, onProgress }) {
  const taskId = `${provider}-${Date.now().toString(36)}`

  if (provider === 'mock' || !apiKey) {
    // ── Mock pipeline: ~9s, staged progress, procedural model at the end ──
    const stages = [12, 38, 62, 84, 100]
    for (let i = 0; i < stages.length; i++) {
      onProgress({ stage: i, progress: stages[i], status: i < stages.length - 1 ? 'processing' : 'completed',
        note: i === 0 ? 'Mock mode — no API key required' : undefined })
      await sleep(1500 + Math.random() * 500)
    }
    return { modelUrl: null, taskId, mock: true, color: pickColor(images.length) }
  }

  // ── Live providers ──────────────────────────────────────────────────────
  // NOTE: Meshy/Tripo APIs are CORS-restricted from browsers in many regions.
  // If the fetch below fails with a CORS/network error, use the Hugging Face
  // Space bridge (see the "Serverless Tools" panel in the app) as a proxy.
  try {
    if (provider === 'meshy') return await runMeshy({ apiKey, images, onProgress, taskId })
    if (provider === 'tripo') return await runTripo({ apiKey, images, onProgress, taskId })
  } catch (err) {
    throw new Error(
      `${PROVIDERS[provider]?.label || provider} request failed: ${err.message}. ` +
      `This is usually CORS or an invalid key — try the Hugging Face Space bridge, or switch to Mock mode.`
    )
  }
  throw new Error('Unknown provider')
}

function pickColor(seed) {
  const palette = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2']
  return palette[seed % palette.length]
}

// Meshy: POST /v2/image-to-3d  →  poll GET /v2/image-to-3d/{task_id}
async function runMeshy({ apiKey, images, onProgress, taskId }) {
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }
  const res = await fetch('https://api.meshy.ai/v2/image-to-3d', {
    method: 'POST', headers,
    body: JSON.stringify({
      image_url: images[0]?.dataUrl,
      // Meshy multi-view: pass extra views when available
      ...(images.length > 1 ? { multi_view: images.map((i) => i.dataUrl) } : {}),
      enable_pbr: true, should_remesh: true, should_texture: true,
    }),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${await res.text().then((t) => t.slice(0, 160))}`)
  const { result: id } = await res.json()
  onProgress({ stage: 0, progress: 10, status: 'processing' })

  for (let i = 0; i < 60; i++) {
    await sleep(3000)
    const poll = await fetch(`https://api.meshy.ai/v2/image-to-3d/${id}`, { headers: { Authorization: `Bearer ${apiKey}` } })
    const data = await poll.json()
    const pct = Math.min(95, 15 + i * 3)
    onProgress({ stage: data.status === 'SUCCEEDED' ? 4 : 1, progress: data.status === 'SUCCEEDED' ? 100 : pct, status: data.status === 'SUCCEEDED' ? 'completed' : 'processing' })
    if (data.status === 'SUCCEEDED') return { modelUrl: data.result?.model_urls?.glb, taskId: id, mock: false, color: pickColor(images.length) }
    if (data.status === 'FAILED' || data.status === 'CANCELED') throw new Error(`Meshy task ${data.status}`)
  }
  throw new Error('Meshy polling timed out')
}

// Tripo3D: POST /v2.5/task (image-to-3d) → poll GET /v2.5/task/{task_id}
async function runTripo({ apiKey, images, onProgress, taskId }) {
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }
  const res = await fetch('https://api.tripo3d.ai/v2.5/task', {
    method: 'POST', headers,
    body: JSON.stringify({ type: 'image_to_3d', file: { url: images[0]?.dataUrl }, model_seed: 42 }),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${await res.text().then((t) => t.slice(0, 160))}`)
  const { data: { task_id: id } } = await res.json()
  onProgress({ stage: 0, progress: 10, status: 'processing' })

  for (let i = 0; i < 60; i++) {
    await sleep(3000)
    const poll = await fetch(`https://api.tripo3d.ai/v2.5/task/${id}`, { headers: { Authorization: `Bearer ${apiKey}` } })
    const { data } = await poll.json()
    const pct = Math.min(95, 15 + i * 3)
    onProgress({ stage: data.status === 'success' ? 4 : 1, progress: data.status === 'success' ? 100 : pct, status: data.status === 'success' ? 'completed' : 'processing' })
    if (data.status === 'success') return { modelUrl: data.output?.model?.url, taskId: id, mock: false, color: pickColor(images.length) }
    if (data.status === 'failed' || data.status === 'cancelled') throw new Error(`Tripo task ${data.status}`)
  }
  throw new Error('Tripo polling timed out')
}
