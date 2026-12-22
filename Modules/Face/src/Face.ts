import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { FaceView } from './FaceView.nitro'

export { FaceView } from './FaceView.nitro'

/** The native view behind a `ref` on {@link Face}, for `feel`, `look`, `lean` and `pose`. */
export type FaceRef = FaceView

export interface FaceProps extends SharedViewProps {
  /** An expression such as `neutral`, `happy`, `thinking` or `listening`. */
  mood?: string
  /** Holds still, for Reduce Motion. */
  still?: boolean
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    Face: { view: FaceView; props: FaceProps }
  }
}

/** Persona's animated face. */
export const Face = registerView('Face', () => new FaceView(), {
  ...viewPropsSetters,
  mood: (view, mood) => { view.feel(mood ?? 'neutral') },
  still: (view, still) => { view.setStill(still ?? false) },
})
