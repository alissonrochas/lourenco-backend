# Etapa 10.5 — amplificação de sessões anônimas (R07)

Base: `6b9be11114f929856d438ad47cf4062527943ba2`, merge da [PR #20](https://github.com/alissonrochas/lourenco-backend/pull/20). Escopo: limitar o bootstrap `/api/csrf` antes de acessar sessões. Não houve alteração de frontend, migrations, dependências, lockfiles, regras de reserva, autenticação ou criptografia. Proposta para revisão; sem merge/deploy e sem declaração de prontidão geral para produção.

## Diagnóstico e causa raiz

Na base sem correção, reproduzimos **20 requisições GET independentes sem Cookie → 20 respostas 200 → 20 sessões persistidas**. A prova usou cópia descartável, ambiente sintético, `NODE_ENV=test`, `SESSION_DRIVER=database` e SQLite `:memory:`. Nenhum banco original foi migrado ou acessado por testes.

O fluxo instalado é: middleware de servidor → roteamento → middleware de roteador (body parser, sessão, Shield, autenticação) → handler da rota. O matcher atribui `ctx.route` antes de executar middleware de roteador (`@adonisjs/http-server`, `createRouteHandler`). Assim a identificação pode usar método, **nome e pattern da rota efetivamente encontrada**, sem confiar em prefixos de URL ou headers fornecidos pelo cliente.

O `SessionMiddleware` oficial constrói o store e chama `session.initiate(false)` antes de `next()`, depois executa `session.commit()`. O Shield obtém/cria `csrf-secret` na sessão mesmo num GET e emite o cookie XSRF. Clientes que descartam cookies fazem o framework persistir uma sessão diferente a cada bootstrap. Um limitador somente no handler ou middleware da rota chegaria tarde demais: a sessão já teria sido inicializada e o retorno 429 ainda passaria pelo commit.

O frontend atual (`src/lib/api.ts`) envia `credentials: include`, lê/reutiliza o XSRF existente e compartilha a Promise do bootstrap entre escritas concorrentes. Não necessita de bootstrap antes de cada escrita nem de alteração nesta etapa.

## Estratégias consideradas

- **Limitador na rota:** descartado por executar depois da sessão/Shield.
- **Remover sessão/CSRF do bootstrap:** descartado; o token oficial depende do segredo de sessão. Não é equivalente à consulta stateless de disponibilidade.
- **Isentar quem apresenta cookies:** descartado; um cookie pode ser falsificado, expirado ou apontar para sessão removida. Sua presença não comprova sessão válida. Validá-la consultando o store antes do limitador contrariaria a proteção contra trabalho desnecessário.
- **Mudar store, criptografia, autenticação ou adicionar Redis:** fora do escopo e desnecessário para limitar esse caminho no MVP.
- **Escolhida:** middleware restrito ao bootstrap, no início do stack de roteador, antes de body parser, sessão e Shield, reutilizando o limitador síncrono e limitado da Etapa 10.1.

## Contrato e quota

**10 requisições por IP confiável por janela fixa de 60 segundos**, compartilhadas entre GET e HEAD de `/api/csrf`. HEAD usa automaticamente o mesmo handler GET no Adonis e também poderia gerar sessões; não fica como alternativa de amplificação.

A rota é nomeada `public.csrfBootstrap`. O middleware exige nome, pattern `/api/csrf` e método GET/HEAD. Outras rotas, URLs semelhantes e métodos de escrita seguem o pipeline original. Não existe outro limitador para esse bootstrap: cada requisição é contada uma vez.

A chave tem namespace próprio `csrf-bootstrap-ip:` e usa exclusivamente `ctx.request.ip()`, com a interpretação de proxy do Adonis/TRUST_PROXY. Não lê diretamente X-Forwarded-For ou X-Real-IP. O armazenamento compartilhado continua com capacidade de 10.000 entradas, chaves hasheadas, expiração oportunista, sem timers ou remoção de contadores ativos. Se estiver saturado e não houver chave conhecida, recusa antes da sessão.

Até a quota, o framework mantém o comportamento original:

```http
HTTP/1.1 200 OK
Cache-Control: no-store
Content-Type: application/json
```

```json
{"ok":true}
```

Depois da quota:

```http
HTTP/1.1 429 Too Many Requests
Cache-Control: no-store
Retry-After: 60
Content-Type: application/json
```

```json
{"message":"Muitas solicitações de proteção CSRF. Aguarde antes de tentar novamente."}
```

Retry-After é calculado pelo limitador, inteiro positivo/finito; 60 é apenas exemplo do início da janela. HEAD tem os mesmos status/headers, sem corpo. A recusa não constrói, lê, grava, renova nem destrói o store; não envia Set-Cookie nem remove cookies existentes. Uma sessão/token já admitidos continuam permitindo escritas legítimas enquanto novos bootstraps recebem 429. Disponibilidade mantém sua política stateless e quota independente de 60/min; limites de login, cadastro e reservas não mudaram.

A quota é uma escolha conservadora para o MVP: o frontend normalmente precisa de um bootstrap quando não há XSRF, depois reutiliza o cookie; dez preparações por minuto permitem múltiplos navegadores/abas. Todos os bootstraps contam, inclusive com cookies válidos. Usuários sob o mesmo NAT compartilham a quota; podem precisar aguardar Retry-After. Monitorar esse impacto antes de ajustar o limite, sem enfraquecer a validação de proxy.

## Reutilização e gravações

Com um cookie válido reutilizado em dez consultas, o teste observou **uma sessão, uma chamada write e nove chamadas touch**, sem alteração do ID ou dos dados serializados. O próprio Adonis já diferencia conteúdo modificado de sessão inalterada. Touch atualiza a expiração no banco e não é ausência total de escrita SQL. Suprimi-lo mudaria a renovação de sessões; isso não foi feito.

Não adicionamos cache próprio de tokens/sessões nem assumimos que cookie assinado significa registro ainda existente. O framework continua responsável por geração, validação, expiração e renovação. A proteção CSRF de POST/PUT/PATCH/DELETE e a autenticação/autorizações existentes permanecem configuradas integralmente.

## Evidências e testes adversariais

| Experimento isolado | Antes | Depois |
| --- | --- | --- |
| 20 GETs sem reutilização de Cookie | 20 respostas 200; 20 sessões | 10 respostas 200 + 10 respostas 429; 10 sessões |
| 20 GETs simultâneos sem Cookie | Não executado na base | 10 aceitos + 10 recusados; 10 sessões |
| Tentativa adicional após a quota | Sem limite específico | 429; nenhuma construção/operação de store e nenhuma sessão adicional |
| 10 bootstraps com cookies reutilizados | Não medido na base | 1 sessão; 1 write + 9 touches |

São **12 testes novos: 4 unitários e 8 funcionais**. Os funcionais utilizam o middleware de sessão e o store database oficiais, com contadores que delegam as operações reais ao store e verificam a tabela `sessions` no SQLite isolado. Não inserem manualmente os registros de sessão.

Cobertura adicionada:

- Vinte clientes independentes e vinte requisições simultâneas; persistência e operações de store contadas.
- HEAD compartilhando a quota; cookie arbitrário sem isenção.
- RequestFactory real com peer não confiável e rotação de X-Forwarded-For/X-Real-IP/cookies; um único orçamento. HTTP funcional com política de proxy não confiável configurada somente na fixture e restaurada em finally confirma o mesmo comportamento.
- Janela e Retry-After determinísticos; contagem única; saturação a 10.000 chaves sem expulsar contadores ativos.
- Token legítimo permitindo reserva 201, login, operação administrativa protegida e logout, mesmo com quota de bootstrap esgotada.
- POST/PATCH sem token, token incorreto e token de outra sessão recebendo E_BAD_CSRF_TOKEN. Configuração dos quatro métodos protegidos preservada.
- Reutilização de sessão sem novo INSERT ou regravação de dados; recusa sem Set-Cookie.
- Disponibilidade: sessenta consultas permitidas e 61ª recusada, sem acessar sessão; orçamento independente.

Alguns clientes de testes anteriores faziam bootstrap antes de **toda** escrita. Foram alinhados à reutilização já feita pelo frontend, sem retries automáticos ou cache global entre testes. Cenários de quota de cadastro/reservas mantêm o mesmo cliente/cookie; o teste de saturação inclui explicitamente a chave adicional de CSRF e continua exigindo 10.000 entradas exatas, recusas por todos os consumidores e preservação de contadores. As assertions de negócio/segurança não foram removidas; novos clientes independentes são exercitados nos testes dedicados acima.

## Validação completa e reprodução

Em cópia descartável sem `.env`, lockfiles locais modificados ou banco original, fornecer ambiente sintético válido, `NODE_ENV=test`, `SESSION_DRIVER=memory`, host/port de loopback, origens explícitas e chave fictícia. O bootstrap exige SQLite `:memory:` antes de migrations. O grupo novo resolve a configuração oficial e seleciona o store database apenas na fixture. `TMPDIR=/dev/shm` foi usado para os SQLite descartáveis dos testes de concorrência.

```sh
npm run typecheck
npm test
npm run lint
npm run build
npm run typecheck
```

Resultado: **338 testes aprovados — 136 unitários e 202 funcionais**, sem falhas. Typecheck completo antes/depois do build com zero diagnósticos; lint e build aprovados. Inclui regressões anteriores de autenticação, revogação, logout, CSRF, reservas, concorrência SQLite, calendário, privacidade, erros JSON e cache.

O frontend atual executou o runner existente, sem modificações, apontando `E2E_BACKEND_PATH` para este worktree e `E2E_BROWSER_CHANNEL=chrome`, em cópias e bancos descartáveis: **44 E2E reais aprovados**, desktop e mobile. Não foram aumentados timeouts nem usados mocks no lugar desses testes.

As provas antes/depois foram executadas em cópias separadas da base e da correção. Ambientes, banco original, lockfiles, shim não rastreado, HEAD/status dos workspaces e branches anteriores foram conferidos por hashes e referências. O worktree e a branch novos são exclusivos de R07; a main original não foi reescrita.

## Limitações e riscos residuais

- O limite é **por IP, por processo e por janela fixa**, não um teto global do banco. Reiniciar o processo limpa contadores; múltiplos workers multiplicam a quota. Ataques distribuídos e rajadas nas fronteiras de janela exigem controles de borda/monitoramento.
- TRUST_PROXY deve reconhecer apenas proxies reais; estes precisam sanear headers de IP recebidos do cliente. Confiar em peers arbitrários pode invalidar todas as quotas por IP. Proxy/CDN de produção não foi validado nesta etapa.
- O escopo é `/api/csrf`: **outras rotas stateful com Shield, inclusive GET /api/services e HEAD /api/availability, ainda podem criar sessões anônimas**. Essa correção não deve ser apresentada como proteção global contra amplificação. Tornar outras leituras stateless requer avaliação localizada futura; não foi improvisado um bypass global de sessão ou CSRF.
- A expiração/GC do store, retenção e volume durável continuam importantes; o limitador não substitui capacidade/limpeza do banco, proteção da borda ou alertas.
- Respostas 429 são produzidas antes do Shield e não emitem seus cookies; a política de no-store/JSON vem dos middlewares anteriores e do próprio limitador. Não há execução de guards de escrita nessa rota de leitura recusada.

R07 está limitado no bootstrap e pronto para revisão desta proposta, com pendências de borda e outras rotas registradas. R09/R11 já foram integrados pela PR #20; a verificação de cache na infraestrutura real continua pendente. Os demais achados da auditoria não são resolvidos por esta etapa.
