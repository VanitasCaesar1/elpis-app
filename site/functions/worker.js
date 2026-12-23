// What Cloudflare runs: the waitlist answers here, and everything else is a file of the built site.
import { onRequest, onRequestPost } from './api/waitlist.js'

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/waitlist') return env.ASSETS.fetch(request)
    return request.method === 'POST' ? onRequestPost({ request, env }) : onRequest()
  },
}
