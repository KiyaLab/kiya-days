import { extras } from './extras.mjs'
import { DatabaseSync } from 'node:sqlite'
import { randomInt } from 'node:crypto'
import { token, digest } from './identity.mjs'
import { validSchedule, nowAt, dueSlots, iso } from './public/schedule.mjs'
import { verification, reminder } from './mail.mjs'
export function check(ok, statusCode = 400, reason = 'invalid') {
  if (!ok) throw Object.assign(new Error(reason), { statusCode, reason })
}
export function store({ path, clock = Date.now, auth, mailer, origin }) {
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000; PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS dates(id TEXT PRIMARY KEY,owner TEXT NOT NULL,stop TEXT UNIQUE NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS by_owner ON dates(owner);
    CREATE TABLE IF NOT EXISTS addresses(owner TEXT,email TEXT,PRIMARY KEY(owner,email));
    CREATE TABLE IF NOT EXISTS codes(owner TEXT PRIMARY KEY,email TEXT,proof TEXT,until INTEGER,tries INTEGER);
    CREATE TABLE IF NOT EXISTS limits(key TEXT PRIMARY KEY,n INTEGER,until INTEGER);
    CREATE TABLE IF NOT EXISTS deliveries(id TEXT REFERENCES dates(id) ON DELETE CASCADE,day TEXT,status TEXT,attempts INTEGER,updated INTEGER,PRIMARY KEY(id,day));
    CREATE INDEX IF NOT EXISTS delivery_day ON deliveries(day);`)
  const get = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const limit = (key, n, ms) => {
    const row = get(
      `INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET
      n=CASE WHEN until<=? THEN 1 ELSE n+1 END, until=CASE WHEN until<=? THEN excluded.until ELSE until END RETURNING n`,
      digest(key),
      clock() + ms,
      clock(),
      clock(),
    )
    check(row.n <= n, 429, 'limit')
  }
  const verified = (owner, email) => get('SELECT 1 FROM addresses WHERE owner=? AND email=?', owner, email)
  const addresses = (owner) =>
    all('SELECT email FROM addresses WHERE owner=? ORDER BY rowid', owner).map((a) => a.email)
  const byOwner = (owner) => all('SELECT id,revision,body FROM dates WHERE owner=?', owner)
  const info = (owner, id) => get('SELECT * FROM dates WHERE owner=? AND id=?', owner, id)
  const ext = extras({ db, get, all, run, check, info, byOwner, clock, limit, auth, origin })
  db.exec(
    'CREATE TABLE IF NOT EXISTS delivery_errors(id TEXT,day TEXT,reason TEXT NOT NULL,PRIMARY KEY(id,day),FOREIGN KEY(id,day) REFERENCES deliveries(id,day) ON DELETE CASCADE)',
  )
  db.exec(
    'CREATE TABLE IF NOT EXISTS delivery_text(id TEXT,day TEXT,subject TEXT,content TEXT,PRIMARY KEY(id,day),FOREIGN KEY(id,day) REFERENCES deliveries(id,day) ON DELETE CASCADE)',
  )
  const report = (r) => ({ ...r, day: r.day.slice(0, 10), slot: r.day })
  function history(owner, b) {
    check(typeof b.id === 'string' && info(owner, b.id), 404, 'missing')
    return {
      items: all(
        'SELECT day,status,attempts,updated,reason,subject,content FROM deliveries LEFT JOIN delivery_errors USING(id,day) LEFT JOIN delivery_text USING(id,day) WHERE id=? ORDER BY updated DESC LIMIT 500',
        b.id,
      ).map(report),
    }
  }
  const list = (owner) =>
    byOwner(owner).map(({ id, revision, body }) => {
      const last = get(
        'SELECT day,status,updated FROM deliveries WHERE id=? ORDER BY updated DESC LIMIT 1',
        id,
      )
      return { ...JSON.parse(body), id, revision, ...ext.access(id), last: last ? report(last) : null }
    })
  function checkRev(owner, b) {
    const row = typeof b.id === 'string' && info(owner, b.id)
    check(row && b.revision === row.revision, 409, 'stale')
    return row
  }
  function set(owner, b, primary) {
    const old = b.id ? checkRev(owner, b) : null
    const { date, yearly, enabled, onDay, advance, interval, time, to, locale, kind } = b
    const title = typeof b.title === 'string' ? b.title.trim() : ''
    check(title && title.length <= 80 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(title))
    check(
      typeof to === 'string' &&
        ['en', 'zh'].includes(locale) &&
        ['anniversary', 'birthday', 'event', 'travel', 'deadline'].includes(kind),
    )
    check(to ? verified(owner, to) : !enabled || primary, 400, 'mailbox')
    const deadline = kind === 'deadline',
      prior = old && JSON.parse(old.body)
    const e = {
      date,
      yearly,
      enabled,
      onDay,
      advance,
      interval,
      time,
      to,
      locale,
      kind,
      title,
      zone: b.zone ?? 'Asia/Shanghai',
      lunar: b.lunar === true,
      deadline: deadline ? b.deadline : null,
      alerts: deadline ? b.alerts : [],
      nodes: deadline ? null : (b.nodes ?? null),
    }
    check(
      Number.isInteger(advance) &&
        advance >= 0 &&
        advance <= 365 &&
        Number.isInteger(interval) &&
        interval >= 0 &&
        interval <= 365 &&
        typeof time === 'string' &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(time),
    )
    check(validSchedule(e))
    if (e.nodes) e.nodes = e.nodes.map(({ time, days }) => ({ time, days }))
    const step = deadline ? 1000 : 60000
    e.startAt = Math.floor(clock() / step) * step
    if (
      prior &&
      [
        'date',
        'yearly',
        'enabled',
        'onDay',
        'advance',
        'interval',
        'time',
        'to',
        'deadline',
        'zone',
        'nodes',
        'lunar',
        'alerts',
      ].every((k) => JSON.stringify(e[k]) === JSON.stringify(prior[k]))
    ) {
      e.startAt = prior.startAt
      e.start = prior.start
    }
    const id = old?.id || token()
    return ext.atomic(() => {
      if (!old) {
        check(byOwner(owner).length < 100, 409, 'full')
        run('INSERT INTO dates VALUES(?,?,?,1,?)', id, owner, token(), '{}')
      }
      ext.decorate(owner, id, b, e, prior)
      if (old)
        run(
          'UPDATE dates SET revision=revision+1,body=?,stop=? WHERE id=?',
          JSON.stringify(e),
          prior.to !== to || (!prior.enabled && enabled) ? token() : old.stop,
          id,
        )
      else run('UPDATE dates SET body=? WHERE id=?', JSON.stringify(e), id)
      return { id }
    })
  }
  function remove(owner, b) {
    checkRev(owner, b)
    ext.erase(b.id)
  }
  function stop(key) {
    check(typeof key === 'string' && /^[\w-]{43}$/.test(key))
    run(
      "UPDATE dates SET revision=revision+1, body=json_set(body,'$.enabled',json('false')) WHERE stop=? AND json_extract(body,'$.enabled')=1",
      key,
    )
  }
  async function request(owner, b, ip) {
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : ''
    check(email.length <= 254 && /^[a-z0-9_+.-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email), 400, 'email')
    check(!verified(owner, email) && addresses(owner).length < 8, 409, 'duplicate')
    limit('otp:' + owner, 1, 60000)
    limit('addr:' + email, 3, 3600000)
    limit('owner:' + owner, 8, 3600000)
    limit('ip:' + ip, 20, 3600000)
    limit('global', 60, 3600000)
    const code = String(randomInt(100000, 1000000)),
      proof = digest(owner + ':' + email + ':' + code)
    run('INSERT OR REPLACE INTO codes VALUES(?,?,?,?,0)', owner, email, proof, clock() + 600000)
    try {
      await mailer.send(verification(email, code, b.locale))
    } catch {
      run('DELETE FROM codes WHERE owner=? AND proof=?', owner, proof)
      check(false, 503, 'mail')
    }
  }
  function confirm(owner, b) {
    const c = get('SELECT * FROM codes WHERE owner=?', owner)
    check(c && c.until > clock() && c.tries < 5, 400, 'expired')
    run('UPDATE codes SET tries=tries+1 WHERE owner=?', owner)
    check(
      c.email === b.email &&
        typeof b.code === 'string' &&
        c.proof === digest(owner + ':' + c.email + ':' + b.code),
      400,
      'code',
    )
    run('DELETE FROM codes WHERE owner=?', owner)
    run('INSERT OR IGNORE INTO addresses VALUES(?,?)', owner, c.email)
    return { email: c.email }
  }
  function forget(owner, b) {
    check(!byOwner(owner).some((r) => JSON.parse(r.body).to === b.email), 409, 'used')
    run('DELETE FROM addresses WHERE owner=? AND email=?', owner, b.email)
  }
  let busy = false
  async function tick() {
    if (busy) return
    busy = true
    try {
      run('DELETE FROM codes WHERE until<=?', clock())
      run('DELETE FROM limits WHERE until<=?', clock())
      run('DELETE FROM deliveries WHERE day<?', iso(nowAt(clock()).day - 90))
      run("UPDATE deliveries SET status='unknown' WHERE updated<? AND status='sending'", clock() - 600000)
      const contacts = new Map()
      for (const row of all("SELECT * FROM dates WHERE json_extract(body,'$.enabled')=1")) {
        const { id, owner, stop } = row
        const e = JSON.parse(row.body)
        for (const d of dueSlots(e, nowAt(clock()))) {
          const slot = d.key === d.day ? d.day : d.day + 'T' + d.at
          const prior = get('SELECT * FROM deliveries WHERE id=? AND day=?', id, slot)
          if (prior && (prior.status !== 'retry' || clock() - prior.updated < prior.attempts * 300000))
            continue
          if (!contacts.has(owner)) {
            try {
              contacts.set(owner, await auth.contact(owner))
            } catch {
              contacts.set(owner, null)
              console.warn('Contact check deferred')
            }
          }
          const contact = contacts.get(owner)
          if (
            !contact?.allowed ||
            info(owner, id)?.revision !== row.revision ||
            !dueSlots(e, nowAt(clock())).some((v) => v.key === d.key)
          )
            continue
          const to = e.to ? verified(owner, e.to) && e.to : contact.email
          if (!to) continue
          const claim = get(
            `INSERT INTO deliveries(id,day,status,attempts,updated) VALUES(?,?,'sending',1,?) ON CONFLICT(id,day)
          DO UPDATE SET status='sending',attempts=attempts+1,updated=excluded.updated
          WHERE status='retry' AND updated+attempts*300000<=excluded.updated RETURNING attempts`,
            id,
            slot,
            clock(),
          )
          if (!claim) continue
          let status = 'sent',
            reason = null
          try {
            const message = reminder({ ...e, id, stop }, d, to, origin)
            // Keep the mail body without the address, management or pause links.
            run(
              'INSERT OR REPLACE INTO delivery_text VALUES(?,?,?,?)',
              id,
              slot,
              message.subject,
              message.text.split('\n\n')[0],
            )
            await mailer.send(message)
          } catch (err) {
            const transient =
              (err.responseCode >= 400 && err.responseCode < 500) ||
              ['CONN', 'EHLO', 'AUTH', 'MAIL FROM', 'RCPT TO'].includes(err.command)
            status = transient
              ? claim.attempts < 3
                ? 'retry'
                : 'failed'
              : err.responseCode >= 500
                ? 'failed'
                : 'unknown'
            reason = Number.isInteger(err.responseCode)
              ? 'SMTP ' + err.responseCode
              : transient
                ? 'connection'
                : 'unconfirmed'
            console.warn('Reminder delivery status:', status)
          }
          if (
            run('UPDATE deliveries SET status=?,updated=? WHERE id=? AND day=?', status, clock(), id, slot)
              .changes
          ) {
            if (reason) run('INSERT OR REPLACE INTO delivery_errors VALUES(?,?,?)', id, slot, reason)
            else run('DELETE FROM delivery_errors WHERE id=? AND day=?', id, slot)
          }
        }
      }
    } finally {
      busy = false
    }
  }
  return {
    ...ext.actions,
    subscriptions: ext.subscriptions,
    feed: ext.feed,
    image: ext.image,
    history,
    limit,
    list,
    set,
    remove,
    stop,
    request,
    confirm,
    forget,
    addresses,
    tick,
    close: () => db.close(),
  }
}
