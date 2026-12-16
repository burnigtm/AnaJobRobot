import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { createTransport } from 'nodemailer'
import { createApp } from '../src/app'
import { analyze } from '../src/ai'
import { defaults, posting, type Settings } from '../src/core'
import { allowed, deliver, runDelivery } from '../src/delivery'
import { parseSource, type collect } from '../src/sources'
import { Store, version } from '../src/store'
import { saveSecrets } from '../src/vault'

const day = 86400000
const job = posting({
  source: 'backend',
  title: 'React Developer',
  company: 'Example',
  location: 'Brazil',
  description: 'Send your CV to jobs@example.org',
  url: 'https://example.org/1',
  posted: new Date().toISOString(),
})
const config: Settings = {
  ...defaults,
  enabled: ['backend'],
  verified: true,
  name: 'Test',
  facts: 'React || React',
  live: true,
  auto: true,
  mailHost: 'smtp.example.org',
  trusted: 'jobs@example.org',
  email: 'me@example.org',
}
const draft = {
  cv: 'CV',
  body: 'My application',
  to: config.trusted,
  subject: 'React',
  letter: '',
  answers: '',
}
function database(t: TestContext) {
  const db = new Store(':memory:')
  t.after(() => db.close())
  db.write('settings', config)
  return db
}
function ready(db: Store, post = job) {
  const j = db.get(db.add(post))
  j.draft = { ...draft }
  j.version = version(j, db.settings())
  j.status = 'ready'
  db.save(j)
  return j
}
function result(extra: object = {}) {
  return Response.json({
    choices: [
      {
        message: {
          content: JSON.stringify({
            score: 95,
            reason: 'React',
            facts: [0],
            evidence: ['React'],
            missing: [],
            questions: [],
            language: 'en',
            ...extra,
          }),
        },
      },
    ],
  })
}
async function api(t: TestContext, db: Store, source: typeof collect = async () => [job]) {
  const app = createApp(db, 4381, undefined, undefined, source)
  t.after(async () => {
    await app.close()
  })
  const headers = { host: '127.0.0.1:4381', 'x-session': '' }
  const state = async () => (await app.inject({ url: '/api/state', headers })).json()
  headers['x-session'] = (await state()).session
  const post = async (cmd: string, payload: object = {}) => {
    const res = await app.inject({ method: 'POST', url: '/api/' + cmd, headers, payload })
    assert.equal(res.statusCode, 200, res.body)
    return res.json()
  }
  async function scan() {
    await post('scan')
    for (let n = 0; n < 500; n++) {
      const s = await state()
      if (!s.running) return s
      await delay(10)
    }
    throw Error('scan did not finish')
  }
  const action = (id: string, action: string) =>
    post('action', {
      id,
      revision: db.get(id).revision,
      action,
      draft: { ...draft, body: 'Edited by me' },
    })
  const backup = async () => (await app.inject({ url: '/api/backup', headers })).json()
  return { post, action, scan, state, backup }
}
test('saved edits survive settings, scan, changed listing and analysis until reconfirmed', async (t) => {
  const db = database(t)
  const { id } = ready(db)
  let source = job
  const { action, post, scan } = await api(t, db, async () => [source])
  const request = t.mock.method(globalThis, 'fetch', async () => result())
  await saveSecrets(db, { api: 'synthetic' })
  await action(id, 'draft')
  await post('settings', { settings: config })
  assert.equal(db.get(id).version, version(job, config))
  const settings = { ...config, threshold: 75 }
  await post('settings', { settings })
  function check() {
    const j = db.get(id)
    assert.equal(j.draft?.body, 'Edited by me')
    assert.equal(j.status, 'review')
    assert.ok(j.confirmed && j.staleDraft)
    assert.ok(!allowed(j, settings, true) && !allowed(j, settings, false))
  }
  check()
  await scan()
  check()
  source = { ...job, description: job.description + ' New requirements' }
  await scan()
  assert.equal(db.get(id).description, source.description)
  check()
  await assert.rejects(analyze(db, id, 'test'), /blocked/)
  assert.equal(request.mock.callCount(), 0)
  await action(id, 'draft')
  assert.ok(allowed(db.get(id), settings, false))
  assert.ok(!allowed(db.get(id), settings, true))
  db.add(job)
  check()
})
test('an unversioned reopen keeps its manual hold after settings and matching', async (t) => {
  const db = database(t)
  const id = db.add(job)
  const { action, post } = await api(t, db)
  await action(id, 'skip')
  await action(id, 'review')
  await post('settings', { settings: config })
  assert.ok(db.get(id).confirmed)
  await analyze(db, id, 'test', async () => result())
  assert.equal(db.get(id).status, 'review')
  assert.ok(!allowed(db.get(id), config, true))
})
test('only complete raw GitHub pages close absent issues', async (t) => {
  const db = database(t)
  const id = db.add(job)
  const rows = Array.from({ length: 39 }, (_, i) => ({
    title: 'Developer',
    html_url: 'https://example.org/x' + i,
  }))
  let full = true
  const { scan } = await api(t, db, async () =>
    parseSource('backend', full ? [...rows, { pull_request: {} }] : rows),
  )
  await scan()
  assert.notEqual(db.get(id).status, 'closed')
  full = false
  await scan()
  assert.equal(db.get(id).status, 'closed')
})
test('Greenhouse closure follows the fetched board even when the company has a display name', async (t) => {
  const db = database(t)
  db.write('settings', { ...config, enabled: ['greenhouse'] })
  const row = { title: job.title, company_name: 'Stone - Linkedin', absolute_url: job.url }
  const id = db.add(parseSource('greenhouse', { jobs: [row] }, 'stone')[0])
  const other = db.add(
    parseSource(
      'greenhouse',
      { jobs: [{ ...row, company_name: 'stone', absolute_url: job.url + '2' }] },
      'outside',
    )[0],
  )
  const { scan } = await api(t, db, async () => parseSource('greenhouse', { jobs: [] }, 'stone'))
  await scan()
  assert.equal(db.get(id).status, 'closed')
  assert.notEqual(db.get(other).status, 'closed')
})
test('date-only deadlines include the whole UTC day and timestamp deadlines are exact', (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2026-05-21T12:00:00Z'))
  const jobs = [
    { application_deadline: '2026-05-20' },
    { applicationDeadline: '2026-05-21T11:59:59Z' },
    { validThrough: '2026-05-21T12:00:00Z' },
    { application_deadline: '2026-05-21' },
    { applicationDeadline: '2026-05-21T12:00:01Z' },
    { validThrough: null },
  ].map((x, i) => ({ ...x, title: String(i), absolute_url: job.url }))
  assert.deepEqual(
    parseSource('greenhouse', { jobs }).map((j) => j.title),
    ['3', '4', '5'],
  )
})
test('bad evidence is charged once per version across scans and can be retried manually', async (t) => {
  const db = database(t)
  await saveSecrets(db, { api: 'synthetic' })
  const request = t.mock.method(globalThis, 'fetch', async () => result({ evidence: ['not a quote'] }))
  const { scan, action, post } = await api(t, db)
  const {
    jobs: [{ id }],
  } = await scan()
  await scan()
  assert.equal(request.mock.callCount(), 1)
  assert.equal(db.get(id).error, 'evidence')
  await post('settings', { settings: config })
  await scan()
  assert.equal(request.mock.callCount(), 1)
  await post('settings', { settings: { ...config, threshold: 77 } })
  await scan()
  assert.equal(request.mock.callCount(), 2)
  request.mock.mockImplementation(async () => result())
  await action(id, 'analyze')
  assert.equal(db.get(id).score, 95)
  assert.equal(db.get(id).failedVersion, undefined)
})
test('a stale job does not starve later work and a service failure stops the scan', async (t) => {
  const db = database(t)
  await saveSecrets(db, { api: 'synthetic' })
  const rows = [
    job,
    { ...job, url: job.url + '2', applyUrl: job.url + '2', title: 'React Developer II' },
  ]
  const { scan } = await api(t, db, async () => rows)
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    if (calls === 1) for (const j of db.jobs()) db.save(j)
    return calls > 2 ? new Response(null, { status: 503 }) : result()
  })
  await scan()
  assert.equal(calls, 2)
  assert.equal(db.jobs().filter((j) => j.score).length, 1)
  rows.forEach((j) => (j.description += ' updated'))
  assert.equal((await scan()).message, 'DeepSeek HTTP 503')
  assert.equal(calls, 3)
})
test('Joonow expires source data while preserving pasted text and saved work', async (t) => {
  const db = database(t)
  const p = { ...job, source: 'joonow' as const, description: '' }
  const id = db.add(p)
  db.add({ ...p, source: 'manual', description: 'Notes I pasted' })
  const j = ready(db, p)
  assert.equal(j.id, id)
  const { action, scan } = await api(t, db, async () => [])
  await action(id, 'draft')
  db.add({ ...p, url: job.url + '2', applyUrl: job.url + '2', description: 'Cached listing' })
  for (const row of db.jobs()) {
    row.seen -= day
    db.save(row)
  }
  const { jobs } = await scan()
  assert.equal(jobs.length, 1)
  assert.equal(jobs[0].status, 'closed')
  assert.equal(jobs[0].description, 'Notes I pasted')
  assert.equal(jobs[0].draft.body, 'Edited by me')
  assert.doesNotMatch(JSON.stringify(db.jobs()), /example.org\/1|React Developer|Cached listing/)
})
test('returning Joonow URLs keep manual skips and prior delivery locks', async (t) => {
  const db = database(t)
  const p = { ...job, source: 'joonow' as const }
  const other = { ...p, url: job.url + '2', applyUrl: job.url + '2' }
  const skip = db.add(p)
  const sent = ready(db, other)
  const { action } = await api(t, db)
  await action(skip, 'skip')
  await action(sent.id, 'sent')
  for (const row of db.jobs()) {
    row.seen -= day
    db.save(row)
  }
  db.expire()
  assert.equal(db.get(skip).description, '')
  assert.equal(db.get(sent.id).url, '')
  assert.equal(db.add(p), skip)
  assert.equal(db.add(other), sent.id)
  assert.equal(db.get(skip).status, 'skipped')
  assert.equal(db.get(sent.id).status, 'sent')
})
test('closed portal jobs accept only submission tracking and stay locked when reposted', async (t) => {
  const db = database(t)
  const { id } = ready(db)
  const { action, scan } = await api(t, db, async () => parseSource('backend', []))
  await scan()
  assert.equal(db.get(id).status, 'closed')
  for (const cmd of ['send', 'analyze', 'draft', 'review', 'skip', 'interview']) {
    await assert.rejects(action(id, cmd), /blocked/)
  }
  await action(id, 'sent')
  const recorded = db.get(id)
  assert.equal(recorded.receipt, 'manual')
  assert.ok(recorded.sentAt)
  assert.equal(recorded.attempt, undefined)
  await action(id, 'interview')
  assert.equal(db.add(job), id)
  assert.equal(db.get(id).status, 'interview')
  assert.ok(!allowed(db.get(id), config, true))
  await assert.rejects(
    runDelivery(db, id, async () => 'unexpected'),
    /duplicate/,
  )
})
const listing = posting({ ...job, source: 'joonow', applyUrl: 'https://example.org/apply/1' })
function age(db: Store, id: string) {
  const row = db.get(id)
  row.seen -= day
  db.save(row)
}
test('expired manual and SMTP applications keep distinct roles, employers and outcomes', async (t) => {
  const db = database(t)
  const { action, state } = await api(t, db)
  const id = db.add(listing)
  await action(id, 'sent')
  const smtp = ready(db, {
    ...listing,
    title: 'Other Developer',
    company: 'Second',
    url: job.url + '2',
    applyUrl: job.url + '2',
  })
  await runDelivery(db, smtp.id, async () => 'test')
  for (const key of [id, smtp.id]) age(db, key)
  db.expire()
  const { jobs } = await state()
  for (const [key, expected] of [
    [id, listing],
    [smtp.id, smtp],
  ] as const) {
    const row = jobs.find((j: { id: string }) => j.id === key)
    assert.equal(row.title, expected.title)
    assert.equal(row.company, expected.company)
    assert.equal(row.url, '')
    assert.equal(row.applyUrl, '')
    assert.equal(row.description, '')
    assert.ok(row.sentAt)
    await action(key, 'interview')
    assert.equal(db.get(key).status, 'interview')
  }
})
test('archived manual reimport saves the new paste, previous work and both URL locks', async (t) => {
  const db = database(t)
  const { post, action } = await api(t, db)
  const p = { ...listing, description: '' }
  const id = db.add(p)
  db.add({ ...p, source: 'manual', description: 'Original notes' })
  ready(db, p)
  await action(id, 'draft')
  age(db, id)
  db.expire()
  const data = { url: p.url, title: 'New role', company: 'New team', description: 'New text' }
  const imported = await post('import', data)
  assert.equal(imported.selected, id)
  const updated = db.get(id)
  assert.equal(updated.description, data.description)
  assert.equal(updated.previousDescription, 'Original notes')
  assert.equal(updated.title, data.title)
  assert.equal(updated.source, 'manual')
  assert.equal(updated.status, 'review')
  assert.ok(updated.confirmed && updated.staleDraft)
  assert.equal(updated.draft?.body, 'Edited by me')
  assert.ok(!allowed(updated, config, true))
  await action(id, 'sent')
  const again = await post('import', { ...data, url: p.applyUrl, description: 'Another paste' })
  assert.equal(again.selected, id)
  assert.equal(again.existingApplication, true)
  assert.equal(db.jobs().length, 1)
  assert.equal(db.get(id).description, data.description)
})
test('an archived application warns on reimport and remains locked', async (t) => {
  const db = database(t)
  const { post, action } = await api(t, db)
  const id = db.add(listing)
  await action(id, 'sent')
  age(db, id)
  db.expire()
  const before = db.get(id)
  const result = await post('import', {
    title: 'Another role',
    url: listing.url,
    description: 'New details',
  })
  assert.equal(result.existingApplication, true)
  assert.equal(result.selected, id)
  assert.deepEqual(db.get(id), before)
})
test('state and backup hide expired data without writes or a second state traversal', async (t) => {
  const db = database(t)
  const { state, backup, post, action } = await api(t, db)
  const id = db.add(listing)
  await action(id, 'skip')
  const untouched = db.add({ ...listing, url: job.url + '2', applyUrl: job.url + '2' })
  age(db, id)
  age(db, untouched)
  const before = db.jobs()
  const reads = t.mock.method(db, 'jobs')
  const s = await state()
  assert.equal(reads.mock.callCount(), 1)
  const copy = await backup()
  assert.deepEqual(db.jobs(), before)
  assert.equal(s.jobs.length, 1)
  assert.equal(s.jobs[0].status, 'closed')
  assert.doesNotMatch(
    JSON.stringify([s.jobs, copy.rows]),
    /Send your CV|example.org\/apply|React Developer/,
  )
  assert.equal(copy.rows.filter((row: { id: string }) => row.id.startsWith('job:')).length, 1)
  db.expire()
  assert.equal(db.get(id).revision, s.jobs[0].revision)
  await post('action', {
    action: 'sent',
    id,
    revision: s.jobs[0].revision,
    application: { title: 'Saved role', company: 'Saved company' },
  })
  assert.equal((await state()).jobs[0].title, 'Saved role')
})
test('one-sided bilingual rows preserve question and fact indexes', async (t) => {
  const db = database(t)
  db.write('settings', {
    ...config,
    facts: '|| English\n\nReact PT || React EN',
    answers: '|| Only English\nSalário || Salary',
  })
  const id = db.add(job)
  let input: string[] = []
  await analyze(db, id, 'test', async (_, init) => {
    input = JSON.parse(JSON.parse(String(init?.body)).messages[1].content).answers
    return result({
      language: 'pt',
      facts: [1],
      questions: [
        { question: 'First?', answer: 0 },
        { question: 'Second?', answer: 1 },
      ],
    })
  })
  assert.equal(input.length, 2)
  assert.match(db.get(id).draft!.cv, /React PT/)
  assert.equal(db.get(id).draft!.answers, 'First?\n—\n\nSecond?\nSalário')
  assert.ok(db.get(id).flags?.includes('answer'))
})
function mailbox(t: TestContext, verify: () => Promise<boolean>, fail = false) {
  const transport = createTransport({ host: 'smtp.example.org' })
  t.mock.method(Object.getPrototypeOf(transport.transporter), 'verify', verify)
  return t.mock.method(Object.getPrototypeOf(transport), 'sendMail', async () => {
    if (fail) throw Error('timeout')
    return { accepted: ['jobs@example.org'], messageId: 'test-id' }
  })
}
test('a scan routes a cross-post to review even before a mailbox is configured', async (t) => {
  const db = database(t)
  await saveSecrets(db, { api: 'synthetic' })
  const prior = ready(db, {
    ...job,
    title: 'React Developer II',
    url: job.url + '2',
    applyUrl: job.url + '2',
  })
  prior.status = 'sent'
  prior.attempt = prior.sentAt = Date.now()
  db.save(prior)
  t.mock.method(globalThis, 'fetch', async () => result())
  const { scan } = await api(t, db)
  await scan()
  const current = db.jobs().find((row) => row.id !== prior.id)!
  assert.equal(current.status, 'review')
  assert.ok(current.flags?.includes('duplicate'))
  assert.ok(allowed(current, config, false))
  assert.ok(!allowed(current, config, true))
})
test('failed verification consumes no attempt, ambiguous delivery remains locked', async (t) => {
  const db = database(t)
  const j = ready(db)
  let ok = false
  const send = mailbox(
    t,
    async () => {
      if (!ok) throw Error('auth')
      return true
    },
    true,
  )
  const attempt = () => deliver(db, j.id, db.get(j.id).revision, 'test', true)
  await assert.rejects(attempt(), /auth/)
  assert.equal(db.get(j.id).attempt, undefined)
  ok = true
  await assert.rejects(attempt(), /uncertain/)
  assert.equal(db.get(j.id).status, 'uncertain')
  await assert.rejects(attempt(), /blocked/)
  assert.equal(send.mock.callCount(), 1)
})
for (const change of ['pause', 'revision', 'cap', 'locale', 'recipient', 'password']) {
  test('recheck ' + change + ' after verification before reserving SMTP', async (t) => {
    const db = database(t)
    const j = ready(db)
    const send = mailbox(t, async () => {
      if (change === 'pause') db.write('settings', { ...config, paused: true })
      if (change === 'revision') db.save(db.get(j.id))
      if (change === 'locale') db.write('settings', { ...config, locale: 'en' })
      if (change === 'password') db.write('secret:mail', 'replaced')
      if (change === 'cap' || change === 'recipient') {
        const other = ready(db, {
          ...job,
          title: 'Developer II',
          url: job.url + '3',
          applyUrl: job.url + '3',
        })
        other.attempt = Date.now()
        other.status = 'uncertain'
        db.save(other)
        if (change === 'cap') db.write('settings', { ...config, limit: 1 })
      }
      return true
    })
    const attempt = deliver(db, j.id, j.revision, 'test', true)
    if (change === 'locale') {
      await attempt
      assert.equal(db.settings().locale, 'en')
      assert.equal(send.mock.callCount(), 1)
    } else {
      await assert.rejects(attempt, /blocked/)
      assert.equal(db.get(j.id).attempt, undefined)
      assert.equal(send.mock.callCount(), 0)
      if (change === 'recipient') assert.ok(db.get(j.id).flags?.includes('duplicate'))
    }
  })
}
for (const days of [29, 31]) {
  test(
    'recipient attempt ' + days + ' days ago respects the rolling window and manual confirmation',
    async (t) => {
      const db = database(t)
      const first = ready(db, {
        ...job,
        title: 'Developer II',
        url: job.url + '3',
        applyUrl: job.url + '3',
      })
      first.attempt = Date.now() - days * day
      first.status = 'uncertain'
      first.snapshot = {
        name: 'Test',
        email: config.email,
        draft: { ...draft, to: draft.to.toUpperCase() },
      }
      first.draft = undefined
      db.save(first)
      const j = ready(db)
      const send = mailbox(t, async () => true)
      const attempt = () => deliver(db, j.id, db.get(j.id).revision, 'test', true)
      if (days < 30) {
        await assert.rejects(attempt(), /blocked/)
        assert.equal(db.get(j.id).status, 'review')
        assert.ok(db.get(j.id).flags?.includes('duplicate'))
        await deliver(db, j.id, db.get(j.id).revision, 'test', false)
      } else await attempt()
      assert.equal(send.mock.callCount(), 1)
    },
  )
}
