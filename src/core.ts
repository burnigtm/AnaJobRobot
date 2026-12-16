import type { Match } from './validation'
export const sources = {
  backend: 'Backend Brasil',
  frontend: 'Front-End Brasil',
  joonow: 'Joonow',
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  gupy: 'Gupy',
  solides: 'Sólides',
  manual: 'Manual',
}
export type Source = keyof typeof sources
export const defaults = {
  locale: 'pt',
  name: '',
  email: '',
  links: '',
  facts: '',
  answers: '',
  verified: false,
  roles:
    'developer,desenvolvedor,software,frontend,backend,full stack,fullstack,programador,engenheiro de dados,devops',
  required: '',
  preferred: '',
  excluded: '',
  level: '',
  location: '',
  remoteOnly: false,
  contract: '',
  minSalary: 0,
  currency: 'BRL',
  period: 'month',
  threshold: 80,
  query: 'desenvolvedor',
  greenhouse: 'stone',
  lever: 'ciandt',
  enabled: Object.keys(sources).filter((s) => s !== 'manual') as Source[],
  interval: 0,
  paused: false,
  budget: 0.5,
  model: 'deepseek-flash',
  mailHost: '',
  mailPort: 465,
  mailUser: '',
  trusted: '',
  live: false,
  auto: false,
  limit: 3,
}
export type Settings = typeof defaults
export const split = (s: string) =>
  s
    .split(/[,\n;]/)
    .map((x) => x.trim())
    .filter(Boolean)
export const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
export const safeLink = (s: string) => {
  try {
    let u = new URL(s)
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? s : ''
  } catch {
    return ''
  }
}
export function identity(s: string) {
  if (!safeLink(s)) return ''
  let u = new URL(s)
  for (const k of [...u.searchParams.keys()])
    if (/^(utm_|ref$|source$|gh_src|trk$)/i.test(k)) u.searchParams.delete(k)
  u.searchParams.sort()
  return (
    u.hostname.toLowerCase().replace(/^www\./, '') + u.pathname.replace(/\/$/, '') + u.search + u.hash
  )
}
export function posting(v: Partial<Posting> & Pick<Posting, 'title'>): Posting {
  const data = {
    source: 'manual' as Source,
    url: '',
    company: '',
    location: '',
    description: '',
    pay: '',
    posted: '',
    applyUrl: '',
    lang: 'pt',
    ...v,
  }
  data.url = safeLink(data.url)
  data.applyUrl = safeLink(data.applyUrl) || data.url
  if (
    !v.lang &&
    /\b(the|you|your|we|our|with|experience|engineer|developer)\b/i.test(
      data.title + ' ' + data.description.slice(0, 500),
    ) &&
    !/\b(vaga|voce|você|para|com|desenvolvedor)\b/i.test(
      data.title + ' ' + data.description.slice(0, 500),
    )
  )
    data.lang = 'en'
  return data
}
export type Posting = {
  board?: string
  title: string
  source: Source
  url: string
  company: string
  location: string
  description: string
  pay: string
  posted: string
  applyUrl: string
  lang: string
}
export type Status =
  | 'new'
  | 'ready'
  | 'review'
  | 'skipped'
  | 'sending'
  | 'uncertain'
  | 'sent'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'closed'
export type Draft = {
  cv: string
  letter: string
  body: string
  answers: string
  to: string
  subject: string
}
export type Job = Posting & {
  id: string
  at: number
  seen: number
  status: Status
  origins: Source[]
  aliases: string[]
  near?: boolean
  score?: number
  reason?: string
  flags?: string[]
  draft?: Draft
  receipt?: string
  sentAt?: number
  attempt?: number
  version?: string
  revision: number
  confirmed?: boolean
  staleDraft?: boolean
  failedVersion?: string
  userDescription?: string
  previousDescription?: string
  application?: Pick<Posting, 'title' | 'company'>
  archived?: boolean
  aliasHashes?: string[]
  skippedByUser?: boolean
  history: string[]
  snapshot?: { name: string; email: string; draft: Draft }
  error?: string
}
export const finalState = (j: Job) =>
  !!j.sentAt || ['sending', 'uncertain', 'sent', 'interview', 'offer', 'rejected'].includes(j.status)
export const day = (n = Date.now()) => new Date(n).toLocaleDateString('sv-SE')
export function evaluate(j: Posting, c: Settings) {
  const text = norm([j.title, j.location, j.description, j.pay].join(' '))
  const title = norm(j.title),
    has = (s: string) => text.includes(norm(s))
  const flags: string[] = [],
    skip: string[] = []
  const remote = /\b(remote|remoto|remota|anywhere|worldwide|home office)\b/.test(text)
  const local = /\b(presencial|hibrido|hybrid|on[- ]?site|in office)\b/.test(text)
  if (
    /\b(us|usa|uk|canada|europe|eu|united states|india|emea)[ -]only\b|must (?:be |reside |live )(?:based |located )?in (?:the )?(?:us\b|usa\b|united states|uk\b|canada|europe)|(?:outside|excluding|except|exceto|excludes) (?:of )?bra[sz]il/.test(
      text,
    )
  )
    skip.push('region')
  const brazil =
    /\b(bra[sz]il|br|brazilian)\b/.test(norm(j.location)) ||
    /\b(remote|remoto|remota|based in|residir no|todo o|em todo o)[ ,:/()–-]+bra[sz]il\b/.test(text)
  if (
    !brazil &&
    !(remote && /\b(worldwide|anywhere in the world|global remote|any country)\b/.test(text))
  )
    flags.push('region')
  if (remote && local) flags.push('mode')
  if (c.remoteOnly && !remote) (local ? skip : flags).push('mode')
  if (c.location && !split(c.location).some(has)) flags.push('location')
  if (c.level && !split(c.level).some((l) => title.includes(norm(l)))) flags.push('level')
  if (c.contract) {
    const options = text.match(/\b(clt|pj)\b/g) || []
    if (!options.some((a) => a === norm(c.contract))) (options.length ? skip : flags).push('contract')
  }
  if (c.roles && !split(c.roles).some((s) => title.includes(norm(s)))) skip.push('role')
  if (split(c.excluded).some(has)) skip.push('excluded')
  if (split(c.required).some((x) => !has(x))) flags.push('skills')
  if (c.minSalary) {
    const pay = norm(j.pay || j.description),
      currency =
        c.currency === 'BRL' ? '(?:r\\$|brl)' : c.currency === 'USD' ? '(?:us\\$|usd)' : '(?:€|eur)'
    const match = pay.match(new RegExp(currency + '\\s*([\\d,.]+)\\s*(k\\b|mil\\b)?'))
    const amount = match
      ? Number(match[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.')) * (match[2] ? 1000 : 1)
      : 0
    const period =
      c.period === 'month' ? /\b(month|monthly|mes|mensal)\b/ : /\b(anual|annual|year|ano|yearly)\b/
    if (!amount || amount < c.minSalary || !period.test(pay)) flags.push('salary')
  }
  if (!j.description.trim()) flags.push('description')
  return {
    route: skip.length ? 'skip' : flags.length ? 'review' : 'eligible',
    flags: [...new Set([...skip, ...flags])],
    preferred: split(c.preferred).filter(has),
  }
}
// Index the bilingual rows once, before projecting either language.
export function profileRows(s: string) {
  return s
    .split('\n')
    .map((line) => {
      const [pt, en = ''] = line.split('||').map((part) => part.trim())
      return { pt, en }
    })
    .filter((row) => row.pt || row.en)
}
export function profileLines(s: string, lang: string) {
  return profileRows(s).map(({ pt, en }) => (lang === 'en' ? en || pt : pt))
}
export const mailRE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i
export function recipient(j: Posting) {
  const emails = [...new Set(j.description.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) || [])]
  return emails.length === 1 &&
    /apply (?:by|via|to)|email (?:your|a) (?:cv|resume|application)|send .{0,80}(?:cv|resum|email)|envi(?:e|ar|a).{0,90}(?:curr[ií]culo|cv|e-?mail)|candidatura por e-?mail/i.test(
      j.description,
    )
    ? emails[0]
    : ''
}
export function assemble(j: Posting, c: Settings, m: Match): Draft {
  const en = m.language === 'en',
    facts = profileLines(c.facts, m.language),
    selected = [...new Set(m.facts)].map(
      (i) => m.translations?.find((v) => v.index === i)?.text || facts[i],
    )
  const contact = [c.email, c.links].filter(Boolean).join('  •  ')
  const cv = [
    c.name,
    contact,
    '',
    j.title,
    '',
    en ? 'Relevant experience and skills' : 'Experiência e competências relevantes',
    ...selected.map((x) => '• ' + x),
  ].join('\n')
  const list = profileLines(c.answers, m.language)
  const answers = m.questions.map((q) => q.question + '\n' + (list[q.answer] || '—')).join('\n\n')
  const hello = en ? 'Hello' : 'Olá',
    intro = en ? 'I would like to apply for the ' : 'Gostaria de me candidatar à vaga de '
  const focus = m.evidence.find(
    (x) => x.length < 68 && !/[\n@<>]/.test(x) && /^[\p{L}\d .+#/()-]+$/u.test(x),
  )
  const context = focus
    ? en
      ? 'Your posting mentions “' + focus + '”. Here is my relevant experience.'
      : 'A vaga menciona “' + focus + '”. Seguem experiências relacionadas.'
    : ''
  const letter =
    hello +
    (j.company ? ', ' + j.company : '') +
    '!\n\n' +
    intro +
    j.title +
    (en ? ' position.' : '.') +
    '\n\n' +
    (context ? context + '\n' : '') +
    selected.slice(0, 3).join('\n') +
    '\n\n' +
    (en
      ? 'I would welcome the opportunity to discuss this work with your team.\n\nBest regards,'
      : 'Fico à disposição para conversar sobre essas experiências com a equipe.\n\nAtenciosamente,') +
    '\n' +
    c.name
  const subject =
    j.description.match(/(?:assunto|subject)\s*[:=]\s*["“]?([^\n"”]{2,125})/i)?.[1] ||
    j.title + ' — ' + c.name
  return {
    cv,
    letter,
    body: letter + (answers ? '\n\n' + answers : ''),
    to: recipient(j),
    subject,
    answers,
  }
}
