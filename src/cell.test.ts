import { describe, expect, it } from 'vitest'

import { cellKey, cellsFor, coveredCells, footprint } from './cell'
import { COMPONENTS, type Rot } from './components'

const ROTS: Rot[] = [0, 1, 2, 3]

describe('coveredCells', () => {
  // The invariant that actually matters. `cellsFor` drives the client's
  // occupancy map; `coveredCells` is what gets shipped to piece_cells. If the
  // two ever disagree, the database and the client hold different ideas of
  // which cells a piece owns — which is a silent overlap bug, the exact thing
  // piece_cells exists to prevent.
  it('agrees with cellsFor for every component and rotation', () => {
    for (const comp of COMPONENTS) {
      for (const rot of ROTS) {
        const asKeys = coveredCells(comp, rot, 2, 0, 3).map((c) => cellKey(c.x, c.y, c.z))
        expect(asKeys, `${comp.id} rot ${rot}`).toEqual(cellsFor(comp, rot, 2, 0, 3))
      }
    }
  })

  it('covers width x height x depth cells', () => {
    for (const comp of COMPONENTS) {
      for (const rot of ROTS) {
        const [w, h, d] = footprint(comp, rot)
        expect(coveredCells(comp, rot, 0, 0, 0), `${comp.id} rot ${rot}`).toHaveLength(w * h * d)
      }
    }
  })

  it('includes the anchor itself', () => {
    const [comp] = COMPONENTS
    expect(coveredCells(comp, 0, 5, 1, 7)).toContainEqual({ x: 5, y: 1, z: 7 })
  })

  it('offsets every cell from the anchor', () => {
    const [comp] = COMPONENTS
    for (const c of coveredCells(comp, 0, 5, 1, 7)) {
      expect(c.x).toBeGreaterThanOrEqual(5)
      expect(c.y).toBeGreaterThanOrEqual(1)
      expect(c.z).toBeGreaterThanOrEqual(7)
    }
  })
})
