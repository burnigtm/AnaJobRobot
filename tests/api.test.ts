import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../src/app'
import { defaults, posting } from '../src/core'
import { Store } from '../src/store'
import { analyze } from '../src/ai'
const post = posting({
  title: 'React Developer',
  location: 'Brasil',
  company: 'Demo',
  description: 'Remote Brazil React job',
  lang: 'en',
  url: 'https://example.com/react',
})
test('API blocks foreign hosts and requires local session. Backups omit secrets.', async () => {
  const db = new Store(':memory:')
  const app = createApp(db, 4381)
  assert.equal(
    (await app.inject({ url: '/api/state', headers: { host: 'example.org' } })).statusCode,
    403,
  )
  const headers = { host: '127.0.0.1:4381', origin: 'http://127.0.0.1:4381' }
  assert.equal(
    (await app.inject({ method: 'POST', url: '/api/import', headers, payload: post })).statusCode,
    403,
  )
  const session = (await app.inject({ url: '/api/state', headers })).json().session
  const h = { ...headers, 'x-session': session }
  const res = await app.inject({ method: 'POST', url: '/api/import', headers: h, payload: post })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(db.jobs().length, 1)
  const id = db.jobs()[0].id
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/api/action',
        headers: h,
        payload: { id, action: 'send', revision: 1 },
      })
    ).statusCode,
    400,
  )
  db.write('secret:api', 'sensitive-test-only')
  assert.doesNotMatch(JSON.stringify(db.dump()), /sensitive-test-only/)
  db.restore(db.dump() as any)
  assert.equal(db.settings().live, false)
  assert.equal(db.settings().paused, true)
  assert.equal(db.get(id).url, post.url)
  await app.close()
  db.close()
})
test('DeepSeek uses minimal profile, charges once, reuses result, daily budget gates calls', async () => {
  const db = new Store(':memory:')
  db.write('settings', {
    ...defaults,
    verified: true,
    name: 'Secret person',
    email: 'secret@example.com',
    facts: 'React',
    locale: 'en',
  })
  const id = db.add(post)
  let n = 0
  const fake: typeof fetch = async (_, init) => {
    n++
    assert.doesNotMatch(String(init?.body), /secret/i)
    return Response.json({
      usage: { prompt_tokens: 150, completion_tokens: 110 },
      choices: [
        {
          message: {
            content: JSON.stringify({
              score: 91,
              reason: 'React',
              facts: [0],
              evidence: ['React'],
              questions: [],
              language: 'en',
              missing: [],
            }),
          },
        },
      ],
    })
  }
  await analyze(db, id, 'test', fake)
  assert.equal(db.get(id).score, 91)
  assert.ok(db.usage().cost > 0)
  await analyze(db, id, 'test', fake)
  assert.equal(n, 1)
  db.write('settings', { ...db.settings(), budget: 0 })
  await assert.rejects(
    analyze(db, db.add({ ...post, url: 'https://example.com/2' }), 'test', fake),
    /budget/,
  )
  assert.equal(n, 1)
  db.close()
})
