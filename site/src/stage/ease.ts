export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x))
/** How far `x` is from `a` to `b`, 0 to 1. */
export const part = (x: number, a: number, b: number) => clamp((x - a) / (b - a))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const soft = (t: number) => t * t * (3 - 2 * t)
export const out = (t: number) => 1 - (1 - t) ** 3
/** Slow at both ends and quick between, for a long journey. */
export const travel = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)
export const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms))
