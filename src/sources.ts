import { posting, split, type Source, type Settings, type Posting } from './core'
const clean = (v: unknown) =>
  String(v ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]*>/g, ' ')
    .replace(
      /&(?:nbsp|amp|quot|#39);/g,
      (s) => ({ '&nbsp;': ' ', '&amp;': '&', '&quot;': '"', '&#39;': "'" })[s] || ' ',
    )
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, 18000)
const join = (...a: any[]) => a.filter(Boolean).join(' · ')
const pageSize = 40
export type Batch = Posting[] & { complete?: boolean; boards?: string[] }
function expired(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return false
  const end = Date.parse(value.trim())
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value.trim())
  return Number.isFinite(end) && Date.now() >= end + (dateOnly ? 86400000 : 0)
}
export function parseSource(source: Source, data: any, board = ''): Batch {
  let rows: any[] =
    source === 'greenhouse'
      ? data.jobs
      : source === 'joonow'
        ? data.data
        : source === 'gupy'
          ? data.data?.data
          : source === 'solides'
            ? data.vagas
            : data
  if (!Array.isArray(rows)) throw Error('format')
  const complete = rows.length < pageSize
  const jobs = rows
    .filter(
      (x) =>
        !x.pull_request &&
        x.state !== 'closed' &&
        !expired(x.application_deadline || x.applicationDeadline || x.validThrough),
    )
    .map((x) => {
      switch (source) {
        case 'greenhouse':
          return posting({
            source,
            title: x.title,
            board,
            company: x.company_name || board,
            location: x.location?.name || '',
            description: clean(x.content),
            url: x.absolute_url,
            posted: x.first_published || x.updated_at || '',
          })
        case 'lever':
          return posting({
            source,
            title: x.text,
            company: board,
            location: join(x.categories?.location, x.workplaceType),
            url: x.hostedUrl,
            applyUrl: x.applyUrl,
            description: clean(
              [
                x.descriptionPlain,
                ...(x.lists || []).map((l: any) => l.content),
                x.additionalPlain,
              ].join('\n'),
            ),
            posted: x.createdAt ? new Date(x.createdAt).toISOString() : '',
          })
        case 'joonow':
          return posting({
            source,
            title: x.title,
            url: x.url,
            applyUrl: x.applyUrl,
            company: x.company?.name || '',
            location: join(
              x.location?.city,
              x.location?.region,
              x.location?.country,
              x.workModel,
              x.remote?.countries?.join(', '),
            ),
            posted: x.postedAt || '',
            description: clean(x.description),
            pay: x.salary?.label || '',
            lang: x.language === 'en' ? 'en' : 'pt',
          })
        case 'gupy':
          return posting({
            source,
            title: x.name,
            company: x.isConfidentialCareerPage ? '' : x.careerPageName || '',
            url: x.jobUrl,
            location: join(x.city, x.state, x.country, x.workplaceType),
            description: clean(x.description),
            posted: x.publishedDate || '',
            pay: x.salary?.status === 'not_disclosed' ? '' : x.salary?.label || '',
          })
        case 'solides':
          return posting({
            source,
            title: x.titulo,
            company: x.empresa || '',
            location: join(x.local, 'Brasil', x.modalidade),
            description: clean(join(x.contrato, x.senioridade, x.pcd, x.descricao, x.habilidades)),
            posted: x.publicado_em || '',
            pay: x.salario || '',
            url: x.link_candidatura,
          })
        default:
          return posting({
            source,
            title: x.title,
            url: x.html_url,
            company: x.title.split(/\s+@\s+/)[1] || '',
            location: join(x.title.match(/\[(.*?)\]/)?.[1], x.labels?.map((l: any) => l.name).join(' ')),
            posted: x.created_at || '',
            description: clean(x.body),
          })
      }
    })
    .filter((j) => j.url && j.title)
  if (source === 'backend' || source === 'frontend') return Object.assign(jobs, { complete })
  if (source === 'greenhouse' && board) return Object.assign(jobs, { boards: [board] })
  return jobs
}
async function request(url: string, opts: RequestInit = {}) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000), ...opts })
  if (!r.ok) throw Error('HTTP ' + r.status)
  return r
}
async function candidate(source: 'gupy' | 'solides', query: string) {
  const g = source === 'gupy',
    url = g ? 'https://candidates.mcp.api.gupy.io/mcp' : 'https://mcp.solides.com.br/ats/candidate'
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  }
  async function rpc(id: number, method: string, params: object) {
    const r = await request(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    })
    const session = r.headers.get('mcp-session-id')
    if (session) headers['mcp-session-id'] = session
    let text = ''
    const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader()
    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        text += value
        if (text.includes('data:') && /\r?\n\r?\n/.test(text)) break
      }
    } finally {
      await reader.cancel()
    }
    const result = JSON.parse(
      text
        .split(/\r?\n/)
        .find((s) => s.startsWith('data:'))
        ?.slice(5) || text,
    )
    if (result.error || result.result?.isError) throw Error('portal')
    return result.result
  }
  if (!g)
    await rpc(1, 'initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'AnaJobRobot', version: '1.0' },
    })
  const res = await rpc(2, 'tools/call', {
    name: g ? 'search_jobs' : 'buscar_vagas',
    arguments: g ? { term: query, limit: 20, sortBy: 'publishedDate' } : { title: query },
  })
  return parseSource(source, JSON.parse(res.content[0].text))
}
export async function collect(source: Source, c: Settings): Promise<Batch> {
  if (source === 'manual') return []
  if (source === 'gupy' || source === 'solides') return candidate(source, c.query)
  if (source === 'backend' || source === 'frontend') {
    const repo = source === 'backend' ? 'backend-br' : 'frontendbr'
    return parseSource(
      source,
      await (
        await request(
          'https://api.github.com/repos/' +
            repo +
            '/vagas/issues?state=open&sort=created&per_page=' +
            pageSize,
        )
      ).json(),
    )
  }
  if (source === 'joonow') {
    const url = 'https://www.joonow.com/api/v1/jobs?country=BR&limit=20&q=' + encodeURIComponent(c.query)
    const all = await Promise.all(
      [url, url + '&work=Anywhere'].map(async (u) =>
        parseSource(source, await (await request(u)).json()),
      ),
    )
    return [...new Map(all.flat().map((j) => [j.url, j])).values()]
  }
  const boards = split(c[source]).slice(0, 12)
  if (!boards.length || boards.some((v) => !/^[a-z0-9_-]+$/i.test(v))) throw Error('board')
  const lists = await Promise.all(
    boards.map(async (board) => {
      let url =
        source === 'lever'
          ? 'https://api.lever.co/v0/postings/' + board + '?mode=json&limit=80'
          : 'https://boards-api.greenhouse.io/v1/boards/' + board + '/jobs?content=true'
      return parseSource(source, await (await request(url)).json(), board)
    }),
  )
  return Object.assign(lists.flat(), { boards })
}
