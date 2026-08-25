import { beforeEach, describe, expect, it, vi } from 'vitest'

import { COMPONENT_BY_ID } from './components'
import type { Rot } from './components'
import {
  canPlace,
  cellKey,
  cellsFor,
  footprint,
  isSolidAt,
  reindex,
  useWorld,
  type Zone,
} from './store'

const table = COMPONENT_BY_ID['conference-table'] // 3 x 1 x 2
const desk = COMPONENT_BY_ID['office-desk'] // 2 x 1 x 1
const wall = COMPONENT_BY_ID['wall'] // 1 x 1 x 1
const rug = COMPONENT_BY_ID['rug'] // 2 x 1 x 2, not solid

const bounds = { x0: 0, z0: 0, x1: 19, z1: 19, height: 5 }

function emptyZone(): Zone {
  return { id: 'test', name: 'Test', bounds, blocks: new Map(), occupancy: new Map() }
}

/** Point the store at one throwaway zone so applyEdit can be driven directly. */
function useTestZone() {
  useWorld.setState({ zones: { test: emptyZone() }, current: 'test' })
  return () => useWorld.getState().zones.test
}

describe('footprint', () => {
  it('swaps width and depth on odd quarter-turns, never height', () => {
    expect(footprint(table, 0)).toEqual([3, 1, 2])
    expect(footprint(table, 1)).toEqual([2, 1, 3])
    expect(footprint(table, 2)).toEqual([3, 1, 2])
    expect(footprint(table, 3)).toEqual([2, 1, 3])
  })
})

describe('cellsFor', () => {
  it('covers width x height x depth cells whatever the rotation', () => {
    for (const rot of [0, 1, 2, 3] as Rot[]) {
      expect(cellsFor(table, rot, 5, 0, 13)).toHaveLength(6)
    }
  })

  it('anchors at the minimum corner and grows positive', () => {
    expect(new Set(cellsFor(table, 0, 5, 0, 13))).toEqual(
      new Set(['5,0,13', '6,0,13', '7,0,13', '5,0,14', '6,0,14', '7,0,14']),
    )
    // Rotated: the same anchor, but 2 wide and 3 deep.
    expect(new Set(cellsFor(table, 1, 5, 0, 13))).toEqual(
      new Set(['5,0,13', '6,0,13', '5,0,14', '6,0,14', '5,0,15', '6,0,15']),
    )
  })

  it('counts every layer of a tall piece', () => {
    const shelf = COMPONENT_BY_ID['bookshelf'] // 1 x 2 x 1
    expect(new Set(cellsFor(shelf, 0, 2, 0, 2))).toEqual(new Set(['2,0,2', '2,1,2']))
  })
})

describe('canPlace', () => {
  it('accepts empty, in-bounds ground', () => {
    expect(canPlace(emptyZone(), table, 0, 5, 0, 13).ok).toBe(true)
  })

  it('rejects a piece whose far cells fall outside the room', () => {
    // Anchor is inside, but a 3-wide table at x=18 reaches x=20.
    const check = canPlace(emptyZone(), table, 0, 18, 0, 5)
    expect(check.ok).toBe(false)
  })

  it('rejects overlapping an existing piece, even on a non-anchor cell', () => {
    const zone = emptyZone()
    zone.blocks.set('5,0,13', { id: table.id, rot: 0 })
    reindex(zone)

    // 7,0,14 is the table's far corner, not its anchor.
    expect(canPlace(zone, wall, 0, 7, 0, 14).ok).toBe(false)
  })

  it('allows re-placing the same anchor, so rotating in place works', () => {
    const zone = emptyZone()
    zone.blocks.set('5,0,13', { id: table.id, rot: 0 })
    reindex(zone)

    expect(canPlace(zone, table, 1, 5, 0, 13).ok).toBe(true)
  })

  it('refuses to trap the walker, but only for solid pieces', () => {
    const at = { x: 5.5, z: 13.5 }
    expect(canPlace(emptyZone(), table, 0, 5, 0, 13, at).ok).toBe(false)
    // A rug is walk-through, so standing on it is fine.
    expect(canPlace(emptyZone(), rug, 0, 5, 0, 13, at).ok).toBe(true)
  })
})

describe('applyEdit', () => {
  let zone: () => Zone

  beforeEach(() => {
    zone = useTestZone()
  })

  it('stores one entry per piece but claims every covered cell', () => {
    useWorld.getState().applyEdit({
      kind: 'place', zone: 'test', x: 5, y: 0, z: 13, component: table.id, rot: 0,
    })

    expect(zone().blocks.size).toBe(1)
    expect(zone().occupancy.size).toBe(6)
  })

  it('removes the whole piece when you click a cell that is not its anchor', () => {
    const { applyEdit } = useWorld.getState()
    applyEdit({ kind: 'place', zone: 'test', x: 5, y: 0, z: 13, component: table.id, rot: 0 })

    // The far corner, diagonally opposite the anchor.
    applyEdit({ kind: 'remove', zone: 'test', x: 7, y: 0, z: 14 })

    expect(zone().blocks.size).toBe(0)
    expect(zone().occupancy.size).toBe(0)
  })

  it('leaves no stale occupancy when a piece is rotated in place', () => {
    const { applyEdit } = useWorld.getState()
    applyEdit({ kind: 'place', zone: 'test', x: 5, y: 0, z: 13, component: table.id, rot: 0 })
    expect(zone().occupancy.has('7,0,13')).toBe(true)

    applyEdit({ kind: 'place', zone: 'test', x: 5, y: 0, z: 13, component: table.id, rot: 1 })

    expect(zone().occupancy.size).toBe(6)
    // x=7 belonged to the unrotated table only; the rotated one is 2 wide.
    expect(zone().occupancy.has('7,0,13')).toBe(false)
    expect(zone().occupancy.has('5,0,15')).toBe(true)
  })

  it('refuses a placement that would overlap, leaving the world untouched', () => {
    const { applyEdit } = useWorld.getState()
    applyEdit({ kind: 'place', zone: 'test', x: 5, y: 0, z: 13, component: table.id, rot: 0 })
    applyEdit({ kind: 'place', zone: 'test', x: 6, y: 0, z: 13, component: desk.id, rot: 0 })

    expect(zone().blocks.size).toBe(1)
  })

  it('ignores a remove on empty ground', () => {
    useWorld.getState().applyEdit({ kind: 'remove', zone: 'test', x: 1, y: 0, z: 1 })
    expect(zone().blocks.size).toBe(0)
  })
})

describe('collision', () => {
  it('reports solid on every cell a piece covers, not just its anchor', () => {
    const zone = emptyZone()
    zone.blocks.set('5,0,13', { id: table.id, rot: 0 })
    reindex(zone)

    expect(isSolidAt(zone, 5, 0, 13)).toBe(true)
    expect(isSolidAt(zone, 7, 0, 14)).toBe(true)
    expect(isSolidAt(zone, 8, 0, 14)).toBe(false)
  })

  it('lets you walk over a rug', () => {
    const zone = emptyZone()
    zone.blocks.set('2,0,2', { id: rug.id, rot: 0 })
    reindex(zone)

    expect(zone.occupancy.has(cellKey(2, 0, 2))).toBe(true)
    expect(isSolidAt(zone, 2, 0, 2)).toBe(false)
  })
})

describe('save format', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    })
  })

  it('migrates a v1 file, where every cell held a bare type id', () => {
    localStorage.setItem(
      'mall',
      JSON.stringify({
        zones: {
          mall: { id: 'mall', name: 'Mall', bounds, blocks: [['1,0,1', 'wall'], ['2,0,1', 'glass']] },
        },
        portals: [],
      }),
    )

    useWorld.getState().load()
    const z = useWorld.getState().zones.mall

    expect(z.blocks.get('1,0,1')).toEqual({ id: 'wall', rot: 0 })
    // occupancy is derived, never stored, so it must be rebuilt on load.
    expect(z.occupancy.get('2,0,1')).toBe('2,0,1')
  })

  it('round-trips a v2 file with rotations intact', () => {
    useWorld.setState({ zones: { test: emptyZone() }, current: 'test' })
    useWorld.getState().applyEdit({
      kind: 'place', zone: 'test', x: 5, y: 0, z: 13, component: table.id, rot: 3,
    })

    useWorld.getState().save()
    expect(JSON.parse(localStorage.getItem('mall')!).version).toBe(2)

    useWorld.getState().load()
    const z = useWorld.getState().zones.test
    expect(z.blocks.get('5,0,13')).toEqual({ id: table.id, rot: 3 })
    expect(z.occupancy.size).toBe(6)
  })
})
