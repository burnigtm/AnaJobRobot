# Da primeira busca à candidatura

[English](first-search.md) · [Como funciona a automação](automacao.md) · [Guia rápido](../GUIA.md)

Teste três vagas fictícias para entender como o aplicativo trata restrições de localização, anúncios repetidos e pendências. Você pode fazer o exercício sem currículo, chave da DeepSeek, email ou cadastro em um portal. Os links em `example.org` são ilustrativos.

## Iniciar no Windows

**Pacote portátil.** No Windows x64, extraia a pasta inteira. Abra **Start AnaJobRobot.cmd** ao lado de `node.exe`. Mantenha os arquivos juntos. Se o navegador não abrir, acesse o [painel local](http://127.0.0.1:4381/). Abrir o inicializador novamente reutiliza o serviço em execução.

**Código do GitHub.** A opção **Code → Download ZIP** baixa o código-fonte. Use o PowerShell no Windows x64 com Git, npm e Node.js 22.18 ou versão posterior da série 22. Para clonar o repositório privado, entre com uma conta que tenha acesso. Se já extraiu o ZIP do GitHub, abra o PowerShell na pasta que contém `package.json` e comece por `npm ci`.

```powershell
git clone https://github.com/burnigtm/AnaJobRobot.git
Set-Location AnaJobRobot
npm ci
npm run build
npm start
```

Abra o [painel](http://127.0.0.1:4381/). Mantenha o terminal aberto enquanto usa o aplicativo. Para encerrar o serviço em primeiro plano, pressione **Ctrl+C**. Para criar um pacote portátil, execute `npm run package` na pasta do projeto e copie a pasta `release/AnaJobRobot` inteira. A montagem do pacote precisa de internet para baixar a licença do Node.

<details open>
<summary>Já configurou seu perfil? Faça o teste em uma base vazia e separada.</summary>

Depois de compilar o projeto, abra **outra janela** do PowerShell na pasta do projeto. Escolha duas portas consecutivas livres. O exemplo usa 4451 e 4452. Execute estes comandos no lugar da inicialização normal.

```powershell
$env:ANA_HOME = Join-Path $env:TEMP ("AnaJobRobot-demo-" + [guid]::NewGuid())
$env:ANA_PORT = "4451"
npm start
```

Acesse o [painel de teste](http://127.0.0.1:4451/). Confira se os contadores estão zerados e se aparece **Modo de prévia**. Quando terminar, pressione **Ctrl+C** e feche essa janela. A base de teste fica na pasta indicada por `ANA_HOME`. Abra o aplicativo normal pelo inicializador ou em outro terminal.

</details>

## Testar três vagas

Mantenha os filtros originais, a busca em **Manual** e o envio de email desativado. Caso a interface esteja em inglês, clique em **EN** para mudar para português. Use **Importar vaga** três vezes. Copie cada coluna para um formulário separado, clique em **Importar** e feche os detalhes com **Esc**.

| Campo                  | Brasil                                                                                                  | País indefinido                                      | Somente EUA                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------- |
| Cargo                  | React Developer                                                                                         | Backend Developer                                    | Software Engineer                  |
| Empresa                | Estúdio Exemplo                                                                                         | Example Labs                                         | Example West                       |
| Local e modalidade     | Remoto · Brasil                                                                                         | Remote                                               | Remote · US only                   |
| URL                    | `https://example.org/jobs/react-br`                                                                     | `https://example.org/jobs/backend`                   | `https://example.org/jobs/us`      |
| Salário e período      | R$ 12.000 por mês                                                                                       | USD 80,000 per year                                  | Deixe em branco                    |
| Idioma da vaga         | Português                                                                                               | English                                              | English                            |
| Descrição e instruções | Vaga CLT para desenvolvimento de interfaces com React e TypeScript. Candidatura pelo portal da empresa. | Build APIs in Node.js. Apply on the company website. | US only. Experience building APIs. |
| Resultado esperado     | **Nova**                                                                                                | **Revisar**                                          | **Ignorada**                       |

![Painel com duas vagas abertas, uma para revisar e nenhuma enviada](images/guia-painel.png)

As **duas vagas abertas** já incluem a que precisa de revisão. Para localizar a terceira, abra **Vagas** e filtre por **Ignorada**. No painel, um traço (—) indica que a fonte ainda não tem resultado de busca. Depois da busca, zero indica que ela não retornou vagas. O contador **Enviadas hoje** deve continuar zerado.

Abra **Backend Developer**. A vaga é remota, mas o anúncio não diz se a empresa contrata quem mora no Brasil. Confira as restrições no anúncio original antes de se candidatar. Se a empresa excluir o Brasil, clique em **Ignorar**.

![Detalhes da vaga com o aviso para conferir se a empresa aceita residentes no Brasil](images/guia-revisao.png)

**Teste de duplicidade.** Importe a primeira vaga novamente com o endereço `https://example.org/jobs/react-br?utm_source=guide` e os demais campos iguais. O aplicativo ignora esse parâmetro de rastreamento na comparação. A lista em **Vagas** deve continuar com três registros. Se o aplicativo sinalizar possível duplicidade entre links diferentes, confira o histórico.

**Antes de conectar a DeepSeek**, feche a instância de teste e volte à habitual. Se você usou sua base normal, abra cada vaga fictícia em **Vagas** e clique em **Ignorar**. Se o filtro já ignorou uma delas, clique em **Reabrir** e depois em **Ignorar** para registrar sua decisão. Confira se as três aparecem como **Ignorada**. Sem esse cuidado, a próxima busca pode consumir créditos de IA ao analisar importações manuais, mesmo sem envio automático.

## Buscar vagas reais

As sete fontes vêm ativadas. Para testar só a busca, clique em **Buscar vagas** antes de configurar a chave da DeepSeek. Com o perfil confirmado e a chave cadastrada, uma busca pode gerar várias chamadas pagas. Com o envio automático ativado, também pode enviar candidaturas que cumpram os critérios.

| Fonte                             | Ajuste em Configurações                                                                           | Resultado esperado                                                                                                                                                                                                                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend Brasil e Front-End Brasil | Desative a fonte que não quiser consultar                                                         | Cada consulta traz até 40 itens em aberto por repositório, incluindo pull requests que o aplicativo descarta. Confira as instruções do anunciante.                                                                                                                                                                                  |
| Joonow                            | Ajuste o termo inicial `desenvolvedor`                                                            | Consultas para o Brasil e trabalho remoto internacional. Se faltar a descrição, abra o anúncio original e cole o texto na vaga. Após 24 horas sem atualização, o anúncio expira. Encontre descrições coladas e rascunhos salvos em **Vagas → Encerrada**, na fonte Joonow. Você pode copiar o conteúdo, mas o envio fica bloqueado. |
| Greenhouse e Lever                | O aplicativo consulta `stone` e `ciandt` por padrão. Substitua ou acrescente códigos de empresas. | Cada serviço aceita até 12 códigos separados por vírgula. O aplicativo solicita até 80 resultados por empresa no Lever.                                                                                                                                                                                                             |
| Gupy e Sólides                    | Ajuste o termo compartilhado ou clique em **Portal** ao lado da fonte                             | A busca retorna links para concluir a candidatura no site da empresa.                                                                                                                                                                                                                                                               |
| LinkedIn e outros sites           | Clique em **Importar vaga** e cole a descrição completa e o link                                  | O link sozinho não baixa o texto. Vagas importadas manualmente ficam fora do envio automático.                                                                                                                                                                                                                                      |

Os números ao lado das fontes correspondem à última busca. Eles podem incluir anúncios que o aplicativo agrupou ou ignorou. Uma falha em uma fonte não interrompe as demais. Em **Vagas**, filtre a lista por texto, fonte, status, modalidade ou idioma. Para mudar os critérios de seleção, edite o **Perfil**.

## Preparar uma candidatura

**Salve suas edições antes de alterar as configurações.** Mudanças no perfil, nos filtros, na nota mínima, no modelo ou no anúncio podem invalidar a análise. O aplicativo pode substituir rascunhos sem edições. Suas edições salvas continuam em **Revisão**. Confira o destinatário e cada campo. Clique em **Confirmar rascunho** para liberar o envio manual. A confirmação não envia a mensagem. Salvar sem alterações mantém válido um rascunho atualizado.

**Vai atualizar a versão original?** Desative o envio automático, copie os rascunhos importantes e faça um backup antes da atualização. A versão antiga podia descartar edições após uma mudança e remover uma decisão de revisão quando faltava a versão da análise. Confira a fila antes de ativar a automação.

1. Em **Perfil → Dados profissionais**, informe nome, email de envio e links. Importe PDF com texto, DOCX ou TXT de até 6.000.000 de bytes. O leitor de PDF processa as primeiras 15 páginas. Também é possível colar o texto. Confira se uma segunda importação repetiu linhas. Retire identificadores e dados de contato do histórico profissional.
2. Escreva um fato completo e verdadeiro por linha. Separe português e inglês com `||`. Use os exemplos a seguir somente se corresponderem à sua experiência.

   ```text
   Desenvolvi APIs em TypeScript || Built APIs in TypeScript
   Criei testes de interface com Playwright || Built UI tests with Playwright
   ```

3. Cadastre uma resposta autorizada por linha. Para pretensão salarial, especifique contrato, valor, moeda e período. O salário desejado funciona apenas como filtro. Confirme os dados e salve. Ao editar os dados pessoais, confirme novamente.
4. Em **Perfil → Filtros da busca**, separe os termos por vírgula. Basta um termo de cargo aceito no título. Um termo excluído pode eliminar a vaga. Uma tecnologia obrigatória ausente do anúncio leva a vaga para revisão. As preferências ajudam na classificação. Avalie CLT e PJ separadamente. A comparação não converte moedas nem transforma valores anuais em mensais.
5. Em **Configurações → DeepSeek API**, informe uma [chave da sua conta](https://platform.deepseek.com/), escolha o modelo e salve. O identificador padrão é `deepseek-flash`. A empresa pode atualizar a versão associada a esse nome. O orçamento inicial é de US$ 0,50 por dia. Defina zero para bloquear novas consultas de IA. O aplicativo reserva um valor estimado antes de cada chamada. Confira o custo efetivo na conta do provedor.
6. Abra uma vaga e escolha **Analisar com DeepSeek**. O aplicativo envia até os primeiros 10.000 caracteres da descrição, além de cargo, localidade, tecnologias obrigatórias, preferências, fatos profissionais e respostas para análise. Os campos de contato entram no documento localmente. A ocultação automática tem limites. Remova dados sensíveis antes de confirmar seu perfil. O idioma do painel pode ser diferente do idioma solicitado pela empresa.
7. Confira os trechos do anúncio, as pendências e a nota. A nota mínima padrão para automação é 80%. A nota sozinha não libera o envio. Revise as informações, traduções e respostas. Edite o currículo, a carta, as respostas e o email separadamente. Clique em **Salvar rascunho** e confira os PDFs. Alterar a carta ou as respostas não atualiza o corpo do email automaticamente.

## Escolher como se candidatar

| Caminho           | Ação                                                                                                                         | Como confirmar                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Portal da empresa | Clique em **Abrir vaga**, preencha o formulário e envie no site.                                                             | Depois da confirmação no portal, clique em **Marcar como enviada** para atualizar o histórico local.           |
| Email manual      | Configure o email conforme as etapas abaixo. Confira destinatário, assunto, mensagem e PDF. Clique em **Enviar** e confirme. | O aplicativo registra a aceitação do servidor SMTP. A entrega na caixa de entrada depende do serviço de email. |
| Email automático  | Ative as duas opções de envio e informe os endereços exatos autorizados.                                                     | Confira mensagens aceitas em **Candidaturas**. Procure tentativas incertas em **Revisão** ou **Vagas**.        |

**Já se candidatou e a vaga encerrou?** Abra **Vagas → Encerrada**, selecione a vaga e clique em **Marcar como enviada**. O aplicativo registra a candidatura localmente e evita outro envio se a vaga voltar. A análise, a edição e o envio ficam bloqueados para vagas encerradas. Registre entrevistas e propostas em **Candidaturas**.

**Histórico da Joonow.** Após 24 horas sem atualização, o aplicativo remove o anúncio armazenado e os links. O histórico mantém o cargo e a empresa registrados ao marcar a candidatura como enviada ou ao tentar enviar o email. Para registrar uma candidatura anterior em uma vaga arquivada, abra **Dados para registrar uma candidatura já enviada** e informe o cargo e a empresa. Nos arquivos antigos sem esses dados, aparece o assunto salvo ou um identificador curto.

**Para reutilizar uma vaga expirada**, confirme primeiro se a empresa ainda aceita candidaturas. Clique em **Importar vaga**, informe a mesma URL e cole a descrição atual. Se ainda não houve envio, a vaga arquivada volta para **Revisão** como importação manual. Abra **Descrição anterior salva** para comparar o texto anterior caso tenha mudado. Confira o rascunho salvo antes de confirmá-lo. Se já houver uma candidatura enviada ou uma tentativa de envio sem confirmação, o aplicativo bloqueia a nova importação e mantém o texto no formulário.

**Teste com uma caixa que você controla.** O teste envia um email real com o currículo em anexo. Use dados fictícios e um endereço seu como destinatário.

1. Mantenha a busca em **Manual**. Em **Configurações → Envio por email**, informe servidor SMTP, usuário e senha de aplicativo. Use a porta 465 para TLS ou 587 para STARTTLS conforme o provedor. O remetente é o email do perfil. Se o serviço aceitar apenas OAuth, use outra caixa compatível ou faça a candidatura manualmente.
2. Defina o limite diário como um. Deixe **Enviar automaticamente para destinatários autorizados** desativado e a lista de destinatários vazia. Selecione **Ativar envios reais**, confirme e salve. Uma base de teste separada precisa de perfil e credenciais próprios.
3. Em um rascunho de teste recente, informe seu endereço como destinatário, salve e confira o corpo da mensagem. Envie uma única vez. O anexo é `CV.pdf`. Se a empresa pedir a carta em arquivo separado, baixe o PDF e use um canal que aceite o anexo adicional.
4. Confira o email e o anexo na sua caixa. Desative os envios reais e salve quando terminar.

**O envio automático exige todas as condições.** O aplicativo precisa estar em execução, sem pausa, com envio real e automático habilitados e abaixo do limite diário. A busca precisa ter atualizado a vaga. A publicação deve ter menos de sete dias e a última consulta, menos de 24 horas. A vaga precisa estar **Pronta**, com rascunho atual, sem pendência, possível duplicidade ou tentativa anterior. O anúncio precisa solicitar candidatura por email e indicar um único endereço igual a um dos autorizados. Rascunhos editados exigem revisão manual. O limite padrão é de três tentativas por dia local, incluindo tentativas de resultado incerto.

**Se houve outra tentativa para o mesmo endereço nos últimos 30 dias**, a vaga vai para revisão por possível duplicidade. Confira o histórico e, se for uma vaga diferente, clique em **Enviar** na tela de **Revisão**. Uma falha na verificação da conexão ou do login SMTP não consome uma tentativa. Confira as configurações antes de tentar novamente.

Em **Candidaturas**, registre **Entrevista**, **Proposta** ou **Recusada**. O status **Verificar envio** aparece em **Revisão** ou **Vagas**. Essas tentativas só entram em **Candidaturas** após a confirmação. Confira a caixa de email e o comprovante do provedor antes de marcar a candidatura como enviada. O aplicativo bloqueia a repetição automática naquele registro.

## Resolver problemas

| Sintoma                                         | O que verificar                                                                                                                                                       |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A lista está vazia                              | Confira as fontes ativas, os códigos das empresas e o filtro **Ignorada**. Limpe a busca por texto e revise os cargos aceitos no **Perfil**.                          |
| Não foi possível verificar as informações da IA | Com os mesmos dados, o aplicativo não repete a análise automaticamente. Confira a vaga e o perfil. Clique em **Analisar com DeepSeek** para uma nova tentativa paga.  |
| O rascunho não aparece                          | Confira a confirmação do perfil, a descrição da vaga, a chave, o saldo do orçamento e os filtros. Uma vaga reaberta pode continuar fora dos critérios obrigatórios.   |
| A nota é alta, mas a vaga exige revisão         | Leia os avisos. Uma etapa no portal, pergunta salarial, tradução, conflito de localização ou instrução especial pode exigir sua participação.                         |
| O botão de envio não aparece ou está bloqueado  | Confira o envio real, senha, remetente e destinatário, rascunho salvo, atualização da vaga, pausa e limite diário. Respeite o bloqueio de tentativas anteriores.      |
| Fechei a aba                                    | Reabra o painel local. **Pausar** suspende novas buscas agendadas e envios. Uma solicitação em andamento pode terminar. **Configurações → Encerrar** fecha o serviço. |
| O aplicativo não inicia                         | Consulte `%LOCALAPPDATA%\AnaJobRobot\startup.log`. As portas padrão são 4381 e 4382. Use apenas uma instância por base de dados.                                      |

**Antes de atualizar**, use **Configurações → Dados locais → Backup**. Proteja o JSON exportado, pois ele contém dados pessoais. Encerre o aplicativo, substitua a pasta portátil ou compile o código novamente e reabra. A base fica em `%LOCALAPPDATA%\AnaJobRobot`, salvo se você definir `ANA_HOME`.

**Restaurar** substitui os dados atuais. Use apenas um arquivo de confiança. A restauração pausa a automação, redefine a busca para manual e desativa os envios. Cadastre as credenciais novamente, confira as candidaturas posteriores ao backup e revise os filtros antes de clicar em **Retomar**. Guarde uma cópia do backup original até conferir o histórico.
