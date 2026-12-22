// Basil. It shoots out of the pot on the screen, past the top of the phone and on, until the phone is the trunk of a tree and we look up into it from the grass, against the sun. Then it rains.
import * as THREE from 'three'
import { hex, surface, glsl } from './shade.js'
import { CAST, SOLO } from './engine.js'
import { createPhone } from './phone.js'
import { flatWords } from './type.js'
import { createStars } from './stars.js'
import { Y } from './guitar.js'
import { dressed, TURN } from './worldC.js'
import { V, BEAT, lerp, clamp, part, inOut, soft, out, out5, spring, path, aimed, hang, rand, deg, w } from './ease.js'

const T = u => u * BEAT
export const D = { from: T(42), grow: T(42.45), pour: T(44.95), dark: T(47.55), end: T(48), cam: t => t, air: 0, wait: 0, back: 0, low: 0, eye: new THREE.Vector3(0, 0, 15) }

/** One leaf, a hundred points long on the page, its edge the page's own curve; it cups and it hangs. */
function leafGeometry(n = 30, m = 16) {
  const p = [], uv = [], ix = [], bez = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d }
  for (let i = 0; i <= n; i++) {
    const t = i / n, y = bez(0, 12, 72, 104, t) / 100, w = Math.abs(bez(0, -48, -58, 0, t)) / 100, v = y / 1.04
    for (let j = 0; j <= m; j++) {
      const u = (j / m) * 2 - 1, a = Math.abs(u), rib = Math.sin((v - a * 0.32) * 6.5 * 6.2832)
      // A crease down the middle, flesh that swells between the veins, a tip that curls away.
      p.push(u * w * (1 - 0.06 * a), y, 0.30 * w * u * u + 0.055 * w * rib * Math.sin(Math.min(1, a * 1.15) * Math.PI) - 0.26 * v * v - 0.10 * v ** 6)
      uv.push(u * 0.5 + 0.5, v)
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + 1, c = a + m + 1, d = c + 1; ix.push(a, b, c, b, d, c) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals()
  return g
}
const GROUND = -4.75
const TINT = ['#2f7d33', '#5fb53c', '#a2dc5a'].map(h => hex(h))

export async function createD() {
  const scene = new THREE.Scene(), glass = { uFull: { value: 0 }, uAll: { value: await dressed('rec/pots.jpg', '#F2FFE9') } }, phone = createPhone(await dressed('rec/pots-base.jpg', '#F2FFE9'), { metal: hex('#cfd8c4'), back: hex('#20264a'), uniforms: glass, head: 'uniform float uFull; uniform sampler2D uAll;', screen: 'pic=mix(texture2D(uPic,u).rgb,texture2D(uAll,u).rgb,smoothstep(.55,1.,uFull))*uGain;' }), r = rand(9)
  scene.add(phone.mesh)
  const plant = new THREE.Group() // stands where the phone stands
  scene.add(plant)

  // ------------------------------------------------------------ the plant: three stems out of the pot on the screen, on past the top of the phone
  const stemOf = pts => new THREE.CatmullRomCurve3(pts.map(p => V(...p)))
  const soil = Y(548)
  // (They keep off the app's own title.)
  const trunk = stemOf([[0.02, soil, 0.27], [0.10, 1.0, 0.85], [0.42, 4.4, 1.35], [-0.10, 8.2, 1.5], [0.25, 12.0, 1.0], [0.0, 16.0, 0.4]])
  const branch = (k, ...pts) => { const p = trunk.getPoint(k); return stemOf([[0, 0, 0], ...pts].map(([x, y, z]) => [p.x + x, p.y + y, p.z + z])) }
  // `bare` is how far up a stem has no leaves: the phone's own screen stays clear, the crown begins above it.
  const stems = [
    { c: trunk, w: 0.15, late: 0, bare: 0.43, pairs: 11, size: 3.7 },
    { c: stemOf([[-0.2, soil, 0.27], [-1.45, 0.9, 0.75], [-2.95, 3.7, 1.3], [-4.4, 7.0, 2.4], [-6.9, 9.4, 3.2]]), w: 0.11, late: 0.05, bare: 0.53, pairs: 7, size: 3.3 },
    { c: stemOf([[0.22, soil, 0.27], [0.66, 0.8, 0.95], [1.45, 4.2, 1.65], [3.5, 7.2, 2.4], [6.9, 8.9, 2.8]]), w: 0.11, late: 0.08, bare: 0.53, pairs: 7, size: 3.3 },
    { c: branch(0.50, [-1.2, 1.6, -0.6], [-2.9, 3.6, -1.6], [-5.4, 5.0, -2.8]), w: 0.08, late: 0.22, bare: 0.25, pairs: 6, size: 3.0 },
    { c: branch(0.56, [1.3, 1.5, -0.5], [3.1, 3.4, -1.4], [5.8, 4.6, -2.6]), w: 0.08, late: 0.26, bare: 0.25, pairs: 6, size: 3.0 },
    { c: branch(0.46, [0.4, 1.4, 1.5], [1.2, 2.5, 4.0], [2.4, 2.8, 7.0]), w: 0.08, late: 0.20, bare: 0.3, pairs: 6, size: 2.8 },
    { c: branch(0.64, [-0.9, 1.5, 1.0], [-2.4, 2.9, 2.6], [-4.4, 3.5, 4.6]), w: 0.07, late: 0.30, bare: 0.25, pairs: 5, size: 2.7 },
    { c: branch(0.70, [1.0, 1.4, 0.8], [2.6, 2.6, 2.0], [4.8, 3.2, 3.4]), w: 0.07, late: 0.34, bare: 0.25, pairs: 5, size: 2.7 },
  ]
  const stemU = stems.map(({ c, w: thick }) => {
    const u = { uGrow: { value: 0 } }, m = new THREE.Mesh(new THREE.TubeGeometry(c, 120, thick, 14), surface({
      uniforms: u, vertHead: 'uniform float uGrow;', move: `float k=uv.x, th=mix(1.,.45,k)*smoothstep(uGrow,uGrow-.16,k); p-=n*${thick.toFixed(3)}*(1.-th);`, fragHead: 'uniform float uGrow;',
      skin: `if(vUv.x>uGrow) s.alpha=0.; float back=pow(1.-max(0.,dot(s.N,V)),2.); s.albedo=${glsl(hex('#6cae3f'))}*(.75+.4*noise(vec2(vUv.x*160.,vUv.y*9.))); s.emit=${glsl(hex('#a8d94a'))}*uKeyCol*back*.10; s.rough=.45; s.coat=.4; s.coatRough=.18;`,
    }))
    m.layers.enable(CAST)
    plant.add(m)
    return u
  })
  // A handful of earth round their feet, so they stand in the pot and not on a picture of it.
  const earth = surface({ move: 'p+=n*(.07*sin(p.x*7.+p.z*4.)*sin(p.y*6.+p.z*9.+1.)+.05*sin(p.x*17.+1.)*sin(p.y*13.+p.z*15.));', skin: `s.albedo=${glsl(hex('#3c2917'))}*(.55+.9*fbm(vO.xy*vec2(26.,60.)+vO.z*20.)); s.emit=s.albedo*.75; s.rough=.95; s.occ=mix(.6,1.,smoothstep(-.4,.7,vON.y)); s.f0=vec3(.02);` })
  for (const [x, y, wide, h, d] of [[0.01, 0.035, 0.42, 0.12, 0.23], [-0.27, 0.0, 0.25, 0.09, 0.2], [0.30, 0.0, 0.23, 0.085, 0.2], [0.02, -0.05, 0.7, 0.08, 0.13]]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 28), earth)
    m.scale.set(wide, h, d); m.position.set(x, soil + y, 0.27); m.layers.enable(CAST); plant.add(m)
  }
  // Leaves in crossed pairs, as basil has them. Small and pale at the tips.
  const spots = []
  stems.forEach(({ c, late, bare, pairs, size }, s) => {
    for (let i = 0; i < pairs; i++) for (const side of [0, 1]) {
      const h = i / (pairs - 1), k = Math.min(1, lerp(bare, 1, h)), at = c.getPoint(k), tan = c.getTangent(k), turn = i * 1.5708 + side * Math.PI + s * 0.7 + (r() - 0.5) * 0.5
      const e = Math.sin(Math.PI * clamp(0.26 + h * 0.70)) // biggest halfway up
      spots.push({ at, tan, turn, k, late: late + k * 0.42, size: size * lerp(0.36, 1, e) * (0.86 + r() * 0.28), open: lerp(1.36, 0.50, h ** 2) + (r() - 0.5) * 0.18, tone: clamp(h * 0.95 + 0.05 + (r() - 0.5) * 0.3), p: r() * 6.28, hit: r() })
    }
  })
  const N = spots.length, leafG = new THREE.InstancedBufferGeometry(), base = leafGeometry()
  leafG.index = base.index
  for (const k in base.attributes) leafG.setAttribute(k, base.attributes[k])
  leafG.setAttribute('aTone', new THREE.InstancedBufferAttribute(Float32Array.from(spots, s => s.tone), 1))
  const LEAF = `float u=abs(vUv.x*2.-1.), v=vUv.y; float w=(v-u*.32)*6.5, side=abs(fract(w)-.5); float vein=max(smoothstep(.05,.0,u),smoothstep(.055,.0,side)*.6*smoothstep(1.,.5,u)*step(.04,v)); float net=smoothstep(.42,.5,abs(noise(vUv*vec2(34.,46.))-.5)*2.)*.0+noise(vUv*vec2(60.,80.));
    vec3 tint=vT<.5?mix(${glsl(TINT[0])},${glsl(TINT[1])},vT*2.):mix(${glsl(TINT[1])},${glsl(TINT[2])},vT*2.-1.);
    s.albedo=tint*(.62+.40*fbm(vUv*vec2(7.,9.))+.10*net)*mix(1.,1.95,vein)*(1.-.30*smoothstep(.25,.0,abs(side-.25))*smoothstep(1.,.3,u)); s.occ=mix(.34,1.,smoothstep(.0,.62,v))*mix(.72,1.,smoothstep(.0,.35,u)); vec3 up=s.N*sign(dot(s.N,V));
    s.N=normalize(s.N+vec3((noise(vUv*vec2(24.,30.))-.5)*.20,(noise(vUv*vec2(30.,24.)+7.)-.5)*.20,0.));
    // The sun comes through: brightest where the leaf is thin, dark along its veins.
    float through=max(0.,dot(-up,uKeyDir)); float lit=uPass==0?seen(uKeyT,uKeyM,vP,-up,uSoft*2.):1.;
    s.emit=(tint*vec3(1.5,1.35,.55)+vec3(.10,.13,.0))*uKeyCol*through*(.18+.82*lit)*mix(.46,.17,vein)*(.8+.3*net); s.rough=.45; s.coat=.38; s.coatRough=.2; s.f0=vec3(.025);`
  const leaves = new THREE.InstancedMesh(leafG, surface({ two: true, vertHead: 'attribute float aTone; varying float vT;', move: 'vT=aTone;', fragHead: 'varying float vT;', skin: LEAF }), N)
  leaves.frustumCulled = false
  leaves.layers.enable(CAST)
  plant.add(leaves)

  // ------------------------------------------------------------ the meadow it stands in, the rain, the dust
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), surface({ skin: `float n=fbm(vP.xz*.5); s.albedo=${glsl(hex('#12401c'))}*(.5+.8*n); s.emit=${glsl(hex('#8fae2c'))}*uKeyCol*.03*n; s.rough=.9;` }))
  floor.position.y = GROUND
  scene.add(floor)
  const NB = 30000, blade = new THREE.InstancedBufferGeometry(), strip = new THREE.PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0), aA = new Float32Array(NB * 4), aB = new Float32Array(NB * 3)
  blade.index = strip.index
  for (const k in strip.attributes) blade.setAttribute(k, strip.attributes[k])
  for (let i = 0; i < NB; i++) {
    const near = i < NB * 0.55, z = near ? -7 + 24 * r() : -60 + 53 * r(), x = (r() - 0.5) * (near ? 34 : 90)
    aA.set([x, z, r() * 6.283, (0.55 + 1.05 * r() ** 1.6) * (near ? 1 : 1.25)], i * 4)
    aB.set([0.25 + 0.75 * r(), r(), near ? 1 : 2.2], i * 3)
  }
  blade.setAttribute('aA', new THREE.InstancedBufferAttribute(aA, 4)); blade.setAttribute('aB', new THREE.InstancedBufferAttribute(aB, 3))
  blade.instanceCount = NB
  const lie = { uLow: { value: 0 }, uFrom: { value: D.eye } }
  const grass = new THREE.Mesh(blade, surface({
    two: true, uniforms: lie, vertHead: 'attribute vec4 aA; attribute vec3 aB; uniform float uTime, uLow; uniform vec3 uFrom; varying vec2 vB;',
    // Where the site lays the app on the glass, no blade stands between that and the eye.
    move: `float to=clamp(aA.y/uFrom.z,0.,1.), wide=2.5*(1.-to)+.25, tall=mix(aA.w,min(aA.w,(mix(-4.34,uFrom.y,to)-(${GROUND.toFixed(2)}))*.8),uLow*step(0.,aA.y)*smoothstep(wide+.6,wide,abs(aA.x-uFrom.x*to))); float y=p.y, sn=sin(aA.z), cs=cos(aA.z); vB=vec2(y,aB.y); float bend=aB.x*(.75+.25*sin(aA.x*3.))+.13*sin(uTime*2.3+aA.x*.55+aA.y*.8)+.05*sin(uTime*5.1+aA.x*2.);
      vec3 g=vec3(p.x*.085*aB.z*(1.-y*y*.96),y*tall-.30*bend*bend*y*y*tall,bend*y*y*tall); p=vec3(g.x*cs+g.z*sn,g.y,-g.x*sn+g.z*cs)+vec3(aA.x,0.,aA.y); n=normalize(vec3(sn*.8,.55,cs*.8));`,
    fragHead: 'varying vec2 vB;',
    skin: `vec3 tint=mix(${glsl(hex('#1d5a22'))},mix(${glsl(hex('#6fb236'))},${glsl(hex('#c9d95a'))},vB.y*vB.y),vB.x); s.albedo=tint*(.4+.6*vB.x); float sun=uPass==0?seen(uKeyT,uKeyM,vP,vec3(0.,1.,0.),uSoft*3.):1.; s.emit=tint*uKeyCol*sun*vB.x*vB.x*(.20+.16*vB.y); s.rough=.6; s.f0=vec3(.02);`,
  }))
  grass.position.y = GROUND
  grass.frustumCulled = false
  scene.add(grass)
  // Trees a long way off, in the morning haze.
  const wood = new THREE.Mesh(new THREE.CylinderGeometry(84, 84, 40, 200, 1, true), surface({
    two: true, blend: true, uniforms: { uDay: { value: 1 } }, fragHead: 'uniform float uDay;',
    skin: `float a=atan(vO.x,vO.z)*84., h=vO.y; float top=2.2+5.*fbm(vec2(a*.045,1.))+2.6*fbm(vec2(a*.21,4.))+1.1*noise(vec2(a*1.3,h*1.1))+.5*noise(vec2(a*3.4,h*3.)); s.alpha=smoothstep(.35,-.35,h-top)*uDay; s.flat_=1.; s.fog=0.;
      vec3 far=backdrop(-V), dark=${glsl(hex('#1c5c40'))}*(.75+.5*fbm(vec2(a*.4,h*.5))); s.emit=mix(dark,far,.10+.34*smoothstep(0.,14.,h)+.3*smoothstep(.9,1.,dot(-V,uPoolD[0])))*uDay+(1.-uDay)*far;`,
  }))
  wood.position.y = GROUND
  wood.renderOrder = -1
  scene.add(wood)
  const NR = 1500, drops = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.014, 0.36, 3, 6), surface({ blend: true, depthWrite: true, skin: 'float f=pow(1.-abs(dot(s.N,V)),1.5); s.alpha=.35+.65*f; s.albedo=vec3(.8,.95,.8)*.5; s.coat=1.; s.coatRough=.01; float to=max(0.,dot(-V,uKeyDir)); s.emit=vec3(1.,.93,.66)*uKeyCol*(.05+.9*pow(to,10.))*(.4+f);' }), NR)
  const falls = Array.from({ length: NR }, () => ({ x: (r() - 0.5) * 40, z: -16 + r() * 28, y: r() * 26, v: 26 + r() * 9, k: 0.7 + r() * 0.9 }))
  drops.frustumCulled = false
  scene.add(drops)
  // What the rain throws up from the leaves and the ground.
  const NS = 420, spray = createStars(NS, { ray: 0.35, ink: [1, 0.96, 0.7] }), bits = Array.from({ length: NS }, (_, i) => { const l = spots[i % N], onLeaf = i % 4 !== 0; return { leaf: onLeaf ? l : null, x: (r() - 0.5) * 16, z: (r() - 0.5) * 9, at: r(), vx: (r() - 0.5) * 3.4, vy: 1.6 + r() * 3.4, vz: (r() - 0.3) * 3, s: 0.10 + r() * 0.12 } })
  scene.add(spray.mesh)
  const NM = 260, motes = createStars(NM, { ray: 0, ink: [1, 0.95, 0.6] }), air = Array.from({ length: NM }, () => ({ x: (r() - 0.5) * 30, y: -4 + r() * 18, z: -12 + r() * 20, p: r() * 6.28, s: 0.05 + r() * 0.05 }))
  scene.add(motes.mesh)

  const words = flatWords('“Keep my basil\nalive.”', { size: 1.14, weight: 600, ink: '#FFFFFF', tight: -0.036, gain: 1.0 })
  scene.add(words.group)
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(26, 14), surface({ blend: true, uniforms: { uOn: { value: 0 } }, fragHead: 'uniform float uOn;', skin: `vec2 q=(vUv-.5)*2.; s.flat_=1.; s.fog=0.; s.emit=${glsl(hex('#062a20'))}*step(.001,uKeyCol.x); s.alpha=uOn*smoothstep(1.,.1,length(q));` }))
  shade.layers.set(SOLO); shade.renderOrder = 4
  words.group.traverse(o => { o.renderOrder = 5 })
  scene.add(shade)

  // We start where the last world left us, a hand from the phone, and fall back and down to look up at it.
  const eye = path({ x: 0, y: 0.1, z: 0, az: 8, el: 6, d: TURN.near, fov: 36, focus: TURN.near, lens: 0.05, roll: -0.12, dx: 0, dy: 0 }, [
    [D.from, 0.74, { y: -1.2, az: -5, el: -5, d: 11.6, focus: 11.3, roll: 0, dx: -1.6, dy: 0, lens: 0.09 }, out],
    // Down into the grass, looking up after it.
    [D.from + 0.26, 1.0, { y: 3.6, az: -19, el: -22.5, d: 17.6, fov: 52, focus: 16.4, dx: -5.2, roll: -0.03, lens: 0.07 }, inOut],
    [D.pour - 0.25, 1.4, { y: 5.0, az: -37, el: -27, d: 13.6, focus: 12.8, dx: -4.3, roll: 0.03 }, x => x * x * (2 - x)],
  ])
  // Light that comes down through the crown.
  // Nearly all of it behind the tree, so that leaves and phone stand sharp against it; a little in the air before them.
  const shafts = [0.07, 1].map(k => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), surface({
    two: true, blend: true, add: true, cut: '-1.', uniforms: { uOn: { value: 0 } }, fragHead: 'uniform float uOn;',
    skin: `vec2 q=vUv*2.-1.; float r=length(q); vec2 a=q/max(r,1e-3); float b=noise(a*3.4+vec2(uTime*.16,4.))*.5+noise(a*8.5+vec2(9.,uTime*.22))*.32+noise(a*21.+vec2(uTime*.3,2.))*.18; b=smoothstep(.40,.78,b);
      s.flat_=1.; s.fog=0.; s.alpha=1.; s.emit=vec3(1.,.93,.60)*uKeyCol*(b*.17*exp(-r*2.1)*smoothstep(.0,.12,r)+.045*exp(-r*r*7.))*smoothstep(1.,.55,r)*uOn;`,
  })); m.layers.set(SOLO); m.renderOrder = k < 1 ? 4 : 0; m.userData.k = k; scene.add(m); return m })
  const SUN = V(0.10, 0.57, -0.95).normalize(), look = {
    sky: V(), horizon: V(), ground: V(), dome: V(), steep: [2.2, 1.5],
    back: [V(), V(), V()], pools: [{ dir: SUN, color: V(), tight: 13 }, { dir: SUN, color: V(), tight: 900 }],
    key: { dir: SUN, size: 0.05, color: V() }, bounce: V(), fill: { dir: V(-0.4, 0.3, 1), color: V() }, fog: [24, 80, 0.9], bias: 0.02, soft: 0.0009, boxes: [],
  }
  const boxes = [
    { at: V(14, 11, 10), to: V(0, 0, 0), w: 6, h: 9, color: hex('#f4ffe2', 2.6), soft: 0.2, quiet: true },
    { at: V(-13, 3, -4), to: V(0, 1, 0), w: 2, h: 15, color: hex('#fff2b8', 7), soft: 0.2, quiet: true },
    { at: V(13, 3, -6), to: V(0, 1, 0), w: 3, h: 16, color: hex('#fff2b8', 9), soft: 0.2, quiet: true },
  ]
  const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), up = V(0, 1, 0), v1 = V(), v2 = V(), v3 = V(), bm = new THREE.Matrix4(), cm = new THREE.Matrix4(), cq = new THREE.Quaternion(), pq = new THREE.Quaternion(), eu = new THREE.Euler(), at = V(), sc = V()
  return {
    scene, D, parts: { phone: phone.mesh, plant, words: [words.group, shade] }, samples: t => (t < D.from + 0.22 ? 128 : 64),
    at(t) {
      const e = eye(D.cam(t)), cam = aimed(e), k = TURN.after(t), leave = inOut(part(t, D.from, D.from + 0.62)), night = inOut(part(t, D.dark, D.end - 0.03))
      // ---- the phone finishes its turn as it settles on its feet
      cq.setFromRotationMatrix(cm.makeBasis(cam.right, cam.up, cam.f.clone().negate()))
      pq.setFromEuler(eu.set(deg(-2 + 1.2 * Math.sin((t + D.air) * w(1.6))), deg(-7 + 2 * Math.sin((t + D.air) * w(1.1))), deg(0.9 * Math.sin((t + D.air) * w(0.9)))))
      phone.mesh.quaternion.copy(cq).slerp(pq, leave).multiply(q1.setFromAxisAngle(up, Math.PI * (2 - (1 - k) ** 3)))
      // (What comes out of it pushes it down into the grass.)
      const push = Math.max(0, t - D.grow - 0.03), kick = -0.42 * Math.exp(-push * 5.5) * Math.sin(push * 12)
      phone.mesh.position.copy(cam.eye).addScaledVector(cam.f, TURN.near).lerp(V(0, 0.05 * Math.sin((t + D.air) * w(1.9)) + kick, 0), leave)
      plant.position.copy(phone.mesh.position)
      plant.quaternion.copy(phone.mesh.quaternion)
      if (D.back) plant.position.addScaledVector(v1.set(0, 0, -2.3).applyQuaternion(plant.quaternion), D.back) // behind the phone, and the app draws its own again
      glass.uFull.value = D.back
      lie.uLow.value = D.low
      plant.visible = t > D.grow - 0.02
      const wet = part(t, D.pour, D.pour + 0.25) * (1 - night)
      stems.forEach((s, i) => { stemU[i].uGrow.value = 1.18 * out(part(t, D.grow + s.late, D.grow + s.late + 0.86)) })
      for (let i = 0; i < N; i++) {
        const s = spots[i], q = spring(t, D.grow + 0.06 + s.late, 0.66, 0.24), o = clamp(q, 0, 1.2)
        // Folded up along the stem at first; then out and down.
        const knock = wet * 0.13 * Math.max(0, Math.sin(t * 11 + s.hit * 40)) ** 6
        const open = lerp(0.08, s.open, o) + 0.05 * Math.sin((t + D.air) * w(2.1) + s.p) + knock
        v1.copy(s.tan).normalize()
        v2.set(Math.sin(s.turn), 0, Math.cos(s.turn)); v2.addScaledVector(v1, -v2.dot(v1)).normalize() // outward
        // y along the leaf, z its upper face.
        v3.copy(v1).multiplyScalar(Math.cos(open)).addScaledVector(v2, Math.sin(open))
        const face = v1.clone().multiplyScalar(Math.sin(open)).addScaledVector(v2, -Math.cos(open)), side = V().crossVectors(v3, face)
        bm.makeBasis(side, v3, face)
        q0.setFromRotationMatrix(bm)
        const size = Math.max(0.0001, s.size * q)
        leaves.setMatrixAt(i, m4.compose(at.copy(s.at).addScaledVector(v3, 0.12 * q), q0, sc.set(size, size, size)))
      }
      leaves.instanceMatrix.needsUpdate = true

      // ---- rain
      drops.visible = wet > 0
      if (drops.visible) {
        const since = t - D.pour
        for (let i = 0; i < NR; i++) {
          const d = falls[i], y = 22 - ((d.y + since * d.v) % 27), on = since * d.v > (26 - d.y) * 0.3 ? 1 : 0
          at.set(d.x + (22 - y) * 0.10, y, d.z)
          drops.setMatrixAt(i, m4.compose(at, q0.setFromAxisAngle(V(0, 0, 1), 0.10), sc.setScalar(on && at.distanceTo(cam.eye) > 4.5 ? d.k : 0.0001)))
        }
        drops.instanceMatrix.needsUpdate = true
      }
      spray.mesh.visible = wet > 0
      if (spray.mesh.visible) {
        for (let i = 0; i < NS; i++) {
          const b = bits[i], o = i * 4, age = ((t - D.pour - 0.12 + b.at * 0.5) % 0.5), first = t - D.pour - 0.12 + b.at * 0.5 >= 0.5, k2 = age / 0.5
          if (b.leaf) v1.copy(b.leaf.at).applyMatrix4(plant.matrixWorld); else v1.set(b.x, GROUND + 0.8, b.z)
          spray.at[o] = v1.x + b.vx * age + (b.leaf ? b.vx * 0.25 : 0); spray.at[o + 1] = v1.y + 0.3 + b.vy * age - 9 * age * age; spray.at[o + 2] = v1.z + b.vz * age + (b.leaf ? 0.5 : 0); spray.at[o + 3] = b.s
          spray.glow[i] = first ? 1.0 * (1 - k2) * wet : 0
        }
        spray.blur(cam, e.focus, e.lens); spray.show()
      }
      for (let i = 0; i < NM; i++) { const a = air[i], o = i * 4; motes.at[o] = a.x + Math.sin((t + D.air) * w(0.5) + a.p); motes.at[o + 1] = a.y + 0.5 * Math.sin((t + D.air) * w(0.7) + a.p * 2); motes.at[o + 2] = a.z; motes.at[o + 3] = a.s; motes.glow[i] = 0.55 * leave * (1 - night) * (0.5 + 0.5 * Math.sin((t + D.air) * w(2.2) + a.p * 3)) }
      motes.blur(cam, e.focus, e.lens); motes.show()

      words.words.forEach((word, i) => {
        const q = out5(part(t, D.from + 0.40 + i * 0.05, D.from + 0.98 + i * 0.05))
        word.show = clamp(q * 1.8) * (1 - part(t, D.dark, D.dark + 0.1))
        word.mesh.position.copy(word.home); word.mesh.position.y -= 1.0 * (1 - q); word.mesh.rotation.x = -1.1 * (1 - q)
      })
      const wide = Math.tan(deg(e.fov / 2)) / Math.tan(deg(18)) // the same size in the picture whatever the lens
      hang(words.group, cam, (2.05 - 0.15 * soft(part(t, D.from + 0.4, D.end))) * wide, -0.75 * wide, 19, -0.12, e.focus)
      hang(shade, cam, 6.4 * wide, -0.75 * wide, 19.4, 0, e.focus + 0.3); shade.scale.multiplyScalar(wide)
      shade.material.uniforms.uOn.value = 0.62 * soft(part(t, D.from + 0.35, D.from + 0.8)) * (1 - night)
      words.group.scale.multiplyScalar(wide)
      for (const m of shafts) { const far = m.userData.k < 1 ? 7 : 34; m.position.copy(cam.eye).addScaledVector(SUN, far); m.quaternion.setFromUnitVectors(V(0, 0, 1), SUN); m.scale.setScalar(far * 1.75); m.material.uniforms.uOn.value = 1.25 * m.userData.k * leave * (1 - night) * part(t, D.grow + 0.2, D.grow + 0.9) }

      // ---- the sun, and then somebody puts it out
      const day = 1 - night
      look.key.color.copy(hex('#ffe6a0', 4.4 * day)); look.fill.color.copy(hex('#cfeec0', 0.62 * day)); look.bounce.copy(hex('#4f9a3a', 0.40 * day))
      look.sky.copy(hex('#dff0a0', 0.55 * day)); look.horizon.copy(hex('#8fc04e', 0.6 * day)); look.ground.copy(hex('#1c4a1e', 0.6 * day)); look.dome.copy(hex('#e2f5c4', 0.34 * day))
      look.back[0].copy(hex('#0d3018', day)); look.back[1].copy(hex('#2f7d55', day)); look.back[2].copy(hex('#063a38', day))
      look.pools[0].color.copy(hex('#ffdf9a', 0.95 * day)); look.pools[1].color.copy(hex('#fff3c8', 9 * day))
      look.boxes = day > 0.02 ? boxes.map(b => ({ ...b, color: b.color.clone().multiplyScalar(day) })) : []
      phone.gain = 1.02 * day
      wood.visible = day > 0.02
      wood.material.uniforms.uDay.value = day
      return { scene, look, bounds: { at: V(0, 6, 0.8), r: 15.5 }, view: { ...cam, fov: e.fov, focus: e.focus, lens: e.lens } }
    },
    grade: () => ({ glow: 0.085, over: 1.0, edge: 0.18, sat: 1.05 }),
  }
}
