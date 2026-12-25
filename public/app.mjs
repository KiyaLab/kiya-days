import { features } from './features.mjs'
import { zoneLabel, deadlineAt } from './schedule.mjs'
import { nowAt, plan, occurrence, iso, validSchedule, validDate, dayOf } from './schedule.mjs'
const $ = (id) => document.getElementById(id)
let zh = localStorage.getItem('days.lang') === 'zh',
  state = {},
  delta = 0,
  selected = null,
  dirty = false,
  reverse = false,
  loaded = false
const t = (a, b) => (zh ? b : a)
const set = (id, text) => ($(id).textContent = text)
const show = (id, ok) => ($(id).hidden = !ok)
const clock = () => nowAt(Date.now() + delta, Intl.DateTimeFormat().resolvedOptions().timeZone)
const dateText = (day, long = false) =>
  new Intl.DateTimeFormat(t('en-US', 'zh-CN'), {
    month: long ? 'long' : 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
    weekday: long ? 'long' : undefined,
  }).format(day * 86400000)
const days = (n) => t(n === 1 ? 'day' : 'days', '天')
const h = (tag, text, cls = '') => {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = text
  return el
}
function button(name, fn, cls = '') {
  const el = h('button', name, cls)
  el.type = 'button'
  el.onclick = fn
  return el
}
const icons = {
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
  clock: 'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0M12 6v6l4 2',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  anniversary: 'M12 21 3 12C-2 4 7 0 12 7c5-7 14-3 9 5z',
  travel: 'm2 11 20-9-8 20-3-8-9-3Zm9 3L22 2',
  event: 'M3 5h18v16H3zM8 3v4m8-4v4M3 10h18m-13 5 3 3 5-5',
  birthday: 'M3 21V10h18v11ZM3 14q2 3 6 0 3 3 6 0 4 3 6 0M7 7V4m5 3V2m5 5V4',
  deadline: 'M12 3a9 9 0 1 0 .01 0M12 6v6l4 2',
  plus: 'M5 12h14M12 5v14',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2q-8 10 0 20 8-10 0-20',
}
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg'),
    path = document.createElementNS(ns, 'path')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  path.setAttribute('d', icons[name])
  svg.append(path)
  return svg
}
function options(id, pairs, value) {
  $(id).replaceChildren(...pairs.map(([k, v]) => new Option(v, k)))
  if (value != null && pairs.some(([k]) => String(k) === String(value))) $(id).value = String(value)
}
function error(id, reason) {
  const errors = {
    moment: t(
      'Choose a distinct time up to a year in advance. Limit 20.',
      '请选择一年以内不重复的提醒时间，最多 20 个。',
    ),
    missing: t('This item is no longer available. Refresh Days.', '此项已不可用，请刷新。'),
    invite: t(
      'This invitation has expired, was used or belongs to you.',
      '邀请已失效、已使用或由你自己创建。',
    ),
    joined: t('You already share this date.', '你已加入这项共享。'),
    quota: t('Photo storage is full. Remove an old photo first.', '照片空间已满，请先移除旧照片。'),
    picture: t('Choose a smaller JPEG, PNG or WebP image.', '请选择较小的 JPEG、PNG 或 WebP 图片。'),
    mode: t('The event type is locked while shared.', '共享期间无法切换模式。'),
    link: t('Use a link from the matching Tsawke service.', '请使用对应 Tsawke 服务的链接。'),
    invalid: t('Check the name, date and reminder schedule.', '请检查名称、日期和提醒设置。'),
    login: t('Sign in again to continue.', '登录已过期，请重新登录。'),
    key: t('Check your access key and try again.', '请检查访问密钥后重试。'),
    mailOff: t('This server has no mail service configured.', '此服务器尚未配置邮件服务。'),
    offline: t('Unable to connect. Please try again.', '暂时无法连接，请重试。'),
    limit: t('Too many requests. Please wait before trying again.', '操作过于频繁，请稍后再试。'),
    mailbox: t('Verify an email or turn off reminders to save.', '请先验证邮箱，或关闭邮件提醒再保存。'),
    stale: t(
      'This date changed in another tab. Reload to see the latest version.',
      '此纪念日已在另一页面更改，请刷新后再编辑。',
    ),
    email: t('Enter a valid email address.', '请填写有效的邮箱。'),
    duplicate: t(
      'Already verified or all eight email slots are in use.',
      '邮箱已验证或已达到 8 个额外邮箱的上限。',
    ),
    used: t(
      'Choose a different email for dates using this address first.',
      '请先更改使用此邮箱的纪念日的收件地址。',
    ),
    expired: t(
      'Request a fresh code. This one has expired or reached five attempts.',
      '验证码已失效或已尝试五次，请重新获取。',
    ),
    code: t('Check the code and email.', '请核对验证码和邮箱。'),
    mail: t(
      'Email delivery failed. Check the address and try again later.',
      '邮件未能发出，请检查地址后稍后重试。',
    ),
    full: t('You can save up to 100 dates.', '最多可保存 100 个纪念日。'),
  }
  show(id, !!reason)
  set(id, reason ? errors[reason] || errors.offline : '')
  if (reason === 'login') $(id).append(button(t('Sign in', '登录'), () => login(false, false)))
}
let hide
function note(message) {
  set('toast', message)
  show('toast', true)
  clearTimeout(hide)
  hide = setTimeout(() => show('toast', false), 3000)
}
async function api(action, body) {
  const response = await fetch(
    '/api/' + action,
    body
      ? {
          method: 'POST',
          headers: { 'X-Days': '1', 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' },
  )
  const result = await response.json()
  if (!response.ok) throw Error(result.error)
  return result
}
async function sync() {
  state = await api('state')
  delta = state.now - Date.now()
  state.events ??= []
  state.addresses ??= []
  loaded = true
}
function login(switching = false, save = true) {
  const title = switching ? t('Switch account', '切换账号') : t('Sign in to Kiya Days', '登录 Kiya Days')
  const form = h('form')
  form.id = 'accessForm'
  const label = h('label', t('Access key', '访问密钥'))
  const input = h('input')
  input.type = 'password'
  input.name = 'accessKey'
  input.autocomplete = 'current-password'
  input.required = true
  label.append(input)
  const send = h('button', t('Sign in', '登录'), 'primary')
  send.type = 'submit'
  form.append(
    label,
    h(
      'p',
      t(
        'Use the key issued by your server administrator. To create a local profile, run npm run user -- add Alex in the project folder.',
        '请输入管理员提供的密钥。自建用户可在项目目录运行 npm run user -- add Alex 创建账号。',
      ),
      'hint',
    ),
    send,
  )
  form.onsubmit = async (ev) => {
    ev.preventDefault()
    send.disabled = true
    try {
      await api('login', { key: input.value.trim() })
      input.value = ''
      if (save && !selected && dirty && !state.name)
        sessionStorage.setItem(
          'days.draft',
          JSON.stringify({ ...values(), to: '', expires: Date.now() + 600000 }),
        )
      location.replace('/')
    } catch (e) {
      error('dialogError', e.message)
      send.disabled = false
      input.select()
    }
  }
  dialog(title, form)
  input.focus()
}
function blank() {
  const day = clock().day
  return {
    title: '',
    date: Number(iso(day).slice(0, 4)) + 1 + '-01-01',
    kind: 'anniversary',
    yearly: true,
    enabled: !state.name || Boolean(state.mailReady && state.addresses.length),
    advance: 7,
    interval: 0,
    time: '09:00',
    onDay: true,
    to: state.primary ? '' : state.addresses[0] || '',
    locale: t('en', 'zh'),
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }
}
function values() {
  return {
    ...(selected || {}),
    title: $('title').value.trim(),
    date: $('date').value,
    kind: $('kind').value,
    yearly: $('yearly').checked,
    enabled: $('enabled').checked,
    advance: $('advance').valueAsNumber,
    interval: $('freq').value === 'custom' ? $('interval').valueAsNumber : Number($('freq').value),
    onDay: $('onDay').checked,
    time: $('time').value,
    to: $('to').value,
    locale: t('en', 'zh'),
    ...fx.extra(),
  }
}
function labels() {
  document.documentElement.lang = t('en', 'zh-CN')
  document.title = t('Countdowns', '倒数纪念日') + ' | Kiya Days'
  const strings = {
    introLabel: t('Watch intro', '观看短片'),
    mailSetup: t(
      'Email is off on this server. Set up delivery in .env to enable reminders.',
      '此服务器尚未开通邮件，请在 .env 中配置发信服务后启用提醒。',
    ),
    lang: t('中文', 'English'),
    account: state.name || t('Sign in', '登录'),
    heading: t('My countdowns', '我的纪念日'),
    today: dateText(clock().day, true),
    new: t('New date', '新建纪念日'),
    editing: selected ? t('Edit countdown', '编辑纪念日') : t('New countdown', '新建纪念日'),
    titleLabel: t('Name', '名称'),
    dateLabel: t('Date', '日期'),
    kindLabel: t('Category', '分类'),
    yearlyLabel: t('Repeat every year', '每年重复'),
    mailTitle: t('Email reminders', '邮件提醒'),
    toLabel: t('Send to', '收件邮箱'),
    manage: state.name ? t('Manage emails', '管理邮箱') : t('Add email', '添加邮箱'),
    advanceLabel: t('Start reminding me', '提前提醒'),
    unit: t('days before', '天前'),
    freqLabel: t('Frequency', '提醒频率'),
    intervalLabel: t('Days between reminders', '每隔几天提醒一次'),
    timeLabel: t('Time (UTC+8)', '时间（北京时间）'),
    onDayLabel: t('On the day too', '当天也提醒'),
    delete: t('Delete', '删除'),
    datesHeading: t('Saved dates', '已保存'),
    sort: reverse ? t('Farthest first', '从远到近') : t('Soonest first', '从近到远'),
    scheduleHeading: t('Upcoming emails', '发信计划'),
    save: state.name
      ? selected
        ? t('Save changes', '保存修改')
        : t('Save countdown', '保存纪念日')
      : t('Sign in to continue', '登录后继续'),
    leap: t('In non-leap years, this falls on February 28.', '非闰年按 2 月 28 日提醒。'),
  }
  for (const [id, v] of Object.entries(strings)) set(id, v)
  for (const [id, k] of Object.entries({
    lang: 'globe',
    mailTitle: 'bell',
    new: 'plus',
    scheduleHeading: 'mail',
  }))
    $(id).prepend(icon(k))
  $('title').placeholder = t("e.g. New Year's Day", '例如，元旦')
  $('enabled').setAttribute('aria-label', strings.mailTitle)
  $('close').setAttribute('aria-label', t('Close', '关闭'))
  const mailOff = Boolean(state.name && !state.mailReady)
  show('mailSetup', mailOff)
  $('enabled').disabled = mailOff && !selected?.enabled
  $('watchIntro').ariaLabel = t(
    'Watch the Kiya Days intro, 1 minute 20 seconds',
    '观看 Kiya Days 短片，1 分 20 秒',
  )
  $('watchIntro').title = $('watchIntro').ariaLabel
  show('watchIntro', true)
  show('account', true)
  show('delete', !!selected)
  show('new', true)
}
function load(e) {
  selected = e?.id ? e : null
  dirty = false
  e = e || blank()
  labels()
  options(
    'kind',
    [
      ['anniversary', t('Anniversary', '纪念日')],
      ['birthday', t('Birthday', '生日')],
      ['event', t('Event', '重要日')],
      ['travel', t('Travel', '旅行')],
    ],
    e.kind,
  )
  options(
    'freq',
    [
      [0, t('Once in advance', '提前一次')],
      [1, t('Every day', '每天')],
      [2, t('Every 2 days', '每两天')],
      [7, t('Every week', '每周')],
      ['custom', t('Custom interval', '自定义间隔')],
    ],
    [0, 1, 2, 7].includes(e.interval) ? e.interval : 'custom',
  )
  const inboxes = state.addresses.filter((a) => a !== state.primary).map((a) => [a, a])
  if (state.primary || !state.name || !inboxes.length || !e.to)
    inboxes.unshift([
      '',
      state.primary ||
        (!state.name ? t('Verified email', '已验证邮箱') : t('Add a verified email', '请添加已验证邮箱')),
    ])
  if (e.to && e.to === state.primary) e.to = ''
  options('to', inboxes, e.to)
  for (const key of ['title', 'date', 'advance', 'time']) $(key).value = e[key] ?? ''
  $('interval').value = e.interval || 3
  for (const key of ['yearly', 'enabled', 'onDay']) $(key).checked = e[key]
  fx.controls(e)
  error('error')
  renderList()
  preview()
}
function renderList() {
  $('list').replaceChildren()
  document.querySelector('.dates').hidden = !state.events.length
  const filtered = state.events
    .filter(fx.matches)
    .sort(
      (a, b) =>
        Number(!!b.pinned) - Number(!!a.pinned) || (reverse ? -1 : 1) * (fx.compare(a) - fx.compare(b)),
    )
  if (!filtered.length && state.events.length)
    $('list').append(h('p', t('No matching dates', '没有匹配的日期'), 'hint'))
  for (const e of filtered) {
    const today = nowAt(Date.now() + delta, e.zone).day
    const n = occurrence(e, today) - today
    const row = button('', () => edit(e), 'item' + (selected?.id === e.id ? ' current' : ''))
    const badge = h('span', '', e.kind)
    badge.append(icon(e.kind))
    const title = h('span', (e.pinned ? '★ ' : '') + e.title)
    title.append(
      h(
        'small',
        (e.group ? e.group + ' / ' : '') +
          (e.child || e.members ? t('Shared / ', '共享 / ') : '') +
          dateText(today + n) +
          (e.deadline ? ' ' + e.deadline.slice(0, 5) : '') +
          '  /  ' +
          (e.enabled
            ? !state.mailReady
              ? t('Mail offline', '邮件未配置')
              : e.to || state.primary
                ? t('Reminders on', '已开启')
                : t('Email needed', '缺少邮箱')
            : t('Reminders off', '已暂停')),
      ),
    )
    row.append(
      badge,
      title,
      h(
        'b',
        e.kind === 'deadline' && deadlineAt(e) < Date.now() + delta
          ? t('Past due', '已截止')
          : e.countUp && today >= dayOf(e.date)
            ? '+' + (today - dayOf(e.date))
            : n === 0
              ? t('Today', '今天')
              : n < 0
                ? t('Past', '已结束')
                : n + ' ' + days(n),
      ),
    )
    $('list').append(row)
  }
}
function edit(e) {
  if (dirty && !confirm(t('Discard unsaved changes?', '放弃尚未保存的修改吗？'))) return
  fx.go('dates')
  load(e)
  if (matchMedia('(max-width: 820px)').matches) $('editor').scrollIntoView({ block: 'start' })
  $('title').focus({ preventScroll: true })
}
function preview() {
  const e = values(),
    now = nowAt(Date.now() + delta, e.zone),
    valid = validDate(e.date)
  const target = valid
      ? e.countUp && dayOf(e.date) <= now.day
        ? dayOf(e.date)
        : occurrence(e, now.day)
      : null,
    n = target - now.day
  const poster = $('poster')
  const kind = h(
    'span',
    e.kind === 'deadline' ? t('Deadline', '截止时间') : $('kind').selectedOptions[0].text,
    'tag',
  )
  kind.prepend(icon(e.kind))
  const number = h('div', '', 'count')
  if (!valid) number.textContent = '—'
  else if (n === 0) number.textContent = t('Today', '今天')
  else
    number.append(
      h('strong', Math.abs(n)),
      h('span', t(days(Math.abs(n)) + (n < 0 ? ' ago' : ' left'), n < 0 ? '天前' : '天后')),
    )
  number.classList.toggle('long', Math.abs(n) >= 1000)
  poster.replaceChildren(
    kind,
    h(
      'h2',
      e.title ||
        (e.date.endsWith('-01-01') ? t("New Year's Day", '元旦') : t('Untitled date', '待命名纪念日')),
    ),
    number,
    h('p', valid ? dateText(target, true) : t('Pick a date', '选择日期')),
  )
  show('settings', e.enabled)
  for (const el of $('settings').querySelectorAll('input,select')) el.disabled = !e.enabled
  show('custom', $('freq').value === 'custom')
  $('interval').disabled = !e.enabled || $('freq').value !== 'custom'
  $('interval').required = !$('interval').disabled
  show('leap', !e.lunar && e.yearly && e.date.endsWith('-02-29'))
  const sent = selected?.last
  const ok = validSchedule(e)
  const items = ok ? plan(e, now, 6, sent ? dayOf(sent.day) : null) : []
  set('scheduleTime', e.enabled ? zoneLabel(e.zone).replaceAll('_', ' ') : '')
  const box = $('plan')
  box.replaceChildren()
  const notice = !e.enabled
    ? t('Reminders are off. The countdown stays visible.', '提醒已关闭，仍可查看倒数。')
    : !ok
      ? t('Pick a valid date, time and reminder interval.', '请填写有效的日期、时间和提醒间隔。')
      : !items.length
        ? t('No more emails are scheduled for this date.', '此日期已没有待发送的提醒。')
        : ''
  if (notice) box.append(h('p', notice, 'hint'))
  for (const item of items.slice(0, 5)) {
    const line = h('div', '', 'planned')
    const before = item.before
    line.append(
      h('span', dateText(dayOf(item.day)) + '  ' + item.time),
      h(
        'span',
        e.kind === 'deadline'
          ? fx.relative(item.gap)
          : before
            ? t(`${before} ${days(before)} before`, '提前 ' + before + ' 天')
            : t('On the day', '当天'),
      ),
    )
    box.append(line)
  }
  if (items.length > 5)
    box.append(h('p', t('Showing the next five emails.', '仅列出最近的五封邮件。'), 'hint'))
  if (sent) {
    const status = {
      sent: t('Sent', '已发送'),
      sending: t('Sending', '发送中'),
      retry: t('Retry pending', '等待重试'),
      failed: t('Failed', '发送失败'),
      unknown: t('Delivery unconfirmed', '发送状态待确认'),
    }
    box.append(h('p', t('Last attempt', '上次发送') + '  ' + sent.day + ' / ' + status[sent.status], 'hint'))
  }
  set(
    'previewText',
    notice ||
      t('Next email on ', '下一封邮件将于 ') +
        dateText(dayOf(items[0].day)) +
        t(' at ', ' ') +
        items[0].time +
        ' ' +
        zoneLabel(e.zone) +
        t('', ' 发送'),
  )
  set(
    'status',
    !state.name
      ? t('Sign in to save your dates on this server.', '登录后在此服务器私密保存。')
      : e.enabled && !state.mailReady
        ? t('Mail delivery is off on this server.', '服务器尚未开通邮件。')
        : e.enabled && !e.to && !state.primary
          ? t('Verify an email to receive reminders.', '请验证收件邮箱。')
          : e.enabled
            ? t('Emails are in English.', '邮件将使用中文。')
            : t('No emails will be sent.', '已关闭邮件提醒。'),
  )
  fx.draw(e, now, valid)
}
function dialog(title, ...els) {
  set('dialogTitle', title)
  error('dialogError')
  $('dialogBody').replaceChildren(...els)
  if (!$('modal').open) $('modal').showModal()
  $('modal').scrollTop = 0
}
const close = () => $('modal').close()
$('close').onclick = close
function manage() {
  if (!state.name) {
    sessionStorage.setItem('days.manage', '1')
    return login()
  }
  if (!state.mailReady) return dialog(t('Email reminders', '邮件提醒'), h('p', $('mailSetup').textContent))
  const picker = h('div', '')
  if (state.primary) picker.append(h('p', state.primary + '  /  ' + t('Account email', '账号邮箱')))
  for (const email of state.addresses) {
    const row = h('div', '', 'subhead')
    row.append(
      h('span', email),
      button(
        t('Remove', '移除'),
        async () => {
          try {
            await api('forget', { email })
            await sync()
            const e = values(),
              changed = dirty
            if (e.to === email) e.to = ''
            load(e)
            dirty = changed
            manage()
          } catch (e) {
            error('dialogError', e.message)
          }
        },
        'danger',
      ),
    )
    picker.append(row)
  }
  const address = h('input', ''),
    code = h('input', ''),
    label = h('label', t('New email', '新邮箱'))
  address.type = 'email'
  address.name = 'email'
  address.autocomplete = 'email'
  address.placeholder = 'name@example.com'
  address.required = true
  label.append(address)
  code.placeholder = t('6-digit code', '6 位验证码')
  code.autocomplete = 'one-time-code'
  code.maxLength = 6
  code.inputMode = 'numeric'
  code.setAttribute('aria-label', code.placeholder)
  code.hidden = true
  const send = button(
    t('Send code', '发送验证码'),
    async () => {
      if (!address.reportValidity()) return
      const email = address.value.trim().toLowerCase()
      error('dialogError')
      send.disabled = true
      try {
        if (code.hidden) {
          await api('request', { email, locale: t('en', 'zh') })
          code.hidden = false
          address.readOnly = true
          code.focus()
          info.textContent = t('Enter the code within 10 minutes.', '请在 10 分钟内输入邮件中的验证码。')
          send.textContent = t('Verify and use', '验证并使用')
          again.hidden = false
        } else {
          await api('confirm', { email, code: code.value.trim() })
          const e = values()
          await sync()
          load({ ...e, to: email })
          dirty = true
          close()
          note(t('Verified. Save to apply this email.', '已验证，保存纪念日后生效。'))
        }
      } catch (e) {
        error('dialogError', e.message)
      } finally {
        send.disabled = false
      }
    },
    'primary',
  )
  const again = button(t('Change address or resend', '更换邮箱或重新发送'), manage)
  again.hidden = true
  const info = h(
    'p',
    t('We will send a verification code to this address.', '将向该地址发送一封验证邮件。'),
    'hint',
  )
  dialog(t('Manage emails', '管理邮箱'), picker, label, code, info, send, again)
}
async function signOut() {
  try {
    await api('logout', {})
    for (const k of ['days.draft', 'days.join', 'days.manage']) sessionStorage.removeItem(k)
    location.replace('/')
  } catch (e) {
    error('dialogError', e.message)
  }
}
$('account').onclick = () => {
  if (!state.name) return login()
  dialog(
    state.name,
    button(t('Manage emails', '管理邮箱'), manage, 'outline'),
    button(t('Switch account', '切换账号'), () => login(true, false), 'outline'),
    button(t('Sign out', '退出登录'), signOut, 'outline'),
  )
}
$('manage').onclick = manage
$('sort').onclick = () => {
  reverse = !reverse
  set('sort', reverse ? t('Farthest first', '从远到近') : t('Soonest first', '从近到远'))
  renderList()
}
$('new').onclick = () => edit(null)
$('search').oninput = $('filter').onchange = renderList
$('lang').onclick = () => {
  const data = loaded ? values() : null,
    changed = dirty
  zh = !zh
  localStorage.setItem('days.lang', t('en', 'zh'))
  if (!loaded) {
    location.reload()
    return
  }
  load(data)
  dirty = changed
}
$('delete').onclick = () => {
  dialog(
    selected.child ? t('Leave shared date?', '退出共享？') : t('Delete countdown?', '删除纪念日？'),
    h(
      'p',
      selected.title +
        ' — ' +
        t(
          'Your reminders, photos and memories for this date will be deleted.',
          '此项的个人提醒、照片和回忆将被删除。',
        ) +
        (selected.members ? t(' Sharing also ends for all members.', '所有成员的共享也将终止。') : ''),
    ),
    button(
      t('Delete', '确认删除'),
      async () => {
        try {
          await api('remove', { id: selected.id, revision: selected.revision })
          await sync()
          load(state.events[0])
          close()
          note(t('Deleted', '已删除'))
        } catch (e) {
          error('dialogError', e.message)
        }
      },
      'danger outline',
    ),
    button(t('Cancel', '取消'), close),
  )
}
$('form').oninput = (evt) => {
  dirty = true
  error('error')
  fx.handleInput(evt.target)
  if (evt.target === $('advance') && Number(evt.target.value) === 0) $('onDay').checked = true
  preview()
}
$('form').onsubmit = async (ev) => {
  ev.preventDefault()
  const e = values()
  if (!validSchedule(e) || !e.title) return error('error', 'invalid')
  if (!state.name) return login()
  $('save').disabled = true
  try {
    const { id } = await api('set', e)
    await sync()
    load(state.events.find((v) => v.id === id))
    note(e.deadline ? t('Deadline saved', '截止时间已保存') : t('Countdown saved', '纪念日已保存'))
    if (matchMedia('(max-width:820px)').matches) $('poster').scrollIntoView()
  } catch (err) {
    error('error', err.message)
  } finally {
    $('save').disabled = false
  }
}
$('watchIntro').onclick = () => window.open('https://days.kiyalab.com/#film', '_blank', 'noopener,noreferrer')
async function start() {
  const needsLogin = location.hash === '#login'
  const key = location.hash.match(/^#stop=([\w-]{43})$/)?.[1]
  const problem = new URLSearchParams(location.search).get('error')
  const join = location.hash.match(/^#join=([\w-]{43})$/)?.[1]
  if (join) sessionStorage.setItem('days.join', join)
  history.replaceState(null, '', '/')
  if (key)
    dialog(
      t('Pause this reminder?', '暂停这项提醒？'),
      h('p', t('You can resume emails by editing this date in Days.', '之后可在纪念日页面重新开启提醒。')),
      button(
        t('Pause emails', '暂停邮件'),
        async () => {
          try {
            await api('stop', { key })
            close()
            sessionStorage.setItem('days.paused', '1')
            location.reload()
          } catch (e) {
            error('dialogError', e.message)
          }
        },
        'primary',
      ),
    )
  try {
    await sync()
    if (sessionStorage.getItem('days.widget') && !needsLogin) {
      sessionStorage.removeItem('days.widget')
      if (state.name && !problem && !key && !join) {
        location.replace('/widget')
        return
      }
    }
    let draft
    const raw = sessionStorage.getItem('days.draft')
    if (raw && state.name) {
      sessionStorage.removeItem('days.draft')
      const x = JSON.parse(raw)
      if (x.expires > Date.now()) draft = x
    }
    const first = [...state.events].sort((a, b) => fx.compare(a) - fx.compare(b))[0]
    if (draft && !state.addresses.length) draft.enabled = false
    if (draft && state.addresses.length && !draft.to) draft.to = state.addresses[0]
    load(draft || first)
    dirty = !!draft
    if (draft) note(t('Review your settings and save.', '请核对设置并保存。'))
    if (state.name && sessionStorage.getItem('days.manage')) {
      sessionStorage.removeItem('days.manage')
      manage()
    }
    if (sessionStorage.getItem('days.paused')) {
      note(t('Emails paused', '邮件已暂停'))
      sessionStorage.removeItem('days.paused')
    }
    const invitation = sessionStorage.getItem('days.join')
    if (!key && invitation && !problem) {
      if (state.name) {
        sessionStorage.removeItem('days.join')
        fx.accept(invitation)
      } else
        dialog(
          t('Shared date', '共享纪念日'),
          h('p', t('Sign in to accept this invitation.', '请先登录再接受邀请。')),
          button(t('Sign in', '登录'), () => login(false, false), 'primary'),
        )
    }
    document.querySelector('.columns').hidden = false
    if (needsLogin && !state.name && !invitation) login()
    setInterval(fx.showTime, 1000)
    if (problem) error('notice', problem)
    setInterval(() => {
      preview()
      set('today', dateText(clock().day, true))
      renderList()
    }, 60000)
  } catch {
    error('notice', 'offline')
    $('notice').append(button(t('Reload', '刷新'), () => location.reload()))
  }
}
window.addEventListener('hashchange', () => {
  if (/^#(join|stop)=[\w-]{43}$/.test(location.hash)) location.reload()
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload()
})
const fx = features({
  $,
  state: () => state,
  selected: () => selected,
  t,
  h,
  set,
  button,
  options,
  show,
  edit,
  load,
  values,
  preview,
  dialog,
  close,
  note,
  error,
  sync,
  api,
  change: () => {
    dirty = true
  },
  dirty: () => dirty,
  ms: () => Date.now() + delta,
  blankDate: blank,
})
if (location.pathname === '/widget') import('./widget.mjs').then((m) => m.start())
else start()
