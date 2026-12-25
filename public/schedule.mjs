const unit = 86400000,
  standardZone = 'Asia/Shanghai'
const iso = (day) => new Date(day * unit).toISOString().slice(0, 10)
const dayOf = (date) => Date.parse(date + 'T00:00:00Z') / unit
const validDate = (date) =>
  typeof date === 'string' &&
  /^(19|20|21)\d\d-\d\d-\d\d$/.test(date) &&
  Number.isFinite(dayOf(date)) &&
  iso(dayOf(date)) === date
const hm = /^(?:[01]\d|2[0-3]):[0-5]\d$/,
  hms = /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/
const formats = new Map(),
  wallCache = new Map()
function formatter(zone) {
  if (!formats.has(zone)) {
    if (
      typeof zone !== 'string' ||
      zone.length > 65 ||
      !/^(UTC|GMT|(?:[A-Za-z_+-]+\/)+[A-Za-z0-9_+-]+)$/.test(zone)
    )
      throw Error('Invalid zone')
    formats.set(
      zone,
      new Intl.DateTimeFormat('sv-SE', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      }),
    )
  }
  return formats.get(zone)
}
function validZone(zone) {
  try {
    formatter(zone)
    return true
  } catch {
    return false
  }
}
function nowAt(ms = Date.now(), zone = standardZone) {
  const f = formatter(zone).formatToParts(ms)
  const p = Object.fromEntries(f.map((v) => [v.type, v.value]))
  const date = p.year + '-' + p.month + '-' + p.day,
    time = p.hour + ':' + p.minute
  return { ms, day: dayOf(date), time, stamp: date + 'T' + time, seconds: p.second, zone }
}
// Test offsets from both sides of a transition. Reject gaps and select the first repeated time.
function instant(date, time, zone = standardZone) {
  if (!validDate(date) || !validZone(zone) || typeof time !== 'string' || !(hm.test(time) || hms.test(time)))
    return NaN
  const stamp = date + 'T' + time + (time.length === 5 ? ':00' : ''),
    key = stamp + zone
  if (wallCache.has(key)) return wallCache.get(key)
  const wall = Date.parse(stamp + 'Z'),
    matches = []
  for (const t of [wall - unit, wall + unit]) {
    const p = nowAt(t, zone)
    const guess = wall + t - Date.parse(p.stamp + ':' + p.seconds + 'Z'),
      v = nowAt(guess, zone)
    if (v.stamp + ':' + v.seconds === stamp) matches.push(guess)
  }
  const result = matches.length ? Math.min(...matches) : NaN
  if (wallCache.size > 25000) wallCache.clear()
  wallCache.set(key, result)
  return result
}
import lunarRows from './lunar.mjs'
const years = new Map()
function monthsOf(year) {
  if (!years.has(year)) {
    const [start, ...sizes] = lunarRows[year - 1899]
    let first = dayOf(start),
      month = 0
    years.set(
      year,
      sizes.map((value) => {
        const leap = value < 0,
          size = Math.abs(value)
        if (!leap) month++
        const info = { first, month, leap, size, year }
        first += size
        return info
      }),
    )
  }
  return years.get(year)
}
function lunarAt(day) {
  let y = +iso(day).slice(0, 4)
  if (monthsOf(y)[0].first > day) y--
  const p = monthsOf(y).findLast((m) => m.first <= day)
  return { year: y, month: p.month, day: day - p.first + 1, leap: p.leap }
}
function lunarDay(year, month, day, leap = false) {
  const list = monthsOf(year),
    m = list.find((v) => v.month === month && v.leap === leap) || list.find((v) => v.month === month)
  return m ? m.first + Math.min(day, m.size) - 1 : NaN
}
function lunarText(day, zh) {
  const p = lunarAt(day)
  const a = '一二三四五六七八九十'
  const text =
    p.day === 30
      ? '三十'
      : p.day === 20
        ? '二十'
        : ['初', '十', '廿'][Math.floor((p.day - 1) / 10)] + a[(p.day - 1) % 10]
  return zh
    ? `农历${p.year}年${p.leap ? '闰' : ''}${'正二三四五六七八九十冬腊'[p.month - 1]}月${text}`
    : `Lunar ${p.year} / ${p.leap ? 'Leap ' : ''}${p.month} / ${p.day}`
}
function occurrence(e, day) {
  const base = dayOf(e.date)
  if (!e.yearly || base >= day) return base
  if (e.lunar) {
    const p = lunarAt(base),
      y = lunarAt(day).year
    const at = (yr) => lunarDay(yr, p.month, p.day, p.leap)
    return at(y) < day ? at(y + 1) : at(y)
  }
  const at = (year) => {
    const d = year + e.date.slice(4),
      n = dayOf(d)
    return iso(n) === d ? n : n - 1
  }
  const year = +iso(day).slice(0, 4),
    n = at(year)
  return n < day ? at(year + 1) : n
}
function offsets(e) {
  const values = []
  for (let n = e.advance; n > 0; n -= e.interval || 366) values.push(n)
  if (e.onDay) values.push(0)
  return values
}
const deadlineAt = (e) => instant(e.date, e.deadline, e.zone)
function validSchedule(e) {
  if (
    !validDate(e.date) ||
    !validZone(e.zone ?? standardZone) ||
    !['yearly', 'enabled', 'onDay'].every((k) => typeof e[k] === 'boolean')
  )
    return false
  if (e.kind === 'deadline') {
    return (
      !e.yearly &&
      !e.lunar &&
      typeof e.deadline === 'string' &&
      hms.test(e.deadline) &&
      Number.isFinite(deadlineAt(e)) &&
      Array.isArray(e.alerts) &&
      e.alerts.length <= 20 &&
      (!e.enabled || e.alerts.length > 0) &&
      new Set(e.alerts).size === e.alerts.length &&
      e.alerts.every((x) => Number.isInteger(x) && x >= 0 && x <= 366 * 86400)
    )
  }
  if (typeof e.time !== 'string' || !hm.test(e.time)) return false
  if (e.nodes != null)
    return (
      Array.isArray(e.nodes) &&
      e.nodes.length <= 20 &&
      (!e.enabled || !!e.nodes.length) &&
      e.nodes.every(
        (x) =>
          x &&
          Number.isInteger(x.days) &&
          x.days >= 0 &&
          x.days <= 365 &&
          typeof x.time === 'string' &&
          hm.test(x.time),
      ) &&
      new Set(e.nodes.map((x) => x.days + '/' + x.time)).size === e.nodes.length
    )
  return (
    Number.isInteger(e.advance) &&
    e.advance >= 0 &&
    e.advance <= 365 &&
    Number.isInteger(e.interval) &&
    e.interval >= 0 &&
    e.interval <= 365 &&
    (!e.enabled || !!e.advance || e.onDay)
  )
}
function slots(e, target, todayOnly = null) {
  const result = [],
    zone = e.zone || standardZone,
    deadline = e.kind === 'deadline'
  if (deadline) {
    const goal = deadlineAt(e)
    for (const gap of e.alerts) {
      const at = goal - gap * 1000
      const p = nowAt(at, zone)
      result.push({
        at,
        goal,
        gap,
        day: iso(p.day),
        time: p.time + ':' + p.seconds,
        target: e.date,
        before: target - p.day,
        key: 't' + at,
      })
    }
  } else {
    const nodes = e.nodes || offsets(e).map((days) => ({ days, time: e.time }))
    for (const n of nodes) {
      const day = target - n.days
      if (todayOnly !== null && todayOnly !== day) continue
      const date = iso(day)
      let at = instant(date, n.time, zone)
      // On a skipped clock hour use the first valid minute on that date.
      if (!Number.isFinite(at) && validDate(date)) {
        for (let k = 1; k <= 180; k++) {
          const local = new Date(Date.parse(date + 'T' + n.time + 'Z') + k * 60000).toISOString()
          if (local.slice(0, 10) !== date) break
          at = instant(date, local.slice(11, 16), zone)
          if (Number.isFinite(at)) break
        }
      }
      if (Number.isFinite(at))
        result.push({
          at,
          day: date,
          time: nowAt(at, zone).time,
          target: iso(target),
          before: n.days,
          key: e.nodes ? 't' + at : date,
        })
    }
  }
  return result.sort((a, b) => a.at - b.at)
}
function plan(e, now, limit = 5, excludeDay = null) {
  if (!e.enabled || !validSchedule(e)) return []
  const local = nowAt(now.ms, e.zone),
    floor = e.kind === 'deadline' ? 1000 : 60000
  let target = occurrence(e, local.day)
  const out = []
  for (let i = 0; i < 2; i++) {
    for (const node of slots(e, target)) {
      if (
        node.at < Math.floor(now.ms / floor) * floor ||
        node.at < (e.startAt || 0) ||
        (!e.nodes && e.kind !== 'deadline' && dayOf(node.day) === excludeDay)
      )
        continue
      if (!out.some((d) => d.at === node.at)) out.push(node)
      if (out.length >= limit) return out
    }
    if (!e.yearly || out.length) break
    target = occurrence(e, target + 1)
  }
  return out
}
function dueSlots(e, now) {
  if (!e.enabled || !validSchedule(e)) return []
  const local = nowAt(now.ms, e.zone),
    goal = occurrence(e, local.day)
  if (e.kind === 'deadline' && now.ms > deadlineAt(e) + 60000) return []
  const candidates = slots(e, goal, local.day)
  if (e.yearly && goal - local.day < 14) candidates.push(...slots(e, occurrence(e, goal + 1), local.day))
  // After downtime send only the most recent eligible slot, never a burst of stale mail.
  const list = candidates
    .filter(
      (s) =>
        s.at <= now.ms &&
        (s.day === iso(local.day) || (e.kind === 'deadline' && now.ms - s.at < 60000)) &&
        (e.startAt != null ? s.at >= e.startAt : !e.start || e.start <= s.day + 'T' + s.time) &&
        (e.kind !== 'deadline' ||
          (now.ms - s.at < 3600000 && (!s.gap || now.ms < s.goal || now.ms - s.at < 10000))),
    )
    .sort((a, b) => b.at - a.at)
  // Preserve distinct reminders in a single poll, including across midnight.
  return list.filter((s, i) => i === 0 || now.ms - s.at < 10000).reverse()
}
function due(e, now) {
  return dueSlots(e, now).at(-1)
}
function countdown(e, ms, zh = false) {
  const n = deadlineAt(e) - ms,
    v = Math.ceil(Math.abs(n) / 1000)
  const hours = Math.floor(v / 3600) % 24,
    mins = Math.floor(v / 60) % 60
  const clock = [hours, mins, v % 60].map((x) => String(x).padStart(2, '0')).join(':')
  return (
    (n < 0 ? (zh ? '已截止 ' : 'Past due ') : '') +
    (v >= 86400 ? Math.floor(v / 86400) + (zh ? ' 天 ' : 'd ') : '') +
    clock
  )
}
function milestone(e, day, zh) {
  const base = dayOf(e.date),
    n = day - base
  if (n < 0) return ''
  const target = occurrence(e, day)
  const years = e.lunar
    ? lunarAt(target).year - lunarAt(base).year
    : +iso(target).slice(0, 4) - Number(e.date.slice(0, 4))
  const mark =
    e.yearly && years > 0
      ? e.kind === 'birthday'
        ? zh
          ? `满 ${years} 岁`
          : `Turns ${years}`
        : zh
          ? `${years} 周年`
          : `Year ${years}`
      : ''
  const next =
    [100, 365, 500, 1000, 2000, 3000, 5000, 10000].find((x) => x >= n) || Math.ceil(n / 1000) * 1000
  return [
    mark,
    zh ? `已过 ${n} 天` : `${n} days since`,
    zh ? `第 ${next} 天 ${iso(base + next)}` : `Day ${next} on ${iso(base + next)}`,
  ]
    .filter(Boolean)
    .join('  /  ')
}
export {
  iso,
  dayOf,
  validDate,
  nowAt,
  validZone,
  standardZone,
  instant,
  lunarAt,
  lunarDay,
  monthsOf,
  lunarText,
  occurrence,
  offsets,
  validSchedule,
  deadlineAt,
  plan,
  due,
  dueSlots,
  countdown,
  milestone,
}
export function zoneLabel(zone=standardZone){return zone==='Etc/GMT+12'?'UTC−12':zone}
