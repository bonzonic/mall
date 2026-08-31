import { cellKey } from './cell'
import type { Edit } from './store'

/**
 * Collects edits and hands them over in batches.
 *
 * Two jobs, and both are about cost rather than correctness. Supabase bills per
 * message per subscriber, so one edit seen by five people is five messages —
 * shipping a held drag block-by-block burns the free tier in hours.
 *
 * 1. Coalesce. Keyed by cell, so a drag re-firing on one cell collapses to one
 *    entry, and place-then-remove inside a window collapses to the remove.
 * 2. Throttle. At most one send per interval, and — the part that matters — at
 *    least one send per interval while edits keep arriving.
 */
export type EditBuffer = {
  queue: (edit: Edit) => void
  /** Send whatever is buffered right now. No-op when empty. */
  flushNow: () => void
  pending: () => number
}

export function createEditBuffer({
  flushMs,
  onFlush,
}: {
  flushMs: number
  onFlush: (edits: Edit[]) => void | Promise<void>
}): EditBuffer {
  let buffer = new Map<string, Edit>()
  let timer: ReturnType<typeof setTimeout> | null = null

  const send = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    if (buffer.size === 0) return

    const edits = [...buffer.values()]
    buffer = new Map()
    void onFlush(edits)
  }

  return {
    queue(edit) {
      buffer.set(cellKey(edit.x, edit.y, edit.z), edit)
      // Deliberately NOT clearTimeout. The first edit starts the clock and
      // every later edit rides the same flush. Resetting it here would make
      // this a debounce, and a debounce never fires while someone is steadily
      // building — exactly when the other people in the room want the update.
      if (timer === null) timer = setTimeout(send, flushMs)
    },

    flushNow: send,

    pending: () => buffer.size,
  }
}
