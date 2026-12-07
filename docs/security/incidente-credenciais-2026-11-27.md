# Incidente: credenciais publicadas no repositório público

**Situação: ABERTO.** Detectado em 27/11/2026 durante a missão Impeccable. Nenhum valor aparece neste documento, em logs ou em capturas.

## Execução coordenada em 06/12/2026

- A sessão responsável pela Gerência APS rotacionou seu `superadmin.passwordHash` e `sessionSecret`, recriou o container e comprovou login novo, senha antiga `401`, JWT pré-rotação rejeitado, `/readyz=200` e serviço Healthy. A outra conta local e o PEC foram preservados. O proxy NPM `27.conf` ainda aponta `8082`.
- O SUS Analytics Web gerou uma senha **distinta** em `/home/anton/.config/sus-analytics-web-anton254/operator-password` (modo `0600`, 65 bytes) e instalou o verificador privado `superadmin-d359347fadcbbcd7874dc7e1.json` no serviço `127.0.0.1:18185`. Login novo `204`, senha antiga compartilhada `401`, sessão pré-rotação revogada. `/healthz` e `/readyz` `200`. O rollback real de código para o artefato anterior manteve o verificador novo e rejeitou a senha antiga; o candidato foi reinstalado Healthy. [Evidência](../continuity/VALIDATION.md#instalação-rotacionada-e-prova-de-retorno-em-06122026).
- O arquivo compartilhado antigo permanece preservado como evidência para consumidores ainda não confirmados; não o restaurar em nenhum rollback. Banco e-SUS Feedback, `sudo`, Partner Sync, `sync_readonly`, chave de conexão PEC, outros usos da senha compartilhada e histórico público ainda precisam de investigação e rotação pelos responsáveis. **Não publicar nem reescrever refs enquanto esse escopo não estiver coordenado.** A seção seguinte registra o checkpoint anterior à rotação.

## Preparação de rotação em 06/12/2026 — sem execução

### Consumidores e prova atual

- Comparação offline, em Docker sem rede e sem emitir valores: o arquivo do commit histórico `5773c1a:secrets/superadmin.txt` é igual à senha compartilhada atual. Esse commit permanece ancestral de `origin/main` (`30e2c4dac0e75accec7bb8ae7a7b63843f2dc994`, confirmado no remoto em 06/12). O verificador montado no SUS Analytics aceita essa senha. No `backend.json` privado da Gerência, o hash de `superadmin` aceita a mesma senha; o hash da conta `auth` é diferente. Não foi feita tentativa de login em produção.
- O launcher anterior do SUS Analytics lia o arquivo compartilhado ao preparar o verificador; a revisão candidata agora exige `operator-password` exclusivo no estado privado do projeto. O container ativo ainda monta o verificador antigo, em `/run/secrets/operator_login`. A Gerência monta seu próprio `backend.json` e carrega os dois perfis na partida. Nenhum container, ativo ou parado, monta diretamente o arquivo compartilhado. A busca em fontes atuais encontrou usos sob demanda em roteiros de QA do LegalOS e no perfil opcional `shared-admin` do adaptador Atlas do VESTA; esses usos não provam que as contas desses produtos aceitam o valor exposto. O restante dos consumidores externos ainda requer confirmação dos responsáveis.
- O `docker/up-local.sh` candidato mantém o verificador corrente durante rollback de código e recuperação após deploy falho. A recuperação que obtém saúde também atualiza atomicamente `active-release` para o novo verificador; sem isso, uma reversão posterior poderia remontar o antigo. `bash -n` em Docker passou. O caminho real ainda não foi executado, e nenhuma credencial foi alterada.

- O perfil instalado usou `docker/up-local.sh` para derivar um verificador scrypt privado da senha compartilhada; o launcher candidato já exige a senha exclusiva do projeto. O container em serviço monta somente o verificador local, não o arquivo de senha em claro. A senha compartilhada foi modificada pela última vez em 02/03/2026; o verificador ativo, em 25/11/2026. A comparação offline acima confirma o incidente sem tentar autenticação com a senha exposta.
- O serviço `sus-analytics-web-anton254-app-1` estava Healthy em `127.0.0.1:18185`, com `/healthz`, `/readyz` e `/login` HTTP 200. Release e artefato montados, manifesto e registro de rollback existem. Não houve troca de senha, reinício, redeploy ou escrita em segredo. A busca limitada em scripts e configurações confirmou este consumidor direto; a lista completa dos demais sistemas que usam a senha compartilhada ainda precisa ser confirmada pelos respectivos responsáveis.
- Mudança pronta para revisão: o responsável deve identificar todos os consumidores, gerar senhas distintas diretamente nos armazenamentos privados autorizados, retirar o uso da senha compartilhada e coordenar o reinício controlado de cada serviço. Em cada um, provar login novo, rejeição do valor exposto, revogação de sessões anteriores, `/healthz` e `/readyz`, mantendo os valores fora de comandos, logs e evidências. Depois, rotacionar também banco e-SUS Feedback, acesso `sudo`, Partner Sync, `sync_readonly` e a chave de conexão PEC conforme os itens 2–4 abaixo. Somente confirmação desses responsáveis permite fechar o incidente.
- Limite de rollback: a versão instalada de `SUS_ANALYTICS_ROLLBACK=1` seleciona o verificador antigo guardado no registro de rollback. Após uma rotação, isso poderia reativar a senha exposta. Há uma alteração candidata em `docker/up-local.sh` que preserva o **verificador atual** ao reverter código/artefato, inclusive na recuperação automática de um deploy falho; `bash -n` e `--prepare-artifact` passaram, mas o caminho real de reversão ainda não foi exercitado. Testar esse caminho em ambiente descartável antes da troca. Se a troca falhar, manter o acesso antigo desabilitado e corrigir a nova credencial. Não usar o rollback instalado como desfazer de segurança. A reescrita do histórico público e push forçado continuam exigindo coordenação separada após as revogações.

### Sequência para a janela autorizada

1. Responsáveis por SUS Analytics, Gerência e contas externas confirmam o escopo, a janela e a forma de rotação de cada conta. Gerar **senhas diferentes** para SUS Analytics e Gerência. A Gerência precisa de novo `superadmin.passwordHash` e `sessionSecret` no arquivo privado, com reinício controlado; seu perfil `auth` distinto não deve ser alterado. A cópia privada `backend.pre-replica254-20261126.json` preserva o hash e segredo antigos como evidência e nunca pode ser usada em rollback. Confirmar se os roteiros de QA do LegalOS ainda dependem da conta compartilhada.
2. Preparar e testar a mudança de rollback do launcher em instância descartável com credenciais sintéticas; confirmar release/artefato ativo e rollback, e testar a falha de deploy sem reativar o verificador antigo. Registrar apenas identificadores de artefato, saúde e códigos HTTP.
3. Na janela, rotacionar primeiro a Gerência enquanto seu proxy ainda aponta para `127.0.0.1:8082`, provando nova senha, recusa da senha/JWT antigos e continuidade da conta `auth` distinta. Em seguida, usar a senha exclusiva do SUS já gerada diretamente em `/home/anton/.config/sus-analytics-web-anton254/operator-password` com modo `0600`, sem registrar valor em terminal, Git, logs ou cópia em outro disco. O launcher novo exige esse arquivo e não lê mais `shared_admin_user_password.txt`; trocar o verificador do SUS mantendo release/artefato/estado montados. A recriação do container encerra sessões em memória. Não remover o serviço da Gerência ainda.
4. Provar login com a credencial nova e rejeição da exposta em cada conta afetada, sessão antiga inválida, `/healthz` e `/readyz`, release/artefato/estado preservados e rollback de código com **o verificador novo**. Falha exige corrigir a credencial nova ou manter o acesso indisponível; não restaurar a antiga. Só então tratar as outras credenciais históricas e a reescrita coordenada do histórico público.

Após autorização da janela e prova da Gerência, o comando preparado para instalar o candidato **já validado** e derivar o verificador do arquivo exclusivo é:

```bash
SUS_ANALYTICS_BASE_VOLUME=sus-analytics-web-anton254-release-cdc58bb1d6c111f630a8 \
SUS_ANALYTICS_ARTIFACT_VOLUME=sus-analytics-web-anton254-artifact-7242aebd7c49f179761e \
bash docker/up-local.sh
```

O arquivo `operator-password` já foi preparado em modo `0600` com CSPRNG, sem exibir seu valor; o serviço ainda não foi alterado. O launcher não deve receber senha por argumento, variável ou saída. Após a saúde, conferir os volumes efetivamente montados, `/healthz`, `/readyz`, login e revogação; `SUS_ANALYTICS_ROLLBACK=1 bash docker/up-local.sh` só pode ser exercitado com a revisão que mantém o verificador ativo. O artefato testado deriva de `7242aebd7c49f179761e61a25283b738eebab2c7`, sem o WIP do checkout. O script do launcher é uma revisão posterior; o manifesto de deploy deve registrar essa distinção.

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

1. **Revogar a senha do superadmin compartilhada** (`shared_admin_user_password.txt`) em todos os consumidores; este app passa a exigir uma senha exclusiva em `operator-password` e a Gerência, outra senha e outro `sessionSecret`. Provar revogação das sessões antigas. O arquivo compartilhado antigo fica retido como evidência até a coordenação encerrar os demais consumidores.
2. **Trocar a senha do banco e-SUS Feedback** e a credencial `sudo` do servidor indicado no arquivo; revisar acessos recentes (logs do PostgreSQL e do SSH).
3. **Revogar e reemitir a credencial do Partner Sync** no workspace do parceiro.
4. **Trocar a senha do papel `sync_readonly`** e a chave de `CONEXAO_PEC.md`.
5. Revisar `docs/install_restore_state.env`.
6. Guardar os novos valores só fora do Git (`/home/anton/.config/...` ou `/srv/projects/dm-hub/secrets/`, modo 600).
7. **Histórico público:** depois das trocas, decidir com todos os consumidores do repositório se reescreve o histórico (`git filter-repo`) e faz push forçado das refs afetadas — isso exige autorização expressa e coordenação; não foi feito. Pedir ao GitHub a limpeza de caches e forks se a reescrita for feita. Mesmo reescrito, os valores antigos devem ser considerados vazados.

O incidente só fecha depois dos itens 1 a 4 com confirmação do responsável.
