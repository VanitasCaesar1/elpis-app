import { board } from './tex.js'
import about from './about.json'

export { about }
const S = 3
/** The clock and the battery every phone wears, drawn onto a picture of a screen. */
export function status(c, ink, k = S) {
  c.save()
  c.scale(k, k)
  c.fillStyle = c.strokeStyle = ink
  c.font = '650 16.5px Archivo'
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  c.fillText('9:41', 68, 35.5)
  const x = 312
  for (let i = 0; i < 4; i++) { c.beginPath(); c.roundRect(x - 26 + i * 5, 35 - (4.5 + i * 2.6), 3.2, 4.5 + i * 2.6, 1); c.fill() }
  c.globalAlpha = 0.45
  c.lineWidth = 1.1
  c.beginPath(); c.roundRect(x + 1.5, 23.6, 24.5, 12, 3.6); c.stroke()
  c.beginPath(); c.roundRect(x + 27.4, 27.6, 1.5, 4, 0.7); c.fill()
  c.globalAlpha = 1
  c.beginPath(); c.roundRect(x + 3.3, 25.4, 18.5, 8.4, 2); c.fill()
  c.restore()
}
const picture = async src => { const i = new Image(); i.src = src; await i.decode(); return i }
/** A finished screen as a texture, with its status bar. */
export async function card(id) {
  const b = board(390 * S, 844 * S)
  b.brush.drawImage(await picture(`cards/${id}.jpg`), 0, 0)
  status(b.brush, about[id].fg)
  return b.done()
}
export async function cardCanvas(id, w) {
  const c = document.createElement('canvas')
  c.width = w; c.height = Math.round((w * 844) / 390)
  const b = c.getContext('2d')
  b.imageSmoothingQuality = 'high'
  b.drawImage(await picture(`cards/${id}.jpg`), 0, 0, c.width, c.height)
  status(b, about[id].fg, w / 390)
  return c
}

/** The first page a new user meets, as the app draws it. */
export function wants() {
  const b = board(390 * S, 844 * S), c = b.brush
  c.scale(S, S)
  c.fillStyle = '#fff'; c.fillRect(0, 0, 390, 844)
  const write = (s, x, y, size, ink) => {
    c.font = `extra-condensed 800 ${size}px Archivo`; c.fillStyle = ink; c.textBaseline = 'alphabetic'
    let at = x
    for (let i = 0; i < s.length; i++) c.fillText(s[i], x + c.measureText(s.slice(0, i)).width - i * size * 0.012, y)
    return at
  }
  ;['What do you', 'keep meaning', 'to do?'].forEach((r, i) => write(r, 22, 116 + i * 55, 61, '#17131F'))
  const rows = [['Learn guitar', '#DB3421', '#fff'], ['Get stronger', '#FF9DC5', '#4A0A2B'], ['Spend less', '#0E5F43', '#E9FFF0'], ['Cook at home', '#FFD23E', '#2A1D00'], ['Something else', '#2E5BFF', '#fff']]
  let y = 252
  rows.forEach(([s, bg, fg], i) => { const h = i === 4 ? 128 : 92; c.fillStyle = bg; c.fillRect(0, y, 390, h + 0.5); write(s, 22, y + 62, 47, fg); y += h })
  c.setTransform(1, 0, 0, 1, 0, 0)
  status(c, '#17131F')
  return b.done()
}
