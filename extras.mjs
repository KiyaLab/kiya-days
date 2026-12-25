import { token, digest } from './identity.mjs'
import { validDate, iso, nowAt, standardZone } from './public/schedule.mjs'
import { calendar, widgetData } from './feeds.mjs'
function extras({ db, get, all, run, check, info, byOwner, clock, limit, auth, origin }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS members(root TEXT REFERENCES dates(id) ON DELETE CASCADE,child TEXT PRIMARY KEY REFERENCES dates(id) ON DELETE CASCADE,display TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS member_list ON members(root);
    CREATE TABLE IF NOT EXISTS invitations(root TEXT PRIMARY KEY REFERENCES dates(id) ON DELETE CASCADE,proof TEXT UNIQUE,until INTEGER);
    CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY,dateid TEXT REFERENCES dates(id) ON DELETE CASCADE,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS memories(id TEXT PRIMARY KEY,dateid TEXT REFERENCES dates(id) ON DELETE CASCADE,day TEXT,story TEXT,photo TEXT REFERENCES photos(id) ON DELETE SET NULL);
    CREATE TABLE IF NOT EXISTS feeds(id TEXT PRIMARY KEY,owner TEXT,proof TEXT UNIQUE,entry TEXT REFERENCES dates(id) ON DELETE CASCADE,created INTEGER);
    CREATE INDEX IF NOT EXISTS feed_owner ON feeds(owner)`)
  const shared = ['title', 'kind', 'date', 'zone', 'deadline', 'yearly', 'lunar', 'links']
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const v = fn()
      db.exec('COMMIT')
      return v
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  const own = (owner, b) => {
    const r = typeof b.id === 'string' && info(owner, b.id)
    check(r, 404, 'missing')
    return r
  }
  const parent = (id) => get('SELECT root FROM members WHERE child=?', id)?.root
  const count = (root) => get('SELECT COUNT(*) n FROM members WHERE root=?', root).n
  function access(id) {
    const child = !!parent(id)
    return {
      child,
      members: child ? 0 : count(id),
      memoryCount: get('SELECT COUNT(*) n FROM memories WHERE dateid=?', id).n,
    }
  }
  function photo(owner, id, value) {
    check(
      typeof value === 'string' &&
        value.length < 500000 &&
        /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(value),
    )
    const use = get(
      'SELECT coalesce(sum(length(data)),0) n FROM photos JOIN dates ON dates.id=photos.dateid WHERE dates.owner=?',
      owner,
    )
    check(use.n + value.length <= 24 * 1024 * 1024, 409, 'quota')
    const key = token()
    run('INSERT INTO photos VALUES(?,?,?)', key, id, value)
    return key
  }
  function decorate(owner, id, b, e, prior) {
    const group = String(b.group || '').trim()
    check(group.length <= 32 && !/[\p{Cc}]/u.test(group))
    const theme = b.theme || 'lake'
    check(['lake', 'sunset', 'forest', 'night', 'photo'].includes(theme))
    const links = {}
    for (const site of ['docs', 'overleaf']) {
      const v = b.links?.[site]
      if (!v) continue
      check(
        typeof v === 'string' &&
          v.length <= 512 &&
          v.startsWith('https://' + site + '.tsawke.com/') &&
          !/[\s\\]/.test(v),
        400,
        'link',
      )
      const url = URL.parse(v)
      check(
        url && url.origin === 'https://' + site + '.tsawke.com' && !url.username && !url.password,
        400,
        'link',
      )
      links[site] = url.href
    }
    Object.assign(e, {
      theme,
      links,
      group,
      pinned: b.pinned === true,
      countUp: b.countUp === true && e.kind !== 'deadline',
      cover: prior?.cover || null,
    })
    if (b.upload !== undefined) {
      if (e.cover) run('DELETE FROM photos WHERE id=? AND dateid=?', e.cover, id)
      e.cover = b.upload === null ? null : photo(owner, id, b.upload)
    }
    check(e.theme !== 'photo' || e.cover, 400, 'picture')
    if (prior) {
      const root = parent(id) || id
      const peers = all(
        'SELECT * FROM dates WHERE id<>? AND (id=? OR id IN (SELECT child FROM members WHERE root=?))',
        id,
        root,
        root,
      )
      check(!peers.length || (prior.kind === 'deadline') === (e.kind === 'deadline'), 409, 'mode')
      const changed = shared.some((k) => JSON.stringify(e[k]) !== JSON.stringify(prior[k]))
      if (changed)
        for (const row of peers) {
          const body = JSON.parse(row.body)
          if (['date', 'zone', 'deadline', 'yearly', 'lunar'].some((k) => body[k] !== e[k]))
            body.startAt = clock()
          for (const k of shared) body[k] = e[k]
          run('UPDATE dates SET revision=revision+1,body=? WHERE id=?', JSON.stringify(body), row.id)
        }
    }
  }
  function roster(owner, b) {
    own(owner, b)
    check(!parent(b.id), 403)
    return {
      people: all('SELECT child AS id,display AS name FROM members WHERE root=?', b.id),
      until: get('SELECT until FROM invitations WHERE root=? AND until>?', b.id, clock())?.until || 0,
    }
  }
  function invite(owner, b) {
    roster(owner, b)
    limit('invite:' + owner, 60, 3600000)
    run('DELETE FROM invitations WHERE root=?', b.id)
    if (b.cancel) return
    check(count(b.id) < 20, 409, 'full')
    const key = token(),
      until = clock() + 86400000
    run('INSERT INTO invitations VALUES(?,?,?)', b.id, digest(key), until)
    return { url: origin + '/#join=' + key, until }
  }
  function join(owner, b, display) {
    limit('join:' + owner, 40, 3600000)
    check(typeof b.key === 'string' && /^[\w-]{43}$/.test(b.key))
    return atomic(() => {
      const r = get(
        'SELECT d.* FROM dates d JOIN invitations i ON i.root=d.id WHERE proof=? AND until>?',
        digest(b.key),
        clock(),
      )
      check(r && r.owner !== owner, 404, 'invite')
      check(
        !get(
          'SELECT 1 FROM dates JOIN members ON dates.id=members.child WHERE root=? AND owner=?',
          r.id,
          owner,
        ),
        409,
        'joined',
      )
      check(count(r.id) < 20 && byOwner(owner).length < 100, 409, 'full')
      const src = JSON.parse(r.body)
      const e = {
        yearly: false,
        time: '09:00',
        advance: 7,
        interval: 0,
        enabled: false,
        locale: b.locale === 'zh' ? 'zh' : 'en',
        onDay: true,
        to: '',
        alerts: [86400, 3600, 600],
        startAt: clock(),
        theme: 'lake',
        group: '',
        pinned: false,
      }
      for (const k of shared) if (src[k] !== undefined) e[k] = src[k]
      const id = token()
      run('INSERT INTO dates VALUES(?,?,?,1,?)', id, owner, token(), JSON.stringify(e))
      run('INSERT INTO members VALUES(?,?,?)', r.id, id, display.slice(0, 80))
      run('DELETE FROM invitations WHERE root=?', r.id)
      return { id }
    })
  }
  // Detach the private journal, never copy shared fields after membership ends.
  function detach(child) {
    const r = get('SELECT * FROM dates WHERE id=?', child)
    if (!r) return
    run('DELETE FROM feeds WHERE entry=?', child)
    run('DELETE FROM members WHERE child=?', child)
    if (!access(child).memoryCount) {
      run('DELETE FROM dates WHERE id=?', child)
      return
    }
    const e = JSON.parse(r.body)
    Object.assign(e, {
      title: e.locale === 'zh' ? '已归档的私人回忆' : 'Archived memories',
      date: iso(nowAt(clock()).day),
      kind: 'event',
      yearly: false,
      zone: standardZone,
      lunar: false,
      enabled: false,
      links: {},
      deadline: null,
      alerts: [],
      nodes: null,
    })
    run('UPDATE dates SET body=?,stop=?,revision=revision+1 WHERE id=?', JSON.stringify(e), token(), child)
  }
  function revoke(owner, b) {
    roster(owner, b)
    check(parent(b.child) === b.id, 404, 'missing')
    atomic(() => detach(b.child))
  }
  function erase(id) {
    atomic(() => {
      for (const r of all('SELECT child FROM members WHERE root=?', id)) detach(r.child)
      run('DELETE FROM dates WHERE id=?', id)
    })
  }
  function journal(owner, b) {
    own(owner, b)
    return {
      items: all('SELECT id,day,story,photo FROM memories WHERE dateid=? ORDER BY day DESC,rowid DESC', b.id),
    }
  }
  function memory(owner, b) {
    own(owner, b)
    return atomic(() => {
      if (b.remove) {
        const old = get('DELETE FROM memories WHERE dateid=? AND id=? RETURNING photo', b.id, b.remove)
        check(old, 404, 'missing')
        if (old.photo) run('DELETE FROM photos WHERE id=?', old.photo)
      } else {
        check(
          validDate(b.day) &&
            typeof b.story === 'string' &&
            b.story.length <= 2500 &&
            (b.story.trim() || b.upload),
        )
        check(access(b.id).memoryCount < 100, 409, 'full')
        run(
          'INSERT INTO memories VALUES(?,?,?,?,?)',
          token(),
          b.id,
          b.day,
          b.story.trim(),
          b.upload ? photo(owner, b.id, b.upload) : null,
        )
      }
      return journal(owner, b)
    })
  }
  function image(owner, id) {
    const r = get(
      'SELECT data FROM photos JOIN dates ON photos.dateid=dates.id WHERE photos.id=? AND dates.owner=?',
      id,
      owner,
    )
    check(r, 404, 'missing')
    return Buffer.from(r.data.split(',')[1], 'base64')
  }
  function subscriptions(owner) {
    return all('SELECT id,entry,created FROM feeds WHERE owner=?', owner)
  }
  function subscribe(owner, b) {
    if (b.remove) {
      run('DELETE FROM feeds WHERE id=? AND owner=?', b.remove, owner)
      return
    }
    if (b.id) own(owner, b)
    check(subscriptions(owner).length < 24, 409, 'full')
    const key = token(),
      id = token()
    run('INSERT INTO feeds VALUES(?,?,?,?,?)', id, owner, digest(key), b.id || null, clock())
    return { id, url: origin + '/read/' + key + (b.id ? '.json' : '.ics') }
  }
  async function feed(file) {
    const m = /^([\w-]{43})\.(json|ics)$/.exec(file)
    check(m, 404, 'missing')
    const read = () => get('SELECT * FROM feeds WHERE proof=?', digest(m[1]))
    const f = read()
    check(f && !!f.entry === (m[2] === 'json'), 404, 'missing')
    check((await auth.contact(f.owner)).allowed && read(), 404, 'missing')
    if (f.entry) return widgetData(JSON.parse(own(f.owner, { id: f.entry }).body), clock())
    return calendar(byOwner(f.owner), clock())
  }
  return {
    atomic,
    decorate,
    access,
    erase,
    image,
    subscriptions,
    feed,
    actions: { roster, invite, join, revoke, journal, memory, subscribe },
  }
}
export { extras }
