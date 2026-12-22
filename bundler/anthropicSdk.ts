import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { BundlerPluginFactory } from 'nitro-ui-bundler'

/**
 * Anthropic's SDK has parts for Node, such as an agent's shell and file tools, and lists what to use in their place
 * in a browser. NitroUI's bundler doesn't read that list, so this does. Without it Hermes can't compile the app.
 */
const anthropicSdk: BundlerPluginFactory = () => {
  const lists = new Map<string, Record<string, string>>()
  const INSIDE = /^(.*\/node_modules\/@anthropic-ai\/sdk)\/(.+)$/
  return {
    name: 'anthropic-sdk-browser',
    async resolveId(source, importer) {
      if (!importer || !INSIDE.test(importer) || !source.startsWith('.')) return null
      const [, root, file] = INSIDE.exec(join(dirname(importer), source)) ?? []
      if (!root || !file) return null
      let list = lists.get(root)
      if (!list) lists.set(root, (list = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { browser?: Record<string, string> }).browser ?? {}))
      const other = list[`./${file}`]
      return other ? join(root, other) : null
    },
  }
}

export default anthropicSdk
