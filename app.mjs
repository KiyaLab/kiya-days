import Fastify from 'fastify'
import cookies from '@fastify/cookie'
import { readFile } from 'node:fs/promises'
import { check, store } from './store.mjs'
import { token, digest } from './identity.mjs'
export async function build({ origin, path, auth, mailer, clock = Date.now, testing = false }) {
  const site = new URL(origin)
  const secure = site.protocol === 'https:'
  if (site.origin !== origin || (!secure && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)))
    throw Error('Set DAYS_ORIGIN to an HTTPS origin without a path or trailing slash')
  const app = Fastify({ bodyLimit: 589824, logger: false, trustProxy: secure ? 1 : false })
  await app.register(cookies)
  const data = store({ path, clock, auth, mailer, origin })
  const sessions = new Map()
  const opts = { httpOnly: true, secure, path: '/', sameSite: 'lax' }
  const name = (secure ? '__Host-' : '') + 'kiya-days'
  const clean = setInterval(() => {
    for (const [key, session] of sessions) if (session.expires <= clock()) sessions.delete(key)
  }, 60000)
  app.addHook('onClose', async () => {
    clearInterval(clean)
    data.close()
  })
  app.setErrorHandler((e, req, res) => {
    if (!e.statusCode) console.error('Request failed', e.name)
    res.code(e.statusCode || 503).send({ error: e.reason || 'offline' })
  })
  app.addHook('onRequest', async (req, res) => {
    res.headers({
      'cache-control': 'private, no-store',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'content-security-policy':
        "default-src 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob:; base-uri 'none'; form-action 'self'; connect-src 'self'",
    })
    check(req.headers.host === new URL(origin).host, 400)
    if (req.method === 'POST') {
      check(
        req.headers.origin === origin &&
          req.headers['x-days'] === '1' &&
          req.headers['content-type'] === 'application/json',
        403,
      )
      data.limit('posts:' + req.ip, 120, 60000)
    }
  })
  const assets = {
    'index.html': 'text/html',
    'app.mjs': 'text/javascript',
    'lunar.mjs': 'text/javascript',
    'Lunar-LICENSE.txt': 'text/plain',
    'features.mjs': 'text/javascript',
    'features.css': 'text/css',
    'widget.mjs': 'text/javascript',
    'manifest.webmanifest': 'application/manifest+json',
    'Days.js': 'text/javascript',
    'icon-192.png': 'image/png',
    'icon-512.png': 'image/png',
    'schedule.mjs': 'text/javascript',
    'style.css': 'text/css',
    'days.svg': 'image/svg+xml',
    'scene.svg': 'image/svg+xml',
    'inter.woff2': 'font/woff2',
    'Inter-LICENSE.txt': 'text/plain',
  }
  for (const [file, mime] of Object.entries(assets)) {
    const buf = await readFile(new URL('./public/' + file, import.meta.url))
    app.get(file === 'index.html' ? '/' : '/' + file, (_, res) => res.type(mime).send(buf))
  }
  app.get('/health', async () => ({ ready: true }))
  app.post('/api/login', async (req, res) => {
    data.limit('signin:' + req.ip, 30, 60000)
    const profile = auth.login(req.body?.key)
    check(profile, 401, 'key')
    sessions.delete(digest(req.cookies[name] || ''))
    const cookie = token()
    const lifetime = 7 * 86400
    sessions.set(digest(cookie), { ...profile, expires: clock() + lifetime * 1000 })
    res.setCookie(name, cookie, { ...opts, maxAge: lifetime })
    return { ok: true }
  })
  app.post('/api/logout', async (req, res) => {
    sessions.delete(digest(req.cookies[name] || ''))
    res.clearCookie(name, opts)
    return { ok: true }
  })
  app.post('/api/stop', async (req) => {
    data.stop(req.body?.key)
    return { ok: true }
  })
  async function user(req) {
    const key = digest(req.cookies[name] || ''),
      session = sessions.get(key)
    if (!session || session.expires <= clock()) return null
    const profile = auth.current(session.id)
    if (profile?.revision === session.revision) return { id: session.id, name: profile.name, primary: '' }
    sessions.delete(key)
    return null
  }
  app.get('/api/state', async (req) => {
    const u = await user(req)
    return u
      ? {
          now: clock(),
          name: u.name,
          mailReady: Boolean(mailer),
          primary: u.primary,
          addresses: data.addresses(u.id),
          events: data.list(u.id),
          feeds: data.subscriptions(u.id),
        }
      : { now: clock() }
  })
  app.get('/widget', async (_, res) =>
    res.type('text/html').send(await readFile(new URL('./public/index.html', import.meta.url))),
  )
  app.get('/image/:id', async (req, res) => {
    const u = await user(req)
    check(u, 401, 'login')
    return res.type('image/jpeg').send(data.image(u.id, req.params.id))
  })
  app.get('/read/:file', async (req, res) => {
    data.limit('feed:' + req.ip, 240, 60000)
    const v = await data.feed(req.params.file)
    return typeof v === 'string' ? res.type('text/calendar; charset=utf-8').send(v) : v
  })
  for (const action of [
    'set',
    'remove',
    'request',
    'confirm',
    'forget',
    'history',
    'roster',
    'invite',
    'join',
    'revoke',
    'journal',
    'memory',
    'subscribe',
  ])
    app.post('/api/' + action, async (req) => {
      const u = await user(req)
      check(u, 401, 'login')
      check(req.body && typeof req.body === 'object')
      if (action === 'request' || action === 'confirm') check(mailer, 503, 'mailOff')
      return (
        (await data[action](
          u.id,
          req.body,
          action === 'request' ? req.ip : action === 'join' ? u.name : u.primary,
        )) || { ok: true }
      )
    })
  const tick = () => data.tick().catch((e) => console.error('Scheduler failed', e.name))
  if (!testing && mailer) {
    const timer = setInterval(tick, 5000)
    app.addHook('onReady', async () => {
      void tick()
    })
    app.addHook('onClose', async () => clearInterval(timer))
  }
  return { app, data }
}
