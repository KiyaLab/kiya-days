import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { store } from '../store.mjs'
import {
  dayOf,
  iso,
  instant,
  nowAt,
  occurrence,
  validSchedule,
  plan,
  milestone,
  lunarAt,
  lunarDay,
  countdown,
} from '../public/schedule.mjs'
const base = {
  kind: 'anniversary',
  date: '2027-01-01',
  title: 'A day',
  yearly: true,
  time: '09:00',
  advance: 7,
  interval: 2,
  onDay: true,
  to: '',
  locale: 'en',
  enabled: true,
}
const e = {
  ...base,
  zone: 'America/New_York',
  kind: 'deadline',
  yearly: false,
  deadline: '17:00:15',
  alerts: [3600, 600, 0],
}
function setup(t, path = ':memory:') {
  const box = [],
    settings = { ms: Date.parse('2026-12-25T00:00:00Z'), allowed: true, email: 'test@example.invalid' }
  const s = store({
    path,
    clock: () => settings.ms,
    auth: { contact: async () => settings },
    origin: 'https://days.kiyalab.com',
    mailer: {
      send: async (m) => {
        if (settings.failure) throw settings.failure
        box.push(m)
      },
    },
  })
  t.after(() => s.close())
  const tick = async (str) => {
    settings.ms = Date.parse(str)
    await s.tick()
  }
  return { s, settings, tick, box, save: (event = base, who = 'A') => s.set(who, event, settings.email) }
}
test('Calendar conversion, annual leap months and elapsed time', () => {
  assert.equal(iso(lunarDay(2027, 1, 1)), '2027-02-06')
  assert.equal(
    iso(occurrence({ ...base, date: '2026-02-17', lunar: true }, dayOf('2027-01-01'))),
    '2027-02-06',
  )
  assert.equal(lunarAt(dayOf('2025-07-25')).leap, true)
  assert.equal(iso(lunarDay(2025, 6, 1, true)), '2025-07-25')
  assert.equal(lunarDay(2027, 6, 1, true), lunarDay(2027, 6, 1, false))
  for (let i = 1; i <= 12; i++)
    assert.equal(
      lunarDay(2027, i, 30),
      Math.min(lunarDay(2027, i, 1) + 29, lunarDay(i === 12 ? 2028 : 2027, (i % 12) + 1, 1) - 1),
    )
  assert.match(
    milestone({ ...base, kind: 'birthday', date: '2000-01-01' }, dayOf('2027-01-01'), false),
    /Turns 27/,
  )
  assert.match(milestone({ ...base, date: '2026-01-01' }, dayOf('2026-12-30'), false), /Day 365/)
})
test('Deadline uses wall clock, absolute offsets, DST gaps, repeated hours and UTC-12', () => {
  assert.ok(validSchedule(e))
  assert.ok(!validSchedule({ ...e, date: '2027-03-14', deadline: '02:30:00' }))
  assert.equal(instant('2027-11-07', '01:30', e.zone), Date.parse('2027-11-07T05:30Z'))
  assert.equal(instant(e.date, e.deadline, 'Etc/GMT+12'), Date.parse('2027-01-02T05:00:15Z'))
  assert.equal(countdown(e, Date.parse('2027-01-01T21:59:59Z')), '00:00:16')
  assert.deepEqual(
    plan(e, nowAt(Date.parse('2027-01-01T20:00Z'))).map((x) => x.time),
    ['16:00:15', '16:50:15', '17:00:15'],
  )
  for (const f of [
    { alerts: [2, 2] },
    { alerts: [-1] },
    { zone: 'Mars/Base' },
    { alerts: [] },
    { yearly: true },
    { deadline: ['17:00:01'] },
    { alerts: Array.from({ length: 21 }, (_, i) => i) },
  ])
    assert.ok(!validSchedule({ ...e, ...f }))
})
test('Three messages, same date, including seconds and retries, stable delivery history', async (t) => {
  const { s, box, save, tick, settings } = setup(t),
    { id } = save(e)
  await tick('2027-01-01T21:00:14Z')
  assert.equal(box.length, 0)
  await tick('2027-01-01T21:00:15Z')
  await s.tick()
  await tick('2027-01-01T21:50:16Z')
  await s.tick()
  assert.equal(box.length, 2)
  assert.notEqual(box[0].messageId, box[1].messageId)
  assert.match(box[0].text, /17:00:15/)
  settings.failure = { responseCode: 550 }
  await tick('2027-01-01T22:00:17Z')
  const history = s.history('A', { id }).items
  assert.equal(history.length, 3)
  assert.match(history[1].content, /17:00:15/)
  assert.ok(!JSON.stringify(history).includes('#stop='))
  assert.equal(history[0].reason, 'SMTP 550')
  assert.throws(() => s.history('B', { id }))
})
test('Same-day reminders across daylight saving change and no duplicate delivery', async (t) => {
  const { s, box, save, tick } = setup(t)
  save({
    ...base,
    zone: e.zone,
    date: '2027-03-14',
    nodes: [
      { days: 0, time: '02:30' },
      { days: 0, time: '08:01' },
    ],
  })
  await tick('2027-03-14T07:00:00Z')
  await s.tick()
  await tick('2027-03-14T12:01:00Z')
  await s.tick()
  assert.equal(box.length, 2)
})
test('Shared fields, hidden preferences, private memories, one-time access, stale write and revocation', async (t) => {
  const { s, save, settings } = setup(t)
  const { id } = save({ ...e, group: 'Private group', pinned: true })
  const key = s.invite('A', { id }).url.split('#join=')[1]
  const child = s.join('B', { key }, 'Bob').id
  assert.throws(() => s.join('C', { key }, 'Alice'))
  const a = s.list('A')[0],
    b = s.list('B')[0]
  assert.equal(b.enabled, false)
  assert.equal(b.group, '')
  assert.equal(b.pinned, false)
  assert.throws(() => s.invite('B', { id: child }))
  save({ ...b, title: 'Edited', alerts: [100], enabled: true }, 'B')
  assert.equal(s.list('A')[0].title, 'Edited')
  assert.deepEqual(s.list('A')[0].alerts, e.alerts)
  assert.throws(() => save(a), /stale/)
  s.memory('B', { id: child, day: e.date, story: 'private' })
  assert.throws(() => s.journal('A', { id: child }))
  const file = s.subscribe('B', { id: child }).url.split('/').pop()
  s.revoke('A', { id, child })
  await assert.rejects(s.feed(file))
  assert.equal(s.journal('B', { id: child }).items[0].story, 'private')
  assert.equal(s.list('B')[0].enabled, false)
  assert.equal(s.list('A')[0].members, 0)
  const k = s.invite('A', { id }).url.split('#join=')[1]
  settings.ms += 86400002
  assert.throws(() => s.join('C', { key: k }, 'Casey'))
})
test('Calendar and widget feeds are scoped, unguessable, revocable, and escape UTF-8 content', async (t) => {
  const { s, save, settings } = setup(t),
    { id } = save({
      ...e,
      title: '论文,截止;' + '研究'.repeat(20),
      links: { docs: 'https://docs.tsawke.com/secret' },
    })
  save({ ...base, title: 'Other date' })
  const cal = s.subscribe('A', {}),
    wid = s.subscribe('A', { id })
  const file = (x) => x.url.split('/').pop()
  const ics = await s.feed(file(cal))
  assert.match(ics, /DTSTART:20270101T220015Z/)
  assert.ok(ics.includes('论文\\,截止\\;'))
  assert.ok(!/secret|example.invalid/.test(ics))
  assert.ok(ics.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
  const widget = await s.feed(file(wid))
  assert.equal(widget.deadline, Date.parse('2027-01-01T22:00:15Z'))
  assert.ok(!/secret|Other date|example.invalid/.test(JSON.stringify(widget)))
  await assert.rejects(s.feed(file(wid).replace('.json', '.ics')))
  s.subscribe('A', { remove: cal.id })
  await assert.rejects(s.feed(file(cal)))
  settings.allowed = false
  await assert.rejects(s.feed(file(wid)))
})
test('Opening a legacy database preserves both dates and same-day delivery keys', async (t) => {
  const dir = mkdtempSync(join(process.cwd(), '.test-days-')),
    path = join(dir, 'old.sqlite')

  const db = new DatabaseSync(path)
  db.exec(
    'CREATE TABLE dates(id TEXT PRIMARY KEY,owner TEXT,stop TEXT UNIQUE,revision INTEGER,body TEXT);CREATE TABLE deliveries(id TEXT REFERENCES dates(id) ON DELETE CASCADE,day TEXT,status TEXT,attempts INTEGER,updated INTEGER,PRIMARY KEY(id,day));',
  )
  db.prepare('INSERT INTO dates VALUES(?,?,?,?,?)').run('id', 'A', 'stop', 4, JSON.stringify(base))
  db.prepare('INSERT INTO deliveries VALUES(?,?,?,?,?)').run(
    'id',
    '2026-12-25',
    'sent',
    1,
    Date.parse('2026-12-25T01:00Z'),
  )
  db.close()
  const { s, tick, box } = setup(t, path)
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  await tick('2026-12-25T01:00:30Z')
  assert.equal(s.list('A')[0].revision, 4)
  assert.equal(s.history('A', { id: 'id' }).items[0].status, 'sent')
  assert.equal(box.length, 0)
})
test('Adjacent clock times survive the polling boundary and crossing midnight', async (t) => {
  const { save, box, tick, s } = setup(t)
  save({ ...e, deadline: '00:00:01', alerts: [3, 1, 0], zone: 'UTC' })
  await tick('2027-01-01T00:00:02Z')
  await s.tick()
  assert.equal(box.length, 3)
  assert.equal(new Set(box.map((m) => m.messageId)).size, 3)
})
