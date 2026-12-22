// A sea of clouds in morning light, walked through step by step for every pixel. It is far away, so once per frame is enough.
import * as THREE from 'three'
import { theGL } from './tex.js'
import { surface } from './shade.js'
import { rand } from './ease.js'

/** A block of noise that repeats: soft hills in red, and round heads in three sizes in green, blue and alpha. */
function noiseBlock(n = 96) {
  const r = rand(8), out = new Uint8Array(n * n * n * 4), fade = x => x * x * x * (x * (x * 6 - 15) + 10)
  const hills = [4, 8, 16].map(c => { const g = new Float32Array(c * c * c * 3); for (let i = 0; i < c * c * c; i++) { const z = r() * 2 - 1, a = r() * 6.2832, h = Math.sqrt(1 - z * z); g.set([h * Math.cos(a), h * Math.sin(a), z], i * 3) } return { c, g } })
  const heads = [6, 12, 24].map(c => { const g = new Float32Array(c * c * c * 3); for (let i = 0; i < g.length; i++) g[i] = r(); return { c, g } })
  const hill = ({ c, g }, x, y, z) => {
    x *= c; y *= c; z *= c
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = x - X, fy = y - Y, fz = z - Z, u = fade(fx), v = fade(fy), w = fade(fz)
    let s = 0
    for (let k = 0; k < 8; k++) {
      const i = k & 1, j = (k >> 1) & 1, l = k >> 2, o = 3 * ((X + i) % c + c * ((Y + j) % c) + c * c * ((Z + l) % c))
      s += (g[o] * (fx - i) + g[o + 1] * (fy - j) + g[o + 2] * (fz - l)) * (i ? u : 1 - u) * (j ? v : 1 - v) * (l ? w : 1 - w)
    }
    return s
  }
  const head = ({ c, g }, x, y, z) => {
    x *= c; y *= c; z *= c
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z)
    let m = 9
    for (let l = -1; l < 2; l++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const o = 3 * (((X + i + c) % c) + c * ((Y + j + c) % c) + c * c * ((Z + l + c) % c)), dx = X + i + g[o] - x, dy = Y + j + g[o + 1] - y, dz = Z + l + g[o + 2] - z, d = dx * dx + dy * dy + dz * dz
      if (d < m) m = d
    }
    return Math.max(0, 1 - Math.sqrt(m))
  }
  for (let k = 0, o = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, o += 4) {
    const x = i / n, y = j / n, z = k / n
    out[o] = 255 * Math.min(1, Math.max(0, 0.5 + 0.9 * (hill(hills[0], x, y, z) + 0.5 * hill(hills[1], x, y, z) + 0.25 * hill(hills[2], x, y, z))))
    for (let c = 0; c < 3; c++) out[o + 1 + c] = 255 * head(heads[c], x, y, z)
  }
  const t = new THREE.Data3DTexture(out, n, n, n)
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}

const MARCH = /* glsl */`
varying vec2 u; precision highp sampler3D;
uniform sampler3D tN; uniform mat4 uInv; uniform vec3 uEye, uSun, uSunCol, uHigh, uLow, uBand, uZenith, uHaze; uniform float uTime, uJit, uTop;
float crown(vec2 p){ vec4 a=texture(tN,vec3(p/210.,.13)), b=texture(tN,vec3(p/62.+.37,.71)); return uTop+(a.r-.5)*17.+(b.g-.45)*9.; }
float dens(vec3 p, out float under){
  p.x+=uTime*1.1; under=crown(p.xz)-p.y; if(under<-2.2) return 0.;
  vec4 n=texture(tN,p/23.+vec3(0.,-uTime*.006,0.)), m=texture(tN,p/7.3);
  return clamp(under*.30+(n.g*.62+n.b*.30+m.b*.22-.70)*2.3,0.,1.);
}
vec3 sky(vec3 d){
  float y=max(0.,d.y), s=max(0.,dot(d,uSun));
  vec3 c=mix(uBand,uZenith,1.-exp(-y*4.6));
  // thin high ice cloud
  vec2 q=d.xz/(d.y+.10); vec2 b=vec2(texture(tN,vec3(q*.030,.3)).r,texture(tN,vec3(q*.030,.8)).r)-.5; float w=texture(tN,vec3(q*vec2(.035,.012)+b*.10+uTime*.0004,.5)).r*.65+texture(tN,vec3(q*vec2(.11,.030)+b*.25,.2)).r*.35;
  c=mix(c,uSunCol*.42+uHigh*.75,smoothstep(.47,.74,w)*.62*smoothstep(.02,.16,y));
  c+=uSunCol*(.10*pow(s,6.)+.26*pow(s,46.)+.62*pow(s,260.));
  return c;
}
void main(){
  vec4 a=uInv*vec4(u*2.-1.,1.,1.); vec3 d=normalize(a.xyz/a.w-uEye), S=vec3(0.); float T=1., far=0., sum=0.;
  if(d.y<-.0015){
    float t0=(uTop+7.-uEye.y)/d.y, t1=min((uTop-16.-uEye.y)/d.y,1500.), t=t0, under;
    for(int i=0;i<72;i++){
      float dt=max(.42,t*.020); if(i==0) t+=dt*uJit; vec3 p=uEye+d*t; float k=dens(p,under);
      if(k>.004){
        float sh=0., st=.9, un; vec3 q=p; for(int j=0;j<5;j++){ q+=uSun*st; sh+=dens(q,un)*st; st*=1.75; }
        float g=dot(d,uSun), phase=.62+.55*pow(max(0.,g),5.)+.9*pow(max(0.,g),36.);
        vec3 L=uSunCol*(exp(-sh*.55)*.78+.22*exp(-sh*.12))*phase+mix(uLow,uHigh,exp(-max(0.,under)*.16));
        float e=exp(-k*dt*.85), w=T*(1.-e); S+=w*L; far+=w*t; sum+=w; T*=e; if(T<.012) break;
      }
      t+=dt; if(t>t1) break;
    }
    if(sum>0.){ far/=sum; S=mix(S,sky(normalize(vec3(d.x,.012,d.z)))*sum,1.-exp(-pow(far/430.,1.25))); }
  }
  gl_FragColor=vec4(S+sky(d)*T,1.);
}`

/** `sun`: where it stands. The sheet it comes with goes behind everything else in the scene. */
export function createSea({ sun, sunCol, high, low, band, zenith, top = -10, rounds = 4, scale = 0.6 }) {
  const gl = theGL(), W = Math.round(gl.domElement.width * scale), H = Math.round(gl.domElement.height * scale)
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false })
  const u = { tN: { value: noiseBlock() }, uInv: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uSun: { value: sun.clone().normalize() }, uSunCol: { value: sunCol }, uHigh: { value: high }, uLow: { value: low }, uBand: { value: band }, uZenith: { value: zenith }, uHaze: { value: band }, uTime: { value: 0 }, uJit: { value: 0 }, uTop: { value: top } }
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: MARCH, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneFactor, blendAlpha: 1 / rounds })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), stage = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), cam = new THREE.PerspectiveCamera()
  quad.frustumCulled = false
  stage.add(quad)
  const own = { uSea: { value: rt.texture }, uSeaM: { value: new THREE.Matrix4() } }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(900, 520), surface({ two: true, uniforms: own, fragHead: 'uniform sampler2D uSea; uniform mat4 uSeaM;', skin: 'vec4 q=uSeaM*vec4(vP,1.); s.flat_=1.; s.fog=0.; s.emit=texture2D(uSea,clamp(q.xy/q.w*.5+.5,.002,.998)).rgb;' }))
  mesh.frustumCulled = false
  return {
    mesh, u,
    draw(t, { eye, at, roll = 0 }, fov) {
      cam.fov = fov * 1.06; cam.aspect = gl.domElement.width / gl.domElement.height; cam.near = 1; cam.far = 2000
      cam.updateProjectionMatrix()
      cam.position.copy(eye); cam.up.set(0, 1, 0); cam.lookAt(at); if (roll) cam.rotateZ(roll)
      cam.updateMatrixWorld(true)
      own.uSeaM.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
      u.uInv.value.copy(own.uSeaM.value).invert()
      u.uEye.value.copy(eye); u.uTime.value = t
      gl.setRenderTarget(rt); gl.setClearColor(0, 0); gl.clear(true, false, false)
      for (let i = 0; i < rounds; i++) { u.uJit.value = (i + 0.5) / rounds; gl.render(stage, flat) }
    },
  }
}
