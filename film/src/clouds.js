import * as THREE from 'three'
import { surface } from './shade.js'

/**
 * Long thin clouds on one far sheet, lit from below by whatever is coming up behind the horizon.
 * `across` and `up` are GLSL for where a point is along and above the horizon, in units where the sheet is 130 by 34.
 */
export function createClouds({ across, up, size = 1, dark = ['.13,.012,.105', '.55,.06,.20'], lit = ['.92,.13,.12', '1.9,.74,.22'], seed = 0 }) {
  const u = { uUp: { value: 0 }, uSunX: { value: 0 }, uSunY: { value: 0 } }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(130 * size, 34 * size).translate(0, 17 * size, 0), surface({
    blend: true, add: true, cut: '-1.', two: true, uniforms: u, fragHead: 'uniform float uUp,uSunX,uSunY;',
    skin: `vec2 at=vec2(${across},${up}), k=at*vec2(.034,.17)+vec2(uTime*.012+${seed.toFixed(2)},0.), bend=vec2(fbm(k*1.7+3.1),fbm(k*1.7+9.7))-.5; k+=bend*vec2(.55,.35);
      float n=fbm(k*vec2(1.,1.6)+4.), below=fbm((k+vec2(clamp((uSunX-at.x)*.06,-1.,1.)*.05,-.085))*vec2(1.,1.6)+4.);
      float thick=smoothstep(.43,.74,n)*smoothstep(.2,2.2,at.y)*smoothstep(21.,5.,at.y+abs(at.x)*.10);
      float near=exp(-length((at-vec2(uSunX,uSunY))*vec2(.062,.105))*1.15), edge=clamp((n-below)*6.5,0.,1.);
      vec3 body=mix(vec3(${dark[0]}),vec3(${lit[0]}),near), rim=mix(vec3(${dark[1]}),vec3(${lit[1]}),near);
      s.flat_=1.; s.fog=0.; s.alpha=1.; s.emit=(body*thick*.62+rim*edge*thick*1.15)*uUp;`,
  }))
  mesh.renderOrder = -2
  mesh.frustumCulled = false
  return { mesh, u }
}
