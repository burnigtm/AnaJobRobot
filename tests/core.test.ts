import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate, defaults, posting, identity, profileLines, assemble } from '../src/core'
import { validateMatch } from '../src/validation'
import { Store } from '../src/store'
import { renderPDF, extract } from '../src/docs'
import { parseSource } from '../src/sources'
import { runDelivery } from '../src/delivery'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const cfg = {
  ...defaults,
  required: 'react',
  preferred: 'AWS',
  roles: 'developer',
  name: 'Ana',
  email: 'ana@example.org',
  verified: true,
  facts: 'Construí APIs || Built APIs\nReact',
  trusted: 'jobs@example.com',
  live: true,
  auto: true,
}
const job = posting({
  title: 'React developer',
  company: 'Demo',
  location: 'Brazil',
  description: 'Remote Brazil. Apply by email jobs@example.com',
  url: 'https://example.com/jobs/2',
  lang: 'en',
})
test('Brazil residency, salary, preferences and required conditions', () => {
  assert.equal(evaluate(job, cfg).route, 'eligible')
  assert.equal(evaluate({ ...job, location: 'USA', description: 'Remote US only' }, cfg).route, 'skip')
  assert.equal(
    evaluate({ ...job, location: 'Remote', description: 'Global product' }, cfg).route,
    'review',
  )
  assert.equal(
    evaluate({ ...job, location: 'Remote worldwide', description: 'Remote worldwide' }, cfg).route,
    'eligible',
  )
  assert.equal(evaluate(job, { ...cfg, minSalary: 10000 }).route, 'review')
  assert.equal(evaluate(job, { ...cfg, required: 'Java' }).route, 'review')
  assert.equal(
    evaluate({ ...job, description: 'On-site only' }, { ...cfg, remoteOnly: true }).route,
    'skip',
  )
  assert.equal(
    evaluate({ ...job, description: 'Remote Brazil PJ' }, { ...cfg, contract: 'CLT' }).route,
    'skip',
  )
})
test('URL identity preserves job ids and ignores tracking', () => {
  assert.equal(identity(job.url), identity(job.url + '?utm_source=info'))
  assert.notEqual(identity(job.url + '?id=1'), identity(job.url + '?id=2'))
})
test('candidate content must be grounded in verified bilingual facts', async () => {
  assert.equal(profileLines(cfg.facts, 'en')[0], 'Built APIs')
  const result = {
    score: 92,
    reason: 'React developer',
    facts: [0, 1],
    evidence: ['React'],
    missing: [],
    questions: [],
    language: 'en',
  }
  assert.throws(() => validateMatch({ ...result, facts: [10] }, cfg, job))
  assert.throws(() => validateMatch({ ...result, evidence: ['Kubernetes'] }, cfg, job))
  let draft = assemble(job, cfg, validateMatch(result, cfg, job))
  assert.match(draft.cv, /Built APIs/)
  const pdf = await renderPDF('Ana Silva\nSão Paulo • Experiência\n' + draft.cv)
  assert.match(await extract(pdf, 'cv.pdf'), /São Paulo/)
})
test('GitHub issues exclude PRs, Lever, Greenhouse and Joonow keep apply links', () => {
  assert.equal(
    parseSource('backend', [{ pull_request: {} }, { title: 'React', html_url: job.url, body: 'React' }])
      .length,
    1,
  )
  assert.equal(
    parseSource('lever', [
      {
        text: 'Role',
        hostedUrl: job.url,
        applyUrl: job.url + '/apply',
        categories: { location: 'Brazil' },
      },
    ])[0].applyUrl,
    job.url + '/apply',
  )
  assert.equal(
    parseSource('greenhouse', {
      jobs: [{ title: 'Engineer', absolute_url: job.url, content: '&lt;p&gt;São Paulo&lt;/p&gt;' }],
    })[0].description,
    'São Paulo',
  )
  assert.equal(
    parseSource('joonow', { data: [{ url: job.url, applyUrl: job.url + '/apply', title: 'Role' }] })[0]
      .applyUrl,
    job.url + '/apply',
  )
})
test('restart preserves duplicate guard and uncertain deliveries', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'ana-')), 'test.db')
  let db = new Store(file)
  const id = db.add(job)
  assert.equal(db.add({ ...job, url: job.url + '?utm_campaign=1' }), id)
  assert.equal(db.jobs().length, 1)
  let calls = 0
  const send = async () => {
    calls++
    throw Error('timeout')
  }
  await assert.rejects(runDelivery(db, id, send))
  db.close()
  db = new Store(file)
  await assert.rejects(runDelivery(db, id, send))
  assert.equal(calls, 1)
  assert.equal(db.get(id).status, 'uncertain')
  db.close()
})
test('successful delivery is claimed once before async work', async () => {
  const db = new Store(':memory:')
  const id = db.add(job)
  let calls = 0
  const send = async () => {
    calls++
    return 'receipt'
  }
  await Promise.allSettled([runDelivery(db, id, send), runDelivery(db, id, send)])
  assert.equal(calls, 1)
  assert.equal(db.get(id).status, 'sent')
  db.close()
})
