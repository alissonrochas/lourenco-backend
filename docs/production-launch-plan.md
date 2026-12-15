# Preparação de lançamento — 15/12/2026

**Classificação: PRONTO PARA HOMOLOGAÇÃO; ainda não autorizado para clientes reais.**

Bases: backend `8ec82e3f98d27f2253beb8bca0d2aabf2a791285`; frontend `f9997d97b410015bf914f2305bbe6879c9ab5cf3` (PR #16 integrada). Preparação local na branch `chore/production-readiness`, em worktrees novos. Nenhum commit, push, merge, deploy público, mensagem a clientes ou recurso pago foi executado nesta etapa.

A aplicação funciona no ambiente sintético testado. Não foi demonstrado acesso administrativo indevido, exposição pública de nome por telefone ou confirmação concorrente sobreposta. Isso não é prova de ausência de vulnerabilidades. Há pendências operacionais e decisões de negócio que impedem declarar lançamento controlado aprovado.

## Atualização da consolidação para revisão

A etapa local acima é histórica. O trabalho está agora separado nas PRs backend #23 (runtime), #24 (backup/infraestrutura), #25 (CI), e frontend #17–#21 (inventário, contato manual, informação real, CI e operação). Nenhuma foi integrada. O contato manual e Sobre são implementados nos candidatos frontend, não na main atual; ler o inventário dessas PRs para o estado combinado. WhatsApp Cloud API, mensagens automáticas, webhooks e filas de mensagens estão fora do lançamento por decisão do proprietário.

Correção do diagnóstico: `getAllAdminBookings` já percorre todas as páginas. Não há evidência do truncamento em 100 registros antes sugerido. Os resumos continuam sem representar pagamentos, porque a fonte é valor histórico de atendimentos concluídos. UI de intervalo, evolução de paginação e métricas são decisões distintas.

Primeiros workflows de qualidade GitHub passaram em backend #25 e frontend #20/#21. Isso substitui a ausência histórica de CI, mas não libera produção nem resolve os avisos npm. O E2E manual cloud não foi disparado; a integração completa é validada localmente com SQLite descartável. Os resultados por SHA e a ordem constam das PRs.

Pendências com opções já apresentadas: central interna com eventos reais/lido por administrador, fonte verificável de avaliações, recuperação técnica ou e-mail, responsável comercial/privacidade e canais reais. Não criar tabelas/contratos/auth ou provedores enquanto decisões indispensáveis estiverem sem resposta. Recuperação deve comprovar revogação de sessões; cookie store não é revogado apagando tabela. Contato no WhatsApp não prova posse de telefone e não resolve sozinho abuso.

Operação ainda exige aprovação de domínio/hosting, segredo e volume persistente fora das releases, criptografia/offsite, teste de restauração, monitoramento/alertas, manutenção e decisão sobre dependências. Nenhum recurso foi contratado ou exposto publicamente. O responsável deve definir RPO/RTO/retensão e testar o procedimento antes de clientes reais.

## 1. Achados e evidências

P0 = crítico demonstrado; P1 = alto/bloqueador para liberar clientes; P2 = médio/limitação que exige tratamento ou aceitação documentada. A severidade de um aviso npm não é automaticamente a severidade explorável desta aplicação.

| ID | Severidade e evidência | Situação / critério de fechamento |
| --- | --- | --- |
| L01 | P1: `config/database.ts` gravava em `app.tmpPath('db.sqlite3')`, dentro do release. Um deploy efêmero ou troca de diretório pode perder os dados. | Preparado `SQLITE_DATABASE_PATH`, absoluto e obrigatório em produção. Desenvolvimento mantém o default e testes continuam `:memory:`. Provas de startup recusaram ausência, caminho relativo e espaços externos; caminho absoluto aceito. Ainda precisa integrar e provisionar armazenamento persistente real. |
| L02 | P1: não há backup externo criptografado/alerta/restauração de host real configurados. Um snapshot no próprio servidor não cobre perda da máquina. | Cópia consistente online e restauração para arquivo NOVO passaram com SQLite sintético; job/timer local preparados, não ativados. Fechar somente após transferência externa criptografada, chaves recuperáveis e restauração integral comprovadas. |
| L03 | P1: domínio, certificado público, firewall e proxy reais não estão provisionados/validados. Cookies XSRF são host-only e a SPA usa `document.cookie`; CORS não resolve sua leitura entre hosts diferentes. | Origem única via Nginx HTTPS local comprovada, cookies Secure/HttpOnly e CSRF válidos. Configurar DNS, certificado público, renovação, Host permitido e bloquear acesso externo ao Node. Não separar hosts por conveniência sem redesenhar e testar a estratégia de cookies. |
| L04 | P1: telefone não verificado. Limite de duas reservas futuras por telefone e dez tentativas/IP/min não impedem atacante com vários telefones/IPs de ocupar a agenda. | Limites atuais preservados. Proprietário deve aceitar risco para piloto limitado com vigilância ou aprovar uma etapa de desafio/verificação. Não foram inventados SMS, OTP, credenciais ou integrações. Definir como suspender novas reservas sem apagar as existentes. |
| L05 | P1: `frontend/src/lib/contact.ts` está vazio; confirmação/falha incerta orienta contato, mas canais não estão configurados. Não foi encontrado aviso público de privacidade aprovado. | Proprietário fornece contato real, responsável pelos dados, finalidades, retenção, atendimento e política de cancelamento; validar informações e textos antes de liberar o link. Nenhuma informação jurídica/comercial foi inventada. |
| L06 | P2; condicionalmente alto em Windows: audit produção backend 1 crítico/1 baixo, frontend 1 crítico/4 moderados. `cross-spawn 7.0.6` afetado por avisos Windows; minimatch e cadeia shadcn/ts-morph também têm avisos. | Sem atualização automática de lockfiles. Linux é o alvo preparado e não há import direto desses subprocessos nos handlers examinados. Pacote instalado não implica vetor HTTP demonstrado. Corrigir versões em PR separada ou registrar exceção fundamentada, responsável, validade e plataforma; não aprovar Windows com estes avisos sem investigação/correção. |
| L07 | P2: GET `/api/services` ainda é stateful: cinco consultas sem cookies criaram cinco sessões na prova HTTPS. HEAD e outras rotas mantêm pipeline original. Rate limiter é por processo e reinicia com a API. | Proxy preparado limita antes da aplicação, rejeita X-Forwarded-For forjado e mantém seu contador durante reinício do Node. Limiter app tem capacidade 10.000. Store database possui coleta probabilística de expiradas (2%), mas não limita todo abuso distribuído. Exigir borda, monitorar SQLite/sessões e manter UM processo; sem cluster/autoscaling. |
| L08 | P2: notificações/PWA, troca de senha pela UI e Sobre são planejados; Sobre contém texto placeholder. Contatos/avaliações não são dados simulados de clientes reais: avaliação mostra traço. | Não prometer notificações, cancelamento público, pagamentos ou recuperação de senha por email. Remover placeholder em ajuste separado, documentar recuperação administrativa e rotina manual. Receita é soma de snapshots de serviços concluídos, não conciliação de pagamentos; resumos de atendimentos concluídos não são contabilidade de pagamentos. |
| L09 | P2: não havia CI configurada. | Preparados workflows de qualidade sem deploy; integração E2E manual fixa SHA backend e requer acesso de leitura entre repositórios. YAML verificado localmente; execução no GitHub ainda não aconteceu. Habilitar checks exigidos após revisão e primeira execução, sem auto-merge. |
| L10 | P2: rollback de schema não é genericamente reversível depois de novos dados. Migration de múltiplos serviços recusa reversão quando há composições múltiplas ou duração incompatível. | Comportamento protetivo preservado e coberto nos testes anteriores de migration/rebuild. Rollback operacional exige manutenção, compatibilidade de código ou restauração controlada; nunca apagar dados para forçar `down()`. |

### Segurança e integridade revistas

- adminAuth relê papel em cada requisição; escritas críticas revalidam a autoridade sob lock. Login via hash e sessão regenerada; logout limpa/regenera. Não há cadastro público de administradores. Usar `SESSION_DRIVER=database`, não memory/cookie, para a instalação proposta.
- Sessões: 2h, HttpOnly, Secure em produção, SameSite=Lax. CSRF segue habilitado em POST/PUT/PATCH/DELETE, sem exclusão de escrita. CORS usa origens explícitas; não é autorização.
- Consulta pública por telefone devolve `name:null` sem procurar cliente. Cadastro público é genérico. Respostas públicas não entregam contato de ocupantes ou motivos administrativos; logs usam allowlists e respostas privadas usam no-store.
- Escrita de reserva adquire lock SQLite antes de ler oferta/calendário. `reviewedServices` é obrigatório, compara nome/preço/duração/composição dentro da transação; valores do navegador não determinam cobrança. `409 BOOKING_OFFER_CHANGED` exige nova revisão. Soma inválida retorna `422 BOOKING_TOTAL_PRICE_INVALID` antes de criar dados parciais.
- Snapshots de preço/nome permanecem históricos. Índices/triggers protegem sobreposição e FKs protegem referências. ETag/If-Match impede sobrescrita de calendário; alteração que afeta reservas confirmadas é recusada integralmente.
- Datas locais são strings YYYY-MM-DD, com fuso America/Sao_Paulo; instantes de reservas ficam em UTC. Política pública de 30 dias e quotas existentes foram preservadas.
- Resposta de confirmação perdida continua incerta: a UI bloqueia reenvio automático. Não existe idempotency key nem consulta pública por telefone para recuperar a reserva; recuperação depende da barbearia. Implementar outro contrato exige decisão de produto.
- Health novo: somente `GET /healthz`, antes de roteador/sessão/Shield. Leitura de tabela central, `{status:"ok"}` ou 503 `{status:"unavailable"}`, no-store e sem cookies. Não aceita POST, query string ou URL semelhante como exceção; não substitui os gates de migrations/configuração comercial.

## 2. Arquitetura inicial recomendada

```text
Cliente -- HTTPS --> Nginx (origem única)
                       |-- / e /admin: SPA estática compilada
                       |-- /api/* e /healthz: Node 24 LTS/Adonis, UM processo
                                              |
                                  SQLite em disco local persistente
                                  /var/lib/lourenco/database.sqlite3
                                              |
                               snapshots consistentes -> cifrar -> armazenamento externo
```

Releases ficam em `/srv/lourenco/releases/ID/{backend,frontend}`; `current` aponta para o par revisado. Dados, segredos, certificados e backups nunca ficam dentro do release. systemd supervisiona Node; não usar Vite dev/preview como servidor público nem PM2 cluster. Frontend estático não exige processo Node próprio. Templates estão em `deploy/`; não foram instalados como serviços do host.

SQLite é viável para uma agenda pequena, um host e um escritor com locks/constraints testados. Não usar filesystem efêmero, NFS ou réplicas concorrentes. Se forem necessários vários nós, alta disponibilidade ou escrita sustentada maior, planejar PostgreSQL e limitador compartilhado: as migrations usam PRAGMAs, rebuilds e triggers SQLite, portanto não basta trocar o driver. Migração de banco foi deliberadamente deixada para plano/revisão separados.

### Comparação de hospedagem (consulta em 15/12/2026)

Valores de referência em USD, sem câmbio, impostos, excesso de tráfego, administração humana ou descontos; confirmar no checkout antes de contratar.

| Opção | Custo de referência | Operação / limitações |
| --- | --- | --- |
| VPS DigitalOcean Basic 2 GiB | US$12/mês; orçamento inicial US$12–17/mês incluindo reserva estimada de US$0–5 para cópias externas | Recomendada para a arquitetura testada. Manutenção do SO, SSH, firewall, disco, certificados e alertas fica com o operador. Um host é ponto único de falha; não foi prometido SLA da aplicação. |
| Render web service + persistent disk | Mínimo anunciado US$7/mês + US$0,25/GB-mês; 1 GB de disco daria US$7,25, antes de extras | Menos administração de máquina. 512 MB do plano mínimo não foi validado aqui. Só dados sob mount persistem; disco impede múltiplas instâncias e deploy sem interrupção. Montagem não existe no build/pre-deploy. Origem única requer arquitetura de entrega/proxy própria, ainda não homologada neste provedor. |
| Cloudflare Pages estático + backend persistente separado | Estáticos podem custar US$0 dentro das condições do serviço; backend, backup e domínio continuam pagos | Bom CDN, mas separar host Pages/API quebra o XSRF host-only com os defaults. Exige proxy de mesma origem e teste de acesso direto/IPs, ou projeto de cookies; não é a alternativa imediata de menor mudança. |
| PaaS + PostgreSQL gerenciado | Render exemplifica US$7 web + US$6 compute PG + US$1,50/5 GB de armazenamento: US$14,50/mês antes de extras | Maior facilidade de operação do banco; não é plug-and-play com as migrations e concorrência atuais. Avaliar numa etapa própria se houver requisito de escala/HA. |

Domínio .br: referência oficial de R$40/ano, separado do orçamento mensal em USD. HTTPS via certificado público automatizado não exige comprar certificado. Um segundo ambiente hospedado de homologação tem custo próprio; nesta etapa foi somente local. Não foi criada conta, ativado billing, domínio ou serviço remoto.

Fontes: [DigitalOcean](https://www.digitalocean.com/pricing/droplets), [Render web/PG](https://render.com/hosting/web-apps), [preço de discos](https://render.com/pricing), [restrições do disco](https://render.com/docs/disks), [Cloudflare estáticos](https://developers.cloudflare.com/pages/functions/pricing/), [NIC.br/domínio](https://www.nic.br/noticia/na-midia/br-chega-a-6-milhoes-de-dominios-com-crescimento-recorde-em-2026/). Orçamento de backup é estimativa de planejamento, não proposta contratual nem garantia de gratuidade. A região precisa ser escolhida pelo proprietário considerando latência e tratamento/transferência dos dados.

## 3. Preparação técnica entregue

- `SQLITE_DATABASE_PATH` obrigatório/absoluto em produção, com defaults de desenvolvimento/teste preservados. Geração de schema somente em desenvolvimento, evitando escrita de código no release de produção.
- Middleware `/healthz` e regressões 200/503, persistência de sessões e identificação restrita.
- `deploy/sqlite-copy.mjs`: API de backup online do SQLite, valida integrity_check/FKs, modo 0600, hash em fluxo, publicação atômica sem sobrescrita. Destino precisa ser NOVO, absoluto e em diretório sem escrita de grupo/outros. Restore também cria arquivo novo; não promove/troca banco automaticamente.
- `deploy/backup-run.mjs` e exemplos de serviço/timer a cada 15 minutos UTC. Fazem snapshot LOCAL; não enviam dados, não apagam backups nem inventam criptografia externa. Timer não ativado. Alertas/transferência/retention são gates abaixo.
- Exemplo de ambiente sem chave, serviço systemd com usuário dedicado, loopback e mínimo acesso de escrita, Nginx com HTTPS, Host restrito, headers/CSP, corpo até 32 KiB, quotas de borda, timeouts, sem cache de API e sem access log com dados de requisição.
- CI de ambos: npm ci, testes, typecheck, lint, build; ações fixadas em SHA, permissões de leitura e sem deploy. Audit é visibilidade com continue-on-error, NÃO gate de segurança aprovado. Workflow manual E2E no frontend exige SHA backend completo; backend privado pode exigir `BACKEND_READ_TOKEN` de leitura, a ser configurado pelo proprietário, nunca copiado para código.
- Gitignore protege variantes de ambiente e arquivos SQLite. Lockfiles, migrations e contratos de negócio não foram alterados.

## 4. Homologação executada e limites

| Verificação | Resultado |
| --- | --- |
| Backend unitários | 153 aprovados |
| Backend funcionais | 247 aprovados |
| Frontend Vitest | 395 aprovados, 21 arquivos |
| E2E existentes com API/banco reais descartáveis | 47 desktop + 47 mobile, nenhum pulado/flaky na rodada final |
| Typecheck, lint, build dos dois | Aprovados; 2 avisos Fast Refresh preexistentes frontend |
| Artefato backend | Instalado com npm ci --omit=dev, executado com NODE_ENV=production e SQLite fora do build |
| HTTPS local Nginx + SPA dist | 10 grupos de provas aprovados: primeiro admin/configuração, serviços, agendamento múltiplo, snapshots, 401/CSRF, 409/422, ETag, privacidade, reinício e backup/restauração |
| Banco e processo | 14 migrations somente em banco sintético; sessão database e reserva sobreviveram a restart; restore NOVO passou integrity_check e foreign_key_check |
| Proxy | Host inesperado 421; X-Forwarded-For do cliente substituído; saturação 429 antes da aplicação sem novas sessões |
| Responsividade | E2E R1 mede 50 combinações administrativas por projeto; na SPA compilada HTTPS, Agenda foi medida em 10 combinações (5 larguras × 2 fontes). Capturas inspecionadas. |
| Configuração/CI | Produção rejeitou 3 caminhos inseguros e aceitou absoluto; sintaxe YAML e expressão do timer verificadas localmente. CI não foi executada no GitHub. |

Os 94 E2E existentes usam servidor de desenvolvimento em cópias descartáveis; não são 94 testes no host público de produção. U3 injeta falhas de rede/503/429; U1 atrasa uma resposta real. O ensaio adicional usou artefatos de produção e proxy HTTPS real, certificado próprio aceito APENAS no navegador de teste. Não valida DNS, ACME, firewall, região, backup remoto, alertas reais ou carga prolongada. Durante parada da API, Nginx devolveu 502 controlado; 503 da aplicação é coberto nos testes de health/API. Não foi executado teste de invasão externo.

Falhas iniciais foram investigadas: fixtures novas tinham literais SQL incorretos e usavam db.schema inexistente; corrigidas para parâmetros/SQL e API Lucid correta sem relaxar as asserções. O harness inicialmente usou --force não suportado por db:seed e aguardava apenas mudança visual do botão de login; foi corrigido para sintaxe instalada e resposta/autenticação reais. Tentativas e logs foram preservados; rodada final passou. Nenhuma falha foi resolvida apenas removendo um teste.

## 5. Plano operacional e gates

### Antes de escolher o provedor — proprietário

1. Aprovar orçamento, região, domínio e quem terá responsabilidade de plantão/atualizações.
2. Fornecer telefone/WhatsApp/endereço reais, serviços/preços/durações e horários/intervalos/exceções. Decidir política de cancelamento/atrasos e aceitar ou mitigar o risco L04.
3. Definir responsável pelos dados, canal de atendimento e retenção. Publicar informação de privacidade adequada ao negócio, com revisão competente quando necessária; não confundir esta auditoria técnica com parecer jurídico. Referência de controles: [guia da ANPD](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-publica-guia-de-seguranca-para-agentes-de-tratamento-de-pequeno-porte).

### Implantação futura — somente após autorização explícita

1. Revisar/publicar patches em PRs pequenas: persistência/health; backup/proxy/serviço; CI; depois dependências. Configurar check obrigatório e testar os workflows. Sem jobs de deploy nesta proposta.
2. Provisionar Linux suportado x86-64, Node 24 LTS atualizado, usuário de sistema `lourenco`, SSH com chave, patches/NTP. Firewall expõe apenas 80/443 e SSH restrito. Node escuta SOMENTE loopback; não hospedar runner de PR no servidor de produção.
3. Criar diretórios de release/dados/backups e `/etc/lourenco` com permissões restritas. Executar comandos de banco/seed/backup com UID do serviço `lourenco` e umask 0077, não como root; o arquivo de ambiente deve ser legível apenas pelo usuário autorizado. Confirmar que ExecStart aponta para o Node 24 validado. Usar `deploy/production.env.example` como referência, preencher APP_KEY aleatória única e conservar fora de Git/CI/bundle/logs. Chaves de stage e produção são diferentes. Banco absoluto, SESSION_DRIVER=database, origem final exata e TRUST_PROXY somente do proxy efetivo.
4. Produzir frontend com `VITE_API_URL=` (vazio, mesma origem), `npm ci && npm run build`. No backend, `npm ci`, checks, `npm run build`; instalar `npm ci --omit=dev` no artefato build no SO/arquitetura/Node alvo. Não transportar node_modules do notebook entre plataformas.
5. Com janela de manutenção aprovada, validar backup anterior e aplicar migrations UMA VEZ no artefato novo: `node --env-file=/etc/lourenco/backend.env ace.js migration:run --force`. Não colocar migrations no restart automático, build, CI de produção ou múltiplos processos. Num banco já existente, ensaiar primeiro em cópia representativa e conferir integridade/contagens.
6. Criar primeiro administrador pelo seeder existente: `node --env-file=/etc/lourenco/backend.env ace.js db:seed --files database/seeders/admin_seeder`. O comando NÃO aceita --force. Fornecer ADMIN_EMAIL e ADMIN_PASSWORD em ambiente protegido temporário, nunca argumentos/shell history/tickets. Senha forte e única (por exemplo, 20+ caracteres do gerenciador), sem credenciais de demonstração. Seeder é idempotente e não promove usuário comum nem redefine senha existente. Remover variáveis de bootstrap depois. Recuperação de acesso exige procedimento offline controlado com hash do model; não adicionar SQL de senha em claro.
7. Configurar Nginx com domínio/certificado legítimos e renovação ACME comprovada. Fazer redirect HTTP apenas do host aprovado para HTTPS; default vhost deve rejeitar hosts alheios. Validar config antes de reload. Se houver CDN/proxy adicional, revalidar IP real, TRUST_PROXY e acesso direto; não confiar em qualquer X-Forwarded-For.
8. Apontar current para o par revisado, ativar serviço autorizado e verificar `/healthz`, login/logout, CSRF/403, serviço público e reserva sintética no ambiente de homologação real. Confirmar `Secure`, `HttpOnly`, `SameSite`, no-store, ETag/If-Match, CSP, headers e ausência de assets de dev. Nunca desabilitar TLS/CSRF para fazer o smoke passar.
9. Acessar a configuração inicial com o administrador real, cadastrar serviços/horários reais, conferir disponibilidade no fuso de São Paulo e os preços na revisão. Não copiar banco, usuários, reservas ou senhas fictícias da demonstração.
10. Promover para o público somente quando checklist abaixo estiver fechado e o proprietário autorizar. Nenhum desses passos foi executado num host público nesta etapa.

### Backup, restauração e rollback

- Metas PROPOSTAS para aprovação: snapshots a cada 15 min, RPO até 30 min incluindo cópia externa; RTO até 60 min. Ensaio sintético não comprova esses tempos para perda real de host.
- Diretório local 0700/arquivos 0600. Usar `node deploy/backup-run.mjs` com SQLITE_DATABASE_PATH e BACKUP_DIRECTORY protegidos. Não copiar só o arquivo principal com cp enquanto SQLite/WAL está ativo.
- Definir armazenamento externo e credenciais separadas, cifrar ANTES do envio (por exemplo, ferramenta de backup com criptografia), limitar acesso e guardar chave de recuperação em local independente. Validar recuperação sem a máquina original. Nenhuma conta ou integração foi criada aqui.
- Proposta de retenção a aprovar: 24h de snapshots de 15min, 7 diários e 4 semanais; não há exclusão automática implementada. Dimensionar armazenamento e alertar antes de encher o disco. Retenção precisa respeitar a política de dados, não é prazo legal presumido.
- Mensalmente restaurar uma cópia NOVA em homologação isolada: `node deploy/sqlite-copy.mjs restore /backup/decifrado.sqlite3 /dados/restauracao-NOVA.sqlite3`; verificar integridade, FKs, serviços, reserva múltipla e administração. Não sobrescreve o banco ativo.
- Recuperação real: colocar entrada em manutenção, parar API, preservar arquivo atual e WAL/SHM para análise, restaurar novo arquivo, conferir perda potencial desde backup e apontar configuração para o arquivo validado. Na recuperação real conferir administradores/revogações e reservas alterados após o snapshot e invalidar sessões antigas (por exemplo, rotação controlada de APP_KEY), mesmo que o teste técnico com a mesma chave tenha preservado login. Reabrir só com conferência do proprietário e reconciliação das reservas após o ponto restaurado.
- Rollback sem mudança de schema: manutenção, parar processo, selecionar par anterior de artefatos compatíveis, iniciar e smoke; nunca reverter apenas um contrato incompatível. Com mudança de schema, preferir correção forward. Não executar migration down se houver dados que o schema antigo não representa. Restaurar snapshot perde escritas posteriores; exige decisão e plano de reconciliação, não automação silenciosa.

### Monitoramento e manutenção — definir operador antes de lançar

- Probe externa HTTPS `/healthz` a cada minuto; alerta após 3 falhas. Ainda precisa configurar destinatário autorizado e testar entrega, sem enviar mensagens a clientes.
- Alertar disco >80% e >90%, crescimento anormal de banco/sessões, backup externo mais velho que 30min, job com falha, falha de renovação/certificado perto de expirar, restart loop, elevação de 5xx/429 e agenda preenchida de modo suspeito. Observar duração das consultas e memória/CPU antes de aumentar tráfego.
- Não incluir nomes, telefones, corpos, cookies, tokens, URLs com dados pessoais ou SQL em dashboards/logs. Backend tem logger sanitizado; proxy template desliga access log e restringe error log. Retenção e acesso aos logs devem ser definidos. Métricas de status/latência agregadas podem ser adicionadas depois; não há coletor externo implementado.
- Operador revisa patches SO/Node/dependências semanalmente e restauração mensal; proprietário acompanha primeiros agendamentos e agenda no painel. Sem push/notificação automática: definir verificação manual frequente e contato alternativo. Se suspeitar abuso, interromper novas entradas pela borda e preservar reservas; não apagar dados para liberar agenda.

### Checklist de liberação para clientes (todos obrigatórios)

- [ ] PRs técnicas revisadas/integradas; build e CI da revisão exata aprovados.
- [ ] Infraestrutura/região/orçamento/operador e janela de rollback aprovados.
- [ ] Banco persistente fora de releases, um processo Node e acesso direto bloqueado.
- [ ] Domínio, HTTPS legítimo/renovação, Host, proxy/IP, cookies e CSRF reais validados.
- [ ] Backup externo cifrado, chave independente, alerta e restauração de host ensaiados.
- [ ] Primeiro admin forte, bootstrap removido e recuperação administrativa documentada.
- [ ] Serviços, preços, durações, semana, intervalos, exceções e timezone conferidos pelo barbeiro.
- [ ] Contato e informação pública de privacidade/cancelamento aprovados/publicados.
- [ ] Tratamento dos avisos de dependências e risco de abuso L04 aprovados com responsável.
- [ ] Reserva real de teste controlada, histórico/snapshot, cancelamento, reinício e operação mobile aprovados em homologação do provedor.
- [ ] Alertas testados, acompanhamento dos primeiros atendimentos e autorização final do proprietário registrados.
