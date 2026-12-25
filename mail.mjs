import nodemailer from 'nodemailer'
import { render } from './email/reminder.mjs'
export function makeMailer(env) {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass, SMTP_FROM: from } = env
  const port = Number(env.SMTP_PORT || 465)
  if (!host && !user && !pass && !from) return null
  if (
    !host ||
    !user ||
    !pass ||
    !/^[^@\s,;<>]+@[^@\s,;<>]+$/.test(from || '') ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw Error('Check the SMTP settings in .env')
  const smtp = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user, pass },
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 25000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  return {
    verify: () => smtp.verify(),
    async send(message) {
      const r = await smtp.sendMail({ ...message, from: { name: 'Kiya Days', address: from } })
      if (!r.accepted.length) throw Error('Message declined')
      return { accepted: r.accepted.length, responseCode: Number(r.response?.slice(0, 3)) }
    },
  }
}
export function verification(to, code, locale) {
  const cn = locale === 'zh'
  return {
    to,
    subject: cn ? '验证你的 Kiya Days 提醒邮箱' : 'Verify your Kiya Days email',
    text: cn
      ? `请在 Kiya Days 输入验证码 ${code}，确认用此邮箱接收纪念日提醒。验证码 10 分钟内有效。\n\n如果你没有申请添加邮箱，请忽略这封邮件。`
      : `Enter ${code} in Kiya Days to receive reminders at this address. The code expires in 10 minutes.\n\nIf you didn't request this, ignore this email.`,
  }
}
export function reminder(e, d, to, origin, { sample = false } = {}) {
  return {
    to,
    ...render(e, d, origin, sample),
    messageId: `<days-${e.id}${e.nodes || e.kind === 'deadline' ? '-' + d.at : ''}-${d.day}@${new URL(origin).hostname}>`,
  }
}
