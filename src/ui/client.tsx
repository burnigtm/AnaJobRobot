import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard,
  BriefcaseBusiness,
  ListChecks,
  Send,
  Settings2,
  UserRound,
  ArrowRight,
  Pause,
  Play,
  Search,
  Plus,
  Globe2,
  ScanSearch,
  Check,
  FileText,
  X,
  LoaderCircle,
  PanelLeft,
  ExternalLink,
  Download,
  Mail,
  ChevronRight,
  SlidersHorizontal,
  ShieldCheck,
  Clock3,
  Copy,
  Inbox,
} from 'lucide-react'
import type { State } from '../app'
import {
  day,
  finalState,
  norm,
  sources,
  type Source,
  type Job,
  type Draft,
  type Settings,
} from '../core'
import { msg, type T } from './labels'
import { Preferences } from './preferences'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './style.css'

let session = ''
async function request(cmd: string, data?: unknown) {
  const r = await fetch(
    '/api/' + cmd,
    data === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-session': session },
          body: JSON.stringify(data),
        },
  )
  const out = await r.json()
  if (!r.ok) throw Error(out.error || 'connection')
  if (out.session) session = out.session
  return out
}
const icons = [LayoutDashboard, BriefcaseBusiness, ListChecks, Send, UserRound, Settings2]
const review = (j: Job) => ['review', 'ready', 'uncertain'].includes(j.status)
export type Run = (cmd: string, data?: any) => Promise<any>
export const fileData = (f: File) =>
  new Promise<string>((yes, no) => {
    let r = new FileReader()
    r.onload = () => yes(String(r.result).split(',')[1])
    r.onerror = no
    r.readAsDataURL(f)
  })
const fmt = (n: number, l: string) =>
  new Date(n).toLocaleString(l === 'pt' ? 'pt-BR' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
function App() {
  const [s, set] = useState<State>(),
    [page, go] = useState(0),
    [modal, open] = useState(''),
    [busy, wait] = useState(false),
    [toast, notify] = useState(''),
    [menu, toggle] = useState(false),
    [stopped, stop] = useState(false)
  const [query, search] = useState(''),
    [source, filter] = useState(''),
    [status, show] = useState(''),
    [kind, mode] = useState(''),
    [language, lang] = useState('')
  const en = s?.settings.locale === 'en',
    t: T = (pt, eng) => (en ? eng : pt)
  useEffect(() => {
    let pending = false
    async function load() {
      if (pending || busy || stopped) return
      pending = true
      try {
        const next = await request('state')
        set(next)
      } catch {
        notify('connection')
      } finally {
        pending = false
      }
    }
    if (!s) void load()
    const id = setInterval(load, s?.running ? 2000 : 15000)
    return () => clearInterval(id)
  }, [busy, s?.running, stopped])
  useEffect(() => {
    if (toast) {
      let h = setTimeout(() => notify(''), 6000)
      return () => clearTimeout(h)
    }
  }, [toast])
  useEffect(() => {
    document.documentElement.lang = en ? 'en' : 'pt-BR'
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        open('')
        toggle(false)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [en])
  const run: Run = async (cmd, data = {}) => {
    wait(true)
    try {
      const r = await request(cmd, data)
      if (r.session) set(r)
      if (cmd === 'stop') stop(true)
      if (cmd === 'settings' || cmd === 'restore' || cmd === 'clear')
        notify(t('Alterações salvas', 'Changes saved'))
      return r
    } catch (e) {
      notify(e instanceof Error ? e.message : 'connection')
      try {
        set(await request('state'))
      } catch {}
      return null
    } finally {
      wait(false)
    }
  }
  if (!s || stopped)
    return (
      <div className="loading">
        <img width="48" src="/icon.svg" />
        {stopped ? t('Aplicativo encerrado.', 'App stopped.') : toast ? msg(toast, t) : 'AnaJobRobot'}
      </div>
    )
  const c = s.settings,
    jobs = s.jobs,
    queue = jobs.filter(review),
    sent = jobs.filter((j) => j.sentAt),
    visible = jobs.filter((j) => !['skipped', 'closed'].includes(j.status) && !j.sentAt),
    today = sent.filter((j) => day(j.sentAt) === day()).length
  const labels = [
    t('Painel', 'Dashboard'),
    t('Vagas', 'Jobs'),
    t('Revisão', 'Review'),
    t('Candidaturas', 'Applications'),
    t('Perfil', 'Profile'),
    t('Configurações', 'Settings'),
  ]
  const nav = (n: number) => {
    go(n)
    toggle(false)
    open('')
    search('')
    filter('')
    show('')
    mode('')
    lang('')
    window.scrollTo(0, 0)
  }
  const selected = jobs.find((j) => j.id === modal)
  const stats: [string, number, typeof Send, number][] = [
    [t('Vagas abertas', 'Open jobs'), visible.length, BriefcaseBusiness, 1],
    [t('Para revisar', 'To review'), queue.length, ListChecks, 2],
    [t('Enviadas hoje', 'Sent today'), today, Send, 3],
    [t('Entrevistas', 'Interviews'), sent.filter((j) => j.status === 'interview').length, UserRound, 3],
  ]
  const scan = (
    <button
      className="primary"
      disabled={busy || !!s.running || c.paused || !c.enabled.length}
      onClick={() => run('scan')}
    >
      {s.running ? <LoaderCircle className="spin" /> : <ScanSearch />}
      {s.running
        ? (
            {
              search: t('Buscando…', 'Searching…'),
              ai: t('Analisando…', 'Matching…'),
              send: t('Enviando…', 'Sending…'),
            } as any
          )[s.running]
        : t('Buscar vagas', 'Search jobs')}
    </button>
  )
  let list = (page === 2 ? queue : page === 3 ? sent : page === 0 ? visible : jobs)
    .filter(
      (j) =>
        (!query ||
          norm([j.title, j.location, j.company, j.description, j.pay].join(' ')).includes(
            norm(query),
          )) &&
        (!source || j.origins.includes(source as Source)) &&
        (!status || status === j.status) &&
        (!language || j.lang === language) &&
        (!kind || norm(j.location + ' ' + j.description + ' ' + j.title).match(new RegExp(kind))),
    )
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (b.sentAt || b.at) - (a.sentAt || a.at))
  if (!page) list = list.slice(0, 5)
  const row = (j: Job) => (
    <button key={j.id} className="job" onClick={() => open(j.id)}>
      <span className={'avatar tone' + (j.source.charCodeAt(0) % 5)}>
        {(j.company || sources[j.source]).slice(0, 2).toUpperCase()}
      </span>
      <span className="grow truncate">
        <strong>{j.title}</strong>
        <small>
          {j.company || sources[j.source]} {j.location && ' · ' + j.location} {j.pay && ' · ' + j.pay}
        </small>
        {j.source === 'joonow' && <small>{t('Vagas via Joonow', 'Jobs via Joonow')}</small>}
      </span>
      {j.score !== undefined && <span className="mono">{j.score}%</span>}
      <span className={'pill ' + j.status}>{msg(j.status, t)}</span>
      <ChevronRight />
    </button>
  )
  const empty = (
    <div className="empty">
      <Inbox />
      <h3>
        {!jobs.length
          ? t('Sua busca começa aqui', 'Start your search here')
          : t('Nenhum resultado', 'No results here')}
      </h3>
      <p>
        {!jobs.length
          ? t(
              'Busque vagas nas fontes conectadas ou importe uma oportunidade.',
              'Search connected sources or import an opportunity.',
            )
          : t('Confira os filtros ou explore outras vagas.', 'Check filters or explore more jobs.')}
      </p>
      {!jobs.length && page !== 0 ? (
        scan
      ) : (
        <button className="text" onClick={() => (jobs.length ? nav(1) : open('import'))}>
          {jobs.length ? t('Ver vagas', 'See jobs') : t('Importar vaga', 'Import job')}
          <ArrowRight />
        </button>
      )}
    </div>
  )
  return (
    <div className="shell">
      {menu && <div className="scrim" onClick={() => toggle(false)} />}
      <aside className={menu ? 'menu' : ''}>
        <div className="brand">
          <img src="/icon.svg" />
          Ana<span>JobRobot</span>
        </div>
        <div className="sidehead">{t('ESPAÇO DE TRABALHO', 'WORKSPACE')}</div>
        {labels.map((l, i) => {
          const I = icons[i]
          return (
            <React.Fragment key={l}>
              {i === 4 && <div className="sidehead">{t('PREFERÊNCIAS', 'PREFERENCES')}</div>}
              <button className={page === i ? 'active' : ''} onClick={() => nav(i)}>
                <I />
                {l}
                {i === 2 && queue.length > 0 && <b>{queue.length}</b>}
              </button>
            </React.Fragment>
          )
        })}
        <div className="lower">
          <div className="robot">
            <strong>
              <i className={c.paused ? 'off' : ''} />
              {c.paused
                ? msg('paused', t)
                : s.running
                  ? t('Em execução', 'Running')
                  : c.interval
                    ? t('Busca agendada', 'Scheduled')
                    : t('Busca manual', 'Manual search')}
            </strong>
            <small>
              {c.live ? t('Envio ativado', 'Sending enabled') : t('Modo de prévia', 'Preview mode')}
            </small>
            <button disabled={busy} onClick={() => run('pause')}>
              {c.paused ? <Play /> : <Pause />}
              {c.paused ? t('Retomar', 'Resume') : t('Pausar', 'Pause')}
            </button>
          </div>
          <button className="person" onClick={() => nav(4)}>
            <span className="avatar">{c.name ? c.name[0] : <UserRound />}</span>
            <span className="truncate">
              {c.name || t('Meu perfil', 'My profile')}
              <small>{t('Conta local', 'Local account')}</small>
            </span>
            <ChevronRight />
          </button>
        </div>
      </aside>
      <main>
        <header>
          <button className="mobile" onClick={() => toggle(true)} aria-label="Menu">
            <PanelLeft />
          </button>
          <h2>{labels[page]}</h2>
          <div className="spacer" />
          <button className="locale" onClick={() => run('locale', { locale: en ? 'pt' : 'en' })}>
            <Globe2 />
            {en ? 'EN' : 'PT-BR'}
          </button>
          <button onClick={() => open('import')}>
            <Plus />
            {t('Importar vaga', 'Import job')}
          </button>
        </header>
        <div className="workspace">
          {c.paused && (
            <div className="notice">
              {msg('paused', t)}
              <button onClick={() => run('pause')}>{t('Retomar', 'Resume')}</button>
            </div>
          )}
          {s.message && <div className="notice">{msg(s.message, t)}</div>}
          {page === 0 ? (
            <>
              <section className="hero">
                <div className="eyebrow">
                  <i />
                  {t('BRASIL + REMOTO GLOBAL', 'BRAZIL + GLOBAL REMOTE')}
                </div>
                <h1>{t('Seu radar de vagas', 'Your job radar')}</h1>
                <p>
                  {t(
                    'Encontre oportunidades que combinam com o seu perfil.',
                    'Find opportunities that match your profile.',
                  )}
                </p>
                <div className="flex">
                  {scan}
                  <button className="plain" onClick={() => nav(4)}>
                    <SlidersHorizontal />
                    {t('Ajustar filtros', 'Edit filters')}
                  </button>
                </div>
              </section>
              <div className="stats">
                {stats.map(([l, v, I, n], i) => (
                  <button
                    key={i}
                    onClick={() => {
                      nav(n)
                      if (i === 3) show('interview')
                    }}
                  >
                    <span className={'statIcon tone' + i}>
                      <I />
                    </span>
                    <span>
                      <small>{l}</small>
                      <strong>{v}</strong>
                    </span>
                  </button>
                ))}
              </div>
              <div className="columns">
                <div>
                  {(!c.verified || !s.api) && (
                    <section className="setup">
                      <span className="statIcon tone0">
                        <ShieldCheck />
                      </span>
                      <div className="grow">
                        <h3>
                          {!c.verified
                            ? t('Complete seu perfil', 'Complete your profile')
                            : t('Conecte o DeepSeek', 'Connect DeepSeek')}
                        </h3>
                        <small>
                          {!c.verified
                            ? t(
                                'Confirme seu currículo para personalizar as candidaturas.',
                                'Verify your CV to personalize applications.',
                              )
                            : t('Ative a análise de compatibilidade.', 'Enable AI matching.')}
                        </small>
                      </div>
                      <button className="text" onClick={() => nav(!c.verified ? 4 : 5)}>
                        {t('Configurar', 'Set up')}
                        <ArrowRight />
                      </button>
                    </section>
                  )}
                  <section>
                    <div className="title">
                      <h3>{t('Vagas em destaque', 'Top jobs')}</h3>
                      <button className="text" onClick={() => nav(1)}>
                        {t('Ver todas', 'View all')}
                        <ArrowRight />
                      </button>
                    </div>
                    {list.length ? list.map(row) : empty}
                  </section>
                </div>
                <div>
                  <section className="sources">
                    <div className="title">
                      <h3>{t('Fontes de vagas', 'Job sources')}</h3>
                      <button className="text" aria-label={labels[5]} onClick={() => nav(5)}>
                        <Settings2 />
                      </button>
                    </div>
                    {c.enabled.map((k, i) => {
                      let h = s.health[k]
                      return (
                        <button
                          className="source"
                          key={k}
                          onClick={() => {
                            nav(1)
                            filter(k)
                          }}
                        >
                          <span className={'dot tone' + (i % 5)}>{sources[k][0]}</span>
                          {sources[k]}
                          <span className="spacer" />
                          <small className={h?.error ? 'bad' : ''}>
                            {h?.error ? t('Falha', 'Failed') : h ? h.count : s.running ? '…' : '—'}
                          </small>
                        </button>
                      )
                    })}
                    <small className="last">
                      <Clock3 />
                      {s.lastRun
                        ? fmt(s.lastRun, c.locale)
                        : t('Aguardando primeira busca', 'Awaiting first search')}
                    </small>
                  </section>
                  <section className="usage">
                    <h3>DeepSeek</h3>
                    <small>
                      {t('Estimativa de hoje', 'Today’s estimate')} · {'$' + s.usage.cost.toFixed(4)} /{' '}
                      {'$' + c.budget}
                    </small>
                    <progress max={c.budget || 1} value={s.usage.cost} />
                    <small>
                      {c.interval && !c.paused
                        ? t('Próxima busca', 'Next search') +
                          ' · ' +
                          fmt(Math.max(Date.now(), s.lastRun + c.interval * 60000), c.locale)
                        : t('Agenda desativada', 'Schedule off')}
                    </small>
                  </section>
                </div>
              </div>
            </>
          ) : page < 4 ? (
            <>
              <div className="title top">
                <h1>
                  {labels[page]} <span className="count">{list.length}</span>
                </h1>
                {scan}
              </div>
              <div className="filters">
                <label className="search">
                  <Search />
                  <input
                    placeholder={t('Cargo, tecnologia, local…', 'Role, skill, location…')}
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <select value={source} onChange={(e) => filter(e.target.value)}>
                  <option value="">{t('Todas as fontes', 'All sources')}</option>
                  {Object.entries(sources).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <select value={status} onChange={(e) => show(e.target.value)}>
                  <option value="">{t('Todos os status', 'All statuses')}</option>
                  {[...new Set(jobs.map((j) => j.status))].map((k) => (
                    <option key={k} value={k}>
                      {msg(k, t)}
                    </option>
                  ))}
                </select>
                <select value={kind} onChange={(e) => mode(e.target.value)}>
                  <option value="">{t('Modalidade', 'Work mode')}</option>
                  <option value="remot|home office">{t('Remoto', 'Remote')}</option>
                  <option value="hybrid|hibrid">{t('Híbrido', 'Hybrid')}</option>
                  <option value="on.site|presencial">{t('Presencial', 'On-site')}</option>
                  <option value="clt">CLT</option>
                  <option value="pj">PJ</option>
                </select>
                <select value={language} onChange={(e) => lang(e.target.value)}>
                  <option value="">PT + EN</option>
                  <option value="pt">PT</option>
                  <option value="en">EN</option>
                </select>
              </div>
              <section>{list.length ? list.map(row) : empty}</section>
            </>
          ) : (
            <Preferences key={page} {...{ s, t, run, busy, profile: page === 4 }} />
          )}
          {jobs.some((j) => j.source === 'joonow') && (
            <a className="credit" href="https://www.joonow.com" target="_blank" rel="noreferrer">
              {t('Vagas via Joonow', 'Jobs via Joonow')}
            </a>
          )}
        </div>
      </main>
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) open('')
          }}
        >
          <article role="dialog" aria-modal="true">
            <div className="title">
              <h2>{selected?.title || t('Importar vaga', 'Import job')}</h2>
              <button aria-label={t('Fechar', 'Close')} onClick={() => open('')}>
                <X />
              </button>
            </div>
            {selected ? (
              <Detail key={selected.id + selected.revision} j={selected} {...{ t, run, busy, c }} />
            ) : (
              <form
                className="pad"
                onSubmit={async (e) => {
                  e.preventDefault()
                  let result = await run('import', Object.fromEntries(new FormData(e.currentTarget)))
                  if (result?.existingApplication)
                    notify(
                      t(
                        'Já existe uma candidatura ou tentativa para este link. Confira Vagas. O texto não foi importado.',
                        'An application or delivery attempt already exists for this link. Check Jobs. Your text was not imported.',
                      ),
                    )
                  else if (result) open(result.selected)
                }}
              >
                {[
                  ['title', t('Cargo', 'Role')],
                  ['company', t('Empresa', 'Company')],
                  ['location', t('Local e modalidade', 'Location and work mode')],
                  ['url', 'URL'],
                  ['pay', t('Salário e período', 'Pay and period')],
                ].map(([k, l]) => (
                  <label key={k}>
                    {l}
                    <input name={k} required={k === 'title'} type={k === 'url' ? 'url' : 'text'} />
                  </label>
                ))}
                <label>
                  {t('Idioma da vaga', 'Job language')}
                  <select name="lang" defaultValue={c.locale}>
                    <option value="pt">Português</option>
                    <option value="en">English</option>
                  </select>
                </label>
                <label>
                  {t('Descrição e instruções', 'Description and instructions')}
                  <textarea required name="description" rows={6} />
                </label>
                <button className="primary" disabled={busy}>
                  {t('Importar', 'Import')}
                </button>
              </form>
            )}
          </article>
        </div>
      )}
      {toast && (
        <button className="toast" role="alert" onClick={() => notify('')}>
          {msg(toast, t)}
          <X />
        </button>
      )}
    </div>
  )
}
function Detail({ j, t, c, run, busy }: { j: Job; t: T; c: Settings; run: Run; busy: boolean }) {
  const [d, edit] = useState(j.draft)
  const locked = finalState(j) || j.status === 'closed'
  const [application, setApplication] = useState({ title: '', company: '' })
  const act = (action: string) =>
    run('action', {
      id: j.id,
      revision: j.revision,
      action,
      draft: d,
      application: action === 'sent' && j.archived ? application : undefined,
    })
  const changed = JSON.stringify(j.draft) !== JSON.stringify(d)
  return (
    <div className="pad">
      <div className="flex">
        <span className={'pill ' + j.status}>{msg(j.status, t)}</span>
        {j.score !== undefined && <b>{j.score}%</b>} {j.company} · {sources[j.source]}
      </div>
      <p>{[j.location, j.pay, j.posted?.slice(0, 10)].filter(Boolean).join(' · ')}</p>
      {j.archived && (
        <p className="flag">
          {t(
            'O anúncio da Joonow expirou. Seu trabalho salvo continua disponível para consulta.',
            'The Joonow listing expired. You can still read and copy your saved work.',
          )}
        </p>
      )}
      {j.staleDraft && !locked && (
        <p className="flag">
          {t(
            'A vaga ou suas preferências mudaram. Confira o destinatário, o currículo e o email antes de confirmar o rascunho. O envio continua manual.',
            'The job or your preferences changed. Check the recipient, CV and email before confirming this draft. Sending remains manual.',
          )}
        </p>
      )}
      {j.source === 'joonow' && !j.archived && (
        <p>
          <a href="https://www.joonow.com" target="_blank" rel="noreferrer">
            {t('Vagas via Joonow', 'Jobs via Joonow')}
          </a>{' '}
          ·{' '}
          <a href={j.url} target="_blank" rel="noreferrer">
            {t('Vaga original', 'Original listing')}
          </a>
        </p>
      )}
      {j.flags?.map((f) => (
        <div className="flag" key={f}>
          {msg(f, t)}
        </div>
      ))}
      {j.error && <p>{msg(j.error, t)}</p>}
      {j.reason && <p className="pre">{j.reason}</p>}
      <div className="flex wrap">
        {j.applyUrl && (
          <a className="button" target="_blank" rel="noreferrer" href={j.applyUrl}>
            <ExternalLink />
            {t('Abrir vaga', 'Open job')}
          </a>
        )}
        {!locked && !d && j.description && (
          <button className="primary" disabled={busy} onClick={() => act('analyze')}>
            {busy ? <LoaderCircle className="spin" /> : <FileText />}
            {t('Analisar com DeepSeek', 'Analyze with DeepSeek')}
          </button>
        )}
      </div>
      {!j.description && !locked && (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            await run('import', {
              title: j.title,
              company: j.company,
              location: j.location,
              url: j.url,
              description: new FormData(e.currentTarget).get('description'),
            })
          }}
        >
          <label>
            {t('Cole a descrição completa para analisar', 'Paste the full description for analysis')}
            <textarea required rows={6} name="description" />
          </label>
          <button disabled={busy}>{t('Salvar descrição', 'Save description')}</button>
        </form>
      )}
      {j.previousDescription && (
        <details>
          <summary>{t('Descrição anterior salva', 'Previous saved description')}</summary>
          <p className="pre">{j.previousDescription}</p>
        </details>
      )}
      {j.description && (
        <details open={!d}>
          <summary>{t('Descrição', 'Description')}</summary>
          <p className="pre">{j.description}</p>
        </details>
      )}
      {d && (
        <>
          <h3>{t('Documentos e mensagem', 'Documents and message')}</h3>
          {(Object.keys(d) as (keyof Draft)[]).map((k) => (
            <label key={k}>
              <span className="title">
                {
                  {
                    cv: 'CV',
                    letter: t('Carta', 'Letter'),
                    answers: t('Respostas', 'Answers'),
                    to: t('Destinatário', 'Recipient'),
                    subject: t('Assunto', 'Subject'),
                    body: 'Email',
                  }[k]
                }
                <button className="text" onClick={() => navigator.clipboard.writeText(d[k])}>
                  <Copy />
                  {t('Copiar', 'Copy')}
                </button>
              </span>
              <textarea
                rows={['to', 'subject'].includes(k) ? 1 : k === 'cv' ? 8 : 4}
                readOnly={locked}
                value={d[k]}
                onChange={(e) => edit({ ...d, [k]: e.target.value })}
              />
            </label>
          ))}
          <div className="flex wrap">
            {!locked && (changed || j.staleDraft) ? (
              <button className="primary" disabled={busy} onClick={() => act('draft')}>
                {j.staleDraft
                  ? t('Confirmar rascunho', 'Confirm draft')
                  : t('Salvar rascunho', 'Save draft')}
              </button>
            ) : (
              <>
                {['cv', 'letter'].map((k) => (
                  <a className="button" key={k} href={'/api/pdf/' + j.id + '/' + k}>
                    <Download />
                    {k === 'cv' ? 'CV' : t('Carta', 'Letter')} PDF
                  </a>
                ))}
                {!locked && j.status !== 'skipped' && c.live && d.to && (
                  <button
                    className="primary"
                    disabled={busy || c.paused}
                    onClick={() =>
                      confirm(t('Enviar agora para ', 'Send now to ') + d.to + '?') && act('send')
                    }
                  >
                    <Mail />
                    {t('Enviar', 'Send')}
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
      {j.archived && j.status === 'closed' && (
        <details>
          <summary>
            {t(
              'Dados para registrar uma candidatura já enviada',
              'Details for recording a previous application',
            )}
          </summary>
          <label>
            {t('Cargo (opcional)', 'Role (optional)')}
            <input
              maxLength={250}
              value={application.title}
              onChange={(e) => setApplication({ ...application, title: e.target.value })}
            />
          </label>
          <label>
            {t('Empresa (opcional)', 'Company (optional)')}
            <input
              maxLength={250}
              value={application.company}
              onChange={(e) => setApplication({ ...application, company: e.target.value })}
            />
          </label>
        </details>
      )}
      <div className="flex wrap actions">
        {!locked && (
          <button disabled={busy} onClick={() => act(j.status === 'skipped' ? 'review' : 'skip')}>
            {j.status === 'skipped' ? t('Reabrir', 'Reopen') : t('Ignorar', 'Skip')}
          </button>
        )}
        {!j.sentAt && j.status !== 'sending' && (
          <button
            disabled={busy}
            onClick={() =>
              confirm(t('Você já enviou a candidatura?', 'Have you submitted the application?')) &&
              act('sent')
            }
          >
            <Check />
            {t('Marcar como enviada', 'Mark as submitted')}
          </button>
        )}
        {j.sentAt &&
          ['interview', 'offer', 'rejected'].map((k) => (
            <button key={k} onClick={() => act(k)}>
              {msg(k, t)}
            </button>
          ))}
      </div>
      {j.receipt && <p>{j.receipt}</p>}
      {j.history.map((x) => (
        <small key={x}>{x}</small>
      ))}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
