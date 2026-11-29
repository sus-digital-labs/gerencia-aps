# Incidente: credenciais publicadas no repositório público

**Situação: ABERTO.** Detectado em 27/11/2026 durante a missão Impeccable. Nenhum valor aparece neste documento, em logs ou em capturas.

## O que foi exposto

O repositório `sus-digital-labs/gerencia-aps` é **público** no GitHub. Os arquivos abaixo estão no histórico de `origin/main` e de outras 13–19 refs remotas (branches `ci/*` e `dependabot/*`), nos commits `b3c5317` (02/09/2026) e `5773c1a`. Varredura: gitleaks v8.30.0 (imagem local, sem rede, `--redact=100`) no histórico de todas as refs, na árvore e no staged.

| Arquivo (caminho atual / histórico) | Conteúdo (pelos nomes dos campos) | Serviço provável | Em uso hoje? |
|---|---|---|---|
| `secrets/superadmin.txt` | senha do superadmin | Superadmin do SUS Analytics Web e de outros sistemas DM (`/srv/projects/dm-hub/secrets/shared_admin_user_password.txt`) | **Sim — o hash é igual ao da senha atual** |
| `docs/esus-pec/secrets/esus-feedback_credentials_latest.txt` e `_20260220_105517.txt` (`esus-pec/secrets/…`) | host, porta, banco, usuário, senha, permissão, campo `sudo` | Banco e servidor do e-SUS Feedback | Não confirmado |
| `docs/esus-pec/secrets/esus_feedback_db_password.txt` | senha de banco | Banco do e-SUS Feedback | Não confirmado (sem correspondência nos arquivos de segredo locais) |
| `docs/esus-pec/secrets/partner_sync_credentials_latest.txt` e `_20260220_090636.txt` | host, workspace, chave de API (regra `generic-api-key`) | Sincronização de parceiros (Partner Sync) | Não confirmado |
| `docs/esus-pec/secrets/sync_readonly_db_password.txt` | senha de banco | Papel `sync_readonly` do PEC/Feedback | Não confirmado |
| `CONEXAO_PEC.md` / `docs_v2/CONEXAO_PEC.md` (linha 14) | chave de acesso (`generic-api-key`) | Conexão com o PEC | Não confirmado |
| `docs/install_restore_state.env` (b3c5317) | variáveis de instalação | — | Sem achado do gitleaks; revisar |

Fora do Git, no disco: `docs/esus-pec/logs/final_validation_20260212_000141.log` contém chave detectada (não versionado).

## Impacto

Qualquer pessoa com acesso ao GitHub pode ter copiado esses valores desde pelo menos 02/09/2026. O mais grave é a senha do superadmin, que continua valendo e é compartilhada com outros sistemas. Remover do índice ou adicionar ao `.gitignore` **não** resolve: o histórico público continua com os valores.

## Feito nesta sessão (sem rotação)

- 7 arquivos retirados do índice (`git rm --cached`) e pastas `secrets/` e `docs/esus-pec/secrets/` no `.gitignore`; arquivos mantidos no disco.
- Permissões locais de 755 para 600 nos 7 arquivos e no log.
- Credencial redigida na cópia de trabalho de `docs_v2/CONEXAO_PEC.md` (só o trecho detectado; o histórico continua com o valor).
- Falso positivo marcado com `gitleaks:allow` em `docker/qa/pec-local.mjs:506` (senha de teste propositalmente errada).
- O wrapper do Impeccable cobre esses caminhos antes de montar o repositório.

## Ações do responsável (em ordem)

1. **Trocar a senha do superadmin compartilhada** (`shared_admin_user_password.txt`) e reiniciar os sistemas que a leem; neste app, `bash docker/up-local.sh` recria o verificador. Encerrar sessões abertas.
2. **Trocar a senha do banco e-SUS Feedback** e a credencial `sudo` do servidor indicado no arquivo; revisar acessos recentes (logs do PostgreSQL e do SSH).
3. **Revogar e reemitir a credencial do Partner Sync** no workspace do parceiro.
4. **Trocar a senha do papel `sync_readonly`** e a chave de `CONEXAO_PEC.md`.
5. Revisar `docs/install_restore_state.env`.
6. Guardar os novos valores só fora do Git (`/home/anton/.config/...` ou `/srv/projects/dm-hub/secrets/`, modo 600).
7. **Histórico público:** depois das trocas, decidir com todos os consumidores do repositório se reescreve o histórico (`git filter-repo`) e faz push forçado das refs afetadas — isso exige autorização expressa e coordenação; não foi feito. Pedir ao GitHub a limpeza de caches e forks se a reescrita for feita. Mesmo reescrito, os valores antigos devem ser considerados vazados.

O incidente só fecha depois dos itens 1 a 4 com confirmação do responsável.
