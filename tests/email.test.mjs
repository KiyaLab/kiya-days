import { test } from 'node:test'
import assert from 'node:assert/strict'
import nodemailer from 'nodemailer'
import { reminder } from '../mail.mjs'
const entry = { id: 'test', locale: 'zh', title: '元旦', stop: 's'.repeat(43) }
const d = { target: '2027-01-01', day: '2026-12-25', before: 7 }
const make = (event = entry, slot = d, sample = false) =>
  reminder(event, slot, 'test@example.invalid', 'https://days.kiyalab.com', { sample })
test('Mail includes both readable formats and embedded inline artwork', async () => {
  const message = make()
  const transport = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  const result = await transport.sendMail({
    ...message,
    from: { name: 'Kiya Days', address: 'test@example.invalid' },
  })
  const wire = result.message.toString()
  for (const type of ['multipart/alternative', 'multipart/related', 'text/plain', 'text/html'])
    assert.ok(wire.includes('Content-Type: ' + type))
  for (const a of message.attachments) {
    assert.ok(wire.includes('Content-ID: <' + a.cid + '>'))
    assert.ok(message.html.includes('src="cid:' + a.cid + '"'))
  }
  assert.equal(wire.match(/Content-Disposition: inline/g)?.length, 3)
  for (const part of [message.html, message.text]) {
    assert.ok(part.includes('2027年1月1日'))
    assert.ok(part.includes('星期五'))
    assert.ok(part.includes('/#stop=' + entry.stop))
  }
  assert.doesNotMatch(message.html, /src="https?:/)
})
test('Single test message has no subscription link', () => {
  const m = make({ ...entry, stop: undefined }, d, true)
  for (const part of [m.text, m.html]) {
    assert.ok(part.includes('仅发送一次'))
    assert.doesNotMatch(part, /#stop=|undefined|暂停/)
  }
})
test('Names are escaped, English singular and on-day cases are distinct', () => {
  const event = { ...entry, title: 'a & <script>alert(1)</script>', locale: 'en' }
  const m = make(event, { ...d, before: 1 })
  assert.doesNotMatch(m.html, /<script>/i)
  assert.match(m.html, /a &amp; &lt;script&gt;/)
  assert.match(m.html, /day left/)
  assert.match(m.html, /Friday/)
  assert.match(make(event, { ...d, before: 0 }).html, /Today/)
  assert.match(make(entry, { ...d, before: 0 }).html, /今天/)
})
