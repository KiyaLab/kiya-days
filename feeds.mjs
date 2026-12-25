import { iso, dayOf, nowAt, occurrence, deadlineAt, standardZone } from './public/schedule.mjs'
function widgetData(e, ms) {
  const local = nowAt(ms, e.zone),
    d = occurrence(e, local.day)
  const goal = e.kind === 'deadline' ? deadlineAt(e) : null
  const up = e.countUp && dayOf(e.date) <= local.day
  return {
    title: e.title,
    date: goal || !up ? iso(d) : e.date,
    zone: e.zone || standardZone,
    deadline: goal,
    days: (up ? dayOf(e.date) : d) - local.day,
    locale: e.locale,
  }
}
const escapeText = (s) =>
  s
    .replaceAll('\\', '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/[,;]/g, (v) => '\\' + v)
function fold(s) {
  let n = 0,
    out = ''
  for (const c of s) {
    const b = Buffer.byteLength(c)
    if (n + b > 75) {
      out += '\r\n '
      n = 1
    }
    n += b
    out += c
  }
  return out
}
const dateOnly = (d) => iso(d).replaceAll('-', '')
const utc = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
function calendar(rows, ms) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    'PRODID:-//Kiya Lab//Days//EN',
    'X-WR-CALNAME:Kiya Days',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
  ]
  for (const { id, body, revision } of rows) {
    const e = JSON.parse(body),
      deadline = e.kind === 'deadline'
    let day = occurrence(e, nowAt(ms, e.zone).day - 366)
    for (let k = 0; k < (e.yearly ? 11 : 1); k++) {
      const goal = deadline ? deadlineAt(e) : null
      lines.push(
        'BEGIN:VEVENT',
        'UID:' + id + (e.yearly ? '-' + iso(day) : '') + '@kiya-days.local',
        'SEQUENCE:' + revision,
        'DTSTAMP:' + utc(ms),
        'SUMMARY:' + escapeText(e.title),
        deadline ? 'DTSTART:' + utc(goal) : 'DTSTART;VALUE=DATE:' + dateOnly(day),
        deadline ? 'DURATION:PT1M' : 'DTEND;VALUE=DATE:' + dateOnly(day + 1),
        'TRANSP:TRANSPARENT',
        'END:VEVENT',
      )
      if (!e.yearly || iso(day).startsWith('2199')) break
      day = occurrence(e, day + 1)
    }
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n')
}
export { widgetData, calendar }
