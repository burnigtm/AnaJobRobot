import { createTransport } from 'nodemailer'
import { day, finalState, mailRE, recipient, split, type Settings, type Draft, type Job } from './core'
import { renderPDF } from './docs'
import { Store, version } from './store'
export const attempts = (db: Store) =>
  db.jobs().filter((j) => j.attempt && day(j.attempt) === day()).length
export async function runDelivery(db: Store, id: string, send: () => Promise<string>) {
  const j = db.get(id)
  if (finalState(j) || j.attempt) throw Error('duplicate')
  j.status = 'sending'
  j.attempt = Date.now()
  if (j.source === 'joonow') j.application = { title: j.title, company: j.company }
  if (j.draft) j.snapshot = { name: db.settings().name, email: db.settings().email, draft: j.draft }
  db.save(j)
  try {
    j.receipt = await send()
    j.sentAt = Date.now()
    j.status = 'sent'
    j.history.push(new Date().toISOString() + ' · SMTP · ' + j.receipt)
  } catch {
    j.status = 'uncertain'
    throw Error('uncertain')
  } finally {
    db.save(j)
  }
}
export function holdRepeatRecipient(db: Store, j: Job) {
  const to = j.draft?.to.trim().toLowerCase()
  if (!to || !['review', 'ready'].includes(j.status) || finalState(j)) return false
  const cutoff = Date.now() - 30 * 86400000
  const recent = db
    .jobs()
    .some(
      (other) =>
        other.id !== j.id &&
        other.attempt &&
        other.attempt >= cutoff &&
        (other.snapshot?.draft.to ?? other.draft?.to)?.trim().toLowerCase() === to,
    )
  if (!recent) return false
  if (!j.flags?.includes('duplicate') || !j.confirmed) {
    j.status = 'review'
    j.flags = [...new Set([...(j.flags || []), 'duplicate'])]
    j.confirmed = true
    db.save(j)
  }
  return true
}
export function allowed(j: Job, c: Settings, automatic: boolean) {
  if (
    !c.live ||
    c.paused ||
    !c.verified ||
    !mailRE.test(c.email) ||
    !c.mailHost ||
    !j.draft ||
    j.attempt ||
    j.staleDraft ||
    !mailRE.test(j.draft.to) ||
    j.version !== version(j, c) ||
    Date.now() - j.seen >= 86400000 ||
    finalState(j) ||
    !['ready', 'review'].includes(j.status)
  )
    return false
  if (!automatic) return true
  return (
    c.auto &&
    j.status === 'ready' &&
    !j.near &&
    !j.confirmed &&
    j.draft.to === recipient(j) &&
    split(c.trusted).includes(j.draft.to) &&
    j.source !== 'manual' &&
    !j.flags?.length &&
    !!j.posted &&
    Date.now() - Date.parse(j.posted) < 7 * 86400000
  )
}
export async function messageFor(from: string, d: Draft) {
  return {
    from,
    to: d.to,
    subject: d.subject.replace(/[\r\n]/g, ' '),
    text: d.body,
    attachments: [{ filename: 'CV.pdf', content: await renderPDF(d.cv) }],
  }
}
export async function deliver(db: Store, id: string, rev: number, password: string, automatic: boolean) {
  const j = db.get(id),
    c = db.settings()
  if (!password || j.revision !== rev || !allowed(j, c, automatic) || attempts(db) >= c.limit)
    throw Error('blocked')
  if (automatic && holdRepeatRecipient(db, j)) throw Error('blocked')
  const credential = db.read('secret:mail', '')
  const d = j.draft!
  const smtp = createTransport({
    host: c.mailHost,
    port: c.mailPort,
    secure: c.mailPort === 465,
    requireTLS: true,
    auth: { user: c.mailUser || c.email, pass: password },
    connectionTimeout: 15000,
    socketTimeout: 30000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  const message = await messageFor(c.email, d)
  await smtp.verify()
  // No await between the final checks and runDelivery's durable reservation.
  const current = db.get(id),
    settings = db.settings()
  if (
    current.revision !== rev ||
    !allowed(current, settings, automatic) ||
    settings.mailHost !== c.mailHost ||
    settings.mailPort !== c.mailPort ||
    settings.mailUser !== c.mailUser ||
    db.read('secret:mail', '') !== credential ||
    (automatic && !settings.enabled.includes(current.source)) ||
    attempts(db) >= settings.limit ||
    (automatic && holdRepeatRecipient(db, current))
  )
    throw Error('blocked')
  await runDelivery(db, id, async () => {
    const info = await smtp.sendMail(message)
    if (!info.accepted.length) throw Error()
    return info.messageId
  })
}
