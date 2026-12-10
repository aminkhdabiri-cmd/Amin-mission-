// Builds a real (geometry-based, not a screenshot) low-poly vehicle mesh and
// exports it as GLB. Runs both in the browser and in Node (three.js core only,
// no WebGL needed) — used by Mock mode so the generated .scs package always
// ships an actual 3D asset the player/converter can open in Blender.
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'

const DIMS = {
  truck: { bodyLen: 6.4, bodyW: 2.4, bodyH: 1.9, cabLen: 2.6, wheels: 6 },
  car: { bodyLen: 4.4, bodyW: 1.85, bodyH: 0.75, cabLen: 2.1, wheels: 4 },
  van: { bodyLen: 5.2, bodyW: 2.0, bodyH: 1.55, cabLen: 1.9, wheels: 4 },
  bus: { bodyLen: 9.2, bodyW: 2.5, bodyH: 2.6, cabLen: 2.4, wheels: 6 },
  pickup: { bodyLen: 5.2, bodyW: 2.0, bodyH: 1.1, cabLen: 2.2, wheels: 4 },
}

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness: 0.25, roughness: 0.45, flatShading: true, ...opts })
}

function box(w, h, d, m, pos = [0, 0, 0]) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
  mesh.position.set(...pos)
  return mesh
}

/**
 * Build a low-poly vehicle group.
 * Axis convention: +X right, +Y up, -Z forward (SCS/GLTF friendly).
 */
export function buildVehicleGroup({ vehicleType = 'truck', color = '#2563eb' } = {}) {
  const d = DIMS[vehicleType] || DIMS.truck
  const group = new THREE.Group()
  group.name = `custom_${vehicleType}`

  const paint = mat(color)
  const dark = mat('#14161c', { roughness: 0.85, metalness: 0.15 })
  const glass = mat('#8fd4f5', { roughness: 0.08, metalness: 0.7, transparent: true, opacity: 0.75 })
  const chrome = mat('#c7ccd6', { roughness: 0.15, metalness: 0.95 })
  const rubber = mat('#0b0b0d', { roughness: 0.95, metalness: 0 })

  const wheelY = d.bodyH * 0.36
  const bodyY = d.bodyH * 0.55 + wheelY * 0.7

  // Chassis
  group.add(box(d.bodyW * 0.92, d.bodyH * 0.18, d.bodyLen, dark, [0, wheelY + 0.1, 0]))

  // Main body
  group.add(box(d.bodyW, d.bodyH, d.bodyLen * (vehicleType === 'truck' ? 0.52 : 1), paint,
    [0, bodyY, vehicleType === 'truck' ? d.bodyLen * 0.22 : 0]))

  if (vehicleType === 'truck') {
    // Cab (front block, slightly narrower and taller)
    const cabLen = d.cabLen
    group.add(box(d.bodyW * 0.98, d.bodyH * 1.15, cabLen, paint, [0, bodyY + d.bodyH * 0.16, -d.bodyLen * 0.5 + cabLen * 0.5]))
    // Windshield
    group.add(box(d.bodyW * 0.86, d.bodyH * 0.42, 0.12, glass, [0, bodyY + d.bodyH * 0.42, -d.bodyLen * 0.5 + 0.06]))
    // Side windows
    group.add(box(0.12, d.bodyH * 0.34, cabLen * 0.45, glass, [d.bodyW * 0.47, bodyY + d.bodyH * 0.36, -d.bodyLen * 0.5 + cabLen * 0.55]))
    group.add(box(0.12, d.bodyH * 0.34, cabLen * 0.45, glass, [-d.bodyW * 0.47, bodyY + d.bodyH * 0.36, -d.bodyLen * 0.5 + cabLen * 0.55]))
    // Exhaust stacks + fuel tank
    group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, d.bodyH * 1.5, 12), chrome))
    group.children.at(-1).position.set(d.bodyW * 0.5, bodyY + d.bodyH * 0.4, -d.bodyLen * 0.5 + cabLen + 0.1)
    group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.5, 16), chrome))
    group.children.at(-1).rotation.z = Math.PI / 2
    group.children.at(-1).position.set(0, wheelY + 0.28, -d.bodyLen * 0.5 + cabLen + 0.9)
    // Fifth wheel plate
    group.add(box(d.bodyW * 0.7, 0.12, 1.3, dark, [0, bodyY - d.bodyH * 0.35, d.bodyLen * 0.18]))
  } else if (vehicleType === 'bus') {
    group.add(box(d.bodyW * 0.97, d.bodyH * 0.5, d.bodyLen * 0.94, glass, [0, bodyY + d.bodyH * 0.3, 0]))
    group.add(box(d.bodyW * 0.99, d.bodyH * 0.12, d.bodyLen * 0.96, paint, [0, bodyY + d.bodyH * 0.52, 0]))
  } else {
    // Cabin / greenhouse
    const cabLen = d.cabLen
    group.add(box(d.bodyW * 0.85, d.bodyH * 0.62, cabLen, paint, [0, bodyY + d.bodyH * 0.52, -d.bodyLen * 0.08]))
    group.add(box(d.bodyW * 0.86, d.bodyH * 0.36, cabLen * 0.92, glass, [0, bodyY + d.bodyH * 0.56, -d.bodyLen * 0.08]))
    if (vehicleType === 'pickup') {
      // Bed
      group.add(box(d.bodyW * 0.94, d.bodyH * 0.42, d.bodyLen * 0.38, paint, [0, bodyY + d.bodyH * 0.2, d.bodyLen * 0.28]))
    }
  }

  // Wheels
  const wheelR = vehicleType === 'truck' || vehicleType === 'bus' ? 0.5 : 0.36
  const wheelGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.3, 18)
  wheelGeo.rotateZ(Math.PI / 2)
  const hubGeo = new THREE.CylinderGeometry(wheelR * 0.5, wheelR * 0.5, 0.32, 12)
  hubGeo.rotateZ(Math.PI / 2)
  const zs = d.wheels > 4
    ? [-d.bodyLen * 0.34, d.bodyLen * 0.16, d.bodyLen * 0.32]
    : [-d.bodyLen * 0.32, d.bodyLen * 0.32]
  zs.forEach((z) => {
    ;[d.bodyW * 0.46, -d.bodyW * 0.46].forEach((x) => {
      const w = new THREE.Mesh(wheelGeo, rubber); w.position.set(x, wheelY, z); group.add(w)
      const h = new THREE.Mesh(hubGeo, chrome); h.position.set(x, wheelY, z); group.add(h)
    })
  })

  // Lights
  const headMat = mat('#fff7d6', { emissive: new THREE.Color('#ffe066'), emissiveIntensity: 0.6 })
  const tailMat = mat('#ff4d4d', { emissive: new THREE.Color('#ff1a1a'), emissiveIntensity: 0.5 })
  const frontZ = -d.bodyLen * 0.5 + 0.04
  const backZ = d.bodyLen * 0.5 - 0.04
  ;[d.bodyW * 0.34, -d.bodyW * 0.34].forEach((x) => {
    group.add(box(0.42, 0.2, 0.08, headMat, [x, wheelY + d.bodyH * 0.2, frontZ]))
    group.add(box(0.4, 0.18, 0.08, tailMat, [x, wheelY + d.bodyH * 0.2, backZ]))
  })

  // Grille / bumper
  group.add(box(d.bodyW * 0.8, d.bodyH * 0.16, 0.12, chrome, [0, wheelY + d.bodyH * 0.04, frontZ]))

  return group
}

/** Export a vehicle group to a GLB ArrayBuffer. */
export function groupToGlb(group) {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter()
    exporter.parse(
      group,
      (result) => resolve(result),
      (err) => reject(err),
      { binary: true, onlyVisible: true }
    )
  })
}

/** Build + export in one call → { blob, arrayBuffer, size } */
export async function buildVehicleGlb({ vehicleType, color }) {
  const group = buildVehicleGroup({ vehicleType, color })
  const buffer = await groupToGlb(group)
  return { buffer, blob: new Blob([buffer], { type: 'model/gltf-binary' }), size: buffer.byteLength }
}
