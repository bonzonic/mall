import { CATEGORIES, type Category, type Component, type Part, type Vec3 } from './types'

/**
 * Rules a component must satisfy to be merged. This is the whole reason
 * components are data: a pull request adding one can be checked mechanically
 * instead of trusted.
 *
 * Returns a list of problems, empty when the component is fine. Never throws —
 * the caller decides whether a bad component is fatal.
 */

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/
const HEX_RE = /^#[0-9a-fA-F]{6}$/

const MAX_CELLS = 8
const MAX_PARTS = 24

const isVec3 = (v: unknown): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n))

function checkPart(p: Part, size: Vec3, i: number, out: string[]) {
  const at = `parts[${i}]`

  if (p.shape !== 'box' && p.shape !== 'cylinder' && p.shape !== 'sphere') {
    out.push(`${at}: unknown shape "${String(p.shape)}"`)
  }
  if (!isVec3(p.pos)) return out.push(`${at}: pos must be three finite numbers`)
  if (!isVec3(p.size)) return out.push(`${at}: size must be three finite numbers`)

  if (p.size.some((n) => n <= 0)) out.push(`${at}: size must be positive on every axis`)

  // pos is the centre and size the full extent, so the part spans pos ± size/2
  // on each axis. Both shapes use the same rule, which is the point of defining
  // a cylinder by diameter rather than radius.
  for (let a = 0; a < 3; a++) {
    const lo = p.pos[a] - p.size[a] / 2
    const hi = p.pos[a] + p.size[a] / 2
    const axis = 'xyz'[a]
    // A hair of tolerance: authors write .45 + .1 and land on 1.0000000000000002.
    if (lo < -1e-6) out.push(`${at}: sticks out below ${axis}=0 (reaches ${lo.toFixed(3)})`)
    if (hi > size[a] + 1e-6) {
      out.push(`${at}: sticks out past ${axis}=${size[a]} (reaches ${hi.toFixed(3)})`)
    }
  }

  if (!HEX_RE.test(p.color)) out.push(`${at}: color must be #rrggbb, got "${p.color}"`)
  if (p.opacity !== undefined && !(p.opacity > 0 && p.opacity <= 1)) {
    out.push(`${at}: opacity must be in (0, 1]`)
  }
}

export function validateComponent(c: Component): string[] {
  const out: string[] = []

  if (!ID_RE.test(c.id)) out.push(`id "${c.id}" must be lowercase-kebab-case`)
  if (!c.label?.trim()) out.push('label is required')
  if (!CATEGORIES.includes(c.category as Category)) {
    out.push(`unknown category "${c.category}"`)
  }
  if (typeof c.solid !== 'boolean') out.push('solid must be true or false')

  if (!isVec3(c.size)) {
    out.push('size must be three finite numbers')
    return out.map((m) => `${c.id}: ${m}`)
  }
  if (!c.size.every((n) => Number.isInteger(n) && n >= 1 && n <= MAX_CELLS)) {
    out.push(`size must be whole cells from 1 to ${MAX_CELLS}, got [${c.size}]`)
    return out.map((m) => `${c.id}: ${m}`)
  }

  if (c.kind !== 'parts') {
    out.push(`unknown kind "${String(c.kind)}"`)
  } else if (!Array.isArray(c.parts) || c.parts.length === 0) {
    out.push('needs at least one part')
  } else if (c.parts.length > MAX_PARTS) {
    out.push(`${c.parts.length} parts exceeds the ${MAX_PARTS} limit`)
  } else {
    c.parts.forEach((p, i) => checkPart(p, c.size, i, out))
  }

  return out.map((m) => `${c.id}: ${m}`)
}

/** Validates a whole registry, including cross-component id collisions. */
export function validateAll(components: Component[]): string[] {
  const out = components.flatMap(validateComponent)

  const seen = new Set<string>()
  for (const c of components) {
    if (seen.has(c.id)) out.push(`duplicate id "${c.id}" — ids must be unique across all packs`)
    seen.add(c.id)
  }

  return out
}
