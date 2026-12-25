import { randomBytes, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export const token = () => randomBytes(32).toString('base64url')
export const digest = (value) => createHash('sha256').update(value).digest('hex')

// Access keys are random, never user-chosen passwords. Keep only their digests.
// A new key invalidates sessions without changing the owner of any dates.
export function accounts(path) {
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL,
      fingerprint TEXT UNIQUE, revision INTEGER NOT NULL DEFAULT 1
    )`)
  const resolve = db.prepare('SELECT id, name, revision FROM profiles WHERE fingerprint=?')
  const active = db.prepare('SELECT name, revision FROM profiles WHERE id=? AND fingerprint IS NOT NULL')
  return {
    add(name) {
      if (
        typeof name !== 'string' ||
        !name.trim() ||
        name !== name.trim() ||
        name.length > 60 ||
        /[\x00-\x1f\x7f]/.test(name)
      )
        throw Error('Use a name with 1 to 60 visible characters.')
      const key = token()
      db.prepare('INSERT INTO profiles(id, name, fingerprint) VALUES(?,?,?)').run(token(), name, digest(key))
      return key
    },
    change(name, enable) {
      const key = enable ? token() : null
      const r = db
        .prepare('UPDATE profiles SET fingerprint=?, revision=revision+1 WHERE name=?')
        .run(key && digest(key), name)
      if (!r.changes) throw Error('Unknown profile.')
      return key
    },
    list: () =>
      db.prepare('SELECT name, fingerprint IS NOT NULL AS active FROM profiles ORDER BY name').all(),
    login: (key) =>
      typeof key === 'string' && /^[\w-]{43}$/.test(key) ? resolve.get(digest(key)) : undefined,
    current: (id) => active.get(id),
    contact: async (id) => ({ allowed: Boolean(active.get(id)), email: '' }),
    close: () => db.close(),
  }
}
