// Import this file in Scriptable. Paste the private widget URL into Parameter.
const link = String(args.widgetParameter || '').trim(),
  w = new ListWidget()
w.url = link.split('/read/')[0] + '/widget'
w.backgroundColor = new Color('#E7F2FF')
w.setPadding(15, 15, 15, 15)
function line(label, size, color = '#15315A') {
  const v = w.addText(label)
  v.font = Font.boldSystemFont(size)
  v.textColor = new Color(color)
  v.minimumScaleFactor = 0.58
  v.lineLimit = 2
}
try {
  if (!/^https:\/\/[a-zA-Z0-9.-]+(?::\d+)?\/read\/[a-zA-Z0-9_-]{43}\.json$/.test(link)) throw Error()
  const r = new Request(link)
  r.timeoutInterval = 10
  const d = await r.loadJSON()
  if (!d.title) throw Error()
  const zh = d.locale === 'zh'
  line(d.title, 17)
  w.addSpacer()
  if (d.deadline) {
    const timer = w.addDate(new Date(d.deadline))
    timer.applyTimerStyle()
    timer.font = Font.boldSystemFont(23)
    timer.textColor = new Color('#2056D3')
    timer.minimumScaleFactor = 0.5
  } else
    line(
      `${Math.abs(d.days)} ${zh ? (d.days < 0 ? '天前' : '天') : d.days < 0 ? 'days ago' : 'days'}`,
      25,
      '#2056D3',
    )
  w.addSpacer()
  line(d.date, 12)
  line(d.zone === 'Etc/GMT+12' ? 'UTC−12' : d.zone, 10, '#537294')
} catch {
  line('Kiya Days', 16)
  w.addSpacer()
  line('Check your connection or widget link.', 13)
}
w.refreshAfterDate = new Date(Date.now() + 900000)
Script.setWidget(w)
if (!config.runsInWidget) await w.presentSmall()
Script.complete()
