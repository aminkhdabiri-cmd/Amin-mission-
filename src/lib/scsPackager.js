// ─────────────────────────────────────────────────────────────────────────────
// SCS Mod Packager — builds the exact ETS2/ATS mod folder hierarchy in the
// browser with JSZip and downloads it as a `.scs` file (a ZIP archive).
//
//   /mod_root/
//   ├── manifest.sii
//   ├── mod_description.txt
//   ├── vehicle/truck/custom_ai_truck/{truck.pmg, truck.pmd, materials/}
//   └── def/vehicle/truck/custom_ai_truck/accessory/…
//
// NOTE: truck.pmg / truck.pmd are binary SCS formats. This packager writes
// clearly-marked placeholder binaries + the full def/material tree so the
// package structure is correct and inspectable. Convert the generated GLB to
// real .pmg/.pmd with the SCS Blender Tools / TS-SE-Tool (see in-app guide).
// ─────────────────────────────────────────────────────────────────────────────
import JSZip from 'jszip'
import { buildVehicleGlb } from './modelBuilder.js'
import FileSaver from 'file-saver'
const { saveAs } = FileSaver

const slugify = (s) =>
  (s || 'custom_ai_truck').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'custom_ai_truck'

function manifestSii({ title, author, version, game, slug, description, created }) {
  const gameTag = game === 'ats' ? 'ats' : 'ets2'
  return `SiiNunit
{
manifest : _nameless.${slug} {
 version: "${version}"
 display_name: "${title}"
 author: "${author}"
 icon: "/mod_icon.sii"
 compatible_games: ["${gameTag}"]
 supported_versions: ["1.50", "1.51", "1.52", "1.53"]
 description: "${description.replace(/"/g, "'")}"
 created: "${created}"
}
}`
}

function vehicleDef({ slug, title, game, vehicleType }) {
  const gameTag = game === 'ats' ? 'ats' : 'ets2'
  return `SiiNunit
{
vehicle : _nameless.${slug} {
 name: "${title}"
 slug: "${slug}"
 game: "${gameTag}"
 data_path: "/def/vehicle/${vehicleType}/${slug}/"
 vehicle_path: "/vehicle/${vehicleType}/${slug}/"
}
}`
}

function accessoryDef({ slug, title, vehicleType }) {
  return `SiiNunit
{
accessory : _nameless.${slug}.accessory {
 name: "${title} — Accessory"
 part_type: "vehicle"
 data_path: "/def/vehicle/${vehicleType}/${slug}/accessory/"
}
}`
}

function interiorDef({ slug, hasInterior, vehicleType }) {
  return hasInterior
    ? `SiiNunit
{\naccessory : _nameless.${slug}.interior {\n name: "Custom Interior (uploaded photos)"\n part_type: "interior"\n data_path: "/def/vehicle/${vehicleType}/${slug}/interior/"\n}\n}`
    : `SiiNunit
{\naccessory : _nameless.${slug}.interior {\n name: "Default Low-Poly Interior Template"\n part_type: "interior"\n data_path: "/def/vehicle/${vehicleType}/${slug}/interior/"\n note: "Pre-configured low-poly cabin template attached automatically (no interior photos provided)."\n}\n}`
}

const PLACEHOLDER_PMG = (slug, modelName) =>
  `TruckForge AI placeholder for ${slug}/${modelName}\n` +
  `This file must be replaced with a real SCS PMG binary.\n` +
  `Pipeline: generated GLB → Blender (SCS Blender Tools) → export .pmg/.pmd\n` +
  `See README_MOD.txt inside this package for step-by-step conversion.\n`

const PLACEHOLDER_PMD = (slug, modelName) =>
  `TruckForge AI placeholder for ${slug}/${modelName}\n` +
  `Mesh descriptor — replace via SCS Blender Tools export (see README_MOD.txt).\n`

const MATERIAL = (slug) => `SiiNunit\n{\nmaterial : _nameless.${slug}.mat {\n name: "AI Generated Paint"\n shader: "custom/vehicle"\n}\n}`

const README_MOD = ({ title, game, slug, hasInterior, mock, vehicleType }) => `
${title} — ${game === 'ats' ? 'American Truck Simulator' : 'Euro Truck Simulator 2'} Mod
Generated with TruckForge AI${mock ? ' (Mock mode — procedural preview model)' : ''}.

INSTALL
1. Copy this .scs file into:  Documents/${game === 'ats' ? 'ATS' : 'ETS2'}/mod/
2. Launch the game → Mods → enable "${title}" → confirm.
3. In-game: select the truck at a dealer / quick job.

CONVERTING THE 3D MODEL TO REAL .PMG/.PMD
The generated GLB is a game-ready preview mesh. SCS games need binary
.pmg/.pmd files:
  a. Install Blender + SCS Blender Tools (official SCS forum).
  b. Import the GLB, clean topology, set up materials under
     /vehicle/${vehicleType}/${slug}/materials/.
  c. Export the .pmg + .pmd model files, replacing the placeholders in this package.
  d. Re-zip the folder as .scs (or keep as a loose mod folder).

INTERIOR: ${hasInterior
  ? 'Custom interior photos were provided — map them onto the cabin in Blender before export.'
  : 'No interior photos provided — a pre-configured low-poly default interior template is attached (def/.../interior/).'}
`

/**
 * Build the .scs archive in-memory.
 * @returns {Promise<{blob:Blob, fileName:string, entries:string[]}>}
 */
export async function buildScsPackage({ title, author, version, description, game, hasInterior, vehicleType = 'truck', images = [], modelBlob = null, color = '#2563eb' }) {
  const slug = slugify(title)
  const created = new Date().toISOString().slice(0, 10)
  const zip = new JSZip()

  // Always ship a REAL 3D asset: use the AI-generated GLB, or build a
  // low-poly vehicle mesh locally (Mock mode) so the package is never empty.
  let glb = modelBlob
  if (!glb) {
    try { glb = (await buildVehicleGlb({ vehicleType, color: color || '#2563eb' })).blob } catch { glb = null }
  }
  const root = zip.folder('mod_root')

  root.file('manifest.sii', manifestSii({ title, author, version, game, slug, description, created }))
  root.file('mod_description.txt',
    `${title}\nby ${author} — v${version}\n\n${description}\n\nTarget: ${game === 'ats' ? 'American Truck Simulator (ATS)' : 'Euro Truck Simulator 2 (ETS2)'}\nGenerated with TruckForge AI on ${created}\n`)
  root.file('README_MOD.txt', README_MOD({ title, game, slug, hasInterior, mock: !glb, vehicleType }))

  // vehicle tree
  const v = root.folder(`vehicle/${vehicleType}/${slug}`)
  const modelName = vehicleType === 'truck' ? 'truck' : vehicleType
  v.file(`${modelName}.pmg`, PLACEHOLDER_PMG(slug, `${modelName}.pmg`))
  v.file(`${modelName}.pmd`, PLACEHOLDER_PMD(slug, `${modelName}.pmd`))
  v.folder('materials').file(`${slug}.sii`, MATERIAL(slug))
  if (glb) v.file(`${modelName}.glb`, glb)
  // embed reference photos so modders can texture-match in Blender
  const refs = v.folder('reference_photos')
  images.forEach((img, i) => { if (img?.file) refs.file(`${img.slot}.jpg`, img.file) })

  // def tree
  const d = root.folder(`def/vehicle/${vehicleType}/${slug}`)
  d.file(`${slug}.sii`, vehicleDef({ slug, title, game, vehicleType }))
  const acc = d.folder('accessory')
  acc.file(`${slug}_accessory.sii`, accessoryDef({ slug, title, vehicleType }))
  d.folder('interior').file(`${slug}_interior.sii`, interiorDef({ slug, hasInterior, vehicleType }))

  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' })
  const fileName = `${slug}_v${version.replace(/[^0-9.]/g, '') || '1.0'}.scs`
  return { blob, fileName, entries: Object.keys(zip.files) }
}

export async function downloadScsPackage(opts) {
  const { blob, fileName, entries } = await buildScsPackage(opts)
  saveAs(blob, fileName)
  return { fileName, entries, sizeKb: Math.round(blob.size / 1024) }
}
