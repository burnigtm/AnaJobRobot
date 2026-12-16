# Como funciona a automação do AnaJobRobot

[English](automation.md) · [Passo a passo da primeira busca](primeira-busca.md) · [Guia rápido](../GUIA.md)

Esta referência explica tudo o que o aplicativo faz sem um clique: quando busca vagas, como interpreta cada anúncio, quando chama a DeepSeek, como monta os documentos e as condições exatas para enviar um email. Ela descreve o código da branch `main`. Os nomes de funções e arquivos indicam onde está a implementação.

## Visão geral

| Etapa                  | O que inicia                                                                         | Algo sai do seu computador?                                                               | Custo                   |
| ---------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- | ----------------------- |
| Busca                  | **Buscar vagas** ou a frequência em **Configurações → Busca e fontes**               | O aplicativo lê APIs públicas de vagas: GitHub, Joonow, Greenhouse, Lever, Gupy e Sólides | Gratuito                |
| Regras locais          | Cada vaga nova ou alterada                                                           | Não                                                                                       | Gratuito                |
| Análise com IA         | Uma busca, para as vagas que se qualificam, ou **Analisar com DeepSeek** em uma vaga | Texto mascarado da vaga, experiências e respostas aprovadas vão para a DeepSeek           | Pago, com limite diário |
| Documentos             | Uma análise aprovada na verificação                                                  | Não                                                                                       | Gratuito                |
| Email                  | **Enviar** em uma vaga, ou uma busca com o envio automático totalmente configurado   | Um email com `CV.pdf` sai pelo seu servidor SMTP                                          | Conforme o seu provedor |
| Expiração e manutenção | Um temporizador a cada 30 segundos, cada busca, importações e a inicialização        | Não                                                                                       | Gratuito                |

**Na instalação padrão nada é enviado.** A busca automática fica em **Manual**, os envios reais e automáticos ficam desativados e nenhuma chave da DeepSeek está salva. Até você mudar isso, a única atividade de rede é a leitura de vagas públicas quando você clica em **Buscar vagas**.

**O que o aplicativo nunca automatiza:** formulários nos sites das empresas, logins, LinkedIn, negociação salarial, respostas a recrutadores, anexos extras e agendamento de entrevistas. Isso sempre fica com você.

## Execução e agendamento

- **Um serviço local.** `npm start` ou **Start AnaJobRobot.cmd** inicia um serviço que escuta apenas em `127.0.0.1`, porta `4381` por padrão (`ANA_PORT`). Ele também abre a porta seguinte, `4382` por padrão, como trava para que só uma cópia rode por porta. Os dados ficam em `%LOCALAPPDATA%\AnaJobRobot\ana.sqlite`, ou em `ANA_HOME` quando definido.
- **O inicializador reaproveita a cópia em execução.** Se o painel responde, ele apenas o abre. Caso contrário, inicia o serviço em segundo plano, grava a saída em `startup.log` na pasta de dados, espera até cerca de 12 segundos e abre o navegador padrão. Defina `ANA_NO_BROWSER` para não abrir o navegador.
- **Um temporizador roda a cada 30 segundos.** Em cada ciclo, ele expira dados antigos da Joonow (veja [Expiração e retenção](#expiração-e-retenção)). Depois inicia uma busca se **Busca automática** não estiver em **Manual**, a automação não estiver pausada e já tiver passado o intervalo escolhido desde o início da última busca.
- **Frequências.** **Manual**, 30 min, 1 h, 3 h, 6 h, 12 h ou 24 h. O servidor recusa valores entre 1 e 29 minutos.
- **O intervalo conta a partir do início da última busca**, mesmo de uma busca que falhou. Quando o computador volta da suspensão ou o aplicativo reinicia, o primeiro ciclo inicia uma busca se o intervalo já passou. Intervalos perdidos não são repetidos.
- **Uma tarefa por vez.** Uma busca não faz nada se outra busca, um envio ou análise manual, ou o salvamento de uma credencial estiver em andamento. Uma busca agendada que não rodou tenta de novo no próximo ciclo.
- **Pausar** (**Pausar** / **Retomar** na barra lateral) interrompe buscas agendadas e manuais, encerra a fase de IA antes da próxima vaga e bloqueia todos os emails, inclusive os manuais. Uma requisição já em andamento pode terminar.
- **O painel se atualiza sozinho** a cada 2 segundos enquanto há trabalho em andamento e a cada 15 segundos no restante do tempo. O botão **Buscar vagas** mostra **Buscando…**, **Analisando…** ou **Enviando…**.
- **Nada roda com o aplicativo encerrado ou com o computador suspenso.**

## O que uma busca faz

`scan()` em `src/app.ts` executa estas etapas.

```mermaid
flowchart TD
  A["Buscar vagas ou agendamento"] --> B{"Pausado ou ocupado?"}
  B -->|pausado| X["Para: Automação pausada"]
  B -->|ocupado| Y["Não faz nada"]
  B -->|não| C["Registra o início e expira dados da Joonow"]
  C --> D["Consulta todas as fontes ativas em paralelo"]
  D --> E["Por fonte: une anúncios, aplica regras locais, encerra vagas ausentes, registra o status"]
  E --> F{"Perfil confirmado e chave DeepSeek salva?"}
  F -->|não| Z["Fim"]
  F -->|sim| G["Próxima vaga, da mais recente"]
  G --> H{"Qualifica-se para análise?"}
  H -->|não| G
  H -->|sim| I["Análise DeepSeek e montagem dos documentos"]
  I --> J{"Mesmo destinatário nos últimos 30 dias?"}
  J -->|sim| K["Fica em Revisão"] --> G
  J -->|não| L{"Todas as condições de envio automático passam?"}
  L -->|não| G
  L -->|sim| M["Envia o email"] --> G
```

1. **Proteção.** A busca termina na hora se outra tarefa estiver rodando, e falha com **Automação pausada** quando pausada.
2. **Início.** Registra o horário de início e expira dados antigos da Joonow.
3. **Descoberta.** Todas as fontes ativas são consultadas ao mesmo tempo. Para cada fonte, em uma única transação do banco de dados, o aplicativo:
   - une cada anúncio a uma vaga existente ou cria uma nova ([Detecção de duplicidade](#detecção-de-duplicidade));
   - marca cada anúncio retornado como _atualizado nesta busca_;
   - aplica as [regras locais](#regras-locais-de-elegibilidade) a toda vaga com status **Nova**;
   - encerra vagas que a fonte não lista mais, mas só quando a fonte comprova que a lista está completa ([Fontes de vagas](#fontes-de-vagas));
   - registra o status da fonte: a quantidade de anúncios, ou um código de erro exibido como **Falha**.

   Uma fonte com falha nunca bloqueia as outras. A transação dela é desfeita e as demais continuam.

4. **Fase de análise.** Só roda com o perfil confirmado e uma chave da DeepSeek salva. A chave é descriptografada uma vez. As vagas são percorridas da mais recente para a mais antiga. A fase **para** quando a automação é pausada, o perfil deixa de estar confirmado, uma credencial está sendo salva ou a chave salva muda. Uma vaga é **pulada** quando:
   - tem um rascunho desatualizado aguardando sua confirmação;
   - a última resposta da IA falhou na verificação e nem a vaga nem o perfil mudaram desde então;
   - veio de uma fonte, mas não foi atualizada nesta busca;
   - o status não é **Nova**, **Revisar** ou **Pronta**;
   - não tem descrição;
   - a fonte dela foi desativada.

   Vagas importadas manualmente nunca são "atualizadas", mas ainda são analisadas quando se qualificam, porque não têm uma fonte para atualizá-las.

5. **Por vaga.** O aplicativo faz a [análise com a DeepSeek](#análise-com-a-deepseek). Se o destinatário da vaga já recebeu uma tentativa nos últimos 30 dias, a vaga fica em **Revisão**. Caso contrário, se todas as [condições de envio automático](#condições-extras-para-envio-automático) passarem, o email é enviado.
6. **Erros.** Um problema específico de uma vaga deixa o ciclo continuar: resposta da IA não verificável, envio bloqueado, dados alterados durante a etapa, registro ausente ou tentativa duplicada. Qualquer outro problema encerra a fase de análise e mostra a mensagem: orçamento, chave, perfil, cofre do Windows, falhas HTTP ou de conexão, ou um envio incerto.

## Fontes de vagas

Cada requisição tem limite de 30 segundos. O HTML é convertido em texto simples e as descrições são cortadas em 18.000 caracteres. Anúncios sem título ou sem link são descartados. Um anúncio cujo prazo (`application_deadline`, `applicationDeadline` ou `validThrough`) já passou é descartado. Um prazo só com data vale até o fim desse dia em UTC; um prazo com horário expira nesse momento.

| Fonte            | Requisição                                                                                                      | O que o aplicativo guarda                                                                                                                                        | Encerramento e expiração                                                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend Brasil   | Issues do GitHub em `backend-br/vagas`: abertas, mais recentes primeiro, 40 por requisição                      | Título, empresa a partir do texto após `@` no título, local a partir de `[colchetes]` e etiquetas, corpo da issue, data de criação. Pull requests são ignorados. | Quando o GitHub retorna menos de 40 itens, a lista está completa e as vagas abertas que não aparecem nela são encerradas. Com 40 itens, nada é encerrado. |
| Front-End Brasil | O mesmo em `frontendbr/vagas`                                                                                   | O mesmo                                                                                                                                                          | O mesmo                                                                                                                                                   |
| Joonow           | `country=BR&limit=20&q=<busca>`, mais a mesma busca com `work=Anywhere`, unidas pelo link                       | Título, empresa, cidade, região, país, modelo de trabalho, países do remoto, faixa salarial, data de publicação, link de candidatura, idioma                     | Expira 24 horas depois do último retorno. Veja [Expiração e retenção](#expiração-e-retenção).                                                             |
| Greenhouse       | Cada código de empresa (até 12, com letras, números, `_` e `-`), todas as vagas com conteúdo. Padrão `stone`.   | Título, `company_name` (ou o código), local, conteúdo, data da primeira publicação, código da empresa                                                            | Vagas ausentes de um quadro consultado nesta busca são encerradas.                                                                                        |
| Lever            | Cada código de empresa (até 12), 80 vagas por quadro. Padrão `ciandt`.                                          | Título, código como empresa, local e modelo de trabalho, links da vaga e da candidatura, descrição, listas e texto adicional, data de criação                    | Não são encerradas automaticamente.                                                                                                                       |
| Gupy             | Ferramenta de busca para candidatos `search_jobs`: a busca compartilhada, 20 resultados, mais recentes primeiro | Título, nome da página de carreiras (vazio quando confidencial), cidade, estado, país, modelo de trabalho, descrição, faixa salarial quando divulgada            | Não são encerradas automaticamente.                                                                                                                       |
| Sólides          | Ferramenta de busca para candidatos `buscar_vagas` com a busca compartilhada                                    | Título, empresa, local (sempre inclui Brasil), modalidade, e contrato, senioridade, informações de PcD, descrição e habilidades reunidos na descrição            | Não são encerradas automaticamente.                                                                                                                       |

A busca compartilhada (padrão `desenvolvedor`) vale para Joonow, Gupy e Sólides. Uma lista de quadros com código inválido faz a fonte falhar com **Confira os códigos das empresas.** Só 12 códigos por serviço são lidos. Os demais são ignorados.

**Idioma do anúncio.** A Joonow informa o idioma de cada vaga. Nas outras fontes, o aplicativo marca o anúncio como inglês se o título ou os primeiros 500 caracteres tiverem palavras comuns em inglês (_the, you, your, we, our, with, experience, engineer, developer_) e nenhuma de algumas palavras em português (_vaga, você, para, com, desenvolvedor_). Caso contrário, é português. **Importar vaga** usa o **Idioma da vaga** selecionado, que começa no idioma da interface.

## Detecção de duplicidade

`identity()` em `src/core.ts` e `Store.add()` em `src/store.ts`.

- **Identidade do link.** Só links `http` e `https` sem credenciais embutidas são aceitos. Para comparar links, o aplicativo coloca o domínio em minúsculas, remove `www.`, tira a `/` final, apaga parâmetros de rastreamento (`utm_*`, `ref`, `source`, `gh_src`, `trk`) e ordena os parâmetros restantes. O `#fragmento` é mantido.
- **Apelidos.** Uma vaga guarda a identidade de cada link de anúncio e de candidatura que correspondeu a ela. Um anúncio que corresponde a qualquer apelido atualiza essa vaga em vez de criar outra, e a fonte entra na lista de origens. Sem nenhum link, uma importação manual é identificada pela empresa, título e descrição.
- **Atualização pela mesma fonte.** Para uma vaga sem candidatura ou tentativa de envio, o aplicativo atualiza o horário da última aparição e o código do quadro. Se o anúncio volta depois de encerrado, ou se título, empresa, descrição, links, local, remuneração ou idioma mudaram, o aplicativo copia os novos dados e [invalida a análise](#quando-um-resultado-fica-desatualizado).
- **Descrição colada por você.** Colar uma descrição em uma vaga que não tinha uma guarda o texto como seu, marca possível duplicidade e invalida a análise. O texto colado tem prioridade sobre descrições futuras da fonte.
- **Possíveis duplicidades.** Uma vaga nova com empresa preenchida recebe o alerta quando outra vaga tem a mesma empresa e o mesmo título (sem considerar acentos e maiúsculas). Possíveis duplicidades sempre precisam de revisão e nunca são enviadas automaticamente.
- **Candidaturas existentes.** Importar um link que pertence a uma candidatura já enviada, em envio ou incerta não muda nada. O formulário mostra um aviso e mantém o seu texto.

## Regras locais de elegibilidade

`evaluate()` em `src/core.ts` lê título, local, descrição e remuneração juntos, sem considerar acentos e maiúsculas. Um **descarte** coloca a vaga em **Ignorada**. Qualquer outro alerta a envia para **Revisar**. Sem nenhum dos dois, a vaga continua **Nova** até ser analisada.

| Verificação              | Descarta a vaga quando                                                                                                                                                                                                                  | Envia para revisão quando                                                                                                                                                                                                                                           |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Região                   | O texto restringe candidatos a outro lugar: "US only", "USA/UK/Canada/Europe/EU/United States/India/EMEA only", "must be/reside/live (based/located) in the US/UK/Canada/Europe", ou "outside/excluding/except/exceto/excludes Brazil". | O local não menciona Brasil/Brazil/BR, o texto não diz remoto/based in/residir no/em todo o Brasil, e a vaga não é remota com worldwide/anywhere in the world/global remote/any country.                                                                            |
| Modelo de trabalho       | **Apenas trabalho remoto** está ativado e a vaga diz presencial/híbrido/hybrid/on-site/in office sem dizer remoto.                                                                                                                      | A vaga menciona trabalho remoto e presencial ou híbrido, ou **Apenas trabalho remoto** está ativado e a vaga nunca diz remoto.                                                                                                                                      |
| Cargo                    | Nenhum termo de cargo aceito aparece no título. O padrão inclui developer, desenvolvedor, software, frontend, backend, full stack, programador, engenheiro de dados e devops.                                                           | —                                                                                                                                                                                                                                                                   |
| Termos excluídos         | Qualquer termo excluído aparece em qualquer parte.                                                                                                                                                                                      | —                                                                                                                                                                                                                                                                   |
| Contrato                 | Há preferência de contrato e a vaga menciona só o outro tipo (CLT ou PJ).                                                                                                                                                               | Há preferência e a vaga não menciona nenhum dos dois.                                                                                                                                                                                                               |
| Localidade               | —                                                                                                                                                                                                                                       | Há termos de localidade e nenhum aparece.                                                                                                                                                                                                                           |
| Senioridade              | —                                                                                                                                                                                                                                       | Há termos de senioridade e nenhum aparece no título.                                                                                                                                                                                                                |
| Tecnologias obrigatórias | —                                                                                                                                                                                                                                       | Falta algum termo obrigatório.                                                                                                                                                                                                                                      |
| Remuneração              | —                                                                                                                                                                                                                                       | Há salário desejado e o aplicativo não encontra valor nessa moeda (R$/BRL, US$/USD, €/EUR), o valor é menor, ou falta a palavra do período (month/mensal/mês ou year/anual/ano). "k" e "mil" multiplicam por 1.000. O aplicativo nunca converte moedas ou períodos. |
| Descrição                | —                                                                                                                                                                                                                                       | A descrição está vazia.                                                                                                                                                                                                                                             |
| Possível duplicidade     | —                                                                                                                                                                                                                                       | Veja [Detecção de duplicidade](#detecção-de-duplicidade).                                                                                                                                                                                                           |

As competências preferidas nunca descartam nem marcam uma vaga. Elas vão para a DeepSeek para ajudar a classificar a análise.

## Status das vagas

```mermaid
stateDiagram-v2
  state "Verificar envio" as Verificar_envio
  [*] --> Nova: encontrada ou importada
  Nova --> Ignorada: uma regra local descarta
  Nova --> Revisar: alerta de regra ou análise com alertas
  Nova --> Pronta: análise sem alertas
  Revisar --> Ignorada: Ignorar
  Ignorada --> Revisar: Reabrir
  Pronta --> Enviando: Enviar ou email automático
  Revisar --> Enviando: Enviar
  Enviando --> Enviada: servidor SMTP aceitou
  Enviando --> Verificar_envio: erro, tempo esgotado ou falha
  Verificar_envio --> Enviada: Marcar como enviada
  Nova --> Encerrada: a fonte deixou de listar
  Encerrada --> Nova: o anúncio voltou
  Enviada --> Entrevista
  Enviada --> Proposta
  Enviada --> Recusada
```

| Status (PT / EN)                  | Significado                                                                    | Onde aparece                    |
| --------------------------------- | ------------------------------------------------------------------------------ | ------------------------------- |
| Nova / New                        | Passou pelas regras locais, ainda sem análise                                  | Painel, **Vagas**               |
| Revisar / Review                  | Precisa da sua atenção: um alerta, uma decisão manual ou uma análise com falha | **Revisão**, **Vagas**          |
| Pronta / Ready                    | Analisada sem alertas                                                          | **Revisão**, **Vagas**          |
| Ignorada / Skipped                | Descartada por uma regra ou por você                                           | **Vagas**, filtro **Ignorada**  |
| Encerrada / Closed                | Não listada mais, ou um arquivo expirado da Joonow                             | **Vagas**, filtro **Encerrada** |
| Enviando / Sending                | Um email está sendo enviado agora                                              | **Vagas**                       |
| Verificar envio / Verify delivery | O resultado do envio é desconhecido                                            | **Revisão**, **Vagas**          |
| Enviada / Sent                    | O servidor SMTP aceitou o email, ou você marcou como enviada                   | **Candidaturas**                |
| Entrevista, Proposta, Recusada    | Resultados que você registra                                                   | **Candidaturas**                |

**Enviando**, **Verificar envio**, **Enviada** e os três resultados são finais: a vaga nunca mais pode ser analisada ou enviada por email. Qualquer vaga que não esteja em envio, mesmo encerrada, pode ser marcada como enviada. Os resultados só ficam disponíveis depois que uma candidatura é registrada. O contador **Vagas abertas** do painel inclui tudo o que não está ignorado, encerrado ou enviado.

## Análise com a DeepSeek

`analyze()` em `src/ai.ts`.

### Quando uma vaga é analisada

- **Durante uma busca**, para as vagas que atendem às condições da [etapa 4](#o-que-uma-busca-faz).
- **Sob demanda**, com **Analisar com DeepSeek** em uma vaga com descrição e sem rascunho. Uma solicitação manual também tenta de novo uma vaga cuja última resposta falhou na verificação.
- **Nunca duas vezes para os mesmos dados.** Se o rascunho já corresponde à vaga e ao perfil atuais, nenhuma requisição é feita.
- **Nunca para vagas finais, encerradas ou com rascunho desatualizado.** Uma vaga que você confirmou com rascunho desatualizado espera a sua decisão.
- **As regras locais vêm primeiro.** Se uma regra agora descarta a vaga, ela vai para **Ignorada** sem requisição.
- **Requisitos.** Um perfil confirmado com nome e pelo menos uma experiência (**Confirme os dados no Perfil primeiro.**) e uma chave salva (**Adicione a chave DeepSeek em Configurações.**).

### O que é enviado

Uma requisição para `https://api.deepseek.com/chat/completions` com temperatura 0, saída em JSON, raciocínio desativado, limite de 1.600 tokens de resposta e tempo limite de 45 segundos. Ela contém:

- o idioma da interface e o idioma da vaga;
- o título, o local e os primeiros 10.000 caracteres da descrição;
- cada linha de experiência, como `Português || English` quando existem as duas versões;
- cada linha de resposta aprovada;
- as competências preferidas e as tecnologias obrigatórias.

Antes do envio, endereços de email, links `http(s)` e sequências parecidas com telefone, com 10 ou mais dígitos, são trocados por `[redacted]`. Seu nome, email, links, localidade, senioridade, contrato e salário desejado **não** são enviados. O aplicativo acrescenta os dados de contato localmente ao montar os documentos. O mascaramento usa padrões de texto, então remova dados sensíveis das experiências antes de confirmar o perfil.

Os modelos disponíveis são `deepseek-flash` (exibido como DeepSeek V4.1-Flash-1214) e `deepseek-v4-pro`. O provedor decide qual versão responde a cada nome.

### Orçamento diário

Antes de cada requisição, o aplicativo reserva um custo estimado:

> (tamanho da requisição em bytes × preço de entrada + 1.600 × preço de saída) ÷ 1.000.000

Os preços estão fixos em `src/ai.ts`, por milhão de tokens: USD 0,30 de entrada e 1,20 de saída para `deepseek-flash`, 1,32 e 3,96 para `deepseek-v4-pro`. Bytes superestimam tokens, então a estimativa é conservadora. Por exemplo, uma requisição de 20 KB com `deepseek-flash` reserva cerca de USD 0,008.

- Se o total do dia mais a reserva passar do **Orçamento diário (USD)**, nenhuma requisição é feita e o aplicativo mostra **Limite diário de IA atingido.** Um orçamento 0 bloqueia todas as requisições.
- A reserva é registrada antes da requisição. Quando a DeepSeek informa o uso de tokens, a reserva é trocada pelo custo real. Uma requisição com falha mantém a reserva.
- "Hoje" é o dia do calendário local do seu computador. A cobrança do provedor é a referência oficial.

### Como a resposta é verificada

`validateMatch()` em `src/validation.ts` rejeita a resposta inteira quando qualquer verificação falha:

- o JSON precisa ter nota de 0 a 100, justificativa, pelo menos uma experiência, pelo menos uma citação, uma lista de pendências, uma lista de perguntas e um idioma (`pt` ou `en`);
- o perfil ainda precisa estar confirmado;
- cada experiência escolhida precisa existir no seu perfil. Para um documento em português, uma experiência escrita só em inglês precisa de tradução;
- cada citação precisa aparecer palavra por palavra (sem considerar acentos e maiúsculas) no título, no local ou nos primeiros 10.000 caracteres mascarados da descrição;
- uma tradução precisa pertencer a uma experiência escolhida e manter exatamente os mesmos números do original.

Se a vaga ou o perfil mudou enquanto a DeepSeek respondia, a resposta é descartada com **Dados atualizados. Abra a vaga novamente.** O custo continua contando.

Uma resposta rejeitada leva a vaga para **Revisar** com **Não foi possível verificar as informações da IA.** O aplicativo guarda os dados que falharam. Buscas seguintes pulam a vaga até a vaga ou o perfil mudar. **Analisar com DeepSeek** faz uma nova tentativa paga.

### Alertas adicionados após a análise

Uma análise verificada só fica **Pronta** quando não tem alertas e você não assumiu a vaga manualmente. Caso contrário, vai para **Revisar**.

| Alerta                    | Mensagem                                                               | Aparece quando                                                                                                                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alertas das regras locais | Veja [Regras locais de elegibilidade](#regras-locais-de-elegibilidade) | Mantidos das regras                                                                                                                                                                                                        |
| `duplicate`               | Possível duplicidade. Confira o histórico.                             | A vaga é uma possível duplicidade                                                                                                                                                                                          |
| `score`                   | Abaixo da nota mínima                                                  | Nota abaixo da **Nota mínima para automação (%)**, 80 por padrão                                                                                                                                                           |
| `answer`                  | Resposta pendente                                                      | O modelo listou requisitos pendentes, ou uma pergunta de triagem não tem resposta aprovada                                                                                                                                 |
| `portal`                  | Conclua no site da empresa                                             | Nenhum destinatário de email foi encontrado                                                                                                                                                                                |
| `instructions`            | Confira as instruções da empresa                                       | O modelo encontrou perguntas de triagem, a descrição passa de 10.000 caracteres, ou menciona palavras como salary, pretensão, assunto/subject, GitHub, portfólio, cover letter, carta de apresentação, apenas, only ou PcD |
| `translation`             | Confira a tradução                                                     | O modelo traduziu uma experiência, ou um documento em inglês usa uma experiência sem versão aprovada em inglês                                                                                                             |

## Montagem dos documentos

`assemble()` em `src/core.ts` monta um rascunho no idioma escolhido pelo modelo.

- **Currículo.** Nome, depois email e links, depois o título da vaga, um cabeçalho (_Experiência e competências relevantes_ ou _Relevant experience and skills_) e um item por experiência escolhida, na ordem do modelo. Cada experiência usa a sua tradução aprovada depois de `||` ou a tradução verificada do modelo.
- **Carta.** Uma saudação com o nome da empresa, uma frase citando o cargo, uma frase opcional que cita um trecho curto do anúncio (menos de 68 caracteres, com letras, números e pontuação simples), as três primeiras experiências escolhidas, um fechamento e o seu nome.
- **Respostas.** Cada pergunta de triagem seguida da resposta aprovada escolhida pelo modelo, ou `—`.
- **Corpo do email.** A carta seguida das respostas.
- **Assunto.** O texto de `assunto:` ou `subject:` do próprio anúncio, quando existir (de 2 a 125 caracteres). Caso contrário, `<cargo> — <seu nome>`.
- **Destinatário.** Preenchido só quando a descrição tem exatamente um endereço de email distinto e um convite explícito, como "apply by/via/to", "email your CV/resume/application", "send … CV/resume/email", "envie/enviar … currículo/CV/e-mail" ou "candidatura por e-mail". Caso contrário, fica vazio e a vaga recebe o alerta para concluir no site da empresa.
- **PDFs.** Páginas A4 em Helvetica, primeira linha em negrito. Caracteres que a fonte não desenha viram `?`. O email anexa apenas `CV.pdf`. A carta vai no corpo, e **Carta PDF** é um download separado.

Editar a carta ou as respostas não reescreve o corpo do email. Edite cada campo que pretende enviar.

## Quando um resultado fica desatualizado

Cada rascunho guarda uma impressão digital (`version()` em `src/store.ts`) do anúncio e das configurações que influenciam a análise:

- **Anúncio:** título, empresa, descrição, links, local, remuneração e idioma.
- **Perfil e análise:** nome, email do remetente, links, experiências, respostas aprovadas, confirmação do perfil, cargos aceitos, tecnologias obrigatórias e competências preferidas, senioridade, termos excluídos, localidade, **Apenas trabalho remoto**, contrato, salário desejado, moeda, período, nota mínima e modelo.

Mudar o idioma da interface, as fontes, a busca, a frequência, o orçamento, a caixa de email, os destinatários autorizados, as opções de envio ou o limite diário não afeta os rascunhos.

Quando a impressão digital muda porque você salvou configurações, uma fonte atualizou o anúncio, um anúncio encerrado voltou ou você colou uma descrição, `invalidate()` é executada:

- **Vagas em que você não mexeu** perdem rascunho, nota e alertas, voltam para **Nova** e passam de novo pelas regras locais.
- **Vagas que você assumiu manualmente** (ignoradas, reabertas, editadas ou retidas por destinatário repetido) mantêm o status: **Revisar**, ou **Ignorada** se você as ignorou. O rascunho, se houver, é mantido e marcado como desatualizado.
- **Um rascunho desatualizado** nunca é reanalisado, analisado durante buscas ou enviado. O painel da vaga explica o que mudou. Confira cada campo e escolha **Confirmar rascunho**. Confirmar registra o rascunho como atual e permite **Enviar** manualmente. Confirmar nunca envia nada.

Salvar configurações sem mudar nenhum dos campos acima mantém os rascunhos atuais válidos. Uma vaga que nunca foi analisada não tem impressão digital, então passa de novo pelas regras locais a cada salvamento.

## Decisões manuais

As suas ações marcam a vaga como assumida por você. Vagas assumidas nunca são enviadas automaticamente, e atualizações ou mudanças de configuração posteriores mantêm a sua decisão.

| Ação                                         | Efeito                                                                                                                           |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Ignorar**                                  | Move a vaga para **Ignorada** e registra que foi escolha sua                                                                     |
| **Reabrir**                                  | Devolve uma vaga ignorada para **Revisar**, sob decisão manual. Uma regra local ainda pode descartá-la de novo durante a análise |
| **Salvar rascunho** / **Confirmar rascunho** | Guarda o rascunho editado como atual, remove o aviso de desatualizado e mantém a vaga em **Revisar**                             |
| **Analisar com DeepSeek**                    | Faz uma análise paga, inclusive depois de uma falha                                                                              |
| **Enviar**                                   | Pede confirmação e executa a [sequência de envio](#sequência-de-envio) uma vez                                                   |
| **Marcar como enviada**                      | Registra uma candidatura feita em outro lugar. Vale para vagas encerradas e bloqueia qualquer email posterior para a vaga        |
| **Entrevista**, **Proposta**, **Recusada**   | Registra um resultado depois de uma candidatura                                                                                  |

Cada ação entra no histórico da vaga com data e hora. Se a vaga mudou desde que você a abriu, a ação é recusada com **Dados atualizados. Abra a vaga novamente.**

## Envio por email

`allowed()` e `deliver()` em `src/delivery.ts`.

### Condições para qualquer envio

Envios manuais e automáticos exigem todos estes itens:

- **Ativar envios reais** está ligado e a automação não está pausada;
- o perfil está confirmado e o email do remetente é válido;
- há um servidor SMTP e a senha de aplicativo está salva;
- a vaga tem um rascunho com destinatário válido, atual e não desatualizado;
- a vaga nunca teve tentativa de envio e não está em estado final;
- a vaga está **Pronta** ou em **Revisar**;
- a fonte viu a vaga nas últimas 24 horas (importações manuais: importadas ou reimportadas nas últimas 24 horas);
- hoje houve menos tentativas do que o **Limite diário de envios**.

O botão **Enviar** só aparece em uma vaga aberta e não ignorada, com rascunho salvo que tenha destinatário, e com os envios reais ativados. Ele pede confirmação.

### Condições extras para envio automático

Durante uma busca, um email sai sem clique só quando, além disso:

- **Enviar automaticamente para destinatários autorizados** está ligado;
- a vaga está **Pronta**: sem alertas, nota igual ou acima da mínima, sem possível duplicidade e sem decisão manual;
- o destinatário é exatamente o único endereço convidado pelo anúncio e corresponde exatamente a uma entrada em **Destinatários automáticos autorizados** (diferenciando maiúsculas e minúsculas);
- a vaga veio de uma fonte, não de importação manual, e essa fonte continua ativa;
- a fonte retornou a vaga nesta mesma busca;
- o anúncio tem data de publicação com menos de 7 dias;
- nenhuma tentativa foi para o mesmo destinatário nos últimos 30 dias.

### Sequência de envio

```mermaid
sequenceDiagram
  participant App as AnaJobRobot
  participant SMTP as Seu servidor SMTP
  App->>App: Confere condições, limite diário e destinatário repetido
  App->>App: Gera CV.pdf e a mensagem
  App->>SMTP: Conecta e faz login para verificar
  SMTP-->>App: OK, ou um erro que não consome tentativa
  App->>App: Confere tudo de novo e reserva a tentativa como Enviando
  App->>SMTP: Envia a mensagem
  SMTP-->>App: Aceita significa Enviada. Qualquer outra coisa significa Verificar envio
```

1. **Conferir** as condições acima. Um envio automático para um destinatário recente fica retido em **Revisar**.
2. **Preparar** a conexão: a porta 465 usa TLS desde o início, a 587 precisa ativar STARTTLS. O usuário é o **Usuário SMTP** ou o email do remetente. O tempo limite de conexão é 15 segundos e o de comunicação, 30 segundos. A biblioteca de email não pode ler arquivos locais nem links.
3. **Gerar** a mensagem: do email do remetente, para o destinatário, com o assunto sem quebras de linha, o corpo em texto simples e `CV.pdf`.
4. **Verificar** a conexão e o login. Se falhar, nada é registrado, nenhuma tentativa é consumida e a vaga continua pronta para envio depois que você corrigir as configurações.
5. **Conferir de novo**, sem esperar nada no meio: a vaga não mudou, todas as condições continuam válidas, servidor, porta, usuário e senha não mudaram, o limite diário ainda tem espaço e, nos envios automáticos, a fonte continua ativa e o destinatário continua sem envio recente.
6. **Reservar** a tentativa. A vaga passa para **Enviando** com o horário da tentativa, uma cópia do remetente e do rascunho e, na Joonow, o cargo e a empresa.
7. **Enviar.** Se o servidor aceita a mensagem, a vaga passa para **Enviada** com o identificador da mensagem no histórico. Com qualquer erro, tempo esgotado ou queda do aplicativo, passa para **Verificar envio**.

**Enviada** significa que o seu servidor SMTP aceitou a mensagem. Isso não prova que a empresa a recebeu.

### Limite diário e destinatários repetidos

- O **Limite diário de envios** (padrão 3, até 100) conta cada tentativa reservada no dia do calendário local, inclusive as incertas. Não é possível ativar os envios reais com limite 0.
- Um endereço que recebeu uma tentativa nos últimos 30 dias, comparado sem diferenciar maiúsculas, coloca qualquer outra vaga destinada a ele em **Revisar** com **Possível duplicidade. Confira o histórico.** A verificação roda depois de cada análise durante uma busca, depois de **Analisar com DeepSeek** e dentro de cada envio automático. Se for mesmo outro cargo, abra a vaga em **Revisão** e use **Enviar**.

### Resultados incertos

**Verificar envio** nunca é repetido automaticamente. Confira a pasta de enviados da sua caixa de email e o comprovante do provedor. Se o email saiu, escolha **Marcar como enviada**. Se o aplicativo foi encerrado durante um envio, a vaga muda de **Enviando** para **Verificar envio** na próxima inicialização.

## Expiração e retenção

O aplicativo guarda os dados de um anúncio da Joonow por no máximo 24 horas depois do último retorno da Joonow. `currentJob()` e `Store.expire()` em `src/store.ts` aplicam isso a toda vaga da Joonow que nenhuma busca retornou por 24 horas.

- **Excluídas:** vagas sem descrição colada, sem decisão manual, sem candidatura e sem tentativa de envio.
- **Arquivadas:** todas as outras. Os dados do anúncio são removidos: o título vira "Joonow", e empresa, links, local e remuneração são apagados. As identidades dos links são trocadas por impressões SHA-256 irreversíveis, então um anúncio que volta ainda é reconhecido. O arquivo mantém a descrição colada, a descrição colada anterior, o seu rascunho (se você assumiu a vaga ou se candidatou), o histórico, os horários de tentativa e de candidatura, o comprovante, a cópia enviada e, nas candidaturas, o cargo e a empresa.
- **Status:** arquivos de vagas abertas ficam **Encerrada**. Candidaturas mantêm o status, e **Candidaturas** continua mostrando cargo e empresa.
- **Somente leitura:** um arquivo não pode ser analisado, editado ou enviado. Você pode copiar o texto, baixar os PDFs, registrar uma candidatura e, em **Dados para registrar uma candidatura já enviada**, informar cargo e empresa.
- **Anúncios que voltam.** Se a Joonow retornar o anúncio de novo, a vaga é restaurada com dados novos e a análise é invalidada. Se você importar o mesmo link manualmente, um arquivo sem candidatura volta para **Revisar** como importação manual com o seu novo texto, e o texto anterior fica em **Descrição anterior salva**. Um arquivo com candidatura recusa a importação com um aviso.
- **Quando roda.** O painel, os backups e os downloads de PDF sempre mostram a versão expirada sem alterar os dados guardados. O temporizador de 30 segundos, cada busca e cada importação gravam essa versão. Uma vaga em **Enviando** nunca expira no meio do envio.

Outras rotinas:

- **Encerramento** só acontece nos quadros do GitHub com lista completa e nos quadros do Greenhouse consultados ([Fontes de vagas](#fontes-de-vagas)). Uma vaga encerrada não pode ser analisada nem enviada por email, mas você pode marcá-la como enviada. Se o anúncio voltar, a vaga é reaberta e passa de novo pelas regras.
- **Backups** (**Configurações → Dados locais → Backup**) contêm tudo, exceto as credenciais salvas, já com a expiração da Joonow aplicada.
- **Restaurar** valida o arquivo, substitui todos os dados locais, remove as credenciais salvas, pausa a automação, desativa os envios reais e automáticos e coloca a frequência em **Manual**. Vagas salvas como **Enviando** passam para **Verificar envio**.

## Concorrência e recuperação

- **Uma tarefa por vez.** O aplicativo acompanha uma busca em andamento (buscando, analisando ou enviando), um envio ou análise manual e o salvamento de uma credencial. Uma busca não faz nada enquanto qualquer uma delas roda. **Analisar com DeepSeek** é recusado durante uma busca. **Enviar** e **Analisar** são recusados enquanto outra tarefa manual ou o salvamento de uma credencial roda. Salvar uma nova credencial é recusado durante uma tarefa manual ou um envio automático. Restaurar, limpar e **Encerrar** são recusados enquanto qualquer uma delas roda (**Há uma tarefa em andamento. Tente novamente.**). Um **Enviar** manual é permitido durante uma busca, e a reserva compartilhada mantém os dois dentro do limite diário.
- **Atualizações atômicas por fonte.** A união, as regras e o encerramento de cada fonte acontecem em uma transação do banco de dados, sem espera no meio.
- **Revisões.** Cada alteração salva em uma vaga aumenta a revisão. As ações do painel precisam informar a revisão atual, então duas janelas não sobrescrevem uma à outra.
- **Reserva antes do envio.** A última verificação e a reserva acontecem sem nada no meio, então a mesma vaga não pode ser enviada duas vezes e dois envios não ultrapassam o limite diário.
- **Credenciais.** A chave da DeepSeek e a senha SMTP são criptografadas com o DPAPI do Windows para a sua conta. Elas passam ao PowerShell pela entrada padrão, nunca pela linha de comando, sem travar o serviço. Se uma credencial muda durante a leitura, a leitura é recusada.
- **API apenas local.** O serviço só aceita requisições para o próprio endereço e origem em `127.0.0.1`. Toda alteração exige o token de sessão que o painel recebe.

## Referência de configurações

O servidor valida cada salvamento: campos de texto aceitam até 50.000 caracteres e números precisam ser finitos e não negativos.

| Configuração                                                                                                 | Onde                      | Padrão                                                                                           | Valores aceitos                                                |
| ------------------------------------------------------------------------------------------------------------ | ------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Busca compartilhada                                                                                          | Busca e fontes            | `desenvolvedor`                                                                                  | Texto                                                          |
| Busca automática                                                                                             | Busca e fontes            | Manual                                                                                           | Manual, ou 30 minutos ou mais. O menu oferece de 30 min a 24 h |
| Fontes ativas                                                                                                | Busca e fontes            | Todas as sete                                                                                    | Qualquer combinação                                            |
| Quadros do Greenhouse                                                                                        | Busca e fontes            | `stone`                                                                                          | Até 12 códigos: letras, números, `_`, `-`                      |
| Quadros do Lever                                                                                             | Busca e fontes            | `ciandt`                                                                                         | Até 12 códigos: letras, números, `_`, `-`                      |
| Modelo                                                                                                       | DeepSeek API              | `deepseek-flash`                                                                                 | `deepseek-flash`, `deepseek-v4-pro`                            |
| Orçamento diário (USD)                                                                                       | DeepSeek API              | 0,50                                                                                             | 0 ou mais. 0 bloqueia as requisições de IA                     |
| Servidor, porta e usuário SMTP                                                                               | Envio por email           | vazio, 465, vazio                                                                                | Porta 465 ou 587                                               |
| Limite diário de envios                                                                                      | Envio por email           | 3                                                                                                | Número inteiro até 100. Pelo menos 1 para envios reais         |
| Destinatários automáticos autorizados                                                                        | Envio por email           | vazio                                                                                            | Endereços separados por vírgula, ponto e vírgula ou linha      |
| Ativar envios reais                                                                                          | Envio por email           | desligado                                                                                        | Exige servidor, email do remetente e limite                    |
| Enviar automaticamente para destinatários autorizados                                                        | Envio por email           | desligado                                                                                        | Também exige envios reais                                      |
| Cargos aceitos, tecnologias obrigatórias, competências preferidas, termos excluídos, senioridade, localidade | Perfil → Filtros da busca | Cargos conforme [Regras locais de elegibilidade](#regras-locais-de-elegibilidade), demais vazios | Termos separados por vírgula, ponto e vírgula ou linha         |
| Apenas trabalho remoto                                                                                       | Perfil → Filtros da busca | desligado                                                                                        | Ligado ou desligado                                            |
| Contrato                                                                                                     | Perfil → Filtros da busca | Qualquer                                                                                         | Qualquer, CLT, PJ                                              |
| Salário desejado, moeda, período                                                                             | Perfil → Filtros da busca | 0, BRL, mensal                                                                                   | Moeda BRL, USD ou EUR. Período mensal ou anual                 |
| Nota mínima para automação (%)                                                                               | Perfil → Filtros da busca | 80                                                                                               | De 0 a 100                                                     |
| Confirmação do perfil                                                                                        | Perfil                    | desligada                                                                                        | Exige nome e pelo menos uma experiência                        |

## Mensagens e códigos de erro

| Mensagem                                                                | Código                   | Causa comum                                                                                    |
| ----------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------- |
| Automação pausada                                                       | `paused`                 | Uma busca foi pedida com a automação pausada                                                   |
| Confirme os dados no Perfil primeiro.                                   | `profile`                | Análise sem perfil confirmado, nome ou experiência                                             |
| Adicione a chave DeepSeek em Configurações.                             | `key`                    | Análise sem chave salva                                                                        |
| Limite diário de IA atingido.                                           | `budget`                 | A próxima requisição passaria do orçamento diário                                              |
| Não foi possível verificar as informações da IA.                        | `evidence`               | A resposta do modelo falhou em uma verificação                                                 |
| `DeepSeek HTTP <código>`                                                | —                        | A DeepSeek recusou a requisição, por exemplo por chave inválida                                |
| Erro ao acessar o cofre do Windows.                                     | `vault`                  | O DPAPI não conseguiu criptografar ou descriptografar uma credencial                           |
| Confira permissões, limites, validade da vaga e configurações de envio. | `blocked`                | Um envio ou ação não passou em uma condição                                                    |
| Dados atualizados. Abra a vaga novamente.                               | `stale`                  | A vaga ou uma credencial mudou durante a ação                                                  |
| Há uma tarefa em andamento. Tente novamente.                            | `busy`                   | Outra tarefa está rodando                                                                      |
| Verificar envio                                                         | `uncertain`              | O resultado SMTP é desconhecido. Veja [Resultados incertos](#resultados-incertos)              |
| Possível duplicidade. Confira o histórico.                              | `duplicate`              | A vaga já teve uma tentativa de envio                                                          |
| Confira os campos e limites antes de salvar.                            | `settings`               | Uma configuração está fora dos valores aceitos                                                 |
| Registro não encontrado.                                                | `missing`                | A vaga não existe mais, por exemplo depois da expiração da Joonow                              |
| Confira os códigos das empresas.                                        | `board`                  | Código de quadro ausente ou inválido                                                           |
| Confira o formato e o link.                                             | `format`                 | Uma fonte respondeu em formato inesperado, ou o link importado é inválido                      |
| Falha na conexão ou nos dados. Tente novamente.                         | `connection`             | Falha de rede, falha de login SMTP ou outro erro inesperado                                    |
| Falha (ao lado de uma fonte no painel)                                  | `HTTP <código>` e outros | A consulta à fonte falhou. **Configurações → Busca e fontes** mostra o código ao lado da fonte |

## Como a automação é testada

`npm test` roda todos os testes automatizados sem rede, com bancos de dados em memória, fontes simuladas, respostas de IA sintéticas e email em memória.

| Arquivo                  | Cobre                                                                                                                                                                                                                                                                         |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/core.test.ts`     | Elegibilidade no Brasil, remuneração, preferências, identidade de links, experiências verificadas, leitura das fontes, recuperação após reinício, reserva única de envio                                                                                                      |
| `tests/safety.test.ts`   | Condições de envio automático, exclusões regionais, ida e volta no DPAPI, aprovações desatualizadas, descrição colada, citações literais, números traduzidos                                                                                                                  |
| `tests/workflow.test.ts` | A mensagem SMTP exata, falhas isoladas de fontes, pausa, vagas de portal, análise reaproveitada                                                                                                                                                                               |
| `tests/api.test.ts`      | Proteção da API local, backups sem segredos, dados mínimos para a IA, controle do orçamento                                                                                                                                                                                   |
| `tests/review.test.ts`   | Decisões manuais após configurações, buscas e atualizações; lista completa e encerramento por quadro; prazos; cache de respostas com falha; expiração e reimportação da Joonow; alinhamento das linhas bilíngues; destinatários repetidos; verificação SMTP e envios incertos |

Dois scripts opcionais usam serviços reais:

- `npm run smoke` consulta todas as fontes com as configurações padrão e mostra quantos anúncios e links de candidatura cada uma retornou. Não grava nada.
- `npm run test:deepseek` faz requisições pagas à DeepSeek com experiências fictícias e nunca envia email. A chave vem de `DEEPSEEK_API_KEY` ou de uma solicitação oculta no terminal.
