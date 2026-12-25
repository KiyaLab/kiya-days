import { zoneLabel } from '../public/schedule.mjs'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
const art = ['mark', 'balloons', 'lake'].map((name) => ({
  name,
  content: readFileSync(new URL('./' + name + '.png', import.meta.url)),
}))
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const table = 'role="presentation" border="0" cellpadding="0" cellspacing="0"'
const font = '-apple-system,BlinkMacSystemFont,Segoe UI,Arial,PingFang SC,Microsoft YaHei,sans-serif'
export function render(e, d, origin, sample) {
  const zh = e.locale === 'zh'
  const t = (en, cn) => (zh ? cn : en)
  const today = d.before === 0
  const when = zh
    ? today
      ? '就在今天'
      : `还有 ${d.before} 天`
    : today
      ? 'today'
      : `in ${d.before} day${d.before === 1 ? '' : 's'}`
  const deadline = e.kind === 'deadline'
  const remaining = deadline ? Math.max(0, Math.ceil((d.goal - d.at) / 60000)) : 0
  const duration =
    remaining === 0
      ? t('Due now', '现在截止')
      : d.gap && d.gap < 60
        ? t(d.gap + 's left', '还剩 ' + d.gap + ' 秒')
        : remaining < 60
          ? t(remaining + ' min left', '还剩 ' + remaining + ' 分钟')
          : remaining % 1440 === 0
            ? t(
                remaining / 1440 + (remaining === 1440 ? ' day left' : ' days left'),
                '还剩 ' + remaining / 1440 + ' 天',
              )
            : t(
                Math.floor(remaining / 60) + 'h ' + (remaining % 60) + 'm left',
                '还剩 ' + Math.floor(remaining / 60) + ' 小时 ' + (remaining % 60) + ' 分钟',
              )
  const label = deadline ? e.title + ' — ' + duration : zh ? `${e.title}，${when}` : `${e.title} is ${when}`
  const subject = '[Kiya Days] ' + label + (sample ? t(' (Test reminder)', '（新版测试）') : '')
  const date = new Date(d.target + 'T00:00:00Z')
  const format = (opts) =>
    new Intl.DateTimeFormat(t('en-US', 'zh-CN'), { timeZone: 'UTC', ...opts }).format(date)
  const full = format({ month: 'long', day: 'numeric', year: 'numeric' })
  const weekday = format({ weekday: 'long' })
  const zone =
    (deadline ? e.deadline + '  ' : '') +
    (e.zone && e.zone !== 'Asia/Shanghai' ? zoneLabel(e.zone) : t('Beijing time', '北京时间'))
  const manage = t('Manage dates', '管理纪念日')
  const home = origin + '/'
  const pause = t('Pause this reminder', '暂停这项提醒')
  const once = t(
    'This is a one-time test. No further reminders are scheduled for it.',
    '这是一封测试邮件，仅发送一次。',
  )
  if (!sample && !/^[A-Za-z0-9_-]{43}$/.test(e.stop || '')) throw Error('Missing pause link')
  const stop = sample ? '' : home + '#stop=' + e.stop
  const text = [
    label + t('.', '。'),
    `${full}  ${weekday} (${zone})`,
    '',
    manage,
    home,
    '',
    sample ? once : pause + '\n' + stop,
  ].join('\n')
  const uid = randomUUID().replaceAll('-', '')
  const cid = (name) => `${name}.${uid}@kiya-days.local`
  const attachments = art.map(({ name, content }) => ({
    filename: name + '.png',
    content,
    contentType: 'image/png',
    cid: cid(name),
    contentDisposition: 'inline',
  }))
  const suffix = t(d.before === 1 ? 'day left' : 'days left', '天后')
  const count = deadline
    ? esc(duration)
    : today
      ? t('Today', '今天')
      : `<span class="digits" style="font-size:98px;line-height:1;font-weight:750;letter-spacing:-3px;">${d.before}</span>&nbsp;<span class="unit" style="font-size:23px;line-height:1.3;font-weight:600;">${suffix}</span>`
  const html = `<!doctype html>
<html lang="${t('en', 'zh-CN')}"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>${esc(subject)}</title>
<style>
table{border-spacing:0;mso-table-lspace:0;mso-table-rspace:0}
body,table,td{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}
@media only screen and (max-width:530px){
.wrap{padding:20px 12px!important}
.top{padding-bottom:15px!important}
.brand{font-size:18px!important}
.caption{font-size:12px!important}
.lead{padding:25px 0 4px 21px!important}
.art{padding:16px 0 0!important}
.title{font-size:21px!important;line-height:1.35!important}
.count{font-size:36px!important;padding-top:8px!important}
.digits{font-size:60px!important;letter-spacing:-2px!important}
.unit{font-size:17px!important}
.details{padding:19px 20px 22px!important}
.date{font-size:21px!important}
.datebox,.action{display:block!important;width:100%!important;text-align:left!important}
.action{padding-top:16px!important}
.action a{display:block!important;text-align:center!important}
}
@media only screen and (max-width:380px){
.lead{padding-left:16px!important}
.digits{font-size:49px!important}
.unit{font-size:15px!important}
.title{font-size:19px!important}
}
</style></head>
<body style="margin:0;padding:0;background-color:#f4f7fc;font-family:${font};color:#172b49;">
<div style="display:none;visibility:hidden;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${esc(full)} ${weekday} (${zone})</div>
<table ${table} width="100%" bgcolor="#f4f7fc" style="width:100%;background-color:#f4f7fc;">
<tr><td align="center" class="wrap" style="padding:36px 16px;">
<!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]-->
<table ${table} width="100%" style="max-width:600px;width:100%;table-layout:fixed;">
<tr><td class="top" style="padding:0 4px 20px;">
<table ${table} width="100%"><tr>
<td width="42" valign="middle"><img src="cid:${cid('mark')}" width="34" height="34" alt="" style="border:0;display:block;"></td>
<td valign="middle" align="left" class="brand" style="color:#172b49;font:700 21px/27px ${font};letter-spacing:-.6px;">Kiya Days</td>
<td align="right" valign="middle" class="caption" style="font:500 14px/20px ${font};color:#506785;">${sample ? t('Test reminder', '测试提醒') : t('Date reminder', '纪念日提醒')}</td>
</tr></table></td></tr>
<tr><td bgcolor="#dcefff" style="background-color:#dcefff;border-radius:22px 22px 0 0;">
<table ${table} width="100%" style="width:100%;table-layout:fixed;">
<tr>
<td valign="middle" align="left" class="lead" style="padding:34px 0 0 36px;color:#123664;font-family:${font};">
<h1 class="title" dir="auto" style="font-family:${font};font-weight:650;font-size:28px;line-height:1.32;letter-spacing:-.4px;overflow-wrap:anywhere;word-break:break-word;margin:0;color:#153960;">${esc(e.title)}</h1>
<div class="count" style="padding-top:9px;font-family:${font};font-size:52px;font-weight:700;line-height:1.1;color:#0c3a76;">${count}</div>
</td>
<td width="46%" class="art" align="right" valign="middle" style="padding:19px 0 0;font-size:0;line-height:0;"><img width="276" src="cid:${cid('balloons')}" alt="" style="display:block;border:0;width:100%;height:auto;max-width:276px;"></td>
</tr>
<tr><td colspan="2" style="font-size:0;line-height:0;"><img src="cid:${cid('lake')}" width="600" alt="" style="display:block;width:100%;height:auto;max-width:600px;border:0;"></td></tr>
</table></td></tr>
<tr><td class="details" bgcolor="#ffffff" style="padding:24px 34px 26px;background-color:#ffffff;border:1px solid #dfe7f1;border-top:none;border-radius:0 0 22px 22px;">
<table ${table} width="100%"><tr>
<td valign="middle" align="left" class="datebox">
<div class="date" style="color:#132f52;font:700 24px/1.35 ${font};letter-spacing:-.4px;">${esc(full)}</div>
<div style="color:#506785;font:400 15px/1.6 ${font};padding-top:4px;">${weekday}&nbsp;&nbsp;${zone}</div>
</td>
<td class="action" valign="middle" align="right" style="padding-left:0;">
<a href="${esc(home)}" style="display:inline-block;border:1px solid #2056d3;background-color:#2056d3;border-radius:10px;padding:12px 20px;font:600 15px/20px ${font};color:#ffffff;text-decoration:none;mso-padding-alt:12px 20px;">${manage}</a>
</td>
</tr></table></td></tr>
<tr><td align="center" style="padding:22px 6px 8px;color:#546884;font:400 13px/22px ${font};">${sample ? once : `<a href="${esc(stop)}" style="color:#506785;text-decoration:underline;">${pause}</a>`}</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`
  return { subject, text, html, attachments }
}
