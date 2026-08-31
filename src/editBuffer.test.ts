import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createEditBuffer } from './editBuffer'
import type { Edit } from './store'

const place = (x: number, z: number, component = 'chair'): Edit => ({
  kind: 'place',
  zone: 'mall',
  x,
  y: 0,
  z,
  component,
  rot: 0,
})

const remove = (x: number, z: number): Edit => ({
  kind: 'remove',
  zone: 'mall',
  x,
  y: 0,
  z,
})

describe('createEditBuffer', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('sends nothing before the flush interval elapses', () => {
    const onFlush = vi.fn()
    const buf = createEditBuffer({ flushMs: 5000, onFlush })

    buf.queue(place(1, 1))
    vi.advanceTimersByTime(4999)

    expect(onFlush).not.toHaveBeenCalled()
  })

  it('collapses repeated edits on one anchor to a single edit', () => {
    const onFlush = vi.fn()
    const buf = createEditBuffer({ flushMs: 5000, onFlush })

    // A held drag re-fires on the same cell dozens of times a second.
    buf.queue(place(1, 1))
    buf.queue(place(1, 1))
    buf.queue(place(1, 1))
    vi.advanceTimersByTime(5000)

    expect(onFlush).toHaveBeenCalledTimes(1)
    expect(onFlush.mock.calls[0][0]).toHaveLength(1)
  })

  it('keeps edits on different anchors separate', () => {
    const onFlush = vi.fn()
    const buf = createEditBuffer({ flushMs: 5000, onFlush })

    buf.queue(place(1, 1))
    buf.queue(place(2, 1))
    vi.advanceTimersByTime(5000)

    expect(onFlush.mock.calls[0][0]).toHaveLength(2)
  })

  it('keeps only the last edit when a cell is placed then removed', () => {
    const onFlush = vi.fn()
    const buf = createEditBuffer({ flushMs: 5000, onFlush })

    buf.queue(place(1, 1))
    buf.queue(remove(1, 1))
    vi.advanceTimersByTime(5000)

    const sent = onFlush.mock.calls[0][0] as Edit[]
    expect(sent).toHaveLength(1)
    expect(sent[0].kind).toBe('remove')
  })

  it('flushes 5s after the FIRST edit, not 5s after the last', () => {
    // The whole point: this is a throttle, not a debounce. A debounce resets on
    // every edit and so never fires while someone is steadily building.
    const onFlush = vi.fn()
    const buf = createEditBuffer({ flushMs: 5000, onFlush })

    buf.queue(place(1, 1))
    vi.advanceTimersByTime(3000)
    buf.queue(place(2, 1))
    vi.advanceTimersByTime(2000)

    expect(onFlush).toHaveBeenCalledTimes(1)
    expect(onFlush.mock.calls[0][0]).toHaveLength(2)
  })

  it('starts a fresh interval for edits queued after a flush', () => {
    const onFlush = vi.fn()
    const buf = createEditBuffer({ flushMs: 5000, onFlush })

    buf.queue(place(1, 1))
    vi.advanceTimersByTime(5000)
    buf.queue(place(2, 1))
    vi.advanceTimersByTime(5000)

    expect(onFlush).toHaveBeenCalledTimes(2)
  })

  it('does not call onFlush when the buffer is empty', () => {
    const onFlush = vi.fn()
    const buf = createEditBuffer({ flushMs: 5000, onFlush })

    buf.flushNow()
    vi.advanceTimersByTime(10000)

    expect(onFlush).not.toHaveBeenCalled()
  })

  it('flushNow sends immediately and cancels the pending timer', () => {
    const onFlush = vi.fn()
    const buf = createEditBuffer({ flushMs: 5000, onFlush })

    buf.queue(place(1, 1))
    buf.flushNow()

    expect(onFlush).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(5000)
    expect(onFlush).toHaveBeenCalledTimes(1)
  })
})
