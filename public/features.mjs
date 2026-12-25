import {
  lunarAt,
  lunarText,
  lunarDay,
  monthsOf,
  nowAt,
  instant,
  occurrence,
  dayOf,
  iso,
  standardZone,
  countdown,
  milestone,
  validDate,
  deadlineAt,
  validZone,
  zoneLabel,
} from './schedule.mjs'
export function features({
  $,
  state,
  selected,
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
  change,
  dirty,
  ms,
  blankDate,
}) {
  const zh = () => t(false, true),
    locale = () => t('en-US', 'zh-CN')
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || standardZone
  const today = () => nowAt(ms(), localZone).day
  const zones = [
    ...new Set([
      standardZone,
      localZone,
      'UTC',
      'Etc/GMT+12',
      'America/Los_Angeles',
      'America/New_York',
      'America/Toronto',
      'Europe/London',
      'Asia/Tokyo',
      'Asia/Singapore',
      'Europe/Paris',
      'Asia/Kolkata',
      ...Intl.supportedValuesOf('timeZone'),
    ]),
  ].filter(validZone)
  const zoneTime = (at, zone) => {
    const p = nowAt(at, zone)
    return p.stamp.replace('T', ' ') + ':' + p.seconds
  }
  const fmt = (day, opts = { year: 'numeric', month: 'short', day: 'numeric' }) =>
    new Intl.DateTimeFormat(locale(), { ...opts, timeZone: 'UTC' }).format(day * 86400000)
  const relative = (sec) => {
    if (!sec) return t('At deadline', '截止时')
    return [
      [86400, 'd', '天'],
      [3600, 'h', '小时'],
      [60, 'm', '分'],
      [1, 's', '秒'],
    ]
      .map(([n, en, cn]) => {
        const x = Math.floor(sec / n)
        sec %= n
        return x ? x + t(en, cn) : ''
      })
      .filter(Boolean)
      .join(' ')
  }
  const unique = (arr) => Array.from(new Set(arr))
  let deadline = false,
    multi = false,
    nodes = [],
    alerts = [],
    theme = 'lake',
    upload,
    cover,
    view = 'dates',
    cursor = today(),
    chosen = ''
  const styleNames = () => ({
    lake: t('Lake', '湖畔'),
    sunset: t('Sunset', '日落'),
    forest: t('Forest', '松林'),
    night: t('Night', '星夜'),
    photo: t('My photo', '我的照片'),
  })
  const title = () => values().title || $('poster').querySelector('h2')?.textContent || 'Kiya Days'
  function link(name, url, dl = false) {
    const a = h('a', name)
    a.href = url
    if (dl) a.download = ''
    else {
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
    }
    return a
  }
  function press(id, checked) {
    $(id).setAttribute('aria-pressed', String(checked))
  }
  const festivals = () => [
    ['1-1', t('Spring Festival', '春节')],
    ['1-15', t('Lantern Festival', '元宵节')],
    ['5-5', t('Dragon Boat Festival', '端午节')],
    ['7-7', t('Qixi Festival', '七夕')],
    ['8-15', t('Mid-Autumn Festival', '中秋节')],
    ['9-9', t('Double Ninth Festival', '重阳节')],
    ['12-8', t('Laba Festival', '腊八节')],
  ]
  $('festival').onchange = () => {
    const choice = festivals().find(([v]) => v === $('festival').value)
    if (!choice) return
    const [month, day] = choice[0].split('-').map(Number)
    const now = nowAt(ms(), $('zone').value).day,
      year = lunarAt(now).year
    const at = lunarDay(year, month, day)
    $('date').value = iso(at >= now ? at : lunarDay(year + 1, month, day))
    if (!$('title').value.trim() || festivals().some(([, name]) => name === $('title').value))
      $('title').value = choice[1]
    $('yearly').checked = true
    $('festival').value = ''
    lunarSync()
    touched()
  }
  function controls(e) {
    const holidays = t('Choose a traditional festival', '选择传统节日')
    options('festival', [['', holidays], ...festivals()], '')
    $('festival').setAttribute('aria-label', holidays)

    deadline = e.kind === 'deadline'
    multi = Array.isArray(e.nodes)
    nodes = e.nodes?.map((n) => ({ ...n })) || [7, 3, 1, 0].map((days) => ({ days, time: e.time || '09:00' }))
    alerts = e.alerts?.length || deadline ? [...(e.alerts || [])] : [604800, 86400, 21600, 3600, 600]
    theme = e.theme || 'lake'
    upload = e.upload
    cover = e.cover
    $('deadline').value = e.deadline || '23:59:59'
    $('exact').value = ''
    $('group').value = e.group || ''
    $('docs').value = e.links?.docs || ''
    $('overleaf').value = e.links?.overleaf || ''
    $('related').open = false
    for (const k of ['lunar', 'countUp', 'pinned']) $(k).checked = !!e[k]
    const z = e.zone || standardZone
    options(
      'zone',
      unique([z, ...zones]).map((k) => [
        k,
        k === 'Etc/GMT+12'
          ? 'UTC−12 / Anywhere on Earth'
          : k.replaceAll('_', ' ') + (k === localZone ? t(' (local)', '（本地）') : ''),
      ]),
      z,
    )
    const names = {
      connect: t('Calendars & widgets', '日历与组件'),
      regular: t('Date', '纪念日'),
      deadlineMode: t('Deadline', '截止时间'),
      deadlineLabel: t('Due time', '截止时刻'),
      lunarLabel: t('Lunar date', '农历'),
      countUpLabel: t('Count up', '正计时'),
      zoneLabel: t('Event time zone', '事件时区'),
      groupLabel: t('Group', '分组'),
      pinLabel: t('Pin to top', '置顶'),
      relatedTitle: t('Link Docs or Overleaf', '关联 Docs 或 Overleaf'),
      repeat: t('Interval', '固定间隔'),
      multiple: t('Custom times', '多个时间'),
      addMoment: t('Add', '添加'),
      style: t('Design', '外观'),
      export: t('Save poster', '导出海报'),
      memories: t('Memories', '回忆') + (e.memoryCount ? ' (' + e.memoryCount + ')' : ''),
      share: e.child ? t('Shared', '已共享') : t('Share', '共享') + (e.members ? ' (' + e.members + ')' : ''),
      history: t('Email history', '发信记录'),
      moonNote: t(
        'A missing leap month uses the regular month. Day 30 falls on day 29 in short months.',
        '无对应闰月时按同名平月，小月的三十按廿九。',
      ),
    }
    for (const [k, v] of Object.entries(names)) set(k, v)
    for (const [k, name] of Object.entries({
      lead: t('Days before', '提前天数'),
      nodeTime: t('Send time', '提醒时间'),
      exact: t('Exact reminder time', '指定提醒时刻'),
      ly: t('Lunar year', '农历年'),
      lm: t('Lunar month', '农历月'),
      ld: t('Lunar day', '农历日'),
      filter: t('Filter', '筛选'),
      search: t('Search dates', '搜索纪念日'),
    }))
      $(k).setAttribute('aria-label', name)
    $('search').placeholder = t('Search dates', '搜索纪念日')
    $('group').placeholder = t('Family, research…', '家人、科研等')
    $('lead').placeholder = t('Days', '天数')
    for (const k of ['history', 'memories', 'share']) show(k, !!e.id)
    $('groups').replaceChildren(
      ...unique([
        ...groups(),
        ...t(['Family', 'Friends', 'Research', 'Travel'], ['家人', '朋友', '科研', '旅行']),
      ]).map((g) => new Option(g, g)),
    )
    const f = $('filter').value
    options(
      'filter',
      [
        ['', t('All dates', '全部日期')],
        ['pin', t('Pinned', '置顶')],
        ['shared', t('Shared', '已共享')],
        ['deadline', t('Deadlines', '截止时间')],
        ...groups().map((g) => ['g/' + g, g]),
      ],
      f,
    )
    $('pages').replaceChildren(
      ...[
        ['dates', t('Dates', '纪念日')],
        ['month', t('Month', '月历')],
        ['year', t('Year', '年历')],
        ['timeline', t('Timeline', '时间线')],
      ].map(([k, v]) => {
        const el = button(v, () => go(k))
        el.dataset.view = k
        return el
      }),
    )
    show('views', true)
    go(view)
    if (e.child) set('delete', t('Leave', '退出共享'))
    set('timeLabel', t('Send time', '提醒时间'))
    lunarSync()
    paintNodes()
  }
  function groups() {
    return unique(
      state()
        .events.map((e) => e.group)
        .filter(Boolean),
    )
  }
  function extra() {
    let time = $('deadline').value
    if (time.length === 5) time += ':00'
    return {
      kind: deadline ? 'deadline' : $('kind').value,
      deadline: deadline ? time : null,
      alerts: deadline ? alerts : [],
      zone: $('zone').value || standardZone,
      lunar: !deadline && $('lunar').checked,
      yearly: !deadline && $('yearly').checked,
      countUp: !deadline && $('countUp').checked,
      pinned: $('pinned').checked,
      group: $('group').value.trim(),
      nodes: !deadline && multi ? nodes : null,
      theme,
      cover,
      upload,
      links: { docs: $('docs').value.trim(), overleaf: $('overleaf').value.trim() },
    }
  }
  function lunarSync(from = false) {
    if (!$('lunar').checked) return
    const date = $('date').value
    if (!validDate(date) && !from) return
    const l = from
      ? {
          year: +$('ly').value,
          month: Math.abs(+$('lm').value),
          leap: +$('lm').value < 0,
          day: +$('ld').value,
        }
      : lunarAt(dayOf(date))
    const months = monthsOf(l.year)
    const m =
      months.find((p) => p.month === l.month && p.leap === l.leap) ||
      months.find((p) => p.month === l.month) ||
      months[0]
    options(
      'ly',
      Array.from({ length: 301 }, (_, i) => [1899 + i, String(1899 + i)]),
      l.year,
    )
    options(
      'lm',
      months.map((p) => [
        (p.leap ? -1 : 1) * p.month,
        (p.leap ? t('Leap ', '闰') : '') + p.month + t('', '月'),
      ]),
      (m.leap ? -1 : 1) * m.month,
    )
    options(
      'ld',
      Array.from({ length: m.size }, (_, i) => [i + 1, String(i + 1) + t('', '日')]),
      Math.min(l.day, m.size),
    )
    if (from) $('date').value = iso(lunarDay(l.year, m.month, l.day, m.leap))
  }
  function paintNodes() {
    const e = extra()
    const preset = deadline ? [604800, 259200, 86400, 21600, 3600, 1800, 600, 300, 0] : [30, 14, 7, 3, 1, 0]
    const active = (n) => (deadline ? alerts.includes(n) : nodes.some((v) => v.days === n))
    $('offsets').replaceChildren(
      ...preset.map((n) => {
        const b = button(deadline ? relative(n) : n ? `${n}${t('d', '天')}` : t('Same day', '当天'), () => {
          if (!active(n) && (deadline ? alerts : nodes).length >= 20) return error('error', 'moment')
          if (deadline) alerts = active(n) ? alerts.filter((a) => a !== n) : [...alerts, n]
          else
            nodes = active(n)
              ? nodes.filter((v) => v.days !== n)
              : [...nodes, { days: n, time: $('time').value || '09:00' }]
          touched()
        })
        b.setAttribute('aria-pressed', String(active(n)))
        return b
      }),
    )
    const entries = deadline
      ? alerts.sort((a, b) => b - a)
      : nodes.sort((a, b) => b.days - a.days || a.time.localeCompare(b.time))
    $('added').replaceChildren(
      ...entries.map((n, i) => {
        const row = h('div', '', 'node')
        const at = deadline ? deadlineAt({ ...e, date: $('date').value }) - n * 1000 : NaN
        row.append(
          h(
            'span',
            deadline
              ? n
                ? t(relative(n) + ' before', '提前 ' + relative(n))
                : relative(n)
              : n.days
                ? t(n.days + (n.days === 1 ? ' day before' : ' days before'), '提前 ' + n.days + ' 天')
                : t('On the day', '当天'),
          ),
        )
        if (deadline) row.append(h('small', Number.isFinite(at) ? zoneTime(at, e.zone) : '—'))
        else {
          const input = h('input', '')
          input.type = 'time'
          input.value = n.time
          input.required = true
          input.setAttribute('aria-label', t('Reminder ', '提醒 ') + (i + 1))
          input.oninput = () => {
            n.time = input.value
          }
          row.append(input)
        }
        const remove = button('×', () => {
          entries.splice(i, 1)
          touched()
        })
        remove.setAttribute('aria-label', t('Remove reminder ', '删除提醒 ') + (i + 1))
        row.append(remove)
        return row
      }),
    )
    show('lead', !deadline)
    show('nodeTime', !deadline)
    show('exact', deadline)
    $('addRow').classList.toggle('exact', deadline)
    set(
      'whenHint',
      deadline
        ? t(
            'Pick a time in the event zone. Alerts move with the deadline. Up to 20.',
            '按事件时区添加，修改截止时间后按提前量同步移动。最多 20 个。',
          )
        : t(
            'Enter days before the date and a time. Use 0 for the same day. Up to 20.',
            '填写提前天数和发送时间，0 表示当天，最多 20 个。',
          ),
    )
  }
  function touched() {
    change()
    error('error')
    paintNodes()
    preview()
  }
  $('addMoment').onclick = () => {
    if (deadline) {
      const [d, time] = $('exact').value.split('T'),
        e = values(),
        diff = (deadlineAt(e) - instant(d, time, e.zone)) / 1000
      if (
        !Number.isInteger(diff) ||
        diff < 0 ||
        diff > 366 * 86400 ||
        alerts.includes(diff) ||
        alerts.length >= 20
      )
        return error('error', 'moment')
      alerts.push(diff)
      $('exact').value = ''
    } else {
      const days = $('lead').valueAsNumber,
        time = $('nodeTime').value
      if (
        !Number.isInteger(days) ||
        days < 0 ||
        days > 365 ||
        !time ||
        nodes.length >= 20 ||
        nodes.some((n) => n.days === days && n.time === time)
      )
        return error('error', 'moment')
      nodes.push({ days, time })
    }
    touched()
  }
  $('regular').onclick = () => {
    deadline = false
    touched()
  }
  $('deadlineMode').onclick = () => {
    deadline = true
    touched()
  }
  $('repeat').onclick = () => {
    multi = false
    touched()
  }
  $('multiple').onclick = () => {
    multi = true
    touched()
  }
  function handleInput(target) {
    if (['date', 'lunar'].includes(target.id)) lunarSync()
    if (['ly', 'lm', 'ld'].includes(target.id)) lunarSync(true)
    if (deadline && ['date', 'deadline', 'zone'].includes(target.id)) paintNodes()
  }
  function showTime() {
    if (deadline && $('timer')) {
      const e = values()
      if (Number.isFinite(deadlineAt(e))) set('timer', countdown(e, ms(), zh()))
    }
  }
  function draw(e, n, valid) {
    for (const id of ['deadlineBlock', 'kindBlock', 'whenFlags', 'moon', 'patterns', 'classic', 'many'])
      show(
        id,
        {
          deadlineBlock: deadline,
          kindBlock: !deadline,
          whenFlags: !deadline,
          moon: e.lunar,
          patterns: !deadline,
          classic: !deadline && !multi,
          many: deadline || multi,
        }[id],
      )
    $('deadline').required = deadline
    for (const k of ['regular', 'deadlineMode'])
      $(k).disabled = !!(selected()?.members || selected()?.child) && (k === 'regular') === deadline
    press('regular', !deadline)
    press('deadlineMode', deadline)
    press('repeat', !multi)
    press('multiple', multi)
    for (const el of $('classic').querySelectorAll('input,select')) if (multi || deadline) el.disabled = true
    for (const el of $('many').querySelectorAll('input'))
      if ((!multi && !deadline) || el.hidden) el.disabled = true
    const goal = deadline ? deadlineAt(e) : null
    set(
      'zoneHint',
      deadline
        ? Number.isFinite(goal)
          ? t('Your time  ', '本地时间  ') +
            zoneTime(goal, localZone) +
            '  /  ' +
            localZone +
            t('. Repeated hours use the first occurrence.', '。夏令时重复时刻取较早一次。')
          : t('This local time does not exist. Choose a different time.', '此时区不存在该时刻，请重新选择。')
        : t('Emails follow this zone, including daylight saving time.', '发送时间跟随此时区的夏令时变化。'),
    )
    const poster = $('poster')
    poster.dataset.theme = theme
    if (theme === 'photo' && (upload || cover)) {
      const img = h('img', '', 'backdrop')
      img.alt = ''
      img.src = upload || '/image/' + cover
      poster.prepend(img)
    }
    if (deadline) {
      const timer = poster.querySelector('.count')
      timer.id = 'timer'
      timer.textContent = Number.isFinite(goal) ? countdown(e, ms(), zh()) : '—'
      poster.querySelector('p').textContent = valid
        ? e.date + '  ' + e.deadline + '  /  ' + zoneLabel(e.zone)
        : '—'
      set('editing', selected() ? t('Edit deadline', '编辑截止时间') : t('New deadline', '新建截止时间'))
    } else {
      if (valid && e.lunar)
        poster.querySelector('p').append(h('span', lunarText(dayOf(e.date), zh()), 'secondary'))
      const text = valid ? milestone(e, n.day, zh()) : ''
      if (text) poster.append(h('div', text, 'mile'))
      set('editing', selected() ? t('Edit countdown', '编辑纪念日') : t('New countdown', '新建纪念日'))
    }
    $('links').replaceChildren()
    for (const s of ['docs', 'overleaf']) {
      const url = e.links[s]
      if (
        url &&
        url.startsWith('https://' + s + '.tsawke.com/') &&
        URL.parse(url)?.origin === 'https://' + s + '.tsawke.com'
      )
        $('links').append(link(s === 'docs' ? 'Tsawke Docs ↗' : 'Tsawke Overleaf ↗', url))
    }
    if (selected()?.child)
      set(
        'status',
        t(
          'Shared date. Your email, design and memories are private.',
          '共同维护日期。邮箱、外观和回忆仅自己可见。',
        ),
      )
    if (state().name && deadline) set('save', t('Save deadline', '保存截止时间'))
    else if (!deadline && state().name)
      set('save', selected() ? t('Save changes', '保存修改') : t('Save countdown', '保存纪念日'))
  }
  function matches(e) {
    const f = $('filter').value,
      q = $('search').value.trim().toLowerCase()
    return (
      (e.title + ' ' + (e.group || '')).toLowerCase().includes(q) &&
      (!f ||
        (f === 'pin' && e.pinned) ||
        (f === 'shared' && (e.child || e.members)) ||
        (f === 'deadline' && e.kind === 'deadline') ||
        f === 'g/' + e.group)
    )
  }
  function dayOfEvent(e, start) {
    return occurrence(e, start)
  }
  function compare(e) {
    const day = nowAt(ms(), e.zone).day
    const diff = e.kind === 'deadline' ? (deadlineAt(e) - ms()) / 86400000 : dayOfEvent(e, day) - day
    return (e.pinned ? -1000000 : 0) + (diff < 0 ? 300000 : 0) + Math.abs(diff)
  }
  function go(k) {
    view = k
    for (const el of $('pages').children) el.setAttribute('aria-pressed', String(el.dataset.view === view))
    show('calendar', view !== 'dates')
    if (state().events) document.querySelector('.columns').hidden = view !== 'dates'
    if (view !== 'dates') calendar()
  }
  function calendar() {
    const area = $('calendar'),
      head = h('div', '', 'calHead'),
      body = h('div', '', 'grid ' + view)
    const at = new Date(cursor * 86400000),
      y = at.getUTCFullYear(),
      m = at.getUTCMonth()
    const first = (year, month) => Date.UTC(year, month, 1) / 86400000
    const month = view === 'month',
      year = view === 'year'
    function step(n) {
      const d = month ? first(y, m + n) : first(y + n, m)
      if (d >= dayOf('1900-01-01') && d <= dayOf('2199-12-31')) cursor = d
      calendar()
    }
    head.append(
      h(
        'h2',
        month
          ? fmt(cursor, { year: 'numeric', month: 'long' })
          : year
            ? String(y)
            : t('Upcoming dates', '接下来的一年'),
      ),
      button(
        t('Today', '今天'),
        () => {
          cursor = today()
          calendar()
        },
        'outline',
      ),
    )
    if (month || year) {
      const back = button('‹', () => step(-1), 'outline'),
        next = button('›', () => step(1), 'outline')
      back.setAttribute('aria-label', t('Previous', '上一页'))
      next.setAttribute('aria-label', t('Next', '下一页'))
      head.append(back, next)
    }
    area.replaceChildren(head, body)
    const events = state().events
    function entries(from, to) {
      const out = []
      for (const e of events) {
        let d = dayOfEvent(e, from)
        while (d >= from && d < to) {
          out.push({ e, d })
          if (!e.yearly) break
          d = dayOfEvent(e, d + 1)
        }
      }
      return out.sort((a, b) => a.d - b.d || Number(!!b.e.pinned) - Number(!!a.e.pinned))
    }
    function open(e) {
      if (dirty() && !confirm(t('Discard unsaved changes?', '放弃尚未保存的修改吗？'))) return
      go('dates')
      load(e)
      $('poster').scrollIntoView({ block: 'nearest' })
    }
    if (!year && !month) {
      for (const { e, d } of entries(today(), today() + 366)) {
        const item = button('', () => open(e), 'upcoming')
        item.append(
          h('span', fmt(d)),
          h('strong', e.title),
          h('small', e.deadline ? e.deadline + '  ' + zoneLabel(e.zone) : d - today() + t(' days', ' 天')),
        )
        body.append(item)
      }
      if (!body.children.length)
        body.append(h('p', t('No dates in the next year.', '接下来的一年没有已保存的日期。'), 'hint'))
      return
    }
    for (const monthIndex of year ? Array.from({ length: 12 }, (_, i) => i) : [m]) {
      const start = first(y, monthIndex),
        end = first(y, monthIndex + 1)
      const cells = h('div', '', 'monthGrid'),
        section = h('section', ''),
        days = entries(start, end)
      if (year)
        section.append(
          button(fmt(start, { month: 'long' }) + '  (' + days.length + ')', () => {
            cursor = start
            go('month')
          }),
        )
      for (const w of t(
        ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        ['一', '二', '三', '四', '五', '六', '日'],
      ))
        cells.append(h('small', w))
      for (let i = 0; i < (((start + 3) % 7) + 7) % 7; i++) cells.append(h('span', ''))
      for (let d = start; d < end; d++) {
        const found = days.filter((row) => row.d === d),
          name = found.map((v) => v.e.title).join(' / ')
        const cell = h('div', '', 'cell' + (found.length ? ' hasDate' : '') + (d === today() ? ' today' : ''))
        const day = button(String(d - start + 1), () => {
          cursor = d
          if (year) return go('month')
          if (found.length === 1) return open(found[0].e)
          const add = button(
            t('Add date', '新建纪念日'),
            () => {
              close()
              open({ ...blankDate(), date: iso(d), title: '' })
            },
            'primary',
          )
          dialog(
            fmt(d),
            ...found.map(({ e }) =>
              button(
                e.title,
                () => {
                  close()
                  open(e)
                },
                'outline',
              ),
            ),
            add,
          )
        })
        day.title = fmt(d) + (name ? ' / ' + name : '')
        day.setAttribute('aria-label', day.title)
        cell.append(day)
        if (month)
          for (const { e } of found.slice(0, 3)) {
            const b = button(e.title, () => open(e), e.kind === 'deadline' ? 'chip deadline' : 'chip')
            b.title = e.title
            cell.append(b)
          }
        if (month && found.length > 3) cell.append(button('+' + (found.length - 3), () => day.click()))
        cells.append(cell)
      }
      section.append(cells)
      body.append(section)
    }
  }
  function safe(fn) {
    return async (event) => {
      const el = event?.currentTarget
      if (el) el.disabled = true
      try {
        await fn()
      } catch (e) {
        if ($('modal').open) error('dialogError', e.message)
        else error('error', e.message)
      } finally {
        if (el) el.disabled = false
      }
    }
  }
  const hint = (text) => h('p', text, 'hint')
  function pictureInput() {
    const input = h('input', '')
    input.type = 'file'
    input.accept = 'image/jpeg,image/png,image/webp'
    input.setAttribute('aria-label', t('Image', '图片'))
    return input
  }
  async function compress(file) {
    if (!file) return
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 12 * 1024 * 1024) throw Error('picture')
    const img = await createImageBitmap(file)
    try {
      const scale = Math.min(1, 1280 / Math.max(img.width, img.height)),
        canvas = h('canvas', '')
      canvas.width = img.width * scale
      canvas.height = img.height * scale
      const c = canvas.getContext('2d')
      c.drawImage(img, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.86, 0.72, 0.55, 0.35]) {
        const data = canvas.toDataURL('image/jpeg', quality)
        if (data.length < 500000) return data
      }
      throw Error('picture')
    } finally {
      img.close()
    }
  }
  $('style').onclick = () => {
    const pick = pictureInput(),
      swatches = h('div', '', 'swatches')
    for (const [id, text] of Object.entries(styleNames())) {
      if (id === 'photo' && !cover && !upload) continue
      const swatch = button(
        text,
        () => {
          theme = id
          close()
          change()
          preview()
        },
        'theme ' + id,
      )
      swatch.setAttribute('aria-pressed', String(theme === id))
      swatches.append(swatch)
    }
    const submit = button(
      t('Use this photo', '使用图片'),
      safe(async () => {
        const data = await compress(pick.files[0])
        if (!data) throw Error('picture')
        upload = data
        theme = 'photo'
        change()
        preview()
        close()
      }),
      'primary',
    )
    dialog(
      t('Card design', '卡片外观'),
      swatches,
      hint(
        t(
          'Choose an image up to 12 MB. Save the date to keep your design.',
          '选择 12 MB 以内的图片。保存纪念日后外观生效。',
        ),
      ),
      pick,
      submit,
    )
    if (cover || upload)
      $('dialogBody').append(
        button(
          t('Remove background', '移除背景'),
          () => {
            theme = 'lake'
            cover = null
            upload = null
            change()
            preview()
            close()
          },
          'danger',
        ),
      )
  }
  $('export').onclick = safe(async () => {
    const canvas = h('canvas', ''),
      w = (canvas.width = 1440),
      height = (canvas.height = 900),
      c = canvas.getContext('2d')
    const e = values(),
      dark = ['photo', 'night'].includes(theme)
    const colors = {
      lake: ['#e3f6ff', '#a9d6ff'],
      forest: ['#edfff1', '#91d9b8'],
      sunset: ['#fff6e5', '#ffb897'],
      night: ['#142e57', '#384087'],
      photo: ['#1d2c40', '#102c48'],
    }
    const grad = c.createLinearGradient(0, 0, w, height)
    colors[theme].forEach((v, i) => grad.addColorStop(i, v))
    c.fillStyle = grad
    c.fillRect(0, 0, w, height)
    if (theme === 'lake' || theme === 'photo') {
      const img = new Image()
      img.src = theme === 'lake' ? '/scene.svg' : upload || '/image/' + cover
      await img.decode()
      const scale = Math.max(w / img.width, height / img.height)
      c.drawImage(
        img,
        (w - img.width * scale) / 2,
        (height - img.height * scale) / 2,
        img.width * scale,
        img.height * scale,
      )
      c.fillStyle = dark ? '#001a3d99' : '#ecf7ff38'
      c.fillRect(0, 0, w, height)
    } else {
      c.fillStyle = '#ffffff40'
      c.beginPath()
      c.arc(1250, 208, 196, 0, 2 * Math.PI)
      c.fill()
      for (let i = 0; i < 3; i++) {
        c.beginPath()
        c.moveTo(0, 880)
        c.bezierCurveTo(630, 680 - i * 110, 840, 940, 1440, 530 + 110 * i)
        c.lineTo(w, height)
        c.lineTo(0, height)
        c.fill()
      }
    }
    c.fillStyle = dark ? '#fff' : '#12365b'
    const draw = (str, size, y, weight = 600) => {
      c.font = weight + ' ' + size + 'px Inter,"Microsoft YaHei",sans-serif'
      c.fillText(str, 100, y, w - 200)
    }
    draw('Kiya Days', 37, 108)
    draw(title(), 74, 303, 700)
    const count = $('poster').querySelector('.count')
    draw(
      Array.from(count.childNodes)
        .map((n) => n.textContent)
        .join(' '),
      deadline ? 113 : 154,
      510,
      750,
    )
    draw($('poster').querySelector('p').innerText.replaceAll('\n', '  '), 42, 635, 540)
    draw($('poster').querySelector('.mile')?.textContent || '', 30, 726, 480)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    const a = h('a', '')
    a.download = 'Kiya-Days-' + e.date + '.png'
    a.href = URL.createObjectURL(blob)
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 20000)
  })
  function copy(url) {
    const box = h('div', '', 'copy'),
      input = h('input', '')
    input.value = url
    input.readOnly = true
    input.setAttribute('aria-label', t('Private link', '私密链接'))
    input.onclick = () => input.select()
    const ctl = button(
      t('Copy link', '复制链接'),
      async () => {
        try {
          await navigator.clipboard.writeText(url)
          ctl.textContent = t('Copied', '已复制')
        } catch {
          input.select()
        }
      },
      'outline',
    )
    box.append(input, ctl)
    return box
  }
  async function history() {
    const { items } = await api('history', { id: selected().id })
    const result = {
      sent: t('Sent', '已发送'),
      retry: t('Retry pending', '等待重试'),
      sending: t('Sending', '发送中'),
      unknown: t('Unconfirmed', '待确认'),
      failed: t('Failed', '失败'),
    }
    dialog(
      t('Email history', '发信记录'),
      hint(t('Last 90 days, in your local time.', '最近 90 天，按本地时间显示。')),
    )
    if (!items.length) $('dialogBody').append(hint(t('No delivery attempts yet.', '暂无发信记录。')))
    for (const r of items) {
      const row = h('div', '', 'record')
      row.append(
        h('strong', result[r.status] || r.status),
        h('small', zoneTime(r.updated, localZone) + ' / ' + t('Attempts ', '尝试 ') + r.attempts),
      )
      if (r.content) {
        const detail = h('details', '')
        detail.append(h('summary', t('View email', '查看邮件')), h('strong', r.subject), h('p', r.content))
        row.append(detail)
      }
      if (r.reason)
        row.append(
          hint(
            r.reason === 'connection'
              ? t('Connection failed', '连接失败')
              : r.reason === 'unconfirmed'
                ? t('Delivery not confirmed', '投递未确认')
                : r.reason,
          ),
        )
      $('dialogBody').append(row)
    }
  }
  $('history').onclick = safe(history)
  async function journal(items) {
    const e = selected(),
      id = e.id
    if (!items) items = (await api('journal', { id })).items
    const date = h('input', ''),
      text = h('textarea', ''),
      pic = pictureInput()
    date.type = 'date'
    date.value = iso(today())
    date.setAttribute('aria-label', t('Memory date', '记录日期'))
    text.rows = 4
    text.maxLength = 2500
    text.placeholder = t('What happened that day?', '这一天发生了什么？')
    dialog(
      t('My memories', '我的回忆'),
      hint(t('Private, even when you share this date.', '即使共享纪念日，也只有你能看到回忆。')),
      date,
      text,
      pic,
      button(
        t('Add memory', '记录回忆'),
        safe(async () => {
          const r = await api('memory', {
            id,
            day: date.value,
            story: text.value,
            upload: await compress(pic.files[0]),
          })
          await journal(r.items)
        }),
        'primary',
      ),
    )
    e.memoryCount = items.length
    set('memories', t('Memories', '回忆') + (items.length ? ' (' + items.length + ')' : ''))
    for (const m of items) {
      const row = h('article', '', 'record')
      row.append(h('strong', m.day), h('p', m.story))
      if (m.photo) {
        const img = h('img', '')
        img.alt = m.day
        img.loading = 'lazy'
        img.src = '/image/' + m.photo
        row.append(img)
      }
      row.append(
        button(
          t('Delete memory', '删除回忆'),
          safe(async () => {
            if (confirm(t('Delete this memory permanently?', '永久删除这条回忆？')))
              await journal((await api('memory', { id, remove: m.id })).items)
          }),
          'danger',
        ),
      )
      $('dialogBody').append(row)
    }
  }
  $('memories').onclick = safe(() => journal())
  async function share() {
    const e = selected(),
      id = e.id
    const note = hint(
      t(
        'Members can change the name, date, time zone and project links. Email settings, groups, designs and memories stay private.',
        '成员可共同修改名称、日期、时区和项目链接。收件设置、分组、外观和回忆各自私有。',
      ),
    )
    if (e.child)
      return dialog(
        t('Shared with me', '与我共享'),
        note,
        button(
          t('Leave shared date', '退出共享'),
          () => {
            close()
            $('delete').click()
          },
          'danger',
        ),
      )
    const { people, until } = await api('roster', { id })
    e.members = people.length
    set('share', t('Share', '共享') + (people.length ? ' (' + people.length + ')' : ''))
    preview()
    const area = h('div', '', 'invite')
    dialog(
      t('Share date', '共享纪念日'),
      note,
      hint(
        t(
          'A single-use invitation expires after 24 hours. Only a signed-in Days user can accept it. Creating a link replaces the previous one.',
          '邀请 24 小时内单次有效，仅限已登录的 Days 用户。新链接会使旧链接失效。',
        ),
      ),
      area,
    )
    function present(url) {
      area.replaceChildren()
      if (url) area.append(copy(url))
      else if (until) area.append(hint(t('An unused invitation is active.', '有一条未使用的邀请。')))
      area.append(
        button(
          t('Create invitation', '生成邀请'),
          safe(async () => present((await api('invite', { id })).url)),
          'primary',
        ),
      )
      if (url || until)
        area.append(
          button(
            t('Cancel invite', '取消邀请'),
            safe(async () => {
              await api('invite', { id, cancel: true })
              await share()
            }),
            'danger',
          ),
        )
    }
    present()
    for (const member of people) {
      const row = h('div', '', 'subhead')
      row.append(
        h('strong', member.name),
        button(
          t('Remove', '移除'),
          safe(async () => {
            if (!confirm(t('Remove this member from the date?', '将这位成员移出纪念日？'))) return
            await api('revoke', { id, child: member.id })
            await share()
          }),
          'danger',
        ),
      )
      $('dialogBody').append(row)
    }
  }
  $('share').onclick = safe(share)
  function accept(key) {
    dialog(
      t('Join shared date?', '加入共享纪念日？'),
      hint(
        t(
          'Your name will be visible to the owner. Emails start paused. You can edit the date together.',
          '所有者能看到你的显示名称。加入后可以一起编辑，邮件提醒默认关闭。',
        ),
      ),
      button(
        t('Join date', '加入共享'),
        safe(async () => {
          const r = await api('join', { key, locale: t('en', 'zh') })
          await sync()
          load(state().events.find((e) => e.id === r.id))
          close()
          note(t('Shared date added', '已加入共享'))
        }),
        'primary',
      ),
    )
  }
  function connect() {
    const e = selected()
    const section = h('div', '', 'feeds')
    async function create(id) {
      const r = await api('subscribe', id ? { id } : {})
      state().feeds.unshift({ id: r.id, entry: id, created: ms() })
      showKeys(r.url)
    }
    function showKeys(url) {
      section.replaceChildren()
      if (url)
        section.append(
          hint(t('Copy now. This private link is displayed once.', '请立即复制，此私密链接仅显示一次。')),
          copy(url),
        )
      for (const f of state().feeds) {
        const row = h('div', '', 'subhead')
        row.append(
          h(
            'span',
            (f.entry
              ? state().events.find((v) => v.id === f.entry)?.title || t('Widget', '组件')
              : t('All dates', '全部日期')) +
              ' / ' +
              zoneTime(f.created, localZone).slice(0, 16),
          ),
          button(
            t('Revoke', '撤销'),
            safe(async () => {
              await api('subscribe', { remove: f.id })
              state().feeds = state().feeds.filter((v) => v.id !== f.id)
              showKeys()
            }),
            'danger',
          ),
        )
        section.append(row)
      }
    }
    const hintText = t(
      'Anyone with a link can read titles and dates until you revoke it. Photos, project links and email addresses stay private.',
      '持有链接的人可读取标题和日期，撤销后失效。照片、项目链接和邮箱不会出现在订阅中。',
    )
    dialog(t('Calendars & widgets', '日历与组件'), hint(hintText), section)
    const add = (...nodes) => $('dialogBody').append(...nodes)
    if (state().name) {
      showKeys()
      add(
        h('h3', t('Calendar subscription', '订阅日历')),
        hint(
          t(
            'In Apple Calendar, Google Calendar or Outlook, add a calendar from a URL and paste the link below.',
            '在 Apple 日历、Google 日历或 Outlook 中选择通过网址添加日历，粘贴订阅地址。',
          ),
        ),
        button(
          t('Create calendar link', '生成日历订阅链接'),
          safe(() => create(null)),
          'outline',
        ),
      )
    } else
      add(
        button(
          t('Sign in to connect', '登录后连接'),
          () => {
            close()
            $('account').click()
          },
          'primary',
        ),
      )
    add(
      h('h3', t('Live countdown', '桌面倒计时')),
      hint(
        t(
          'Open the compact view and add it to your home screen. To replace the new tab in Chrome or Edge, enable Developer mode in Extensions and load the tools/newtab folder from the project.',
          '打开精简视图后可添加到手机主屏幕。在 Chrome 或 Edge 的扩展管理中打开开发者模式，加载项目中的 tools/newtab 目录即可替换新标签页。',
        ),
      ),
      link(t('Open compact view ↗', '打开精简视图 ↗'), '/widget'),
    )
    add(
      h('h3', t('Phone widget', '手机小组件')),
      hint(
        t(
          'Use a calendar widget with the subscription above. On iPhone, import Days.js into Scriptable, select Days in the widget and paste the private widget link into Parameter.',
          '可将订阅日历添加到系统日历组件。iPhone 还可将 Days.js 导入 Scriptable，在组件中选 Days，把当前日期的专属链接填入 Parameter。',
        ),
      ),
      link(t('Download Days.js', '下载 Days.js'), '/Days.js', true),
    )
    if (e?.id)
      add(
        button(
          t('Widget link for ', '生成专属链接 ') + e.title,
          safe(() => create(e.id)),
          'outline',
        ),
      )
    else add(hint(t('Select a saved date for a private widget link.', '选择已保存的日期后可生成专属链接。')))
  }
  $('connect').onclick = connect
  return { controls, extra, draw, showTime, matches, handleInput, compare, go, accept, relative, localZone }
}
