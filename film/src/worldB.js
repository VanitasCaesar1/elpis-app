// On along the strings, over the nut and off the end of the phone: they become the lanes of a track. At the end of it, in a stadium at dusk, a phone stands as the finish line.
import * as THREE from 'three'
import { hex, surface, glsl } from './shade.js'
import { CAST } from './engine.js'
import { createPhone, BODY } from './phone.js'
import { createStars } from './stars.js'
import { createClouds } from './clouds.js'
import { status } from './screens.js'
import { board } from './tex.js'
import { createGuitar, X, Y } from './guitar.js'
import { A, eyeA, roomLook, swing, TOP } from './worldA.js'
import { V, BEAT, lerp, clamp, part, soft, out, curve, aimed, seenAt, rand, deg, tempo } from './ease.js'

const T = u => u * BEAT
export const B = { from: T(28.7), touch: T(29.8), done: T(33.0), into: T(35.0), end: T(36), cam: t => t, air: 0, wait: 0, rain: 0 }
const GATE = 104, BIG = 4.4, TAPE = 66, FOOT = 0.05, LOW = -0.02 // the ground is a little lower than the glass of the phone we come from
const NUT = -Y(256.5), START = 9.2, WORDS = [31.2, 45.3] // how far along: the nut, the start line, the painted words
const HOLE = [251.5, 346.5], HX = X(HOLE[0]) * BIG, HYY = FOOT + (BODY.h / 2 + Y(HOLE[1])) * BIG // the inside of the 0 in 30:00

/** A line painted on the ground, stretched away from us as road markings are. */
function painted(text, wide, deep, ink, run) {
  const b = board(2800, 420, true), c = b.brush
  c.font = 'semi-expanded 800 300px Archivo'
  const w = i => c.measureText(text.slice(0, i)).width - i * 7 + (text.slice(0, i).split(' ').length - 1) * 44, k = 2720 / w(text.length)
  c.fillStyle = '#fff'
  c.setTransform(k, 0, 0, 1.02, 40, 310)
  ;[...text].forEach((ch, i) => c.fillText(ch, w(i), 0))
  b.done()
  const g = new THREE.PlaneGeometry(wide, deep).rotateX(-Math.PI / 2)
  return new THREE.Mesh(g, surface({ blend: true, uniforms: { uPic: { value: b.texture }, ...run }, fragHead: 'uniform sampler2D uPic; uniform float uFront;', skin: `float wear=fbm(vP.xz*vec2(9.,5.)); s.alpha=texture2D(uPic,vUv).a*smoothstep(.10,.26,wear)*step(-vP.z,uFront); s.albedo=${glsl(hex(ink))}; s.emit=s.albedo*.42; s.rough=.7; s.fog=.3;` }))
}

/** `next` is the world on the other side of the finish: we see it through the last 0 before we are in it. */
export async function createB(next, isTall) {
  const scene = new THREE.Scene(), r = rand(5), run = { uFront: { value: 0 } } // how far the light has run along the ground
  // ------------------------------------------------------------ the guitar we are still flying along
  const desk = new THREE.Group(), guitar = await createGuitar()
  desk.rotation.x = -Math.PI / 2
  desk.position.y = -TOP
  guitar.root.position.z = TOP
  guitar.glow.value = 0.26; guitar.warm.value = 1
  guitar.dots[0].set(40, 567); guitar.dots[1].set(350, 567); guitar.dots[2].set(102, 449)
  guitar.dots[2].group.visible = guitar.heads[1].visible = true
  guitar.heads[0].visible = false
  desk.add(guitar.root, createPhone(null, { screen: `pic=${glsl(hex('#5A1638'))}*.95;` }).mesh)
  scene.add(desk)

  // ------------------------------------------------------------ the ground: dark until the light runs over it, then a running track and grass
  const line = (GATE - 34).toFixed(1)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 330).rotateX(-Math.PI / 2).translate(0, 0, -130), surface({
    uniforms: run, fragHead: 'uniform float uFront;',
    skin: `float a=-vP.z, x=vP.x, isT=step(${NUT.toFixed(2)},a)*smoothstep(uFront,uFront-.5-.05*a,a), px=length(uEye-vP);
      float dw=fbm(vP.xz*vec2(.5,.7)); // the floor the phone is lying on
      // Rubber crumbs close by, one colour far off.
      float fine=exp(-px*.10), g=noise(vP.xz*vec2(46.,46.))*.6+noise(vP.xz*19.)*.4;
      vec3 tr=${glsl(hex('#EE3F92'))}*(1.-.55*fine*(1.-g))*(.86+.26*fbm(vP.xz*.35));
      float lane=1e3; for(int i=0;i<10;i++) lane=min(lane,abs(x-(float(i)-4.5)*1.24));
      float fw=fwidth(x)*1.2, fa=fwidth(a), ln=smoothstep(.055+fw*.5,.055-fw*.5,lane)*step(abs(x),5.7);
      // Lanes begin at the start line, and leave the painted words alone.
      ln*=smoothstep(${START}-fa*.5,${START}+fa*.5,a); ln*=1.-step(${WORDS[0]},a)*step(a,${WORDS[1]})*step(abs(x),5.4);
      ln=max(ln,smoothstep(.09+fa*.5,.09-fa*.5,abs(a-${START}))*step(abs(x),5.635));
      vec2 ck=floor(vec2(x*1.6129,(a-${line})*1.6129)); float chk=step(abs(a-${line}),1.24)*step(abs(x),5.58);
      tr=mix(tr,vec3(.96,.92,.90),ln*(1.-chk)); tr=mix(tr,mix(${glsl(hex('#3A0820'))},vec3(.96),mod(ck.x+ck.y,2.)),chk);
      float lawn=smoothstep(8.4,8.5,abs(x)); vec3 grass=mix(${glsl(hex('#04332f'))},${glsl(hex('#075046'))},smoothstep(-.06,.06,abs(fract(a*.045)-.5)-.25))*(.7+.6*fbm(vP.xz*3.)); tr=mix(tr,grass*.45,lawn);
      s.albedo=mix(${glsl(hex('#120610'))}*(.8+.4*dw),tr,isT); s.emit=mix(vec3(0.),mix(tr*.13,grass*.62*(.55+.45*smoothstep(60.,10.,abs(x))),lawn)+vec3(.9)*ln*.16,isT); s.rough=mix(.55,.62,isT); float wet=smoothstep(.44,.60,fbm(vP.xz*vec2(.34,.13)+3.)); s.coat=mix(1.,(1.-lawn)*mix(.42,.95,wet),isT); s.coatRough=mix(.16,mix(.3,.04,wet),isT); s.mirror=mix(1.,1.-lawn,isT); s.mirrorRough=mix(.05+.10*dw,mix(.30,.035,wet),isT); s.f0=vec3(.035); s.shine=mix(1.,.10,isT*lawn); s.albedo*=mix(1.,.72,isT*wet*(1.-lawn));
      // The edge of the light, hot.
      s.emit+=vec3(1.,.42,.52)*exp(-pow((a-uFront+.6)/(.7+.07*a),2.))*step(${NUT.toFixed(2)},a)*(1.-smoothstep(5.7,9.,abs(x)))*1.6;`,
  }))
  ground.position.y = LOW
  scene.add(ground)
  // The strings run on past the nut with the light, come down onto the track, and stop being strings.
  const strings = new THREE.Group()
  scene.add(strings)
  const XS = [-1.55, -0.93, -0.31, 0.31, 0.93, 1.55], RAD = [0.0325, 0.027, 0.022, 0.017, 0.0115, 0.0085]
  XS.forEach((x, i) => {
    const long = START + 1.5 - NUT, g = new THREE.CylinderGeometry(1, 1, long, 12, 90, true).rotateX(-Math.PI / 2).translate(0, 0, -NUT - long / 2)
    const m = new THREE.Mesh(g, surface({
      uniforms: run, move: `float a=-p.z, q=smoothstep(${NUT.toFixed(2)},${START},a), rad=mix(${RAD[i].toFixed(4)},.05,q); p.xy*=rad; p.x+=mix(${x.toFixed(3)},${((i - 2.5) * 1.24).toFixed(3)},smoothstep(2.,${START},a)); p.y+=mix(.24,-.055,pow(q,.8));`,
      fragHead: 'uniform float uFront;',
      skin: `float a=-vP.z, q=smoothstep(4.,${START},a); if(a>uFront) s.alpha=0.; s.albedo=mix(vec3(${i < 4 ? '.93,.62,.30' : '.9,.88,.85'}),vec3(.95),q); s.metal=1.-q; s.rough=.24; s.emit=s.albedo*(.18+.3*q)+vec3(1.,.62,.45)*exp(-max(0.,uFront-a)*.8)*2.2;`,
    }))
    m.frustumCulled = false
    m.layers.enable(CAST)
    strings.add(m)
  })
  const said = isTall ? [['a 5K.”', -33.6, 6.3, 4.1], ['to run', -38.3, 6.5, 4.1], ['“I want', -43.0, 7.3, 4.1]] : [['run a 5K.”', -34.6, 11.2, 5.9], ['“I want to', -41.8, 11.2, 5.9]]
  for (const [text, z, wide, deep] of said) { const m = painted(text, wide, deep, '#FFF3DF', run); m.position.set(0, 0.012, z); scene.add(m) }

  // ------------------------------------------------------------ the stands, full of people with cameras
  const bowl = [[34, 0], [34, 2.2], [66, 22], [66, 25.5], [92, 46], [92, 51], [96, 51]].map(([a, b]) => new THREE.Vector2(a, b))
  const stands = new THREE.Mesh(new THREE.LatheGeometry(bowl, 160).scale(1, 1, 1.5), surface({
    two: true, uniforms: { uOn: { value: 0 } }, fragHead: 'uniform float uOn;',
    skin: `if(vP.z>-34.&&abs(vP.x)<20.) s.alpha=0.; float a=atan(vO.x,vO.z/1.5); vec2 q=vec2(a*260.,vO.y*3.1); vec2 c=floor(q), f=fract(q)-.5; float h=hash(c); float head=smoothstep(.42,.25,length(f*vec2(1.,1.2)+vec2(0.,.1)))*step(.18,h);
      vec3 k=mix(${glsl(hex('#4a1450'))},${glsl(hex('#ff86b8'))},hash(c+7.)*hash(c+3.)); float wall=step(abs(vON.y),.05); s.albedo=mix(${glsl(hex('#16041c'))},k*.55,head*(1.-wall)); s.emit=s.albedo*.16*uOn+${glsl(hex('#ffcf6b'))}*wall*smoothstep(.2,.0,abs(fract(vO.y*.33)-.5))*.10*uOn; s.rough=.8;`,
  }))
  stands.position.z = -68
  scene.add(stands)
  // The last of the sun is behind the left-hand stand; the clouds over the stadium still have it.
  const clouds = createClouds({ across: 'vP.x/13.', up: '(vP.y-20.)/13.', size: 13, seed: 5.3, dark: ['.20,.02,.16', '.70,.10,.30'], lit: ['1.0,.20,.12', '2.0,.86,.30'] })
  clouds.mesh.position.set(0, 20, -380)
  scene.add(clouds.mesh)
  const NF = 900, flash = createStars(NF, { ray: 0.5 }), when = []
  for (let i = 0; i < NF; i++) {
    const a = r() * 6.283, k = r(), up = k < 0.55, h = up ? lerp(3, 21, r()) : lerp(26, 45, r()), d = up ? 34 + (h - 2.2) * 1.616 : 66 + (h - 25.5) * 1.268, o = i * 4
    flash.at[o] = Math.sin(a) * d * 0.98; flash.at[o + 1] = h + 0.8; flash.at[o + 2] = -68 + Math.cos(a) * d * 1.5 * 0.98; flash.at[o + 3] = 1.2 + 1.6 * r()
    flash.tint.set(r() < 0.6 ? [1, 0.93, 0.85] : [0.8, 0.9, 1], i * 3)
    { const p0 = r() * 0.5, every = 0.22 + r() * 0.5; when.push([p0, tempo.loop ? tempo.loop / Math.round(tempo.loop / every) : every]) }
  }
  scene.add(flash.mesh)
  // Floodlights on their masts.
  const lamps = createStars(4 * 9, { ray: 1.1, ink: [1, 0.94, 0.84] }), masts = [[-47, -6, 1], [47, -6, 1], [-50, -142, 1], [50, -142, 1]]
  masts.forEach(([x, z], k) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 64, 0.9), surface({ skin: 's.albedo=vec3(.02,.005,.012); s.rough=.6;' }))
    m.position.set(x * 1.5, 30, z); scene.add(m)
    for (let i = 0; i < 9; i++) { const o = (k * 9 + i) * 4; lamps.at[o] = x * 1.5 + (i % 3 - 1) * 2.4; lamps.at[o + 1] = 60 + Math.floor(i / 3) * 2.4; lamps.at[o + 2] = z; lamps.at[o + 3] = 7 }
  })
  scene.add(lamps.mesh)

  // ------------------------------------------------------------ the gate
  const face = board(1170, 2532), hole = { uHole: { value: 0 } }
  const phone = createPhone(face.texture, {
    metal: hex('#d8b9bd'), uniforms: hole, head: 'uniform float uHole; uniform sampler2D uBeyond;',
    // The inside of one 0 slides open, and the next world is behind it: its own picture, at the same place in ours.
    screen: `pic=texture2D(uPic,u).rgb*uGain; vec2 hq=q-vec2(${X(HOLE[0]).toFixed(4)},${Y(HOLE[1]).toFixed(4)}); float hw=fwidth(pic.r)*.7+1e-4, he=fwidth(hq.x)+1e-5;
      float hole=on*step(box2(hq,vec2(.16,.58),.15),0.)*smoothstep(.36-hw,.36+hw,pic.r)*smoothstep(he,-he,abs(hq.x)-.17*uHole)*step(.001,uHole)*float(uPass==0);`,
    last: 'if(hole>0.){ s.emit=mix(s.emit,texelFetch(uBeyond,ivec2(gl_FragCoord.xy),0).rgb,hole); float w=1.-hole; s.albedo*=w; s.coat*=w; s.shine*=w; s.mirror*=w; s.dim*=w; s.fog*=w; }',
  })
  phone.mesh.scale.setScalar(BIG)
  phone.mesh.position.set(0, FOOT + (BODY.h / 2) * BIG, -GATE)
  scene.add(phone.mesh)
  const frames = []
  for (let i = 0; i < 116; i++) { const im = new Image(); im.src = `rec/run/${String(i).padStart(3, '0')}.webp`; frames.push(im) }
  await Promise.all(frames.map(f => f.decode()))
  let shown = -1
  const DONE_AT = 87, frameAt = t => clamp(Math.round(DONE_AT + (t - B.done) * 60), 0, 115)

  // The tape across the line. We run through it, and it goes either way past us.
  const cut = { uCut: { value: 0 } }
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.7, 90, 4), surface({
      two: true, uniforms: cut, vertHead: 'uniform float uCut, uTime;',
      move: `float e=(p.x+3.)/6.; float f=${side < 0 ? 'e' : '1.-e'}; float c=uCut, k=f*c; // f is 1 at the torn end
        p.y-=.34*(1.-(1.-f)*(1.-f))*(1.-c); p.y+=.05*sin(p.x*1.7+uTime*6.)*f*(1.-c); // its own weight, and the air
        p.z+=.12*sin(p.x*3.+uTime*9.)*(.4+k*2.)-k*k*5.2*(1.+.25*sin(uTime*14.+f*5.)); p.x+=${side < 0 ? '-1.' : '1.'}*k*3.0; p.y+=k*1.1*sin(uTime*17.+f*7.)+k*c*.5; n=normalize(vec3(-.36*cos(p.x*3.+uTime*9.)*(.4+k),.2*k,1.));`,
      skin: `float hl=length(vec2(fract(vUv.x*42.)-.5,(vUv.y-.5)*4.9-2.1*sign(vUv.y-.5))); s.albedo=${glsl(hex('#FFE45C'))}; s.rough=.55; s.emit=s.albedo*.55; if(hl<.32) s.alpha=0.;`,
    }))
    m.position.set(side * 3, 1.5, -TAPE)
    m.frustumCulled = false
    m.layers.enable(CAST)
    scene.add(m)
  }
  const white = surface({ skin: `s.albedo=mix(${glsl(hex('#FFF3DF'))},${glsl(hex('#FF3D7F'))},step(.5,fract(vP.y*1.15))); s.emit=s.albedo*.16; s.rough=.35; s.coat=.7; s.coatRough=.08;` })
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 3.4, 20).translate(0, 1.7, 0), white), foot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.12, 28).translate(0, 0.06, 0), white)
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.8, 24, 4).translate(side * 0.75, 0, 0), surface({
      two: true, vertHead: 'uniform float uTime;', move: `float k=abs(p.x)/1.5; p.y*=1.-.86*k; p.z+=.26*k*sin(p.x*4.2${side < 0 ? '+' : '-'}uTime*13.); p.y+=.05*k*sin(uTime*11.+p.x*3.); n=normalize(vec3(-.9*k*cos(p.x*4.2${side < 0 ? '+' : '-'}uTime*13.),0.,1.));`,
      skin: `s.albedo=${glsl(hex('#FFE45C'))}; s.rough=.6; s.emit=s.albedo*.5;`,
    }))
    flag.position.y = 2.95
    flag.frustumCulled = false
    for (const m of [post, foot, flag]) { m.position.x = side * 6.05; m.position.z = -TAPE; m.layers.enable(CAST); scene.add(m) }
  }
  // Paper: one pair of cannons at the line, one behind the phone, so that its face stays clear.
  const N = 1100, bits = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 0.2), surface({
    two: true, vertHead: 'varying vec3 vC;', move: 'vC=instanceColor;', fragHead: 'varying vec3 vC;', skin: 's.albedo=vC; s.rough=.4; s.coat=.5; s.coatRough=.15; s.emit=vC*.26; s.fog=0.;',
  }), N)
  const seeds = Array.from({ length: N }, (_, i) => {
    bits.setColorAt(i, new THREE.Color(['#FFE45C', '#ffffff', '#FF3D7F', '#FF9D3C', '#FFB3CB', '#FFE45C'][i % 6]))
    const side = i % 2 ? 1 : -1, near = i % 3 === 0, sp = 16 + r() * 34, el = 0.55 + r() * 0.75, az = (r() - 0.5) * 1.7
    if (!near) return { x: side * 9.5, y: 0.6, z: -GATE - 4 - r() * 3, big: 2.1, vx: side * (r() * 66 - 12), vy: 30 + r() * 84, vz: (r() - 0.6) * 16, rx: r() * 9, ry: r() * 9, sx: (r() - 0.5) * 34, sy: (r() - 0.5) * 30, late: r() * 0.16, drag: 1.7 + r() * 1.3, sway: r() * 6 }
    return { x: side * 5.2, y: 0.6, z: -(TAPE + 6) - r() * 2, big: 1, vx: -side * sp * Math.cos(el) * Math.cos(az) * 0.8, vy: sp * Math.sin(el), vz: sp * Math.cos(el) * Math.sin(az), rx: r() * 9, ry: r() * 9, sx: (r() - 0.5) * 34, sy: (r() - 0.5) * 30, late: r() * 0.14, drag: 2.0 + r() * 1.6, sway: r() * 6 }
  })
  bits.frustumCulled = false
  bits.layers.enable(CAST)
  scene.add(bits)
  // On the site it never stops: every piece has two others just like it a third of its way behind, so the fall comes round.
  const FALL = 210, COPIES = 3, fall = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 0.2), bits.material, FALL * COPIES), falling = Array.from({ length: FALL }, (_, i) => {
    const z = -GATE + 4 + 58 * r() ** 0.8, near = (z + GATE) / 62
    for (let j = 0; j < COPIES; j++) fall.setColorAt(i * COPIES + j, new THREE.Color(['#FFE45C', '#ffffff', '#FF3D7F', '#FF9D3C', '#FFB3CB', '#FFE45C'][i % 6]))
    return { x: (r() - 0.5) * lerp(120, 60, near), z, p: r(), big: lerp(3.4, 1.7, near) * (0.7 + 0.6 * r()), rx: r() * 6.28, ry: r() * 6.28, tx: 2 + Math.floor(r() * 4), ty: 1 + Math.floor(r() * 3), sway: r() * 6.28, wide: 1 + 2.5 * r() }
  })
  fall.frustumCulled = false
  fall.visible = false
  scene.add(fall)
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), eu = new THREE.Euler(), size = V(), none = V(0.0001, 0.0001, 0.0001), at4 = V()

  // ------------------------------------------------------------ the ride
  const ride = curve([
    [B.from, { s: -3.77, h: 0.724, pitch: -5.5, x: 0, tx: 0, roll: 0, fov: 50 }],
    [604 / 60, { s: -1.448, h: 0.68, pitch: -5 }],
    [607.5 / 60, { s: 1.62, h: 0.66, pitch: -5 }],
    [612 / 60, { s: 6.6, h: 0.78, pitch: -5 }],
    [617 / 60, { s: 11.8, h: 1.35, pitch: -7, roll: 0.03, fov: 54 }],
    [T(29.95), { s: 17.2, h: 2.5, pitch: -9, roll: 0.09, fov: 59 }],
    [T(30.5), { s: 20.6, h: 5.2, pitch: -5, x: -0.5, roll: -0.05, fov: 62 }],
    [T(31.95), { s: 28.6, h: 4.8, pitch: -5, x: 0.4, roll: 0.02, fov: 62 }],
    [T(32.55), { s: 46, h: 2.3, pitch: 6, x: 0.5, roll: 0.06, fov: 64 }],
    [B.done, { s: TAPE - 1, h: 1.5, pitch: 17, x: 0.4, roll: -0.02, fov: 64 }],
    [T(33.5), { s: TAPE + 3.4, h: 1.5, pitch: 20, x: 0.1, roll: -0.05, fov: 62 }],
    [B.into, { s: TAPE + 8.6, h: 2.2, pitch: 22, x: -0.9, roll: -0.075, fov: 60 }],
    [T(35.5), { s: 86, h: 15, pitch: 9, x: HX * 0.6, tx: HX, roll: -0.01, fov: 48 }],
    // Through it: by the last frame the 0 has gone past us on every side.
    [749.6 / 60, { s: GATE - 0.25 * BIG - 0.72, h: HYY, pitch: 0, x: HX, tx: HX, roll: 0, fov: 40 }],
  ], true)
  const look = {
    sky: V(), horizon: V(), ground: V(), dome: V(), steep: [4, 2.1],
    back: [V(), V(), V()], pools: [{ dir: V(-0.42, 0.10, -1), color: V(), tight: 9 }, { dir: V(-0.42, 0.10, -1), color: V(), tight: 90 }],
    key: { dir: V(-0.62, 0.42, -0.9), size: 0.05, color: V() }, bounce: V(), boxes: [], fog: [30, 120, 0.9], bias: 0.03, soft: 0.0008, glow: null, fill: { dir: V(0, 0.7, 1), color: V() },
  }
  const wet = { p: V(0, LOW, 0), n: V(0, 1, 0), high: 6, gain: 0.9 }, room = roomLook(TOP), floor = { p: V(0, LOW, 0), n: V(0, 1, 0), high: 1.5, gain: 0.85 }
  return {
    scene, B, parts: { phone: phone.mesh, bits }, samples: t => (t < B.from + 0.25 ? 128 : 64), // the strings are close, and out of focus
    prepare(t) {
      const f = frameAt(t)
      if (f === shown) return
      shown = f
      face.brush.drawImage(frames[f], 0, 0)
      status(face.brush, '#3A0820')
      face.done()
    },
    at(t, s) {
      const now = B.cam(t), e = ride(now), day = soft(part(t, B.from + 0.13, B.from + 0.44)), dusk = s.glow[0] < day // the room gives way to the stadium, sample by sample
      run.uFront.value = NUT - 0.3 + 170 * part(t, B.from - 0.01, B.from + 0.43) ** 2.3
      for (let i = 0; i < 6; i++) guitar.hit[i] = swing(t + A.wait, i)
      cut.uCut.value = out(part(t, B.done - 0.015, B.done + 0.3))
      hole.uHole.value = out(part(t, B.into + 0.02, B.into + 0.19))
      strings.visible = e.s < START + 2
      desk.visible = e.s < 5
      bits.visible = t > B.done
      if (bits.visible) {
        for (let i = 0; i < N; i++) {
          const p = seeds[i], a = Math.max(0, t - B.done - p.late), k = (1 - Math.exp(-p.drag * a)) / p.drag
          at4.set(p.x + p.vx * k + 0.5 * Math.sin(a * 5 + p.sway) * a, Math.max(0.03, p.y + p.vy * k - 3.2 * a * a), p.z + p.vz * k)
          bits.setMatrixAt(i, m4.compose(at4, q4.setFromEuler(eu.set(p.rx + p.sx * a, p.ry + p.sy * a, 0)), a > 0 ? size.setScalar(p.big) : none))
        }
        bits.instanceMatrix.needsUpdate = true
      }
      fall.visible = B.rain > 0 && t > B.done
      if (fall.visible) {
        falling.forEach((p, i) => {
          for (let j = 0; j < COPIES; j++) {
            const b = (t + B.air) / (tempo.loop * COPIES) + p.p + j / COPIES, x = b - Math.floor(b)
            at4.set(p.x + p.wide * Math.sin(x * 12.566 + p.sway), 47 * (1 - x) - 0.4, p.z + 0.6 * p.wide * Math.cos(x * 18.85 + p.sway))
            fall.setMatrixAt(i * COPIES + j, m4.compose(at4, q4.setFromEuler(eu.set(p.rx + p.tx * 6.283 * x, p.ry + p.ty * 6.283 * x, 0)), size.setScalar(p.big * B.rain * Math.min(1, x * 12))))
          }
        })
        fall.instanceMatrix.needsUpdate = true
      }
      stands.visible = flash.mesh.visible = lamps.mesh.visible = phone.mesh.visible = dusk
      const cheer = 1 + 1.6 * part(t, B.done - 0.05, B.done + 0.1)
      for (let i = 0; i < NF; i++) { const [p0, every] = when[i], x = ((t + B.air + p0 + every * 8) % every) / every; flash.glow[i] = cheer * 2.2 * Math.exp(-x * 14) + 0.05 }
      for (let i = 0; i < 36; i++) { const on = part(t, B.from + 0.26 + (i / 9 | 0) * 0.045, B.from + 0.30 + (i / 9 | 0) * 0.045); lamps.glow[i] = on * (1.5 + 4 * (1 - out(part(t, B.from + 0.3, B.from + 0.75)))) } // each mast flares as it comes on
      flash.show(); lamps.show()
      stands.material.uniforms.uOn.value = 1
      clouds.mesh.visible = dusk
      clouds.u.uUp.value = 1.25; clouds.u.uSunX.value = -12; clouds.u.uSunY.value = 5
      look.back[0].copy(hex('#6a1248')); look.back[1].copy(hex('#ff5a6e', 0.9)); look.back[2].copy(hex('#3a0c3a'))
      look.pools[0].color.copy(hex('#ff8a3c', 0.5)); look.pools[1].color.copy(hex('#ffd98a', 1.1))
      look.key.color.copy(hex('#ffc6a0', 2.7))
      look.sky.copy(hex('#6a1a4e', 0.8)); look.horizon.copy(hex('#ff8a5c', 0.9)); look.ground.copy(hex('#a01d4c', 0.5))
      look.dome.copy(hex('#9d6ad8', 0.5)); look.bounce.copy(hex('#c22a5c', 0.3)); look.fill.color.copy(hex('#ff7fa8', 0.35))
      look.fog = [60, 300, 0.5]
      look.boxes = [
        { at: V(-60, 40, -GATE - 60), to: V(0, 8, -GATE), w: 60, h: 60, color: hex('#ffb070', 5), soft: 0.4 },
        { at: V(70, 50, -40), to: V(0, 8, -GATE), w: 12, h: 60, color: hex('#ffd9e6', 5), soft: 0.3 },
      ]
      phone.gain = 1.04
      look.glow = ([a, b]) => ({ at: V((a - 0.5) * 3.9 * BIG, FOOT + (0.17 + b * 8.44) * BIG, -GATE + 0.26 * BIG), dir: V(0, 0, 1), color: hex('#ff7db4', 150) })
      const p = deg(e.pitch), eye = V(e.x, e.h, -e.s), at = V(lerp(e.x * 0.7, e.tx, part(e.s, 60, 90)), e.h + Math.tan(p) * 10, -e.s - 10), late = part(e.s, 40, 62)
      const mine = soft(part(t, 600 / 60, 607 / 60))
      if (mine < 1) { const c = aimed(eyeA(t)); c.eye.y -= TOP; eye.lerp(c.eye, 1 - mine); at.lerp(c.eye.addScaledVector(c.f, 10), 1 - mine) }
      const view = { eye, at, fov: e.fov, focus: Math.max(0.3, lerp(lerp(3, 12, part(e.s, 5, 18)), Math.abs(GATE - e.s), part(e.s, 34, 60))), lens: lerp(0.02, 0.035, part(e.s, 5, 18)) * (1 - part(e.s, 92, 101)), roll: e.roll, near: 0.03, far: 600 }
      // Through the 0: the next phone stands in the middle of it, small enough to fit, until we are there and its world is simply ours.
      let beyond
      if (hole.uHole.value > 0 && next) {
        beyond = next.at(now, s)
        const away = 1 - soft(part(now, 739 / 60, 749.4 / 60)), door = seenAt(view, V(HX, HYY, -GATE + 0.25 * BIG)), it = seenAt(beyond.view, beyond.phone)
        const fit = (0.60 * 0.66 / (door.d * Math.tan(deg(e.fov / 2)))) / (2.12 / (it.d * Math.tan(deg(beyond.view.fov / 2)))), zoom = lerp(1, fit / (1 + fit ** 4) ** 0.25, away)
        beyond.view = { ...beyond.view, zoom, shift: [(door.x - it.x * zoom) * away, (door.y - it.y * zoom) * away] }
      }
      return {
        scene, look: dusk ? look : room, mirror: dusk ? wet : floor, view, beyond,
        bounds: dusk ? { at: V(0, 4, -lerp(Math.min(e.s + 8, GATE), GATE - 14, late)), r: lerp(11, 32, late) } : { at: V(0, 0.8 - TOP, 0), r: 5.2 },
      }
    },
    // From the opening's own grade, and into the next world's.
    grade: t => { const a = part(t, B.from, B.from + 0.4), z = soft(part(t, B.end - 0.17, B.end - 0.02)); return { glow: lerp(lerp(0.06, 0.08, a), 0.055, z), over: 1.0, edge: lerp(0.16, 0.2, z), spread: lerp(0.92, 0.9, a), sat: lerp(1, 1.06, z) } },
  }
}
