// One phone and the things round it, drawn as they are looked at. One unit is one CSS px, and the origin is the middle of the window.
import * as THREE from 'three'
import type { Quad } from '../phone/homography.ts'
import { bib, block, leaf, phoneParts, pick, plate, screenPlane, streamer } from './shape.ts'
import { BODY, SCREEN } from './size.ts'
import { WORLDS, type Thing, type ThingName, type WorldId } from './worlds.ts'

/** Where the phone is held: its middle and its height in window px, and how it is turned, in radians. */
export interface Held { x: number, y: number, tall: number, rx: number, ry: number, rz: number }
/** What the page asks of a phone, drawn in depth or flat. */
export interface Stand {
  readonly el: HTMLElement
  onFrame: () => void
  /** Called when there is nothing left to draw with, and it hasn't come back. */
  onLost: () => void
  readonly world: WorldId
  isHeld: boolean
  /** Whether a hand can turn it. */
  readonly canTurn: boolean
  /** Its face is to us, and it isn't about to be something else. */
  readonly isFacing: boolean
  /** Facing us, and still enough to be read and used. */
  readonly isSettled: boolean
  resize(w: number, h: number): void
  hold(held: Held, isAtOnce?: boolean): void
  turnInto(world: WorldId, way?: number): void
  scatter(world: WorldId | null): void
  wear(world: WorldId): void
  push(v: number): void
  drag(dx: number, dy: number): void
  letGo(v: number): void
  point(x: number, y: number): void
  unpoint(): void
  quad(): Quad
  run(isOn: boolean): void
  warm(worlds: WorldId[]): Promise<void>
}
const KEYS = ['x', 'y', 'tall', 'rx', 'ry', 'rz'] as const
const TURN = Math.PI * 2, STEP = 1 / 240
/** Springs: how fast each settles, and how much is left of a swing (1 is none). */
const PACE: Record<(typeof KEYS)[number], [w: number, z: number]> = { x: [6.2, 0.86], y: [7.4, 0.9], tall: [6.4, 1], rx: [7, 0.7], ry: [4.7, 0.84], rz: [6, 0.62] }

interface Flying {
  mesh: THREE.Mesh
  /** Where it belongs, in phone heights from the middle of the phone, and how large. */
  at: THREE.Vector3
  size: number
  p: THREE.Vector3
  v: THREE.Vector3
  spin: THREE.Vector3
  scale: number
  pull: number
  phase: number
  isLeaving: boolean
}

/** Where things fly, in phone heights from its middle: across (away from the words), up, towards us, and how large. The first is near and cut off by the edge of the window; those towards the words only look out from behind the phone. */
type Spot = [across: number, up: number, near: number, large: number]
const BESIDE: Spot[] = [[0.43, -0.36, 0.3, 1.75], [0.37, 0.35, -0.24, 1.2], [-0.235, 0.36, -0.24, 1], [0.34, -0.02, -0.3, 0.75], [-0.24, -0.15, -0.3, 0.85], [0.26, 0.5, 0.1, 0.6], [-0.22, -0.46, 0.08, 0.7]]
/** With words on both sides of it, and with words above it. */
const BETWEEN: Spot[] = [[0.2, -0.46, -0.2, 0.95], [-0.25, 0.39, -0.2, 1.1], [0.24, 0.22, -0.3, 0.9], [-0.245, -0.2, -0.3, 0.95], [-0.2, -0.49, 0.1, 0.65], [0.2, 0.49, -0.1, 0.65], [0.245, -0.1, -0.3, 0.7]]
const UNDER: Spot[] = [[0.37, -0.36, 0.26, 1.35], [-0.36, -0.14, -0.2, 1.1], [0.35, 0.02, -0.3, 0.85], [-0.33, -0.44, 0.12, 0.8], [-0.3, 0.16, -0.3, 0.7], [0.27, 0.24, -0.3, 0.6], [0.25, -0.1, -0.3, 0.7]]

const SHAPES: Record<ThingName, () => THREE.BufferGeometry> = { pick, plate, leaf, streamer, bib, block }

/** The same numbers every visit: a scatter that was looked at, not left to luck. */
function chance(seed: number) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}

export class Scene implements Stand {
  readonly el: HTMLCanvasElement
  /** Called with each frame drawn. */
  onFrame: () => void = () => {}
  onLost: () => void = () => {}
  /** The picture on the glass. */
  world: WorldId = 'start'
  private readonly gl: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera()
  private readonly phone = new THREE.Group()
  private readonly glass: THREE.MeshPhysicalMaterial
  private readonly metal: THREE.MeshPhysicalMaterial
  private readonly back: THREE.MeshPhysicalMaterial
  private readonly shade: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private readonly pictures = new Map<string, THREE.Texture>()
  private readonly shapes = new Map<ThingName, THREE.BufferGeometry>()
  private readonly rooms = new Map<WorldId, THREE.Texture>()
  private pmrem: THREE.PMREMGenerator
  private isLost = false
  private missing = 0
  private flying: Flying[] = []
  private readonly now: Held = { x: 0, y: 0, tall: 700, rx: 0, ry: 0, rz: 0 }
  private readonly speed: Held = { x: 0, y: 0, tall: 0, rx: 0, ry: 0, rz: 0 }
  private readonly to: Held = { x: 0, y: 0, tall: 700, rx: 0, ry: 0, rz: 0 }
  /** Whole turns still to make. */
  private turns = 0
  private next: { world: WorldId, at: number } | null = null
  private w = 1
  private h = 1
  private far = 2600
  private frame = 0
  private then = 0
  private time = 0
  private readonly mouse = new THREE.Vector2(0, 0)
  private readonly lean = new THREE.Vector2(0, 0)
  private isMouse = false
  /** 0 when someone is using the phone: it holds still for them. */
  private sway = 1
  isHeld = false
  private isDragged = false
  /** Nothing moves by itself for whoever asked for less of it, so only what has changed is drawn. */
  private isDirty = true
  private readonly corner = new THREE.Vector3()

  constructor(private readonly isCalm: boolean) {
    this.gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.gl.toneMapping = THREE.NoToneMapping
    this.el = this.gl.domElement
    this.pmrem = new THREE.PMREMGenerator(this.gl)
    const parts = phoneParts()
    this.metal = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.27, clearcoat: 0.25, clearcoatRoughness: 0.3 })
    this.back = new THREE.MeshPhysicalMaterial({ metalness: 0.1, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.32 })
    this.glass = new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.16, specularIntensity: 0.25, clearcoat: 0.16, clearcoatRoughness: 0.05, emissive: 0xffffff, envMapIntensity: 0.5 })
    const dark = new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 })
    const seal = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.6 })
    const lens = new THREE.MeshPhysicalMaterial({ color: 0x05060c, roughness: 0.06, clearcoat: 1, emissive: 0x0a1030, emissiveIntensity: 0.4 })
    for (const [part, of] of [['glass', dark], ['seal', seal], ['metal', this.metal], ['back', this.back], ['lens', lens], ['plate', this.back]] as const) this.phone.add(new THREE.Mesh(parts[part], of))
    this.phone.add(new THREE.Mesh(screenPlane(), this.glass))
    this.scene.add(this.phone)
    const sun = new THREE.DirectionalLight(0xffffff, 1.7)
    sun.position.set(-900, 1400, 1600)
    this.scene.add(sun)
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadow(), transparent: true, depthWrite: false, opacity: 0.34 }))
    this.shade.renderOrder = -1
    this.scene.add(this.shade)
    this.dress('start')
    this.glass.emissiveMap = this.picture('start')
    // A phone's browser may take it all away while nobody looks, and give it back empty.
    this.el.addEventListener('webglcontextlost', () => {
      this.isLost = true
      this.miss()
    })
    this.el.addEventListener('webglcontextrestored', () => {
      this.isLost = false
      this.rooms.clear()
      this.pmrem = new THREE.PMREMGenerator(this.gl)
      this.dress(this.world)
      this.isDirty = true
    })
  }

  /** Not back after a while, with someone looking: it won't be. */
  private miss() {
    clearTimeout(this.missing)
    this.missing = window.setTimeout(() => { if (this.isLost && !document.hidden) this.onLost() }, 2500)
  }

  // ---- what is asked of it ----

  resize(w: number, h: number) {
    this.w = w
    this.h = h
    this.far = Math.max(1500, h * 2.5)
    // On a very large screen, no more than can be told apart.
    this.gl.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(8e6 / (w * h))))
    this.gl.setSize(w, h, false)
    this.camera.fov = (2 * Math.atan(h / 2 / this.far) * 180) / Math.PI
    this.camera.aspect = w / h
    this.camera.near = this.far * 0.2
    this.camera.far = this.far * 3
    this.camera.position.z = this.far
    this.camera.updateProjectionMatrix()
    this.isDirty = true
  }

  /** Where the phone should be held from now on. */
  hold(held: Held, isAtOnce = false) {
    Object.assign(this.to, held)
    this.isDirty = true
    if (!isAtOnce) return
    Object.assign(this.now, held)
    for (const k of KEYS) this.speed[k] = 0
    this.turns = 0
    if (this.next) this.wear(this.next.world)
  }

  /** The phone turns once round and comes back as something else. `way` is 1 or -1. */
  turnInto(world: WorldId, way = 1) {
    if ((this.next?.world ?? this.world) === world) return
    this.picture(WORLDS[world].picture)
    this.scatter(world)
    if (this.isCalm) return this.wear(world)
    // While it is still on its way to turning its back, that turn will do. After that it takes another, the same way round.
    if (!this.next) this.turns += TURN * (Math.sign(this.turns) || way)
    this.next = { world, at: this.turns }
  }

  /** The page going by takes it along a little. */
  push(v: number) { this.speed.rx += v }

  /** Turned by hand, as far as the hand goes. */
  drag(dx: number, dy: number) {
    this.isDragged = true
    this.now.ry += dx * 0.0085
    this.now.rx = Math.max(-0.9, Math.min(0.9, this.now.rx + dy * 0.004))
    this.speed.ry = this.speed.rx = 0
  }

  /** Thrown: it goes on round and always ends with its face to us. `v` is in px a second. */
  letGo(v: number) {
    this.isDragged = false
    this.isDirty = true
    if (this.isCalm) return
    this.speed.ry = v * 0.0085
    const off = this.now.ry - this.to.ry
    this.turns = Math.round((off + this.speed.ry * 0.22) / TURN) * TURN
    if (!this.next) return
    // It was about to be something else, and for that its back has to come round once more.
    const way = Math.sign(v || this.next.at)
    this.turns = way * TURN * Math.ceil((way * off + Math.PI) / TURN + 0.02)
    this.next.at = this.turns
  }

  point(x: number, y: number) {
    this.isMouse = true
    this.mouse.set(x - this.w / 2, this.h / 2 - y)
  }
  unpoint() { this.isMouse = false }

  get canTurn() { return !this.isCalm }
  get isFacing() { return !this.isLost && !this.next && !this.isDragged && !this.turns && Math.abs(this.now.ry - this.to.ry) < 0.6 }
  get isSettled() { return this.isFacing && Math.abs(this.speed.ry) < 0.5 && Math.abs(this.speed.x) + Math.abs(this.speed.tall) < 420 }

  /** The corners of the lit glass in the window. */
  quad(): Quad {
    const { w, h } = SCREEN, z = BODY.t / 2 + 0.004
    const at = (x: number, y: number) => {
      this.corner.set(x, y, z).applyMatrix4(this.phone.matrixWorld).project(this.camera)
      return { x: (this.corner.x * 0.5 + 0.5) * this.w, y: (0.5 - this.corner.y * 0.5) * this.h }
    }
    return [at(-w / 2, h / 2), at(w / 2, h / 2), at(w / 2, -h / 2), at(-w / 2, -h / 2)]
  }

  run(isOn: boolean) {
    if (isOn && this.isLost) this.miss()
    if (isOn && !this.frame) {
      this.then = 0
      this.frame = requestAnimationFrame(this.tick)
    } else if (!isOn && this.frame) {
      cancelAnimationFrame(this.frame)
      this.frame = 0
    }
  }

  /** Made ready before it is needed, so that nothing stops when it is. */
  async warm(worlds: WorldId[]) {
    for (const id of worlds) {
      await new Promise(done => setTimeout(done, 60))
      this.room(id)
      const t = this.picture(WORLDS[id].picture)
      await (t.userData['isIn'] as Promise<void>)
      this.gl.initTexture(t)
      for (const thing of WORLDS[id].things) this.shape(thing.name)
    }
  }

  // ---- how it does it ----

  private picture(name: string) {
    const had = this.pictures.get(name)
    if (had) return had
    let isIn: () => void
    const t = new THREE.TextureLoader().load(`/screens/${name}.webp`, () => { this.isDirty = true; isIn() })
    t.userData['isIn'] = new Promise<void>(done => { isIn = done })
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    this.pictures.set(name, t)
    return t
  }

  private shape(name: ThingName) {
    const had = this.shapes.get(name) ?? SHAPES[name]()
    this.shapes.set(name, had)
    return had
  }

  /** A studio in the world's own colour: two long lamps, a window and a floor that throws the colour back. */
  private room(world: WorldId) {
    const had = this.rooms.get(world)
    if (had) return had
    const { bg, pop } = WORLDS[world], s = new THREE.Scene(), base = new THREE.Color(bg)
    s.background = base.clone().multiplyScalar(0.55)
    const lamp = (colour: THREE.ColorRepresentation, power: number, x: number, y: number, z: number, w: number, h: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power), side: THREE.DoubleSide }))
      m.position.set(x, y, z)
      m.lookAt(0, 0, 0)
      s.add(m)
    }
    lamp('#ffffff', 9, -7, 3, 4, 2, 9)
    lamp('#ffffff', 5, 7, 1, 3, 1.2, 10)
    lamp('#ffffff', 7, 0, 9, 1, 9, 4)
    lamp('#ffffff', 2.4, 2, 2, 10, 5, 3)
    lamp(bg, 1.6, 0, -8, 0, 14, 14)
    lamp(pop, 1.4, 5, -3, -8, 8, 5)
    const t = this.pmrem.fromScene(s, 0.03).texture
    this.rooms.set(world, t)
    return t
  }

  private dress(world: WorldId) {
    const { metal, back } = WORLDS[world]
    this.scene.environment = this.room(world)
    this.metal.color.set(metal)
    this.back.color.set(back)
  }

  /** What is on the glass, and the colour of the rest. */
  wear(world: WorldId) {
    this.isDirty = true
    this.next = null
    this.world = world
    this.glass.emissiveMap = this.picture(WORLDS[world].picture)
    this.dress(world)
  }

  /** What is in the air flies off, and what belongs to the new world comes out from behind the phone. */
  scatter(world: WorldId | null) {
    this.isDirty = true
    for (const f of this.flying) {
      f.isLeaving = true
      f.v.addScaledVector(f.p.clone().sub(this.phone.position).setZ(0).normalize(), this.now.tall * (1.5 + f.pull * 0.12))
    }
    if (!world) return
    const { things } = WORLDS[world], lot = chance(7 + world.length * 31 + world.charCodeAt(0))
    // The words are over it, on both sides, or on the side it isn't.
    const isUnder = this.w < Math.max(641, this.h * 0.85), off = this.to.x / this.w, spots = isUnder ? UNDER : Math.abs(off) < 0.08 ? BETWEEN : BESIDE, side = isUnder || off > -0.08 ? 1 : -1
    let k = 0
    for (const thing of things) for (let i = 0; i < thing.many; i++, k++) {
      const [across, up, near, large] = spots[k % spots.length]!
      const f: Flying = {
        mesh: new THREE.Mesh(this.shape(thing.name), made(thing, i)),
        at: new THREE.Vector3(across * side, up, near),
        size: thing.size * large, p: this.phone.position.clone(), v: new THREE.Vector3(),
        spin: new THREE.Vector3(lot() - 0.5, lot() - 0.5, (lot() - 0.5) * 0.8), scale: this.isCalm ? 1 : 0, pull: 3.4 + lot() * 3.6, phase: lot() * TURN, isLeaving: false,
      }
      f.p.z -= 120
      f.mesh.rotation.set(lot() * TURN, lot() * TURN, lot() * TURN)
      if (thing.finish === 'glaze' || thing.name === 'bib' || thing.name === 'pick') f.mesh.rotation.set((lot() - 0.5) * 1.5, (lot() - 0.5) * 1.5, lot() * TURN)
      if (thing.name === 'bib') f.mesh.rotation.set(0, (lot() - 0.5) * 0.8, (lot() - 0.5) * 0.7)
      this.flying.push(f)
      this.scene.add(f.mesh)
    }
  }

  private readonly tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick)
    const dt = this.then ? Math.min(0.05, (now - this.then) / 1000) : 1 / 60
    this.then = now
    this.time += dt
    // Where there is no phone to see, nothing is drawn either.
    const isStill = this.isCalm || (this.to.y > this.h && Math.abs(this.now.y - this.to.y) < 6 && !this.flying.length)
    if (isStill && !this.isDirty) return
    this.step(dt)
    if (isStill) this.isDirty = this.flying.some(f => f.isLeaving)
    this.draw()
  }

  private step(dt: number) {
    this.sway += ((this.isHeld ? 0 : 1) - this.sway) * Math.min(1, dt * 7)
    this.lean.lerp(this.isMouse ? new THREE.Vector2((this.mouse.x - this.now.x) / this.w, (this.mouse.y - this.now.y) / this.h) : new THREE.Vector2(), Math.min(1, dt * 5))
    if (this.isCalm) Object.assign(this.now, this.to)
    else for (let left = dt; left > 1e-6; left -= STEP) {
      const h = Math.min(STEP, left)
      for (const k of KEYS) {
        if (this.isDragged && k[0] === 'r') continue
        const [w, z] = PACE[k], to = this.to[k] + (k === 'ry' ? this.turns : 0)
        this.speed[k] += (w * w * (to - this.now[k]) - 2 * w * z * this.speed[k]) * h
        this.now[k] += this.speed[k] * h
      }
    }
    // Its back is to us: now it can be something else.
    if (this.next) {
      const { at, world } = this.next, way = Math.sign(at)
      if (way * (this.now.ry - this.to.ry) >= way * at - Math.PI) this.wear(world)
    }
    // Whole turns look alike: once the last is nearly over it is taken off the count.
    if (!this.next && this.turns && Math.abs(this.now.ry - this.to.ry - this.turns) < 0.5) { this.now.ry -= this.turns; this.turns = 0 }

    const { x, y, tall, rx, ry, rz } = this.now, s = tall / BODY.h, t = this.time, calm = this.isCalm ? 0 : this.sway
    this.phone.position.set(x, y + Math.sin(t * 0.9) * 7 * calm, 0)
    this.phone.scale.setScalar(s)
    this.phone.rotation.set(rx - this.lean.y * 0.36 * calm + Math.sin(t * 0.7) * 0.015 * calm, ry + this.lean.x * 0.5 * calm, rz - this.speed.x * 0.00013 + Math.sin(t * 0.6 + 1) * 0.012 * calm)
    this.phone.updateMatrixWorld()
    // Its shadow, on the page behind it.
    const thin = Math.abs(Math.cos(this.phone.rotation.y))
    this.shade.position.set(x + tall * 0.05, y - tall * 0.075, -tall * 0.16)
    this.shade.scale.set(tall * (0.36 + 0.52 * thin), tall * 1.36, 1)
    this.shade.rotation.z = rz

    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i]!
      if (f.isLeaving) {
        f.v.multiplyScalar(Math.exp(-dt * 1.1))
        f.v.y -= tall * 0.9 * dt
        f.scale -= dt * 1.7
        if (f.scale <= 0 || this.isCalm) {
          this.scene.remove(f.mesh);
          (f.mesh.material as THREE.Material).dispose()
          this.flying.splice(i, 1)
          continue
        }
      } else {
        const bob = this.isCalm ? 0 : 1, to = new THREE.Vector3(f.at.x + bob * Math.sin(t * 0.8 + f.phase) * 0.012, f.at.y + bob * Math.cos(t * 0.66 + f.phase * 1.7) * 0.016, f.at.z).multiplyScalar(tall).add(this.phone.position)
        to.x += this.lean.x * f.at.z * tall * 0.5
        to.y += this.lean.y * f.at.z * tall * 0.5
        // They make way for the pointer.
        if (this.isMouse && !this.isCalm) {
          const dx = f.p.x - this.mouse.x, dy = f.p.y - this.mouse.y, near = Math.max(0, 1 - Math.hypot(dx, dy) / 190)
          if (near) f.v.add(new THREE.Vector3(dx, dy, 0).normalize().multiplyScalar(near * near * 5200 * dt))
        }
        // With less movement asked for it is there already.
        if (this.isCalm) f.p.copy(to)
        else f.v.addScaledVector(to.sub(f.p), f.pull * f.pull * dt).multiplyScalar(Math.exp(-dt * f.pull * 1.25))
        f.scale += (1 - f.scale) * Math.min(1, dt * 4.5)
      }
      f.p.addScaledVector(f.v, dt)
      f.mesh.position.copy(f.p)
      f.mesh.scale.setScalar(Math.max(0.0001, f.scale * f.size * tall * 0.9))
      const quick = 0.4 + Math.min(5, f.v.length() * 0.004)
      if (!this.isCalm) { f.mesh.rotation.x += f.spin.x * quick * dt; f.mesh.rotation.y += f.spin.y * quick * dt; f.mesh.rotation.z += f.spin.z * quick * dt }
    }
  }

  private draw() {
    this.gl.render(this.scene, this.camera)
    this.onFrame()
  }
}

/** The things' materials. */
function made(thing: Thing, i: number): THREE.Material {
  const color = thing.colours[i % thing.colours.length]!, side = THREE.DoubleSide
  if (thing.name === 'bib') return new THREE.MeshStandardMaterial({ map: number([1, 5, 27, 12][i % 4]!), roughness: 0.75, side, envMapIntensity: 0.7 })
  if (thing.finish === 'paper') return new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, clearcoat: 0.3, side })
  if (thing.finish === 'leaf') return new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.35, side })
  if (thing.finish === 'glaze') return new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, side })
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12 })
}

const printed = new Map<number, THREE.Texture>()
/** A runner's number, printed. */
function number(n: number) {
  const had = printed.get(n)
  if (had) return had
  const el = document.createElement('canvas')
  el.width = 300
  el.height = 230
  const c = el.getContext('2d')!
  c.fillStyle = '#fff'
  c.fillRect(0, 0, 300, 230)
  c.fillStyle = '#5B2BB5'
  c.fillRect(0, 0, 300, 44)
  c.fillStyle = '#3A0820'
  c.textAlign = 'center'
  c.font = '900 150px Archivo, sans-serif'
  c.fillText(String(n), 150, 188)
  c.fillStyle = '#c9c4d4'
  for (const [x, y] of [[16, 60], [284, 60], [16, 214], [284, 214]] as const) { c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill() }
  const t = new THREE.CanvasTexture(el)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  printed.set(n, t)
  return t
}

function shadow() {
  const el = document.createElement('canvas')
  el.width = 128
  el.height = 256
  const c = el.getContext('2d')!, d = c.createImageData(128, 256)
  for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) {
    const u = Math.max(0, Math.abs(x - 63.5) - 20) / 43, v = Math.max(0, Math.abs(y - 127.5) - 74) / 53, k = Math.max(0, 1 - Math.hypot(u, v))
    d.data[(y * 128 + x) * 4 + 3] = 255 * k * k * (3 - 2 * k)
  }
  c.putImageData(d, 0, 0)
  return new THREE.CanvasTexture(el)
}
