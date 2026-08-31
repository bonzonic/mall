import { create } from 'zustand'
import { CHUNK, cellKey, cellsFor, chunkOf, chunksInRange, footprint } from './cell'
import { COMPONENT_BY_ID, QUICK_PICKS } from './components'
import type { Component, Rot } from './components'
import { ensureSession, syncEnabled } from './supabase'
import {
  flushEdits,
  installFlushHooks,
  loadChunkRange,
  queueEdit,
  setDesyncHandler,
  subscribeChunks,
  unsubscribeAll,
} from './sync'

/**
 * Chunks loaded either side of the walker. Two matters: the walker re-evaluates
 * on every chunk crossing, so the nearest unloaded cell is always at least one
 * whole chunk (16 units) away. That margin is what lets us render everything we
 * load — `blocked()` reads the in-memory occupancy map, and if loaded space
 * ended where rendered space did, the walker would stroll through walls that
 * exist in the database.
 */
const LOAD_RADIUS = 2

/**
 * Which chunk the walker was last seen in. Module scope rather than store
 * state: it changes constantly as you walk and nothing should re-render for it.
 */
let interest: { zone: string; cx: number; cz: number } | null = null

export { cellKey, cellsFor, footprint }

/**
 * Every zone is this many courses tall, ground level through y = HEIGHT - 1.
 * `inBounds` tests `y < height`, so this is the count, not the top index.
 */
export const HEIGHT = 5

/** A transient message in the bottom-right corner. */
export type Notice = { id: number; text: string }

let noticeSeq = 0

/** Inclusive cell bounds. Nothing can be built outside this box. */
export type Bounds = { x0: number; z0: number; x1: number; z1: number; height: number }

/** One placed piece. Stored against its ANCHOR cell — the minimum corner. */
export type Placed = { id: string; rot: Rot }

export type Zone = {
  id: string
  name: string
  bounds: Bounds
  /** anchorKey -> what sits there. One entry per piece, not per cell. */
  blocks: Map<string, Placed>
  /**
   * Every covered cellKey -> the anchorKey owning it. Derived from `blocks` and
   * kept in step by `applyEdit`, never serialized.
   *
   * It earns its place twice: collision needs an O(1) "what is in this cell?"
   * from inside useFrame, and right-clicking the far corner of a 3x2 table has
   * to find the anchor so the whole table goes.
   */
  occupancy: Map<string, string>
}

/** A pad you stand on. Portals link two pads, and work in both directions. */
export type Pad = { zone: string; x: number; z: number }
export type Portal = { id: string; a: Pad; b: Pad }

// Every change to the world is one of these. `zone` is here from the start so
// that the multiplayer version can route an edit to the right room, and
// `by`/`at` so edits stay attributable and rewindable.
export type Edit =
  | {
      kind: 'place'
      zone: string
      x: number
      y: number
      z: number
      component: string
      rot: Rot
      by?: string
      at?: number
    }
  | { kind: 'remove'; zone: string; x: number; y: number; z: number; by?: string; at?: number }

const HUB = 'mall'

function makeZone(id: string, name: string, bounds: Bounds): Zone {
  return { id, name, bounds, blocks: new Map(), occupancy: new Map() }
}

export function inBounds(b: Bounds, x: number, y: number, z: number) {
  return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && y >= 0 && y < b.height
}

/* -------------------------------------------------------- footprints */

/* footprint and cellsFor moved to ./cell — sync.ts needs them and cannot import
 * this module. Re-exported above so existing imports are unaffected. */

/** Rebuild `occupancy` from `blocks`. For load and resize, not for edits. */
export function reindex(zone: Zone) {
  zone.occupancy = new Map()
  for (const [anchor, placed] of zone.blocks) {
    const comp = COMPONENT_BY_ID[placed.id]
    if (!comp) continue
    const [x, y, z] = anchor.split(',').map(Number)
    for (const k of cellsFor(comp, placed.rot, x, y, z)) zone.occupancy.set(k, anchor)
  }
}

export type PlaceCheck = { ok: true } | { ok: false; reason: string }

/**
 * The single placement predicate. The ghost preview and `applyEdit` both call
 * this, so a green preview and an accepted edit cannot drift apart — the
 * classic bug when two copies of the same rule live in two files.
 */
export function canPlace(
  zone: Zone,
  comp: Component,
  rot: Rot,
  x: number,
  y: number,
  z: number,
  walker?: { x: number; z: number },
): PlaceCheck {
  const anchor = cellKey(x, y, z)

  for (const k of cellsFor(comp, rot, x, y, z)) {
    const [cx, cy, cz] = k.split(',').map(Number)

    if (!inBounds(zone.bounds, cx, cy, cz)) {
      return {
        ok: false,
        reason:
          cy >= zone.bounds.height
            ? `Can only build ${zone.bounds.height} blocks high`
            : 'That does not fit inside the room',
      }
    }

    // Occupied is fine only if it is this very piece being re-placed.
    const owner = zone.occupancy.get(k)
    if (owner !== undefined && owner !== anchor) {
      return { ok: false, reason: 'Something is already there' }
    }

    // Never let you wall yourself in. A solid cell where the body stands leaves
    // `slide` no free axis, so the walker could never get out again.
    if (comp.solid && walker && bodyInCell(walker.x, walker.z, cx, cy, cz)) {
      return { ok: false, reason: 'Cannot build where you are standing' }
    }
  }

  return { ok: true }
}

/* --------------------------------------------------------- collision */
// The walker is a small box in the XZ plane. It has no vertical movement, so
// its feet are always at y=0 and it occupies cell layers y=0 and y=1. Both
// matter: clicking bare ground places at y=0, but clicking a block's top face
// places at y=1, so anything stacked one high still stops you.

/** Half-width of the walker's body. A little wider than the capsule (0.22). */
export const WALKER_RADIUS = 0.3

/** Cell layers the body occupies. */
const BODY_CELLS = 2

export function isSolidAt(zone: Zone, x: number, y: number, z: number) {
  const anchor = zone.occupancy.get(cellKey(x, y, z))
  if (anchor === undefined) return false
  const placed = zone.blocks.get(anchor)
  if (!placed) return false
  return COMPONENT_BY_ID[placed.id]?.solid ?? true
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
 * Does the walker's body at (x,z) sit inside cell (cx,cy,cz)? Deliberately the
 * same footprint `blocked` uses, so a cell this reports is exactly a cell that
 * would trap the walker if something solid were placed there.
 */
export function bodyInCell(x: number, z: number, cx: number, cy: number, cz: number) {
  if (cy < 0 || cy >= BODY_CELLS) return false
  return (
    cx >= Math.floor(x - WALKER_RADIUS) &&
    cx <= Math.floor(x + WALKER_RADIUS) &&
    cz >= Math.floor(z - WALKER_RADIUS) &&
    cz <= Math.floor(z + WALKER_RADIUS)
  )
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

/* ------------------------------------------------------------- store */

const SAVE_KEY = 'mall'
const SAVE_VERSION = 2

export interface WorldState {
  zones: Record<string, Zone>
  portals: Portal[]
  current: string

  /** Component id in hand. */
  selected: string
  /** Orientation the next placement will use. */
  heldRot: Rot
  catalogOpen: boolean
  /**
   * Camera yaw in 90° steps, deliberately NOT wrapped to 0-3. The camera eases
   * toward `turn * 90°`, and a wrapped value would read as a backwards 270°
   * sweep on the 3 -> 0 step. Only ever used as an angle, never as an index.
   */
  turn: number
  /** 'build' paints on click; 'hand' drags the view instead. */
  mode: 'build' | 'hand'
  /**
   * Orthographic zoom, roughly pixels per world unit. Lives here rather than on
   * the camera so the HUD can show it and the culling can key off it.
   */
  zoom: number
  /** Transient bottom-right messages, oldest first. */
  notices: Notice[]
  /**
   * Cell the next click would fill. Lives in the store rather than in `Scene`
   * so that only the ghost re-renders when it changes — from `Scene` it would
   * drag every placed piece through reconciliation on each pointer move.
   */
  hover: { x: number; y: number; z: number } | null
  /** Set when the walker teleports, so the camera and body can snap. */
  spawn: { x: number; z: number } | null

  select: (id: string) => void
  rotateHeld: () => void
  setCatalog: (open: boolean) => void
  setHover: (cell: { x: number; y: number; z: number } | null) => void
  rotate: (dir: number) => void
  setMode: (m: 'build' | 'hand') => void
  setZoom: (z: number) => void
  notify: (text: string) => void
  dismiss: (id: number) => void
  /** Resize the current zone's footprint. False if it would orphan pieces. */
  resizeZone: (width: number, depth: number) => boolean

  /**
   * The one way the world changes. Pass `{ sync: false }` for edits that arrived
   * from another client, or the two browsers echo each other forever.
   */
  applyEdit: (edit: Edit, opts?: { sync?: boolean }) => void
  addRoom: (name: string) => void
  goTo: (zone: string, x: number, z: number) => void
  clearSpawn: () => void

  /** Sign in, load what is nearby, start listening. Call once on mount. */
  connect: () => Promise<void>
  /** Switch zones: drop every chunk channel and load around (x, z). */
  enterZone: (zoneId: string, x: number, z: number) => Promise<void>
  /**
   * The walker's position, every frame. Cheap unless it crossed a chunk
   * boundary, in which case the loaded set and the subscriptions both move.
   */
  observe: (x: number, z: number) => void
  /** Re-read the chunks currently in range, discarding local state for them. */
  refresh: () => Promise<void>

  save: () => void
  load: () => void
  clearZone: () => void
}

export const useWorld = create<WorldState>()((set, get) => ({
  zones: {
    [HUB]: makeZone(HUB, 'Mall', { x0: -14, z0: -14, x1: 14, z1: 14, height: HEIGHT }),
    office: makeZone('office', 'My office', { x0: 0, z0: 0, x1: 9, z1: 7, height: HEIGHT }),
  },
  portals: [
    { id: 'p-office', a: { zone: HUB, x: 0, z: 0 }, b: { zone: 'office', x: 4, z: 0 } },
  ],
  current: HUB,

  selected: QUICK_PICKS[0].id,
  heldRot: 0,
  catalogOpen: false,
  turn: 0,
  mode: 'build',
  zoom: 38,
  notices: [],
  hover: null,
  spawn: null,

  select: (id) => set({ selected: id }),
  rotateHeld: () => set({ heldRot: ((get().heldRot + 1) % 4) as Rot }),
  setCatalog: (open) => set({ catalogOpen: open }),

  // Pointer moves fire far faster than the cell under them changes. Bail on an
  // unchanged cell so the ghost is not re-rendered sixty times a second while
  // the cursor wanders around inside one square.
  setHover: (cell) => {
    const h = get().hover
    if (h === cell) return
    if (h && cell && h.x === cell.x && h.y === cell.y && h.z === cell.z) return
    set({ hover: cell })
  },
  rotate: (dir) => set({ turn: get().turn + dir }),
  setMode: (m) => set({ mode: m }),
  setZoom: (z) => set({ zoom: Math.max(12, Math.min(140, z)) }),

  // Repeats are dropped rather than stacked. A held drag against the height cap
  // calls this dozens of times a second, and re-arming a timestamp here would
  // re-render on every one of those frames.
  notify: (text) => {
    const { notices } = get()
    if (notices.some((n) => n.text === text)) return
    set({ notices: [...notices, { id: ++noticeSeq, text }] })
  },
  dismiss: (id) => set({ notices: get().notices.filter((n) => n.id !== id) }),

  resizeZone: (width, depth) => {
    const { zones, current, notify } = get()
    const zone = zones[current]
    const w = Math.max(2, Math.min(60, Math.round(width) || 0))
    const d = Math.max(2, Math.min(60, Math.round(depth) || 0))

    // The origin corner stays put; the far edge is the one that moves.
    const bounds = { ...zone.bounds, x1: zone.bounds.x0 + w - 1, z1: zone.bounds.z0 + d - 1 }

    // Refuse rather than delete. Shrinking past existing pieces would destroy
    // work silently and there is no undo yet. Walk `occupancy`, not `blocks`:
    // a table anchored inside the new bounds can still overhang them.
    let outside = 0
    for (const key of zone.occupancy.keys()) {
      const [x, y, z] = key.split(',').map(Number)
      if (!inBounds(bounds, x, y, z)) outside++
    }
    if (outside > 0) {
      notify(`${outside} cell${outside === 1 ? '' : 's'} would fall outside — clear them first`)
      return false
    }

    set({ zones: { ...zones, [zone.id]: { ...zone, bounds } } })
    return true
  },

  // The single chokepoint. The checks here are exactly the checks a server
  // would run later to keep one contributor inside their plot.
  applyEdit: (edit, opts) => {
    const zone = get().zones[edit.zone]
    if (!zone) return

    const blocks = new Map(zone.blocks)
    const occupancy = new Map(zone.occupancy)

    // The edit as it will go on the wire. Always addressed to the ANCHOR cell:
    // the server has no occupancy map, so it cannot resolve a clicked cell to
    // the piece that owns it. A remove sent with the clicked cell would delete
    // nothing.
    let wire = edit

    if (edit.kind === 'remove') {
      // Resolve the clicked cell to its owner first, so clicking the far corner
      // of a conference table removes the table rather than nothing.
      const anchor = occupancy.get(cellKey(edit.x, edit.y, edit.z))
      if (anchor === undefined) return
      const placed = blocks.get(anchor)
      if (!placed) return

      const comp = COMPONENT_BY_ID[placed.id]
      const [ax, ay, az] = anchor.split(',').map(Number)
      if (comp) for (const k of cellsFor(comp, placed.rot, ax, ay, az)) occupancy.delete(k)
      blocks.delete(anchor)

      wire = { ...edit, x: ax, y: ay, z: az }
    } else {
      const comp = COMPONENT_BY_ID[edit.component]
      if (!comp) return
      if (!canPlace(zone, comp, edit.rot, edit.x, edit.y, edit.z).ok) return

      const anchor = cellKey(edit.x, edit.y, edit.z)
      // A held drag re-fires on the same cell dozens of times a second. Return
      // before the Map copies when the edit would change nothing.
      const was = blocks.get(anchor)
      if (was && was.id === edit.component && was.rot === edit.rot) return

      // Re-placing over itself: clear the old cells before claiming new ones,
      // or a rotation would leave stale occupancy behind.
      if (was) {
        const old = COMPONENT_BY_ID[was.id]
        if (old) for (const k of cellsFor(old, was.rot, edit.x, edit.y, edit.z)) occupancy.delete(k)
      }

      blocks.set(anchor, { id: edit.component, rot: edit.rot })
      for (const k of cellsFor(comp, edit.rot, edit.x, edit.y, edit.z)) occupancy.set(k, anchor)
    }

    set({ zones: { ...get().zones, [zone.id]: { ...zone, blocks, occupancy } } })

    // Local state first, then the network. Your own pieces appear instantly;
    // the 5s buffer only delays when other people see them. Rejected edits
    // returned above, so nothing invalid is ever queued.
    if (opts?.sync !== false) queueEdit(wire)
  },

  addRoom: (name) => {
    const { zones, portals } = get()
    const id = `room-${Date.now().toString(36)}`
    const n = portals.length
    set({
      zones: {
        ...zones,
        [id]: makeZone(id, name, { x0: 0, z0: 0, x1: 9, z1: 7, height: HEIGHT }),
      },
      portals: [
        ...portals,
        { id: `p-${id}`, a: { zone: HUB, x: n * 3, z: 0 }, b: { zone: id, x: 4, z: 0 } },
      ],
    })
  },

  goTo: (zone, x, z) => {
    // The buffer is zone-scoped, so anything still pending belongs to the zone
    // we are leaving. Flush before switching or it broadcasts on the wrong
    // channel.
    flushEdits()
    set({ current: zone, spawn: { x, z } })
    void get().enterZone(zone, x, z)
  },

  connect: async () => {
    if (!syncEnabled()) return
    await ensureSession()
    installFlushHooks()
    // The server refuses edits that would overlap an existing piece. When that
    // happens our optimistic local state is wrong, so re-read what is loaded.
    setDesyncHandler(() => void get().refresh())
    // (0,0) is a guess; `observe` corrects it on the walker's first frame.
    await get().enterZone(get().current, 0, 0)
  },

  enterZone: async (zoneId, x, z) => {
    if (!syncEnabled()) return
    // `observe` keys off `current`, which goTo sets before calling us. Guard
    // rather than silently loading a different zone than the caller asked for.
    if (get().current !== zoneId) return

    // Channels are per chunk of a specific zone, so none of them survive a move.
    unsubscribeAll()
    interest = null
    get().observe(x, z)
  },

  /**
   * Called every frame with the walker's position. Three comparisons and a
   * return in the common case — only crossing a chunk boundary does any work.
   */
  observe: (x, z) => {
    if (!syncEnabled()) return

    const zone = get().current
    const cx = chunkOf(x)
    const cz = chunkOf(z)
    if (interest && interest.zone === zone && interest.cx === cx && interest.cz === cz) return

    interest = { zone, cx, cz }
    void get().refresh()
  },

  refresh: async () => {
    if (!interest) return
    const { zone: zoneId, cx, cz } = interest
    const r = LOAD_RADIUS

    const blocks = await loadChunkRange(zoneId, cx - r, cx + r, cz - r, cz + r)
    const zone = get().zones[zoneId]
    if (!zone) return

    // occupancy is derived and never stored, so rebuild it from the anchors.
    const next: Zone = { ...zone, blocks, occupancy: new Map() }
    reindex(next)
    set({ zones: { ...get().zones, [zoneId]: next } })

    // chunksInRange wants cell coordinates; any cell inside the chunk will do.
    subscribeChunks(zoneId, chunksInRange(cx * CHUNK, cz * CHUNK, r), {
      // sync: false — these came FROM the network. Re-queueing them would have
      // two browsers echo each other forever.
      onEdits: (edits) => {
        for (const e of edits) get().applyEdit(e, { sync: false })
      },
      onReload: () => void get().refresh(),
    })
  },
  clearSpawn: () => set({ spawn: null }),

  save: () => {
    if (syncEnabled()) {
      // Postgres is the store now, and `blocks` holds only the chunks currently
      // loaded around the walker. Writing that to localStorage would overwrite a
      // complete local save with a partial world.
      get().notify('Syncing automatically — local save is off')
      return
    }

    const { zones, portals } = get()
    // occupancy is derived, so it is never written. reindex rebuilds it.
    const flat = Object.fromEntries(
      Object.entries(zones).map(([id, z]) => [
        id,
        { id: z.id, name: z.name, bounds: z.bounds, blocks: [...z.blocks] },
      ]),
    )
    localStorage.setItem(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, zones: flat, portals }))
  },

  load: () => {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return

    type SavedZone = Omit<Zone, 'blocks' | 'occupancy'> & {
      blocks: [string, Placed | string][]
    }
    const parsed = JSON.parse(raw) as {
      version?: number
      zones: Record<string, SavedZone>
      portals: Portal[]
    }

    const zones = Object.fromEntries(
      Object.entries(parsed.zones).map(([id, z]) => {
        // v1 stored a bare type id per cell and had no rotation. It is a
        // degenerate case of v2, so the migration is this one line.
        const blocks = new Map<string, Placed>(
          z.blocks.map(([k, v]) => [k, typeof v === 'string' ? { id: v, rot: 0 as Rot } : v]),
        )
        const zone: Zone = { ...z, blocks, occupancy: new Map() }
        reindex(zone)
        return [id, zone]
      }),
    )

    set({ zones, portals: parsed.portals })
  },

  clearZone: () => {
    const zone = get().zones[get().current]
    set({
      zones: {
        ...get().zones,
        [zone.id]: { ...zone, blocks: new Map(), occupancy: new Map() },
      },
    })
  },
}))
