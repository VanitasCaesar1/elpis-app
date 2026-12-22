// Blue enamel. A plate leaves the glass, turns over in the air and lands, and every plate on the floor turns over after it.
import * as THREE from 'three'
import { hex, surface, glsl } from './shade.js'
import { CAST } from './engine.js'
import { createPhone } from './phone.js'
import { flatWords } from './type.js'
import { status } from './screens.js'
import { board, load, album } from './tex.js'
import { V, BEAT, lerp, clamp, part, inOut, soft, out5, inn, whip, spring, path, aimed, hang, rand, deg, w } from './ease.js'

const T = u => u * BEAT
export const C = { from: T(36), pop: T(36.75), flip: T(37.0), next: T(37.95), hit: T(39.0), turn: T(41.15), end: T(42), cam: t => t, air: 0, wait: 0 }
/** The phone comes up to the eye and turns its back; the next world has it finish the turn. */
export const TURN = { near: 2.9, before(t) { return part(t, C.turn, C.end) }, after(t) { return part(t + C.wait, C.end, C.end + 1.5 * (C.end - C.turn)) } }

/** A generated page's picture as a texture, wearing the clock and battery. */
export async function dressed(src, ink) {
  const i = new Image()
  i.src = src
  await i.decode()
  const b = board(1170, 2532)
  b.brush.drawImage(i, 0, 0, 1170, 2532)
  status(b.brush, ink)
  return b.done()
}
export const FLECKS = `float flecks(vec2 p,float k){ vec2 g=floor(p*k),f=fract(p*k); float m=9.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 o=vec2(float(i),float(j)); vec2 h=hash2(g+o); float r=.05+.12*pow(hash(g+o+3.1),4.); vec2 d=f-o-h; d.x*=1.+.5*(h.x-.5); m=min(m,length(d)-r); } return m; }`
const PROFILE = [[0, 0.03], [1.2, 0.03], [1.4, 0.045], [1.5, 0.085], [1.6, 0.15], [1.68, 0.185], [1.72, 0.19], [1.747, 0.178], [1.75, 0.16], [1.742, 0.142], [1.71, 0.13], [1.62, 0.09], [1.52, 0.02], [1.4, -0.03], [1.2, -0.045], [0, -0.045]].map(([a, b]) => new THREE.Vector2(a, b))
export const turned = (rings, round) => new THREE.LatheGeometry(new THREE.SplineCurve(PROFILE).getPoints(rings).map(p => new THREE.Vector2(Math.max(0, p.x), p.y)), round).rotateX(Math.PI / 2)
const SMALL = 1.13
// Both sides of a plate; `ES` and `EN` look up its two pictures.
const ENAMEL = (ES, EN, shift) => `vec2 q=vO.xy/3.9*${SMALL.toFixed(3)}; float r=length(vO.xy); bool front=r<1.72?vO.z>(r>1.5?.09:0.):vO.z>.16; vec4 c=front?${ES('q+.5')}:${EN('vec2(q.x,-q.y)+.5')};
  // (The page's words run almost to the rim. On a plate they are a little smaller, with the glaze round them.)
  if(length(q)*3.9>1.42) c.rgb=front?vec3(1.):${glsl(hex('#FFB4CC'))}; c.a=max(c.a,step(r,1.5)); if(r>1.5) c.rgb=front?${glsl(hex('#FF9DC2'))}:vec3(.92);
  vec3 rim=front?${glsl(hex('#FF9DC2'))}:vec3(.92); s.albedo=mix(rim,c.rgb,step(.6,c.a)*step(r,1.735));
  float f=flecks(vO.xy+(front?0.:5.)+${shift},3.1); float isRim=smoothstep(1.58,1.6,r); s.albedo=mix(s.albedo,isRim>.5?vec3(.95):${glsl(hex('#1F45B5'))},smoothstep(.012,-.012,f)*(front?.55:.35)*(isRim>.5?1.:step(1.28,r)));
  s.emit=s.albedo*.16; s.rough=.35; s.coat=1.; s.coatRough=.025; s.mirror=step(.985,abs(s.N.y))*.001;`

const FLOOR = -5.0, LAND = V(-5.2, FLOOR + 0.19, -2.0), GAP = 3.86

export async function createC() {
  const scene = new THREE.Scene(), phone = createPhone(await dressed('rec/say-base.jpg', '#fff'), { glass: 0, metal: hex('#c7cbe0'), back: hex('#253224') }) // its back is what we fly into: the colour the next world starts from
  scene.add(phone.mesh)
  const [es, en] = await Promise.all([load('rec/plate-es.png'), load('rec/plate-en.png')])
  const shape = turned(70, 128), china = (es, en, shift) => {
    const m = new THREE.Mesh(shape, surface({ two: true, uniforms: { uEs: { value: es }, uEn: { value: en } }, fragHead: `uniform sampler2D uEs,uEn; ${FLECKS}`, skin: ENAMEL(u => `texture2D(uEs,${u})`, u => `texture2D(uEn,${u})`, shift) }))
    m.layers.enable(CAST)
    scene.add(m)
    return m
  }
  const plate = china(es, en, '0.')
  // The one that comes up after it: "May I come in?"
  const next = china(await load('rec/plates/2-es.png'), await load('rec/plates/2-en.png'), '14.')
  next.scale.setScalar(1.04) // as wide as the app draws it

  // ------------------------------------------------------------ the floor and everything standing on it
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), surface({
    fragHead: FLECKS, skin: `float f=flecks(vP.xz,.62); float w=fwidth(f); s.albedo=mix(${glsl(hex('#1233A6'))},vec3(.9),smoothstep(w,-w,f)); s.emit=s.albedo*.10; s.rough=.4; s.coat=1.; s.coatRough=.05; s.mirror=1.; s.mirrorRough=.04;`,
  }))
  floor.position.y = FLOOR
  scene.add(floor)
  const r = rand(21), spots = []
  for (let j = -18; j <= 7; j++) for (let i = -10; i <= 13; i++) {
    const x = LAND.x + (i + (j & 1) / 2) * GAP, z = LAND.z + j * GAP * 0.866
    if ((!i && !j) || (Math.abs(x) < 3.3 && Math.abs(z) < 1.9)) continue
    const dx = x - LAND.x, dz = z - LAND.z, d = Math.hypot(dx, dz)
    // The plate goes over about the line across its way outward, and turns so that its words come out upright.
    let a = Math.atan2(dx, dz), dir = 1 // the axis is (cos a, 0, -sin a)
    if (a > Math.PI / 2) { a -= Math.PI; dir = -1 } else if (a < -Math.PI / 2) { a += Math.PI; dir = -1 }
    spots.push({ x, z, d, dir, axis: V(Math.cos(a), 0, -Math.sin(a)), spin: -2 * a, late: C.hit + d / 33 + r() * 0.03, long: 0.44 + r() * 0.08, high: 3.0 + r() * 1.5, lean: (r() - 0.5) * 0.10 })
  }
  const N = spots.length, dishes = new THREE.InstancedBufferGeometry(), base = turned(24, 44)
  dishes.index = base.index
  for (const k in base.attributes) dishes.setAttribute(k, base.attributes[k])
  dishes.setAttribute('aWhich', new THREE.InstancedBufferAttribute(Float32Array.from(spots, (_, i) => (i * 7 + Math.floor(i / 15) * 4) % 15), 1))
  const side = async s => album(await Promise.all(Array.from({ length: 15 }, async (_, i) => { const im = new Image(); im.src = `rec/plates/${i}-${s}.png`; await im.decode(); return im })), 585, 585)
  const [allEs, allEn] = await Promise.all([side('es'), side('en')])
  const table = new THREE.InstancedMesh(dishes, surface({
    two: true, uniforms: { uEs: { value: allEs }, uEn: { value: allEn } }, vertHead: 'attribute float aWhich; flat varying float vW;', move: 'vW=aWhich;',
    fragHead: `uniform sampler2DArray uEs,uEn; flat varying float vW; ${FLECKS}`, skin: ENAMEL(u => `texture(uEs,vec3(${u},vW))`, u => `texture(uEn,vec3(${u},vW))`, 'vW*7.'),
  }), N)
  table.frustumCulled = false
  table.layers.enable(CAST)
  scene.add(table)

  const words = flatWords('“I want to speak\nSpanish.”', { size: 1.24, weight: 600, ink: '#FFFFFF', tight: -0.036, gain: 0.98 })
  scene.add(words.group)

  // In low over the plates, and round, never still.
  const eye = path({ x: 0, y: 1.6, z: 0, az: -40, el: 3.2, d: 50, fov: 36, focus: 46, lens: 0.09, roll: 0.14, dx: 0.1, dy: 0 }, [
    [C.from - 0.34, 0.70, { az: -21, el: -1.5, d: 6.7, roll: -0.05, focus: 6.4, y: 0.85, fov: 34, lens: 0.07 }, x => 1 - (1 - x) ** 3],
    // In the middle while we come through the 0, then aside for the words.
    [C.from - 0.03, 0.29, { dx: 1.95 }, inOut],
    [C.pop - 0.02, 1.02, { az: 26, el: 9, d: 15.4, y: 0.2, dx: 3.45, focus: 10.8, roll: 0.02, lens: 0.09 }, x => 1 - (1 - x) ** 3.2 * (1 + 1.2 * x)],
    // Up, to see how far it goes.
    [C.hit - 0.14, 0.95, { x: 0, y: -2.6, z: -1.5, az: -7, el: 52, d: 27, fov: 36, focus: 25, dx: 0, roll: -0.10, lens: 0.16 }, inOut],
    [C.hit + 0.5, 1.0, { az: -16, el: 57, d: 29.5, focus: 28, roll: -0.05 }, soft],
  ])
  const mirror = { p: V(0, FLOOR, 0), n: V(0, 1, 0), high: 2, gain: 0.85 }
  const look = {
    sky: hex('#2c55cf', 0.55), horizon: hex('#1b3da6', 0.6), ground: hex('#0c1f66', 0.6), dome: hex('#bcd0ff', 0.24), steep: [2.6, 2.2],
    back: [V(), V(), V()], pools: [{ dir: V(-0.3, 0.02, -1), color: hex('#5f8cff', 0.20), tight: 5 }],
    key: { dir: V(-0.62, 0.72, 0.42), size: 0.045, color: hex('#fff0de', 1.12) }, bounce: hex('#1F45B5', 0.28), fog: [30, 95, 1], bias: 0.02, soft: 0.0009,
    boxes: [
      { at: V(-15, 12, 8), to: V(0, 0, 0), w: 7, h: 9, color: hex('#fff6f0', 5), soft: 0.12, quiet: true },
      { at: V(13, 3, 1), to: V(0, 0, 0), w: 1.6, h: 16, color: hex('#ffb6d2', 8), soft: 0.2, quiet: true },
      { at: V(-13, 1, -7), to: V(0, 0, 0), w: 2, h: 14, color: hex('#dfe8ff', 8), soft: 0.2, quiet: true },
      { at: V(0, 26, -16), to: V(0, -5, 0), w: 26, h: 5, color: hex('#ffffff', 2.4), soft: 0.25 },
    ],
  }
  const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), up = V(0, 1, 0), at = V(), one = V(1, 1, 1), eu = new THREE.Euler()
  const pq = new THREE.Quaternion(), cq = new THREE.Quaternion(), half = new THREE.Quaternion(), cm = new THREE.Matrix4()
  return {
    scene, C, parts: { phone: phone.mesh, words: [words.group], plate, next }, samples: t => (t > C.end - 0.13 ? 128 : 64), // it turns fast
    at(t) {
      const e = eye(C.cam(t)), cam = aimed(e)
      // ---- every other plate
      for (let i = 0; i < N; i++) {
        const s = spots[i], p = part(t, s.late, s.late + s.long), k = soft(p), a = Math.max(0, t - s.late - s.long), rock = Math.exp(-a * 9) * Math.sin(a * 34) * 0.10 * (p >= 1 ? 1 : 0)
        q1.setFromAxisAngle(s.axis, s.dir * (Math.PI * k + rock))
        q2.setFromAxisAngle(up, s.spin * k + s.lean)
        at.set(s.x, FLOOR + lerp(0.05, 0.19, k) + s.high * 4 * p * (1 - p) + Math.abs(rock) * 1.2, s.z)
        table.setMatrixAt(i, m4.compose(at, q2.multiply(q1).multiply(q0), one))
      }
      table.instanceMatrix.needsUpdate = true

      phone.gain = lerp(1, 1.3, soft(part(t, C.hit - 0.1, C.hit + 0.6))) // it has to stand out from a floor of its own blue
      // ---- the phone: standing, then leaning back to look up at us, then up to the eye and round
      const lean = inOut(part(t, C.hit - 0.05, C.hit + 0.85)), k = TURN.before(t), come = inOut(k)
      const rush = 1 - out5(part(t, C.from - 0.34, C.from + 0.3))
      pq.setFromEuler(eu.set(deg(-3 + 2 * Math.sin((t + C.air) * w(1.7))) - lean * deg(47), deg(-10) + 0.05 * Math.sin((t + C.air) * w(1.3)) - lean * deg(4) - rush * 1.2, deg(2) * Math.sin((t + C.air) * w(1.1))))
      at.set(0, 0.10 * Math.sin((t + C.air) * w(2.1)) + lean * 1.2, -lean * 0.6)
      cq.setFromRotationMatrix(cm.makeBasis(cam.right, cam.up, cam.f.clone().negate()))
      half.setFromAxisAngle(V(0, 1, 0), Math.PI * k * k)
      at.lerp(V().copy(cam.eye).addScaledVector(cam.f, TURN.near), come)
      phone.mesh.position.copy(at)
      phone.mesh.quaternion.copy(pq).slerp(cq, come).multiply(half)

      // ---- the plate: out of the glass, over once in front of us, and down
      const p = spring(t, C.pop, 0.62, 0.12), turn = whip(part(t, C.flip, C.flip + 0.42)), fall = part(t, C.hit - 0.13, C.hit), lie = soft(fall), dip = Math.exp(-Math.max(0, t - C.hit) * 9) * Math.sin(Math.max(0, t - C.hit) * 40) * 0.12
      const hold = V(lerp(0, -0.62, p), lerp(1.03, 0.62, p) + 0.5 * Math.sin(Math.PI * part(t, C.flip - 0.05, C.flip + 0.4)) + 0.05 * Math.sin(t * 3), lerp(0.28, 4.4, p))
      plate.position.set(lerp(hold.x, LAND.x, lie), lerp(hold.y, LAND.y, fall * fall) + Math.abs(dip), lerp(hold.z, LAND.z, lie))
      plate.quaternion.setFromEuler(eu.set(-Math.PI * turn - (Math.PI / 2) * lie + dip, (0.30 * p + 0.05 * Math.sin(t * 2)) * (1 - lie), 0.05 * Math.sin(t * 1.7) * (1 - lie)))
      // Until it leaves it sits in the glass, however the phone turns.
      const off = part(t, C.pop, C.pop + 0.16)
      if (off < 1) { plate.quaternion.slerp(phone.mesh.quaternion, 1 - off); plate.position.lerp(V(0, 1.03, 0.29).applyQuaternion(phone.mesh.quaternion).add(phone.mesh.position), 1 - off) }

      // ---- the next one comes up through the glass, and turns over where it is when the wave starts
      const up2 = spring(t, C.next, 0.55, 0.18), p2 = part(t, C.hit + 0.10, C.hit + 0.62), k2 = soft(p2), a2 = Math.max(0, t - C.hit - 0.62), rock2 = p2 >= 1 ? Math.exp(-a2 * 9) * Math.sin(a2 * 34) * 0.09 : 0
      next.visible = t > C.next
      next.quaternion.copy(phone.mesh.quaternion).multiply(q1.setFromAxisAngle(V(1, 0, 0), -(Math.PI * k2 + rock2)))
      next.position.set(0, 1.03, lerp(0.02, 0.29, up2) + 2.3 * 4 * p2 * (1 - p2) + Math.abs(rock2) * 1.2 + 0.14 * k2).applyQuaternion(phone.mesh.quaternion).add(phone.mesh.position)

      words.words.forEach((word, i) => {
        const q = out5(part(t, C.from + 0.08 + i * 0.03, C.from + 0.56 + i * 0.03)), g = inn(part(t, C.hit - 0.08 + i * 0.012, C.hit + 0.16 + i * 0.012))
        word.show = clamp(q * 1.8) * (1 - g)
        word.mesh.position.copy(word.home); word.mesh.position.x += -0.9 * (1 - q) - 2.5 * g; word.mesh.position.z = -1.5 * (1 - q)
        word.mesh.rotation.y = 0.9 * (1 - q)
      })
      hang(words.group, cam, -9.1 + 0.45 * soft(part(t, C.from, C.hit)), 1.9, 19.5, 0.2, e.focus)
      look.fog = [34, 110, 1]
      // Bright when it is a light at the end of B, then down to a deep blue room.
      const deepen = soft(part(t, C.from, C.from + 0.45))
      look.back[0].copy(hex('#1f49bf')).lerp(hex('#0a1c6e'), deepen); look.back[1].copy(hex('#3565e6')).lerp(hex('#1b42c0'), deepen); look.back[2].copy(hex('#3f73f5')).lerp(hex('#060f45'), deepen)
      const wide = inOut(part(t, C.hit, C.hit + 0.6))
      return { scene, look, mirror, phone: phone.mesh.position, bounds: { at: V(0, lerp(0, -3, wide), lerp(1, -3, wide)), r: lerp(13, 26, wide) }, view: { ...cam, fov: e.fov, focus: lerp(e.focus, TURN.near, come), lens: e.lens } }
    },
    grade: () => ({ glow: 0.055, over: 1.0, edge: 0.2, sat: 1.06 }),
  }
}
