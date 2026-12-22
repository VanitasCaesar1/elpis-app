// The app's tab bar as a thing: a white capsule off the glass, Persona in her round button beside it. It opens into the place to ask and closes again with one tab more.
import * as THREE from 'three'
import { surface } from './shade.js'
import { CAST } from './engine.js'
import { slab } from './phone.js'
import { createAskBar, BAR } from './askbar.js'
import { stack, X, Y } from './guitar.js'
import { load } from './tex.js'
import { lerp, clamp } from './ease.js'

export const FACE = [X(343), Y(788)]
const cast = m => { m.layers.enable(CAST); return m }
export async function createDock(persona, text, hint) {
  const root = new THREE.Group(), ask = createAskBar(persona, text, { em: 0.19, hint })
  root.position.set(0, Y(788), 0.25)
  root.add(ask.root)
  const [three, room, four, star] = await Promise.all(['dock-3', 'dock-4a', 'dock-4', 'icon-twinkle'].map(n => load(`rec/${n}.png`)))
  const row = { uA: { value: three }, uB: { value: four }, uMix: { value: 0 }, uShow: { value: 1 }, uRoom: { value: 0 }, uOwn: { value: 0 } }
  const tabs = new THREE.Mesh(new THREE.PlaneGeometry(2.88, 0.66), surface({
    uniforms: row, blend: true, fragHead: 'uniform sampler2D uA,uB; uniform float uMix,uShow,uRoom,uOwn;',
    // `uRoom` 1 leaves the new tab's place empty.
    skin: 'vec4 a=texture2D(uA,vUv), b=texture2D(uB,vUv), c=mix(a,b,uMix); c.rgb=mix(c.rgb,vec3(c.a),uRoom*step(abs(vUv.x-.622),.12)*step(abs(vUv.y-.5),.40)); s.alpha=c.a*uShow*smoothstep(.0,.02,.317-abs(vO.y)); vec3 k=c.rgb/max(c.a,.05); s.albedo=k*.95; s.emit=k*mix(.34,.98,uOwn); s.rough=.32; s.coat=1.; s.coatRough=.035;',
  }))
  root.add(tabs)
  const disc = cast(new THREE.Mesh(slab(0.66, 0.66, 0.33, BAR.thick, 0.06, 20), surface({ uniforms: { uOwn: row.uOwn }, fragHead: 'uniform float uOwn;', skin: 's.albedo=vec3(.93,.92,.94); s.emit=mix(s.albedo*.32,vec3(.98),uOwn); s.rough=.32; s.coat=1.; s.coatRough=.035;' })))
  root.add(disc)
  ask.root.remove(ask.her.mesh)
  root.add(ask.her.mesh)
  const icon = stack(star, 0.46, 0.46, { deep: 0.05, layers: 10, side: 0.7, glow: 0.85 })
  root.add(icon.mesh)
  icon.mesh.visible = false
  return {
    root, ask, icon, disc, row,
    /** 0 to 1: how much of its light is its own, for when the light round it goes out and it has to stay as white as the picture on the glass. */
    own(k) { row.uOwn.value = k; ask.u.uGlow.value = lerp(0.32, 1.02, k) },
    /** `open` 0 is the tab bar, 1 the ask bar. `asked`: it closes round four tabs; `landed` 0-1 the new one has dropped into the room left for it, `chosen` 0-1 it is the one that is open. `lift` raises all of it off the glass. */
    pose(open, { asked = false, landed = 0, chosen = 0 } = {}, lift = 0) {
      const z = 0.05 + lift, mid = lerp(X(158), 0, open), wide = lerp(2.88, BAR.w, open)
      ask.u.uWide.value = wide
      ask.root.position.set(mid, 0, z)
      ask.pill.scale.y = lerp(0.66 / BAR.h, 1, open)
      ask.u.uWarm.value = lerp(0.02, 0.32, open)
      tabs.position.set(mid, 0, z + BAR.thick + 0.003)
      row.uShow.value = clamp(1 - open * 3)
      tabs.visible = row.uShow.value > 0.01
      row.uA.value = asked ? room : three
      row.uRoom.value = asked ? 1 - landed : 0
      row.uMix.value = chosen
      // Her button stays where it is and the bar grows over it. She hops from one end to the other, over the words and not through them.
      disc.position.set(FACE[0], 0, z - 0.02 * clamp(open * 8))
      disc.visible = open < 0.9
      const hop = Math.sin(Math.PI * clamp(open))
      ask.her.mesh.position.set(lerp(FACE[0], -BAR.w / 2 + 0.5, open), lerp(0.3, 0.14, open) + 0.62 * hop, z + BAR.thick + 0.012 + 0.5 * hop)
      ask.her.mesh.scale.setScalar(lerp(1.06, 1, open))
      ask.her.uniforms.uRound.value = 1 - clamp((open - 0.9) / 0.1)
      ask.her.uniforms.uSit.value = lerp(0.3, 0.14, open) / lerp(1.06, 1, open)
      const inn = clamp((open - 0.72) / 0.28)
      ask.send.position.z = lerp(BAR.thick - 0.07, BAR.thick, inn)
      ask.send.visible = open > 0.7
      return inn
    },
  }
}
