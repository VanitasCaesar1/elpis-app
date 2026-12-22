// Hermes keeps no function source at run time, so what goes into a page is written out as strings here.
// Run with: bun scripts/embed.ts
import { join } from 'node:path'

const root = join(import.meta.dir, '..')
const fonts = join(root, '../../site/public/fonts')
const header = '// Written by scripts/embed.ts. Do not edit.\n'

const source = await Bun.file(join(root, 'src/runtime.page.js')).text()
const minified = new Bun.Transpiler({ loader: 'js', minifyWhitespace: true }).transformSync(source).trim()
if (!minified.startsWith('function elpisRuntime(') || minified.includes('<!--')) throw new Error('runtime cannot be embedded')
const runtime = minified.replace(/<\/script/gi, '<\\/script')
await Bun.write(join(root, 'src/runtime.generated.ts'), `${header}export const RUNTIME = ${JSON.stringify(runtime)}\n`)

const base64 = async (file: string) => Buffer.from(await Bun.file(join(fonts, file)).arrayBuffer()).toString('base64')
await Bun.write(
  join(root, 'src/fonts.generated.ts'),
  `${header}export const ARCHIVO = '${await base64('archivo.woff2')}'\nexport const PLEX = '${await base64('plex.woff2')}'\n`,
)
