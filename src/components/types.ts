/**
 * A component is DATA, never code. That is what lets a stranger contribute one
 * in a pull request: it can be read in a diff, checked by CI, and written into
 * a save file. Anything that needs a function to describe itself does not
 * belong here.
 */

export type Vec3 = [number, number, number]

/** Quarter turns about Y. Unlike the camera's `turn`, this one IS wrapped. */
export type Rot = 0 | 1 | 2 | 3

export const CATEGORIES = [
  'structure',
  'seating',
  'surfaces',
  'storage',
  'tech',
  'decor',
] as const

export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABELS: Record<Category, string> = {
  structure: 'Structure',
  seating: 'Seating',
  surfaces: 'Surfaces',
  storage: 'Storage',
  tech: 'Tech',
  decor: 'Decor',
}

/**
 * One primitive in a component.
 *
 * `pos` is the part's CENTRE and `size` its full extent — for every shape, so
 * the "is this part inside the footprint?" check is the same three lines
 * regardless of what you drew. A cylinder's `size` is therefore its diameter on
 * x and z, not its radius; a sphere's is its diameter on all three.
 *
 * Both are in cell-local space: the origin is the footprint's minimum corner,
 * so `pos` runs 0..w, 0..h, 0..d. A component never knows where it was placed
 * or which way it is facing, which is exactly what makes it a shareable value.
 */
export type Part = {
  shape: 'box' | 'cylinder' | 'sphere'
  pos: Vec3
  size: Vec3
  color: string
  opacity?: number
}

type Common = {
  id: string
  label: string
  category: Category
  /** Footprint in CELLS: [w, h, d]. Rotation swaps w and d, never h. */
  size: Vec3
  /** Does this stop the walker? Rugs and floor markings say no. */
  solid: boolean
  author?: string
  tags?: string[]
}

/**
 * `kind` is here so this can become a discriminated union later — adding
 * `| Common & { kind: 'gltf'; url: string }` touches the renderer and nothing
 * else, because a save file only ever stores an id.
 */
export type Component = Common & { kind: 'parts'; parts: Part[] }
