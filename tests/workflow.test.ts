import test from 'node:test'
import assert from 'node:assert/strict'
import { createTransport } from 'nodemailer'
import { Store, version } from '../src/store'
import { defaults, posting } from '../src/core'
import { createApp } from '../src/app'
import { messageFor } from '../src/delivery'

test('build the exact SMTP message in memory without a network connection', async () => {
  const email = await messageFor('me@example.org', {
    to: 'jobs@example.org',
    body: 'Olá, equipe!',
    letter: 'Letter',
    subject: 'Aplicação\r\nTeste',
    answers: '',
    cv: 'Pessoa\nSão Paulo',
  })
  const info = await createTransport({ streamTransport: true, buffer: true }).sendMail(email)
  assert.equal(info.envelope.to[0], 'jobs@example.org')
  const mime = info.message.toString()
  assert.match(mime, /filename=CV.pdf/)
  assert.match(mime, /application\/pdf/)
  assert.match(mime, /JVBER/)
  assert.ok(!email.subject.includes('\n'))
})
test('source failures are isolated, search is paused on request, and external portal stays pending', async () => {
  const db = new Store(':memory:')
  db.write('settings', { ...defaults, enabled: ['backend', 'frontend'] })
  let calls = 0
  const app = createApp(db, 4381, undefined, undefined, async (source) => {
    calls++
    if (source === 'backend') throw Error('HTTP 503')
    return [
      posting({
        source,
        title: 'React Developer',
        description: 'Brazil',
        url: 'https://example.org/form',
      }),
    ]
  })
  const get = async () =>
    (await app.inject({ url: '/api/state', headers: { host: '127.0.0.1:4381' } })).json()
  const { session } = await get()
  const action = async (cmd: string, payload: object = {}) =>
    (
      await app.inject({
        method: 'POST',
        url: '/api/' + cmd,
        headers: { host: '127.0.0.1:4381', 'x-session': session },
        payload,
      })
    ).json()
  await action('scan')
  const s = await get()
  assert.equal(calls, 2)
  assert.equal(s.health.backend.error, 'HTTP 503')
  assert.equal(s.health.frontend.count, 1)
  const j = s.jobs[0]
  assert.ok(!j.sentAt)
  await action('pause')
  assert.equal((await action('scan')).error, 'paused')
  assert.equal(calls, 2)
  const marked = await action('action', { id: j.id, revision: j.revision, action: 'sent' })
  assert.ok(marked.jobs[0].sentAt)
  await app.close()
  db.close()
})
test('same metadata-only listing keeps a manually enriched description and cached analysis', () => {
  const db = new Store(':memory:')
  const post = posting({ source: 'joonow', title: 'Developer', url: 'https://example.org/1' })
  const id = db.add(post)
  db.add({ ...post, source: 'manual', description: 'Remote Brazil' })
  const j = db.get(id)
  j.version = version(j, defaults)
  j.status = 'review'
  db.save(j)
  db.add(post)
  assert.equal(db.get(id).version, j.version)
  assert.equal(db.get(id).description, 'Remote Brazil')
  db.close()
})
