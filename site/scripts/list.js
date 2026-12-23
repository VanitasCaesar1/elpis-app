// The waitlist as the Worker sees it, in memory and gone when this stops. For the tests and scripts/serve.ts.
import { DatabaseSync } from 'node:sqlite'
import { ADD, TABLE } from '../functions/api/waitlist.js'

export function emptyWaitlist() {
  const db = new DatabaseSync(':memory:')
  db.exec(TABLE)
  return {
    getByName: () => ({ join: async (email, at) => { db.prepare(ADD).run(email, at) } }),
    /** Everyone on it. The real one has no such thing. */
    rows: () => db.prepare('SELECT * FROM waitlist').all().map(row => ({ ...row })),
  }
}
