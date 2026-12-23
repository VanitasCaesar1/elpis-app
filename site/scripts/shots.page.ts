// The page shots.ts photographs: one world's phone, or the first page of the app, which asks what you want.
import { WORLDS, type WorldId } from '../src/live/worlds.ts'
import { Phone } from '../src/phone/phone.ts'
import { STATUS } from '../src/phone/status.ts'

const { app, pose } = WORLDS[location.search.slice(1) as WorldId], { body } = document
await document.fonts.load('800 40px Archivo')

if (app) {
  const phone = new Phone(body, app)
  if (pose) phone.pose(pose)
  phone.wake()
  while (!phone.isReady) await new Promise(done => setTimeout(done, 50))
  await new Promise(done => setTimeout(done, 900))
} else {
  const rows = [['Learn guitar', '#DB3421', '#fff'], ['Get stronger', '#FF9DC5', '#4A0A2B'], ['Spend less', '#0E5F43', '#E9FFF0'], ['Cook at home', '#FFD23E', '#2A1D00'], ['Something else', '#2E5BFF', '#fff']]
  const words = 'font:800 47px/92px Archivo;font-stretch:62%;letter-spacing:-.012em'
  body.innerHTML = `<div class="ph" style="width:390px;height:844px;overflow:hidden;background:#fff;color:#17131F">${STATUS}
<p style="position:absolute;left:22px;top:66px;margin:0;${words};font-size:61px;line-height:55px;text-wrap:initial">What do you<br>keep meaning<br>to do?</p>
<div style="position:absolute;top:252px;left:0;right:0">${rows.map(([name, bg, fg], i) => `<p style="margin:0;padding:0 22px;height:${i === 4 ? 224 : 92}px;background:${bg};color:${fg};${words}">${name}</p>`).join('')}</div></div>`
}
body.classList.add('is-ready')
