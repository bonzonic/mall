import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Grid, KeyboardControls, OrthographicCamera, Text, useKeyboardControls } from '@react-three/drei'
import * as THREE from 'three'
import { BLOCK_BY_ID, BLOCK_TYPES, inBounds, slide, useWorld, type Bounds } from './store'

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

const offsetFor = (turn: number) => BASE_OFFSET.clone().applyAxisAngle(UP, (turn * Math.PI) / 2)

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
        <meshBasicMaterial color="#4f7f96" transparent opacity={0.09} />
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

  const turn = useWorld((s) => s.turn)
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
    const { forward, backward, left, right } = getKeys()

    const off = offsetFor(turn)
    fwd.set(-off.x, 0, -off.z).normalize()
    side.crossVectors(fwd, UP).normalize()

    move.set(0, 0, 0)
    move.addScaledVector(fwd, Number(forward) - Number(backward))
    move.addScaledVector(side, Number(right) - Number(left))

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
  const { gl } = useThree()

  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (!cam.current) return
      e.preventDefault()
      cam.current.zoom = THREE.MathUtils.clamp(cam.current.zoom * (e.deltaY > 0 ? 0.9 : 1.1), 12, 140)
      cam.current.updateProjectionMatrix()
    }
    const el = gl.domElement
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [gl])

  useFrame(() => {
    if (!cam.current || !pos.current) return
    cam.current.position.copy(pos.current).add(offsetFor(turn))
    cam.current.lookAt(pos.current)
  })

  return <OrthographicCamera ref={cam} makeDefault zoom={38} near={0.1} far={300} />
}

/* ------------------------------------------------------------ blocks */
function Blocks({ paint }: { paint: Paint }) {
  const zone = useWorld((s) => s.zones[s.current])
  const viewHeight = useWorld((s) => s.viewHeight)

  return (
    <group>
      {[...zone.blocks].map(([key, typeId]) => {
        const [x, y, z] = key.split(',').map(Number)
        if (y > viewHeight) return null
        const type = BLOCK_BY_ID[typeId] ?? BLOCK_TYPES[1]
        return (
          <mesh
            key={key}
            position={[x + 0.5, y + 0.5, z + 0.5]}
            castShadow
            receiveShadow
            {...paint}
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshLambertMaterial
              color={type.color}
              transparent={type.opacity !== undefined}
              opacity={type.opacity ?? 1}
            />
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
        cellThickness={0.5}
        cellColor="#8d8779"
        sectionSize={8}
        sectionThickness={1}
        sectionColor="#6f6a5e"
        fadeDistance={90}
        position={[0, 0.002, 0]}
      />
    </>
  )
}

/* -------------------------------------------------------------- paint */
// One held button = one stroke. `plane` is the surface you first touched,
// frozen for the whole drag: every later cell comes from intersecting the
// pointer ray with it, so a sweep stays flat instead of climbing onto the
// blocks it just laid down.
type Stroke = { remove: boolean; plane: THREE.Plane }

type Paint = {
  onPointerDown: (e: ThreeEvent<PointerEvent>) => void
  onPointerMove: (e: ThreeEvent<PointerEvent>) => void
}

// Placing steps off the surface, removing steps back through it.
const cellAt = (point: THREE.Vector3, normal: THREE.Vector3, remove: boolean) => {
  const p = point.clone().addScaledVector(normal, remove ? -0.5 : 0.5)
  return { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }
}

/* --------------------------------------------------------------- app */
function Scene() {
  const pos = useRef(new THREE.Vector3(4.5, 0, 6.5))
  const zone = useWorld((s) => s.zones[s.current])
  const enclosed = zone.id !== 'mall'

  const stroke = useRef<Stroke | null>(null)
  const hit = useMemo(() => new THREE.Vector3(), [])

  const paintCell = (cell: { x: number; y: number; z: number }, remove: boolean) => {
    const { applyEdit, selected, current } = useWorld.getState()
    // applyEdit re-checks bounds itself; this just avoids the pointless call.
    // Note it does not end the stroke — you can sweep out and back in.
    if (!inBounds(zone.bounds, cell.x, cell.y, cell.z)) return

    if (remove) applyEdit({ kind: 'remove', zone: current, ...cell, at: Date.now() })
    else applyEdit({ kind: 'place', zone: current, ...cell, block: selected, at: Date.now() })
  }

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    if (!e.face) return

    const n = e.face.normal.clone().transformDirection(e.object.matrixWorld)
    const remove = e.nativeEvent.button === 2

    stroke.current = {
      remove,
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, e.point),
    }
    paintCell(cellAt(e.point, n, remove), remove)
  }

  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    const s = stroke.current
    if (!s) return
    e.stopPropagation()
    // Whatever mesh reported this move, the ray is the same — so the frozen
    // plane, not the hit geometry, decides the cell.
    if (!e.ray.intersectPlane(s.plane, hit)) return
    paintCell(cellAt(hit, s.plane.normal, s.remove), s.remove)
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
      <Blocks paint={paint} />
      <Pads />
      <Walker pos={pos} />
      <Rig pos={pos} />
    </>
  )
}

function Hud() {
  const zones = useWorld((s) => s.zones)
  const current = useWorld((s) => s.current)
  const selected = useWorld((s) => s.selected)
  const select = useWorld((s) => s.select)
  const viewHeight = useWorld((s) => s.viewHeight)
  const setViewHeight = useWorld((s) => s.setViewHeight)
  const rotate = useWorld((s) => s.rotate)
  const addRoom = useWorld((s) => s.addRoom)
  const save = useWorld((s) => s.save)
  const load = useWorld((s) => s.load)
  const clearZone = useWorld((s) => s.clearZone)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      const i = Number(e.key) - 1
      if (BLOCK_TYPES[i]) select(BLOCK_TYPES[i].id)
      if (e.key === 'q' || e.key === 'Q') rotate(-1)
      if (e.key === 'e' || e.key === 'E') rotate(1)
      if (e.key === 'r' || e.key === 'R') setViewHeight(useWorld.getState().viewHeight + 1)
      if (e.key === 'f' || e.key === 'F') setViewHeight(useWorld.getState().viewHeight - 1)
      if (e.key === 'o' || e.key === 'O') save()
      if (e.key === 'p' || e.key === 'P') load()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [select, rotate, setViewHeight, save, load])

  return (
    <div className="hud">
      <div className="palette">
        {BLOCK_TYPES.map((t, i) => (
          <button
            key={t.id}
            className={t.id === selected ? 'swatch on' : 'swatch'}
            onClick={() => select(t.id)}
          >
            <span className="chip" style={{ background: t.color }} />
            <span className="num">{i + 1}</span>
            {t.label}
          </button>
        ))}
      </div>
      <div className="actions">
        <span className="readout">{zones[current].name}</span>
        <button onClick={() => rotate(-1)}>↺ Q</button>
        <button onClick={() => rotate(1)}>↻ E</button>
        <span className="readout">Cutaway {viewHeight}</span>
        <button onClick={() => setViewHeight(viewHeight - 1)}>−</button>
        <button onClick={() => setViewHeight(viewHeight + 1)}>+</button>
        <button onClick={() => addRoom(`Room ${Object.keys(zones).length}`)}>New room</button>
        <button onClick={save}>Save</button>
        <button onClick={load}>Load</button>
        <button onClick={clearZone}>Clear room</button>
      </div>
      <p className="hint">
        WASD or arrows walk · drag places · right-drag removes · scroll zooms ·
        Q/E turn · R/F cutaway · walk onto a gold pad to teleport
      </p>
    </div>
  )
}

export default function App() {
  return (
    <div className="stage" onContextMenu={(e) => e.preventDefault()}>
      <KeyboardControls map={keyMap}>
        <Canvas shadows dpr={[1, 2]}>
          <Scene />
        </Canvas>
      </KeyboardControls>
      <Hud />
    </div>
  )
}
