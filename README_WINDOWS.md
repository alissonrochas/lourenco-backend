# Retomar a Lourenço Barbearia no Windows

## O que está preservado

Em cada repositório, a branch `preserve/windows-2026-12-15` contém o código atual preparado para revisão e `development-history/` com fontes locais/históricas. As nove PRs permanecem em rascunho; nada foi integrado à main. Branches `preserve/2026-12-15/local/*` e `preserve/2026-12-15/unreferenced/*` preservam os demais commits locais.

Os arquivos de histórico com sufixo `.source` são cópias de referência, fora da compilação. Use `PRESERVED_FILES.json` para identificar versões; remova o sufixo somente numa cópia separada. `CONFIGURE_PRIVATE_VALUE_EXTERNALLY` marca valor privado retirado, não uma credencial utilizável. Não execute gerenciadores antigos com PIDs/caminhos da instalação Linux anterior.

**Somente desenvolvimento publicável foi preservado. Bancos, .env reais, chaves, tokens, cookies e credenciais locais não estão no GitHub.** Eles não serão recuperados por clone. Este guia inicia um banco local novo; não promete restaurar agendamentos/clientes antigos. Não copie node_modules Linux para Windows.

## 1. Pré-requisitos e clone

Instale [Git para Windows](https://git-scm.com/downloads/win) e **Node.js 24 LTS** pelo [site oficial](https://nodejs.org/en/download). Abra um PowerShell novo e confira `git --version`, `node --version` e `npm --version`. Os testes desta preservação foram executados em Linux; o procedimento Windows nativo não foi executado neste computador. Para scripts/E2E Linux, prefira WSL2 abaixo.

Se o repositório pedir autenticação, use Git Credential Manager/GitHub CLI com login interativo. Não use sua senha do GitHub como token e não coloque tokens nos comandos/URLs. Reautentique após a formatação; o keyring Linux não foi publicado.

No PowerShell, numa pasta nova:

```powershell
mkdir C:\dev\lourenco
cd C:\dev\lourenco
git clone --branch preserve/windows-2026-12-15 https://github.com/alissonrochas/lourenco-backend.git backend
git clone --branch preserve/windows-2026-12-15 https://github.com/alissonrochas/lourenco-frontend.git frontend
```

Não use `--depth`: o clone completo mantém o histórico. `git branch -r` lista as branches preservadas. Se C:\dev\lourenco já existir, escolha outra pasta; não sobrescreva trabalho.

## 2. Backend — banco local novo

```powershell
cd C:\dev\lourenco\backend
npm ci
Copy-Item .env.example .env
node ace generate:key
notepad .env
```

Faça Copy-Item somente se .env ainda não existir. Em .env use NODE_ENV=development, HOST=localhost, PORT=3333, APP_URL=http://localhost:3333, SESSION_DRIVER=database, CORS_ALLOWED_ORIGINS=http://localhost:5173 e TRUST_PROXY=loopback. Preserve a APP_KEY recém-gerada; não publique esse arquivo. Deixe SQLITE_DATABASE_PATH ausente no desenvolvimento para usar tmp/db.sqlite3. Se optar por caminho explícito, ele deve ser absoluto no sistema em que Node está rodando (Windows e WSL têm convenções diferentes).

Configure ADMIN_EMAIL e ADMIN_PASSWORD com valores próprios nesse arquivo privado para criar o primeiro administrador. Não reutilize senhas de demonstração ou credenciais presentes em testes. O seeder exige ao menos oito caracteres; use senha longa/única. Não há senha de administrador publicada por este guia.

Somente depois de conferir que este é um banco novo e descartável:

```powershell
node ace migration:run
node ace db:seed --files database/seeders/admin_seeder
npm run dev
```

O seeder não redefine senha de conta existente nem promove usuário comum; não é ferramenta de recuperação de senha. Remova ADMIN_PASSWORD do arquivo após o bootstrap. Nenhuma migration foi executada em banco real durante esta preservação.

## 3. Frontend — segundo terminal

```powershell
cd C:\dev\lourenco\frontend
npm ci
Copy-Item .env.example .env.local
notepad .env.local
npm run dev -- --host localhost --port 5173 --strictPort
```

Mantenha VITE_API_URL=http://localhost:3333. Número/Maps/mensagem de WhatsApp são configurações públicas opcionais até serem preenchidas com os dados reais já aprovados. Nunca coloque senha, APP_KEY ou token em VITE_. O WhatsApp é contato manual, sem envio automático.

- Agendamento: http://localhost:5173/
- Administração: http://localhost:5173/admin
- Health da API: http://localhost:3333/healthz

Use **localhost nos dois**, sem misturar com 127.0.0.1, para preservar cookies, CSRF e CORS. Entre com as credenciais que você mesmo configurou no bootstrap. Conclua o setup e cadastre serviços/horários; dados privados anteriores não estão no GitHub.

Para parar: Ctrl+C nos dois terminais. Para reiniciar: npm run dev no backend e o comando frontend acima. Não execute scripts históricos de stop/restart com os arquivos de processos antigos.

## 4. Verificação e alternativa WSL2

Frontend: npm test -- --maxWorkers=2, npm run typecheck, npm run lint e npm run build. Backend: node ace test unit, node ace test functional, npm run typecheck, npm run lint e npm run build. O bootstrap de teste exige SQLite em memória. Nunca remova esse guard para fazer testes passar.

Se better-sqlite3 precisar de compilação ou scripts usarem Bash/TMPDIR/dev-shm, use [WSL2/Ubuntu](https://learn.microsoft.com/en-us/windows/wsl/install). No PowerShell de administrador:

```powershell
wsl --install -d Ubuntu
```

Reinicie se solicitado. Dentro do Ubuntu, instale Git, Python e ferramentas de build; instale Node 24 **dentro do WSL**, conforme as instruções oficiais ou nvm, e confirme que `which node` aponta para Linux. Clone as duas branches em ~/dev/lourenco (não reutilize node_modules Windows) e execute os mesmos passos, substituindo Copy-Item por cp e notepad pelo editor Linux. Use os scripts Linux somente dentro do WSL.

E2E, após instalar dependências dos dois repositórios e Chromium do Playwright:

```bash
cd ~/dev/lourenco/frontend
npx playwright install --with-deps chromium
E2E_BACKEND_PATH="$HOME/dev/lourenco/backend" npm run test:e2e
```

O runner utiliza cópias/portas/SQLite descartáveis; não aponta para seu banco habitual. Se surgir incompatibilidade Windows, não altere os locks ou testes às cegas: use WSL e mantenha o histórico original.

## Limites da preservação

Não é deploy nem liberação para clientes reais. Permanecem avisos de dependências, funcionalidades/decisões e infraestrutura descritos nas PRs. Os comandos não autorizam merge, criação de hospedagem ou alteração de bancos existentes. Arquivos privados excluídos não podem ser reconstruídos a partir dos hashes; só o código publicável é coberto.
