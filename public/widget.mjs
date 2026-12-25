import { zoneLabel, nowAt, occurrence, countdown, dayOf, iso, deadlineAt } from './schedule.mjs'
async function start() {
  const zh = localStorage.getItem('days.lang') === 'zh'
  const root = document.createElement('main')
  root.className = 'compact'
  const node = (tag, text, parent = root) => {
    const el = document.createElement(tag)
    el.textContent = text
    parent.append(el)
    return el
  }
  document.body.replaceChildren(root)
  const nav = node('nav', '')
  node('a', 'Kiya Days', nav).href = '/'
  const open = node('a', zh ? '管理纪念日 ↗' : 'Manage dates ↗', nav)
  open.href = '/'
  let state
  try {
    const res = await fetch('/api/state', { cache: 'no-store' })
    if (!res.ok) throw Error()
    state = await res.json()
  } catch {
    node('p', zh ? '连接失败，请刷新重试。' : 'Could not load dates. Refresh to retry.')
    return
  }
  if (!state.name) {
    const b = node('button', zh ? '登录 Kiya Days' : 'Sign in to Kiya Days')
    b.className = 'primary'
    b.onclick = () => {
      sessionStorage.setItem('days.widget', '1')
      location.assign('/#login')
    }
    return
  }
  const shift = state.now - Date.now()
  const current = () => Date.now() + shift
  const at = (e) => (e.countUp ? dayOf(e.date) : occurrence(e, nowAt(current(), e.zone).day))
  const score = (e) => {
    const n = e.deadline ? deadlineAt(e) - current() : (at(e) - nowAt(current(), e.zone).day) * 86400000
    return n < 0 ? 1e14 - n : n
  }
  const sorted = state.events.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || score(a) - score(b))
  if (!sorted.length) {
    node('a', zh ? '新建纪念日' : 'Create a date').href = '/'
    return
  }
  const choose = node('select', '')
  choose.setAttribute('aria-label', zh ? '选择日期' : 'Select date')
  for (const e of sorted) node('option', e.title, choose).value = e.id
  const last = localStorage.getItem('days.compact')
  if (sorted.some((e) => e.id === last)) choose.value = last
  choose.hidden = sorted.length === 1
  const p = node('section', '')
  p.id = 'poster'
  const title = node('h2', '', p),
    timer = node('div', '', p),
    caption = node('p', '', p)
  timer.id = 'timer'
  function update() {
    const e = sorted[choose.selectedIndex],
      n = at(e) - nowAt(current(), e.zone).day
    title.textContent = e.title
    timer.textContent = e.deadline
      ? countdown(e, current(), zh)
      : n === 0
        ? zh
          ? '今天'
          : 'Today'
        : `${Math.abs(n)} ${zh ? (n < 0 ? '天前' : '天') : n < 0 ? 'days ago' : 'days'}`
    caption.textContent = `${iso(at(e))} ${e.deadline || ''}  ${zoneLabel(e.zone)}`
  }
  choose.onchange = () => {
    localStorage.setItem('days.compact', choose.value)
    update()
  }
  update()
  setInterval(update, 1000)
  setTimeout(() => location.reload(), 300000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') location.reload()
  })
}
export { start }
