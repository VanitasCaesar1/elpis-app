import * as THREE from 'three'
import { surface, hex, glsl } from './shade.js'
import { CAST } from './engine.js'
import { slab } from './phone.js'
import { solidLine, flatWords } from './type.js'
import { personaSheet } from './persona.js'
import { board } from './tex.js'

export const BAR = { w: 3.62, h: 0.64, thick: 0.14 }
const cast = m => { m.layers.enable(CAST); return m }

/** The place you speak to Persona, as a white porcelain capsule standing off the glass. Its own middle is 0,0 and its top is z = thick. */
export function createAskBar(persona, text, { em = 0.225, hint = 'Say what you need' } = {}) {
  const root = new THREE.Group(), u = { uWarm: { value: 0.32 }, uWide: { value: BAR.w }, uGlow: { value: 0.32 } }
  const pill = cast(new THREE.Mesh(slab(BAR.w, BAR.h, BAR.h / 2, BAR.thick, 0.06, 28), surface({
    uniforms: u, vertHead: 'uniform float uWide;', move: `p.x+=sign(p.x)*(uWide-${BAR.w.toFixed(3)})*.5;`, fragHead: 'uniform float uWarm, uGlow, uWide;',
    skin: `float x=(vO.x+uWide*.5)/uWide; float e=x/max(uWarm,.001);
      vec3 c=mix(${glsl(hex('#FF9A4A'))},${glsl(hex('#FFB27A'))},smoothstep(0.,.45,e)); c=mix(c,${glsl(hex('#FFC9D6'))},smoothstep(.45,.78,e)); c=mix(c,vec3(.93,.92,.94),smoothstep(.72,1.05,e));
      s.albedo=c; s.emit=c*uGlow; s.rough=.32; s.coat=1.; s.coatRough=.035;`,
  })))
  root.add(pill)
  const her = personaSheet(persona, 0.5, { eyes: 1.2 })
  // Her shoulders stay on the flat of the capsule, inside its rounded edge; her head stands above its rim.
  // `uRound` 1 cuts them to the round button she sits in when the bar is closed; `uSit` is how far her head is above its middle.
  her.uniforms.uRound = { value: 0 }; her.uniforms.uSit = { value: 0.14 }
  Object.assign(her.mesh.material.uniforms, { uRound: her.uniforms.uRound, uSit: her.uniforms.uSit })
  her.mesh.material.fragmentShader = her.mesh.material.fragmentShader.replace('uniform sampler2D uHer;', 'uniform sampler2D uHer; uniform float uRound, uSit;').replace('if(s.alpha<', `{ vec2 q=vO.xy+vec2(${(-BAR.w / 2 + 0.5).toFixed(3)},uSit); float d=box2(q,vec2(${(BAR.w / 2 - 0.055).toFixed(3)},${(BAR.h / 2 - 0.055).toFixed(3)}),${(BAR.h / 2 - 0.055).toFixed(3)}); d=mix(d,length(vO.xy+vec2(0.,uSit))-.318,uRound); s.alpha*=vO.y+uSit>.05?smoothstep(.32,.24,abs(vO.x)):smoothstep(.012,-.012,d); } if(s.alpha<`)
  her.mesh.position.set(-BAR.w / 2 + 0.5, 0.14, BAR.thick + 0.012)
  root.add(her.mesh)
  const ink = surface({ skin: `s.albedo=${glsl(hex('#17131F'))}; s.rough=.5; s.f0=vec3(.02); s.coat=.12; s.coatRough=.1;` })
  const line = solidLine(text, { size: em, face: '540', deep: 0.05, bevel: 0.008, tight: -0.022, align: 'left', material: ink, smooth: 7 })
  const left = -BAR.w / 2 + 0.98
  line.group.position.set(left, -em * 0.34, BAR.thick)
  root.add(line.group)
  const ghost = flatWords(hint, { size: em, weight: 500, ink: '#8a8494', tight: -0.022, px: 160, solo: false })
  ghost.group.position.set(left + 0.012, -0.004, BAR.thick + 0.004)
  root.add(ghost.group)
  const caret = cast(new THREE.Mesh(slab(0.018, em * 1.12, 0.009, 0.045, 0.008, 4), surface({ skin: `s.albedo=${glsl(hex('#F0592E'))}; s.emit=s.albedo*.9; s.rough=.4;` })))
  caret.position.z = BAR.thick
  root.add(caret)
  const arrow = board(256, 256), c = arrow.brush
  c.strokeStyle = '#fff'; c.lineWidth = 27; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(128, 200); c.lineTo(128, 60); c.moveTo(68, 118); c.lineTo(128, 58); c.lineTo(188, 118); c.stroke()
  arrow.done()
  const su = { uArrow: { value: arrow.texture }, uOn: { value: 0 }, uLit: { value: 0 } }
  const send = cast(new THREE.Mesh(slab(0.46, 0.46, 0.23, 0.05, 0.022, 14), surface({ uniforms: su, fragHead: 'uniform sampler2D uArrow; uniform float uOn, uLit;', skin: `float a=vON.z>.5?texture2D(uArrow,vO.xy/.25*.5+.5).a*step(max(abs(vO.x),abs(vO.y)),.125):0.; vec3 b=mix(${glsl(hex('#D6D1DC'))},${glsl(hex('#17131F'))},uOn); b=mix(b,${glsl(hex('#FF6A3D'))},uLit); s.albedo=mix(b,vec3(.95),a); s.emit=s.albedo*(.12+uLit*1.6); s.rough=.3; s.coat=1.; s.coatRough=.04;` })))
  send.position.set(BAR.w / 2 - 0.32, 0, BAR.thick)
  root.add(send)
  const gone = { value: 0 }
  root.traverse(o => { if (o.material) o.material.uniforms.uGone = gone })
  return { root, pill, her, line, ghost, caret, send, u, su, left, em, gone }
}
