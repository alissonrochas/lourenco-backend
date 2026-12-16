# Histórico de desenvolvimento preservado

A raiz do repositório contém a versão mais recente preparada para revisão. Este diretório preserva fontes históricas, alterações locais e scripts auxiliares; não é parte do runtime. Arquivos de código arquivados têm sufixo `.source` para não serem compilados/executados automaticamente. Remova o sufixo somente numa cópia separada para recuperar uma versão histórica.

PRESERVED_FILES.json registra hashes, origem e quais cópias foram sanitizadas. `CONFIGURE_PRIVATE_VALUE_EXTERNALLY` indica credencial/configuração privada intencionalmente retirada; forneça novos valores fora do Git. Não executar scripts históricos sem adaptar caminhos Linux e configuração. Bancos, .env reais, cookies, tokens, logs/traces, dependências instaladas e dados de clientes não fazem parte desta preservação.

Nada foi aplicado à main ou às PRs existentes. Consulte README_WINDOWS.md para executar o código atual.
