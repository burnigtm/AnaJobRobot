import { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import { defaults, identity, norm, finalState, day, type Job, type Posting, type Settings } from './core'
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
  add(p: Posting, existing = this.jobs()) {
    let keys = [identity(p.url), identity(p.applyUrl)].filter(Boolean)
    if (!keys.length) keys = ['manual:' + norm(p.company + p.title + p.description)]
    const old = existing.find((j) => keys.some((k) => j.aliases.includes(k)))
    if (old) {
      old.aliases = [...new Set([...old.aliases, ...keys])]
      old.origins = [...new Set([...old.origins, p.source])]
      if (!old.description && p.source === 'manual' && p.description && !finalState(old)) {
        old.description = p.description
        old.status = 'new'
        old.near = true
        old.version = undefined
        old.draft = undefined
      }
      if (old.source === p.source && !finalState(old)) {
        old.seen = Date.now()
        if (
          old.status === 'closed' ||
          version(old, defaults) !==
            version({ ...p, description: p.description || old.description }, defaults)
        ) {
          Object.assign(old, p, {
            description: p.description || old.description,
            status: old.status === 'skipped' && old.confirmed ? 'skipped' : 'new',
            draft: undefined,
            version: undefined,
            score: undefined,
            reason: undefined,
          })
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
    return this.db.prepare("SELECT id,value FROM items WHERE id NOT LIKE 'secret:%'").all()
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
