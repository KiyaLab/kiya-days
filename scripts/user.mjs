import { accounts } from '../identity.mjs'
import { mkdirSync } from 'node:fs'

process.umask(0o077)
const dir = new URL('../data/', import.meta.url)
mkdirSync(dir, { recursive: true, mode: 0o700 })
const users = accounts(new URL('users.sqlite', dir))
try {
  const [action, name, extra] = process.argv.slice(2)
  if (action === 'list' && !name) {
    for (const user of users.list()) console.log(user.name, user.active ? 'active' : 'disabled')
  } else if (['add', 'rotate', 'disable'].includes(action) && name && !extra) {
    const key = action === 'add' ? users.add(name) : users.change(name, action === 'rotate')
    if (key) {
      console.log('Save this private access key in your password manager. It is shown only once.')
      console.log(key)
    } else console.log('Profile disabled. Dates are preserved.')
  } else throw Error('Usage: npm run user -- add|rotate|disable NAME, or npm run user -- list')
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
} finally {
  users.close()
}
