// Lights out, only her eyes. Then a hall of phones turns to face us, row after row, as far as it goes.
// Half way down it one of them is waiting. It is asked for something, changes, and all the others become stars.
import * as THREE from 'three'
import { hex, surface, glsl } from './shade.js'
import { SOLO } from './engine.js'
import { createPhone, BODY } from './phone.js'
import { createCrowd, stand } from './crowd.js'
import { createPersona, personaSheet } from './persona.js'
import { createDock, FACE } from './dock.js'
import { createStars } from './stars.js'
import { flatWords } from './type.js'
import { status } from './screens.js'
import { board } from './tex.js'
import { X, Y } from './guitar.js'
import { V, BEAT, lerp, clamp, part, inOut, soft, out, out5, inn, whip, spring, curve, aimed, hang, rand, deg, w as tune } from './ease.js'

const T = u => u * BEAT
export const E = { from: T(48), on: T(49), dive: T(54.7), tap: T(57.1), ask: T(58.35), add: T(61.0), flip: T(62.0), out: T(68.1), end: T(69), cam: t => t, air: 0, wait: 0, dim: 0 }
const ASK = 'Add Twinkle Twinkle', r0 = rand(31)
export const MORE = []
{ let at = E.ask; for (const ch of ASK) { MORE.push(at); at += 0.03 + r0() * 0.02 } }
export const NOTES = [0, 1, 2, 3, 4, 5, 6].map(i => E.flip + 0.52 + i * 0.26)
const SPOTS = [[105, 550], [105, 550], [225, 224], [225, 224], [225, 445], [225, 445], [225, 224]] // where the mark sits for each note
const LEAVE = E.out - 0.25 // the words are gone before the phone comes across to the middle
const AHEAD = 60
const ROWS = 62, GAP = 5.4, HZ = -178, HY = BODY.h / 2 + 0.55
const RIB = [[12.4, 4.9], [12.0, 14.2], [9.4, 22.6], [3.2, 27.4]] // one rib of the hall from the front, left side then right
const FRAMES = 114

export async function createE() {
  const scene = new THREE.Scene(), r = rand(23), n = ROWS * RIB.length * 2, cards = [], spots = []
  let last = 0
  for (let k = 0; k < ROWS; k++) RIB.forEach(([x, y], j) => [-1, 1].forEach(side => {
    let c
    do c = Math.floor(r() * 13); while (c === last || c === cards[cards.length - 8])
    last = c
    cards.push(c)
    const z = 4 - k * GAP - (j % 2) * GAP * 0.5
    spots.push({ x: side * x, y, z, late: r() * 0.08, spin: r() < 0.5 ? 1 : -1, to: [side * (4 + r() * 90), 3 + r() ** 1.3 * 78, HZ - 12 - r() * 90], size: 0.38 + r() ** 4 * 1.35, wink: r() * 6.28 })
  }))
  // Dealt again, twice, so that no phone ever has the same screen as one beside it, before the wave or after it.
  const other = [], deal = rand(71), beside = [1, 2, 3, 6, 7, 8, 9, 10, 16]
  for (const pack of [cards, other]) for (let i = 0; i < n; i++) { let c, tries = 0; do c = Math.floor(deal() * 13); while (tries++ < 400 && (beside.some(k => pack[i - k] === c && i >= k) || (pack === other && cards[i] === c))); pack[i] = c }
  const crowd = await createCrowd(n, cards, { back: V(0.012, 0.011, 0.014) })
  scene.add(crowd.mesh)
  const stars = createStars(n)
  scene.add(stars.mesh)
  { const c = [[1, 0.82, 0.42], [0.75, 0.84, 1], [1, 0.93, 0.8], [0.62, 0.72, 1]]; for (let i = 0; i < n; i++) stars.tint.set(c[i % 4], i * 3) }

  // The ground is black water. It takes a ring for every note.
  const rings = { uRing: { value: NOTES.map(() => new THREE.Vector2(0, 0)) }, uCalm: { value: 0 } }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 900).rotateX(-Math.PI / 2).translate(0, 0, -300), surface({
    uniforms: rings, fragHead: `uniform vec2 uRing[${NOTES.length}]; uniform float uCalm;`,
    skin: `vec2 q=vP.xz-vec2(0.,${(HZ + 0.4).toFixed(2)}); float r=length(q); vec2 dir=q/max(r,.01), g=vec2(0.);
      for(int i=0;i<${NOTES.length};i++){ float a=uRing[i].x; if(a<=0.) continue; float x=r-a*9.; g+=dir*cos(x*2.4)*exp(-x*x*.22)*exp(-a*1.5)*uRing[i].y; }
      vec2 w=vP.xz; g+=uCalm*(vec2(noise(w*.55+uTime*.5),noise(w*.55+40.-uTime*.4))-.5)*.35;
      s.albedo=vec3(.003,.003,.006); s.rough=.3; s.f0=vec3(.10); s.coat=1.; s.coatRough=.04; s.mirror=1.; s.mirrorRough=.018; s.warp=vec3(g.x,0.,g.y)*.55; s.N=normalize(vec3(-g.x*.14,1.,-g.y*.14));`,
  }))
  scene.add(floor)

  // The sky the phones go up into: deep blue at the water, black overhead, the milky way leaning across it.
  // The stars spread out from behind the phone and then the whole sky turns about it, each star drawing its own line, as in a picture taken all night.
  const POLE = V(0, 0, -1), side0 = V(1, 0, 0), up0 = V(0, 1, 0)
  const sky = { uBlue: { value: 0 }, uPole: { value: POLE }, uPA: { value: side0 }, uPB: { value: up0 }, uTurn: { value: 0 }, uLong: { value: 0 }, uWide: { value: 0 } }, across = V(0.52, 0.62, 0.59).normalize(), along = V(0, 1, 0).cross(across).normalize(), over = across.clone().cross(along)
  const heaven = new THREE.Mesh(new THREE.SphereGeometry(620, 64, 48), surface({
    two: true, blend: true, add: true, cut: '-1.', uniforms: sky,
    fragHead: `uniform float uBlue, uTurn, uLong, uWide; uniform vec3 uPole, uPA, uPB;
      // Stars on rings about the pole; every one has a line behind it as long as the sky has turned.
      vec3 trails(float rho, float th, float many, float thin, float seed){
        float u=rho*many, i=floor(u); vec3 s=vec3(0.);
        for(int j=0;j<3;j++){ float h=hash(vec2(i,float(j)*7.3+seed)), h2=hash(vec2(i*1.7+3.1,float(j)*3.9+seed)), b=.10+1.5*pow(hash(vec2(i+.5,float(j)+seed*2.)),6.);
          float off=(fract(u)-.2-.6*h2)/many/thin, x=mod(h*6.28318+uTurn-th,6.28318), l=x>3.6?x-6.28318:x;
          float line=exp(-off*off)*smoothstep(max(uLong,.002),uLong*.15,l)*step(0.,l)*smoothstep(0.,.06,uLong), head=exp(-off*off-pow(l*sin(rho)/thin,2.));
          s+=mix(vec3(.62,.75,1.),vec3(1.,.84,.62),h2*h2)*b*(line*.62+head*1.5); }
        return s; }
      float dots(vec2 p, float size, float many){ vec2 g=floor(p),f=fract(p); float s=0.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 o=vec2(float(i),float(j)),h=hash2(g+o); if(hash(g+o+9.7)>many) continue; float l=length(f-o-h); s+=exp(-l*l/(size*size))*(.25+1.6*pow(hash(g+o+4.4),5.))*(.72+.28*sin(uTime*(3.+4.*h.x)+h.y*40.)); } return s; }`,
    skin: `vec3 d=-V; float y=max(0.,d.y); float c0=clamp(dot(d,uPole),-1.,1.), rho=acos(c0), th=atan(dot(d,uPB),dot(d,uPA)), open=smoothstep(uWide,uWide*.55,rho);
      // (The milky way turns with it.)
      { float cs=cos(uTurn), sn=sin(uTurn); d=d*cs+cross(uPole,d)*sn+uPole*dot(uPole,d)*(1.-cs); }
      float w=dot(d,${glsl(across)}); vec2 q=vec2(atan(dot(d,${glsl(over)}),dot(d,${glsl(along)}))*2.6,w*5.2);
      float cloud=fbm(q*1.3+3.), dust=fbm(q*2.7+vec2(11.,5.)), band=exp(-pow((w+.05*(cloud-.5))/.20,2.));
      vec3 c=mix(${glsl(hex('#2f55d8', 0.19))},${glsl(hex('#101c66', 0.36))},smoothstep(0.,.10,y)); c=mix(c,vec3(.0),smoothstep(.06,.55,y));
      c+=band*(${glsl(hex('#7f8dff'))}*.20*smoothstep(.25,.8,cloud)+${glsl(hex('#ffb1c9'))}*.10*smoothstep(.45,.85,cloud))*(1.-.75*smoothstep(.45,.62,dust))*open;
      if(uPass!=1) c+=(trails(rho,th,300.,.00085,1.)*.95+trails(rho,th,96.,.0013,5.)*1.9)*open*smoothstep(-.005,.05,-V.y)*(uPass==2?1.1:1.);
      s_.x=0.; `.replace('s_.x=0.; ', '') + `s.flat_=1.; s.fog=0.; s.emit=c*uBlue*(uPass==2?.5:1.);`,
  }))
  heaven.position.z = HZ
  heaven.renderOrder = -2
  scene.add(heaven)

  // ------------------------------------------------------------ the one we came for
  const guitar = board(1170, 2532), song = board(1170, 2532), frames = []
  { const i = new Image(); i.src = 'rec/chords-g.jpg'; await i.decode(); guitar.brush.drawImage(i, 0, 0); status(guitar.brush, '#FFEAF2'); guitar.done() }
  for (let i = 0; i < FRAMES; i++) { const im = new Image(); im.src = `rec/song/${String(i).padStart(3, '0')}.webp`; frames.push(im) }
  await Promise.all(frames.map(f => f.decode()))
  const hero = createPhone(guitar.texture, { glass: 0 }), body = new THREE.Group()
  body.add(hero.mesh)
  scene.add(body)
  const her = createPersona({
    moods: [[0, 'neutral'], [E.on, 'happy'], [E.tap, 'listening'], [E.add, 'thinking'], [E.flip + 0.3, 'happy']],
    looks: [[0, 0, 0], [E.from + 0.12, -0.5, 0], [E.on, 0, 0], [E.tap + 0.3, 0.85, 0], [E.add, 0.5, -0.5], [E.flip + 0.4, -0.7, -0.5]],
    blinks: [E.from + 0.2, E.tap + 0.45, E.flip + 1.2], pushes: [[E.on, 0, -3], [E.tap + 0.04, 0, -2.5]], lids: [[0, 1], [E.from + 0.02, 1], [E.from + 0.12, 0]],
  }, 1100)
  const face = personaSheet(her, 1, { eyes: 2.4, gain: 1 })
  scene.add(face.mesh)
  const dock = await createDock(her, ASK, 'Change anything')
  hero.mesh.add(dock.root)

  // She leaves a trail on her way in.
  const TAIL = 110, tail = createStars(TAIL, { ray: 0.25, white: 0.9 })
  for (let i = 0; i < TAIL; i++) tail.tint.set([[1, 0.55, 0.30], [1, 0.38, 0.42], [1, 0.72, 0.36]][i % 3], i * 3)
  scene.add(tail.mesh)

  // The mark that hops from string to string, a gold lamp.
  const disc = new THREE.LatheGeometry([[0, 0.08], [0.2, 0.08], [0.226, 0.075], [0.24, 0.06], [0.246, 0.04], [0.246, 0], [0, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 56).rotateX(Math.PI / 2)
  const digits = board(768, 256), c = digits.brush
  c.font = '600 128px ui-serif, Georgia, serif'; c.textAlign = 'center'; c.fillStyle = '#fff'; ['0', '2', '3'].forEach((d, i) => c.fillText(d, 128 + i * 256, 172)); digits.done()
  const gold = { uDigits: { value: digits.texture }, uWhich: { value: 0 }, uHeat: { value: 1 } }
  const mark = new THREE.Mesh(disc, surface({ two: true, uniforms: gold, fragHead: 'uniform sampler2D uDigits; uniform float uWhich,uHeat;', skin: `float a=vO.z>.07?texture2D(uDigits,vec2((vO.x/.492+.5+uWhich)/3.,vO.y/.492+.5)).a:0.; s.albedo=${glsl(hex('#FFD65C'))}; s.emit=mix(${glsl(hex('#FFD65C'))}*uHeat,vec3(.05,.02,.01),a); s.rough=.3; s.coat=1.; s.coatRough=.04; s.fog=0.;` }))
  hero.mesh.add(mark)
  const lamp = createStars(NOTES.length * 2, { ray: 0.7, white: 1.4, halo: 0.42, tight: 260 })
  lamp.mesh.material.depthTest = false // light, not a thing: the glass it leaves does not cut it
  scene.add(lamp.mesh)

  // What the new tab throws off as it drops into place.
  const NP = 26, puff = createStars(NP, { ray: 0.3, white: 0.8 }), chips = Array.from({ length: NP }, (_, i) => { const a = (i / NP) * 6.283 + r() * 0.3, v = 2.2 + 3.6 * r(); return { x: Math.cos(a) * v, y: Math.sin(a) * v * 0.8 + 0.6, z: 1 + 2.2 * r(), s: 0.10 + 0.16 * r() ** 2, long: 0.28 + 0.3 * r() } })
  scene.add(puff.mesh)

  const any = flatWords('Anything you need.', { size: 1.62, weight: 600, ink: '#FFFFFF', tight: -0.036, align: 'center', gain: 1.15 })
  const then = flatWords('Then change it\nby asking.', { size: 1.42, weight: 600, ink: '#F4F2FF', tight: -0.036, gain: 1.05 })
  scene.add(any.group, then.group)
  // The hall goes quiet behind the words.
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(27, 10), surface({ blend: true, uniforms: { uVeil: { value: 0 } }, fragHead: 'uniform float uVeil;', skin: 'vec2 q=(vUv-.5)*2.; float r=length(q*vec2(1.,1.15)); s.flat_=1.; s.fog=0.; s.emit=vec3(.0); s.alpha=uVeil*smoothstep(1.,.15,r);' }))
  veil.layers.set(SOLO)
  veil.renderOrder = 4
  for (const g of [any.group, then.group]) g.traverse(o => { o.renderOrder = 5 })
  scene.add(veil)

  const DY = HY + Y(788)
  const ride = curve([
    [E.from - 0.1, { x: 0, y: 8.6, z: 9, az: 0, el: -2, d: 17, dx: 0, dy: 0, fov: 46, focus: 34, lens: 0.05, roll: 0 }],
    [E.on, { z: 7 }],
    [T(49.8), { z: -12, roll: 0.02, fov: 54, focus: 14 }],
    [T(51.2), { z: -58, x: 0.6, roll: 0.05 }],
    [T(53), { z: -100, x: -0.8, roll: -0.045 }],
    [T(54.5), { z: -152, x: 0, roll: 0.02, fov: 50, focus: 24 }],
    [T(55.6), { z: HZ, y: HY, az: -16, el: 1.5, d: 18.5, fov: 34, focus: 17.5, roll: 0, lens: 0.09 }],
    [T(56.7), { az: -30, el: 3, d: 14.5, y: HY - 0.4, fov: 32, focus: 13.6 }],
    [T(57.9), { x: 0.5, y: DY + 0.05, z: HZ + 0.35, az: 24, el: 12, d: 3.9, fov: 32, focus: 3.7, roll: 0.06, lens: 0.075 }],
    [T(59.2), { x: 0.1, az: 30, el: 12, d: 3.3, focus: 3.15 }],
    [T(60.7), { x: 0.42, az: 12, el: 13, d: 3.25, focus: 3.15, roll: 0.03 }],
    [T(61.5), { x: 0.2, y: DY + 0.2, az: -14, el: 13, d: 4.6, focus: 4.4, roll: -0.02 }],
    [T(62.0), { x: 0, y: DY + 1.6, z: HZ, az: -24, el: 6, d: 9.5, dx: 1.2, focus: 9.2, roll: -0.01, lens: 0.07 }],
    [T(62.9), { x: 0, y: HY - 1.3, z: HZ, az: -30, el: -4.6, d: 21.5, dx: 4.0, dy: 0, fov: 33, focus: 21, roll: 0, lens: 0.035 }],
    [T(64.4), { az: -11, y: HY - 1.1, el: -5.2, d: 22.4, dx: 4.2, focus: 22 }],
    [T(67.6), { az: 7, y: HY - 0.85, el: -4.6, d: 20.2, dx: 3.7, focus: 19.5 }],
    [T(68.5), { az: 3, el: -2, d: 17.5, dx: 0.6, y: HY, fov: 32, focus: 17 }],
    [E.end, { az: 0, el: 0, d: 26, dx: 0, focus: 25 }],
  ])
  // The pole stands behind the phone's upper half, as seen from the middle of the shot.
  const HUB = V(0, HY + 1.3, HZ)
  POLE.copy(HUB).sub(aimed(ride(T(66.4))).eye).normalize(); side0.copy(POLE).cross(V(0, 1, 0)).normalize(); up0.copy(side0).cross(POLE)
  const wheel = t => { const x = Math.max(0, t - E.flip - 0.42), r = 0.55; return 0.66 * (x < r ? (x * x) / (2 * r) : x - r / 2) + 0.9 * Math.max(0, t - E.out) ** 2 }
  const look = {
    sky: V(), horizon: V(), ground: V(), dome: hex('#8c7f9a', 0.10),
    back: [V(), V(), V()], pools: [{ dir: V(0, 0.02, -1), color: V(), tight: 26 }, { dir: V(0, 0.0, -1), color: V(), tight: 3 }],
    key: { dir: V(0.35, 1, 0.7), size: 0.2, color: V() }, bounce: hex('#1a1018', 0.2), fog: [60, 250, 0.9],
    boxes: [
      { at: V(0, 40, 0), to: V(0, 0, 0), w: 16, h: 500, up: V(0, 0, 1), color: V(0.8, 0.85, 1), soft: 0.4, quiet: true },
      { at: V(-9, 6, HZ + 5), to: V(0, 5, HZ), w: 1.6, h: 14, color: V(), soft: 0.25, quiet: true },
      { at: V(10, 7, HZ + 2), to: V(0, 5, HZ), w: 2.2, h: 12, color: V(), soft: 0.25, quiet: true },
      { at: V(-8, 5, HZ - 7), to: V(0, 5, HZ), w: 1.4, h: 13, color: V(), soft: 0.3, quiet: true },
    ],
  }
  const mirror = { p: V(0, 0, 0), n: V(0, 1, 0), high: 9, gain: 0.62 }
  const warm = hex('#ff8a55'), night = hex('#2a46c8'), at3 = V()
  const into = t => part(t, E.dive, T(56.5)) ** 1.5
  const tw = i => { const x = Math.sin(i * 91.7 + 3.1) * 43758.5; return x - Math.floor(x) }
  const songAt = t => clamp(Math.round((600 + ((t - NOTES[0]) / 0.26) * 260 - 500) / (1000 / 60)), 0, FRAMES - 1)
  let shown = -1
  return {
    scene, E, parts: { phone: hero.mesh, words: [any.group, then.group, veil], face: face.mesh }, samples: t => (t > E.flip + 0.25 && t < E.flip + 1.1 ? 128 : 64), // points of light on their way
    async prepare(t) {
      await her.draw(t)
      const f = songAt(t)
      if (t > E.flip - 0.05 && f !== shown) { shown = f; song.brush.drawImage(frames[f], 0, 0); status(song.brush, '#F1F2FF'); song.done() }
    },
    at(t) {
      const e = ride(E.cam(t)), cam = aimed(e), { eye } = cam
      // ---- the hall: light runs off down it, each phone turning its face to us; later each turns away and is a star.
      const close = t > E.flip - 0.1, turnSky = wheel(t + E.air), tc = Math.cos(-turnSky), ts = Math.sin(-turnSky)
      for (let i = 0; i < n; i++) {
        const s = spots[i], a = t - E.on + 0.13 - s.late - tOf(10 - s.z), q = a <= 0 ? 0 : 1 - Math.exp(-a * 17) * (1 + a * 17)
        const far = Math.abs(s.z - HZ), b = close ? t - E.flip - 0.04 - far / 260 - s.late : -1, go = b <= 0 ? 0 : inOut(clamp(b / 0.55)), k = 1 - go
        const w1 = whip(clamp((t - T(52.2) - (s.z + 92) / 165 - (s.y - 9) / 105 - s.late * 0.4) / 0.36))
        crowd.card[i] = w1 > 0.5 ? other[i] : cards[i]
        const turn = (1 - q) * Math.PI * s.spin + go * Math.PI * 1.5 * s.spin + w1 * Math.PI * 2 * s.spin
        let nx = -s.x, ny = 9 - s.y, nz = 16
        { const dx = eye.x - s.x, dy = eye.y - s.y, dz = Math.max(6, eye.z - s.z), l = Math.hypot(dx, dy, dz), m = Math.hypot(nx, ny, nz); nx = 0.55 * nx / m + 0.45 * dx / l; ny = 0.55 * ny / m + 0.45 * dy / l; nz = 0.55 * nz / m + 0.45 * dz / l }
        const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l
        const ux0 = -nx * ny, uy0 = 1 - ny * ny, uz0 = -nz * ny, ul = Math.hypot(ux0, uy0, uz0), ux = ux0 / ul, uy = uy0 / ul, uz = uz0 / ul
        const co = Math.cos(turn), si = Math.sin(turn), rx = uy * nz - uz * ny, ry = uz * nx - ux * nz, rz = ux * ny - uy * nx
        const px = lerp(s.x, s.to[0], go), py = lerp(s.y, s.to[1], go) + 0.12 * Math.sin(t * 2 + i), pz = lerp(s.z, s.to[2], go)
        // (Those behind the eye when it backs away through their row are gone before it gets there.)
        stand(crowd.mesh, i, px, py, pz, nx * co + rx * si, ny * co + ry * si, nz * co + rz * si, ux, uy, uz, Math.max(0.0001, close && s.z > HZ + 7 ? 0 : k))
        crowd.on[i] = (q * (1 + 1.6 * Math.exp(-Math.max(0, a) * 5) * (a > 0 ? 1 : 0)) + 2 * go) * (1 - 0.955 * E.dim)
        const o = i * 4
        stars.at[o] = px; stars.at[o + 1] = py + 0.5 * Math.max(0, b); stars.at[o + 2] = pz; stars.at[o + 3] = s.size * (0.7 + far * 0.012)
        if (turnSky > 0) { // and round with the rest of the sky, down into the water and up out of it
          const vx = stars.at[o] - HUB.x, vy = stars.at[o + 1] - HUB.y, vz = stars.at[o + 2] - HUB.z, dt = (POLE.x * vx + POLE.y * vy + POLE.z * vz) * (1 - tc)
          stars.at[o] = HUB.x + vx * tc + (POLE.y * vz - POLE.z * vy) * ts + POLE.x * dt; stars.at[o + 1] = HUB.y + vy * tc + (POLE.z * vx - POLE.x * vz) * ts + POLE.y * dt; stars.at[o + 2] = HUB.z + vz * tc + (POLE.x * vy - POLE.y * vx) * ts + POLE.z * dt
        }
        stars.glow[i] = b <= 0 ? 0 : clamp(b * 4) * (0.55 + 0.45 * Math.sin((t + E.air) * 5 + s.wink) ** 2) + 2.4 * Math.exp(-b * 6) * clamp(b * 8)
        if (turnSky > 0) stars.glow[i] *= soft(clamp((stars.at[o + 1] - 0.3) / 3))
      }
      const gone = soft(part(t, E.out - 0.052, E.end - 0.05))
      for (let i = 0; i < n; i++) stars.glow[i] *= (1 - gone) ** 2
      stars.blur(cam, e.focus, e.lens)
      crowd.show(); stars.show()
      stars.mesh.visible = close

      // ---- her: two eyes in the dark, the light at the far end, and last the face in the phone's corner
      const lit = out(part(t, E.on - 0.03, E.on + 0.3)), dive = into(t), back = 1 - (1 - part(t, E.on, E.on + 0.75)) ** 3
      body.position.set(0, HY + 0.1 * Math.sin((t + E.air) * tune(1.9)) * part(t, E.flip, E.flip + 1), HZ)
      const flip = whip(part(t, E.flip, E.flip + 0.78)), turned = flip * Math.PI * 2
      body.rotation.set(0, -turned + deg(2) * Math.sin((t + E.air) * tune(1.3)), 0)
      const isNew = turned > Math.PI
      hero.picture = isNew ? song.texture : guitar.texture
      const woke = out(part(t, T(56.42), T(56.95)))
      hero.gain = lerp(0.16, 0.98, woke) + 1.1 * woke * Math.exp(-Math.max(0, t - T(56.5)) * 7)
      const showFace = t < T(56.5)
      face.mesh.visible = showFace
      at3.set(FACE[0], HY + Y(788) + 0.3, HZ + 0.25 + 0.05 + 0.16)
      // Down the hall she walks ahead of us on the water, small under all those phones, and waits at the one we came for. Then a hop into its corner.
      const gap = eye.z - AHEAD - (HZ + 5), lead = HZ + 5 + 0.5 * (gap + Math.hypot(gap, 12)), z0 = lerp(-8, lead, back), y0 = lerp(8.9, 4.5, back)
      // (Seen from where we are the hop stays over the phone's face, though it is well in front of it.)
      const lean = (eye.x / Math.max(8, eye.z - HZ)) * soft(clamp(dive * 4))
      const wayTo = k => {
        const z = lerp(z0, at3.z, k ** 0.9) + 1.0 * Math.sin(Math.PI * k)
        return V(lerp(0, at3.x, k ** 1.4) - 1.3 * Math.sin(Math.PI * k) * (1 - k) + (z - at3.z) * lean, lerp(y0, at3.y, k ** 1.3) + 3.4 * Math.sin(Math.PI * k ** 0.85) * (1 - 0.35 * k), z)
      }
      const wide = k => Math.exp(lerp(Math.log(lerp(3.2, 5, back)), Math.log(0.53), k ** 0.8))
      face.mesh.position.copy(wayTo(dive))
      face.mesh.scale.setScalar(wide(dive))
      tail.mesh.visible = t > E.dive && t < T(57.4)
      const here = wayTo(dive), room = wide(dive)
      for (let i = 0; i < TAIL; i++) {
        const b = t - 0.0055 * (i + 1 + tw(i + 9)), k = into(b), p = wayTo(k), o = i * 4, old = i / TAIL, end = part(t, T(56.5), T(57.2)), loose = 0.55 * wide(k) * (0.25 + 0.75 * old)
        tail.at[o] = p.x + (tw(i) - 0.5) * loose; tail.at[o + 1] = p.y - 0.12 * wide(k) + (tw(i + 50) - 0.5) * loose - 2.2 * old * old * room; tail.at[o + 2] = p.z - 0.2 * room; tail.at[o + 3] = Math.max(0.001, lerp(0.40, 0.14, old) * (0.35 + 1.1 * tw(i + 23) ** 2))
        // It begins behind her, never over her face.
        const clear = clamp((p.distanceTo(here) / room - 0.75) * 1.6)
        tail.glow[i] = 0.85 * (1 - old) ** 1.3 * clear * clamp((k - 0.02) * 9) * (1 - end)
      }
      tail.blur(cam, e.focus, e.lens)
      tail.show()
      face.uniforms.uHem.value = 0.34
      face.uniforms.uDim.value = 1 - lit
      face.uniforms.uGain.value = lerp(1.3, 1, dive)
      look.pools[0].color.copy(warm).multiplyScalar(0.5 * lit * (1 - dive))

      // ---- the dock opens, takes the words, and closes round one tab more
      const open = whip(part(t, E.tap + 0.03, E.tap + 0.47)) * (1 - whip(part(t, E.add + 0.05, E.add + 0.38)))
      const press = part(t, E.tap - 0.06, E.tap) * (1 - part(t, E.tap + 0.02, E.tap + 0.14))
      const ready = dock.pose(open, { asked: t > E.add, landed: part(t, E.add + 0.38, E.add + 0.44), chosen: soft(part(t, E.add + 0.42, E.add + 0.52)) }, 0.16 * soft(open) - 0.04 * press)
      const { ask } = dock
      ask.her.mesh.visible = !showFace
      ask.u.uWarm.value += 0.54 * open * (MORE.reduce((sum, at) => sum + out(part(t, at, at + 0.2)), 0) / MORE.length) // her light goes along with the words, as the first time
      let k = 0
      while (k < MORE.length && MORE[k] <= t) k++
      const isAsk = open > 0.5
      ask.line.group.visible = isAsk
      ask.line.all.forEach((m, i) => { if (m) { m.visible = t >= MORE[i]; m.position.z = lerp(-0.03, 0.014, spring(t, MORE[i], 0.2, 0.16)) } })
      ask.ghost.words.forEach(w => { w.show = isAsk && !k ? ready : 0 })
      const x1 = ask.left + ask.line.xs[k], x0 = ask.left + ask.line.xs[Math.max(0, k - 1)]
      ask.caret.position.x = lerp(x0 - (k < 2 ? 0.05 : 0), x1 - (k ? 0 : 0.05), k ? out(part(t, MORE[k - 1], MORE[k - 1] + 0.05)) : 1) + 0.02
      ask.caret.visible = isAsk && t > E.tap + 0.4 && t < E.add
      ask.su.uOn.value = part(t, MORE[1], MORE[1] + 0.1)
      ask.su.uLit.value = part(t, E.add - 0.02, E.add + 0.06) * (1 - part(t, E.add + 0.2, E.add + 0.4))
      // The new tab drops in, turning once.
      const pop = t - E.add - 0.09, inAt = clamp(pop / 0.33)
      dock.icon.mesh.visible = pop > 0 && pop < 1.2
      dock.icon.mesh.position.set(lerp(1.4, X(14 + 5 + 2.5 * 69.5), out(inAt)), 0.085 + 1.15 * Math.sin(Math.PI * inAt ** 0.8), lerp(0.4, 0.24, inAt) + 0.7 * Math.sin(Math.PI * inAt))
      dock.icon.mesh.rotation.set(0, Math.PI * 2 * out(inAt), 0)
      dock.icon.mesh.scale.setScalar(lerp(2.4, 1, inn(inAt)))

      const lands = t - E.add - 0.42
      puff.mesh.visible = lands > 0 && lands < 0.62
      if (puff.mesh.visible) {
        const from = V(X(14 + 5 + 2.5 * 69.5), 0.085, 0.3).applyMatrix4(dock.root.matrixWorld)
        chips.forEach((c, i) => { const o = i * 4, k = 0.07 + (1.5 * (1 - Math.exp(-5 * lands))) / 5; puff.at[o] = from.x + c.x * k; puff.at[o + 1] = from.y + c.y * k - 1.6 * lands * lands; puff.at[o + 2] = from.z + c.z * k; puff.at[o + 3] = c.s; puff.glow[i] = lands < c.long ? 1.1 * (1 - lands / c.long) ** 1.4 : 0 })
        puff.blur(cam, e.focus, e.lens)
        puff.show()
      }

      // ---- notes
      let j = -1
      while (j + 1 < NOTES.length && NOTES[j + 1] <= t) j++
      mark.visible = isNew && t > E.flip + 0.36
      const [ax, ay] = SPOTS[Math.max(0, j)], [bx, by] = SPOTS[Math.min(NOTES.length - 1, j + 1)], hop = j < 0 ? 0 : inOut(part(t, NOTES[j] + 0.05, NOTES[j] + 0.23)), arc = Math.sin(Math.PI * hop)
      mark.position.set(X(lerp(ax, bx, hop)), Y(lerp(ay, by, hop)), 0.3 + (ax === bx && ay === by ? 0.45 : 0.95) * arc)
      mark.scale.setScalar(spring(t, E.flip + 0.36, 0.4, 0.2) || 0.001)
      gold.uWhich.value = { 224: 0, 445: 1, 550: 2 }[hop > 0.5 ? by : ay]
      gold.uHeat.value = lerp(1.05, 0.74, soft(part(t, E.out - 0.052, E.end - 0.05))) + 2.2 * (j < 0 ? 0 : Math.exp(-(t - NOTES[j]) * 7))
      body.updateMatrixWorld(true)
      lamp.mesh.visible = isNew
      const w = V()
      for (let i = 0; i < NOTES.length; i++) {
        const a = t - NOTES[i], [sx, sy] = SPOTS[i], o = i * 4, o2 = (i + NOTES.length) * 4
        rings.uRing.value[i].set(Math.max(0, a), 0.9)
        w.set(X(sx), Y(sy), 0.4).applyMatrix4(hero.mesh.matrixWorld)
        const rise = Math.max(0, a), up = 1.1 * rise + 3.2 * rise * rise
        lamp.at[o] = w.x + Math.sin(rise * 2.2 + i) * 0.7 * rise; lamp.at[o + 1] = w.y + up; lamp.at[o + 2] = w.z + 1.3 * rise; lamp.at[o + 3] = a > 0 ? 1.5 : 0.001
        lamp.glow[i] = (a > 0 ? 0.9 * Math.exp(-a * 0.9) + 1.8 * Math.exp(-a * 9) : 0) * (1 - gone)
        // and a flash where the string was touched
        lamp.at[o2] = w.x; lamp.at[o2 + 1] = w.y; lamp.at[o2 + 2] = w.z; lamp.at[o2 + 3] = 2.3
        lamp.glow[i + NOTES.length] = a > 0 ? 1.6 * Math.exp(-a * 13) : 0
      }
      lamp.show()

      // ---- words
      any.words.forEach((x, i) => {
        const q = out5(part(t, T(49.25) + i * 0.09, T(49.25) + i * 0.09 + 0.5)), g = inn(part(t, T(53.9), T(53.9) + 0.32))
        x.show = clamp(q * 1.7) * (1 - part(g, 0.10, 0.42))
        x.mesh.position.copy(x.home); x.mesh.position.x *= 1 + (9 * (1 - q)) / 13.4; x.mesh.position.z = -9 * (1 - q) + 13 * g // from far off, each in its own place
      })
      hang(any.group, cam, 0, 0.66, 13.4 - 1.4 * part(t, T(49.4), T(54))) // over her head
      hang(veil, cam, 0, 0.6, 15)
      const under = t > E.flip
      if (under) hang(veil, cam, -5.2, 0.4, 24)
      veil.visible = (t > E.on && t < T(54.6)) || (under && t < E.end)
      veil.material.uniforms.uVeil.value = under ? 0.78 * soft(part(t, E.flip + 0.35, E.flip + 0.8)) * (1 - soft(part(t, LEAVE + 0.04, LEAVE + 0.29))) : 0.66 * soft(part(t, T(49.2), T(50))) * (1 - soft(part(t, T(53.8), T(54.5))))
      then.group.visible = t > E.flip
      then.words.forEach((x, i) => {
        const q = out5(part(t, E.flip + 0.42 + i * 0.05, E.flip + 1.0 + i * 0.05)), g = inn(part(t, LEAVE + i * 0.012, LEAVE + 0.24 + i * 0.012))
        x.show = clamp(q * 1.8) * (1 - g)
        x.mesh.position.copy(x.home); x.mesh.position.x += (2.2 + i * 0.5) * (1 - q) - 2 * g; x.mesh.rotation.y = -0.7 * (1 - q)
      })
      hang(then.group, cam, -8.3 + 0.4 * soft(part(t, E.flip, E.out)), 0.5, 21.5, 0.16)

      // ---- light
      const blue = soft(part(t, E.flip + 0.05, E.flip + 0.55)), near = part(t, T(54), T(55.6))
      rings.uCalm.value = blue; mirror.gain = 0.62 * (1 - gone)
      const night0 = blue * (1 - gone)
      look.sky.copy(hex('#1a1422', 0.5)).lerp(hex('#101a4c', 0.5), blue); look.horizon.copy(hex('#140d18', 0.5)).lerp(hex('#14246a', 0.5), blue).multiplyScalar(1 - gone); look.ground.copy(hex('#050308', 0.4)).lerp(hex('#03061a', 0.4), blue)
      look.back[0].copy(hex('#020104')).lerp(hex('#01020a'), blue); look.back[1].copy(hex('#08040c')).lerp(hex('#050a26'), night0); look.back[2].copy(hex('#030206')).lerp(hex('#010208'), blue)
      // (It ends in the dark, with only the picture on the glass still lit. The next world begins there.)
      const left = 1 - gone
      dock.own(gone)
      look.back.forEach(c => c.multiplyScalar(left)); look.sky.multiplyScalar(left); look.ground.multiplyScalar(left)
      sky.uBlue.value = night0; heaven.visible = blue > 0.001
      sky.uTurn.value = turnSky; sky.uLong.value = Math.min(1.1, turnSky); sky.uWide.value = 2.4 * part(t, E.flip + 0.10, E.flip + 1.45) ** 1.25
      look.fog = [lerp(30, 60, blue), lerp(210, 250, blue), 0.93]
      look.pools[1].color.copy(night).multiplyScalar(0.03 * night0)
      look.key.color.set(1, 0.95, 0.92).multiplyScalar(lerp(0.25, 1.1, near) * (1 - 0.55 * blue))
      look.boxes[0].color.set(0.8, 0.85, 1).multiplyScalar(1 - blue)
      look.boxes[1].color.set(1, 0.72, 0.6).lerp(at3.set(0.55, 0.7, 1), blue).multiplyScalar(6 * near); look.boxes[2].color.set(0.8, 0.86, 1).multiplyScalar(5 * near); look.boxes[3].color.set(1, 0.6, 0.7).lerp(at3.set(0.5, 0.6, 1), blue).multiplyScalar(7 * near)
      look.domeGain = lerp(1, 2.4, near * (1 - blue)) * left
      look.key.color.multiplyScalar(left); look.boxes.forEach(b => b.color.multiplyScalar(left))
      const facing = Math.cos(turned)
      look.glow = ([a, b]) => ({ at: V((a - 0.5) * 3.7, HY + (b - 0.5) * 8, HZ + 0.3 * Math.sign(facing)), dir: V(-Math.sin(turned), 0, facing), color: isNew ? V(0.35, 0.5, 1.6).multiplyScalar(2.4) : V(0.8, 0.25, 0.3).multiplyScalar(1.2 * woke) })
      return { scene, look, mirror, bounds: { at: V(0, HY - (e.d < 7 ? 2.6 : 0), HZ), r: e.d < 7 ? 3.6 : 6.5 }, view: { ...cam, fov: e.fov, focus: e.focus, lens: e.lens, near: 0.08, far: 900 } }
    },
    grade: t => ({ glow: 0.09, over: 0.95, edge: 0.18, spread: 0.92 }),
  }
}
// When the wave gets that far: it runs 230 a second and gathers speed.
function tOf(d) { return d < 46 ? Math.max(0, d) / 230 : 0.2 + (Math.sqrt(230 * 230 + 4 * 900 * (d - 46)) - 230) / 1800 }
