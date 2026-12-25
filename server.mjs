import { mkdirSync } from 'node:fs'
import { build } from './app.mjs'
import { accounts } from './identity.mjs'
import { makeMailer } from './mail.mjs'

process.umask(0o077)
const port = Number(process.env.PORT || 4829)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT')
const origin = process.env.DAYS_ORIGIN || 'http://127.0.0.1:' + port
const dir = new URL('./data/', import.meta.url)
mkdirSync(dir, { recursive: true, mode: 0o700 })
const auth = accounts(new URL('users.sqlite', dir))
const mailer = makeMailer(process.env)
const { app } = await build({ origin, auth, mailer, path: new URL('days.sqlite', dir) })
app.addHook('onClose', async () => auth.close())
await app.listen({ host: '127.0.0.1', port })
console.log('Kiya Days is ready at', origin)
if (!auth.list().length)
  console.log('Create your first profile in another terminal with npm run user -- add Alex')
if (!mailer) console.log('Email delivery is off. See .env.example to enable it.')
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, async () => app.close())
