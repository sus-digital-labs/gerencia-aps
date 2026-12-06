# Incidente: credenciais publicadas no repositório público

**Situação: ABERTO.** Detectado em 27/11/2026 durante a missão Impeccable. Nenhum valor aparece neste documento, em logs ou em capturas.

## Preparação de rotação em 06/12/2026 — sem execução

- Consumidor confirmado neste checkout: `docker/up-local.sh` lê a senha compartilhada fora do Git e cria, em Docker, um verificador scrypt privado. O container em serviço monta somente o verificador local, não o arquivo de senha em claro. A senha compartilhada foi modificada pela última vez em 02/03/2026; o verificador ativo, em 25/11/2026. A revisão de 27/11 confirmou que o valor exposto ainda validava. Não foi feita nova tentativa de autenticação com essa credencial durante esta preparação.
- O serviço `sus-analytics-web-anton254-app-1` estava Healthy em `127.0.0.1:18185`, com `/healthz`, `/readyz` e `/login` HTTP 200. Release e artefato montados, manifesto e registro de rollback existem. Não houve troca de senha, reinício, redeploy ou escrita em segredo. A busca limitada em scripts e configurações confirmou este consumidor direto; a lista completa dos demais sistemas que usam a senha compartilhada ainda precisa ser confirmada pelos respectivos responsáveis.
- Mudança pronta para revisão: o responsável deve identificar todos os consumidores, gerar um valor novo diretamente no armazenamento privado autorizado, substituir a credencial compartilhada sem cópia antiga, atualizar os consumidores e coordenar o reinício controlado de cada serviço. Em cada um, provar login novo, rejeição do valor exposto, revogação de sessões anteriores, `/healthz` e `/readyz`, mantendo os valores fora de comandos, logs e evidências. Depois, rotacionar também banco e-SUS Feedback, acesso `sudo`, Partner Sync, `sync_readonly` e a chave de conexão PEC conforme os itens 2–4 abaixo. Somente confirmação desses responsáveis permite fechar o incidente.
- Limite de rollback: a versão instalada de `SUS_ANALYTICS_ROLLBACK=1` seleciona o verificador antigo guardado no registro de rollback. Após uma rotação, isso poderia reativar a senha exposta. Há uma alteração candidata em `docker/up-local.sh` que preserva o **verificador atual** ao reverter código/artefato, inclusive na recuperação automática de um deploy falho; `bash -n` e `--prepare-artifact` passaram, mas o caminho real de reversão ainda não foi exercitado. Testar esse caminho em ambiente descartável antes da troca. Se a troca falhar, manter o acesso antigo desabilitado e corrigir a nova credencial. Não usar o rollback instalado como desfazer de segurança. A reescrita do histórico público e push forçado continuam exigindo coordenação separada após as revogações.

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
