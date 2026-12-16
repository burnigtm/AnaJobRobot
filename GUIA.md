# AnaJobRobot no Windows

**Primeiro acesso?** Siga o [passo a passo com imagens](docs/primeira-busca.md) para testar três vagas fictícias sem chave de IA e sem enviar candidaturas. [English walkthrough](docs/first-search.md).

| Quero…                                  | Onde encontrar                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------- |
| Usar o código que baixei do GitHub      | [Instalação e teste isolado](docs/primeira-busca.md#iniciar-no-windows)         |
| Entender os números do painel           | [Três vagas de exemplo](docs/primeira-busca.md#testar-três-vagas)               |
| Gerar um currículo com a DeepSeek       | [Preparação dos documentos](docs/primeira-busca.md#preparar-uma-candidatura)    |
| Controlar os envios                     | [Portal, email e automação](docs/primeira-busca.md#escolher-como-se-candidatar) |
| Resolver um problema ou restaurar dados | [Soluções](docs/primeira-busca.md#resolver-problemas)                           |
| Saber o que roda sem um clique          | [Como funciona a automação](docs/automacao.md)                                  |

## Primeiros passos

1. Extraia o pacote inteiro e abra **Start AnaJobRobot.cmd**. O painel abre em http://127.0.0.1:4381. Se você baixou o código do GitHub, instale o Node.js 22.18 ou mais recente da série 22, execute `npm ci` e `npm run build` no Windows x64 e abra o arquivo de inicialização.
2. Clique em **Buscar vagas**. A busca funciona sem chave de IA. Em **Configurações**, escolha fontes, termo de busca, páginas de empresas e frequência. O computador precisa estar ligado e acordado. O botão PT-BR ou EN troca o idioma.
3. Em **Perfil**, importe um PDF com texto, DOCX ou TXT de até 6 MB ou cole o currículo. Confira a extração e mantenha um fato completo por linha. Para incluir a tradução aprovada, escreva “Criei APIs em Go || Built APIs in Go”. Remova documentos pessoais e dados de contato do texto. Use os campos próprios para contato.
4. Defina cargos, tecnologias, localidade, nível, contrato e remuneração. Separe alternativas por vírgula. Cadastre respostas por tipo de contrato. O salário desejado usado no filtro não autoriza uma resposta de pretensão salarial. Confirme os dados e salve.
5. Adicione sua chave da [DeepSeek](https://platform.deepseek.com/) em **Configurações**. O modelo padrão é deepseek-flash, que corresponde ao V4.1-Flash-1214 na data desta versão. O provedor pode atualizar esse nome. Configure o orçamento diário em dólares. Uma busca com IA pode gerar várias chamadas pagas. O custo é uma estimativa conservadora.
6. Abra uma vaga para ver a análise e os documentos. Confira as informações em **Revisão**. Edite o currículo, a carta, as respostas e o email separadamente. Revise as traduções e o PDF antes de enviar. Para uma vaga sem descrição, cole o texto no painel da vaga. Use **Importar vaga** para anúncios do LinkedIn e de outros sites.

## Candidaturas

O modo de prévia vem ativado. As buscas cobrem Backend Brasil, Front-End Brasil, Joonow, Greenhouse, Lever, Gupy e Sólides. A quantidade de vagas depende da consulta e das páginas de empresas configuradas. Se uma integração falhar, consulte o portal e importe a vaga manualmente.

Nos portais, abra o link, preencha o formulário e confirme o envio no próprio site. Só depois marque a candidatura como enviada. Em **Candidaturas**, registre entrevistas, propostas e recusas.

Para email, informe o servidor SMTP, usuário e senha de aplicativo. A porta 465 usa TLS e a 587 exige STARTTLS. O aplicativo usa o endereço do perfil como remetente e anexa o currículo em PDF. Teste com uma caixa própria antes de ativar o envio real. A automação exige também a opção de envio automático, destinatários exatos autorizados e limite diário. Vagas importadas manualmente, antigas, sem instruções claras ou com pendências exigem revisão. Em caso de dúvida sobre um envio, consulte a pasta de enviados. O aplicativo não repete o envio automaticamente.

## Privacidade e manutenção

A base local fica em %LOCALAPPDATA%\AnaJobRobot. As credenciais usam a proteção do Windows. A análise envia o anúncio, os fatos profissionais, preferências e respostas à DeepSeek. Revise os dados antes de confirmar. O backup contém dados pessoais e exclui as credenciais.

Fechar a aba mantém o serviço em execução. Use **Pausar** para suspender novas tarefas e **Configurações → Encerrar** para fechar o serviço. Antes de atualizar, faça um backup, encerre o aplicativo e substitua a pasta. A restauração substitui os dados, pausa a automação e exige cadastrar as credenciais novamente. Confira os envios posteriores ao backup antes de retomar.
