import * as THREE from 'three'
import { light, BOXES, LIGHT } from './shade.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export const CAST = 1 // the layer of things that throw a shadow
export const SOLO = 2 // the layer of things only the eye sees: no shadow, no reflection

// Scrambled Sobol points: every one of the eleven numbers of a sample is spread evenly by itself and together with the others.
// (Two golden-ratio steps, as I had first, tie the lens to the shutter, and a moving point out of focus becomes an arc.)
const SOBOL = [null, [1, 0, [1]], [2, 1, [1, 3]], [3, 1, [1, 3, 1]], [3, 2, [1, 1, 1]], [4, 1, [1, 1, 3, 3]], [4, 4, [1, 3, 5, 13]], [5, 2, [1, 1, 5, 5, 17]], [5, 4, [1, 1, 5, 5, 5]], [5, 7, [1, 1, 7, 11, 19]], [5, 11, [1, 1, 5, 1, 1]]]
const WAYS = SOBOL.map(d => {
  if (!d) return Array.from({ length: 32 }, (_, i) => (1 << (31 - i)) >>> 0)
  const [s, a, m0] = d, m = [...m0], v = []
  for (let i = s; i < 32; i++) { let x = m[i - s] ^ (m[i - s] * 2 ** s); for (let k = 1; k < s; k++) if ((a >> (s - 1 - k)) & 1) x ^= m[i - k] * 2 ** k; m[i] = x >>> 0 }
  for (let i = 0; i < 32; i++) v.push((m[i] * 2 ** (31 - i)) >>> 0)
  return v
})
const mixed = x => { x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); return (x ^ (x >>> 16)) >>> 0 }
/** Owen's scramble: each bit is flipped or not depending on the bits above it. */
function sobol(i, d) {
  let x = 0
  for (let b = 0; b < 32; b++) if ((i >>> b) & 1) x = (x ^ WAYS[d][b]) >>> 0
  let y = 0
  for (let b = 31; b >= 0; b--) { const above = b === 31 ? 0 : x >>> (b + 1), bit = ((x >>> b) & 1) ^ (mixed(above + Math.imul(b + 1, 0x9e3779b1) + Math.imul(d + 1, 0x85ebca6b)) & 1); y = (y | (bit << b)) >>> 0 }
  return (y + 0.5) / 4294967296
}

/** Where each sample of a frame falls: in time, on the lens, on the lamp, in the sky and inside the pixel. */
function spread(n) {
  return Array.from({ length: n }, (_, i) => {
    const disc = (u, v) => { // the square laid on a disc without tearing its order
      const a = 2 * u - 1, b = 2 * v - 1
      if (!a && !b) return [0, 0]
      const [r, th] = Math.abs(a) > Math.abs(b) ? [a, (Math.PI / 4) * (b / a)] : [b, Math.PI / 2 - (Math.PI / 4) * (a / b)]
      return [r * Math.cos(th), r * Math.sin(th)]
    }
    const tent = u => (u < 0.5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 - 2 * u)), x = d => sobol(i, d)
    const z = x(7), a = x(8) * Math.PI * 2, h = Math.sqrt(1 - z * z)
    return { time: x(0), lens: disc(x(1), x(2)), pixel: [tent(x(3)) * 0.75, tent(x(4)) * 0.75], key: disc(x(5), x(6)), dome: V(h * Math.cos(a), z, h * Math.sin(a)), glow: [x(9), x(10)] }
  })
}

const ZERO = V()
const QUAD = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }'

export function createEngine(canvas, W, H) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
  gl.setPixelRatio(1)
  gl.setSize(W, H, false)
  gl.outputColorSpace = THREE.LinearSRGBColorSpace
  gl.autoClear = false
  gl.sortObjects = true
  const target = (w, h, type, depth = false) => new THREE.WebGLRenderTarget(w, h, { type, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: depth, generateMipmaps: false })
  const one = target(W, H, THREE.HalfFloatType, true), beyond = target(W, H, THREE.HalfFloatType, true), sum = target(W, H, THREE.FloatType), mirror = target(W, H, THREE.HalfFloatType, true)
  mirror.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType)
  mirror.depthTexture.minFilter = mirror.depthTexture.magFilter = THREE.NearestFilter
  const shadow = size => {
    const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, type: THREE.UnsignedByteType, format: THREE.RedFormat })
    rt.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType)
    rt.depthTexture.compareFunction = THREE.LessEqualCompare
    rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.LinearFilter
    return rt
  }
  const keyMap = shadow(2048), domeMap = shadow(1024), none = shadow(4), blank = target(4, 4, THREE.HalfFloatType, true)
  blank.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType)
  blank.depthTexture.minFilter = blank.depthTexture.magFilter = THREE.NearestFilter
  // Something for the samplers to hold while the real maps are being drawn into.
  for (const rt of [keyMap, domeMap, none, blank, mirror]) { gl.setRenderTarget(rt); gl.clear(true, true, false) }
  const hold = on => {
    light.uKeyT.value = on ? none.depthTexture : keyMap.depthTexture
    light.uDomeT.value = on ? none.depthTexture : domeMap.depthTexture
  }
  const bloom = [0, 1, 2, 3, 4, 5, 6].map(i => target(Math.max(1, W >> (i + 1)), Math.max(1, H >> (i + 1)), THREE.HalfFloatType))
  const bloomUp = bloom.map(b => target(b.width, b.height, THREE.HalfFloatType))
  hold(false)
  light.uMirT.value = blank.texture
  light.uMirD.value = blank.depthTexture
  light.uBeyond.value = blank.texture

  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), stage = new THREE.Scene()
  quad.frustumCulled = false
  stage.add(quad)
  const pass = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: QUAD, fragmentShader: `varying vec2 u; ${frag}`, depthTest: false, depthWrite: false, ...extra })
  const draw = (mat, to) => { quad.material = mat; gl.setRenderTarget(to); gl.render(stage, flat) }
  const ADD = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }
  const add = pass('uniform sampler2D t; uniform float k; void main(){ gl_FragColor=vec4(texture2D(t,u).rgb*k,k); }', { t: { value: one.texture }, k: { value: 1 } }, ADD)
  const sky = pass(`${LIGHT} uniform mat4 inv; uniform vec3 eye; void main(){ vec4 a=inv*vec4(u*2.-1.,1.,1.); gl_FragColor=vec4(backdrop(normalize(a.xyz/a.w-eye)),1.); }`, { ...light, inv: { value: new THREE.Matrix4() }, eye: { value: V() } })
  const bright = pass(`uniform sampler2D t; uniform vec2 px; uniform float k; vec3 g(vec2 o){ vec3 c=texture2D(t,u+o*px).rgb; float m=max(c.r,max(c.g,c.b)); return c*smoothstep(k*.8,k*1.6,m)*min(1.,9./max(m,1e-4)); }
    void main(){ gl_FragColor=vec4((g(vec2(-.5,-.5))+g(vec2(1.5,-.5))+g(vec2(-.5,1.5))+g(vec2(1.5,1.5)))*.25,1.); }`, { t: { value: sum.texture }, px: { value: new THREE.Vector2(1 / W, 1 / H) }, k: { value: 1 } })
  const down = pass(`uniform sampler2D t; uniform vec2 px; vec3 g(float x,float y){ return texture2D(t,u+vec2(x,y)*px).rgb; }
    void main(){ vec3 c=g(0.,0.)*.125+(g(-2.,-2.)+g(2.,-2.)+g(-2.,2.)+g(2.,2.))*.03125+(g(0.,-2.)+g(0.,2.)+g(-2.,0.)+g(2.,0.))*.0625+(g(-1.,-1.)+g(1.,-1.)+g(-1.,1.)+g(1.,1.))*.125; gl_FragColor=vec4(c,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } })
  const up = pass(`uniform sampler2D t,b; uniform vec2 px; uniform float k; vec3 g(float x,float y){ return texture2D(t,u+vec2(x,y)*px).rgb; }
    void main(){ vec3 c=(g(-1.,-1.)+g(1.,-1.)+g(-1.,1.)+g(1.,1.)+2.*(g(0.,-1.)+g(0.,1.)+g(-1.,0.)+g(1.,0.))+4.*g(0.,0.))/16.; gl_FragColor=vec4(texture2D(b,u).rgb+c*k,1.); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0.85 } })
  const finish = pass(`uniform sampler2D t,b; uniform float gain,glow,edge,grain,seed,sat; uniform vec2 res; uniform vec3 tint,lift;
    float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    // Straight up to .78, so an app's own colours stay its own, then a soft shoulder that lets lamps burn out gently.
    vec3 curve(vec3 c){ vec3 x=max(c-.78,0.); return min(c,vec3(.78))+.22*(1.-exp(-x/.34)); }
    void main(){
      vec3 c=texture2D(t,u).rgb+texture2D(b,u).rgb*glow; vec2 q=(u-.5)*vec2(res.x/res.y,1.);
      c*=gain*tint*(1.-edge*smoothstep(.25,1.15,length(q)));
      float l=dot(c,vec3(.2126,.7152,.0722)); c=max(vec3(0.),mix(vec3(l),c,sat));
      c=curve(c+lift);
      c=mix(c*12.92,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,c));
      vec2 p=gl_FragCoord.xy; float n=h(p+seed*61.)+h(p+seed*61.+37.)-1.;
      c+=n*(grain*(1.-.55*l)+.8/255.);
      gl_FragColor=vec4(c,1.);
    }`, { t: { value: sum.texture }, b: { value: bloomUp[0].texture }, gain: { value: 1 }, glow: { value: 0.1 }, edge: { value: 0.1 }, grain: { value: 0.01 }, seed: { value: 0 }, lift: { value: V() }, sat: { value: 1 }, res: { value: new THREE.Vector2(W, H) }, tint: { value: V(1, 1, 1) } })

  const cam = new THREE.PerspectiveCamera(35, W / H, 0.02, 400), eyeCam = new THREE.PerspectiveCamera(), mirCam = new THREE.PerspectiveCamera()
  const lamp = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100)
  for (const c of [eyeCam, mirCam]) c.matrixAutoUpdate = false
  lamp.layers.set(CAST)
  eyeCam.layers.enable(SOLO)
  const sets = {}
  const tmp = V(), right = V(), upv = V(), fwd = V(), q = new THREE.Matrix4()
  const aim = (from, dir, c, r, res) => {
    const len = r * 4
    lamp.left = lamp.bottom = -r; lamp.right = lamp.top = r; lamp.near = 0; lamp.far = len * 2
    lamp.up.set(Math.abs(dir.y) > 0.95 ? 1 : 0, Math.abs(dir.y) > 0.95 ? 0 : 1, 0)
    lamp.position.copy(c).addScaledVector(dir, len)
    lamp.lookAt(c)
    lamp.updateMatrixWorld(true)
    lamp.updateProjectionMatrix()
    return new THREE.Matrix4().multiplyMatrices(lamp.projectionMatrix, lamp.matrixWorldInverse)
  }

  /** Puts a world's lights into the shared values. Lamps are { at, to, w, h, color: Vector3, soft, edge }. */
  function rig(look, s) {
    const l = light
    l.uSky.value.copy(look.sky); l.uHorizon.value.copy(look.horizon); l.uGround.value.copy(look.ground)
    l.uBg0.value.copy(look.back[0]); l.uBg1.value.copy(look.back[1]); l.uBg2.value.copy(look.back[2])
    for (let i = 0; i < 2; i++) { const p = look.pools?.[i]; l.uPoolC.value[i].copy(p ? p.color : V()); if (p) { l.uPoolD.value[i].copy(p.dir).normalize(); l.uPoolS.value.setComponent(i, p.tight) } }
    l.uFog.value.set(look.fog?.[0] ?? 1e5, look.fog?.[1] ?? 2e5, look.fog?.[2] ?? 1)
    l.uSteep.value.set(look.steep?.[0] ?? 1.6, look.steep?.[1] ?? 1.3)
    const boxes = (look.boxes ?? []).slice(0, BOXES)
    l.uBoxes.value = boxes.length
    boxes.forEach((b, i) => {
      const n = tmp.copy(b.to).sub(b.at).normalize(), side = b.up ? b.up : Math.abs(n.y) > 0.98 ? V(0, 0, 1) : V(0, 1, 0)
      right.crossVectors(n, side).normalize(); upv.crossVectors(right, n).normalize()
      l.uBoxC.value[i].copy(b.at); l.uBoxN.value[i].copy(n); l.uBoxU.value[i].copy(right).multiplyScalar(b.w / 2); l.uBoxV.value[i].copy(upv).multiplyScalar(b.h / 2)
      l.uBoxCol.value[i].copy(b.color); l.uBoxE.value[i].set(b.soft ?? 0.12, b.edge ?? 0.75, b.quiet ? 1 : 0)
    })
    // The key light is a disc: every sample comes from another spot on it.
    const d = tmp.copy(look.key.dir).normalize()
    right.crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(); upv.crossVectors(right, d)
    l.uKeyDir.value.copy(d).addScaledVector(right, s.key[0] * look.key.size).addScaledVector(upv, s.key[1] * look.key.size).normalize()
    l.uKeyCol.value.copy(look.key.color)
    l.uDomeDir.value.copy(s.dome)
    const up = s.dome.y
    l.uDomeCol.value.copy(look.horizon).lerp(look.dome ?? look.sky, Math.min(1, up * 1.4)).multiplyScalar(2 * (look.domeGain ?? 1))
    l.uBounce.value.copy(look.bounce ?? look.ground)
    l.uFill.value.copy(look.fill?.color ?? V()); l.uFillDir.value.copy(look.fill?.dir ?? V(0, 1, 0)).normalize()
    l.uSoft.value = look.soft ?? 0.0012
    l.uBias.value = look.bias ?? 0.012
    const g = look.glow?.(s.glow)
    if (g) { l.uGlowP.value.copy(g.at); l.uGlowN.value.copy(g.dir); l.uGlowCol.value.copy(g.color) } else l.uGlowCol.value.set(0, 0, 0)
  }

  /** One sample of one world: its shadows, its mirror, then what the eye sees. */
  function paint({ view, look, scene, mirror: glass, bounds }, s, to) {
    scene.updateMatrixWorld()
    rig(look, s)

    // Two shadow maps: one from the lamp, one from somewhere in the sky.
    light.uPass.value = 1
    light.uMirOn.value = 0
    light.uMirT.value = blank.texture
    light.uMirD.value = blank.depthTexture
    hold(true)
    const c = tmp.copy(bounds.at).clone()
    light.uKeyM.value.copy(aim(null, light.uKeyDir.value, c, bounds.r))
    gl.setRenderTarget(keyMap); gl.clear(true, true, false); gl.render(scene, lamp)
    light.uDomeM.value.copy(aim(null, light.uDomeDir.value, c, bounds.r))
    gl.setRenderTarget(domeMap); gl.clear(true, true, false); gl.render(scene, lamp)

    hold(false)

    // The eye moves over the lens and the picture leans so that whatever is in focus stays put.
    cam.fov = view.fov
    cam.near = view.near ?? 0.02
    cam.far = view.far ?? 400
    cam.updateProjectionMatrix()
    cam.position.copy(view.eye)
    cam.up.copy(view.up ?? V(0, 1, 0))
    cam.lookAt(view.at)
    if (view.roll) cam.rotateZ(view.roll)
    cam.updateMatrixWorld(true)
    const e = cam.matrixWorld.elements
    right.set(e[0], e[1], e[2]); upv.set(e[4], e[5], e[6]); fwd.set(-e[8], -e[9], -e[10])
    const ox = s.lens[0] * (view.lens ?? 0), oy = s.lens[1] * (view.lens ?? 0), focus = Math.max(0.05, view.focus ?? 10)
    eyeCam.matrixWorld.copy(cam.matrixWorld).setPosition(tmp.copy(view.eye).addScaledVector(right, ox).addScaledVector(upv, oy))
    eyeCam.matrixWorldInverse.copy(eyeCam.matrixWorld).invert()
    eyeCam.projectionMatrix.copy(cam.projectionMatrix)
    const p = eyeCam.projectionMatrix.elements
    // `zoom` and `shift` (in half pictures) move the whole picture without turning the eye.
    if (view.zoom) { p[0] *= view.zoom; p[5] *= view.zoom }
    if (view.shift) { p[8] -= view.shift[0]; p[9] -= view.shift[1] }
    p[8] += -(ox * p[0]) / focus + (2 * s.pixel[0]) / W
    p[9] += -(oy * p[5]) / focus + (2 * s.pixel[1]) / H
    eyeCam.projectionMatrixInverse.copy(eyeCam.projectionMatrix).invert()
    eyeCam.near = cam.near; eyeCam.far = cam.far
    light.uEye.value.setFromMatrixPosition(eyeCam.matrixWorld)

    if (glass) {
      const eye = light.uEye.value, h = 2 * (eye.dot(glass.n) - glass.p.dot(glass.n)), m = q
      // The world seen from the other side of the mirror.
      const flip = v => v.clone().addScaledVector(glass.n, -2 * v.dot(glass.n))
      const r2 = flip(right).negate(), u2 = flip(upv), f2 = flip(fwd)
      m.makeBasis(r2, u2, f2.clone().negate()).setPosition(eye.clone().addScaledVector(glass.n, -h))
      mirCam.matrixWorld.copy(m); mirCam.matrixWorldInverse.copy(m).invert()
      mirCam.projectionMatrix.copy(eyeCam.projectionMatrix)
      mirCam.projectionMatrix.elements[8] *= -1
      mirCam.projectionMatrixInverse.copy(mirCam.projectionMatrix).invert()
      light.uMirM.value.multiplyMatrices(mirCam.projectionMatrix, mirCam.matrixWorldInverse)
      light.uMirI.value.copy(light.uMirM.value).invert()
      light.uMirP.value.copy(glass.p); light.uMirN.value.copy(glass.n)
      light.uMirS.value.set(p[0], p[5], 0, glass.high ?? 0.5)
      light.uPass.value = 2
      const was = eye.clone()
      eye.setFromMatrixPosition(mirCam.matrixWorld)
      gl.setRenderTarget(mirror); gl.clear(true, true, false); gl.render(scene, mirCam)
      eye.copy(was)
      light.uMirOn.value = 1
      light.uMirK.value = glass.gain ?? 1
      light.uMirT.value = mirror.texture
      light.uMirD.value = mirror.depthTexture
    }

    light.uPass.value = 0
    sky.uniforms.inv.value.multiplyMatrices(eyeCam.matrixWorld, eyeCam.projectionMatrixInverse)
    sky.uniforms.eye.value.copy(light.uEye.value)
    gl.setRenderTarget(to)
    gl.clear(true, true, false)
    draw(sky, to)
    gl.setRenderTarget(to)
    gl.render(scene, eyeCam)
  }

  function render(world, t, frame, { fps = 60, samples } = {}) {
    const n = samples ?? world.samples ?? 48, set = (sets[n] ??= spread(n)), shutter = (world.shutter ?? 0.5) / fps
    gl.setClearColor(0, 0)
    gl.setRenderTarget(sum)
    gl.clear(true, false, false)
    for (let i = 0; i < n; i++) {
      const s = set[i], at = t + (s.time - 0.5) * shutter, now = world.at(at, s)
      light.uSeed.value = i
      light.uFrame.value = frame % 61
      light.uTime.value = at
      if (now.beyond) { light.uBeyond.value = blank.texture; paint(now.beyond, s, beyond); light.uBeyond.value = beyond.texture }
      paint(now, s, one)
      add.uniforms.k.value = 1 / n
      draw(add, sum)
    }

    const g = world.grade(t)
    bright.uniforms.k.value = g.over ?? 1
    draw(bright, bloom[0])
    for (let i = 1; i < bloom.length; i++) { down.uniforms.t.value = bloom[i - 1].texture; down.uniforms.px.value.set(1 / bloom[i - 1].width, 1 / bloom[i - 1].height); draw(down, bloom[i]) }
    let from = bloom[bloom.length - 1]
    up.uniforms.k.value = g.spread ?? 0.9
    for (let i = bloom.length - 2; i >= 0; i--) { up.uniforms.t.value = from.texture; up.uniforms.b.value = bloom[i].texture; up.uniforms.px.value.set(1 / from.width, 1 / from.height); draw(up, bloomUp[i]); from = bloomUp[i] }
    const f = finish.uniforms
    f.gain.value = g.gain ?? 1; f.glow.value = g.glow ?? 0.08; f.edge.value = g.edge ?? 0.12; f.grain.value = g.grain ?? 0.008; f.lift.value.copy(g.lift ?? ZERO); f.sat.value = g.sat ?? 1
    f.tint.value.copy(g.tint ?? V(1, 1, 1)); f.seed.value = frame % 251
    draw(finish, null)
  }
  return { gl, render, W, H }
}
