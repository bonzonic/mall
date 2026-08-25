# Contributing a component

A component is a chair, a desk, a printer — anything you can place in the world.

Components are **data, not code**. That is deliberate: it means your pull request is a
readable diff, CI can check it mechanically, and nobody has to trust a binary blob. You
do not need to know React or three.js to add one.

## The 60-second version

1. Open the pack your piece belongs in, under `src/components/packs/`.
2. Add an entry to the exported array.
3. `npm test`. If it passes, open a PR.

That is the whole process. There are no assets to commit and no build step.

## What a component looks like

```ts
{
  id: 'office-chair',        // lowercase-kebab-case, unique, permanent
  label: 'Office chair',     // what the catalog shows
  category: 'seating',
  size: [1, 1, 1],           // footprint in CELLS: [width, height, depth]
  solid: true,               // false if the walker should pass through it
  author: 'your-handle',
  tags: ['chair', 'swivel'], // searchable in the catalog
  kind: 'parts',
  parts: [
    { shape: 'cylinder', pos: [0.5, 0.04, 0.5], size: [0.6, 0.08, 0.6], color: '#8b8f96' },
    { shape: 'cylinder', pos: [0.5, 0.26, 0.5], size: [0.1, 0.36, 0.1], color: '#8b8f96' },
    { shape: 'box',      pos: [0.5, 0.48, 0.5], size: [0.52, 0.1, 0.52], color: '#3b4654' },
    { shape: 'box',      pos: [0.5, 0.74, 0.24], size: [0.5, 0.44, 0.09], color: '#3b4654' },
  ],
}
```

## The coordinate system

This is the part worth reading twice.

Parts are positioned in **cell-local space**. The origin is the footprint's minimum
corner, so for a `size` of `[2, 1, 1]` your coordinates run `x: 0..2`, `y: 0..1`,
`z: 0..1`. A component never knows where it was placed or which way it is facing — that
is what makes it a value you can share.

- **`pos` is the part's centre**, not a corner.
- **`size` is the part's full extent**, on every axis and for every shape. A cylinder's
  `size` is its **diameter**, not its radius. This is uniform on purpose: it means the
  "does this part fit inside the footprint?" rule is the same three lines regardless of
  what you drew.
- **`y = 0` is the floor.** One cell is roughly one metre, so a desk surface sits at
  about `y = 0.72` and a chair seat at about `y = 0.48`.
- **`+z` is the front.** Rotation turns the piece about the footprint's centre, so if
  you put the back of a sofa at low `z`, it will still be the back after a quarter-turn.

Every part must fit entirely inside the footprint box. `pos[a] - size[a]/2` must be at
least `0`, and `pos[a] + size[a]/2` at most `size[a]`. The validator will tell you
exactly which axis you overshot and by how much.

## Shapes

| shape | `size` means | notes |
|---|---|---|
| `box` | width, height, depth | the workhorse |
| `cylinder` | diameter x, height, diameter z | give x and z different values for an oval |
| `sphere` | diameter on each axis | good for foliage and lamp globes |

There is no cone, torus or extrusion. If you genuinely cannot express a piece with these
three, open an issue rather than working around it — adding a shape is a small change to
`Piece.tsx` and `validate.ts`, and it benefits everyone.

## Rules the validator enforces

`npm test` runs these. A PR that fails them will not build.

- `id` is lowercase-kebab-case and unique across **all** packs
- `size` is whole cells, 1 to 8 on each axis
- at least one part, at most 24
- every part fits inside the footprint
- `color` is `#rrggbb`; `opacity`, if given, is in `(0, 1]`
- `category` is one of the six in `src/components/types.ts`

## Sizing guidance

One cell is about a metre. Keep pieces at the size a real one would be — a desk is
`[2, 1, 1]`, not `[4, 1, 2]`. Oversized furniture makes rooms unbuildable, and there is
no way to scale a piece down after the fact.

Height is in cells too, so a `size` of `[1, 2, 1]` is a two-cell-tall bookshelf. Most
furniture is one cell tall with parts that only fill the lower part of it — that is
fine and normal.

## Palette

Nothing enforces this, but pieces look like they belong together when they share a
palette. What the core packs use:

| role | colour |
|---|---|
| metal frame | `#8b8f96`, `#a9aeb5` |
| dark frame / plastic | `#6f7681`, `#3c4451` |
| wood, light | `#c8b393` |
| wood, mid | `#9b7b52`, `#b99a6f` |
| upholstery | `#3b4654`, `#4a566a` |
| screens | `#22303c` |
| foliage | `#5f8f5a`, `#6d9c63` |

## Naming

`id` is permanent. Once a component ships, someone's saved room references it by that
string, so renaming it breaks their build. Pick carefully; `label` can change freely.

If your piece would collide with an existing id, qualify it rather than renaming theirs
— that is why the furniture desk is `office-desk` and the plain brown block kept `desk`.

## Adding a whole pack

For a themed set — a kitchen, a server room — add `src/components/packs/yours.ts`
exporting an array, then register it in the `PACKS` list in `src/components/index.ts`.
Two lines. Everything else picks it up automatically.
