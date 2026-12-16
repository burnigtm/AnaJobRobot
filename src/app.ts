import Fastify from 'fastify'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import {
  type Source,
  type Settings,
  type Job,
  day,
  defaults,
  evaluate,
  finalState,
  posting,
  safeLink,
  sources,
} from './core'
import { analyze } from './ai'
import { collect } from './sources'
import { secret, saveSecrets } from './vault'
import { Store, currentJob, invalidate, version } from './store'
import { attempts, allowed, deliver, holdRepeatRecipient } from './delivery'
import { extract, renderPDF } from './docs'

export type Health = Partial<Record<Source, { time: number; count: number; error?: string }>>
export type State = {
  session: string
  jobs: Job[]
  settings: Settings
  usage: { tokens: number; cost: number }
  health: Health
  running: string
  lastRun: number
  api: boolean
  mail: boolean
  attempts: number
  message: string
}
function check(input: any): Settings {
  const c = { ...defaults }
  for (const k of Object.keys(defaults) as (keyof Settings)[]) {
    if (input[k] === undefined) continue
    const x = input[k]
    if (
      typeof x !== typeof defaults[k] ||
      (typeof x === 'string' && x.length > 50000) ||
      (typeof x === 'number' && (!Number.isFinite(x) || x < 0))
    )
      throw Error('settings')
    Object.assign(c, { [k]: x })
  }
  if (
    !Array.isArray(c.enabled) ||
    !c.enabled.every((k) => Object.hasOwn(sources, k) && k !== 'manual') ||
    !['deepseek-flash', 'deepseek-v4-pro'].includes(c.model) ||
    c.threshold > 100 ||
    !Number.isInteger(c.limit) ||
    c.limit > 100 ||
    (c.interval > 0 && c.interval < 30) ||
    ![465, 587].includes(c.mailPort) ||
    (c.live && (!c.limit || !c.mailHost || !c.email)) ||
    (c.verified && (!c.facts.trim() || !c.name.trim()))
  )
    throw Error('settings')
  return c
}
const errors = [
  'budget',
  'profile',
  'key',
  'evidence',
  'vault',
  'blocked',
  'uncertain',
  'duplicate',
  'missing',
  'stale',
  'settings',
  'busy',
  'format',
  'board',
  'portal',
  'paused',
  'file',
  'backup',
]
function reason(e: unknown) {
  const m = e instanceof Error ? e.message : ''
  return errors.includes(m) || /^(DeepSeek )?HTTP \d+$/.test(m) ? m : 'connection'
}
export function createApp(
  db: Store,
  port: number,
  root?: string,
  shutdown?: () => void,
  fetchSource: typeof collect = collect,
) {
  const app = Fastify({ bodyLimit: 64 * 1024 * 1024 }),
    session = randomUUID(),
    host = '127.0.0.1:' + port
  let running = '',
    message = '',
    busy = false,
    saving = false
  let health = db.read<Health>('sources', {})
  app.addHook('onRequest', async (req, reply) => {
    reply.headers({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    })
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== 'http://' + host) ||
      (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-session'] !== session)
    )
      return reply.code(403).send({ error: 'blocked' })
  })
  app.setErrorHandler((e, _req, rep) => {
    rep.code(400).send({ error: reason(e) })
  })
  if (root)
    for (const name of readdirSync(root)) {
      const type = (
        {
          js: 'application/javascript',
          css: 'text/css',
          html: 'text/html; charset=utf-8',
          woff2: 'font/woff2',
          svg: 'image/svg+xml',
        } as Record<string, string>
      )[name.split('.').pop()!]
      if (type)
        app.get(name === 'index.html' ? '/' : '/' + name, async (_, reply) =>
          reply.type(type).send(readFileSync(join(root, name))),
        )
    }
  function state(): State {
    const jobs = db.jobs().flatMap((row) => {
      const j = currentJob(row)
      if (!j) return []
      if (j.archived && finalState(j)) {
        // Archives created by older versions may have already lost their role.
        j.title =
          j.application?.title ||
          j.snapshot?.draft.subject ||
          j.draft?.subject ||
          'Joonow · ' + j.id.slice(0, 8)
        j.company = j.application?.company || ''
      }
      return [j]
    })
    return {
      session,
      jobs,
      settings: db.settings(),
      usage: db.usage(),
      health,
      running,
      lastRun: db.read('lastRun', 0),
      api: !!db.read('secret:api', ''),
      mail: !!db.read('secret:mail', ''),
      attempts: jobs.filter((j) => j.attempt && day(j.attempt) === day()).length,
      message,
    }
  }
  function classify(j: Job) {
    const r = evaluate(j, db.settings())
    j.flags = r.flags
    if (j.near) j.flags.push('duplicate')
    j.status = r.route === 'skip' ? 'skipped' : j.flags.length ? 'review' : 'new'
    db.save(j)
  }
  async function scan() {
    if (running || busy || saving) return
    const c = db.settings()
    if (c.paused) throw Error('paused')
    running = 'search'
    message = ''
    db.write('lastRun', Date.now())
    try {
      db.expire()
      const refreshed = new Set<string>()
      await Promise.all(
        c.enabled.map(async (source) => {
          try {
            const posts = await fetchSource(source, c)
            const jobs = db.jobs()
            db.db.exec('BEGIN IMMEDIATE')
            try {
              const ids = new Set(posts.map((post) => db.add(post, jobs)))
              for (const id of ids) {
                refreshed.add(id)
                const j = db.get(id)
                if (j.status === 'new') classify(j)
              }
              if (['greenhouse', 'backend', 'frontend'].includes(source))
                for (const j of jobs)
                  if (
                    j.source === source &&
                    !ids.has(j.id) &&
                    (source === 'greenhouse'
                      ? j.board && posts.boards?.includes(j.board)
                      : posts.complete) &&
                    !finalState(j)
                  ) {
                    if (j.confirmed && j.status === 'skipped') j.skippedByUser = true
                    j.status = 'closed'
                    db.save(j)
                  }
              db.db.exec('COMMIT')
            } catch (e) {
              db.db.exec('ROLLBACK')
              throw e
            }
            health[source] = { time: Date.now(), count: posts.length }
          } catch (e) {
            health[source] = { time: Date.now(), count: 0, error: reason(e) }
          }
          db.write('sources', health)
        }),
      )
      if (!c.verified || !db.read('secret:api', '')) return
      const credential = db.read('secret:api', '')
      const key = await secret(db, 'api')
      for (const row of db.jobs().sort((a, b) => b.at - a.at)) {
        const settings = db.settings()
        if (settings.paused || !settings.verified || saving || db.read('secret:api', '') !== credential)
          break
        try {
          let j = db.get(row.id)
          if (
            j.staleDraft ||
            j.failedVersion === version(j, settings) ||
            (j.source !== 'manual' && !refreshed.has(j.id)) ||
            !['new', 'review', 'ready'].includes(j.status) ||
            !j.description ||
            (!settings.enabled.includes(j.source) && j.source !== 'manual')
          )
            continue
          running = 'ai'
          await analyze(db, j.id, key)
          j = db.get(j.id)
          if (holdRepeatRecipient(db, j)) continue
          if (
            !saving &&
            refreshed.has(j.id) &&
            allowed(j, db.settings(), true) &&
            attempts(db) < db.settings().limit &&
            db.read('secret:mail', '')
          ) {
            running = 'send'
            await deliver(db, j.id, j.revision, await secret(db, 'mail'), true)
          }
        } catch (e) {
          message = reason(e)
          if (['evidence', 'blocked', 'stale', 'missing', 'duplicate'].includes(message)) continue
          break
        }
      }
    } finally {
      running = ''
    }
  }
  const timer = setInterval(() => {
    db.expire()
    const c = db.settings()
    if (c.interval && !c.paused && Date.now() - db.read('lastRun', 0) >= 60000 * c.interval)
      void scan().catch((e) => (message = reason(e)))
  }, 30000)
  timer.unref()
  app.addHook('onClose', async () => {
    clearInterval(timer)
  })
  app.get('/api/state', async () => state())
  app.get('/api/backup', async (_, reply) => {
    return reply
      .header('Content-Disposition', 'attachment; filename="AnaJobRobot-backup.json"')
      .send({ format: 1, rows: db.dump() })
  })
  app.get('/api/pdf/:id/:kind', async (req, reply) => {
    const { id, kind } = req.params as any,
      j = currentJob(db.get(id))
    if (!j?.draft) throw Error('missing')
    return reply
      .header(
        'Content-Disposition',
        'attachment; filename="' + (kind === 'cv' ? 'CV' : 'Letter') + '.pdf"',
      )
      .type('application/pdf')
      .send(await renderPDF(kind === 'cv' ? j.draft.cv : j.draft.letter))
  })
  app.post('/api/:cmd', async (req) => {
    const { cmd } = req.params as { cmd: string },
      b = req.body as any
    if (cmd === 'settings') {
      const c = check(b.settings)
      if (saving) throw Error('busy')
      if (b.api !== undefined || b.mail !== undefined) {
        if (busy || running === 'send') throw Error('busy')
        const before = db.settings()
        saving = true
        try {
          await saveSecrets(db, {
            api: b.api === undefined ? undefined : String(b.api).trim(),
            mail: b.mail === undefined ? undefined : String(b.mail),
          })
          const current = db.settings()
          if (before.paused !== current.paused) c.paused = current.paused
          if (before.locale !== current.locale) c.locale = current.locale
        } finally {
          saving = false
        }
      }
      db.write('settings', c)
      for (const j of db.jobs())
        if (
          !finalState(j) &&
          j.status !== 'closed' &&
          (j.version ?? j.failedVersion) !== version(j, c)
        ) {
          invalidate(j)
          if (j.confirmed) db.save(j)
          else classify(j)
        }
      message = ''
    } else if (cmd === 'pause') {
      db.write('settings', { ...db.settings(), paused: !db.settings().paused })
    } else if (cmd === 'locale') {
      db.write('settings', { ...db.settings(), locale: b.locale === 'en' ? 'en' : 'pt' })
    } else if (cmd === 'scan') {
      if (db.settings().paused) throw Error('paused')
      void scan().catch((e) => {
        message = reason(e)
      })
    } else if (cmd === 'extract') {
      const buffer = Buffer.from(b.data, 'base64')
      if (buffer.length > 6000000) throw Error('file')
      try {
        const text = await extract(buffer, b.name)
        if (text.trim()) return { text: text.slice(0, 45000) }
      } catch {}
      throw Error('file')
    } else if (cmd === 'import') {
      const p = z
        .object({
          title: z.string().trim().min(1).max(250),
          company: z.string().max(250).optional(),
          location: z.string().optional(),
          pay: z.string().optional(),
          description: z.string().min(1).max(50000),
          url: z.string().optional(),
          lang: z.enum(['pt', 'en']).optional(),
        })
        .parse(b)
      if (p.url && !safeLink(p.url)) throw Error('format')
      db.expire()
      let id = db.add(posting(p)),
        j = db.get(id)
      if (j.status === 'new') classify(j)
      return { ...state(), selected: id, existingApplication: finalState(j) }
    } else if (cmd === 'action') {
      const j = currentJob(db.get(b.id))
      if (!j) throw Error('missing')
      if (
        j.status === 'closed' &&
        b.action !== 'sent' &&
        !(j.sentAt && ['interview', 'offer', 'rejected'].includes(b.action))
      )
        throw Error('blocked')
      if (j.revision !== b.revision) throw Error('stale')
      if (b.action === 'send' || b.action === 'analyze') {
        if (b.action === 'analyze' && running) throw Error('busy')
        if (busy || saving) throw Error('busy')
        busy = true
        try {
          if (b.action === 'send') await deliver(db, j.id, j.revision, await secret(db, 'mail'), false)
          else {
            const key = await secret(db, 'api')
            if (db.get(j.id).revision !== j.revision) throw Error('stale')
            await analyze(db, j.id, key)
            holdRepeatRecipient(db, db.get(j.id))
          }
        } finally {
          busy = false
        }
      } else {
        if (j.status === 'sending') throw Error('busy')
        if (b.action === 'sent') {
          if (j.source === 'joonow' && !j.application) {
            if (!j.archived) j.application = { title: j.title, company: j.company }
            else if (b.application)
              j.application = z
                .object({ title: z.string().trim().max(250), company: z.string().trim().max(250) })
                .parse(b.application)
          }
          j.status = 'sent'
          j.sentAt ??= Date.now()
          j.receipt ??= 'manual'
        } else if (j.sentAt && ['interview', 'offer', 'rejected'].includes(b.action)) j.status = b.action
        else if (finalState(j)) throw Error('blocked')
        else if (b.action === 'skip') {
          j.status = 'skipped'
          j.skippedByUser = true
          j.confirmed = true
        } else if (b.action === 'review') {
          j.status = 'review'
          j.skippedByUser = false
          j.confirmed = true
        } else if (b.action === 'draft' && j.draft) {
          j.draft = z
            .object({
              cv: z.string().min(1),
              body: z.string().min(1),
              letter: z.string(),
              subject: z.string().min(1),
              to: z.string(),
              answers: z.string(),
            })
            .parse(b.draft)
          j.version = version(j, db.settings())
          j.staleDraft = false
          j.skippedByUser = false
          j.confirmed = true
          j.status = 'review'
        } else throw Error('blocked')
        j.history.push(new Date().toISOString() + ' · ' + b.action)
        db.save(j)
      }
    } else if (cmd === 'restore' || cmd === 'clear') {
      if (running || busy || saving) throw Error('busy')
      if (cmd === 'restore') {
        const backup = z
          .object({
            format: z.literal(1),
            rows: z.array(z.object({ id: z.string(), value: z.string() })),
          })
          .parse(b)
        for (const item of backup.rows) {
          const val = JSON.parse(item.value)
          if (item.id === 'settings') check(val)
          if (
            item.id.startsWith('job:') &&
            (!Array.isArray(val.aliases) ||
              !Array.isArray(val.origins) ||
              !val.id ||
              item.id !== 'job:' + val.id ||
              typeof val.title !== 'string' ||
              (val.url && !safeLink(val.url)) ||
              (val.applyUrl && !safeLink(val.applyUrl)))
          )
            throw Error('backup')
        }
        db.restore(backup.rows)
      } else db.restore([])
      health = db.read<Health>('sources', {})
      message = ''
    } else if (cmd === 'stop') {
      if (busy || running || saving) throw Error('busy')
      setTimeout(() => shutdown?.(), 300)
    } else throw Error('missing')
    return state()
  })
  return app
}
