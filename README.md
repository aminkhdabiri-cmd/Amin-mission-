# TruckForge AI — ETS2 / ATS Mod Generator

AI-powered web app: upload 3–4 photos of any truck → generate a 3D model via
cloud AI (Meshy / Tripo3D) → preview in 3D → download a ready-to-use **`.scs`**
mod package for **Euro Truck Simulator 2 (ETS2)** and **American Truck
Simulator (ATS)**.

## Quick start

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build → dist/
```

## How it works

1. **Multi-view upload** — Front / Rear / Left / Right photo slots with live
   thumbnails, replace & remove controls.
2. **Game selection** — ETS2 or ATS cards; vehicle-class defaults auto-load.
3. **Interior option** — upload cabin photos, or automatically attach a
   pre-configured low-poly default interior template.
4. **AI 3D generation** — modular `AI3DEngine` (`src/lib/aiEngine.js`):
   - **Mock mode (default, no key):** staged async pipeline
     (`pending → processing → completed`) with a procedural 3D truck preview,
     so the whole flow is testable offline.
   - **Live mode:** Meshy (`/v2/image-to-3d`, multi-view) or Tripo3D
     (`/v2.5/task`) with polling. Add your key in **API Settings** — it is
     stored only in browser `localStorage`.
5. **3D preview** — Three.js / React Three Fiber canvas with OrbitControls,
   paint color, wireframe and auto-rotate toggles. Live GLB results load
   directly; Mock mode renders a procedural truck.
6. **`.scs` packaging** — JSZip builds the exact mod hierarchy in the browser:

   ```
   mod_root/
   ├── manifest.sii
   ├── mod_description.txt
   ├── vehicle/truck/custom_ai_truck/{truck.pmg, truck.pmd, materials/, reference_photos/}
   └── def/vehicle/truck/custom_ai_truck/accessory/… (+ interior/)
   ```

   Install: copy the `.scs` into `Documents/ETS2/mod/` (or `ATS/mod/`) and
   enable it in-game. `truck.pmg/.pmd` are placeholders — convert the GLB to
   real SCS binaries with Blender + SCS Blender Tools (guide in-app under
   *Serverless tools*, including a Hugging Face Space CORS bridge script).

## Design

Dark Glassmorphism: `#080b11` / `#0f172a` base, animated neon ambient blurs
(cyan `#06b6d4`, indigo `#6366f1`, purple `#a855f7`), translucent glass cards
with `backdrop-blur`, glowing 1px borders and gradient action buttons.

## Deployment

GitHub Pages via `.github/workflows/deploy.yml` — every push to `main`
builds with Vite and deploys `dist/` automatically. Enable Pages in repo
settings → *Settings → Pages → Source: GitHub Actions*.
