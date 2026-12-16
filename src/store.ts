import { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import {
  defaults,
  identity,
  norm,
  posting,
  finalState,
  day,
  type Job,
  type Posting,
  type Settings,
} from './core'
export const version = (j: Posting, c: Settings) =>
  createHash('sha256')
    .update(
      JSON.stringify([
        j.title,
        j.company,
        j.description,
        j.url,
        j.applyUrl,
        j.location,
        j.pay,
        j.lang,
        c.name,
        c.email,
        c.links,
        c.facts,
        c.answers,
        c.verified,
        c.roles,
        c.required,
        c.preferred,
        c.level,
        c.excluded,
        c.location,
        c.remoteOnly,
        c.contract,
        c.minSalary,
        c.currency,
        c.period,
        c.threshold,
        c.model,
      ]),
    )
    .digest('hex')
// A manual review decision outlives the match that prompted it.
export function invalidate(j: Job) {
  if (j.confirmed && j.draft) j.staleDraft = true
  else j.draft = undefined
  if (!j.confirmed) j.status = 'new'
  else j.status = j.skippedByUser || j.status === 'skipped' ? 'skipped' : 'review'
  j.version = undefined
  j.failedVersion = undefined
  j.error = undefined
  j.flags = undefined
  j.score = undefined
  j.reason = undefined
}
const pastedText = (j: Job) =>
  j.userDescription ?? (j.near && j.origins.includes('manual') ? j.description : '')
const fingerprint = (key: string) => createHash('sha256').update(key).digest('hex')
// The dashboard, backups and cleanup use the same redaction and revision.
// Reading a projected archive must not change the stored job.
export function currentJob(j: Job): Job | undefined {
  if (j.source !== 'joonow' || j.archived || Date.now() - j.seen < 86400000) return j
  const description = pastedText(j)
  const final = finalState(j)
  if (!description && !j.confirmed && !final && !j.attempt) return undefined
  return {
    ...posting({ source: 'joonow', title: 'Joonow', description }),
    id: j.id,
    at: j.at,
    seen: j.seen,
    revision: j.revision + 1,
    origins: j.origins,
    archived: true,
    near: j.near,
    skippedByUser: j.skippedByUser ?? (j.confirmed && j.status === 'skipped'),
    aliases: [...new Set([...(j.aliasHashes ?? []), ...j.aliases.map(fingerprint)])],
    history: j.history,
    status: final ? j.status : 'closed',
    confirmed: j.confirmed,
    userDescription: description,
    previousDescription: j.previousDescription,
    draft: j.confirmed || final ? j.draft : undefined,
    receipt: j.receipt,
    attempt: j.attempt,
    sentAt: j.sentAt,
    snapshot: j.snapshot,
    // Older submissions predate the separate local application record.
    application: final ? (j.application ?? { title: j.title, company: j.company }) : undefined,
  }
}
export class Store {
  db: DatabaseSync
  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(
      'PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, value TEXT NOT NULL); PRAGMA user_version=1',
    )
    for (let j of this.jobs())
      if (j.status === 'sending') {
        j.status = 'uncertain'
        this.save(j)
      }
  }
  read<T>(id: string, fallback: T): T {
    let row = this.db.prepare('SELECT value FROM items WHERE id=?').get(id)
    return row ? JSON.parse(String(row.value)) : fallback
  }
  write(id: string, value: unknown) {
    this.db.prepare('INSERT OR REPLACE INTO items VALUES(?,?)').run(id, JSON.stringify(value))
  }
  settings(): Settings {
    return { ...defaults, ...this.read('settings', {}) }
  }
  jobs(): Job[] {
    return this.db
      .prepare("SELECT value FROM items WHERE id LIKE 'job:%' ORDER BY rowid DESC")
      .all()
      .map((r) => JSON.parse(String(r.value)))
  }
  get(id: string): Job {
    const j = this.read<Job | null>('job:' + id, null)
    if (!j) throw Error('missing')
    return j
  }
  save(j: Job) {
    j.revision++
    this.write('job:' + j.id, j)
  }
  expire() {
    for (const j of this.jobs()) {
      if (j.status === 'sending') continue
      const current = currentJob(j)
      if (current === j) continue
      if (current) this.write('job:' + j.id, current)
      else this.db.prepare('DELETE FROM items WHERE id=?').run('job:' + j.id)
    }
  }
  add(p: Posting, existing = this.jobs()) {
    let keys = [identity(p.url), identity(p.applyUrl)].filter(Boolean)
    if (!keys.length) keys = ['manual:' + norm(p.company + p.title + p.description)]
    const hashes = keys.map(fingerprint)
    const old = existing.find(
      (j) =>
        (j.archived ? hashes : keys).some((k) => j.aliases.includes(k)) ||
        (j.aliasHashes && hashes.some((k) => j.aliasHashes!.includes(k))),
    )
    if (old) {
      if (finalState(old) && (old.archived || p.source === 'manual')) return old.id
      if (old.archived) {
        old.archived = false
        old.aliasHashes = old.aliases
        old.aliases = []
        if (p.source !== old.source) {
          // A new paste supersedes the old input, never the saved application draft.
          if (old.userDescription && old.userDescription !== p.description)
            old.previousDescription = old.userDescription
          Object.assign(old, p)
          old.userDescription = p.source === 'manual' ? p.description : undefined
          old.confirmed = true
          if (p.source === 'manual') old.skippedByUser = false
          invalidate(old)
        }
      }
      if (old.source === 'joonow') old.userDescription = pastedText(old)
      old.aliases = [...new Set([...old.aliases, ...keys])]
      old.origins = [...new Set([...old.origins, p.source])]
      if (!old.description && p.source === 'manual' && p.description && !finalState(old)) {
        old.description = old.userDescription = p.description
        old.near = true
        invalidate(old)
      }
      if (old.source === p.source && !finalState(old)) {
        old.seen = Date.now()
        if (p.board) old.board = p.board
        const description = old.userDescription || p.description || old.description
        if (
          old.status === 'closed' ||
          version(old, defaults) !== version({ ...p, description }, defaults)
        ) {
          Object.assign(old, p, { description })
          invalidate(old)
        }
      }
      this.save(old)
      return old.id
    }
    const near =
      !!p.company &&
      existing.some((j) => norm(j.company) === norm(p.company) && norm(j.title) === norm(p.title))
    const j: Job = {
      ...p,
      aliases: keys,
      userDescription: p.source === 'joonow' ? '' : undefined,
      id: randomUUID(),
      at: Date.now(),
      seen: Date.now(),
      status: 'new',
      origins: [p.source],
      near,
      history: [],
      revision: 0,
    }
    this.save(j)
    existing.push(j)
    return j.id
  }
  usage() {
    return this.read('usage:' + day(), { cost: 0, tokens: 0 })
  }
  dump() {
    const rows = this.db.prepare("SELECT id,value FROM items WHERE id NOT LIKE 'secret:%'").all()
    return rows.flatMap((row) => {
      if (!String(row.id).startsWith('job:')) return [row]
      const original = JSON.parse(String(row.value))
      const job = currentJob(original)
      if (!job) return []
      return [job === original ? row : { id: row.id, value: JSON.stringify(job) }]
    })
  }
  restore(rows: { id: string; value: string }[]) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.exec('DELETE FROM items')
      for (const r of rows) {
        if (!/^(job:|usage:|settings$|sources$|lastRun$)/.test(r.id)) continue
        const val = JSON.parse(r.value)
        if (r.id.startsWith('job:') && val.status === 'sending') val.status = 'uncertain'
        this.write(r.id, val)
      }
      this.write('settings', { ...this.settings(), paused: true, live: false, auto: false, interval: 0 })
      this.db.exec('COMMIT')
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  close() {
    this.db.close()
  }
}
