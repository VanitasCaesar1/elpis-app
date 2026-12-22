import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { View, type ViewRef } from 'nitro-ui-renderer'
import { Loose, type LooseView } from 'app-kit'
import { stage } from '../elpis'
import { advance, lerp, Spring } from '../stage/spring'
import { screen } from '../theme'
import { FILL } from './hooks'

export interface Spot { x: number; y: number; width: number; height: number }

/**
 * A page that pours out of whatever was pressed until it covers the screen. What is on it stays put.
 * `isRound` when it comes out of a ball, and stays a circle until it is bigger than the screen.
 */
export function Flood({ from, colour, isRound = false, children }: { from: Spot | null; colour: string; isRound?: boolean; children?: ReactNode }) {
  const pool = useRef<LooseView>(null)
  const inside = useRef<ViewRef>(null)
  const pour = useMemo(() => {
    const t = new Spring(from && !stage.motion.reduces ? 0 : 1, 0.62)
    const a = from ?? { x: 0, y: 0, width: screen.width, height: screen.height }
    const across = Math.hypot(screen.width, screen.height) * 1.04
    const draw = () => {
      if (isRound) {
        const d = lerp(a.width, across, t.x)
        const x = lerp(a.x + a.width / 2, screen.width / 2, t.x) - d / 2, y = lerp(a.y + a.height / 2, screen.height / 2, t.x) - d / 2
        pool.current?.pose(x, y, d, d, 1, d / 2, 1)
        inside.current?.setTranslation(-x, -y, 0)
        return
      }
      const x = lerp(a.x, 0, t.x), y = lerp(a.y, 0, t.x)
      const width = lerp(a.width, screen.width, t.x), height = lerp(a.height, screen.height, t.x)
      // Round while it travels, square once it is the screen.
      const radius = Math.min(a.height / 2, 60) * (1 - t.x) + 60 * 4 * t.x * (1 - t.x) * 0.5
      pool.current?.pose(x, y, width, height, 1, radius, 1)
      inside.current?.setTranslation(-x, -y, 0)
    }
    const step = (dt: number) => {
      advance([t], dt)
      const isDone = t.rest()
      draw()
      return !isDone
    }
    return { t, draw, step }
  }, [])
  useLayoutEffect(() => {
    pour.draw()
    if (pour.t.x < 1) {
      pour.t.to = 1
      stage.motion.join(pour.step)
    }
    return () => stage.motion.leave(pour.step)
  }, [])
  return (
    <Loose ref={pool} layout={FILL} style={{ background: colour }}>
      <View ref={inside} layout={{ position: 'absolute', left: 0, top: 0, width: screen.width, height: screen.height }}>{children}</View>
    </Loose>
  )
}
