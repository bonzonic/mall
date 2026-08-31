import type { RealtimeChannel } from '@supabase/supabase-js'

import { cellKey, chunkKey, chunkOf, coveredCells } from './cell'
import { COMPONENT_BY_ID, type Rot } from './components'
import { createEditBuffer } from './editBuffer'
import { getSupabase, syncEnabled } from './supabase'
import type { Edit, Placed } from './store'

/**
 * How long edits pool before they are shipped. Your own pieces appear instantly
 * — `applyEdit` updates local state first — so this only delays when OTHERS see
 * your work, which is why 5s is tolerable here and would not be in a game.
 */
const FLUSH_MS = 5000

/**
 * Past this many edits in one batch, broadcast "reload" instead of the deltas.
 * Minecraft does the same: when a chunk section changes too much it resends the
 * whole section rather than N block updates. Caps worst-case traffic.
 */
const MAX_BATCH = 200

/** What actually goes over the wire. Deliberately not the store's `Edit`. */
type WireEdit = {
  kind: 'place' | 'remove'
  zone: string
  x: number
  y: number
  z: number
  component?: string
  rot?: Rot
  /**
   * Every cell this piece covers. The server has no footprints — they live in
   * src/components/packs — so it cannot derive these, and without them
   * `piece_cells` cannot refuse an overlap.
   */
  cells?: { x: number; y: number; z: number }[]
}

const toWire = (e: Edit): WireEdit => {
  if (e.kind === 'remove') return { kind: 'remove', zone: e.zone, x: e.x, y: e.y, z: e.z }

  const comp = COMPONENT_BY_ID[e.component]
  return {
    kind: 'place',
    zone: e.zone,
    x: e.x,
    y: e.y,
    z: e.z,
    component: e.component,
    rot: e.rot,
    cells: comp ? coveredCells(comp, e.rot, e.x, e.y, e.z) : [],
  }
}

export const fromWire = (w: WireEdit): Edit =>
  w.kind === 'place'
    ? {
        kind: 'place',
        zone: w.zone,
        x: w.x,
        y: w.y,
        z: w.z,
        component: w.component as string,
        rot: (w.rot ?? 0) as Rot,
      }
    : { kind: 'remove', zone: w.zone, x: w.x, y: w.y, z: w.z }

/**
 * Called when the server refused at least one edit — someone else already owns
 * a cell we tried to claim. Local state is optimistic and now wrong, so the
 * store re-reads and lets server truth win.
 */
let onDesync: (() => void) | null = null
export const setDesyncHandler = (fn: () => void) => {
  onDesync = fn
}

/* -------------------------------------------------------------- channels */

/**
 * chunkKey -> live channel. One channel per chunk in range rather than one per
 * zone: someone building on the far side of a large mall then sends us nothing.
 * Supabase bills per message per subscriber, so this is the main cost lever.
 */
const channels = new Map<string, RealtimeChannel>()

const channelName = (zoneId: string, key: string) => `zone:${zoneId}:${key}`

/* ---------------------------------------------------------------- writes */

const buffer = createEditBuffer({
  flushMs: FLUSH_MS,
  onFlush: async (edits) => {
    // No project configured: the app is in local-only mode, where localStorage
    // save/load is still the whole persistence story. Dropping the network
    // flush is correct here, not a silent failure.
    if (!syncEnabled()) return

    const payload = edits.map(toWire)

    // Durability first. Rows are the truth; the broadcast is only a hint, so a
    // failed write must never announce itself as done.
    const { data, error } = await getSupabase().rpc('apply_edits', { p_edits: payload })
    if (error) {
      console.error('[sync] write failed, not broadcasting', error)
      return
    }

    // apply_edits returns how many edits it refused, because another piece
    // already owned one of the cells. Anything above zero means we drew
    // something the database rejected.
    const skipped = (data as number) ?? 0
    if (skipped > 0) {
      console.warn(`[sync] ${skipped} edit(s) refused (cell already taken), reloading`)
      onDesync?.()
    }

    const zone = payload[0]?.zone
    if (!zone) return

    // One message per chunk, so an edit only reaches people near it.
    const byChunk = new Map<string, WireEdit[]>()
    for (const w of payload) {
      const key = chunkKey(chunkOf(w.x), chunkOf(w.z))
      let group = byChunk.get(key)
      if (!group) {
        group = []
        byChunk.set(key, group)
      }
      group.push(w)
    }

    for (const [key, group] of byChunk) {
      // We are always subscribed to the chunk we are standing in, but an edit
      // at the far edge of reach can land one chunk out. The write is already
      // durable, so skipping the hint just means others see it on next load.
      const channel = channels.get(key)
      if (!channel) continue

      if (group.length > MAX_BATCH) {
        await channel.send({ type: 'broadcast', event: 'reload', payload: { zone } })
      } else {
        await channel.send({ type: 'broadcast', event: 'edits', payload: { edits: group } })
      }
    }
  },
})

/** Queue a local edit for the next flush. Remote edits must NOT go through here. */
export const queueEdit = (edit: Edit) => buffer.queue(edit)

/** Ship whatever is pending right now — on zone change, tab hide, or unload. */
export const flushEdits = () => buffer.flushNow()

export const pendingEdits = () => buffer.pending()

/* ----------------------------------------------------------------- reads */

/**
 * Every piece whose ANCHOR falls in the given chunk range. Returns the anchor
 * map; `occupancy` is derived by the store, never stored.
 *
 * A piece anchored just outside the range can still overhang into it. Harmless
 * while the load radius is wider than what the walker can reach in one crossing.
 */
export async function loadChunkRange(
  zoneId: string,
  cx0: number,
  cx1: number,
  cz0: number,
  cz1: number,
): Promise<Map<string, Placed>> {
  if (!syncEnabled()) return new Map()

  const { data, error } = await getSupabase()
    .from('pieces')
    .select('x, y, z, component_id, rot')
    .eq('zone_id', zoneId)
    .gte('chunk_x', cx0)
    .lte('chunk_x', cx1)
    .gte('chunk_z', cz0)
    .lte('chunk_z', cz1)
  if (error) throw error

  const blocks = new Map<string, Placed>()
  for (const r of data) {
    blocks.set(cellKey(r.x, r.y, r.z), { id: r.component_id, rot: r.rot as Rot })
  }
  return blocks
}

/**
 * Subscribe to exactly this set of chunks, leaving whatever is no longer in
 * range. Diffs against what is already open, so walking one chunk east costs a
 * few subscribes and a few unsubscribes rather than tearing everything down.
 */
export function subscribeChunks(
  zoneId: string,
  chunks: { cx: number; cz: number }[],
  handlers: { onEdits: (edits: Edit[]) => void; onReload: () => void },
) {
  if (!syncEnabled()) return

  const wanted = new Set(chunks.map((c) => chunkKey(c.cx, c.cz)))

  for (const [key, channel] of channels) {
    if (wanted.has(key)) continue
    void channel.unsubscribe()
    channels.delete(key)
  }

  for (const key of wanted) {
    if (channels.has(key)) continue

    const channel = getSupabase()
      .channel(channelName(zoneId, key))
      .on('broadcast', { event: 'edits' }, ({ payload }) => {
        const wire = (payload as { edits: WireEdit[] }).edits ?? []
        handlers.onEdits(wire.map(fromWire))
      })
      .on('broadcast', { event: 'reload' }, () => handlers.onReload())
      .subscribe()

    channels.set(key, channel)
  }
}

/** Leave every chunk channel. Used when changing zone. */
export function unsubscribeAll() {
  for (const [, channel] of channels) void channel.unsubscribe()
  channels.clear()
}

/**
 * `beforeunload` is unreliable on mobile; these two actually fire. Without them
 * a closed tab silently drops up to 5 seconds of building.
 */
export function installFlushHooks() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushEdits()
  })
  window.addEventListener('pagehide', () => flushEdits())
}
