import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Grid, KeyboardControls, OrthographicCamera, Text, useKeyboardControls } from '@react-three/drei'
import * as THREE from 'three'
import { COMPONENT_BY_ID, QUICK_PICKS, dominantColor } from './components'
import { canPlace, footprint, slide, useWorld, type Bounds } from './store'
import { Piece } from './Piece'
import { Catalog } from './Catalog'

const SPEED = 5.5
const BASE_OFFSET = new THREE.Vector3(18, 20, 18)
const UP = new THREE.Vector3(0, 1, 0)

type Controls = 'forward' | 'backward' | 'left' | 'right'

const keyMap: { name: Controls; keys: string[] }[] = [
  { name: 'forward', keys: ['ArrowUp', 'w', 'W'] },
  { name: 'backward', keys: ['ArrowDown', 's', 'S'] },
  { name: 'left', keys: ['ArrowLeft', 'a', 'A'] },
  { name: 'right', keys: ['ArrowRight', 'd', 'D'] },
]

const SCRATCH = new THREE.Vector3()

// Camera offset from the focus point at a given yaw. Writes into SCRATCH, so read
// what you need before calling it again.
const offsetAt = (angle: number) => SCRATCH.copy(BASE_OFFSET).applyAxisAngle(UP, angle)

// Live camera state, deliberately outside both React and the store. There is
// exactly one camera, a pan drag fires dozens of pointermove events a second, and
// routing that through zustand would re-render every block on every one of them.
// Module scope also keeps it clear of the React Compiler's rule against writing
// through a ref you were handed as a prop.
const view = {
  /** Eased yaw in radians, chasing `turn * 90°`. */
  angle: 0,
  /** Focus offset from the walker, in world units. Survives a mode switch. */
  panX: 0,
  panZ: 0,
}

/* ------------------------------------------------------------ boundary */
// A visible cage around the buildable volume. You cannot build outside it,
// so you should be able to see it.
function Boundary({ bounds }: { bounds: Bounds }) {
  const w = bounds.x1 - bounds.x0 + 1
  const d = bounds.z1 - bounds.z0 + 1
  const h = bounds.height
  const geo = useMemo(() => new THREE.BoxGeometry(w, h, d), [w, h, d])
  const centre: [number, number, number] = [
    bounds.x0 + w / 2,
    h / 2,
    bounds.z0 + d / 2,
  ]

  return (
    <>
      <mesh position={[centre[0], 0.004, centre[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[w, d]} />
        {/* depthWrite off, and it matters. This tint and drei's Grid are both
            transparent, sit 2mm apart, and share a centre, so three's back-to-front
            sort between them flips as the camera orbits. Whenever the tint won and
            drew first it stamped depth across the whole plot, and the grid just
            below failed the depth test — grid lines vanishing inside the room only. */}
        <meshBasicMaterial color="#4f7f96" transparent opacity={0.09} depthWrite={false} />
      </mesh>
      <lineSegments position={centre}>
        <edgesGeometry args={[geo]} />
        <lineBasicMaterial color="#4f7f96" transparent opacity={0.5} />
      </lineSegments>
    </>
  )
}

/* --------------------------------------------------------------- pads */
function Pads() {
  const current = useWorld((s) => s.current)
  const portals = useWorld((s) => s.portals)
  const zones = useWorld((s) => s.zones)

  const here = portals.flatMap((p) => {
    const mine = p.a.zone === current ? p.a : p.b.zone === current ? p.b : null
    if (!mine) return []
    const other = mine === p.a ? p.b : p.a
    return [{ id: p.id, pad: mine, label: zones[other.zone]?.name ?? '???' }]
  })

  return (
    <>
      {here.map(({ id, pad, label }) => (
        <group key={id} position={[pad.x + 0.5, 0, pad.z + 0.5]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
            <circleGeometry args={[0.62, 24]} />
            <meshBasicMaterial color="#e8b04b" />
          </mesh>
          <Text
            position={[0, 0.02, 0.95]}
            rotation={[-Math.PI / 2, 0, 0]}
            fontSize={0.42}
            color="#2f3d4f"
            anchorX="center"
          >
            {label}
          </Text>
        </group>
      ))}
    </>
  )
}

/* ------------------------------------------------------------- walker */
function Walker({ pos }: { pos: React.RefObject<THREE.Vector3> }) {
  const body = useRef<THREE.Group>(null)
  const cooling = useRef(false)
  const [, getKeys] = useKeyboardControls<Controls>()

  const current = useWorld((s) => s.current)
  const spawn = useWorld((s) => s.spawn)

  const fwd = useMemo(() => new THREE.Vector3(), [])
  const side = useMemo(() => new THREE.Vector3(), [])
  const move = useMemo(() => new THREE.Vector3(), [])

  // Land on the destination pad after a teleport.
  useEffect(() => {
    if (!spawn || !pos.current) return
    pos.current.set(spawn.x + 0.5, 0, spawn.z + 0.5)
    cooling.current = true
    useWorld.getState().clearSpawn()
  }, [spawn, pos])

  useFrame((_, delta) => {
    // drei's KeyboardControls keeps listening behind the catalog overlay, so
    // without this the walker wanders off while you browse.
    const open = useWorld.getState().catalogOpen
    const { forward, backward, left, right } = open
      ? { forward: false, backward: false, left: false, right: false }
      : getKeys()

    // Live camera yaw, not the target, so the controls turn with the view rather
    // than snapping ahead of it. Rig mounts after this, so the value is one frame
    // stale — invisible at 60fps, and NOT worth fixing with useFrame's priority
    // argument, which switches R3F out of automatic rendering entirely.
    const off = offsetAt(view.angle)
    fwd.set(-off.x, 0, -off.z).normalize()
    side.crossVectors(fwd, UP).normalize()

    move.set(0, 0, 0)
    move.addScaledVector(fwd, Number(forward) - Number(backward))
    move.addScaledVector(side, Number(right) - Number(left))

    // Walking re-centres the view. Whatever pan was set up in hand mode eases
    // back to zero the moment you drive the walker, so it can never be left
    // stranded off-screen — and no explicit recentre control is needed.
    if (move.lengthSq() > 0) {
      view.panX = THREE.MathUtils.damp(view.panX, 0, 6, delta)
      view.panZ = THREE.MathUtils.damp(view.panZ, 0, 6, delta)
    }

    if (move.lengthSq() > 0 && pos.current && body.current) {
      move.normalize()
      // Cap the step so a delta spike (tab switch, stall) can't skip past a wall.
      const step = Math.min(SPEED * delta, 0.4)

      const zone = useWorld.getState().zones[current]
      if (zone) {
        const next = slide(zone, pos.current.x, pos.current.z, move.x * step, move.z * step)
        pos.current.set(next.x, pos.current.y, next.z)
      }

      body.current.rotation.y = Math.atan2(move.x, move.z)
    }
    if (body.current && pos.current) body.current.position.copy(pos.current)

    // Chunk-scoped loading and channel subscriptions follow the walker. Safe to
    // call every frame: it compares two integers and returns unless we just
    // crossed a chunk boundary.
    if (pos.current) useWorld.getState().observe(pos.current.x, pos.current.z)

    // Teleport: step onto a pad. The cooldown clears only once you have
    // walked off the destination pad, or you would bounce forever.
    if (!pos.current) return
    const { portals, goTo } = useWorld.getState()
    let onAnyPad = false

    for (const p of portals) {
      const mine = p.a.zone === current ? p.a : p.b.zone === current ? p.b : null
      if (!mine) continue
      const dx = pos.current.x - (mine.x + 0.5)
      const dz = pos.current.z - (mine.z + 0.5)
      const near = dx * dx + dz * dz < 0.36

      if (near) onAnyPad = true
      if (near && !cooling.current) {
        const other = mine === p.a ? p.b : p.a
        goTo(other.zone, other.x, other.z)
        return
      }
    }
    if (!onAnyPad) cooling.current = false
  })

  return (
    <group ref={body}>
      <mesh position={[0, 0.55, 0]} castShadow>
        <capsuleGeometry args={[0.22, 0.5, 4, 12]} />
        <meshLambertMaterial color="#2f3d4f" />
      </mesh>
      <mesh position={[0, 0.62, 0.24]}>
        <boxGeometry args={[0.12, 0.12, 0.12]} />
        <meshLambertMaterial color="#e8b04b" />
      </mesh>
    </group>
  )
}

/* --------------------------------------------------------------- rig */
function Rig({ pos }: { pos: React.RefObject<THREE.Vector3> }) {
  const cam = useRef<THREE.OrthographicCamera>(null)
  const turn = useWorld((s) => s.turn)
  const zoom = useWorld((s) => s.zoom)
  const setZoom = useWorld((s) => s.setZoom)
  const { gl } = useThree()

  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      // Read through getState so the listener never closes over a stale zoom.
      setZoom(useWorld.getState().zoom * (e.deltaY > 0 ? 0.9 : 1.1))
    }
    const el = gl.domElement
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [gl, setZoom])

  // The store owns zoom; push it at the camera. Setting `.zoom` alone does
  // nothing until the projection matrix is rebuilt.
  useEffect(() => {
    if (!cam.current) return
    cam.current.zoom = zoom
    cam.current.updateProjectionMatrix()
  }, [zoom])

  // Hand mode: left-drag slides the focus point across the plot.
  useEffect(() => {
    const el = gl.domElement
    const right = new THREE.Vector3()
    const up = new THREE.Vector3()
    let dragging = false

    const down = (e: PointerEvent) => {
      if (e.button !== 0 || useWorld.getState().mode !== 'hand') return
      dragging = true
      el.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!dragging || !cam.current) return

      // Screen axes as world directions, flattened onto the ground so a vertical
      // drag slides along the floor instead of burrowing into it.
      right.setFromMatrixColumn(cam.current.matrix, 0)
      up.setFromMatrixColumn(cam.current.matrix, 1)
      right.y = 0
      right.normalize()
      up.y = 0
      up.normalize()

      // drei sizes the ortho frustum in pixels, so world units per pixel is
      // exactly 1 / zoom. Negated so the world follows the cursor.
      const k = 1 / cam.current.zoom
      view.panX -= (e.movementX * right.x - e.movementY * up.x) * k
      view.panZ -= (e.movementX * right.z - e.movementY * up.z) * k
    }
    const end = (e: PointerEvent) => {
      dragging = false
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    }

    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('pointercancel', end)
    }
  }, [gl])

  useFrame((_, delta) => {
    if (!cam.current || !pos.current) return

    // Exponential ease. `damp` is framerate-independent, so this behaves the same
    // at 60 and 144fps where a plain lerp with a fixed alpha would not.
    view.angle = THREE.MathUtils.damp(view.angle, (turn * Math.PI) / 2, 6, delta)

    const fx = pos.current.x + view.panX
    const fz = pos.current.z + view.panZ
    const off = offsetAt(view.angle)

    cam.current.position.set(fx + off.x, off.y, fz + off.z)
    cam.current.lookAt(fx, 0, fz)
  })

  return <OrthographicCamera ref={cam} makeDefault zoom={zoom} near={0.1} far={300} />
}

/* ------------------------------------------------------------ blocks */
// Nothing is ever hidden: every block in the zone is drawn, in both modes. What
// you can see is what you can build on.
function Blocks({ paint }: { paint: Paint }) {
  const zone = useWorld((s) => s.zones[s.current])

  return (
    <group>
      {[...zone.blocks].map(([key, placed]) => {
        const [x, y, z] = key.split(',').map(Number)
        const comp = COMPONENT_BY_ID[placed.id]
        // A save can name a component this build does not have — a community
        // pack that was removed, say. Skip it rather than crashing the scene.
        if (!comp) return null
        return <Piece key={key} comp={comp} rot={placed.rot} x={x} y={y} z={z} {...paint} />
      })}
    </group>
  )
}

/* -------------------------------------------------------- footprints */
// A block with nothing under it reads as floating in this projection, and the
// real sun shadow is no help: the light comes in at an angle, so the shadow
// lands off to the side of the cell the block is actually over. Drop a square
// straight down instead — one per occupied column whose ground cell is empty.
// A column that already sits on the floor needs no marker, it touches the
// ground on its own.
function Footprints() {
  const zone = useWorld((s) => s.zones[s.current])

  const floating = useMemo(() => {
    const occupied = new Set<string>()
    const grounded = new Set<string>()
    // occupancy, not blocks: a 3x2 table has one anchor but six columns, and
    // all six want a marker when it is floating.
    for (const key of zone.occupancy.keys()) {
      const [x, y, z] = key.split(',').map(Number)
      const col = `${x},${z}`
      occupied.add(col)
      if (y === 0) grounded.add(col)
    }
    return [...occupied].filter((c) => !grounded.has(c))
  }, [zone.occupancy])

  return (
    <group>
      {floating.map((col) => {
        const [x, z] = col.split(',').map(Number)
        return (
          <mesh
            key={col}
            position={[x + 0.5, 0.005, z + 0.5]}
            rotation={[-Math.PI / 2, 0, 0]}
            // Never let the marker eat a click meant for the ground under it.
            raycast={() => null}
          >
            <planeGeometry args={[0.86, 0.86]} />
            <meshBasicMaterial color="#3f3c35" transparent opacity={0.34} />
          </mesh>
        )
      })}
    </group>
  )
}

function Ground({ paint }: { paint: Paint }) {
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow {...paint}>
        <planeGeometry args={[400, 400]} />
        <meshLambertMaterial color="#a8a293" />
      </mesh>
      <Grid
        args={[400, 400]}
        cellSize={1}
        cellThickness={1}
        cellColor="#7c7667"
        sectionSize={8}
        sectionThickness={2}
        sectionColor="#6f6a5e"
        // No fade. drei multiplies the grid alpha by pow(1 - dist/fadeDistance,
        // fadeStrength) measured from the camera, so the default quietly dims the
        // lines out toward the back of the plot. Strength 0 makes that term 1
        // everywhere; the big distance keeps it off the d == 0 edge case.
        fadeDistance={1000}
        fadeStrength={0}
        position={[0, 0.002, 0]}
      />
    </>
  )
}

/* -------------------------------------------------------------- paint */
// One held button = one stroke, and the two directions want opposite rules.
// Placing freezes `plane` — the surface you first touched — so a sweep stays
// flat instead of climbing onto the blocks it just laid down. Erasing has no
// plane at all: it takes whatever block is frontmost under the cursor, so a
// held right-drag eats through anything it crosses at any height.
type Stroke =
  // `sweep` is false for anything bigger than one cell. Dragging a conference
  // table across the floor laying down copies is not a gesture anyone wants.
  | { remove: false; plane: THREE.Plane; sweep: boolean }
  | { remove: true }

type Paint = {
  onPointerDown: (e: ThreeEvent<PointerEvent>) => void
  onPointerMove: (e: ThreeEvent<PointerEvent>) => void
}

// Placing steps off the surface, removing steps back through it.
const cellAt = (point: THREE.Vector3, normal: THREE.Vector3, remove: boolean) => {
  const p = point.clone().addScaledVector(normal, remove ? -0.5 : 0.5)
  return { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }
}

/* -------------------------------------------------------------- ghost */
// Shared, because two materials for the whole preview is plenty.
const GHOST_OK = new THREE.MeshLambertMaterial({
  color: '#f2efe9',
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
})
const GHOST_NO = new THREE.MeshLambertMaterial({
  color: '#c25a4a',
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
})

/**
 * Where the held piece would land, and whether it is allowed there. You cannot
 * aim a 3x2 table without this.
 *
 * It reads `hover` from the store rather than taking it as a prop so that a
 * pointer move re-renders this component alone — routing it through `Scene`
 * would drag every placed piece through reconciliation on every mouse twitch.
 */
function Ghost({ pos }: { pos: React.RefObject<THREE.Vector3> }) {
  const hover = useWorld((s) => s.hover)
  const selected = useWorld((s) => s.selected)
  const heldRot = useWorld((s) => s.heldRot)
  const mode = useWorld((s) => s.mode)
  const zone = useWorld((s) => s.zones[s.current])

  const comp = COMPONENT_BY_ID[selected]
  if (!hover || !comp || mode !== 'build') return null

  // Same predicate the click will use, so the preview cannot promise something
  // `applyEdit` then refuses.
  const { ok } = canPlace(zone, comp, heldRot, hover.x, hover.y, hover.z, {
    x: pos.current.x,
    z: pos.current.z,
  })
  const [W, , D] = footprint(comp, heldRot)

  return (
    <group>
      <Piece
        comp={comp}
        rot={heldRot}
        x={hover.x}
        y={hover.y}
        z={hover.z}
        material={ok ? GHOST_OK : GHOST_NO}
        raycast={() => null}
      />
      {/* A translucent piece floating over a busy floor is hard to read, so
          also outline the cells it would claim. */}
      <mesh
        position={[hover.x + W / 2, 0.008, hover.z + D / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
        raycast={() => null}
      >
        <planeGeometry args={[W - 0.08, D - 0.08]} />
        <meshBasicMaterial color={ok ? '#4f7f96' : '#c25a4a'} transparent opacity={0.4} />
      </mesh>
    </group>
  )
}

/* --------------------------------------------------------------- app */
function Scene() {
  const pos = useRef(new THREE.Vector3(4.5, 0, 6.5))
  const zone = useWorld((s) => s.zones[s.current])
  const enclosed = zone.id !== 'mall'

  const stroke = useRef<Stroke | null>(null)
  const hit = useMemo(() => new THREE.Vector3(), [])

  const paintCell = (cell: { x: number; y: number; z: number }, remove: boolean) => {
    const { applyEdit, selected, heldRot, current, notify } = useWorld.getState()

    if (remove) {
      // applyEdit resolves the cell to its owning anchor, so clicking any part
      // of a conference table takes the whole table.
      applyEdit({ kind: 'remove', zone: current, ...cell, at: Date.now() })
      return
    }

    const comp = COMPONENT_BY_ID[selected]
    if (!comp) return

    // The same predicate the ghost uses, so what you are shown and what you get
    // cannot disagree. Note this does not end the stroke — you can sweep out
    // over the edge and back in.
    const check = canPlace(zone, comp, heldRot, cell.x, cell.y, cell.z, {
      x: pos.current.x,
      z: pos.current.z,
    })

    if (!check.ok) {
      // Sweeping off the edge of the plot is routine during a drag and the
      // boundary cage already shows where it ends, so that one stays silent.
      if (check.reason !== 'That does not fit inside the room') notify(check.reason)
      return
    }

    applyEdit({
      kind: 'place',
      zone: current,
      ...cell,
      component: selected,
      rot: heldRot,
      at: Date.now(),
    })
  }

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    // Hand mode belongs to the pan handler on the canvas. onPointerMove needs no
    // guard: it bails on a null stroke, and no stroke ever starts here.
    if (useWorld.getState().mode !== 'build') return
    e.stopPropagation()
    if (!e.face) return

    const n = e.face.normal.clone().transformDirection(e.object.matrixWorld)
    const remove = e.nativeEvent.button === 2

    const comp = COMPONENT_BY_ID[useWorld.getState().selected]
    const sweep = !!comp && comp.size[0] === 1 && comp.size[1] === 1 && comp.size[2] === 1

    stroke.current = remove
      ? { remove: true }
      : {
          remove: false,
          sweep,
          plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, e.point),
        }

    paintCell(cellAt(e.point, n, remove), remove)
  }

  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    const s = stroke.current

    // No button held: just track which cell the next click would fill, so the
    // ghost has somewhere to stand.
    if (!s) {
      const { mode, setHover } = useWorld.getState()
      if (mode !== 'build' || !e.face) return setHover(null)
      e.stopPropagation()
      const n = e.face.normal.clone().transformDirection(e.object.matrixWorld)
      return setHover(cellAt(e.point, n, false))
    }

    e.stopPropagation()

    // Erasing follows the geometry. stopPropagation above means this is the
    // frontmost hit, so the block you can actually see is the one that goes —
    // whatever layer or structure it belongs to. Over bare ground the cell
    // lands at y = -1 and inBounds throws it away.
    if (s.remove) {
      if (!e.face) return
      const n = e.face.normal.clone().transformDirection(e.object.matrixWorld)
      paintCell(cellAt(e.point, n, true), true)
      return
    }

    // Placing ignores the hit and rides the frozen plane instead.
    if (!e.ray.intersectPlane(s.plane, hit)) return
    const cell = cellAt(hit, s.plane.normal, false)
    useWorld.getState().setHover(cell)
    // Multi-cell pieces land on the click that started the stroke and nothing
    // more; only 1x1x1 blocks paint as you drag.
    if (s.sweep) paintCell(cell, false)
  }

  // Release can land on the HUD or outside the window, so end the stroke there.
  useEffect(() => {
    const end = () => {
      stroke.current = null
    }
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('blur', end)
    return () => {
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('blur', end)
    }
  }, [])

  const paint: Paint = { onPointerDown, onPointerMove }

  return (
    <>
      <color attach="background" args={['#cfd6da']} />
      <hemisphereLight args={['#eef2f4', '#8a8578', 1.0]} />
      <directionalLight
        position={[24, 40, 18]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-40}
        shadow-camera-right={40}
        shadow-camera-top={40}
        shadow-camera-bottom={-40}
      />
      <Ground paint={paint} />
      <Boundary bounds={zone.bounds} />
      <Footprints />
      <Blocks paint={paint} />
      <Ghost pos={pos} />
      <Pads />
      <Walker pos={pos} />
      <Rig pos={pos} />
    </>
  )
}

/* --------------------------------------------------------------- held */
// What is in your hand, shown only for catalog pieces — the quick-pick swatches
// already highlight themselves, and being 1x1x1 they have no orientation worth
// reporting. A desk facing the wrong way is the easy mistake, so the footprint
// and the rotate affordance live here.
function Held() {
  const selected = useWorld((s) => s.selected)
  const heldRot = useWorld((s) => s.heldRot)
  const rotateHeld = useWorld((s) => s.rotateHeld)

  const comp = COMPONENT_BY_ID[selected]
  if (!comp || QUICK_PICKS.some((q) => q.id === comp.id)) return null

  const [W, , D] = footprint(comp, heldRot)

  return (
    <button className="swatch on" onClick={rotateHeld} title="Rotate (T)">
      <span className="chip" style={{ background: dominantColor(comp) }} />
      {comp.label}
      <span className="num">
        {W}×{D}
      </span>
      {comp.size[0] !== comp.size[2] && <span className="num">↻ T</span>}
    </button>
  )
}

function Hud() {
  const zones = useWorld((s) => s.zones)
  const current = useWorld((s) => s.current)
  const selected = useWorld((s) => s.selected)
  const select = useWorld((s) => s.select)
  const rotate = useWorld((s) => s.rotate)
  const mode = useWorld((s) => s.mode)
  const setMode = useWorld((s) => s.setMode)
  const zoom = useWorld((s) => s.zoom)
  const addRoom = useWorld((s) => s.addRoom)
  const save = useWorld((s) => s.save)
  const load = useWorld((s) => s.load)
  const clearZone = useWorld((s) => s.clearZone)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The catalog's search box is an input, so this also stops every shortcut
      // from firing while you type a component name.
      if (e.target instanceof HTMLInputElement) return
      const { setCatalog, catalogOpen, rotateHeld } = useWorld.getState()

      const i = Number(e.key) - 1
      if (QUICK_PICKS[i]) select(QUICK_PICKS[i].id)

      switch (e.key.toLowerCase()) {
        case 'q':
          return rotate(-1)
        case 'r':
          return rotate(1)
        case 'e':
          return setCatalog(!catalogOpen)
        case 't':
          return rotateHeld()
        case 'escape':
          return setCatalog(false)
        case 'o':
          return save()
        case 'p':
          return load()
        case 'h':
          return setMode('hand')
        case 'b':
          return setMode('build')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [select, rotate, save, load, setMode])

  return (
    <div className="hud">
      <Notices />
      <div className="palette">
        {QUICK_PICKS.map((t, i) => (
          <button
            key={t.id}
            className={t.id === selected ? 'swatch on' : 'swatch'}
            onClick={() => select(t.id)}
          >
            <span className="chip" style={{ background: dominantColor(t) }} />
            <span className="num">{i + 1}</span>
            {t.label}
          </button>
        ))}
        <Held />
      </div>
      <div className="actions">
        <span className="readout">{zones[current].name}</span>
        <button className={mode === 'build' ? 'on' : undefined} onClick={() => setMode('build')}>
          🔨 B
        </button>
        <button className={mode === 'hand' ? 'on' : undefined} onClick={() => setMode('hand')}>
          ✋ H
        </button>
        <button onClick={() => rotate(-1)}>↺ Q</button>
        <button onClick={() => rotate(1)}>↻ R</button>
        <button onClick={() => useWorld.getState().setCatalog(true)}>📦 Catalog E</button>
        <span className="readout">Zoom {Math.round(zoom)}</span>
        <button onClick={() => addRoom(`Room ${Object.keys(zones).length}`)}>New room</button>
        <button onClick={save}>Save</button>
        <button onClick={load}>Load</button>
        <RoomSize />
        <button onClick={clearZone}>Clear room</button>
      </div>
      <p className="hint">
        WASD or arrows walk · E catalog, T rotate the piece · B build, H hand ·
        drag places, right-drag removes · hand-drag pans · scroll zooms ·
        Q/R turn · walk onto a gold pad to teleport
      </p>
    </div>
  )
}

/* ------------------------------------------------------------ notices */
// Each toast owns its own timer. A single effect over the whole list would reset
// every timer whenever a new one arrived, so an old message could hang around
// indefinitely while others kept coming.
function Notice({ id, text }: { id: number; text: string }) {
  const dismiss = useWorld((s) => s.dismiss)

  useEffect(() => {
    const t = setTimeout(() => dismiss(id), 2600)
    return () => clearTimeout(t)
  }, [id, dismiss])

  return <div className="notice">{text}</div>
}

function Notices() {
  const notices = useWorld((s) => s.notices)

  return (
    <div className="notices">
      {notices.map((n) => (
        <Notice key={n.id} id={n.id} text={n.text} />
      ))}
    </div>
  )
}

/* ---------------------------------------------------------- room size */
function RoomSize() {
  const zone = useWorld((s) => s.zones[s.current])
  const resizeZone = useWorld((s) => s.resizeZone)
  const ref = useRef<HTMLDialogElement>(null)

  const width = zone.bounds.x1 - zone.bounds.x0 + 1
  const depth = zone.bounds.z1 - zone.bounds.z0 + 1
  const [w, setW] = useState(String(width))
  const [d, setD] = useState(String(depth))

  const open = () => {
    // Reseed from the live bounds each time, in case the zone changed.
    setW(String(width))
    setD(String(depth))
    ref.current?.showModal()
  }

  const apply = () => {
    // resizeZone refuses and notifies if blocks would end up outside, so the
    // dialog stays open on failure with the numbers still in it.
    if (resizeZone(Number(w), Number(d))) ref.current?.close()
  }

  return (
    <>
      <button onClick={open}>Room size</button>
      <dialog ref={ref} className="sizer">
        <h2>{zone.name}</h2>
        <p>Footprint in cells. The origin corner stays put; the far edge moves.</p>
        <div className="fields">
          <label>
            Width
            <input
              type="number"
              min={2}
              max={60}
              value={w}
              onChange={(e) => setW(e.target.value)}
            />
          </label>
          <label>
            Depth
            <input
              type="number"
              min={2}
              max={60}
              value={d}
              onChange={(e) => setD(e.target.value)}
            />
          </label>
        </div>
        <p className="fine">Height is fixed at {zone.bounds.height} blocks.</p>
        <div className="row">
          <button onClick={() => ref.current?.close()}>Cancel</button>
          <button className="on" onClick={apply}>
            Apply
          </button>
        </div>
      </dialog>
    </>
  )
}

export default function App() {
  const mode = useWorld((s) => s.mode)

  return (
    <div
      className={mode === 'hand' ? 'stage panning' : 'stage'}
      onContextMenu={(e) => e.preventDefault()}
    >
      <KeyboardControls map={keyMap}>
        <Canvas shadows dpr={[1, 2]}>
          <Scene />
        </Canvas>
      </KeyboardControls>
      <Hud />
      <Catalog />
    </div>
  )
}
