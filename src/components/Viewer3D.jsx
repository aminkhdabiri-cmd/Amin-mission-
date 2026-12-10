import React, { Suspense, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, useGLTF, Html } from '@react-three/drei'
import * as THREE from 'three'

// Procedural low-poly truck built from primitives — used in Mock mode and as
// the default interior-template preview. Looks clean, game-ready-ish, and
// needs zero external assets.
function ProceduralTruck({ color, wireframe }) {
  const g = useRef()
  useFrame((_, dt) => { if (g.current) g.current.rotation.y += dt * 0.15 })
  const mat = { color, roughness: 0.35, metalness: 0.25, wireframe }
  const dark = { color: '#111827', roughness: 0.8, metalness: 0.1, wireframe }
  const glass = { color: '#7dd3fc', roughness: 0.1, metalness: 0.6, wireframe }

  const wheel = (x, z) => (
    <mesh key={`${x}-${z}`} position={[x, 0.42, z]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.42, 0.42, 0.3, 24]} />
      <meshStandardMaterial {...dark} />
    </mesh>
  )

  return (
    <group ref={g} position={[0, 0, 0]}>
      {/* chassis */}
      <mesh position={[0, 0.55, 0]}><boxGeometry args={[1.1, 0.22, 5.2]} /><meshStandardMaterial {...dark} /></mesh>
      {/* cab */}
      <mesh position={[0, 1.35, -1.55]}><boxGeometry args={[1.05, 1.5, 1.5]} /><meshStandardMaterial {...mat} /></mesh>
      {/* hood */}
      <mesh position={[0, 1.0, -2.45]}><boxGeometry args={[0.95, 0.75, 0.55]} /><meshStandardMaterial {...mat} /></mesh>
      {/* windshield */}
      <mesh position={[0, 1.72, -2.28]} rotation={[-0.18, 0, 0]}><boxGeometry args={[0.9, 0.55, 0.04]} /><meshStandardMaterial {...glass} /></mesh>
      {/* side windows */}
      {[-0.54, 0.54].map((x) => (
        <mesh key={x} position={[x, 1.7, -1.55]}><boxGeometry args={[0.03, 0.5, 1.1]} /><meshStandardMaterial {...glass} /></mesh>
      ))}
      {/* roof lights */}
      {[-0.35, 0, 0.35].map((x) => (
        <mesh key={x} position={[x, 2.14, -2.05]}><sphereGeometry args={[0.07, 12, 12]} /><meshStandardMaterial color="#fde68a" emissive="#f59e0b" emissiveIntensity={0.9} /></mesh>
      ))}
      {/* headlights */}
      {[-0.36, 0.36].map((x) => (
        <mesh key={x} position={[x, 0.95, -2.74]}><boxGeometry args={[0.2, 0.16, 0.04]} /><meshStandardMaterial color="#fef9c3" emissive="#facc15" emissiveIntensity={0.7} /></mesh>
      ))}
      {/* exhaust stacks */}
      {[-0.62, 0.62].map((x) => (
        <mesh key={x} position={[x, 1.5, -0.85]}><cylinderGeometry args={[0.06, 0.06, 1.4, 10]} /><meshStandardMaterial color="#9ca3af" metalness={0.85} roughness={0.3} wireframe={wireframe} /></mesh>
      ))}
      {/* cargo box / trailer */}
      <mesh position={[0, 1.55, 1.15]}><boxGeometry args={[1.25, 1.9, 2.9]} /><meshStandardMaterial {...mat} /></mesh>
      <mesh position={[0, 1.55, 2.62]}><boxGeometry args={[1.27, 1.92, 0.05]} /><meshStandardMaterial color="#e5e7eb" roughness={0.5} wireframe={wireframe} /></mesh>
      {/* fuel tank */}
      <mesh position={[0.62, 0.62, -0.7]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.2, 0.2, 0.9, 14]} /><meshStandardMaterial color="#d1d5db" metalness={0.7} roughness={0.35} wireframe={wireframe} /></mesh>
      {/* wheels */}
      {wheel(-0.58, -2.1), wheel(0.58, -2.1), wheel(-0.58, 0.9), wheel(0.58, 0.9), wheel(-0.58, 1.7), wheel(0.58, 1.7)}
      {/* ground shadow disc */}
      <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[3.4, 40]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.35} />
      </mesh>
    </group>
  )
}

// Procedural car / van / bus / pickup from primitives (Mock mode preview).
function ProceduralCar({ color, wireframe, vehicleType }) {
  const g = useRef()
  useFrame((_, dt) => { if (g.current) g.current.rotation.y += dt * 0.15 })
  const mat = { color, roughness: 0.35, metalness: 0.25, wireframe }
  const dark = { color: '#111827', roughness: 0.8, metalness: 0.1, wireframe }
  const glass = { color: '#7dd3fc', roughness: 0.1, metalness: 0.6, wireframe }
  const isBus = vehicleType === 'bus'
  const isVan = vehicleType === 'van'
  const len = isBus ? 5.4 : isVan ? 4.4 : 3.9
  const h = isBus ? 1.9 : isVan ? 1.5 : 0.95
  const wheel = (x, z) => (
    <mesh key={`${x}-${z}`} position={[x, 0.34, z]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.34, 0.34, 0.24, 20]} />
      <meshStandardMaterial {...dark} />
    </mesh>
  )
  return (
    <group ref={g}>
      <mesh position={[0, 0.5, 0]}><boxGeometry args={[1.05, 0.18, len]} /><meshStandardMaterial {...dark} /></mesh>
      <mesh position={[0, h / 2 + 0.35, 0]}><boxGeometry args={[1.15, h, len]} /><meshStandardMaterial {...mat} /></mesh>
      {/* cabin / windows */}
      {!isBus && !isVan && (
        <mesh position={[0, h + 0.28, -0.15]}><boxGeometry args={[1.0, 0.55, len * 0.45]} /><meshStandardMaterial {...glass} /></mesh>
      )}
      {(isBus || isVan) && (
        <mesh position={[0, h + 0.1, 0]}><boxGeometry args={[1.17, 0.5, len * 0.92]} /><meshStandardMaterial {...glass} /></mesh>
      )}
      {/* headlights + taillights */}
      {[-0.38, 0.38].map((x) => (
        <mesh key={'h' + x} position={[x, 0.72, -len / 2 - 0.02]}><boxGeometry args={[0.22, 0.14, 0.04]} /><meshStandardMaterial color="#fef9c3" emissive="#facc15" emissiveIntensity={0.7} /></mesh>
      ))}
      {[-0.38, 0.38].map((x) => (
        <mesh key={'t' + x} position={[x, 0.72, len / 2 + 0.02]}><boxGeometry args={[0.22, 0.14, 0.04]} /><meshStandardMaterial color="#fca5a5" emissive="#ef4444" emissiveIntensity={0.6} /></mesh>
      ))}
      {wheel(-0.56, -len / 2 + 0.85), wheel(0.56, -len / 2 + 0.85), wheel(-0.56, len / 2 - 0.85), wheel(0.56, len / 2 - 0.85)}
      <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[3.2, 40]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.35} />
      </mesh>
    </group>
  )
}

function LoadedModel({ url }) {
  const { scene } = useGLTF(url)
  const g = useRef()
  useFrame((_, dt) => { if (g.current) g.current.rotation.y += dt * 0.15 })
  // center + scale roughly
  const box = new THREE.Box3().setFromObject(scene)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const s = 5 / Math.max(size.x, size.y, size.z, 0.001)
  return (
    <group ref={g} scale={s} position={[-center.x * s, -box.min.y * s, -center.z * s]}>
      <primitive object={scene} />
    </group>
  )
}

export default function Viewer3D({ modelUrl, color, wireframe, autoRotate, vehicleType = 'truck' }) {
  return (
    <div className="relative h-[420px] w-full overflow-hidden rounded-2xl">
      <Canvas camera={{ position: [5.2, 3.2, 5.2], fov: 42 }} dpr={[1, 2]}>
        <ambientLight intensity={0.55} />
        <directionalLight position={[6, 8, 4]} intensity={1.4} />
        <directionalLight position={[-6, 4, -6]} intensity={0.5} color="#818cf8" />
        <pointLight position={[0, 3, 0]} intensity={0.4} color="#06b6d4" />
        <Suspense fallback={<Html center><div className="text-sm text-slate-300">Loading model…</div></Html>}>
          {modelUrl ? <LoadedModel url={modelUrl} /> : vehicleType === 'truck'
            ? <ProceduralTruck color={color} wireframe={wireframe} />
            : <ProceduralCar color={color} wireframe={wireframe} vehicleType={vehicleType} />}
        </Suspense>
        <OrbitControls makeDefault autoRotate={autoRotate} autoRotateSpeed={1.2} enableDamping />
        <gridHelper args={[12, 12, '#334155', '#1e293b']} position={[0, -0.03, 0]} />
      </Canvas>
      <div className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/40 px-3 py-1 text-[11px] font-medium text-slate-200 backdrop-blur">
        {modelUrl ? 'AI model (GLB)' : 'Procedural preview — Mock mode'} · drag to orbit · scroll to zoom
      </div>
    </div>
  )
}
