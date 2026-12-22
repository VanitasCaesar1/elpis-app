import * as THREE from 'three'
import { surface, hex, glsl } from './shade.js'
import { CAST } from './engine.js'
import { board, load } from './tex.js'

// The guitar app, made solid. Every measure is the page's own, in points: 0,0 is the screen's top left corner.
export const X = p => (p - 195) / 100, Y = p => (422 - p) / 100
const STRINGS = [40, 102, 164, 226, 288, 350], THICK = [6.5, 5.4, 4.4, 3.4, 2.3, 1.7], FRETS = [389, 511, 625, 733]
const TOP = 0.1 // how thick the wood is

const cast = m => { m.layers.enable(CAST); return m }
/** A picture with a thickness: the same cut-out laid over itself many times. */
export function stack(texture, w, h, { deep = 0.1, layers = 14, side = 0.45, glow = 0, uv = 'vUv', from = 0 } = {}) {
  const g = new THREE.PlaneGeometry(w, h), uniforms = { uPic: { value: texture }, uGlow: { value: glow }, uDeep: { value: deep }, uN: { value: layers } }
  const inst = new THREE.InstancedMesh(g, surface({
    uniforms, vertHead: 'uniform float uDeep, uN; varying float vL;', move: 'vL=float(gl_InstanceID)/(uN-1.); p.z+=(vL-1.)*uDeep;',
    fragHead: 'uniform sampler2D uPic; uniform float uGlow; varying float vL;', blend: true, two: true,
    skin: `vec4 c=texture2D(uPic,${uv})${from ? `*step(${from.toFixed(3)},vUv.y)` : ''}; s.alpha=uPass==0?c.a*mix(.55,1.,smoothstep(.0,1.,vL)):c.a; vec3 k=min(c.rgb/max(c.a,.05),vec3(1.)); s.albedo=k*mix(${side.toFixed(2)},1.,smoothstep(.9,1.,vL)); s.rough=.4; s.coat=.5; s.coatRough=.08; s.emit=k*uGlow;`,
  }), layers)
  for (let i = 0; i < layers; i++) inst.setMatrixAt(i, new THREE.Matrix4())
  inst.frustumCulled = false
  return { mesh: cast(inst), uniforms }
}

export async function createGuitar() {
  const [wood, em, g] = await Promise.all(['rec/chords-wood.jpg', 'rec/chords-head-Em.png', 'rec/chords-head-G.png'].map(s => load(s)))
  const root = new THREE.Group(), glow = { value: 0 }
  const group = () => { const x = new THREE.Group(); root.add(x); return x }

  // The neck: a real board, its lower corners round like the screen's.
  const neck = group(), sh = new THREE.Shape(), x0 = -1.95, x1 = 1.95, y1 = Y(256), y0 = Y(844), r = 0.52
  sh.moveTo(x0, y1); sh.lineTo(x0, y0 + r); sh.absarc(x0 + r, y0 + r, r, Math.PI, 1.5 * Math.PI); sh.lineTo(x1 - r, y0); sh.absarc(x1 - r, y0 + r, r, 1.5 * Math.PI, 2 * Math.PI); sh.lineTo(x1, y1); sh.closePath()
  const slab = new THREE.ExtrudeGeometry(sh, { depth: TOP - 0.024, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelOffset: -0.012, bevelSegments: 2, curveSegments: 16 })
  slab.translate(0, 0, 0.012)
  neck.add(cast(new THREE.Mesh(slab, surface({
    uniforms: { uWood: { value: wood }, uGlow: glow }, fragHead: 'uniform sampler2D uWood; uniform float uGlow;',
    skin: `vec2 u=vec2(vO.x/3.9+.5,(vO.y-(${Y(844).toFixed(3)}))/5.94); vec3 w=texture2D(uWood,u).rgb; float up=step(.5,vON.z);
      // Pores and a hand-rubbed sheen, so the wood holds up close.
      float grain=fbm(vec2(vO.x*46.,vO.y*3.2)), pore=smoothstep(.62,.7,noise(vec2(vO.x*190.,vO.y*9.)))*smoothstep(.35,.6,grain);
      float inlay=step(.32,w.g); w=mix(w*(.72+.56*grain)*(1.-.5*pore),w,inlay);
      s.albedo=mix(${glsl(hex('#2a110a'))},w*1.25,up); s.emit=w*uGlow*up; s.rough=mix(.42,.18,inlay); s.f0=vec3(.045); s.coat=mix(.55,1.,inlay)*up; s.coatRough=mix(.12,.03,inlay);
      s.N=normalize(s.N+up*(1.-inlay)*vec3((noise(vec2(vO.x*190.,vO.y*9.))-.5)*.10,(noise(vec2(vO.x*60.+9.,vO.y*30.))-.5)*.03,0.).xyz);`,
  }))))

  const nut = group(), bone = surface({ uniforms: { uGlow: glow }, fragHead: 'uniform float uGlow;', skin: `s.albedo=${glsl(hex('#f3e7cd'))}*(.93+.1*fbm(vO.xy*vec2(9.,60.))); s.emit=s.albedo*uGlow; s.rough=.35; s.coat=.6; s.coatRough=.1;` })
  // A bar lying across the neck, `h` wide along the strings and `d` tall, its top edges rounded.
  const bar = (w, h, d) => {
    const q = new THREE.Shape(), a = h / 2, c = 0.035
    q.moveTo(-a, 0); q.lineTo(-a, d - c); q.quadraticCurveTo(-a, d, -a + c, d); q.lineTo(a - c, d); q.quadraticCurveTo(a, d, a, d - c); q.lineTo(a, 0); q.closePath()
    const e = new THREE.ExtrudeGeometry(q, { depth: w, bevelEnabled: false, curveSegments: 6 })
    e.translate(0, 0, -w / 2)
    e.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)))
    return e
  }
  { const n = cast(new THREE.Mesh(bar(3.9, 0.15, 0.24), bone)); n.position.set(0, Y(256.5), 0); nut.add(n) }

  // Metal comes out of the fire: `uHot` 1 is white-hot, 0 is cold.
  const FIRE = 'vec3 fire(float h){ return vec3(1.,.20,.03)*h*1.5+vec3(1.,.62,.24)*h*h*2.2; }', fretHot = FRETS.map(() => ({ value: 0 })), stringHot = STRINGS.map(() => ({ value: 0 }))
  const steel = uHot => surface({ uniforms: { uGlow: glow, uHot }, fragHead: `uniform float uGlow, uHot; ${FIRE}`, skin: `s.albedo=vec3(.80,.77,.72)*(.94+.1*noise(vec2(vO.x*40.,vO.z*300.))); s.metal=1.; s.rough=.2; s.emit=vec3(.75)*uGlow*.7+fire(uHot);` })
  const frets = FRETS.map((y, i) => {
    const f = group()
    const m = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 3.78, 6, 20).rotateZ(Math.PI / 2), steel(fretHot[i])))
    m.position.set(0, Y(y), TOP + 0.012)
    m.scale.y = 0.8
    f.add(m)
    return f
  })

  // Strings: bronze wound round steel for the low four, plain steel for the high two. `hit` swings each one.
  const LONG = 5.94, hit = { value: STRINGS.map(() => 0) }, beat = { value: STRINGS.map((_, i) => [83, 97, 113, 127, 149, 167][i]) }, warm = { value: 0 }
  const strings = STRINGS.map((x, i) => {
    const gr = group(), rad = THICK[i] / 200, geo = new THREE.CylinderGeometry(rad, rad, LONG, 18, 90, true), wound = i < 4
    const m = cast(new THREE.Mesh(geo, surface({
      uniforms: { uGlow: glow, uHit: hit, uBeat: beat, uWarm: warm, uHot: stringHot[i] }, vertHead: `uniform float uHit[6], uBeat[6], uTime; varying float vA;`,
      move: `float e=clamp(.5-p.y/${LONG.toFixed(2)},0.,1.), sw=sin(e*3.14159)+.22*sin(e*9.4248+uTime*9.); vA=atan(p.z,p.x); p.x+=uHit[${i}]*sw*sin(uTime*uBeat[${i}]*6.28318); p.z+=uHit[${i}]*.35*sw*sin(uTime*uBeat[${i}]*6.28318+1.1);`,
      fragHead: `uniform float uGlow, uWarm, uHot, uHit[6]; varying float vA; ${FIRE}`,
      skin: wound ? `float w=vO.y*${(1 / (rad * 0.62)).toFixed(2)}+vA*.159; float k=fract(w)*2.-1.; float r=sqrt(max(0.,1.-k*k)); float px=fwidth(w); float near=clamp(1.-px*1.6,0.,1.)*(1.-.85*min(1.,uHit[${i}]*40.));
          s.N=normalize(s.N+vec3(0.,k*1.15*near,0.)); s.albedo=vec3(.93,.62,.30)*mix(.8,.45+.6*r,near); s.metal=1.; s.rough=.24; s.emit=vec3(.85,.56,.26)*(uGlow*.7+uWarm*uHit[${i}]*6.)+fire(uHot);`
        : `s.albedo=vec3(.90,.88,.85); s.metal=1.; s.rough=mix(.14,.42,min(1.,uHit[${i}]*40.)); s.emit=vec3(.8)*(uGlow*.8+uWarm*uHit[${i}]*4.)+fire(uHot);`,
    })))
    m.position.set(X(x), (Y(256) + Y(850)) / 2, 0.235 + rad * 0.2)
    m.frustumCulled = false
    gr.add(m)
    return gr
  })

  // Finger marks: enamel discs with the finger's number.
  const pic = {}
  for (const n of ['1', '2', '3']) { const b = board(256, 256), c = b.brush; c.font = '700 138px ui-serif, Georgia, serif'; c.textAlign = 'center'; c.fillStyle = '#14070c'; c.fillText(n, 128, 176); b.done(); pic[n] = b.texture }
  const disc = new THREE.LatheGeometry([[0, 0.07], [0.2, 0.07], [0.222, 0.066], [0.235, 0.054], [0.24, 0.035], [0.24, 0], [0, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 56)
  disc.rotateX(Math.PI / 2)
  const dot = n => {
    const u = { uPic: { value: pic[n] }, uGlow: glow, uSelf: { value: 0 } }
    const m = cast(new THREE.Mesh(disc, surface({ uniforms: u, two: true, fragHead: 'uniform sampler2D uPic; uniform float uGlow, uSelf;', skin: `vec2 q=vO.xy/.48+.5; float a=vO.z>.06?texture2D(uPic,q).a:0.; vec3 c=mix(${glsl(hex('#5FE0C8'))},${glsl(hex('#14070c'))},a); s.albedo=c; s.emit=c*max(uGlow,uSelf); s.rough=.3; s.coat=1.; s.coatRough=.03;` })))
    const gr = group()
    gr.add(m)
    return { group: gr, mesh: m, glow: u.uSelf, set(x, y, z = 0.3) { gr.position.set(X(x), Y(y), z) } }
  }
  const dots = [dot('2'), dot('3'), dot('1')]
  dots[0].set(102, 449); dots[1].set(164, 449); dots[2].set(102, 449)
  dots[2].group.visible = false

  // The chord's name and the row of chords, standing up out of the glass.
  // (Without the two rows under the name: from as low as we look, the nut would cut them in half.)
  const heads = [em, g].map(t => { const s = stack(t, 3.9, 2.06, { deep: 0.03, layers: 7, from: 0.265 }); const gr = group(); s.mesh.position.set(0, Y(44 + 103), 0.15); s.uniforms.uGlow = glow; s.mesh.material.uniforms.uGlow = glow; gr.add(s.mesh); return gr })
  heads[1].visible = false

  return { root, neck, nut, frets, strings, dots, heads, hit: hit.value, glow, warm, wood, fretHot, stringHot }
}
