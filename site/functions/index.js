// What Cloudflare runs. Apart from worker.js, which the tests and the preview run too, because only Cloudflare has this import.
import { DurableObject } from 'cloudflare:workers'
import { ADD, TABLE } from './api/waitlist.js'

export { default } from './worker.js'

/** Everyone who joined, in a small database that can only be added to from here. */
export class Waitlist extends DurableObject {
  constructor(state, env) {
    super(state, env)
    state.storage.sql.exec(TABLE)
  }

  join(email, at) {
    this.ctx.storage.sql.exec(ADD, email, at)
  }
}
