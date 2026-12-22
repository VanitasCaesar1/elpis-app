// The phone was one of thousands. We fall away from it until they are a planet, come down on the far side and skim over them into the sunrise.
import * as THREE from 'three'
import { hex, surface, glsl } from './shade.js'
import { createPhone, BODY } from './phone.js'
import { createCrowd, stand } from './crowd.js'
import { createPersona, personaSheet } from './persona.js'
import { createStars } from './stars.js'
import { dressed } from './worldC.js'
import { V, BEAT, lerp, clamp, part, soft, inn, curve, rand, deg } from './ease.js'

const T = u => u * BEAT
export const G = { from: T(69), swoop: T(70.95), rise: T(72.3), end: T(76) }
const R = 78
export const DAWN = V(1.5, 1.12, 0.86) // the light both worlds meet in

export async function createG() {
  const scene = new THREE.Scene(), r = rand(41), GOLD = Math.PI * (3 - Math.sqrt(5)), N = 1400, cards = [], spots = []
  let last = -1
  for (let i = 0; i < N; i++) {
    let c
    do c = Math.floor(r() * 13); while (c === last || (i < 40 && c === 12))
    last = c
    cards.push(c)
  }
  // Shared out evenly over the ball; the first is the one we leave, and it faces us.
  const at0 = Array.from({ length: N }, (_, i) => { const z = 1 - (2 * i + 0.6) / N, h = Math.sqrt(Math.max(0, 1 - z * z)), a = i * GOLD; return i ? V(h * Math.cos(a), h * Math.sin(a), z).normalize() : V(0, 0, 1) }), leans = at0.map((_, i) => (i ? (r() - 0.5) * 0.24 : 0))
  // Each one's top points away from the first, over the ball's far side, so that we fly over them the right way up.
  const axes = (n, lean) => {
    const up = V(0, 0, -1).addScaledVector(n, n.z).normalize().lerp(V(0, 1, 0).addScaledVector(n, -n.y).normalize(), clamp(1.6 - 2.4 * Math.acos(clamp(n.z, -1, 1)))).normalize()
    up.multiplyScalar(Math.cos(lean)).addScaledVector(V().crossVectors(up, n).normalize(), Math.sin(lean)).normalize()
    return { up, side: V().crossVectors(up, n).normalize() }
  }
  // Then nudged apart until hardly one lies on another: they pave it.
  const W2 = BODY.w / 2 + 0.07, H2 = BODY.h / 2 + 0.07, d = V()
  let ax, pairs
  for (let round = 0; round < 160; round++) {
    if (round % 20 === 0) { ax = at0.map((n, i) => axes(n, leans[i])); pairs = []; for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (at0[i].distanceToSquared(at0[j]) < (12.5 / R) ** 2) pairs.push([i, j]) }
    for (const [i, j] of pairs) {
      d.copy(at0[j]).sub(at0[i]).multiplyScalar(R)
      let least = 1e9, way, sign = 1
      for (const a of [ax[i].side, ax[i].up, ax[j].side, ax[j].up]) {
        const x = d.dot(a), room = [ax[i], ax[j]].reduce((k, q) => k + Math.abs(q.side.dot(a)) * W2 + Math.abs(q.up.dot(a)) * H2, 0) - Math.abs(x)
        if (room <= 0) { least = 0; break }
        if (room < least) { least = room; way = a; sign = x < 0 ? -1 : 1 }
      }
      if (!least) continue
      const push = (sign * least * 0.45) / R
      if (i) { at0[i].addScaledVector(way, -push * 0.5).normalize(); at0[j].addScaledVector(way, push * 0.5).normalize() } else at0[j].addScaledVector(way, push).normalize()
    }
  }
  at0.forEach((n, i) => spots.push({ n, ...axes(n, leans[i]), far: Math.acos(clamp(n.z, -1, 1)), late: r() * 0.10, lift: r() * 1.4, spin: r() < 0.5 ? 1 : -1 }))
  const crowd = await createCrowd(N, cards, { back: V(0.012, 0.011, 0.014), w: 780, metal: V(0.72, 0.68, 0.66) })
  scene.add(crowd.mesh)
  const hero = createPhone(await dressed('rec/song-end.jpg', '#F1F2FF'))
  hero.mesh.position.z = R + 1.6
  scene.add(hero.mesh)
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(R - 4, 128, 96), surface({ skin: 's.albedo=vec3(.008,.006,.014); s.rough=.45; s.f0=vec3(.04);' })))
  // The thin air round it, lit where the sun is.
  const air = { uSeen: { value: 0 }, uDawn: { value: 0 }, uSun: { value: V(0, 0.6, -1) } }, OUT = R * 1.075
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(OUT, 160, 120), surface({
    blend: true, add: true, two: false, cut: '-1.', uniforms: air, fragHead: 'uniform float uDawn, uSeen; uniform vec3 uSun;',
    skin: `vec3 d=-V; float b=dot(uEye,d), k=length(uEye-b*d), up=(k-${R.toFixed(1)})/${(OUT - R).toFixed(2)};
      float rim=up>0.?exp(-up*3.6)*smoothstep(1.,.55,up):exp(up*7.); float near=max(0.,dot(d,uSun));
      s.flat_=1.; s.fog=0.; s.emit=${glsl(hex('#5a55ff'))}*.16*rim*uSeen*(1.-.5*uDawn)+rim*uDawn*(${glsl(hex('#ff3f5e'))}*pow(near,5.)*.9+${glsl(hex('#ff9d5c'))}*pow(near,26.)*2.6+vec3(1.,.86,.62)*pow(near,160.)*4.);`,
  })))

  const NS = 1500, stars = createStars(NS, { ray: 0.3 }), q = rand(77)
  for (let i = 0; i < NS; i++) {
    const z = q() * 2 - 1, a = q() * 6.283, h = Math.sqrt(1 - z * z), d = 1500, o = i * 4
    stars.at[o] = h * Math.cos(a) * d; stars.at[o + 1] = z * d; stars.at[o + 2] = h * Math.sin(a) * d; stars.at[o + 3] = 9 + 22 * q() ** 6
    stars.glow[i] = 0.25 + 0.9 * q() ** 3
    stars.tint.set([[1, 0.86, 0.6], [0.72, 0.82, 1], [1, 0.95, 0.88]][i % 3], i * 3)
  }
  const still = { at: stars.at.slice(), glow: stars.glow.slice() }
  scene.add(stars.mesh)

  const her = createPersona({ moods: [[0, 'neutral'], [T(74.7), 'happy']], looks: [[0, 0, 0.6], [T(73.7), 0, 0.1]], blinks: [], pushes: [], lids: [[0, 1], [T(73.2), 1], [T(73.75), 0]] }, 2000)
  const sun = personaSheet(her, 1, { eyes: 2.0, gain: 1.05 })
  scene.add(sun.mesh)

  // How high over the ball, how far round it, and how much we look at the horizon instead of the middle.
  const fly = curve([
    [G.from - 0.02, { h: Math.log(25.6), turn: 0, over: 0, roll: 0, fov: 32, tilt: 0 }], // the last world leaves us here, going this fast
    [T(69.7), { h: Math.log(44), turn: 0.5 }],
    [T(70.5), { h: Math.log(122), turn: 5, roll: -0.05 }],
    [T(71.2), { h: Math.log(170), turn: 15, over: 0.07, roll: -0.10 }], // never so far that it becomes a ball
    [T(72.0), { h: Math.log(84), turn: 33, over: 0.6, roll: -0.05, fov: 36 }],
    [T(72.9), { h: Math.log(19), turn: 51, over: 1, roll: 0.05, fov: 41, tilt: 3 }],
    [T(73.9), { h: Math.log(12.4), turn: 60, roll: 0.01, tilt: 6.5 }],
    [T(75.0), { h: Math.log(10.8), turn: 67, fov: 40, tilt: 7.2 }],
    [G.end, { h: Math.log(10.2), turn: 74, roll: 0, fov: 36, tilt: 7.5 }],
  ])
  const warm = hex('#ff8a55'), look = {
    sky: hex('#20264d', 0.4), horizon: hex('#141a3a', 0.4), ground: hex('#04050c', 0.4), dome: hex('#8c9ae0', 0.10),
    back: [hex('#010106'), hex('#010208'), hex('#010106')], pools: [{ dir: V(0, 0, -1), color: V(), tight: 10 }, { dir: V(0, 0, -1), color: V(), tight: 90 }],
    key: { dir: V(-0.4, 0.6, 0.6), size: 0.05, color: V() }, bounce: hex('#101430', 0.3), boxes: [
      { at: V(-60, 90, 160), to: V(0, 0, R), w: 60, h: 90, color: V(), soft: 0.4 },
      { at: V(), to: V(), w: 1, h: 1, color: V(), soft: 0.35, edge: 0.4 },
    ],
  }
  const still0 = Object.fromEntries(['sky', 'horizon', 'ground', 'dome', 'bounce'].map(k => [k, look[k].clone()]))
  return {
    scene, G, parts: { phone: hero.mesh, sun }, samples: 64,
    prepare: t => (t > G.rise - 0.15 ? her.draw(t) : null),
    at(t) {
      const e = fly(t), h = Math.exp(e.h), rad = R + 1 + h, a = deg(e.turn), ny = V(0, Math.sin(a), Math.cos(a)), eye = ny.clone().multiplyScalar(rad)
      const dip = Math.acos(R / rad), limb = V(0, Math.sin(a + dip), Math.cos(a + dip)).multiplyScalar(R), toLimb = limb.clone().sub(eye).normalize(), toMid = ny.clone().negate()
      const f0 = toMid.clone().lerp(toLimb, soft(clamp(e.over))).normalize(), up = V(0, 1, 0).lerp(ny, soft(clamp(e.over))).normalize()
      // ---- dark, their backs to us, until the news gets to them; then each turns its face up, ring after ring round the whole ball
      const since = t - G.from
      for (let i = 0; i < N; i++) {
        const s = spots[i], x = since + 0.075 - s.far * 0.78 - s.late * 0.6, q = !i || x <= 0 ? 0 : 1 - Math.exp(-x * 14) * (1 + x * 14), hh = R + s.lift
        const c = Math.cos((1 - q) * Math.PI), k = Math.sin((1 - q) * Math.PI) * s.spin
        stand(crowd.mesh, i, s.n.x * hh, s.n.y * hh, s.n.z * hh, s.n.x * c + s.side.x * k, s.n.y * c + s.side.y * k, s.n.z * c + s.side.z * k, s.up.x, s.up.y, s.up.z, i ? 1 : 0.0001)
        crowd.on[i] = 0.96 * q * (1 + 2 * Math.exp(-Math.max(0, x) * 4.5) * (x > 0 ? 1 : 0))
      }
      crowd.show()
      // ---- the sun comes up over the edge of it
      const dawn = 1 - (1 - part(t, G.rise - 0.1, T(75.4))) ** 1.75, blaze = inn(part(t, T(75.0), G.end))
      const side = V().crossVectors(toLimb, ny).normalize(), above = V().crossVectors(side, toLimb).normalize(), high = deg(lerp(-15, 11.6, dawn)), f = f0.multiplyScalar(Math.cos(deg(e.tilt))).addScaledVector(above, Math.sin(deg(e.tilt))).normalize()
      const dir = toLimb.clone().multiplyScalar(Math.cos(high)).addScaledVector(above, Math.sin(high)).normalize(), D = 700, size = 2 * D * Math.tan(deg(10.2))
      sun.mesh.visible = t > G.rise - 0.1
      sun.mesh.position.copy(eye).addScaledVector(dir, D)
      sun.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, above, dir.clone().negate()))
      sun.mesh.scale.setScalar(size)
      sun.uniforms.uGain.value = lerp(1.05, 1.5, blaze)
      air.uDawn.value = part(t, G.rise - 0.4, T(73.9)); air.uSun.value.copy(dir)
      look.pools[0].color.copy(hex('#ff4a52')).multiplyScalar(0.34 * dawn + 0.9 * blaze); look.pools[1].color.copy(hex('#ffb070')).multiplyScalar(0.5 * dawn + 2.4 * blaze)
      look.pools[0].dir.copy(dir); look.pools[1].dir.copy(dir)
      look.pools[0].tight = lerp(12, 5, blaze); look.pools[1].tight = lerp(70, 16, blaze)
      const lamp = look.boxes[1], day = part(t, G.rise, T(74.0))
      lamp.at.copy(eye).addScaledVector(toLimb, 400).addScaledVector(above, 34); lamp.to.copy(eye); lamp.w = 190; lamp.h = 70; lamp.up = above; lamp.color.copy(warm).multiplyScalar(5 * day)
      look.boxes[0].color.set(0.8, 0.85, 1).multiplyScalar(1.4 * (1 - day) * soft(part(t, G.from, G.from + 0.35)))
      look.key.dir.set(-0.4, 0.6, 0.6).normalize().lerp(toLimb.clone().addScaledVector(above, 0.28).normalize(), soft(clamp(e.over)))
      look.key.color.set(0.5, 0.52, 0.65).multiplyScalar(soft(part(t, G.from + 0.12, G.from + 0.6))).lerp(V(2.6, 1.35, 0.8), day)
      // It begins in the dark the night ended in; the others come out of it.
      const seen = soft(part(t, G.from, G.from + 0.4))
      for (const k in still0) look[k].copy(still0[k]).multiplyScalar(seen)
      air.uSeen.value = seen
      const focus = Math.max(4, h) * lerp(1, 1.5, soft(clamp(e.over))), lens = 0.045 * Math.min(1, 14 / h)
      stars.at.set(still.at); stars.glow.set(still.glow)
      for (let i = 0; i < NS; i++) stars.glow[i] *= 1 - 0.8 * dawn
      stars.blur({ eye, f }, focus, lens)
      stars.show()
      return { scene, look, bounds: { at: V(0, 0, R), r: 14 }, view: { eye, at: eye.clone().addScaledVector(f, 10), up, fov: e.fov, focus, lens, roll: e.roll, near: 0.6, far: 3000 } }
    },
    grade: t => ({ glow: lerp(0.09, 0.2, inn(part(t, T(74.8), G.end))), over: 0.95, edge: 0.16, gain: 1 + 1.3 * inn(part(t, T(75.3), G.end)), lift: DAWN.clone().multiplyScalar(part(t, T(75.25), G.end) ** 2.6) }),
  }
}
