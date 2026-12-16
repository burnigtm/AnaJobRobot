import test from 'node:test'
import assert from 'node:assert/strict'
import { posting, defaults, evaluate, recipient, identity } from '../src/core'
import { Store, version } from '../src/store'
import { allowed } from '../src/delivery'
import { secret, saveSecrets } from '../src/vault'
import { validateMatch } from '../src/validation'
import { createApp } from '../src/app'
const p = posting({
  source: 'backend',
  title: 'React Developer',
  location: 'Brasil',
  url: 'https://example.com/jobs/34',
  description: 'Send your CV to apply@example.com',
  posted: new Date().toISOString(),
})
const c = {
  ...defaults,
  auto: true,
  live: true,
  mailHost: 'smtp.example.com',
  trusted: 'apply@example.com',
  email: 'demo@example.com',
  verified: true,
  facts: 'React || React',
}
test('automatic delivery is limited to trusted, current, explicitly invited mail', () => {
  const db = new Store(':memory:')
  const j = db.get(db.add(p))
  j.version = version(j, c)
  j.status = 'ready'
  j.draft = {
    cv: 'CV',
    subject: 'React',
    body: 'My CV',
    to: 'apply@example.com',
    answers: '',
    letter: 'Hello',
  }
  assert.ok(allowed(j, c, true))
  for (const override of [
    { live: false },
    { auto: false },
    { paused: true },
    { trusted: 'example.com' },
    { name: 'changed' },
  ])
    assert.ok(!allowed(j, { ...c, ...override }, true))
  assert.equal(recipient({ ...p, description: 'Questions? email apply@example.com' }), '')
  assert.ok(!allowed({ ...j, seen: Date.now() - 86401000 }, c, true))
  assert.ok(!allowed({ ...j, status: 'review' }, c, true))
  assert.ok(!allowed({ ...j, flags: ['salary'] }, c, true))
  assert.ok(!allowed({ ...j, near: true }, c, true))
  db.close()
})
test('reject remote exclusions and avoid incidental eligibility claims', () => {
  assert.equal(evaluate({ ...p, description: 'Remote, USA only' }, c).route, 'skip')
  assert.notEqual(
    evaluate({ ...p, location: 'Remote', description: 'We serve clients in Brazil' }, c).route,
    'eligible',
  )
  assert.notEqual(
    evaluate({ ...p, location: 'Remote, US', description: 'Remote position in the US' }, c).route,
    'eligible',
  )
  assert.equal(
    evaluate({ ...p, description: 'Remote Brazil', pay: 'R$ 8.000 por mês' }, { ...c, minSalary: 10000 })
      .route,
    'review',
  )
  assert.equal(
    evaluate(
      { ...p, description: 'Remote Brazil', pay: 'R$ 12.000 por mês' },
      { ...c, minSalary: 10000 },
    ).route,
    'eligible',
  )
  assert.equal(identity('javascript:void(0)'), '')
})
test('DPAPI round-trip with a synthetic credential and secret-free backup', async () => {
  const db = new Store(':memory:')
  const saving = saveSecrets(db, { api: 'fake-test-credential' })
  assert.equal(db.read('secret:api', ''), '')
  await saving
  assert.notEqual(db.read('secret:api', ''), 'fake-test-credential')
  assert.equal(await secret(db, 'api'), 'fake-test-credential')
  assert.equal(db.dump().length, 0)
  db.close()
})
test('stale approvals and updates during a send are rejected', async () => {
  const db = new Store(':memory:')
  const app = createApp(db, 4381)
  const headers = {
    host: '127.0.0.1:4381',
    'x-session': (await app.inject({ url: '/api/state', headers: { host: '127.0.0.1:4381' } })).json()
      .session,
  }
  const j = db.get(db.add(p))
  j.status = 'sending'
  db.save(j)
  const res = await app.inject({
    method: 'POST',
    url: '/api/action',
    headers,
    payload: { id: j.id, revision: j.revision - 1, action: 'sent' },
  })
  assert.equal(res.json().error, 'stale')
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/api/action',
        headers,
        payload: { id: j.id, revision: j.revision, action: 'sent' },
      })
    ).json().error,
    'busy',
  )
  await app.close()
  db.close()
})
test('manual paste enriches a metadata-only listing without a duplicate', () => {
  const db = new Store(':memory:')
  const id = db.add({ ...p, source: 'joonow', description: '' })
  assert.equal(db.add({ ...p, source: 'manual' }), id)
  assert.equal(db.get(id).description, p.description)
  assert.equal(db.jobs().length, 1)
  db.close()
})
test('evidence matches exactly what was sent after redaction', () => {
  const m = validateMatch(
    {
      score: 90,
      reason: 'React',
      facts: [0],
      evidence: ['Send your CV to [redacted]'],
      missing: [],
      questions: [],
      language: 'en',
    },
    c,
    p,
  )
  assert.equal(m.score, 90)
})
test('a model translation cannot silently change a candidate metric', () => {
  assert.throws(() =>
    validateMatch(
      {
        score: 95,
        language: 'en',
        reason: 'React',
        facts: [0],
        questions: [],
        evidence: ['React'],
        missing: [],
        translations: [{ index: 0, text: 'React for 20 years' }],
      },
      c,
      p,
    ),
  )
})
