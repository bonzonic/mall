import { describe, expect, it } from 'vitest'

import { CHUNK, chunkKey, chunkOf, chunksInRange } from './cell'

describe('chunkOf', () => {
  it('groups CHUNK consecutive cells together', () => {
    expect(chunkOf(0)).toBe(0)
    expect(chunkOf(CHUNK - 1)).toBe(0)
    expect(chunkOf(CHUNK)).toBe(1)
    expect(chunkOf(2 * CHUNK - 1)).toBe(1)
  })

  // The trap. Integer division truncates toward zero, so -1/16 is 0 and cell
  // x=-1 would share a chunk with x=+15 — a double-width chunk straddling the
  // origin. The hub spans x=-14..14, so this is live, not hypothetical.
  it('floors on the negative side rather than truncating toward zero', () => {
    expect(chunkOf(-1)).toBe(-1)
    expect(chunkOf(-CHUNK)).toBe(-1)
    expect(chunkOf(-CHUNK - 1)).toBe(-2)

    expect(chunkOf(-1)).not.toBe(Math.trunc(-1 / CHUNK))
  })

  it('gives every chunk exactly CHUNK cells, negatives included', () => {
    const counts = new Map<number, number>()
    for (let x = -64; x < 64; x++) {
      const c = chunkOf(x)
      counts.set(c, (counts.get(c) ?? 0) + 1)
    }
    for (const [c, n] of counts) expect(n, `chunk ${c}`).toBe(CHUNK)
  })

  // Must match the generated column in 001_world.sql exactly. If the two ever
  // disagree, a piece lands in a database chunk the client never subscribed to
  // and its edit silently never arrives.
  it('matches floor(x / 16.0), which is what Postgres computes', () => {
    for (let x = -50; x <= 50; x++) expect(chunkOf(x)).toBe(Math.floor(x / 16.0))
  })
})

describe('chunksInRange', () => {
  it('returns the square of chunks around a position', () => {
    expect(chunksInRange(0, 0, 1)).toHaveLength(9)
    expect(chunksInRange(0, 0, 2)).toHaveLength(25)
  })

  it('centres on the chunk containing the position', () => {
    const keys = chunksInRange(40, 8, 1).map((c) => chunkKey(c.cx, c.cz))
    expect(keys).toContain('2,0')
    expect(keys).toContain('1,-1')
    expect(keys).toContain('3,1')
    expect(keys).not.toContain('4,0')
  })

  it('works either side of the origin', () => {
    const keys = chunksInRange(-1, -1, 0).map((c) => chunkKey(c.cx, c.cz))
    expect(keys).toEqual(['-1,-1'])
  })
})
