import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import type { Component, Part, Rot } from './components'
import { footprint } from './store'

/*
 * Module-scope caches, deliberately never cleared.
 *
 * A chair is eight parts. Two hundred chairs built the obvious way is sixteen
 * hundred BoxGeometry allocations and as many materials, all of them duplicates
 * of about a dozen distinct shapes. Keying on the shape collapses that back to
 * one of each, for the whole catalog, for the lifetime of the page.
 */
const geoCache = new Map<string, THREE.BufferGeometry>()
const matCache = new Map<string, THREE.Material>()

function geometryFor(p: Part) {
  const key = `${p.shape}|${p.size.join(',')}`
  const hit = geoCache.get(key)
  if (hit) return hit

  const [w, h, d] = p.size
  let g: THREE.BufferGeometry

  if (p.shape === 'box') {
    g = new THREE.BoxGeometry(w, h, d)
  } else if (p.shape === 'cylinder') {
    // Parts are authored by diameter, not radius, so the "is it inside the
    // footprint?" check is the same for every shape. Squash z for an oval.
    g = new THREE.CylinderGeometry(w / 2, w / 2, h, 16)
    if (d !== w) g.scale(1, 1, d / w)
  } else {
    g = new THREE.SphereGeometry(0.5, 16, 12)
    g.scale(w, h, d)
  }

  geoCache.set(key, g)
  return g
}

function materialFor(p: Part) {
  const key = `${p.color}|${p.opacity ?? 1}`
  const hit = matCache.get(key)
  if (hit) return hit

  const m = new THREE.MeshLambertMaterial({
    color: p.color,
    transparent: p.opacity !== undefined,
    opacity: p.opacity ?? 1,
  })
  matCache.set(key, m)
  return m
}

type Props = {
  comp: Component
  rot: Rot
  x: number
  y: number
  z: number
  /** Overrides every part's material. Used by the ghost preview. */
  material?: THREE.Material
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void
  onPointerMove?: (e: ThreeEvent<PointerEvent>) => void
  raycast?: THREE.Object3D['raycast']
}

/**
 * One placed component.
 *
 * The rotation works because a w x d rectangle turned a quarter-turn about its
 * own centre is a d x w rectangle centred on the same point. So: put the group
 * at the footprint centre, offset the parts by half the UNROTATED size, and
 * every orientation lands in exactly the cells `cellsFor` claims. No per-
 * rotation anchor correction, which is where the off-by-ones would live.
 */
export function Piece({ comp, rot, x, y, z, material, ...rest }: Props) {
  const [W, , D] = footprint(comp, rot)
  const [w, , d] = comp.size

  return (
    <group position={[x + W / 2, y, z + D / 2]} rotation={[0, (rot * Math.PI) / 2, 0]}>
      {comp.parts.map((p, i) => (
        <mesh
          key={i}
          position={[p.pos[0] - w / 2, p.pos[1], p.pos[2] - d / 2]}
          geometry={geometryFor(p)}
          material={material ?? materialFor(p)}
          castShadow={!material}
          receiveShadow={!material}
          {...rest}
        />
      ))}
    </group>
  )
}

