// Points of light with a small glint, always facing us.
import * as THREE from 'three'
import { surface } from './shade.js'

export function createStars(n, { ink = [1, 0.82, 0.42], ray = 0.5, white = 4, halo = 0.1, tight = 120 } = {}) {
  const g = new THREE.InstancedBufferGeometry(), base = new THREE.PlaneGeometry(2, 2), at = new Float32Array(n * 4), aAt = new THREE.InstancedBufferAttribute(at, 4), glow = new Float32Array(n).fill(1), aGlow = new THREE.InstancedBufferAttribute(glow, 1), tint = new Float32Array(n * 3).fill(1), aTint = new THREE.InstancedBufferAttribute(tint, 3)
  g.index = base.index
  for (const k in base.attributes) g.setAttribute(k, base.attributes[k])
  g.setAttribute('aAt', aAt); g.setAttribute('aGlow', aGlow); g.setAttribute('aTint', aTint)
  for (let i = 0; i < n; i++) tint.set(ink, i * 3)
  g.instanceCount = n
  const mesh = new THREE.Mesh(g, surface({
    blend: true, add: true, two: true, cut: '-1.', vertHead: 'attribute vec4 aAt; attribute float aGlow; attribute vec3 aTint; varying float vG; varying vec3 vT;', move: 'vG=aGlow; vT=aTint;',
    after: 'vP=aAt.xyz+(vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])*position.x+vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])*position.y)*aAt.w;',
    fragHead: 'varying float vG; varying vec3 vT;',
    skin: `vec2 q=vUv*2.-1.; float r=length(q), e=smoothstep(1.,.55,r); float core=exp(-r*r*${tight.toFixed(1)}), halo=exp(-r*r*14.)*${halo.toFixed(3)}; vec2 a=abs(q); float rays=(exp(-a.x*70.)*exp(-a.y*4.5)+exp(-a.y*70.)*exp(-a.x*4.5))*${ray.toFixed(2)}; s.flat_=1.; s.fog=0.; s.emit=(vT*(core*3.+halo+rays)+vec3(1.)*core*${white.toFixed(2)})*vG*e*(uPass==2?.22:1.);`,
  }))
  mesh.frustumCulled = false
  return {
    mesh, at, glow, tint,
    show() { aAt.needsUpdate = true; aGlow.needsUpdate = true; aTint.needsUpdate = true },
    /** Out of focus a point is a disc. Drawn wide and faint here, so the lens smears a cloud and not a handful of dots. */
    blur({ eye, f }, focus, lens) {
      for (let i = 0; i < n; i++) {
        const o = i * 4, d = (at[o] - eye.x) * f.x + (at[o + 1] - eye.y) * f.y + (at[o + 2] - eye.z) * f.z, w = at[o + 3]
        if (d < 0.15) { glow[i] = 0; continue }
        const r = (lens * Math.abs(d - focus)) / focus, w2 = Math.sqrt(w * w + 22 * r * r)
        at[o + 3] = w2; glow[i] *= (w / w2) ** 2
      }
    },
  }
}
