import * as THREE from 'three'

let gl
export const setGL = g => { gl = g }
export const theGL = () => gl
const sharp = (t, mips = true) => {
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 16
  t.generateMipmaps = mips
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
  t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}
export async function load(src, mips = true) {
  const img = new Image()
  img.src = src
  await img.decode()
  const t = sharp(new THREE.Texture(img), mips)
  gl.initTexture(t)
  return t
}
/** A canvas that is also a texture. Call `done()` after drawing on it. Its alpha is kept as drawn, so shaders use `rgb` as it is and `a` as cover. */
export function board(w, h, mips = true) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const brush = c.getContext('2d'), t = sharp(new THREE.CanvasTexture(c), mips)
  t.premultiplyAlpha = false
  return { canvas: c, brush, texture: t, w, h, done() { t.needsUpdate = true; return t } }
}
/** Many pictures of one size in one texture, for hundreds of phones at once. */
export async function album(srcs, w, h) {
  const data = new Uint8Array(w * h * 4 * srcs.length), c = document.createElement('canvas')
  c.width = w; c.height = h
  const b = c.getContext('2d', { willReadFrequently: true })
  b.imageSmoothingQuality = 'high'
  for (let i = 0; i < srcs.length; i++) {
    let img = srcs[i]
    if (typeof img === 'string') { img = new Image(); img.src = srcs[i]; await img.decode() }
    b.save(); b.translate(0, h); b.scale(1, -1); b.drawImage(img, 0, 0, w, h); b.restore()
    data.set(b.getImageData(0, 0, w, h).data, i * w * h * 4)
  }
  const t = new THREE.DataArrayTexture(data, w, h, srcs.length)
  t.format = THREE.RGBAFormat
  return sharp(t)
}
