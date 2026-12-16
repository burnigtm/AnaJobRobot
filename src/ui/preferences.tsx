import React, { useState } from 'react'
import { Check, Download, Power, Upload, Trash2 } from 'lucide-react'
import { sources, type Source, type Settings } from '../core'
import type { State } from '../app'
import { fileData, type Run } from './client'
import { msg, type T } from './labels'
export function Preferences({
  s,
  t,
  run,
  busy,
  profile,
}: {
  s: State
  t: T
  run: Run
  busy: boolean
  profile: boolean
}) {
  const [c, set] = useState(s.settings),
    [api, key] = useState<string>(),
    [mail, password] = useState<string>()
  const update = (k: keyof Settings, value: any) =>
    set({
      ...c,
      [k]: value,
      ...(['facts', 'name', 'links', 'answers', 'email'].includes(k) ? { verified: false } : {}),
    })
  const field = (k: keyof Settings, title: string, placeholder = '', n = 0) => {
    const value = c[k]
    if (typeof value === 'boolean')
      return (
        <label key={k} className="check">
          <input type="checkbox" checked={value} onChange={(e) => update(k, e.target.checked)} />
          {title}
        </label>
      )
    return (
      <label key={k}>
        {title}
        {n ? (
          <textarea
            rows={n}
            placeholder={placeholder}
            value={String(value)}
            onChange={(e) => update(k, e.target.value)}
          />
        ) : (
          <input
            type={typeof value === 'number' ? 'number' : k === 'email' ? 'email' : 'text'}
            min="0"
            step={k === 'budget' ? '.01' : '1'}
            value={String(value)}
            placeholder={placeholder}
            onChange={(e) =>
              update(k, typeof value === 'number' ? Number(e.target.value) : e.target.value)
            }
          />
        )}
      </label>
    )
  }
  const pick = (k: keyof Settings, title: string, list: string[], labels?: string[]) => (
    <label>
      {title}
      <select
        value={String(c[k])}
        onChange={(e) => update(k, typeof c[k] === 'number' ? Number(e.target.value) : e.target.value)}
      >
        {list.map((v, i) => (
          <option key={v} value={v}>
            {labels?.[i] || v || t('Qualquer', 'Any')}
          </option>
        ))}
      </select>
    </label>
  )
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (
      !profile &&
      c.live &&
      (!s.settings.live || (c.auto && !s.settings.auto)) &&
      !confirm(
        t(
          'Ativar envios reais? Confira os destinatários e o limite diário.',
          'Enable real sends? Check recipients and your daily limit.',
        ),
      )
    )
      return
    const r = await run('settings', {
      settings: { ...c, locale: s.settings.locale, paused: s.settings.paused },
      api,
      mail,
    })
    if (r) {
      set(r.settings)
      key(undefined)
      password(undefined)
    }
  }
  return (
    <form onSubmit={save} className="preferences">
      <div className="title top">
        <h1>{profile ? t('Meu perfil', 'My profile') : t('Configurações', 'Settings')}</h1>
        <button className="primary" disabled={busy}>
          <Check />
          {t('Salvar', 'Save')}
        </button>
      </div>
      {profile ? (
        <>
          <section className="pad">
            <h3>{t('Dados profissionais', 'Professional details')}</h3>
            <p>
              {t(
                'Confira os fatos antes de ativar a personalização. Seus dados de contato são inseridos localmente.',
                'Check your facts before enabling personalization. Contact details are added locally.',
              )}
            </p>
            <div className="two">
              {field('name', t('Nome completo', 'Full name'))}
              {field('email', 'Email')}
            </div>
            {field('links', t('Links e telefone', 'Links and phone'), 'GitHub · LinkedIn · Portfolio')}
            <label className="button upload">
              <Upload />
              {t('Extrair texto do currículo', 'Extract CV text')} · PDF, DOCX, TXT
              <input
                hidden
                type="file"
                accept=".txt,.pdf,.docx"
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  if (!f) return
                  if (f.size > 6000000) {
                    alert(msg('file', t))
                    return
                  }
                  const r = await run('extract', { name: f.name, data: await fileData(f) })
                  if (r) update('facts', [c.facts, r.text].filter(Boolean).join('\n'))
                }}
              />
            </label>
            <p>
              {t(
                'Um fato por linha. Use || para separar a versão em português da versão em inglês. Remova contatos, documentos e dados pessoais antes de confirmar.',
                'Use one fact per line. Separate Portuguese and English with ||. Remove contact details, IDs and personal data before confirming.',
              )}
            </p>
            {field(
              'facts',
              t('Experiência, projetos e habilidades', 'Experience, projects and skills'),
              'Desenvolvi APIs em Go || Built APIs in Go',
              9,
            )}
            {field(
              'answers',
              t('Respostas autorizadas, uma por linha', 'Approved answers, one per line'),
              'CLT · R$ … / mês || CLT · BRL … / month',
              4,
            )}
            {field(
              'verified',
              t(
                'Conferi estes dados e autorizo o envio dos fatos e respostas ao DeepSeek para análise.',
                'I verified these details and authorize sending career facts and answers to DeepSeek for analysis.',
              ),
            )}
          </section>
          <section className="pad">
            <h3>{t('Filtros da busca', 'Search preferences')}</h3>
            <p>
              {t(
                'Separe os termos por vírgula. Deixe em branco para não filtrar.',
                'Separate terms with commas. Leave blank to remove a filter.',
              )}
            </p>
            {field(
              'roles',
              t('Cargos aceitos (qualquer termo)', 'Accepted titles (any term)'),
              'Developer, Engineer',
              2,
            )}
            <div className="two">
              {field(
                'required',
                t('Tecnologias obrigatórias (todas)', 'Required technologies (all)'),
                'React, Node.js',
              )}
              {field('preferred', t('Preferências', 'Preferred skills'), 'AWS, PostgreSQL')}
              {field('excluded', t('Excluir termos', 'Exclude terms'))}
              {field('level', t('Níveis', 'Seniority'), 'Pleno, Senior')}
              {field('location', t('Localidades', 'Locations'))}
              {pick('contract', t('Contrato', 'Contract'), ['', 'CLT', 'PJ'])}
              {field('minSalary', t('Salário desejado', 'Preferred pay'))}
              {pick('currency', t('Moeda', 'Currency'), ['BRL', 'USD', 'EUR'])}
              {pick(
                'period',
                t('Período', 'Period'),
                ['month', 'year'],
                [t('Mensal', 'Monthly'), t('Anual', 'Yearly')],
              )}
              {field('threshold', t('Nota mínima para automação (%)', 'Minimum automation score (%)'))}
            </div>
            {field('remoteOnly', t('Apenas trabalho remoto', 'Remote only'))}
          </section>
        </>
      ) : (
        <>
          <section className="pad">
            <h3>{t('Busca e fontes', 'Search and sources')}</h3>
            <div className="two">
              {field('query', t('Busca no Gupy, Sólides e Joonow', 'Gupy, Sólides and Joonow query'))}
              {pick(
                'interval',
                t('Busca automática', 'Search frequency'),
                ['0', '30', '60', '180', '360', '720', '1440'],
                ['Manual', '30 min', '1 h', '3 h', '6 h', '12 h', '24 h'],
              )}
            </div>
            {(Object.keys(sources) as Source[])
              .filter((k) => k !== 'manual')
              .map((k) => (
                <div key={k} className="source">
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={c.enabled.includes(k)}
                      onChange={(e) =>
                        update(
                          'enabled',
                          e.target.checked ? [...c.enabled, k] : c.enabled.filter((x) => x !== k),
                        )
                      }
                    />
                    {sources[k]}
                  </label>
                  <div className="spacer" />
                  <small>{s.health[k]?.error || (s.health[k]?.count ?? '—')}</small>
                  {['gupy', 'solides'].includes(k) && (
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={k === 'gupy' ? 'https://portal.gupy.io/' : 'https://vagas.solides.com.br/'}
                    >
                      Portal ↗
                    </a>
                  )}
                </div>
              ))}
            <p>
              {t(
                'Códigos das páginas de empresas separados por vírgula, até 12 por fonte.',
                'Company board codes, comma separated, up to 12 per source.',
              )}
            </p>
            <div className="two">
              {field('greenhouse', 'Greenhouse', 'stone')}
              {field('lever', 'Lever', 'ciandt')}
            </div>
          </section>
          <section className="pad">
            <h3>DeepSeek API</h3>
            <p>
              {t(
                'A análise usa créditos da sua conta. A estimativa considera a tarifa de pico, sem desconto de cache.',
                'Analysis uses your account credits. Estimates use peak rates without caching discounts.',
              )}{' '}
              <a
                href="https://api-docs.deepseek.com/quick_start/pricing"
                target="_blank"
                rel="noreferrer"
              >
                {t('Preços', 'Pricing')} ↗
              </a>
            </p>
            <label>
              API key {s.api ? ' · ✓' : ''}
              <input
                type="password"
                autoComplete="new-password"
                value={api ?? ''}
                placeholder={s.api ? '••••••••' : 'sk-…'}
                onChange={(e) => key(e.target.value)}
              />
            </label>
            {s.api && (
              <button type="button" onClick={() => key('')}>
                {api === ''
                  ? t('Remoção pendente', 'Removal pending')
                  : t('Remover chave', 'Remove key')}
              </button>
            )}
            <div className="two">
              {pick(
                'model',
                t('Modelo', 'Model'),
                ['deepseek-flash', 'deepseek-v4-pro'],
                ['DeepSeek V4.1-Flash-1214 · deepseek-flash', 'DeepSeek V4 Pro'],
              )}
              {field('budget', t('Orçamento diário (USD)', 'Daily budget (USD)'))}
            </div>
          </section>
          <section className="pad">
            <h3>{t('Envio por email', 'Email delivery')}</h3>
            <p>
              {t(
                'Use uma senha de aplicativo SMTP. Envio real desativado por padrão. A automação exige um endereço autorizado exato e instruções explícitas na vaga.',
                'Use an SMTP app password. Live sending starts off. Automation requires an exact trusted address and explicit email instructions in the listing.',
              )}
            </p>
            <div className="two">
              {field('mailHost', 'SMTP host', 'smtp.gmail.com')}
              {pick('mailPort', t('Porta TLS', 'TLS port'), ['465', '587'])}
              {field('mailUser', t('Usuário SMTP', 'SMTP username'), c.email)}
              <label>
                {t('Senha de aplicativo', 'App password')} {s.mail ? ' · ✓' : ''}
                <input
                  type="password"
                  autoComplete="new-password"
                  placeholder={s.mail ? '••••••••' : ''}
                  value={mail ?? ''}
                  onChange={(e) => password(e.target.value)}
                />
              </label>
            </div>
            {field('limit', t('Limite diário de envios', 'Daily send limit'))}
            {field(
              'trusted',
              t('Destinatários automáticos autorizados', 'Approved automatic recipients'),
              'jobs@example.com',
              2,
            )}
            {field('live', t('Ativar envios reais', 'Enable live email delivery'))}
            {field(
              'auto',
              t(
                'Enviar automaticamente para destinatários autorizados',
                'Auto-send to approved recipients',
              ),
            )}
          </section>
          <section className="pad">
            <h3>{t('Dados locais', 'Local data')}</h3>
            <p>
              {t(
                'O backup contém dados pessoais, sem senhas. Restaurar substitui os dados e desativa os envios.',
                'Backups include personal data and exclude credentials. Restoring replaces local data and disables delivery.',
              )}
            </p>
            <div className="flex wrap">
              <a className="button" href="/api/backup">
                <Download />
                Backup
              </a>
              <label className="button upload">
                {t('Restaurar', 'Restore')}
                <input
                  type="file"
                  accept=".json"
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    if (!f || !confirm(t('Substituir os dados locais?', 'Replace local data?'))) return
                    try {
                      const r = await run('restore', JSON.parse(await f.text()))
                      if (r) set(r.settings)
                    } catch {
                      alert(msg('backup', t))
                    }
                  }}
                />
              </label>
              <button
                className="bad"
                type="button"
                onClick={async () => {
                  if (
                    prompt(
                      t('Digite APAGAR para excluir os dados locais', 'Type DELETE to erase local data'),
                    ) === t('APAGAR', 'DELETE')
                  ) {
                    let r = await run('clear')
                    if (r) set(r.settings)
                  }
                }}
              >
                <Trash2 />
                {t('Apagar dados', 'Delete data')}
              </button>
              <button
                type="button"
                onClick={() =>
                  confirm(t('Encerrar o aplicativo local?', 'Stop the local app?')) && run('stop')
                }
              >
                <Power />
                {t('Encerrar', 'Stop app')}
              </button>
            </div>
          </section>
        </>
      )}
      <button className="primary" disabled={busy}>
        <Check />
        {t('Salvar alterações', 'Save changes')}
      </button>
    </form>
  )
}
