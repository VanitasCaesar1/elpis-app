// Birds, far off and small: next to them everything else gets its size.
import * as THREE from 'three'
import { surface } from './shade.js'
import { rand } from './ease.js'

/** `n` birds in a loose string. Each is two wings that beat from the shoulder, the tips a little late, and now and then it glides. */
export function createBirds(n, { ink = [0.012, 0.006, 0.014], seed = 5 } = {}) {
  const p = [], ix = [], S = 7
  for (const side of [-1, 1]) for (let i = 0; i < S; i++) {
    const a = i / S, b = (i + 1) / S, w = x => 0.34 * (1 - x) ** 0.7 * (0.75 + 0.6 * x) + 0.012, back = x => 0.30 * x * x, k = p.length / 3
    p.push(side * a, 0, back(a) - w(a) * 0.45, side * a, 0, back(a) + w(a) * 0.55, side * b, 0, back(b) - w(b) * 0.45, side * b, 0, back(b) + w(b) * 0.55)
    ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
  }
  { const k = p.length / 3; p.push(0, 0.03, -0.42, -0.075, 0, -0.05, 0.075, 0, -0.05, 0, 0.0, 0.52); ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) } // body and tail
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix)
  g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2))
  const r = rand(seed), beat = new Float32Array(n * 2), all = Array.from({ length: n }, (_, i) => { beat.set([r() * 6.28, 13 + r() * 4], i * 2); return { along: i * 0.9 + (r() - 0.5) * 1.1, side: (i % 2 ? 1 : -1) * i * 0.34 + (r() - 0.5) * 0.9, up: (r() - 0.5) * 1.3, size: 0.82 + 0.36 * r(), sway: r() * 6.28 } })
  g.setAttribute('aBeat', new THREE.InstancedBufferAttribute(beat, 2))
  const mesh = new THREE.InstancedMesh(g, surface({
    two: true, vertHead: 'attribute vec2 aBeat; uniform float uTime;',
    move: `float x=abs(p.x), ph=aBeat.x+uTime*aBeat.y, go=.35+.65*smoothstep(-.5,.4,sin(uTime*.9+aBeat.x*3.)); float a=(.16+.62*sin(ph))*go+.10; float tip=.55*sin(ph-.9)*go;
      p.y+=x*sin(a)+x*x*tip*.6; p.x*=mix(1.,cos(a),.8);`,
    skin: `s.flat_=1.; s.fog=0.; s.emit=vec3(${ink.map(x => x.toFixed(4)).join(',')});`,
  }), n)
  mesh.frustumCulled = false
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), at = new THREE.Vector3(), sc = new THREE.Vector3(), ahead = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3()
  return {
    mesh,
    /** The first bird is at `lead`, flying along `way`; `size` is half a wingspan and the string is as loose as `gap`. */
    show(lead, way, size, gap, t) {
      ahead.copy(way).normalize(); right.set(0, 1, 0).cross(ahead).normalize().negate(); up.crossVectors(right, ahead)
      const basis = new THREE.Matrix4().makeBasis(right, up, ahead.clone().negate())
      q.setFromRotationMatrix(basis)
      all.forEach((b, i) => {
        at.copy(lead).addScaledVector(ahead, -b.along * gap).addScaledVector(right, b.side * gap).addScaledVector(up, (b.up + 0.25 * Math.sin(t * 1.7 + b.sway)) * gap)
        mesh.setMatrixAt(i, m.compose(at, q, sc.setScalar(size * b.size)))
      })
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
