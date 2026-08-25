import type { Category, Component } from './types'
import { CATEGORIES } from './types'
import { validateAll } from './validate'

import { STRUCTURE } from './packs/structure'
import { SEATING } from './packs/seating'
import { SURFACES } from './packs/surfaces'
import { STORAGE } from './packs/storage'
import { TECH } from './packs/tech'
import { DECOR } from './packs/decor'

// Add a pack here and it appears in the catalog. Nothing else to register.
const PACKS: Component[][] = [STRUCTURE, SEATING, SURFACES, STORAGE, TECH, DECOR]

export const COMPONENTS: Component[] = PACKS.flat()

// Fail loudly and immediately. A component that breaks the rules should stop
// the dev server and the test run, not render as an invisible blob that someone
// debugs three weeks later.
const problems = validateAll(COMPONENTS)
if (problems.length > 0) {
  throw new Error(`Invalid component definitions:\n  ${problems.join('\n  ')}`)
}

export const COMPONENT_BY_ID: Record<string, Component> = Object.fromEntries(
  COMPONENTS.map((c) => [c.id, c]),
)

/** Catalog order. Categories keep their declared order; pieces keep pack order. */
export const BY_CATEGORY: { category: Category; items: Component[] }[] = CATEGORIES.map(
  (category) => ({ category, items: COMPONENTS.filter((c) => c.category === category) }),
).filter((g) => g.items.length > 0)

/** The five originals, still bound to the number keys. */
export const QUICK_PICKS = STRUCTURE

/**
 * The largest part's colour. The catalog uses it as a stand-in swatch — a real
 * 3D thumbnail per card would cost one WebGL context each.
 *
 * Lives here rather than next to `Piece` because a module that exports both a
 * component and a plain helper breaks React Fast Refresh.
 */
export function dominantColor(c: Component) {
  let best = c.parts[0]
  let bestVol = -1
  for (const p of c.parts) {
    const vol = p.size[0] * p.size[1] * p.size[2]
    if (vol > bestVol) {
      bestVol = vol
      best = p
    }
  }
  return best.color
}

export * from './types'
