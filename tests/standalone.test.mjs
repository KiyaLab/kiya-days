import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accounts } from '../identity.mjs'
import { build } from '../app.mjs'
import { makeMailer } from '../mail.mjs'
const date = {
  kind: 'anniversary',
  date: '2028-01-01',
  title: 'First hike',
  yearly: true,
  time: '09:00',
  advance: 7,
  interval: 2,
  onDay: true,
  to: '',
  locale: 'en',
  enabled: false,
  zone: 'Asia/Shanghai',
}

async function setup(t, mailer = null) {
  const host = '127.0.0.1:4829'
  const origin = 'http://' + host
  const auth = accounts(':memory:')
  let now = Date.parse('2026-12-25T00:00Z')
  const { app } = await build({ origin, auth, path: ':memory:', mailer, testing: true, clock: () => now })
  t.after(async () => {
    await app.close()
    auth.close()
  })
  const get = (url, cookie = '') => app.inject({ url, headers: { host, cookie } })
  const post = (route, payload, cookie = '', headers = {}) =>
    app.inject({
      url: '/api/' + route,
      method: 'POST',
      headers: { host, origin, cookie, 'x-days': '1', 'content-type': 'application/json', ...headers },
      payload,
    })
  async function login(key) {
    const r = await post('login', { key })
    assert.equal(r.statusCode, 200)
    return r.headers['set-cookie'].split(';')[0]
  }
  const state = async (cookie) => (await get('/api/state', cookie)).json()
  return {
    get,
    post,
    state,
    login,
    auth,
    expire: () => {
      now += 7 * 86400000
    },
  }
}
test('Only local profiles can save dates and sessions follow key rotation, logout and expiry', async (t) => {
  const { auth, get, post, state, login, expire } = await setup(t)
  const key = auth.add('Alex')
  assert.equal((await post('set', date)).statusCode, 401)
  assert.equal((await post('login', { key }, '', { origin: 'https://example.org' })).statusCode, 403)
  for (const url of ['/data/users.sqlite', '/.env', '/server.mjs'])
    assert.equal((await get(url)).statusCode, 404)
  const first = await login(key)
  assert.equal((await state(first)).mailReady, false)
  assert.equal((await post('request', { email: 'alex@example.invalid' }, first)).statusCode, 503)
  assert.equal((await post('set', { ...date, enabled: true }, first)).statusCode, 400)
  assert.equal((await post('set', date, first)).statusCode, 200)
  const next = auth.change('Alex', true)
  assert.equal((await state(first)).name, undefined)
  assert.equal((await post('login', { key })).statusCode, 401)
  const second = await login(next)
  assert.equal((await state(second)).events[0].title, date.title)
  await post('logout', {}, second)
  assert.equal((await state(second)).name, undefined)
  const third = await login(next)
  expire()
  assert.equal((await state(third)).name, undefined)
  const last = await login(next)
  auth.change('Alex', false)
  assert.equal((await state(last)).name, undefined)
  assert.equal((await post('login', { key: next })).statusCode, 401)
})

test('Inviting another profile shares only the selected date until access is revoked', async (t) => {
  const { auth, login, state, post } = await setup(t)
  const a = await login(auth.add('Alex')),
    b = await login(auth.add('Sam'))
  const { id } = (await post('set', date, a)).json()
  await post('set', { ...date, title: 'Personal' }, a)
  assert.equal((await state(b)).events.length, 0)
  const { url } = (await post('invite', { id }, a)).json()
  const key = url.split('#join=')[1]
  const child = (await post('join', { key }, b)).json().id
  assert.ok(child)
  assert.deepEqual(
    (await state(b)).events.map((e) => e.title),
    [date.title],
  )
  assert.equal((await post('revoke', { id, child }, a)).statusCode, 200)
  assert.equal((await state(b)).events.length, 0)
  assert.equal((await state(a)).events.length, 2)
})

test('Only the profile that verifies an address can use it for delivery', async (t) => {
  assert.equal(makeMailer({}), null)
  assert.throws(() => makeMailer({ SMTP_USER: 'test' }))
  const box = []
  const { auth, login, state, post } = await setup(t, { send: async (message) => box.push(message) })
  const a = await login(auth.add('Alex')),
    b = await login(auth.add('Sam'))
  const email = 'alex@example.invalid'
  const event = { ...date, enabled: true, to: email }
  assert.equal((await post('set', event, a)).statusCode, 400)
  assert.equal((await post('request', { email }, a)).statusCode, 200)
  assert.equal(box.length, 1)
  const code = box[0].text.match(/\d{6}/)[0]
  assert.equal((await post('confirm', { email, code }, a)).statusCode, 200)
  assert.deepEqual((await state(a)).addresses, [email])
  assert.equal((await post('set', event, a)).statusCode, 200)
  assert.equal((await post('set', event, b)).statusCode, 400)
})
