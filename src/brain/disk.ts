import { MMKV } from 'nitro-mmkv'
import type { Store } from './store'

const mmkv = new MMKV({ id: 'elpis' })

export const disk: Store = { get: (key) => mmkv.getString(key), set: (key, value) => mmkv.set(key, value) }
