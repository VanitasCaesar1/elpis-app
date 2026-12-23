// The waitlist's database as Cloudflare D1 hands it over, in memory and gone when this stops. For the tests and scripts/serve.ts.
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

export function emptyWaitlist() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../waitlist.sql', import.meta.url), 'utf8'))
  return {
    prepare: sql => ({
      bind: (...values) => ({
        run: async () => {
          db.prepare(sql).run(...values)
          return { success: true }
        },
      }),
    }),
    /** Everyone on it. Not part of D1. */
    rows: () => db.prepare('SELECT * FROM waitlist').all().map(row => ({ ...row })),
  }
}
