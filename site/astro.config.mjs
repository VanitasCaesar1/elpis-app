import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://elpis.vestapowered.in',
  // One page and a few small ones: their styles go in the HTML, so nothing waits for a second request.
  build: { inlineStylesheets: 'always', format: 'file' },
  devToolbar: { enabled: false },
  // Scripts stay in files of their own: the Content-Security-Policy in public/_headers refuses inline ones.
  vite: { build: { assetsInlineLimit: 0 } },
})
