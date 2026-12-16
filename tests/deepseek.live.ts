// Opt-in billable smoke test. Uses only fictional career data and never sends mail.
import { Store } from '../src/store'
import { defaults, posting } from '../src/core'
import { analyze } from '../src/ai'
import { renderPDF, extract } from '../src/docs'
import assert from 'node:assert/strict'
async function readKey() {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY
  if (!process.stdin.isTTY) throw Error('Set DEEPSEEK_API_KEY for this command')
  process.stdin.setRawMode(true)
  console.log('Enter a test key (hidden)')
  let key = ''
  for await (const chunk of process.stdin) {
    key += chunk.toString()
    if (/[\r\n]/.test(key)) break
  }
  process.stdin.setRawMode(false)
  process.stdin.pause()
  return key.trim()
}
const key = await readKey()
const db = new Store(':memory:')
for (const locale of ['pt', 'en']) {
  const pt = locale === 'pt'
  db.write('settings', {
    ...defaults,
    locale,
    verified: true,
    name: 'Demo',
    email: 'demo@example.org',
    facts:
      'Criei APIs REST em TypeScript || Built REST APIs in TypeScript\nDesenvolvi telas em React || Built React interfaces\nTestei componentes com Vitest || Tested components with Vitest',
  })
  const id = db.add(
    posting({
      company: 'Sample',
      title: pt ? 'Desenvolvedor React' : 'React Developer',
      location: pt ? 'Remoto Brasil' : 'Remote Brazil',
      lang: locale,
      description: pt
        ? 'Vaga remota para residentes no Brasil. Buscamos experiência com React e TypeScript. Envie seu currículo em português para vagas@example.org.'
        : 'Remote job open to residents of Brazil. Experience with React and TypeScript is required. Send your CV in English to jobs@example.org.',
    }),
  )
  let model = ''
  try {
    await analyze(db, id, key, async (url, opts) => {
      const response = await fetch(url, opts)
      if (response.ok) model = ((await response.clone().json()) as { model: string }).model
      return response
    })
    const j = db.get(id)
    assert.ok(j.draft && j.score !== undefined)
    const text = await extract(await renderPDF(j.draft.cv), 'cv.pdf')
    assert.ok(text.includes('React') && text.includes(pt ? 'Experiência' : 'Relevant experience'))
    console.log({
      locale,
      model,
      score: j.score,
      status: j.status,
      flags: j.flags,
      reviewReason: j.reason,
      usage: db.usage(),
      pdfVerified: true,
    })
  } catch (e) {
    console.error(
      locale,
      e instanceof Error && /^(DeepSeek HTTP \d+|evidence|budget|fetch failed)$/.test(e.message)
        ? e.message
        : 'Could not validate live draft',
    )
    process.exitCode = 1
    break
  }
}
db.close()
