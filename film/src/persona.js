import * as THREE from 'three'
import { createPersona as draw } from './her.js'
import { board } from './tex.js'
import { surface } from './shade.js'

const bench = document.querySelector('#bench'), writer = new XMLSerializer()
// The drawing is 1000 units wide with the middle of her head at (440, 310); a margin keeps the soft edges whole.
const VIEW = { x: -160, y: -160, w: 1200, h: 1260 }
export const HEAD_AT = [(440 - VIEW.x) / VIEW.w, 1 - (310 - VIEW.y) / VIEW.h], HEAD_H = 455 / VIEW.h

/** Persona as a texture, drawn again for every frame: the app's own drawing, only sharper. `wide` is the picture's width in pixels. */
export function createPersona(script, wide = 1024) {
  const her = draw(bench, script), svg = her.box.firstChild, b = board(wide, Math.round((wide * VIEW.h) / VIEW.w)), img = new Image()
  let last = null
  return {
    texture: b.texture, her, aspect: VIEW.w / VIEW.h,
    async draw(t) {
      if (last === t) return
      last = t
      her.draw(t, 0, 0, 1)
      const copy = svg.cloneNode(true)
      copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      copy.setAttribute('viewBox', `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`)
      copy.setAttribute('width', b.w)
      copy.setAttribute('height', b.h)
      copy.removeAttribute('style')
      const url = URL.createObjectURL(new Blob([writer.serializeToString(copy)], { type: 'image/svg+xml' }))
      img.src = url
      await img.decode()
      b.brush.clearRect(0, 0, b.w, b.h)
      b.brush.drawImage(img, 0, 0, b.w, b.h)
      b.done()
      URL.revokeObjectURL(url)
    },
  }
}
/** A standing sheet with her on it. `size` is how tall her head is, in units; the group's origin is the middle of her head. */
export function personaSheet(persona, size, { gain = 1, eyes = 3 } = {}) {
  const h = size / HEAD_H, w = h * persona.aspect, g = new THREE.PlaneGeometry(w, h)
  g.translate((0.5 - HEAD_AT[0]) * w, (0.5 - HEAD_AT[1]) * h, 0)
  const uniforms = { uHer: { value: persona.texture }, uGain: { value: gain }, uEyes: { value: eyes }, uShow: { value: 1 }, uDim: { value: 0 }, uFloor: { value: -1e6 }, uHem: { value: 0 }, uGhost: { value: 0 } }
  const mesh = new THREE.Mesh(g, surface({
    uniforms, blend: true, two: true, fragHead: 'uniform sampler2D uHer; uniform float uGain, uEyes, uShow, uDim, uFloor, uHem, uGhost;',
    // Her eyes are lamps: only what is nearly white in the picture shines brighter than the picture.
    skin: 'vec4 p=texture2D(uHer,vUv); float hem=uHem>0.?smoothstep(.07,.07+uHem,vUv.y):1.; s.alpha=p.a*uShow*step(uFloor,vP.y)*hem*(uPass==0?1.-uGhost:1.); p.rgb*=hem; s.flat_=1.; s.fog=0.; float w=smoothstep(.72,.97,min(p.r,min(p.g,p.b))); s.emit=p.rgb*uGain*(1.-uDim)+vec3(1.,.96,.92)*w*uEyes;',
  }))
  return { mesh, uniforms }
}
