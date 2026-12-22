// Morning. The phone is a shelf in the sky. She comes up behind it, and her name lands on its edge.
import * as THREE from 'three'
import { hex, surface, glsl } from './shade.js'
import { createPhone, BODY } from './phone.js'
import { createPersona, personaSheet } from './persona.js'
import { solidLine, flatWords } from './type.js'
import { board } from './tex.js'
import { createSea } from './sea.js'
import { DAWN } from './worldG.js'
import { createBirds } from './birds.js'
import { V, BEAT, LENGTH, lerp, part, inOut, out, out5, spring, path, aimed, hang } from './ease.js'

const T = u => u * BEAT
export const H = { from: T(76), wink: T(80.4), end: LENGTH + 1, tall: false }
const TOP = 0.25, EDGE = BODY.w / 2

export async function createH() {
  const scene = new THREE.Scene(), lying = new THREE.Group()
  lying.rotation.x = -Math.PI / 2
  scene.add(lying)
  const pale = board(8, 8)
  pale.brush.fillRect(0, 0, 8, 8); pale.done()
  const phone = createPhone(pale.texture, { glass: 1, dim: 0.4, metal: V(0.84, 0.74, 0.70), eyeless: true })
  phone.gain = 0
  lying.add(phone.mesh)
  const her = createPersona({
    moods: [[0, 'happy']], looks: [[0, 0, -0.5], [H.from + 0.2, 0, 0.1], [H.from + 0.62, 0.85, 0.05], [H.wink - 0.28, 0.1, 0.02]], blinks: [H.from + 0.8, H.wink + 1.3], pushes: [[H.from + 0.02, 0, -4]], bare: true,
  }, 1700)
  const sun = personaSheet(her, 3.0, { eyes: 0.9, gain: 1 })
  sun.mesh.rotation.y = Math.PI / 2
  sun.uniforms.uFloor.value = 0.02
  scene.add(sun.mesh)
  const paint = surface({ skin: `s.albedo=${glsl(hex('#230717'))}; s.rough=.3; s.f0=vec3(.02); s.coat=.42; s.coatRough=.05; s.emit=vec3(1.,.42,.26)*pow(1.-abs(dot(s.N,V)),2.5)*.5;` })
  const name = solidLine('Elpis', { size: 1.72, face: '600', deep: 0.2, bevel: 0.018, tight: -0.05, material: paint, smooth: 14 })
  name.group.rotation.y = Math.PI / 2
  name.group.position.set(EDGE + 0.05, TOP, -0.74)
  scene.add(name.group)
  const tag = flatWords('Say what you need.', { size: 0.44, weight: 620, ink: '#2C0A20', tight: -0.024, align: 'center', px: 260 })
  scene.add(tag.group)
  // So near at first that the phone's edge is a horizon, as it was in the first second; then back and back, until it is a phone in the sky.
  const eye = path({ x: EDGE, y: 0.58, z: 0, az: 90, el: 2.2, d: 8.6, fov: 30, focus: 8.6, lens: 0.05, roll: 0, dx: 0, dy: 0 }, [
    [H.from - 0.05, 0.8, { d: 6.1, focus: 6.1 }, out5],
    [H.from + 0.5, 2.55, { d: 10.6, focus: 10.6, y: 0.4, el: 3.4 }, x => inOut(x ** 0.86)],
  ])
  const birds = createBirds(9, { ink: [0.06, 0.014, 0.03], seed: 12 })
  scene.add(birds.mesh)
  const sea = createSea({ sun: V(-0.977, 0.068, 0.198), sunCol: V(1.08, 0.60, 0.33), high: V(0.30, 0.27, 0.50), low: V(0.17, 0.075, 0.20), band: V(0.92, 0.44, 0.26), zenith: V(0.055, 0.12, 0.44) })
  sea.mesh.rotation.y = Math.PI / 2
  sea.mesh.position.set(-240, 0, 0)
  scene.add(sea.mesh)
  const mirror = { p: V(0, TOP, 0), n: V(0, 1, 0), high: 1.5, gain: 0.9 }
  const at = V(-5.6, 0, 3.5) // she and the name stand in the middle together
  const look = {
    sky: hex('#6f8fe0', 0.8), horizon: hex('#8a5560', 0.55), ground: hex('#ffbfa6', 0.75), dome: hex('#eaf1ff', 0.6), steep: [3.4, 3.0],
    back: [hex('#c98aa0', 0.8), hex('#ffbf8c', 0.9), hex('#5b7fe0', 0.8)], pools: [{ dir: V(-1, 0.05, 0.36), color: hex('#fff0c4', 0.34), tight: 60 }, { dir: V(-1, 0.05, 0.36), color: hex('#ffcf9a', 0.10), tight: 14 }],
    key: { dir: V(0.30, 0.8, 0.62), size: 0.12, color: hex('#fff3e6', 1.5) }, bounce: hex('#ffb79c', 0.4), fill: { dir: V(-1, 0.3, 0.3), color: hex('#ff9d7a', 0.7) },
    boxes: [{ at: V(12, 3.4, 0), to: V(EDGE, 0.3, 0), w: 16, h: 0.9, color: hex('#fff1e2', 2.6), soft: 0.5 }, { at: V(6, 2.6, 8), to: V(EDGE, 0.2, 0), w: 1.6, h: 5, color: hex('#ffffff', 5), soft: 0.2 }],
  }
  return {
    scene, H, parts: { phone: phone.mesh, sun, name: name.group, words: [tag.group], birds: birds.mesh }, samples: 64,
    /** `view`: who looks at the clouds, when it is not the film's own camera. */
    async prepare(t, view) { const x = part(t, H.wink, H.wink + 0.42), e = eye(t); her.her.wink(x > 0 && x < 1 ? Math.sin(Math.PI * x) ** 0.5 : 0); await her.draw(t); sea.draw(t, view ?? aimed(e), view?.fov ?? e.fov) },
    at(t) {
      const e = eye(t), cam = aimed(e)
      sun.mesh.position.set(at.x, lerp(-1.84, H.tall ? 4.5 : 1.62, spring(t, H.from - 0.06, 0.7, 0.16)), H.tall ? 0 : at.z) // in a tall picture she stands over the name, not beside it
      if (H.tall) name.group.position.z = 0
      name.letters.forEach((m, i) => { const at = H.from + 0.33 + i * 0.05, x = part(t, at - 0.27, at), after = Math.max(0, t - at), up = 1 - x * x; m.position.y = 3.7 * up + 0.13 * Math.exp(-after * 10) * Math.abs(Math.sin(after * 19)); m.rotation.x = -0.75 * up; m.visible = x > 0 })
      hang(tag.group, cam, 0, -1.6, 9.46, 0, e.d - 0.4) // the same size in the picture however far we are
      // They come out from behind her head and go up and away to the right.
      const s = t - H.from
      birds.show(V(-9.6 - 0.8 * s, 2.5 + 0.48 * s, 4.7 - 2.75 * s), V(-0.70, 0.10, -0.80), 0.40, 0.68, t)
      tag.words.forEach((w, i) => { const q = out5(part(t, T(78.0) + i * 0.07, T(78.0) + i * 0.07 + 0.6)); w.show = q; w.mesh.position.copy(w.home); w.mesh.position.y -= 0.25 * (1 - q) })
      return { scene, look, mirror, bounds: { at: V(1, 0.6, 0), r: 5 }, view: { ...cam, fov: e.fov, focus: e.d, lens: e.lens, near: 0.03 } }
    },
    grade: t => ({ glow: 0.05, over: 1.05, edge: 0.10, gain: 1 + 0.9 * (1 - out(part(t, H.from - 0.02, H.from + 0.36))), lift: DAWN.clone().multiplyScalar((1 - part(t, H.from - 0.005, H.from + 0.24)) ** 2.4) }),
  }
}
