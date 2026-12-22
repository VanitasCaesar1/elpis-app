import { Application, renderRoot, ViewController, Window } from 'nitro-ui-renderer'
import { Kit } from 'app-kit'
import { ARCHIVO, installFonts, warmUp } from 'app-page'
import { App } from './App'
import { brain, stage } from './elpis'
import { fitTo, paint, STAGE } from './theme'

Application.registerRoot(scene => {
  const controller = new ViewController()
  controller.view.setBackgroundColor(paint(STAGE))
  const window = new Window(scene, controller)
  // Sizes and type come first: nothing may be drawn before either is known.
  fitTo(window.screen.size)
  Kit.installFont(ARCHIVO)
  Kit.letSoundPlay()
  installFonts()
  // Nothing waits to be saved once the app is out of sight.
  scene.addOnActivationStateChangedListener(state => {
    if (state !== 'foreground-active') brain.flush()
    if (state !== 'foreground-inactive') stage.setAway(state !== 'foreground-active')
  })
  window.addOnClosedListener(renderRoot(<App />, controller, scene))
  setTimeout(warmUp, 700)
  setTimeout(() => stage.warmKeyboard(), 1500)
  if (process.env.NITRO_PUBLIC_ELPIS_DEMO === 'bench') (require('./demo/bench') as typeof import('./demo/bench')).bench()
  return window
})
