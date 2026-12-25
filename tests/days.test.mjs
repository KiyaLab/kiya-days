import { test } from 'node:test'
import assert from 'node:assert/strict'
import { store } from '../store.mjs'
import { dayOf, iso, occurrence, plan, nowAt, validSchedule } from '../public/schedule.mjs'
const base = {
  kind: 'anniversary',
  date: '2027-01-01',
  title: 'Anniversary',
  yearly: true,
  time: '09:00',
  advance: 7,
  interval: 2,
  onDay: true,
  to: '',
  locale: 'zh',
  enabled: true,
}
const time = (s) => Date.parse(s + '+08:00')
function lab(t) {
  const mail = [],
    settings = { ms: time('2026-12-25T08:58'), allowed: true, email: 'a@example.invalid' }
  const service = store({
    path: ':memory:',
    clock: () => settings.ms,
    origin: 'https://days.kiyalab.com',
    auth: { contact: async () => settings },
    mailer: {
      send: async (msg) => {
        if (settings.error) throw settings.error
        mail.push(msg)
      },
    },
  })
  t.after(() => service.close())
  const send = async (s) => {
    settings.ms = time(s)
    await service.tick()
  }
  return { mail, settings, service, send, save: (e = base) => service.set('alex', e, settings.email) }
}
test('Beijing dates, year boundaries and Feb 29', () => {
  assert.equal(iso(nowAt(Date.parse('2026-12-31T16:00Z')).day), '2027-01-01')
  const e = { ...base, date: '2000-02-29' }
  assert.equal(iso(occurrence(e, dayOf('2027-01-01'))), '2027-02-28')
  assert.equal(iso(occurrence(e, dayOf('2027-03-01'))), '2028-02-29')
  assert.equal(iso(occurrence({ ...e, yearly: false }, dayOf('2027-03-01'))), '2000-02-29')
  assert.equal(validSchedule({ ...e, date: '2027-02-29' }), false)
  for (const v of [
    { time: '24:00' },
    { interval: -1 },
    { advance: 366 },
    { advance: 0, onDay: false },
    { yearly: 1 },
  ])
    assert.ok(!validSchedule({ ...e, ...v }))
})
test('Preview agrees with repeated sends and skips earlier times', async (t) => {
  const { mail, send, settings, save } = lab(t)
  save()
  const expected = ['2026-12-25', '2026-12-27', '2026-12-29', '2026-12-31', '2027-01-01']
  assert.deepEqual(
    plan(base, nowAt(settings.ms)).map((x) => x.day),
    expected,
  )
  assert.equal(
    plan({ ...base, interval: 0, onDay: false }, nowAt(time('2026-12-25T09:01')))[0].day,
    '2027-12-25',
  )
  assert.equal(
    plan({ ...base, yearly: false, interval: 0, onDay: false }, nowAt(time('2026-12-25T09:01'))).length,
    0,
  )
  for (let i = 0; i < 9; i++) {
    const d = iso(dayOf(expected[0]) + i)
    const before = mail.length
    await send(d + 'T08:59')
    assert.equal(mail.length, before)
    await Promise.all([send(d + 'T09:00'), send(d + 'T09:00')])
    await send(d + 'T12:00')
  }
  assert.deepEqual(
    mail.map((m) => m.messageId.match(/(\d{4}-\d\d-\d\d)@days\.kiyalab\.com>/)[1]),
    expected,
  )
  assert.match(mail.at(-1).subject, /今天/)
})
test('Email opt out, pause, no backfill, recheck eligibility and no duplicates after edits', async (t) => {
  const { service, mail, send, settings, save } = lab(t)
  save()
  await send('2026-12-25T09:02')
  service.stop(mail[0].text.split('#stop=')[1])
  const e = service.list('alex')[0]
  assert.equal(e.enabled, false)
  await send('2026-12-27T09:02')
  save({ ...e, enabled: true })
  await service.tick()
  assert.equal(mail.length, 1)
  settings.allowed = false
  await send('2026-12-29T09:01')
  assert.equal(mail.length, 1)
  settings.allowed = true
  settings.email = 'changed@example.invalid'
  await send('2026-12-31T09:01')
  assert.equal(mail.at(-1).to, settings.email)
  save({ ...service.list('alex')[0], time: '10:00' })
  await send('2026-12-31T10:00')
  assert.equal(mail.length, 2)
  service.remove('alex', service.list('alex')[0])
  await send('2027-01-01T10:00')
  assert.equal(mail.length, 2)
})
test('Retries are bounded and ambiguous delivery is not automatically replayed', async (t) => {
  const { service, mail, send, settings, save } = lab(t)
  save()
  settings.error = { responseCode: 450 }
  await send('2026-12-25T09:00')
  assert.equal(service.list('alex')[0].last.status, 'retry')
  settings.error = null
  await send('2026-12-25T09:02')
  assert.equal(mail.length, 0)
  await send('2026-12-25T09:05')
  assert.equal(mail.length, 1)
  settings.error = new Error('Disconnected after DATA')
  await send('2026-12-27T09:01')
  settings.error = null
  await send('2026-12-27T11:05')
  assert.equal(mail.length, 1)
  assert.equal(service.list('alex')[0].last.status, 'unknown')
})
test('Cross-account writes, spoofed recipients, stale updates, OTP limits and expiry', async (t) => {
  const { service, mail, send, settings, save } = lab(t)
  const email = 'new@example.invalid'
  assert.throws(() => save({ ...base, to: email }), /mailbox/)
  await service.request('alex', { email }, 'localhost')
  const code = mail[0].text.match(/\d{6}/)[0]
  await assert.rejects(service.request('alex', { email }, 'localhost'), /limit/)
  assert.throws(() => service.confirm('other', { email, code }), /expired/)
  for (let i = 0; i < 5; i++) assert.throws(() => service.confirm('alex', { email, code: '000000' }), /code/)
  assert.throws(() => service.confirm('alex', { email, code }), /expired/)
  settings.ms += 60001
  await service.request('alex', { email }, 'localhost')
  settings.ms += 600001
  assert.throws(() => service.confirm('alex', { email, code: mail[1].text.match(/\d{6}/)[0] }), /expired/)
  await service.request('alex', { email }, 'localhost')
  service.confirm('alex', { email, code: mail[2].text.match(/\d{6}/)[0] })
  save({ ...base, to: email })
  const e = service.list('alex')[0]
  assert.throws(() => service.remove('other', e), /stale/)
  assert.throws(() => service.set('other', e, email), /mailbox|stale/)
  assert.throws(() => service.forget('alex', { email }), /used/)
  save(e)
  assert.throws(() => save(e), /stale/)
  assert.deepEqual(service.list('other'), [])
  await send('2026-12-27T09:00')
  assert.equal(mail.at(-1).to, email)
})
