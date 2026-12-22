import * as THREE from 'three'
import { surface } from './shade.js'
import { CAST } from './engine.js'

// Our own plain phone: 1 unit is 100 points of its screen. The screen is 390 x 844 points and faces +z.
export const SCREEN = { w: 3.9, h: 8.44, r: 0.54 }
export const BODY = { w: 4.24, h: 8.78, r: 0.76, t: 0.5 }
const GLASS = 0, SEAL = 1, METAL = 2, BACK = 3, LENS = 4, PLATE = 5

/** A rounded rectangle whose corners ease in and out of the straights, as a real phone's do. */
function outline(w, h, r, turn, n = 2.35) {
  const pts = [], x0 = w / 2 - r, y0 = h / 2 - r, e = 2 / n
  for (let q = 0; q < 4; q++) for (let i = 0; i <= turn; i++) {
    const a = (q + i / turn) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), sx = Math.abs(c) < 1e-9 ? 0 : Math.sign(c), sy = Math.abs(s) < 1e-9 ? 0 : Math.sign(s)
    const nx = sx * Math.abs(c) ** (2 - e), ny = sy * Math.abs(s) ** (2 - e), l = Math.hypot(nx, ny)
    const cx = q === 0 || q === 3 ? x0 : -x0, cy = q < 2 ? y0 : -y0
    pts.push([cx + r * sx * Math.abs(c) ** e, cy + r * sy * Math.abs(s) ** e, nx / l, ny / l])
  }
  return pts
}

export class Loft {
  constructor() { this.p = []; this.n = []; this.k = []; this.i = [] }
  /** Rings of the outline, set in by d at height z; the surface runs between one ring and the next. */
  loft(w, h, r, profile, kind, turn, place = v => v, turnN = v => v) {
    const start = this.p.length / 3
    let count
    profile.forEach(([d, z], j) => {
      const a = profile[Math.max(0, j - 1)], b = profile[Math.min(profile.length - 1, j + 1)]
      let nd = -(b[1] - a[1]), nz = -(b[0] - a[0]); const l = Math.hypot(nd, nz) || 1; nd /= l; nz /= l
      const ring = outline(w - 2 * d, h - 2 * d, Math.max(0.004, r - d), turn)
      count = ring.length
      for (const [x, y, nx, ny] of ring) { this.p.push(...place([x, y, z])); this.n.push(...turnN([nx * nd, ny * nd, nz])); this.k.push(kind) }
    })
    for (let j = 0; j < profile.length - 1; j++) for (let i = 0; i < count; i++) {
      const a = start + j * count + i, b = start + j * count + (i + 1) % count, c = a + count, d = b + count
      this.i.push(a, c, b, b, c, d)
    }
  }
  cap(w, h, r, z, up, kind, turn, place = v => v, turnN = v => v) {
    const start = this.p.length / 3, ring = outline(w, h, r, turn)
    this.p.push(...place([0, 0, z])); this.n.push(...turnN([0, 0, up])); this.k.push(kind)
    for (const [x, y] of ring) { this.p.push(...place([x, y, z])); this.n.push(...turnN([0, 0, up])); this.k.push(kind) }
    for (let i = 0; i < ring.length; i++) { const a = start + 1 + i, b = start + 1 + (i + 1) % ring.length; up > 0 ? this.i.push(start, a, b) : this.i.push(start, b, a) }
  }
  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(this.k.length * 2), 2))
    g.setAttribute('kind', new THREE.Float32BufferAttribute(this.k, 1))
    g.setIndex(this.i)
    g.computeBoundingSphere()
    return g
  }
}

/** A flat slab with round corners and a rounded rim, its underside at z 0. */
export function slab(w, h, r, thick, rim = thick / 2, turn = 24) {
  const m = new Loft(), arc = 8, side = []
  for (let i = 0; i <= arc; i++) { const a = (i / arc) * Math.PI / 2; side.push([rim * (1 - Math.sin(a)), thick - rim * (1 - Math.cos(a))]) }
  const low = Math.min(rim, thick - rim)
  for (let i = arc; i >= 0; i--) { const a = (i / arc) * Math.PI / 2; side.push([low * (1 - Math.sin(a)), low * (1 - Math.cos(a))]) }
  const smooth = side.filter(([, z], i) => !i || Math.abs(z - side[i - 1][1]) > 1e-6 || side[i][0] !== side[i - 1][0])
  m.cap(w - 2 * rim, h - 2 * rim, Math.max(0.004, r - rim), thick, 1, 0, turn)
  m.loft(w, h, r, smooth, 0, turn)
  m.cap(w - 2 * low, h - 2 * low, Math.max(0.004, r - low), 0, -1, 0, turn)
  return m.build()
}

const cache = {}
/** `fine` 1 for a phone that fills the picture, 0 for one of hundreds; `eyeless` leaves the camera off its back. */
export function phoneGeometry(fine = 1, eyeless = false) {
  const key = `${fine}${eyeless}`
  if (cache[key]) return cache[key]
  const m = new Loft(), { w, h, r, t } = BODY, turn = fine ? 28 : 6, top = t / 2, arc = fine ? 9 : 3, many = fine ? 26 : 6
  const lip = 0.075, drop = 0.03, edge = 0.042 // the glass curls down at its edge
  const glass = Array.from({ length: arc + 1 }, (_, i) => { const a = (i / arc) * Math.PI / 2; return [edge + lip * (1 - Math.sin(a)), top - drop * (1 - Math.cos(a))] })
  m.cap(w - 2 * (edge + lip), h - 2 * (edge + lip), r - edge - lip, top, 1, GLASS, turn)
  m.loft(w, h, r, glass, GLASS, turn)
  m.loft(w, h, r, [[edge, top - drop], [edge - 0.003, top - drop - 0.012]], SEAL, turn)
  const y0 = top - drop - 0.012
  m.loft(w, h, r, Array.from({ length: many + 1 }, (_, i) => { const u = 1 - (2 * i) / many; return [(edge - 0.003) * Math.abs(u) ** 7 + 0.006 * u * u, y0 * u] }), METAL, turn)
  const under = v => [v[0], v[1], v[2]]
  m.loft(w, h, r, [[edge - 0.003, -y0], [edge, -top + drop]], SEAL, turn, under)
  m.loft(w, h, r, glass.map(([d, z]) => [d, -z]).reverse(), BACK, turn, under)
  m.cap(w - 2 * (edge + lip), h - 2 * (edge + lip), r - edge - lip, -top, -1, BACK, turn)
  if (fine) {
    // Buttons stand a little out of the metal.
    const button = (side, y, len) => {
      const out = side * (w / 2 - 0.006), pr = [[0, -0.02], [0, 0.026], [0.006, 0.034], [0.02, 0.038]], bw = 0.17
      const place = ([a, b, c]) => [out + side * c, y + b, -side * a], nn = ([a, b, c]) => [side * c, b, -side * a]
      m.loft(bw, len, bw / 2, pr, METAL, 8, place, nn)
      m.cap(bw - 0.04, len - 0.04, bw / 2 - 0.02, 0.038, 1, METAL, 8, place, nn)
    }
    button(1, 1.35, 1.0)
    button(-1, 2.42, 0.36); button(-1, 1.72, 0.62); button(-1, 0.94, 0.62)
    // The camera: one tall pill with two lenses.
    if (eyeless) return (cache[key] = m.build())
    const cx = 1.12, cy = 2.98, back = ([a, b, c]) => [cx - a, cy + b, -top - c], backN = ([a, b, c]) => [-a, b, -c]
    m.loft(1.36, 2.36, 0.62, [[-0.02, -0.02], [0.0, 0.04], [0.02, 0.095], [0.06, 0.118]], METAL, 20, back, backN)
    m.cap(1.24, 2.24, 0.56, 0.118, 1, PLATE, 20, back, backN)
    for (const dy of [0.53, -0.53]) {
      const lens = ([a, b, c]) => [cx - a, cy + dy + b, -top - 0.118 - c]
      m.loft(0.86, 0.86, 0.43, [[0, -0.01], [0, 0.05], [0.014, 0.066], [0.05, 0.07], [0.058, 0.056]], METAL, 16, lens, backN)
      m.cap(0.75, 0.75, 0.375, 0.056, 1, LENS, 16, lens, backN)
    }
  }
  return (cache[key] = m.build())
}

/** What the phone is made of. `screen()` is GLSL that returns the picture's colour at `u` (0-1, up the screen). */
export const PHONE_SKIN = (screen, last = '') => /* glsl */`
  float kind=floor(vKind+.5); vec2 q=vO.xy;
  if(kind<.5){
    float d=box2(q,vec2(${SCREEN.w / 2},${SCREEN.h / 2}),${SCREEN.r}), px=max(fwidth(d),1e-4);
    float isl=box2(q-vec2(0.,${(SCREEN.h / 2 - 0.295).toFixed(3)}),vec2(.62,.178),.178);
    float on=smoothstep(px*.7,-px*.7,d)*smoothstep(-px*.7,px*.7,isl);
    vec2 u=q/vec2(${SCREEN.w},${SCREEN.h})+.5; vec3 pic=vec3(0.);
    ${screen}
    float lens=length(q-vec2(.43,${(SCREEN.h / 2 - 0.295).toFixed(3)}));
    s.albedo=vec3(.004); s.rough=.35; s.emit=pic*on; s.coat=1.; s.coatRough=.012; s.f0=vec3(0.);
    s.emit+=vec3(.004,.008,.02)*smoothstep(.1,.06,lens)*step(isl,0.);
    s.mirror=uGlass; s.dim=uDim;
    ${last}
  } else if(kind<1.5){ s.albedo=vec3(.006); s.rough=.6; s.f0=vec3(.02); }
  else if(kind<2.5){
    float g=noise(vec2(vO.z*160.,(vO.x+vO.y)*3.))*.5+noise(vO.xz*vec2(3.,240.))*.5;
    s.albedo=uMetal*(.97+.06*g); s.metal=1.; s.rough=.26+.06*g; s.f0=s.albedo;
    vec2 a=abs(q); float line=min(abs(a.y-3.32),1e3), side=step(${(BODY.w / 2 - 0.09).toFixed(3)},a.x), lineT=abs(a.x-1.18), topS=step(${(BODY.h / 2 - 0.09).toFixed(3)},a.y);
    float ant=max(side*smoothstep(.026,.02,line),topS*smoothstep(.026,.02,lineT)); s.albedo*=1.-.45*ant; s.rough=mix(s.rough,.5,ant);
    if(q.y<-${(BODY.h / 2 - 0.05).toFixed(3)}){
      float port=box2(vec2(q.x,vO.z),vec2(.42,.13),.13), holes=1.; for(int i=0;i<5;i++){ float x=.92+.205*float(i); holes=min(holes,length(vec2(abs(q.x)-x,vO.z))-.058); }
      float cutout=max(smoothstep(.006,-.006,port),smoothstep(.006,-.006,holes)); s.albedo*=1.-.985*cutout; s.rough=mix(s.rough,.7,cutout); s.shine*=1.-.95*cutout;
    }
  } else if(kind<3.5){ float g=noise(q*140.); s.albedo=uBack*(.96+.08*g); s.rough=.42; s.f0=vec3(.045); s.coat=.18; s.coatRough=.26; }
  else if(kind<4.5){ s.albedo=vec3(.003); s.rough=.2; s.coat=1.; s.coatRough=.01; vec2 c=vec2(q.x-1.12,abs(q.y-2.98)-.53); float r=length(c); s.emit=vec3(.02,.03,.08)*smoothstep(.2,.05,r)*.5; s.albedo+=vec3(.02)*smoothstep(.012,.0,abs(r-.2)); }
  else { s.albedo=uBack*.8; s.rough=.3; s.coat=.7; s.coatRough=.08; }
`
export const PHONE_HEAD = 'varying float vKind; uniform vec3 uMetal, uBack; uniform float uGlass, uDim;'
export const phoneUniforms = ({ metal = new THREE.Vector3(0.56, 0.53, 0.51), back = new THREE.Vector3(0.05, 0.048, 0.055), glass = 0, dim = 0.6 } = {}) => ({ uDim: { value: dim }, uMetal: { value: metal }, uBack: { value: back }, uGlass: { value: glass } })

/** One phone with a picture on it. `screen.gain` is how brightly it shines, 0 is off. */
export function createPhone(picture, opts = {}) {
  const u = { ...phoneUniforms(opts), uPic: { value: picture }, uGain: { value: 1 }, uOver: { value: null }, uOverOn: { value: 0 }, ...opts.uniforms }
  const mat = surface({
    skin: PHONE_SKIN(opts.screen ?? 'pic=texture2D(uPic,u).rgb*uGain;', opts.last), uniforms: u,
    vertHead: 'attribute float kind; varying float vKind;', move: 'vKind=kind;',
    fragHead: `${PHONE_HEAD} uniform sampler2D uPic, uOver; uniform float uGain, uOverOn; ${opts.head ?? ''}`,
  })
  const mesh = new THREE.Mesh(phoneGeometry(1, opts.eyeless), mat)
  mesh.layers.enable(CAST)
  return { mesh, uniforms: u, set gain(x) { u.uGain.value = x }, set picture(p) { u.uPic.value = p } }
}
