// The first world: a phone lying on its back in the dark, seen from so low that its glass is a sea and its edge a horizon.
import * as THREE from 'three'
import { hex, surface, glsl } from './shade.js'
import { createPhone } from './phone.js'
import { createAskBar, BAR } from './askbar.js'
import { createGuitar, Y } from './guitar.js'
import { createPersona, personaSheet } from './persona.js'
import { solidLine, flatWords } from './type.js'
import { wants } from './screens.js'
import { createStars } from './stars.js'
import { createClouds } from './clouds.js'
import { createBirds } from './birds.js'
import { createDock } from './dock.js'
import { V, BEAT, lerp, clamp, part, inOut, soft, out, out5, inn, spring, path, aimed, hang, rand, tempo } from './ease.js'

const T = u => u * BEAT
export const A = {
  wake: T(1.7), name: T(2.7), blink: T(4.6), over: T(6.1), light: T(7.0), hop: T(7.9), type: T(8.9), send: T(13.5), flood: T(13.75), apart: T(14.6), slam: T(22.0), dive: T(23.7),
  strum: T(24.8), chord: T(26.0), strum2: T(26.85), fly: T(28.15), end: T(30),
  // The site stands still at the finished app. `cam` is the camera's own time, `air` runs on for what only drifts, `wait` is how much later everything after it comes.
  cam: t => t, air: 0, wait: 0, embers: 0, dusk: 0,
}
const B0 = T(28.7) // where the track takes over
const ASK = 'I want to learn guitar'
const r = rand(11)
export const KEYS = []
{ let at = A.type; for (const ch of ASK) { KEYS.push(at); at += 0.048 + r() * 0.026 + (ch === ' ' ? 0.024 : 0) } }
export const TOP = 0.25

// Where the eye is. The track goes on along the same line, so this runs past the end of this world.
export const eyeA = path({ x: -2.12, y: 0.70, z: 0, az: 100, el: -3.8, d: 4.6, roll: 0, fov: 30, focus: 9.6, lens: 0.035, dx: 0, dy: 0 }, [
  [-0.2, T(6.4) + 0.2, { x: -1.9, y: 0.80, d: 4.85, el: -3.2, az: 84 }, x => x + (soft(x) - x) * 0.6],
  [A.name - 0.1, 0.8, { focus: 3.7 }],
  // Up and over: the horizon turns out to be a phone.
  [A.over, 1.0, { x: 0, y: 0.3, z: 2.0, az: 20, el: 50, d: 10.2, fov: 30, focus: 9.8, lens: 0.05 }, inOut],
  [A.light + 0.15, 1.05, { x: -0.62, y: 0.42, z: 3.42, az: -20, el: 40, d: 3.0, fov: 32, focus: 2.95, lens: 0.05, roll: -0.05, dy: -0.12 }, inOut],
  [A.type - 0.1, KEYS.at(-1) - A.type + 0.5, { x: 0.60, az: 11, el: 37, d: 3.08, focus: 3.02, roll: 0.03 }, x => x],
  [A.send + 0.05, 1.15, { x: 0, y: 0.9, z: 0, az: -44, el: 25, d: 14.2, fov: 32, focus: 13.4, lens: 0.09, roll: 0, dx: 2.7, dy: -0.35 }, inOut],
  [A.apart + 0.45, A.slam - A.apart - 0.35, { az: 40, el: 12.5, d: 12.2, y: 1.25, focus: 11.4, dx: 3.0, dy: 0.1 }, soft],
  // Straight up as it all comes down: there it is, the whole app, once, before we go in among its strings.
  [A.slam - 0.17, 0.62, { el: 66, y: 0.25, z: 0.62, d: 16.2, focus: 16.0, az: 13, dx: 0, dy: 0, roll: -0.12 }, inOut],
  [A.slam + 0.30, 0.75, { az: 3, roll: -0.03, d: 15.5, focus: 15.3 }, soft],
  [A.dive, 0.85, { x: -0.55, y: 0.52, z: 0.1, az: -34, el: 21, d: 2.3, fov: 32, focus: 2.1, lens: 0.05, roll: 0 }, inOut],
  [A.strum - 0.1, 1.0, { az: -22, el: 25, d: 2.15 }, soft],
  [A.chord - 0.28, 0.8, { x: 0.1, y: 0.42, z: 1.1, az: 30, el: 26, d: 3.7, focus: 3.5 }, inOut],
  [A.strum2 + 0.05, 1.0, { az: 12, el: 20, d: 3.3 }, soft],
  // Down between the strings and away along them.
  [A.fly - 0.24, 0.42, { x: 0, y: 0.636, z: 1.3, az: 0, el: 4, d: 3, fov: 50, focus: 3.0, lens: 0.02, roll: 0 }, inOut],
  [A.fly + 0.06, 0.3, { z: -6 }, inn],
])

/** The light everything has come to by the end of this world, `down` lower: the next one starts in it. */
export const roomLook = down => ({
  sky: hex('#1b1520', 0.5), horizon: hex('#110b14', 0.5), ground: hex('#0a070c', 0.4), dome: hex('#8c7f9a', 0.3), domeGain: 1.2,
  back: [hex('#0a0409'), hex('#12050c'), hex('#060308')], pools: [{ dir: V(-0.5, 0.25, -1), color: hex('#7a1f4c', 0.26), tight: 3.2 }],
  key: { dir: V(-0.35, 1, 0.45), size: 0.3, color: V(1, 0.93, 0.86).multiplyScalar(1.25) }, bounce: hex('#1a1018', 0.3), fog: [15, 48, 1],
  boxes: [
    { at: V(-3, 11 - down, -6), to: V(0, -down, 0), w: 12, h: 5, color: V(1, 0.95, 0.9).multiplyScalar(2.6), soft: 0.3, edge: 0.6, quiet: true },
    { at: V(-11, 5 - down, 4), to: V(0, 0.5 - down, 0), w: 3, h: 9, color: V(1, 0.86, 0.78).multiplyScalar(5.5), soft: 0.25, edge: 0.7, quiet: true },
    { at: V(10, 4 - down, -7), to: V(0, 0.5 - down, 0), w: 2.4, h: 10, color: V(0.70, 0.72, 1).multiplyScalar(9), soft: 0.25, edge: 0.7, quiet: true },
  ],
  glow: ([a, b]) => ({ at: V((a - 0.5) * 3.7, TOP + 0.01 - down, (b - 0.5) * 8), dir: V(0, 1, 0), color: V(0.75, 0.18, 0.18).multiplyScalar(0.95 * 2.4) }),
})
/** How far each string still swings. */
export const swing = (t, i) => {
  const a = A.strum + i * 0.034, b = A.strum2 + i * 0.03
  return 0.045 * (t > a ? Math.exp(-(t - a) * 2.6) * part(t, a, a + 0.012) : 0) + 0.05 * (t > b ? Math.exp(-(t - b) * 2.2) * part(t, b, b + 0.012) : 0)
}

export async function createA() {
  const scene = new THREE.Scene(), lying = new THREE.Group()
  lying.rotation.x = -Math.PI / 2
  scene.add(lying)

  // ------------------------------------------------------------ the phone, and what floods its glass
  const wave = { uW1: { value: 0 }, uW2: { value: 0 }, uRim: { value: 0 }, uPlum: { value: hex('#5A1638') }, uForge: { value: 0 }, uSea: { value: 1 } }
  const phone = createPhone(wants(), {
    glass: 1, uniforms: wave, head: 'uniform float uW1,uW2,uRim,uForge,uSea; uniform vec3 uPlum;',
    screen: `if(uSea>0.){ vec2 k=vP.zx; float far=clamp(length(uEye-vP)*.4,.25,1.6);
        float a=noise(k*vec2(1.1,7.)+vec2(uTime*.35,uTime*2.1))-.5, b=noise(k*vec2(2.7,17.)+vec2(-uTime*.5,uTime*3.0))-.5, c=noise(k*vec2(7.,41.)+vec2(uTime*.4,uTime*4.4))-.5;
        s.warp=vec3(0.,(a*.20+b*.12+c*.05)*far,(a*.05-b*.05+c*.03)*far)*uSea; }
      float r1=length(q-vec2(0.,${Y(788).toFixed(3)})), r2=length(q-vec2(1.49,${Y(788).toFixed(3)}));
      pic=texture2D(uPic,u).rgb*uGain*smoothstep(uW1,uW1-1.1,r1)+vec3(1.,.42,.26)*exp(-pow((r1-uW1+.35)*2.2,2.))*uRim;
      pic=mix(pic,uPlum*uGain,smoothstep(uW2,uW2-.5,r2))+vec3(1.,.35,.5)*exp(-pow((r2-uW2+.2)*3.,2.))*step(.01,uW2)*.8*smoothstep(11.,6.,uW2);
      { vec2 w=q-vec2(0.,-1.2); float hot=exp(-dot(w*vec2(.46,.21),w*vec2(.46,.21))*2.0); pic=pic*(1.-.7*min(1.,uForge))+(mix(vec3(.62,.05,.12),vec3(1.,.40,.16),hot)*.55+vec3(1.2,.85,.42)*hot*hot*hot*1.5)*uForge*(.72+.5*fbm(q*vec2(1.6,.9)+vec2(uTime*.5,-uTime*1.3))); }`,
  })
  lying.add(phone.mesh)

  // ------------------------------------------------------------ her, as the sun
  const sun = createPersona({
    bare: true,
    moods: [[0, 'neutral'], [A.wake + 0.35, 'happy']],
    looks: [[0, 0, -0.5], [A.wake + 0.25, -0.75, -0.1], [A.wake + 0.72, 0.75, 0], [A.name + 0.75, 0, 0.35]],
    blinks: [A.blink], pushes: [[A.wake + 0.05, 0, -2]], lids: [[0, 1], [A.wake, 1], [A.wake + 0.16, 0]],
  }, 1500)
  const sky = personaSheet(sun, 4.3, { eyes: 1.6, gain: 0.92 })
  sky.mesh.rotation.y = Math.PI / 2
  sky.mesh.scale.setScalar(0.9)
  scene.add(sky.mesh)

  // Clouds far behind her. She lights them from below as she comes up, and the glass has them too.
  const clouds = createClouds({ across: 'vP.z', up: 'vP.y' })
  clouds.mesh.rotation.y = Math.PI / 2
  clouds.mesh.position.x = -38
  scene.add(clouds.mesh)

  // ------------------------------------------------------------ the name, standing on the glass
  const dark = surface({ skin: `s.albedo=vec3(.012,.008,.014); s.rough=.24; s.f0=vec3(.08); s.coat=1.; s.coatRough=.04;` })
  const name = solidLine('Elpis', { size: 0.63, face: '600', deep: 0.16, bevel: 0.014, tight: -0.05, material: dark, smooth: 10 })
  name.group.rotation.y = Math.PI / 2
  name.group.position.set(-0.75, TOP, 0)
  scene.add(name.group)

  // ------------------------------------------------------------ asking
  const small = createPersona({
    moods: [[0, 'neutral'], [A.hop, 'curious'], [A.type, 'listening'], [A.send, 'thinking'], [A.apart + 0.3, 'happy']],
    looks: [[0, 0, 0], [A.hop + 0.2, 0.8, 0.1], [A.send, 0.7, -0.4]], blinks: [A.hop + 0.35, A.type + 0.8], pushes: [[A.hop + 0.1, 0, -3]],
  }, 760)
  const ask = createAskBar(small, ASK, { em: 0.19 })
  lying.add(ask.root)

  // ------------------------------------------------------------ the guitar, piece by piece
  const guitar = await createGuitar(), dock = await createDock(small, 'I', 'I')
  lying.add(dock.root)
  dock.pose(0, {}, 0.2) // over the strings
  // Small and dark against her face, so that she is as big as she is.
  const birds = createBirds(13)
  scene.add(birds.mesh)
  guitar.root.position.z = TOP
  lying.add(guitar.root)
  const say = flatWords('It builds the app\nwhile you watch.', { size: 1.16, weight: 600, ink: '#FFEFE6', align: 'left', tight: -0.034, gain: 1.05 })
  const note = flatWords('Shortened here. A new app\ntakes about a minute.', { size: 0.42, weight: 520, ink: '#FFD9CC', align: 'left', tight: -0.012, gain: 0.85 })
  scene.add(say.group, note.group)

  // Each piece comes from behind us and stops above its place: [how high it waits, when, from where, how it is turned].
  const from = (x, y, z, rx, ry, rz) => ({ x, y, z, rx, ry, rz })
  const pieces = [
    { g: guitar.neck, wait: 0.75, at: 0, from: from(5, -13, 11, 0.8, 0.4, -0.4) },
    { g: guitar.nut, wait: 1.35, at: 1.15, from: from(8, 3, 7, 0.4, 1.2, 1.4) },
    ...guitar.frets.map((g, i) => ({ g, hot: guitar.fretHot[i], wait: 1.35 + i * 0.05, at: 1.35 + i * 0.22, from: from(i % 2 ? 9 : 5, i % 2 ? 1 : -10, i % 2 ? 5 : 7, 0.3, i % 2 ? 0.9 : -0.9, i % 2 ? 1.2 : -1.2) })),
    ...guitar.strings.map((g, i) => ({ g, hot: guitar.stringHot[i], wait: 2.0 + i * 0.02, at: 2.6 + i * 0.2, from: from((i - 2.5) * 0.3, -16, 2.5, 0.12, 0, 0) })),
    ...guitar.dots.slice(0, 2).map((d, i) => ({ g: d.mesh, wait: 2.55, at: 4.1 + i * 0.35, from: from(3 - i * 2, -3, 9, 5, 3, 0) })),
    { g: guitar.heads[0], wait: 1.7, at: 4.6, from: from(-1, 7, 8, -1.2, 0.4, 0.2) },
    { g: dock.root, home: { x: 0, y: Y(788), z: TOP }, wait: 1.1, at: 5.2, from: from(9, -1.5, 2.2, 0.2, 0.9, -0.5) },
  ]
  const pose = (p, t) => {
    const s = A.apart + 0.12 + p.at * BEAT, a = out5(part(t, s, s + 0.62)), fall = part(t, A.slam + p.wait * 0.012, A.slam + 0.2 + p.wait * 0.045)
    const f = p.from, up = p.wait * (1 - fall * fall * fall) + 0.10 * Math.sin((t - s) * 2.4 + p.at) * a * (1 - fall)
    p.g.visible = t > s - 0.02
    // White-hot on its way in, and it cools where it hangs; once more when it all goes together.
    if (p.hot) p.hot.value = Math.exp(-Math.max(0, t - s - 0.22) * 2.3) + (t > A.slam + 0.16 ? 0.8 * Math.exp(-(t - A.slam - 0.16) * 6) : 0)
    p.g.position.x = (p.home?.x ?? 0) + f.x * (1 - a)
    p.g.position.y = (p.home?.y ?? 0) + f.y * (1 - a)
    p.g.position.z = (p.home?.z ?? 0) + f.z * (1 - a) + up
    p.g.rotation.set(f.rx * (1 - a), f.ry * (1 - a), f.rz * (1 - a))
  }

  // ------------------------------------------------------------ the stage it is built on: a dark floor that mirrors it, two beams, dust
  const ring = { uRing: { value: -9 }, uRingK: { value: 0 }, uCool: { value: 0 }, uForge: wave.uForge }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2), surface({
    uniforms: ring, fragHead: 'uniform float uRing,uRingK,uCool,uForge;',
    skin: `float w=fbm(vP.xz*vec2(.5,.7)); s.albedo=${glsl(hex('#120610'))}*(.8+.4*w); s.rough=.55; s.f0=vec3(.04); s.coat=1.; s.coatRough=.16; s.mirror=1.; s.mirrorRough=.05+.10*w;
      float d=box2(vP.xz,vec2(2.12,4.39),.76); s.emit=${glsl(hex('#ff5a4a'))}*(uForge*.075*exp(-max(d,0.)*1.1)+uCool*(.10*exp(-max(d,0.)*1.5)+.022*exp(-max(d,0.)*.32))+uRingK*exp(-pow((d-uRing)*(1.3+.5*uRing),2.))*(.7+.6*w));`,
  }))
  floor.position.y = -0.26
  scene.add(floor)
  // Light that hangs in the gap between the glass and what is being built on it.
  const haze = new THREE.InstancedMesh(new THREE.PlaneGeometry(6.4, 11), surface({
    two: true, blend: true, add: true, cut: '-1.', uniforms: { uForge: wave.uForge }, vertHead: 'varying float vH;', move: 'vH=float(gl_InstanceID)/15.; p.z+=vH*vH*1.5;', fragHead: 'varying float vH; uniform float uForge;',
    skin: `float d=box2(vO.xy,vec2(1.9,4.1),.5); s.flat_=1.; s.fog=0.; s.alpha=1.; s.emit=mix(vec3(1.,.42,.26),vec3(1.,.16,.34),vH)*uForge*.030*smoothstep(.9,-1.1,d)*(1.-vH)*(.5+1.*fbm(vO.xy*.9+vec2(0.,uTime*.8)+vH*3.));`,
  }), 16)
  for (let i = 0; i < 16; i++) haze.setMatrixAt(i, new THREE.Matrix4())
  haze.frustumCulled = false
  haze.position.z = TOP + 0.02
  haze.renderOrder = 6
  lying.add(haze)
  const ND = 520, dust = createStars(ND, { ray: 0 }), motes = []
  for (let i = 0; i < ND; i++) { const a = r() * 6.283, d = 1 + 9 * Math.sqrt(r()); motes.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, y: r() * 8, s: 0.018 + 0.035 * r() ** 3, v: 0.12 + r() * 0.3, p: r() * 6.28, far: d }); dust.tint.set(i % 3 ? [1, 0.75, 0.62] : [0.75, 0.7, 1], i * 3) }
  scene.add(dust.mesh)
  // The glass is a forge while it builds: embers come off its edges, and the whole app landing in it throws sparks.
  const NE = 240, NB = 340, sparks = createStars(NE + NB, { ray: 0.04, white: 0.25 }), embers = [], burst = [], HOT = [[1, 0.30, 0.07], [1, 0.19, 0.04], [1, 0.46, 0.16]]
  const rimAt = u => { // a point on the phone's outline and which way is out
    const w = 2.02, h = 4.28, x = u * 2 * (w + h) * 2
    return x < 2 * h ? { x: w, z: x - h, nx: 1, nz: 0 } : x < 2 * h + 2 * w ? { x: w - (x - 2 * h), z: h, nx: 0, nz: 1 } : x < 4 * h + 2 * w ? { x: -w, z: h - (x - 2 * h - 2 * w), nx: -1, nz: 0 } : { x: -w + (x - 4 * h - 2 * w), z: -h, nx: 0, nz: -1 }
  }
  for (let i = 0; i < NE + NB; i++) sparks.tint.set(HOT[i % 3], i * 3)
  for (let i = 0; i < NE; i++) { const e = rimAt(r()), k = 0.80 + 0.18 * r(); embers.push({ x: e.x * k, z: e.z * k, nx: e.nx, nz: e.nz, long: 0.8 + 1.2 * r(), phase: r(), up: 1.3 + 2.4 * r(), out: 0.2 + 0.9 * r(), s: 0.09 + 0.17 * r() ** 2, k: r() * 6.28 }) }
  for (let i = 0; i < NB; i++) { const e = rimAt(r()), v = 4 + 19 * r() ** 1.7, a = (r() - 0.5) * 1.3; burst.push({ x: e.x, z: e.z, vx: (e.nx * Math.cos(a) - e.nz * Math.sin(a)) * v, vz: (e.nz * Math.cos(a) + e.nx * Math.sin(a)) * v, vy: 0.5 + 9 * r() ** 2, long: 0.3 + 0.8 * r(), s: 0.08 + 0.15 * r() ** 2, late: 0.02 * r() }) }
  scene.add(sparks.mesh)

  const mirror = { p: V(0, TOP, 0), n: V(0, 1, 0), high: 1.5, gain: 0.6 }, under = { p: V(0, -0.26, 0), n: V(0, 1, 0), high: 1.5, gain: 0.8 }, turnOver = A.send + 0.45
  const deepBack = hex('#0b0711'), mist = hex('#1c0d1f')
  const look = {
    sky: hex('#1b1520', 0.5), horizon: hex('#110b14', 0.5), ground: hex('#0a070c', 0.4), dome: hex('#8c7f9a', 0.3),
    back: [V(), V(), V()], pools: [{ dir: V(-1, 0.14, 0), color: V(), tight: 9 }, { dir: V(-1, 0.02, 0), color: V(), tight: 60 }],
    key: { dir: V(0.3, 1, 0.2), size: 0.2, color: V() }, bounce: hex('#1a1018', 0.3), fill: { dir: V(-1, 0.4, 0), color: V() }, boxes: [], glow: null,
  }
  const strip = { at: V(-9, 0.62, 0), to: V(0, 0.3, 0), w: 13, h: 0.10, color: V(), soft: 0.9, edge: 0.1 }
  const hers = { at: V(-7.5, 1.8, 0), to: V(0, 0.6, 0), w: 4, h: 4, color: V(), soft: 0.5, edge: 0.4, quiet: true }
  const roof = { at: V(-3, 11, -6), to: V(0, 0, 0), w: 12, h: 5, color: V(), soft: 0.3, edge: 0.6 }
  const sideL = { at: V(-11, 5, 4), to: V(0, 0.5, 0), w: 3, h: 9, color: V(), soft: 0.25, edge: 0.7 }
  const sideR = { at: V(10, 4, -7), to: V(0, 0.5, 0), w: 2.4, h: 10, color: V(), soft: 0.25, edge: 0.7 }
  look.boxes = [strip, hers, roof, sideL, sideR]
  const coral = hex('#ff6a4a'), rose = hex('#ff3d7a'), lilac = hex('#b98ad0'), amber = hex('#ffb35c'), plum = hex('#7a1f4c')

  return {
    scene, T: A, parts: { phone: phone.mesh, sun: sky, name: name.group, words: [say.group, note.group], birds: birds.mesh, dock: dock.root },
    async prepare(t) { if (t < A.hop + 0.1) await sun.draw(t); if (t > A.light - 0.2 && t < A.strum + 0.4 && t < A.slam + 3) await small.draw(t) },
    samples: t => (t > A.dive + 0.3 && t < B0 ? 128 : 64), // thin strings, well out of focus
    at(t, s) {
      const e = eyeA(A.cam(t)), cam = aimed(e)

      // ---- sunrise
      const rise = 0.93 * (1 - (1 - part(t, -0.03, T(3.5))) ** 2.3) + 0.07 * soft(part(t, 0, T(6))), sink = part(t, A.over - 0.15, A.light + 0.2) ** 2.2
      const isDawn = t < A.light + 0.4
      sky.mesh.visible = isDawn
      const high = lerp(-1.87, 1.44, rise) + 0.12 * part(t, T(3), T(7)) - 11.5 * sink
      sky.mesh.position.set(-8, high, 0)
      // Gone by the time we are high enough to look over the edge: from here on there is one of her, in the bar.
      sky.uniforms.uShow.value = 1 - soft(part(t, T(7.25), T(7.55)))
      const up = clamp((high + 1.4) / 3)
      const dawn = up * (1 - sink)
      clouds.mesh.visible = t < A.light
      clouds.u.uUp.value = up ** 1.3 * (1 - part(t, A.over - 0.1, A.light - 0.1))
      clouds.u.uSunY.value = 2 + 5 * up
      name.group.visible = t > A.name - 0.05 && t < A.over + 0.13
      name.letters.forEach((m, i) => {
        const q = spring(t, A.name + i * 0.062, 0.62, 0.12), down = inn(part(t, A.over - 0.24 + i * 0.012, A.over + 0.07 + i * 0.012))
        m.position.y = lerp(-0.62, 0.145, q) - 1.15 * down
      })

      // They cross her face while it rises, and are gone behind the name; out of focus they would only be spots on her.
      birds.mesh.visible = t < 1.62
      if (birds.mesh.visible) birds.show(V(-6.4, 1.06 + 0.20 * t, 1.62 - 1.55 * t), V(-0.35, 0.10, -0.93), 0.098 * (1 - soft(part(t, 1.4, 1.62))), 0.19, t)

      wave.uSea.value = 1 - inOut(part(t, T(5.2), A.light - 0.05))
      // ---- the glass wakes
      const lit = out(part(t, A.light, A.light + 0.75))
      wave.uW1.value = 9.6 * lit
      wave.uRim.value = 2.2 * (1 - lit) * part(t, A.light, A.light + 0.05)
      const flood = out(part(t, A.flood, A.flood + 0.7))
      wave.uW2.value = 11 * flood
      phone.gain = lerp(lerp(0.92, 0.34, part(t, A.flood + 0.2, A.apart + 0.6)), 0.95, out(part(t, A.slam + 0.16, A.slam + 0.42)))

      // ---- the bar
      const bar = t > A.light && t < A.send + 0.6, rises = spring(t, A.light + 0.12, 0.6, 0.12), gone = inn(part(t, A.send + 0.2, A.send + 0.62))
      // It melts into the glowing glass.
      ask.root.visible = bar
      ask.gone.value = soft(part(t, A.send + 0.22, A.send + 0.54))
      if (bar) {
        ask.root.position.set(0, Y(788), TOP + lerp(-0.2, 0.17, rises) - 0.62 * gone)
        const hop = spring(t, A.hop, 0.5, 0.22)
        ask.her.mesh.visible = t > A.hop
        ask.her.mesh.position.y = 0.14 - 0.75 * (1 - hop)
        ask.her.uniforms.uSit.value = ask.her.mesh.position.y // cut by the bar's rim, so she comes up out of it
        // Her light goes along the bar with the words, a little further for every letter, and fills it when they are sent.
        const said = KEYS.reduce((sum, at) => sum + out(part(t, at, at + 0.2)), 0) / KEYS.length
        ask.u.uWarm.value = lerp(lerp(0.3, 0.86, said), 1.35, inOut(part(t, A.send, A.send + 0.4)))
        let n = 0
        while (n < KEYS.length && KEYS[n] <= t) n++
        ask.line.all.forEach((m, i) => {
          if (!m) return
          const q = spring(t, KEYS[i], 0.2, 0.16)
          m.visible = t >= KEYS[i]
          m.position.z = lerp(-0.008, 0.014, q)
        })
        ask.ghost.words.forEach(w => { w.show = (n ? 0 : 1) * part(t, A.light + 0.35, A.light + 0.6) })
        const x = ask.left + ask.line.xs[n], prev = ask.left + ask.line.xs[Math.max(0, n - 1)], q = n ? out(part(t, KEYS[n - 1], KEYS[n - 1] + 0.05)) : 1
        ask.caret.position.x = lerp(prev - (n < 2 ? 0.05 : 0), x - (n ? 0 : 0.05), q) + 0.02
        ask.caret.visible = t > A.hop + 0.2 && t < A.send
        const down = part(t, A.send - 0.05, A.send + 0.03) * (1 - part(t, A.send + 0.05, A.send + 0.2))
        ask.send.position.z = BAR.thick - 0.028 * down
        ask.su.uOn.value = part(t, KEYS[1], KEYS[1] + 0.12)
        ask.su.uLit.value = part(t, A.send - 0.02, A.send + 0.08) * (1 - part(t, A.send + 0.3, A.send + 0.6))
      }

      // ---- the pieces
      const isGuitar = t > A.apart - 0.1
      guitar.root.visible = isGuitar
      if (!isGuitar) dock.root.visible = false // (it hangs on the phone, not on the guitar)
      if (isGuitar) {
        for (const p of pieces) pose(p, t)
        // The bar goes while it is behind us, down on the frets: nothing lies across the strings when they start to run.
        if (t > A.dive + 0.9) dock.root.visible = false
        guitar.glow.value = 0.10 + 0.16 * part(t, A.slam + 0.1, A.slam + 0.35)
        for (let i = 0; i < 6; i++) guitar.hit[i] = swing(t, i)
        guitar.warm.value = 1
        // Em to G: the marks hop across the strings.
        if (t > A.slam + 0.6) {
          const hop = (d, i, x0, y0, x1, y1) => { const q = inOut(part(t, A.chord + i * 0.05, A.chord + 0.34 + i * 0.05)); d.group.visible = true; d.set(lerp(x0, x1, q), lerp(y0, y1, q), 0.3 + 0.5 * Math.sin(Math.PI * q)); d.mesh.position.set(0, 0, 0); d.mesh.rotation.set(0, q * Math.PI * 2, 0) }
          hop(guitar.dots[0], 0, 102, 449, 40, 567)
          hop(guitar.dots[1], 1, 164, 449, 350, 567)
          const q = spring(t, A.chord + 0.16, 0.4, 0.15)
          guitar.dots[2].group.visible = t > A.chord + 0.16
          guitar.dots[2].set(102, 449, lerp(1.4, 0.3, q))
          guitar.heads[0].visible = t < A.chord + 0.12
          guitar.heads[1].visible = t >= A.chord + 0.12
        } else { guitar.dots[0].set(102, 449); guitar.dots[1].set(164, 449); guitar.dots[2].group.visible = false; guitar.heads[1].visible = false }
      }

      // ---- words
      const talk = t > A.apart && t < A.dive + 0.4
      say.group.visible = note.group.visible = talk
      if (talk) {
        const slide = 0.5 * soft(part(t, A.apart, A.slam))
        hang(say.group, cam, -8.75 + slide, 3.3, 19, 0.16, e.focus)
        hang(note.group, cam, -8.7 + slide, 1.3, 19, 0.16, e.focus)
        const come = (w, i, a) => { const q = out5(part(t, a + i * 0.05, a + i * 0.05 + 0.6)), g = inn(part(t, A.slam - 0.21, A.slam + 0.01)); w.show = clamp(q * 1.6) * (1 - g); w.mesh.position.copy(w.home); w.mesh.position.y -= 0.7 * (1 - q); w.mesh.position.x -= 0.8 * g; w.mesh.rotation.x = -1.1 * (1 - q) }
        say.words.forEach((w, i) => come(w, i, A.apart + 0.35))
        note.words.forEach((w, i) => come(w, i * 0.4, A.apart + 0.8))
      }

      // ---- light
      const day = out(part(t, A.light, A.light + 0.8)), night = inOut(part(t, A.flood, A.apart + 0.5)), macro = inOut(part(t, A.dive, A.dive + 0.8))
      const studio = day, wine = part(t, T(3.5), T(5.5)) // the night she leaves behind is the phone's own dark red
      look.back[0].copy(hex('#030205')).lerp(hex('#0a0409'), day); look.back[1].copy(hex('#0c0618')).lerp(hex('#2a1018'), wine).lerp(hex('#48103f'), dawn).lerp(hex('#2a1018'), day * (1 - night)).lerp(hex('#12050c'), night); look.back[2].copy(hex('#04030a')).lerp(hex('#060308'), wine).lerp(hex('#140a2c'), dawn).lerp(hex('#060308'), day)
      look.pools[0].color.copy(rose).multiplyScalar(0.16 * dawn).addScaledVector(plum, lerp(0.42, 0.26, night) * Math.max(day, wine * (1 - dawn))); look.pools[0].dir.set(lerp(-1, -0.5, day), lerp(0.1, 0.25, day), lerp(0, -1, day)); look.pools[0].tight = lerp(10, 3.2, day)
      look.pools[1].color.copy(coral).multiplyScalar(0.34 * dawn)
      if (A.dusk) { // the evening she went down in still hangs in the room
        look.back[1].lerp(hex('#7a1c4e'), 0.62 * A.dusk); look.back[2].lerp(hex('#2a0c34'), 0.8 * A.dusk); look.back[0].lerp(hex('#1c0616'), A.dusk)
        look.pools[0].color.addScaledVector(hex('#ff5a5a'), 0.34 * A.dusk); look.pools[0].tight = lerp(look.pools[0].tight, 2.2, A.dusk)
      }
      hers.color.copy(coral).lerp(amber, 0.35).multiplyScalar(3.4 * dawn)
      strip.color.copy(lilac).multiplyScalar(4 * (1 - part(t, T(1.0), T(2.6)))); strip.at.z = lerp(-9, 9, soft(part(t, -0.6, T(2.2))))
      roof.color.set(1, 0.95, 0.9).multiplyScalar(2.6 * studio); sideL.color.set(1, 0.86, 0.78).multiplyScalar(5.5 * studio); sideR.color.set(0.70, 0.72, 1).multiplyScalar(lerp(6, 9, night) * studio)
      look.key.dir.set(lerp(-1, -0.35, day), lerp(0.16, 1, day), lerp(0, 0.45, day)); look.key.size = lerp(0.12, 0.3, day)
      look.key.color.copy(coral).multiplyScalar(1.6 * dawn).addScaledVector(V(1, 0.93, 0.86), 1.25 * studio)
      look.fill.color.copy(coral).multiplyScalar(0.25 * dawn)
      look.domeGain = lerp(0.3, 1.2, studio)
      look.fog = [lerp(40, 15, night), lerp(80, 48, night), 1]
      const g = phone.uniforms.uGain.value * lit * 2.4 + wave.uForge.value * 5, plumNow = flood
      look.glow = ([a, b]) => ({ at: V((a - 0.5) * 3.7, TOP + 0.01, (b - 0.5) * 8), dir: V(0, 1, 0), color: V(lerp(1, 0.75, plumNow), lerp(0.95, 0.18, plumNow), lerp(0.93, 0.18, plumNow)).multiplyScalar(g) })
      const staged = s.glow[0] < soft(part(t, turnOver - 0.30, turnOver + 0.12)), stage = inOut(part(t, turnOver, turnOver + 0.7)) * (1 - inOut(part(t, A.dive, A.dive + 0.6)))
      mirror.gain = 0.6 * (1 - part(t, A.send, turnOver)); under.gain = 0.85 * part(t, turnOver, turnOver + 0.4)
      phone.uniforms.uGlass.value = staged ? 0 : 1
      floor.visible = staged
      roof.quiet = sideL.quiet = sideR.quiet = staged
      const shut = part(t, A.slam + 0.02, A.slam + 0.24)
      wave.uForge.value = 1.5 * inOut(part(t, A.apart - 0.1, A.apart + 1.1)) * (1 + 0.5 * part(t, A.slam - 0.8, A.slam)) * (1 - shut) ** 2
      haze.visible = wave.uForge.value > 0.002
      // The floor is still warm under it, and cools.
      ring.uCool.value = part(t, A.slam + 0.1, A.slam + 0.2) * lerp(1.5, 0.8, out(part(t, A.slam + 0.2, A.slam + 1.2)))
      ring.uCool.value *= 1 + 1.4 * A.dusk
      ring.uRing.value = 13 * out(part(t, A.slam + 0.16, A.slam + 0.95)); ring.uRingK.value = 0.9 * (1 - part(t, A.slam + 0.16, A.slam + 0.8)) ** 1.5 * part(t, A.slam + 0.14, A.slam + 0.17)
      dust.mesh.visible = stage > 0.002
      if (dust.mesh.visible) {
        const puff = t > A.slam + 0.17 ? 1 - Math.exp(-(t - A.slam - 0.17) * 3.2) : 0
        for (let i = 0; i < ND; i++) {
          const d = motes[i], o = i * 4, out = 1 + (2.6 * puff) / (0.6 + d.far * 0.35)
          dust.at[o] = d.x * out + 0.25 * Math.sin((t + A.air) * 0.8 + d.p); dust.at[o + 1] = ((d.y + (t + A.air) * d.v + 1.2 * puff * Math.exp(-d.y * 0.5)) % 8) - 0.1; dust.at[o + 2] = d.z * out + 0.25 * Math.cos((t + A.air) * 0.7 + d.p); dust.at[o + 3] = d.s
          const away = Math.hypot(dust.at[o] - cam.eye.x, dust.at[o + 1] - cam.eye.y, dust.at[o + 2] - cam.eye.z)
          dust.glow[i] = stage * (0.5 + 0.5 * Math.sin((t + A.air) * 2 + d.p * 3)) * 0.9 * part(away, 5, 9)
        }
        dust.blur(cam, e.focus, e.lens)
        dust.show()
      }
      sparks.mesh.visible = t > A.apart && (t < A.slam + 1.4 || A.embers > 0)
      if (sparks.mesh.visible) {
        embers.forEach((m, i) => {
          const c = (t - A.apart) / m.long + m.phase, a = c - Math.floor(c), age = a * m.long, born = t - age, o = i * 4, live = born > A.apart + 0.15 && born < A.slam - 0.1
          sparks.at[o] = m.x + m.nx * m.out * age + 0.14 * Math.sin(age * 6 + m.k) * age; sparks.at[o + 1] = TOP + 0.02 + m.up * age * (1 - 0.3 * a); sparks.at[o + 2] = m.z + m.nz * m.out * age + 0.14 * Math.cos(age * 5 + m.k) * age; sparks.at[o + 3] = m.s
          sparks.glow[i] = live ? 4.2 * (1 - a) ** 1.6 * Math.min(1, age * 14) * (0.65 + 0.35 * Math.sin(t * 31 + m.k)) : 0
          if (A.embers > 0 && t > A.slam) { // slower now, and each comes round again in time with the loop
            const long = tempo.loop * (1 + (i % 2)), b = (t + A.air) / long + m.phase, x = b - Math.floor(b), up = x * long * (0.55 + 0.5 * m.up) * 0.62
            sparks.at[o] = m.x + m.nx * (0.25 + 1.5 * m.out * x) + 0.22 * Math.sin(x * 9 + m.k) * x; sparks.at[o + 1] = TOP - 0.3 + up; sparks.at[o + 2] = m.z + m.nz * (0.25 + 1.5 * m.out * x) + 0.22 * Math.cos(x * 8 + m.k) * x; sparks.at[o + 3] = m.s * 0.9
            sparks.glow[i] = A.embers * 3.4 * (1 - x) ** 1.4 * Math.min(1, x * 12) * (0.6 + 0.4 * Math.sin(x * 60 + m.k))
          }
        })
        burst.forEach((m, i) => {
          const j = NE + i, a = t - A.slam - 0.175 - m.late, o = j * 4, k = a > 0 ? (1 - Math.exp(-3 * a)) / 3 : 0
          sparks.at[o] = m.x + m.vx * k; sparks.at[o + 1] = Math.max(-0.22, TOP - 0.1 + m.vy * k - 4.2 * a * a); sparks.at[o + 2] = m.z + m.vz * k; sparks.at[o + 3] = m.s
          sparks.glow[j] = a > 0 && a < m.long ? 8 * (1 - a / m.long) ** 1.5 : 0
        })
        sparks.blur(cam, e.focus, e.lens)
        sparks.show()
      }
      return { scene, look, mirror: staged ? under : mirror, bounds: { at: V(0, 0.8, 0), r: macro > 0.5 ? 5.2 : 6.5 }, view: { ...cam, fov: e.fov, focus: e.focus, lens: e.lens, near: 0.03 } }
    },
    grade: t => ({ glow: lerp(0.085, 0.06, part(t, A.over, A.light + 0.5)), over: 1.0, edge: 0.16, spread: 0.92 }),
  }
}
