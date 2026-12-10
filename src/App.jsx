import React, { useMemo, useState } from 'react'
import {
  Truck, Sparkles, UploadCloud, Gamepad2, Armchair, Cpu, Box, Package, KeyRound,
  CheckCircle2, Loader2, Download, RotateCw, Grid3X3, Palette, ChevronDown,
  Server, Copy, Check, AlertTriangle, FileArchive, Settings2, X, Play,
} from 'lucide-react'
import Dropzone, { InteriorDropzone } from './components/Dropzone.jsx'
const Viewer3D = React.lazy(() => import('./components/Viewer3D.jsx'))
import { PROVIDERS, PIPELINE_STAGES, runGeneration, fileToDataUrl, loadApiKeys, saveApiKey, loadProxyUrl, saveProxyUrl } from './lib/aiEngine.js'
import { downloadScsPackage } from './lib/scsPackager.js'

const VIEWS = [
  { slot: 'front', label: 'Front view', hint: 'grille, lights, bumper' },
  { slot: 'rear', label: 'Rear view', hint: 'taillights, mudflaps' },
  { slot: 'left', label: 'Left side', hint: 'full side profile' },
  { slot: 'right', label: 'Right side', hint: 'full side profile' },
]

const GAMES = {
  ets2: { id: 'ets2', name: 'Euro Truck Simulator 2', short: 'ETS2', tag: 'Europe · heavy trucks', classes: ['Heavy Truck', 'Rigid Truck', 'Tractor Unit', 'Van / Light'] },
  ats: { id: 'ats', name: 'American Truck Simulator', short: 'ATS', tag: 'USA · long-haul', classes: ['Semi Tractor', 'Day Cab', 'Sleeper Cab', 'Pickup / Light'] },
}

const VEHICLE_TYPES = {
  truck: { id: 'truck', label: 'Truck / کامیون', classes: ['Heavy Truck', 'Rigid Truck', 'Tractor Unit', 'Van / Light'] },
  car: { id: 'car', label: 'Car / ماشین', classes: ['Sedan', 'Hatchback', 'SUV / Crossover', 'Sports Car', 'Classic Car'] },
  van: { id: 'van', label: 'Van / ون', classes: ['Cargo Van', 'Passenger Van', 'Camper Van'] },
  bus: { id: 'bus', label: 'Bus / اتوبوس', classes: ['City Bus', 'Coach / Tour Bus', 'School Bus'] },
  pickup: { id: 'pickup', label: 'Pickup / وانت', classes: ['Single Cab', 'Double Cab', 'Off-road Pickup'] },
}

const HF_SCRIPT = `# TruckForge AI bridge — fixes CORS *and* Cloudflare 502 blocks.
# Deploy free: huggingface.co/new-space -> SDK: FastAPI -> replace app.py with this.
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
import requests
from urllib.parse import unquote

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
DROP = {"host","content-length","connection","accept-encoding","origin","referer"}

def forward(method, target, headers, data=None, files=None):
    h = {k:v for k,v in headers.items() if k.lower() not in DROP}
    r = requests.request(method, target, headers=h, data=data, files=files, timeout=180)
    return Response(content=r.content, status_code=r.status_code,
                    media_type=r.headers.get("content-type"))

@app.get("/")
def root():
    return {"ok": True, "bridge": "TruckForge AI"}

@app.post("/proxy")
async def proxy(request: Request):
    target = request.query_params.get("target")
    if target:                                  # raw pass-through (file uploads)
        return forward(request.method, unquote(target), dict(request.headers),
                       data=await request.body())
    envelope = await request.json()             # JSON envelope (API calls)
    r = requests.request(envelope.get("method","POST"), envelope["url"],
                         headers={k:v for k,v in envelope.get("headers",{}).items() if k.lower() not in DROP},
                         json=envelope.get("body"), timeout=180)
    try: payload = r.json()
    except Exception: payload = r.text
    return {"status": r.status_code, "body": payload}

@app.post("/upload")
async def upload(request: Request):
    target = request.query_params.get("target", "https://openapi.tripo3d.ai/v3/files")
    form = await request.form()
    files = {k:(v.filename, await v.read(), v.content_type)
             for k,v in form.multi_items() if getattr(v,"filename",None)}
    return forward("POST", target, dict(request.headers), files=files)
`

function Section({ icon: Icon, title, subtitle, children, right }) {
  return (
    <section className="glass rounded-3xl p-5 sm:p-6">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-gradient-to-br from-cyan-400/20 to-indigo-500/20 p-2.5 text-cyan-300 ring-1 ring-white/10"><Icon size={20} /></span>
          <div>
            <h2 className="text-lg font-bold text-white">{title}</h2>
            <p className="text-sm text-slate-400">{subtitle}</p>
          </div>
        </div>
        {right}
      </header>
      {children}
    </section>
  )
}

export default function App() {
  const [views, setViews] = useState({}) // slot -> {file, preview}
  const [game, setGame] = useState('ets2')
  const [vehicleType, setVehicleType] = useState('truck')
  const [vehicleClass, setVehicleClass] = useState(VEHICLE_TYPES.truck.classes[0])
  const [proxyUrl, setProxyUrl] = useState(loadProxyUrl())
  const [proxyDraft, setProxyDraft] = useState(loadProxyUrl())
  const [hasInterior, setHasInterior] = useState(false)
  const [interior, setInterior] = useState(null)
  const [meta, setMeta] = useState({ title: 'My Custom AI Truck', author: 'TruckForge User', version: '1.0.0', description: 'AI-generated truck mod created with TruckForge AI.' })
  const [provider, setProvider] = useState('mock')
  const [apiKeys, setApiKeys] = useState(loadApiKeys())
  const [keyDraft, setKeyDraft] = useState('')
  const [showSettings, setShowSettings] = useState(false)
  const [gen, setGen] = useState({ status: 'idle', stage: 0, progress: 0, note: '', modelUrl: null, color: '#2563eb', taskId: '' })
  const [wireframe, setWireframe] = useState(false)
  const [autoRotate, setAutoRotate] = useState(true)
  const [color, setColor] = useState('#2563eb')
  const [pack, setPack] = useState(null)
  const [packing, setPacking] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showHf, setShowHf] = useState(false)

  const uploaded = useMemo(() => VIEWS.filter((v) => views[v.slot]).length, [views])
  const canGenerate = uploaded >= 1 && gen.status !== 'running'
  const apiKey = apiKeys[provider] || ''

  const setView = (slot) => async (file) => {
    if (!file) return setViews((v) => { const n = { ...v }; delete n[slot]; return n })
    const dataUrl = await fileToDataUrl(file)
    setViews((v) => ({ ...v, [slot]: { file, preview: dataUrl } }))
  }
  const setInteriorFile = async (file) => {
    if (!file) return setInterior(null)
    setInterior({ file, preview: await fileToDataUrl(file) })
  }

  const handleGenerate = async () => {
    if (PROVIDERS[provider].needsKey && !apiKey) { setShowSettings(true); return }
    setGen({ status: 'running', stage: 0, progress: 0, note: '', modelUrl: null, color, taskId: '' })
    setPack(null)
    try {
      const images = VIEWS.filter((v) => views[v.slot]).map((v) => ({ slot: v.slot, dataUrl: views[v.slot].preview, file: views[v.slot].file }))
      const result = await runGeneration({
        provider, apiKey, images, game, hasInterior, proxyUrl,
        onProgress: (p) => setGen((g) => ({ ...g, ...p })),
      })
      let modelUrl = result.modelUrl
      if (result.mock) {
        try {
          const { buildVehicleGlb } = await import('./lib/modelBuilder.js')
          const { blob } = await buildVehicleGlb({ vehicleType, color: result.color })
          modelUrl = URL.createObjectURL(blob)
        } catch { modelUrl = null }
      }
      setGen((g) => ({ ...g, status: 'completed', progress: 100, stage: 4, modelUrl, color: result.color, taskId: result.taskId }))
      setColor(result.color)
    } catch (err) {
      setGen((g) => ({ ...g, status: 'error', note: err.message }))
    }
  }

  const handlePack = async () => {
    setPacking(true)
    try {
      const images = VIEWS.filter((v) => views[v.slot]).map((v) => ({ slot: v.slot, file: views[v.slot].file }))
      const res = await downloadScsPackage({ ...meta, game, hasInterior, vehicleType, images, color })
      setPack(res)
    } finally { setPacking(false) }
  }

  const saveKey = () => { saveApiKey(provider, keyDraft.trim()); saveProxyUrl(proxyDraft.trim()); setApiKeys(loadApiKeys()); setProxyUrl(proxyDraft.trim()); setShowSettings(false) }

  const stepsDone = [uploaded > 0, true, true, gen.status === 'completed', gen.status === 'completed', !!pack]

  return (
    <div className="relative min-h-full">
      {/* ambient neon background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-cyan-500/20 blur-[120px] animate-float-slow" />
        <div className="absolute top-1/3 -right-24 h-96 w-96 rounded-full bg-indigo-500/20 blur-[120px] animate-float-slow" style={{ animationDelay: '-5s' }} />
        <div className="absolute -bottom-32 left-1/3 h-96 w-96 rounded-full bg-purple-500/15 blur-[120px] animate-float-slow" style={{ animationDelay: '-9s' }} />
      </div>

      <div className="relative mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        {/* header */}
        <header className="flex flex-wrap items-center justify-between gap-4 py-6">
          <div className="flex items-center gap-3">
            <span className="rounded-2xl bg-gradient-to-br from-cyan-400 to-indigo-600 p-3 text-white shadow-lg shadow-indigo-500/40"><Truck size={26} /></span>
            <div>
              <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">TruckForge <span className="bg-gradient-to-r from-cyan-300 via-indigo-300 to-purple-300 bg-clip-text text-transparent">AI</span></h1>
              <p className="text-xs text-slate-400">ETS2 / ATS Mod Generator — photos → 3D model → .scs package</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ${provider === 'mock' ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30' : 'bg-cyan-400/10 text-cyan-300 ring-cyan-400/30'}`}>
              {PROVIDERS[provider].label}{provider !== 'mock' && apiKey ? ' · key saved' : ''}
            </span>
            <button onClick={() => { setKeyDraft(apiKeys[provider] || ''); setProxyDraft(proxyUrl); setShowSettings(true) }} className="glass-soft flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10">
              <Settings2 size={14} /> API Settings
            </button>
          </div>
        </header>

        {/* stepper */}
        <ol className="mb-6 flex flex-wrap gap-2">
          {['Photos', 'Game', 'Interior', 'AI Generate', '3D Preview', 'Download .scs'].map((label, i) => (
            <li key={label} className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ${stepsDone[i] ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30' : 'bg-white/5 text-slate-400 ring-white/10'}`}>
              {stepsDone[i] ? <CheckCircle2 size={13} /> : <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/10 text-[10px]">{i + 1}</span>}
              {label}
            </li>
          ))}
        </ol>

        <div className="grid gap-6">
          {/* STEP 1 — upload */}
          <Section icon={UploadCloud} title="Step 1 — Multi-view photos" subtitle={`Upload 3–4 photos of your truck (${uploaded}/4 added). Front, rear, left & right give the AI the best reconstruction.`}
            right={<span className="rounded-full bg-white/5 px-3 py-1 text-xs text-slate-300 ring-1 ring-white/10">{uploaded >= 3 ? '✓ enough for best results' : uploaded >= 1 ? '1 photo works, 3–4 is better' : 'no photos yet'}</span>}>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {VIEWS.map((v) => <Dropzone key={v.slot} {...v} value={views[v.slot]} onChange={setView(v.slot)} />)}
            </div>
          </Section>

          {/* STEP 2 — game */}
          <Section icon={Gamepad2} title="Step 2 — Target game" subtitle="Pick the simulator and vehicle type — class defaults load automatically.">
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.values(GAMES).map((g) => (
                <button key={g.id} onClick={() => setGame(g.id)}
                  className={`rounded-2xl p-5 text-left transition ${game === g.id ? 'neon-border bg-white/[0.07]' : 'glass-soft hover:bg-white/[0.07]'}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-2xl font-black text-white">{g.short}</span>
                    {game === g.id && <CheckCircle2 className="text-cyan-300" size={20} />}
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-200">{g.name}</p>
                  <p className="text-xs text-slate-400">{g.tag}</p>
                </button>
              ))}
            </div>
            <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-slate-400">Vehicle type / نوع وسیله</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {Object.values(VEHICLE_TYPES).map((t) => (
                <button key={t.id} onClick={() => { setVehicleType(t.id); setVehicleClass(VEHICLE_TYPES[t.id].classes[0]) }}
                  className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 transition ${vehicleType === t.id ? 'neon-border bg-white/[0.08] text-white' : 'glass-soft text-slate-300 hover:bg-white/[0.07]'}`}>
                  {t.label}
                </button>
              ))}
            </div>
            <label className="mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-400">Vehicle class (auto-loaded default)
              <select value={vehicleClass} onChange={(e) => setVehicleClass(e.target.value)} className="mt-2 w-full rounded-xl bg-white/5 px-4 py-3 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-cyan-400/50">
                {VEHICLE_TYPES[vehicleType].classes.map((c) => <option key={c} className="bg-slate-900">{c}</option>)}
              </select>
            </label>
          </Section>

          {/* STEP 3 — interior */}
          <Section icon={Armchair} title="Step 3 — Interior cabin" subtitle="Do you have interior cabin photos?">
            <div className="grid gap-3 sm:grid-cols-2">
              <button onClick={() => setHasInterior(true)} className={`rounded-2xl p-4 text-left transition ${hasInterior ? 'neon-border bg-white/[0.07]' : 'glass-soft hover:bg-white/[0.07]'}`}>
                <p className="font-bold text-white">Yes — I have interior photos</p>
                <p className="mt-1 text-xs text-slate-400">Reveal a dedicated interior upload zone below.</p>
              </button>
              <button onClick={() => setHasInterior(false)} className={`rounded-2xl p-4 text-left transition ${!hasInterior ? 'neon-border bg-white/[0.07]' : 'glass-soft hover:bg-white/[0.07]'}`}>
                <p className="font-bold text-white">No — use default template</p>
                <p className="mt-1 text-xs text-slate-400">Automatically attach a pre-configured low-poly default truck interior.</p>
              </button>
            </div>
            {hasInterior ? (
              <div className="mt-4"><InteriorDropzone value={interior} onChange={setInteriorFile} /></div>
            ) : (
              <div className="mt-4 flex items-center gap-3 rounded-2xl bg-indigo-400/10 px-4 py-3 text-sm text-indigo-200 ring-1 ring-indigo-400/25">
                <Armchair size={18} className="shrink-0" />
                Default low-poly interior template will be attached to the 3D framework and included in the .scs package (<code className="text-xs">def/…/interior/</code>).
              </div>
            )}
          </Section>

          {/* STEP 4 — AI pipeline */}
          <Section icon={Cpu} title="Step 4 — AI 3D generation" subtitle="Modular AI3DEngine: Meshy / Tripo3D live, or Mock mode to test the full flow without an API key."
            right={
              <select value={provider} onChange={(e) => setProvider(e.target.value)} className="rounded-xl bg-white/5 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none">
                {Object.values(PROVIDERS).map((p) => <option key={p.id} value={p.id} className="bg-slate-900">{p.label}</option>)}
              </select>
            }>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="grid gap-3">
                {([['title', 'Mod title'], ['author', 'Author name'], ['version', 'Version']] ).map(([k, label]) => (
                  <label key={k} className="block text-xs font-semibold uppercase tracking-wider text-slate-400">{label}
                    <input value={meta[k]} onChange={(e) => setMeta({ ...meta, [k]: e.target.value })} className="mt-1.5 w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm normal-case text-white ring-1 ring-white/10 outline-none focus:ring-cyan-400/50" />
                  </label>
                ))}
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">Description
                  <textarea value={meta.description} onChange={(e) => setMeta({ ...meta, description: e.target.value })} rows={3} className="mt-1.5 w-full resize-none rounded-xl bg-white/5 px-4 py-2.5 text-sm normal-case text-white ring-1 ring-white/10 outline-none focus:ring-cyan-400/50" />
                </label>
              </div>
              <div className="flex flex-col gap-3">
                <div className="glass-soft rounded-2xl p-4">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Pipeline status</p>
                  <div className="space-y-2">
                    {PIPELINE_STAGES.map((s, i) => {
                      const active = gen.status === 'running' && gen.stage === i
                      const done = gen.status === 'completed' || (gen.status === 'running' && gen.stage > i)
                      return (
                        <div key={s.id} className={`flex items-center gap-2.5 text-sm ${done ? 'text-emerald-300' : active ? 'text-cyan-200' : 'text-slate-500'}`}>
                          {done ? <CheckCircle2 size={16} /> : active ? <Loader2 size={16} className="animate-spin" /> : <span className="h-4 w-4 rounded-full border border-white/20" />}
                          {s.label}
                        </div>
                      )
                    })}
                  </div>
                  <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-indigo-400 to-purple-400 transition-all duration-500" style={{ width: `${gen.progress}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-slate-400">{gen.progress}%{gen.taskId ? ` · task ${gen.taskId}` : ''}{gen.note ? ` · ${gen.note}` : ''}</p>
                  {gen.status === 'error' && (
                  <div className="mt-3 rounded-xl bg-red-400/10 p-3 text-xs text-red-200 ring-1 ring-red-400/30">
                    <p className="flex gap-2"><AlertTriangle size={15} className="shrink-0" />{gen.note}</p>
                    <button onClick={() => setProvider('mock')} className="mt-2 rounded-lg bg-white/10 px-3 py-1.5 font-semibold text-white hover:bg-white/20">Switch to Mock mode (works offline)</button>
                  </div>
                )}
                </div>
                <button onClick={handleGenerate} disabled={!canGenerate} className="btn-glow flex items-center justify-center gap-2 rounded-2xl px-6 py-3.5 font-bold text-white">
                  {gen.status === 'running' ? <><Loader2 className="animate-spin" size={18} /> Generating…</> : <><Sparkles size={18} /> Generate 3D Model</>}
                </button>
                {provider !== 'mock' && !apiKey && (
                  <p className="flex items-center gap-2 text-xs text-amber-300"><KeyRound size={13} /> No API key saved — click Generate or API Settings to add your {PROVIDERS[provider].label} key (stored only in your browser).</p>
                )}
              </div>
            </div>
          </Section>

          {/* STEP 5 — preview */}
          <Section icon={Box} title="Step 5 — Interactive 3D preview" subtitle="Inspect the mesh with OrbitControls before exporting. Mock mode renders a procedural truck; live mode loads the AI GLB.">
            <React.Suspense fallback={<div className="flex h-[420px] items-center justify-center gap-2 rounded-2xl bg-white/[0.03] text-sm text-slate-400"><Loader2 className="animate-spin" size={18} /> Loading 3D engine…</div>}>
              <Viewer3D modelUrl={gen.modelUrl} color={color} wireframe={wireframe} autoRotate={autoRotate} vehicleType={vehicleType} />
            </React.Suspense>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 rounded-full bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 ring-1 ring-white/10">
                <Palette size={14} className="text-cyan-300" /> Paint
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-6 w-8 cursor-pointer rounded bg-transparent" />
              </label>
              <button onClick={() => setWireframe(!wireframe)} className={`flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold ring-1 transition ${wireframe ? 'bg-cyan-400/15 text-cyan-200 ring-cyan-400/40' : 'bg-white/5 text-slate-300 ring-white/10'}`}><Grid3X3 size={14} /> Wireframe</button>
              <button onClick={() => setAutoRotate(!autoRotate)} className={`flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold ring-1 transition ${autoRotate ? 'bg-indigo-400/15 text-indigo-200 ring-indigo-400/40' : 'bg-white/5 text-slate-300 ring-white/10'}`}><RotateCw size={14} /> Auto-rotate</button>
              <span className="ml-auto text-xs text-slate-500">Class: {vehicleClass} · Game: {GAMES[game].short}</span>
            </div>
          </Section>

          {/* STEP 6 — packaging */}
          <Section icon={Package} title="Step 6 — SCS mod packaging" subtitle="JSZip builds the exact ETS2/ATS folder hierarchy in your browser and downloads it as a .scs file.">
            <div className="grid gap-4 md:grid-cols-2">
              <pre className="glass-soft overflow-auto rounded-2xl p-4 text-[11px] leading-relaxed text-slate-300">{`mod_root/
├── manifest.sii
├── mod_description.txt
├── README_MOD.txt
├── vehicle/truck/${(meta.title || 'custom_ai_truck').toLowerCase().replace(/[^a-z0-9]+/g, '_')}/
│   ├── truck.pmg  (placeholder — convert GLB via Blender Tools)
│   ├── truck.pmd
│   ├── truck_preview.glb (when generated)
│   ├── materials/
│   └── reference_photos/ (your uploads)
└── def/vehicle/truck/…/
    ├── ${'accessory/'}  ${hasInterior ? 'custom interior' : 'default interior template'}`}</pre>
              <div className="flex flex-col gap-3">
                <button onClick={handlePack} disabled={packing || gen.status !== 'completed'} className="btn-glow flex items-center justify-center gap-2 rounded-2xl px-6 py-3.5 font-bold text-white">
                  {packing ? <><Loader2 className="animate-spin" size={18} /> Building .scs…</> : <><Download size={18} /> Download .scs Mod</>}
                </button>
                {gen.status !== 'completed' && <p className="text-xs text-slate-500">Generate a model first (Step 4) to unlock packaging.</p>}
                {pack && (
                  <div className="rounded-2xl bg-emerald-400/10 p-4 text-sm text-emerald-200 ring-1 ring-emerald-400/30">
                    <p className="flex items-center gap-2 font-bold"><FileArchive size={16} /> {pack.fileName} · {pack.sizeKb} KB</p>
                    <p className="mt-1 text-xs text-emerald-300/80">{pack.entries.length} files inside. Install: copy to <code>Documents/{game === 'ats' ? 'ATS' : 'ETS2'}/mod/</code> and enable in-game.</p>
                  </div>
                )}
              </div>
            </div>
          </Section>

          {/* Serverless / HF guide */}
          <Section icon={Server} title="Serverless tools — CORS & Blender conversion" subtitle="Live calls are proxied by the bundled server; on static hosts use a free bridge. Mock mode always builds a real GLB."
            right={<button onClick={() => setShowHf(!showHf)} className="flex items-center gap-1 text-xs font-semibold text-cyan-300">{showHf ? 'Hide' : 'Show'} guide <ChevronDown size={14} className={showHf ? 'rotate-180' : ''} /></button>}>
            {showHf && (
              <div className="space-y-3">
                <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-300">
                  <li><strong className="text-white">Easiest:</strong> run the bundled server — <code>npm run build &amp;&amp; npm run serve</code>. The app and a CORS proxy run together, so live generation works with no extra setup.</li>
                  <li><strong className="text-white">Static hosting / blocked IP:</strong> deploy the FastAPI bridge below to a free Hugging Face Space (SDK: FastAPI), then paste <code>https://your-space.hf.space</code> into API Settings → Bridge / Proxy URL.</li>
                  <li><strong className="text-white">No bridge needed:</strong> Mock mode builds a real low-poly GLB locally, so both the preview and the .scs always contain an actual 3D model.</li>
                  <li><strong className="text-white">Real .pmg/.pmd:</strong> Blender + SCS Blender Tools → import the GLB, export binaries, replace the placeholders.</li>
                </ol>
                <div className="relative">
                  <button onClick={() => { navigator.clipboard.writeText(HF_SCRIPT); setCopied(true); setTimeout(() => setCopied(false), 1600) }} className="absolute right-3 top-3 flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white backdrop-blur hover:bg-white/20">
                    {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy script'}
                  </button>
                  <pre className="glass-soft overflow-auto rounded-2xl p-4 pt-12 text-[11px] leading-relaxed text-slate-300">{HF_SCRIPT}</pre>
                </div>
              </div>
            )}
          </Section>

          <footer className="pt-2 text-center text-xs text-slate-500">
            TruckForge AI · React + Vite + Tailwind + Three.js · Mock mode works fully offline · API keys never leave your browser except to the provider you choose.
          </footer>
        </div>
      </div>

      {/* API key modal */}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => setShowSettings(false)}>
          <div className="glass neon-border w-full max-w-md rounded-3xl p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between">
              <div className="flex items-center gap-3">
                <span className="rounded-xl bg-cyan-400/15 p-2 text-cyan-300"><KeyRound size={18} /></span>
                <div>
                  <h3 className="font-bold text-white">API Settings</h3>
                  <p className="text-xs text-slate-400">The AI client is built. Please provide your Meshy or Tripo3D API key to integrate into local storage or environment configuration.</p>
                </div>
              </div>
              <button onClick={() => setShowSettings(false)} className="text-slate-400 hover:text-white"><X size={18} /></button>
            </div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">Provider
              <select value={provider} onChange={(e) => { setProvider(e.target.value); setKeyDraft(apiKeys[e.target.value] || '') }} className="mt-1.5 w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white ring-1 ring-white/10 outline-none">
                {Object.values(PROVIDERS).map((p) => <option key={p.id} value={p.id} className="bg-slate-900">{p.label}{p.needsKey ? '' : ' (no key needed)'}</option>)}
              </select>
            </label>
            {PROVIDERS[provider].needsKey ? (
              <>
                <label className="mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-400">{PROVIDERS[provider].label} API key
                  <input type="password" value={keyDraft} onChange={(e) => setKeyDraft(e.target.value)} placeholder="sk-…" className="mt-1.5 w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-cyan-400/50" />
                </label>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-500">Stored only in this browser's localStorage. Sent only to {PROVIDERS[provider].label}'s API. Get a key at {provider === 'meshy' ? 'meshy.ai' : 'tripo3d.ai'}.</p>
              </>
            ) : (
              <p className="mt-4 rounded-xl bg-emerald-400/10 p-3 text-xs text-emerald-200 ring-1 ring-emerald-400/25">Mock mode needs no key — the full pipeline, 3D preview and .scs download work offline.</p>
            )}
            <label className="mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-400">Bridge / Proxy URL (optional — fixes CORS)
              <input value={proxyDraft} onChange={(e) => setProxyDraft(e.target.value)} placeholder="https://your-space.hf.space" className="mt-1.5 w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-cyan-400/50" />
            </label>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">If the provider blocks browser calls (CORS / "Failed to fetch"), deploy the free Hugging Face Space bridge from the Serverless tools section and paste its URL here.</p>
            <div className="mt-5 flex gap-2">
              <button onClick={saveKey} className="btn-glow flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white"><Play size={15} /> Save & use</button>
              <button onClick={() => setShowSettings(false)} className="glass-soft rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-200">Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
