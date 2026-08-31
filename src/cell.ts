import type { Component, Rot } from './components'

/**
 * Cell geometry, in its own module so that sync/editBuffer can use it without
 * importing the store — store imports sync for queueEdit, and a cycle through a
 * module that builds the zustand store at import time is not worth the risk.
 *
 * All three are re-exported from ./store, so existing imports keep working.
 */
export const cellKey = (x: number, y: number, z: number) => `${x},${y},${z}`

/**
 * Footprint dimensions after rotation. Odd quarter-turns swap width and depth;
 * height never changes.
 */
export function footprint(c: Component, rot: Rot): [number, number, number] {
  const [w, h, d] = c.size
  return rot % 2 === 0 ? [w, h, d] : [d, h, w]
}

/**
 * Every cell a component would cover if anchored at (x,y,z).
 *
 * This is what the database needs to reject overlaps: the primary key on
 * `pieces` guards the ANCHOR cell, so two pieces at different anchors that
 * overlap are two perfectly valid rows. Shipping the covered cells lets
 * `piece_cells` refuse the second one.
 */
export function coveredCells(c: Component, rot: Rot, x: number, y: number, z: number) {
  const [W, H, D] = footprint(c, rot)
  const out: { x: number; y: number; z: number }[] = []
  for (let dy = 0; dy < H; dy++)
    for (let dx = 0; dx < W; dx++)
      for (let dz = 0; dz < D; dz++) out.push({ x: x + dx, y: y + dy, z: z + dz })
  return out
}

/** The same cells, as keys. */
export function cellsFor(c: Component, rot: Rot, x: number, y: number, z: number): string[] {
  return coveredCells(c, rot, x, y, z).map((k) => cellKey(k.x, k.y, k.z))
}

/* ------------------------------------------------------------------ chunks */

/** Cells per chunk edge. Must match `floor(x / 16.0)` in 001_world.sql. */
export const CHUNK = 16

/**
 * Which chunk a cell coordinate falls in.
 *
 * `Math.floor`, never `Math.trunc` or `| 0`. Truncation rounds toward zero, so
 * -1 would land in chunk 0 alongside +15 — a double-width chunk straddling the
 * origin. The hub spans x = -14..14, so that bug would be live immediately, and
 * it only misbehaves on the negative side.
 *
 * This must agree exactly with the generated column in Postgres. If the two
 * disagree, a piece lands in a chunk the client never subscribed to and its
 * edit silently never arrives.
 */
export const chunkOf = (n: number) => Math.floor(n / CHUNK)

export const chunkKey = (cx: number, cz: number) => `${cx},${cz}`

/** The square of chunks within `radius` of a position, the walker's included. */
export function chunksInRange(x: number, z: number, radius: number) {
  const cx0 = chunkOf(x)
  const cz0 = chunkOf(z)
  const out: { cx: number; cz: number }[] = []
  for (let cx = cx0 - radius; cx <= cx0 + radius; cx++)
    for (let cz = cz0 - radius; cz <= cz0 + radius; cz++) out.push({ cx, cz })
  return out
}
