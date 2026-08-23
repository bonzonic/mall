import { create } from 'zustand'

export const cellKey = (x: number, y: number, z: number) => `${x},${y},${z}`

export type BlockType = {
  id: string
  label: string
  color: string
  opacity?: number
  solid: boolean
}

export const BLOCK_TYPES: BlockType[] = [
  { id: 'floor', label: 'Floor', color: '#cfc7b8', solid: false },
  { id: 'wall', label: 'Wall', color: '#e6e1d7', solid: true },
  { id: 'glass', label: 'Glass', color: '#8fbccb', opacity: 0.4, solid: true },
  { id: 'planter', label: 'Planter', color: '#6f8f5f',  solid: true },
  { id: 'desk', label: 'Desk', color: '#9b7b52',  solid: true },
  { id: 'accent', label: 'Accent', color: '#c25a4a', solid: true },
]

export const BLOCK_BY_ID: Record<string, BlockType> = Object.fromEntries(
  BLOCK_TYPES.map((t) => [t.id, t]),
)

/** Inclusive cell bounds. Nothing can be built outside this box. */
export type Bounds = { x0: number; z0: number; x1: number; z1: number; height: number }

export type Zone = {
  id: string
  name: string
  bounds: Bounds
  blocks: Map<string, string>
}

/** A pad you stand on. Portals link two pads, and work in both directions. */
export type Pad = { zone: string; x: number; z: number }
export type Portal = { id: string; a: Pad; b: Pad }

// Every change to the world is one of these. `zone` is here from the start so
// that the multiplayer version can route an edit to the right room, and
// `by`/`at` so edits stay attributable and rewindable.
export type Edit =
  | { kind: 'place'; zone: string; x: number; y: number; z: number; block: string; by?: string; at?: number }
  | { kind: 'remove'; zone: string; x: number; y: number; z: number; by?: string; at?: number }

const HUB = 'mall'

function makeZone(id: string, name: string, bounds: Bounds): Zone {
  return { id, name, bounds, blocks: new Map<string, string>() }
}

export function inBounds(b: Bounds, x: number, y: number, z: number) {
  return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && y >= 0 && y < b.height
}

/* --------------------------------------------------------- collision */
// The walker is a small box in the XZ plane. It has no vertical movement, so
// its feet are always at y=0 and it occupies cell layers y=0 and y=1. Both
// matter: clicking bare ground places at y=0, but clicking a floor block's top
// face places at y=1, so walls built on floors live in the upper layer.

/** Half-width of the walker's body. A little wider than the capsule (0.22). */
export const WALKER_RADIUS = 0.3

/** Cell layers the body occupies. */
const BODY_CELLS = 2

export function isSolidAt(zone: Zone, x: number, y: number, z: number) {
  const id = zone.blocks.get(cellKey(x, y, z))
  if (id === undefined) return false
  return BLOCK_BY_ID[id]?.solid ?? true
}

/** Would the body standing at (x,z) overlap a solid cell? */
export function blocked(zone: Zone, x: number, z: number) {
  const x0 = Math.floor(x - WALKER_RADIUS)
  const x1 = Math.floor(x + WALKER_RADIUS)
  const z0 = Math.floor(z - WALKER_RADIUS)
  const z1 = Math.floor(z + WALKER_RADIUS)

  for (let y = 0; y < BODY_CELLS; y++)
    for (let cx = x0; cx <= x1; cx++)
      for (let cz = z0; cz <= z1; cz++)
        if (isSolidAt(zone, cx, y, cz)) return true

  return false
}

/**
 * Move (dx,dz) from (x,z), one axis at a time. Testing the axes separately is
 * what lets you slide along a wall instead of stopping dead against it.
 */
export function slide(zone: Zone, x: number, z: number, dx: number, dz: number) {
  let nx = x
  let nz = z
  if (!blocked(zone, x + dx, z)) nx = x + dx
  if (!blocked(zone, nx, z + dz)) nz = z + dz
  return { x: nx, z: nz }
}

export interface WorldState {
  zones: Record<string, Zone>
  portals: Portal[]
  current: string

  selected: string
  viewHeight: number
  turn: number
  /** Set when the walker teleports, so the camera and body can snap. */
  spawn: { x: number; z: number } | null

  select: (id: string) => void
  setViewHeight: (y: number) => void
  rotate: (dir: number) => void

  applyEdit: (edit: Edit) => void
  addRoom: (name: string) => void
  goTo: (zone: string, x: number, z: number) => void
  clearSpawn: () => void

  save: () => void
  load: () => void
  clearZone: () => void
}

export const useWorld = create<WorldState>()((set, get) => ({
  zones: {
    [HUB]: makeZone(HUB, 'Mall', { x0: -14, z0: -14, x1: 14, z1: 14, height: 8 }),
    office: makeZone('office', 'My office', { x0: 0, z0: 0, x1: 9, z1: 7, height: 4 }),
  },
  portals: [
    { id: 'p-office', a: { zone: HUB, x: 0, z: 0 }, b: { zone: 'office', x: 4, z: 0 } },
  ],
  current: HUB,

  selected: BLOCK_TYPES[0].id,
  viewHeight: 6,
  turn: 0,
  spawn: null,

  select: (id) => set({ selected: id }),
  setViewHeight: (y) => set({ viewHeight: Math.max(0, Math.min(12, y)) }),
  rotate: (dir) => set({ turn: (get().turn + dir + 4) % 4 }),

  // The single chokepoint. The bounds check you write here is exactly the
  // check a server would run later to keep one contributor inside their plot.
  applyEdit: (edit) => {
    const zone = get().zones[edit.zone]
    if (!zone) return
    if (!inBounds(zone.bounds, edit.x, edit.y, edit.z)) return

    const key = cellKey(edit.x, edit.y, edit.z)
    // A held drag re-fires on the same cell dozens of times a second. Return
    // before the Map copy when the edit would change nothing.
    const noop = edit.kind === 'place'
      ? zone.blocks.get(key) === edit.block
      : !zone.blocks.has(key)
    if (noop) return

    const blocks = new Map(zone.blocks)
    if (edit.kind === 'place') blocks.set(key, edit.block)
    else blocks.delete(key)

    set({ zones: { ...get().zones, [zone.id]: { ...zone, blocks } } })
  },

  addRoom: (name) => {
    const { zones, portals } = get()
    const id = `room-${Date.now().toString(36)}`
    const n = portals.length
    set({
      zones: {
        ...zones,
        [id]: makeZone(id, name, { x0: 0, z0: 0, x1: 9, z1: 7, height: 4 }),
      },
      portals: [
        ...portals,
        { id: `p-${id}`, a: { zone: HUB, x: n * 3, z: 0 }, b: { zone: id, x: 4, z: 0 } },
      ],
    })
  },

  goTo: (zone, x, z) => set({ current: zone, spawn: { x, z } }),
  clearSpawn: () => set({ spawn: null }),

  save: () => {
    const { zones, portals } = get()
    const flat = Object.fromEntries(
      Object.entries(zones).map(([id, z]) => [id, { ...z, blocks: [...z.blocks] }]),
    )
    localStorage.setItem('mall', JSON.stringify({ zones: flat, portals }))
  },

  load: () => {
    const raw = localStorage.getItem('mall')
    if (!raw) return
    const parsed = JSON.parse(raw) as {
      zones: Record<string, Omit<Zone, 'blocks'> & { blocks: [string, string][] }>
      portals: Portal[]
    }
    const zones = Object.fromEntries(
      Object.entries(parsed.zones).map(([id, z]) => [id, { ...z, blocks: new Map(z.blocks) }]),
    )
    set({ zones, portals: parsed.portals })
  },

  clearZone: () => {
    const zone = get().zones[get().current]
    set({ zones: { ...get().zones, [zone.id]: { ...zone, blocks: new Map() } } })
  },
}))