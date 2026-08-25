import { describe, expect, it } from 'vitest'

import { COMPONENTS } from './index'
import { validateAll, validateComponent } from './validate'
import type { Component } from './types'

// Importing ./index already throws on a bad pack, so reaching this file at all
// is most of the test. These assertions pin down *why* it would have thrown.
describe('the shipped catalog', () => {
  it('has no validation problems', () => {
    expect(validateAll(COMPONENTS)).toEqual([])
  })

  it('is not empty and has unique ids', () => {
    expect(COMPONENTS.length).toBeGreaterThan(0)
    expect(new Set(COMPONENTS.map((c) => c.id)).size).toBe(COMPONENTS.length)
  })
})

const base: Component = {
  id: 'test-piece',
  label: 'Test piece',
  category: 'decor',
  size: [1, 1, 1],
  solid: true,
  kind: 'parts',
  parts: [{ shape: 'box', pos: [0.5, 0.5, 0.5], size: [1, 1, 1], color: '#ffffff' }],
}

describe('validateComponent', () => {
  it('accepts a well-formed component', () => {
    expect(validateComponent(base)).toEqual([])
  })

  it('rejects a part that pokes outside its footprint', () => {
    const bad = { ...base, parts: [{ ...base.parts[0], pos: [0.9, 0.5, 0.5] as const }] }
    expect(validateComponent(bad as Component).join()).toMatch(/sticks out past x=1/)
  })

  it('rejects a part below the floor of its own box', () => {
    const bad = { ...base, parts: [{ ...base.parts[0], pos: [0.5, 0.1, 0.5] as const }] }
    expect(validateComponent(bad as Component).join()).toMatch(/sticks out below y=0/)
  })

  it('rejects ids that are not kebab-case', () => {
    expect(validateComponent({ ...base, id: 'Test_Piece' }).join()).toMatch(/kebab-case/)
  })

  it('rejects colours that are not #rrggbb', () => {
    const bad = { ...base, parts: [{ ...base.parts[0], color: 'red' }] }
    expect(validateComponent(bad as Component).join()).toMatch(/color must be/)
  })

  it('rejects a fractional footprint', () => {
    expect(validateComponent({ ...base, size: [1.5, 1, 1] }).join()).toMatch(/whole cells/)
  })

  it('catches duplicate ids across packs', () => {
    expect(validateAll([base, base]).join()).toMatch(/duplicate id/)
  })
})
