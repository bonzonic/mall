import { useMemo, useState } from 'react'
import { BY_CATEGORY, CATEGORY_LABELS, dominantColor, type Component } from './components'
import { useWorld } from './store'

/**
 * The component picker, on E.
 *
 * Every card is flat DOM. The obvious thing — a little <Canvas> per card
 * showing the real geometry — costs one WebGL context each, and this catalog is
 * meant to grow to hundreds of community pieces. If real thumbnails are wanted
 * later, render them once at startup from a single offscreen renderer and hand
 * out the resulting images.
 */

function Card({ comp, held, onPick }: { comp: Component; held: boolean; onPick: () => void }) {
  const [w, h, d] = comp.size

  return (
    <button className={held ? 'card on' : 'card'} onClick={onPick}>
      <span className="card-chip" style={{ background: dominantColor(comp) }} />
      <span className="card-body">
        <span className="card-label">{comp.label}</span>
        <span className="card-meta">
          {w}×{d}
          {h > 1 ? ` ×${h} tall` : ''}
          {!comp.solid ? ' · walk-through' : ''}
        </span>
      </span>
    </button>
  )
}

/**
 * Split out from `Catalog` so it mounts fresh every time the overlay opens.
 * That is what clears the search box — resetting it from an effect would mean
 * a second render on every open, and React rightly complains about that.
 */
function Panel() {
  const setCatalog = useWorld((s) => s.setCatalog)
  const selected = useWorld((s) => s.selected)
  const select = useWorld((s) => s.select)

  const [q, setQ] = useState('')

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return BY_CATEGORY

    const hit = (c: Component) =>
      c.label.toLowerCase().includes(needle) ||
      c.id.includes(needle) ||
      c.tags?.some((t) => t.includes(needle))

    return BY_CATEGORY.map((g) => ({ ...g, items: g.items.filter(hit) })).filter(
      (g) => g.items.length > 0,
    )
  }, [q])

  const pick = (id: string) => {
    select(id)
    setCatalog(false)
  }

  const total = groups.reduce((n, g) => n + g.items.length, 0)

  return (
    // Clicking the backdrop closes; the panel stops its own clicks bubbling.
    <div className="catalog" onPointerDown={() => setCatalog(false)}>
      <div className="catalog-panel" onPointerDown={(e) => e.stopPropagation()}>
        <header>
          <h2>Components</h2>
          <input
            type="search"
            value={q}
            placeholder="Search name or tag…"
            autoFocus
            onChange={(e) => setQ(e.target.value)}
            // A search input treats Esc as "clear", swallowing it before the
            // window handler sees it, so close from here too.
            onKeyDown={(e) => e.key === 'Escape' && setCatalog(false)}
          />
          <button onClick={() => setCatalog(false)}>Close</button>
        </header>

        <div className="catalog-scroll">
          {total === 0 && <p className="empty">Nothing matches “{q}”.</p>}
          {groups.map((g) => (
            <section key={g.category}>
              <h3>{CATEGORY_LABELS[g.category]}</h3>
              <div className="cards">
                {g.items.map((c) => (
                  <Card key={c.id} comp={c} held={c.id === selected} onPick={() => pick(c.id)} />
                ))}
              </div>
            </section>
          ))}
        </div>

        <footer>
          <kbd>T</kbd> rotates what you are holding · <kbd>E</kbd> or <kbd>Esc</kbd> closes
        </footer>
      </div>
    </div>
  )
}

export function Catalog() {
  const open = useWorld((s) => s.catalogOpen)
  return open ? <Panel /> : null
}
