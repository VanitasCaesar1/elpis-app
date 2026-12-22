// Hundreds of phones at once, each with its own screen. Where each one stands is written by the world that uses them.
import * as THREE from 'three'
import { surface } from './shade.js'
import { phoneGeometry, PHONE_SKIN, PHONE_HEAD, phoneUniforms } from './phone.js'
import { cardCanvas } from './screens.js'
import { album } from './tex.js'

export const IDS = ['run', 'reply', 'pots', 'strum', 'plan', 'family', 'tune', 'loosen', 'rescue', 'say', 'chords', 'water', 'twinkle']
const albums = {}
export const pictures = w => (albums[w] ??= (async () => album(await Promise.all(IDS.map(id => cardCanvas(id, w))), w, Math.round((w * 844) / 390)))())

/** `cards`: which picture each phone shows. `on` is a list of how brightly each one shines, to be written and then `show()`n. */
export async function createCrowd(n, cards, { w = 780, screen = '', head = '', uniforms = {}, metal, back } = {}) {
  const pics = await pictures(w), g = new THREE.InstancedBufferGeometry(), base = phoneGeometry(0)
  g.index = base.index
  for (const k in base.attributes) g.setAttribute(k, base.attributes[k])
  const on = new Float32Array(n).fill(1), aOn = new THREE.InstancedBufferAttribute(on, 1)
  const card = new Float32Array(cards), aCard = new THREE.InstancedBufferAttribute(card, 1)
  g.setAttribute('aCard', aCard)
  g.setAttribute('aOn', aOn)
  const u = { ...phoneUniforms({ metal, back, dim: 0 }), uAlbum: { value: pics }, uGain: { value: 1 }, ...uniforms }
  const mesh = new THREE.InstancedMesh(g, surface({
    uniforms: u, vertHead: 'attribute float kind, aCard, aOn; varying float vKind; flat varying float vCard; varying float vOn;', move: 'vKind=kind; vCard=aCard; vOn=aOn;',
    fragHead: `${PHONE_HEAD} uniform sampler2DArray uAlbum; uniform float uGain; flat varying float vCard; varying float vOn; ${head}`,
    skin: PHONE_SKIN(`pic=texture(uAlbum,vec3(u,vCard)).rgb*uGain*vOn; ${screen}`),
  }), n)
  mesh.frustumCulled = false
  return { mesh, on, card, uniforms: u, show() { mesh.instanceMatrix.needsUpdate = true; aOn.needsUpdate = true; aCard.needsUpdate = true } }
}
/** Writes where one phone is: its middle, which way its screen looks (n) and which way is up on it. */
export function stand(mesh, i, px, py, pz, nx, ny, nz, ux, uy, uz, k = 1) {
  // x = up x n, then up again so that all three are square.
  let xx = uy * nz - uz * ny, xy = uz * nx - ux * nz, xz = ux * ny - uy * nx
  const l = Math.hypot(xx, xy, xz) || 1
  xx /= l; xy /= l; xz /= l
  const yx = ny * xz - nz * xy, yy = nz * xx - nx * xz, yz = nx * xy - ny * xx, a = mesh.instanceMatrix.array, o = i * 16
  a[o] = xx * k; a[o + 1] = xy * k; a[o + 2] = xz * k; a[o + 3] = 0
  a[o + 4] = yx * k; a[o + 5] = yy * k; a[o + 6] = yz * k; a[o + 7] = 0
  a[o + 8] = nx * k; a[o + 9] = ny * k; a[o + 10] = nz * k; a[o + 11] = 0
  a[o + 12] = px; a[o + 13] = py; a[o + 14] = pz; a[o + 15] = 1
}
