// The film cut again for the site, where a hand on the page is what moves it. Between the stops the picture goes with the scrolling;
// at a stop the camera stands square to the phone, the page lays the live app on the glass, and only the air goes on moving, round and round.
import * as THREE from 'three'
import { tempo, BEAT, V, lerp, clamp, part, inOut, soft, curve, deg, seenAt } from './ease.js'
import { createA, A, TOP } from './worldA.js'
import { createB, B } from './worldB.js'
import { createC, C } from './worldC.js'
import { createD, D } from './worldD.js'
import { createE, E, MORE, NOTES } from './worldE.js'
import { createG, G } from './worldG.js'
import { createH, H } from './worldH.js'
import { surface, hex, glsl } from './shade.js'
import { slab } from './phone.js'
import { CAST } from './engine.js'
import { FLECKS, turned } from './worldC.js'

export const FPS = 30, LOOP = 96, SEAM = 14 // a stop comes round every 96 frames; its last 14 melt into the ones before its first
tempo.loop = LOOP / FPS
const T = u => u * BEAT

/** The world stands still at `at` and everything from there on comes `sec` later; the camera's own path does not know. */
function wait(world, at, sec, keys) {
  for (const k of keys) world[k] += sec
  const before = world.cam
  world.cam = t => before(t < at ? t : Math.max(at, t - sec))
  world.wait += sec
}
const HOLD = { A: A.slam + 1.5, B: B.done + 4.7, C: C.hit + 1.35, D: T(47.05), E: T(57.0), F: 0 }
wait(A, A.slam + 0.5, 1.1, ['dive', 'strum', 'chord', 'strum2', 'fly', 'end'])
wait(B, B.done + 0.5, 4.3, ['into', 'end'])
wait(C, C.hit + 0.7, 0.75, ['turn', 'end'])
wait(D, D.pour - 0.1, 0.95, ['pour', 'dark', 'end'])
wait(E, T(57.0), 0.2, ['tap', 'ask', 'add', 'flip', 'out', 'end'])
MORE.forEach((t, i) => { MORE[i] = t + 0.2 })
NOTES.forEach((t, i) => { NOTES[i] = t + 0.2 })
HOLD.F = E.flip + 3.1
wait(E, HOLD.F - 0.2, 1.4, ['out', 'end'])

/** Time through a move: [frame, when] pairs with an even line through them. */
const through = pairs => { const c = curve(pairs.map(([k, t]) => [k, { t }]), true); return k => c(clamp(k, pairs[0][0], pairs.at(-1)[0])).t }

// Where the camera stands at each stop, measured on the phone itself: turned to its side, raised over it, how much of the picture's height the glass takes, and where its middle is (−1 to 1).
const STAND = {
  A: { wide: { yaw: 16, pitch: -27, roll: -3, size: 0.86, x: 0.36, y: 0.02 }, tall: { yaw: 6, pitch: -14, size: 0.62, x: 0, y: -0.24 }, fov: 30, lens: 0.05 },
  B: { wide: { yaw: -15, pitch: -9, roll: 1.5, size: 0.80, x: -0.38, y: 0.02 }, tall: { yaw: -7, pitch: -9, size: 0.62, x: 0, y: -0.24 }, fov: 34, lens: 0.16 },
  C: { wide: { yaw: 14, pitch: 7, roll: -1.5, size: 0.80, x: 0.38, y: 0 }, tall: { yaw: 7, pitch: 6, size: 0.62, x: 0, y: -0.24 }, fov: 32, lens: 0.12 },
  D: { wide: { yaw: -14, pitch: -7, roll: 1, size: 0.80, x: -0.38, y: -0.02 }, tall: { yaw: -7, pitch: -7, size: 0.62, x: 0, y: -0.24 }, fov: 38, lens: 0.09 },
  E: { wide: { yaw: 12, pitch: 2, roll: 0, size: 0.80, x: 0.38, y: 0 }, tall: { yaw: 6, pitch: 2, size: 0.62, x: 0, y: -0.24 }, fov: 32, lens: 0.07 },
  F: { wide: { yaw: -9, pitch: -7, roll: 0, size: 0.80, x: 0.38, y: -0.02 }, tall: { yaw: -5, pitch: -7, size: 0.62, x: 0, y: -0.24 }, fov: 34, lens: 0.04 },
}

// The opening, where she comes up out of the sea: the film's own shot, moved aside to leave room for words.
const SEA = { wide: { fov: 36, shift: [0.40, -0.10] }, tall: { fov: 58, shift: [0.02, 0.10] } }

// What the page writes on, in the worlds that have something to write on: where its middle is in the stop's picture (−1 to 1), how wide it is there, how far behind the phone, how it is turned.
// `page` is the size of the writing on it, in the page's own pixels.
const SIGNS = {
  B: { wide: { x: 0.45, y: 0.14, w: 0.44, ratio: 0.60, deep: 0.74, yaw: 9 }, tall: { x: 0, y: 0.60, w: 0.86, ratio: 0.42, deep: 1.12, yaw: 0 }, make: scoreboard },
  C: { wide: { x: -0.47, y: 0.02, w: 0.47, ratio: 1, deep: 1.05, yaw: 0 }, tall: { x: 0, y: 0.60, w: 1.10, ratio: 1, deep: 1.10, yaw: 0 }, make: plate },
  D: { wide: { x: 0.47, y: 0.10, w: 0.40, ratio: 0.60, deep: 0.96, yaw: 10, roll: -2 }, tall: { x: 0, y: 0.68, w: 0.84, ratio: 0.40, deep: 0.66, yaw: 4, roll: -1 }, make: plank },
}
const cast = m => { m.layers.enable(CAST); return m }
/** A board of lamps in a steel frame, on two legs. */
function scoreboard(g, w, h) {
  const steel = surface({ skin: 's.albedo=vec3(.05,.02,.04); s.metal=.7; s.rough=.34; s.f0=vec3(.3); s.coat=.4; s.coatRough=.2;' })
  const lamps = surface({ skin: `vec2 k=vO.xy*2.6, f=fract(k)-.5; float fw=fwidth(k.x); float dot_=smoothstep(.40+fw,.40-fw,length(f))*smoothstep(1.2,.25,fw); float up=smoothstep(${(-h / 2).toFixed(2)},${(h / 2).toFixed(2)},vO.y); s.albedo=vec3(.012,.003,.008); s.emit=mix(vec3(.020,.003,.012),vec3(.115,.016,.060)*(.65+.6*up),dot_); s.rough=.25; s.coat=1.; s.coatRough=.10; s.fog=0.;` })
  const back = cast(new THREE.Mesh(slab(w + 1.6, h + 1.6, 1.3, 1.6, 0.3, 10), steel)), front = new THREE.Mesh(slab(w, h, 0.7, 0.16, 0.05, 8), lamps)
  back.position.z = -1.66
  g.add(back, front)
  for (const x of [-1, 1]) { const leg = cast(new THREE.Mesh(new THREE.BoxGeometry(1.1, 90, 1.1), steel)); leg.position.set(x * w * 0.31, -h / 2 - 45, -1.2); g.add(leg) }
}
/** One plate far bigger than the others, with nothing on it yet. */
function plate(g, w) {
  const m = cast(new THREE.Mesh(turned(90, 200), surface({ two: true, fragHead: FLECKS, skin: `float r=length(vO.xy); bool front=vON.z>=0.; vec3 pink=${glsl(hex('#FF9DC2'))}; float ring=smoothstep(.012,.0,abs(r-1.30)-.012);
    s.albedo=front?mix(pink,${glsl(hex('#1F45B5'))},ring*.9):vec3(.92); float isRim=smoothstep(1.58,1.6,r); s.albedo=mix(s.albedo,vec3(.95),isRim*float(front));
    float f=flecks(vO.xy*1.9+3.,3.1); s.albedo=mix(s.albedo,isRim>.5?vec3(.95):${glsl(hex('#1F45B5'))},smoothstep(.02,-.02,f)*.4*(isRim>.5?1.:step(1.34,r)));
    s.emit=s.albedo*.16; s.rough=.35; s.coat=1.; s.coatRough=.03;` })))
  m.scale.setScalar(w / 3.5)
  g.add(m)
}
/** A painted board on two strings that go up into the tree. */
function plank(g, w, h) {
  const wood = surface({ skin: `float grain=fbm(vec2(vO.x*.35,vO.y*5.)+3.)*.6+noise(vec2(vO.x*1.1,vO.y*26.))*.4; float wear=smoothstep(.66,.80,fbm(vO.xy*vec2(.9,2.4)+7.)); vec3 paint=${glsl(hex('#F6F1DF'))}*(.93+.10*grain); s.albedo=mix(paint,${glsl(hex('#8a6a42'))}*(.6+.7*grain),wear*.55); s.emit=s.albedo*vec3(.60,.62,.46); s.rough=.62; s.f0=vec3(.03); s.N=normalize(s.N+vec3(0.,(grain-.5)*.10,0.));` })
  const m = cast(new THREE.Mesh(slab(w, h, 0.22, 0.26, 0.05, 6), wood))
  m.position.z = -0.26
  g.add(m)
  const cord = surface({ skin: `s.albedo=${glsl(hex('#c9b386'))}*(.7+.5*sin(vO.y*60.+vO.x*40.)); s.emit=s.albedo*.35; s.rough=.9;` }), peg = surface({ skin: `s.albedo=${glsl(hex('#3b2a16'))}; s.rough=.8;` })
  for (const x of [-1, 1]) {
    const line = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 40, 8), cord)), hole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 20).rotateX(Math.PI / 2), peg)
    line.position.set(x * w * 0.42, h / 2 - 0.16 + 20, 0.02); hole.position.set(x * w * 0.42, h / 2 - 0.17, 0.01)
    g.add(line, hole)
  }
}

const UP = V(0, 1, 0), m4 = new THREE.Matrix4()
/** A lens that is not shaken about, to ask a world where things are. */
const STILL = { time: 0.5, lens: [0, 0], pixel: [0, 0], key: [0, 0], dome: V(0, 1, 0), glow: [0.5, 0.5] }
const turnOf = v => { const q = new THREE.Quaternion().setFromRotationMatrix(m4.lookAt(v.eye, v.at, v.up ?? UP)); return v.roll ? q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), v.roll)) : q }
/** A view between two others. */
function between(a, b, k) {
  if (k <= 0) return a
  if (k >= 1) return b
  const q = turnOf(a).slerp(turnOf(b), k), eye = a.eye.clone().lerp(b.eye, k), sa = a.shift ?? [0, 0], sb = b.shift ?? [0, 0]
  return {
    ...b, eye, at: eye.clone().add(V(0, 0, -10).applyQuaternion(q)), up: UP.clone().applyQuaternion(q), roll: 0, near: Math.min(a.near ?? 0.02, b.near ?? 0.02), far: Math.max(a.far ?? 400, b.far ?? 400),
    fov: lerp(a.fov, b.fov, k), focus: Math.exp(lerp(Math.log(a.focus ?? 10), Math.log(b.focus ?? 10), k)), lens: lerp(a.lens ?? 0, b.lens ?? 0, k), shift: [lerp(sa[0], sb[0], k), lerp(sa[1], sb[1], k)],
  }
}

export async function createSite(engine) {
  const q = new URLSearchParams(location.search), only = q.get('only'), isTall = engine.H > engine.W, aspect = engine.W / engine.H, worlds = {}
  const need = w => !only || only.includes(w)
  if (need('A')) worlds.A = await createA()
  if (need('C') || need('B')) worlds.C = await createC()
  if (need('B')) worlds.B = await createB(worlds.C, isTall)
  if (need('D')) worlds.D = await createD()
  if (need('E')) worlds.E = await createE()
  if (need('G')) worlds.G = await createG()
  if (need('H')) worlds.H = await createH()
  H.tall = isTall
  const facts = { A, B, C, D, E, G, H }
  for (const w of Object.values(worlds)) for (const g of [...(w.parts.words ?? []), w.parts.birds]) g?.traverse(o => o.layers.disableAll())
  if (worlds.A) { worlds.A.parts.name.traverse(o => o.layers.disableAll()); worlds.A.parts.sun.uniforms.uGhost.value = 1 }
  if (worlds.H) worlds.H.parts.sun.uniforms.uGhost.value = 1

  /** The view from a stop, from where the phone is at that moment. */
  function stand(name) {
    const s = STAND[name], at = s[isTall ? 'tall' : 'wide'], phone = worlds[name === 'F' ? 'E' : name].parts.phone
    phone.updateWorldMatrix(true, false)
    const m = phone.matrixWorld, right = V().setFromMatrixColumn(m, 0), scale = right.length(), up = V().setFromMatrixColumn(m, 1).normalize(), face = V().setFromMatrixColumn(m, 2).normalize()
    right.normalize()
    const c = V(0, 0, TOP).applyMatrix4(m), d = (8.44 * scale) / (2 * Math.tan(deg(s.fov / 2)) * at.size), y = deg(at.yaw), p = deg(at.pitch)
    const eye = c.clone().addScaledVector(face, d * Math.cos(y) * Math.cos(p)).addScaledVector(right, d * Math.sin(y) * Math.cos(p)).addScaledVector(up, d * Math.sin(p))
    const f = c.clone().sub(eye).normalize(), side = V().crossVectors(f, up).normalize(), top = V().crossVectors(side, f), roll = deg(at.roll ?? 0)
    return { eye, at: c, up: top.multiplyScalar(Math.cos(roll)).addScaledVector(side, Math.sin(roll)), roll: 0, fov: s.fov, focus: d, lens: s.lens * scale, shift: [at.x, at.y], near: Math.min(0.5, d * 0.01), far: 900 }
  }
  const signs = {}
  for (const [name, at] of Object.entries(SIGNS)) {
    const world = worlds[name], fact = facts[name]
    if (!world) continue
    fact.air = 0
    world.at(HOLD[name], STILL)
    const s = at[isTall ? 'tall' : 'wide'], v = stand(name), f = v.at.clone().sub(v.eye).normalize(), right = V().crossVectors(f, v.up).normalize(), up = V().crossVectors(right, f), d = v.focus * s.deep, high = d * Math.tan(deg(v.fov / 2)), wide = high * aspect
    const g = new THREE.Group(), w = s.w * 2 * wide, h = w * s.ratio
    g.position.copy(v.eye).addScaledVector(f, d).addScaledVector(right, (s.x - v.shift[0]) * wide).addScaledVector(up, (s.y - v.shift[1]) * high)
    g.quaternion.setFromRotationMatrix(m4.makeBasis(right, up, f.clone().negate()))
    // It faces the eye as if the eye were straight before it, then turns a little.
    g.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, deg(s.yaw ?? 0), deg(s.roll ?? 0), 'ZYX')))
    at.make(g, w, h)
    if (name === 'D') D.eye.copy(v.eye)
    world.scene.add(g)
    signs[name] = { g, w, h }
  }
  /** A tall picture sees less to its sides: the film's own shots open up for it. */
  const open = v => (isTall ? { ...v, fov: (2 * Math.atan(Math.tan(deg(v.fov / 2)) * 1.32) * 180) / Math.PI } : v)
  /** It also stands further back from a phone, `far` times, and looks at its middle, as much as `mid` says. */
  function stepBack(v, far, mid, spot) {
    const f = v.at.clone().sub(v.eye).normalize(), eye = v.eye.clone().addScaledVector(f, -(far - 1) * (v.focus ?? 10))
    const out = { ...v, eye, at: eye.clone().addScaledVector(f, 10), focus: (v.focus ?? 10) * far, lens: (v.lens ?? 0) * far }, p = seenAt(out, spot, aspect)
    return { ...out, shift: [-p.x * mid, (-0.16 - p.y) * mid * 0.8] }
  }

  // ------------------------------------------------------------ the cut. `story`: [world, first frame, [[frame, when], ...]]; `from` and `to`: the stops at its ends and how many frames it takes to leave and to arrive.
  const list = [
    { name: 'sea', loop: true, story: [['A', 0, [[0, T(5.15)], [1, T(5.15)]]]] },
    { name: 'rise', frames: 156, story: [['A', 0, [[0, T(5.15)], [26, T(8.3)], [40, T(9.4)], [62, T(13.5)], [72, T(14.7)], [128, T(21.6)], [140, A.slam + 0.35], [155, HOLD.A]]]], to: ['A', 34], tall: k => [lerp(1, 2.1, soft(part(k, 14, 26))) - 0.6 * soft(part(k, 62, 80)), soft(part(k, 16, 30))] },
    { name: 'guitar', loop: true, stop: 'A', story: [['A', 0, [[0, HOLD.A], [1, HOLD.A]]]] },
    { name: 'strings', frames: 138, story: [['A', 0, [[0, HOLD.A], [8, A.dive], [46, A.fly - 0.2], [58, T(28.7) + A.wait]]], ['B', 58, [[58, B.from], [84, T(31.4)], [108, B.done], [120, B.done + 0.9], [137, HOLD.B]]]], from: ['A', 22], to: ['B', 34] },
    { name: 'stadium', loop: true, stop: 'B', story: [['B', 0, [[0, HOLD.B], [1, HOLD.B]]]] },
    { name: 'plates', frames: 124, story: [['B', 0, [[0, HOLD.B], [22, B.into], [54, B.end - 0.008]]], ['C', 54, [[54, C.from - 0.008], [74, T(37.6)], [92, C.hit], [123, HOLD.C]]]], from: ['B', 34], to: ['C', 36], tall: (k, w) => (w === 'C' ? [1.25, soft(part(k, 54, 72))] : [1, 0]) },
    { name: 'floor', loop: true, stop: 'C', story: [['C', 0, [[0, HOLD.C], [1, HOLD.C]]]] },
    { name: 'basil', frames: 112, story: [['C', 0, [[0, HOLD.C], [12, C.turn], [34, C.end - 0.004]]], ['D', 34, [[34, D.from], [58, D.grow + 0.1], [111, HOLD.D]]]], from: ['C', 22], to: ['D', 40], tall: (k, w) => (w === 'D' ? [1.1, soft(part(k, 34, 50))] : [1, 0]) },
    { name: 'garden', loop: true, stop: 'D', story: [['D', 0, [[0, HOLD.D], [1, HOLD.D]]]] },
    { name: 'hall', frames: 150, story: [['D', 0, [[0, HOLD.D], [6, D.pour], [34, D.dark], [46, D.end - 0.004]]], ['E', 46, [[46, E.from], [62, E.on + 0.05], [112, T(54.6)], [149, HOLD.E]]]], from: ['D', 30], to: ['E', 30], tall: (k, w) => (w === 'D' ? [1.1, 1 - soft(part(k, 34, 45))] : [1, 0]) },
    { name: 'row', loop: true, stop: 'E', story: [['E', 0, [[0, HOLD.E], [1, HOLD.E]]]] },
    { name: 'stars', frames: 116, story: [['E', 0, [[0, HOLD.E], [8, E.ask], [30, E.add], [44, E.flip], [88, E.flip + 1.3], [115, HOLD.F]]]], from: ['E', 56], to: ['F', 44], tall: () => [1.5, 1] },
    { name: 'sky', loop: true, stop: 'F', story: [['E', 0, [[0, HOLD.F], [1, HOLD.F]]]] },
    { name: 'morning', frames: 156, story: [['G', 0, [[0, G.from + 0.03], [20, T(69.6)], [70, G.swoop], [104, T(73.4)], [128, G.end - 0.01]]], ['H', 128, [[128, H.from], [155, T(80)]]]], tall: (k, w) => [w === 'H' ? 2.3 : 1, 0] },
    { name: 'clouds', loop: true, tall: () => [2.3, 0], story: [['H', 0, [[0, T(80)], [1, T(80)]]]] },
  ].map(s => ({ ...s, frames: s.frames ?? LOOP, story: s.story.map(([world, from, pairs]) => ({ world, from, at: through(pairs) })) }))
  // The clock that water and haze go by. It runs on through the film, but a move starts where the stop before it began, so leaving a stop is always the same.
  let u = 3
  for (const s of list) { s.u = u; if (!s.loop) u += s.frames / FPS }
  for (let i = 1; i < list.length; i++) if (!list[i].loop && list[i - 1].loop) list[i].u = list[i - 1].u

  /** Everything about one frame: which world, its time, and the camera. */
  function place(s, k) {
    const step = s.story.findLast(x => k >= x.from) ?? s.story[0], t = step.at(k)
    return { step, t, world: worlds[step.world], fact: facts[step.world] }
  }
  function look(s, k, now) {
    const film = open(now.view)
    if (s.stop) return stand(s.stop)
    let v = film
    if (isTall && s.tall) {
      const p = worlds[here].parts.phone
      p.updateWorldMatrix(true, false)
      const [far, mid] = s.tall(k, here)
      if (far > 1 || mid) v = stepBack(v, far, mid, p.localToWorld(V(0, 0, TOP)))
    }
    if (s.name === 'sea' || (s.name === 'rise' && k < 24)) v = between({ ...now.view, ...SEA[isTall ? 'tall' : 'wide'] }, v, s.name === 'sea' ? 0 : inOut(part(k, 0, 24)))
    if (s.from) v = between(v, stand2(s.from[0], v), 1 - inOut(part(k, 0, s.from[1])))
    if (s.to) v = between(v, stand2(s.to[0], v), inOut(part(k, s.frames - 1 - s.to[1], s.frames - 1)))
    return v
  }
  // A stop whose world is not the one we are in yet (or any more) has no say.
  let here = ''
  const stand2 = (name, v) => ((name === 'F' ? 'E' : name) === here ? stand(name) : v)
  /** What only the site has: embers that go on, paper that goes on, a plant that goes back into its glass. */
  function extras(s, k) {
    A.embers = s.name === 'guitar' ? 1 : s.name === 'rise' ? soft(part(k, 140, 155)) : s.name === 'strings' ? 1 - soft(part(k, 0, 14)) : 0
    A.dusk = s.name === 'guitar' ? 1 : s.name === 'rise' ? soft(part(k, 74, 140)) : s.name === 'strings' ? 1 - soft(part(k, 4, 40)) : 0
    B.rain = s.name === 'stadium' ? 1 : s.name === 'strings' ? soft(part(k, 112, 137)) : s.name === 'plates' ? 1 : 0
    // Phones nobody is using dim: the words go in front of them.
    E.dim = s.name === 'row' ? 1 : s.name === 'hall' ? soft(part(k, 122, 149)) : s.name === 'stars' ? 1 - soft(part(k, 14, 42)) : 0
    D.back = D.low = s.name === 'basil' ? inOut(part(k, 74, 106)) : s.name === 'garden' || s.name === 'hall' ? 1 : 0
  }
  function shot(s, k) {
    const { step, t, world, fact } = place(s, k)
    return {
      samples: (world.samples && typeof world.samples === 'function' ? world.samples(t) : world.samples) ?? 64,
      shutter: s.loop ? 0.5 : 0.3,
      prepare: async () => {
        here = step.world
        await world.prepare?.(t, isTall && here === 'H' ? look(s, k, world.at(t, STILL)) : undefined)
      },
      at(at, lens) {
        const kk = s.loop ? k : k + (at - s.u - k / FPS) * FPS
        here = step.world
        fact.air = s.loop ? at - s.u : 0
        extras(s, kk)
        const now = world.at(step.at(kk), lens)
        now.view = look(s, kk, now)
        return now
      },
      grade: () => ({ ...world.grade(t), grain: 0 }),
    }
  }
  const ALL = { glass: [[-1.95, 4.22], [1.95, 4.22], [1.95, -4.22], [-1.95, -4.22]] }
  /** Where the glass is in the picture, as fractions from its top left corner; and where she would be, when it is the page that draws her. */
  function marks(s, k) {
    const { step, t, world, fact } = place(s, k)
    here = step.world
    fact.air = s.loop ? k / FPS : 0
    extras(s, k)
    const now = world.at(t, STILL), v = look(s, k, now)
    world.scene.updateMatrixWorld()
    const cam = new THREE.PerspectiveCamera(v.fov, aspect, 0.01, 4000)
    cam.position.copy(v.eye); cam.up.copy(v.up ?? UP); cam.lookAt(v.at); if (v.roll) cam.rotateZ(v.roll)
    cam.updateMatrixWorld(true)
    const see = p => { const c = p.clone().applyMatrix4(cam.matrixWorldInverse), behind = c.z > -0.01; c.applyMatrix4(cam.projectionMatrix); return [(c.x + (v.shift?.[0] ?? 0)) / 2 + 0.5, 0.5 - (c.y + (v.shift?.[1] ?? 0)) / 2, behind] }
    const phone = world.parts.phone, spots = ALL.glass.map(([x, y]) => see(phone.localToWorld(V(x, y, TOP)))), out = { glass: spots.some(p => p[2]) ? null : spots.flatMap(p => [p[0], p[1]]) }
    const sign = signs[step.world]
    if (sign) { const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => see(sign.g.localToWorld(V((x * sign.w) / 2, (y * sign.h) / 2, step.world === 'C' ? 0 : 0.17)))); if (!c.some(p => p[2])) out.sign = c.flatMap(p => [p[0], p[1]]) }
    const sun = world.parts.sun
    if (sun && step.world !== 'G' && sun.mesh.visible) {
      const half = step.world === 'A' ? 2.15 : 1.5, [mid, high, low] = [0, half, -half].map(y => see(sun.mesh.localToWorld(V(0, y, 0)))), rim = [4, -4].map(z => see(V(-2.12, TOP, z)))
      out.sun = [mid[0], mid[1], low[1] - high[1], ...rim.flatMap(p => p.slice(0, 2))]
    }
    return out
  }
  const byName = Object.fromEntries(list.map(s => [s.name, s]))
  return {
    list: list.map(({ name, loop, frames, story }) => ({ name, loop: !!loop, frames, worlds: [...new Set(story.map(x => x.world))].join('') })), seam: SEAM, fps: FPS, signs: Object.fromEntries(Object.entries(signs).map(([k, { w, h }]) => [k, [w, h]])),
    shot: (name, k) => ({ world: shot(byName[name], k), t: byName[name].u + k / FPS }),
    marks: (name, k) => marks(byName[name], k),
  }
}
