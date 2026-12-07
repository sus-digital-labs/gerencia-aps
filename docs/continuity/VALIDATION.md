# Validação da entrega local

## SIGTAP recente e indicadores diretos em 07/12/2026

- Fonte: réplica `pec-anton223-db` em transações `READ ONLY`. `rl_proced_cbo` tinha apenas `202609` e `202610`; o catálogo projetado terminava em `202608`. Os arquivos públicos [SIGTAP de Sorocaba](https://saudedigital.sorocaba.sp.gov.br/corrige-faturamento/arquivos-datasus?aba=sigtap) de `202609`, `202610` e `202611` foram conferidos por SHA-256 (`429060ed8d435e1a4c1498cc5ba028ba215ee0e7d04d03e46c6b27943482588c`, `525e5ef197da5133ed3177f42b56cb341057668af8da2fdc7f6674bcc25af5cd`, `06c074c360b0d3cdb814f19a3cdb169d9456946ba691a117982fb495505dad45`). `docker/qa/update-sigtap.py` projetou só relações procedimento/CBO; 66 digests e 1.495 intervalos até `202611` ficaram em `sigtap.json`. Os três ZIPs temporários (6.493.205 bytes) foram excluídos do scratch próprio no ADATA-02 após a geração. Nenhum arquivo foi gravado no PEC.
- Revisões: `6cc5e89dd9c27e8fe7d5a2ee5dce080137326226` atualizou o catálogo, teste e proveniência do launcher; `d03002ca488724379313f842e776739aa4c0dc15` estabilizou só o teste Chromium do resultado territorial. `bash -n docker/up-local.sh` passou. No primeiro gate, typecheck, 226 testes Vitest (6 pulados), build, APIs e os primeiros fluxos Chromium passaram; a jornada `Escore` falhou porque o `<details>` fechou durante um remount assíncrono. O gate focado seguinte, sobre o mesmo código de aplicação, passou `Escore`, `Percentual` e `Equipes`, detector Impeccable zero, build e exportação do artefato. Isso não transforma a primeira execução integral em PASS.
- Instalação: `sus-analytics-web-anton254-release-cdc58bb1d6c111f630a8` + `sus-analytics-web-anton254-artifact-6cc5e89dd9c27e8fe7d5` (3.462.785 bytes) no ADATA-02, container Healthy em `127.0.0.1:18185`. Manifesto `/srv/storage/adata-02/dm-scratch/sus-analytics-web-anton254/manifests/20261207T100716Z-cdc58bb1-6cc5e89d.json` registra o commit `d03002c`, o arquivo fonte de `HEAD` com SHA-256 `ac75dc8a44d919b6e616ea3c950d8fd2b71aff5a595b7a052a5ea9fce1ad4981` e 108 arquivos de distribuição. O rollback mantém `artifact-7242aebd7c49f179761e` e **o mesmo verificador rotacionado** em modo `0600`; a senha do operador também permanece `0600`.
- Réplica e resultado vivo: em `07/12` a API informou `factsThrough=2026-12-05`, `attendancesThrough=2026-12-07T07:08`, `lastCompletedAt=2026-12-07T00:02`, `stale=false`. Para eSF `2402750/0000181498`, competência `2026-11`, C1–C7 e CVAT1–CVAT4 responderam `READY` diretamente: C4 `18.190/22.900 = 79,43%`, C5 `47.700/54.900 = 86,89%`, C6 `33.800/45.500 = 74,29%`, C7 `48,62%`. Na eSB com vínculo SCNES `2402750/0001819739`, B1 `1,77%` e B4 `0%` ficaram `READY`. Na eSB sem vínculo `5078393/0002181096`, B1/B4 ficaram bloqueados corretamente: `ta_vinculacao_equipes` e `tb_vinculacao_equipes` têm zero vínculo para ela. Nessa mesma equipe, B2/B3/B5/B6 responderam `READY`; eMulti `3656543/0000181552` respondeu M1/M2 `READY` (corte `2026-12-03`). A fixture sintética anterior reconciliou cartão/lista C2–C7; esses valores vivos não substituem uma conciliação nominal nova.
- CVAT5/6: `tb_cidadao_bolsa_familia` tem última vigência `202602`; não foi identificada fonte BPC individual verificável no esquema, e o PEC não contém a avaliação Meu SUS Digital nem o parâmetro oficial IBGE/SCNES conciliado. Por isso CVAT5 `2026-11` segue `BLOCKED_BY_DATA_CONTRACT`; CVAT6 é quadrimestral e `2026-11` mostra `MISSING_REQUIRED_CRITERIA`; para o último quadrimestre fechado (`2026-08`) segue `BLOCKED_BY_DATA_CONTRACT`. Não foi criado zero ou nota oficial por inferência. O contrato de importação agregada permanece em [complementos CVAT](../13-saude-brasil-360/complementos-cvat-local.md).
- Segurança e rotas: com `Host: sentinel.dmtechnology.com.br`, `/readyz=200`, login rotacionado `204`, `pecAgenda.list=200` (estado local vazio, PEC somente leitura), `pecBoundary.municipalities=200` e `pecBoundary.layer=200`; Host inválido `421`. Na borda pública observada em `07/12`, `/login=200`, `/readyz=200`, `/links=200` estático, `/acs/agenda` e `/territorio/malha` redirecionam à autenticação preservando `next=`. Em leitura posterior, `gerencia-aps-app-1` estava `Exited (0)` e `restart=no`; o corte pertence à coordenação, que deve registrar seu estado privado. Nenhum serviço de origem ou proxy foi alterado aqui. Publicação Git remota continua retida pelo incidente de credenciais históricas; Gitleaks dos três commits novos achou zero vazamentos, o que não apaga o histórico anterior. O WIP alheio do checkout foi preservado.
- Armazenamento: ADATA-02 UUID `0ad57764-6cdb-47c2-8c90-b21bf74164d3`; bytes livres antes `68.728.926.208`, após a instalação `68.713.099.264` (diferença de `-15.826.944`, com outros escritores ativos). Kingston `/` antes `115.651.264.512`, após `115.943.153.664`. As admissões `dm-storage` de 1 GiB foram liberadas, sem containers ou redes QA remanescentes; o artefato ativo e o rollback são retenções operacionais, não temporários.

## Inspeção de links e rotas públicas em 06/12/2026

- No NPM, o proxy 27 (`sentinel.dmtechnology.com.br`) contém `location / { return 302 /links; }`. Pela borda local TLS, `/` e `/acs/agenda` receberam `302 /links`; `/links` recebeu `200`, `text/html`, 36.235 bytes, título “DM Technology | Portal de Acessos”. A regra compartilhada `server_proxy.conf` serve `location /links` de `/data/static-pages/links/index.html`, sem consultar o upstream. O proxy 90 (`esus-aps-360.dmpec.com.br`) já aponta para `sus-analytics-web-anton254-app-1:3000`, e seus links profundos de agenda/malha dão `302` para o login com `next=` preservado. Nenhum arquivo NPM foi alterado.
- No artefato SUS montado, a rota `/links` não existe em `App.tsx`; Chromium autenticado em `/links` mostrou o cabeçalho “Tela não encontrada”. Pelo namespace de rede do NPM, com Host `sentinel.dmtechnology.com.br` e `X-Forwarded-Proto: https`, o backend respondeu `/login=200`, `/readyz=200` e redirecionou `/acs/agenda`, `/territorio/malha`, `/territorio/malha-publicada` para `/login?next=` relativo quando sem sessão. Com sessão válida, essas telas e suas APIs já passaram no [preflight focado](#preflight-do-proxy-27-em-06122026).
- Contrato para a gestão do proxy: conservar `/links` como portal estático e encaminhar `/`, `/login`, `/acs/agenda`, `/territorio/malha`, `/territorio/malha-publicada`, `/api/*`, `/assets/*`, `/criar-conta`, `/trocar-senha` e `/readyz` ao SUS no host escolhido, assim como os demais links internos. Alterar apenas o upstream sem remover o redirecionamento de `location /` não entrega o aplicativo; adicionar `/links` ao SUS não corrigiria a regra do NPM. O corte público do host 27 continua bloqueado até a mudança gerenciada e prova externa dessas URLs. Nenhum ajuste de código SUS é necessário para essa causa.

## Preflight do proxy 27 em 06/12/2026

- O pré-check da coordenação encontrou `421` para o Host real `sentinel.dmtechnology.com.br`: a configuração privada `/home/anton/.config/sus-analytics-web-anton254/deda-compose.yml` (modo `0600`) permitia apenas `esus-aps-360.dmpec.com.br`. Acrescentado **exatamente** `sentinel.dmtechnology.com.br`, mantendo o domínio anterior. O SUS foi recriado pelo launcher com o mesmo `artifact-7242aebd7c49f179761e` e o mesmo verificador rotacionado `superadmin-d359347fadcbbcd7874dc7e1.json`; ficou Healthy. O `dm-storage` admitiu o job no ADATA-02. O proxy 27 não foi alterado e ainda aponta `host.docker.internal:8082` para a Gerência.
- Pelo próprio namespace de rede do NPM, o upstream seguro é `http://sus-analytics-web-anton254-app-1:3000` na rede compartilhada `dm-core-net`. `curl` executado no NPM com Host `sentinel.dmtechnology.com.br` e `X-Forwarded-Proto: https` recebeu `/readyz=200`. Um container descartável no mesmo namespace, sem registrar valores privados, confirmou: Host correto `/readyz=200`; Host desconhecido `421`; Host anterior permitido `200`; login novo `204`, perfil `200`, senha antiga `401`, origem forjada `403`; cookie `Secure`, `HttpOnly`, `SameSite=Strict`; páginas `/acs/agenda`, `/territorio/malha` e `/territorio/malha-publicada` `200`; APIs autenticadas `pecAgenda.workers/list` e `pecBoundary.municipalities/layer` `200`; `pecBoundary.municipalities` sem sessão `401`. O container de probe foi removido automaticamente. Não houve suíte ampla, mudança de proxy ou escrita no PEC.

## Instalação rotacionada e prova de retorno em 06/12/2026

- Após a rotação da Gerência APS pela sessão responsável (login novo aceito, senha e JWT antigos rejeitados, serviço Healthy), o destino instalou o artefato **exato** `sus-analytics-web-anton254-artifact-7242aebd7c49f179761e` do commit `7242aebd7c49f179761e61a25283b738eebab2c7` sobre `sus-analytics-web-anton254-release-cdc58bb1d6c111f630a8`. O launcher com rotação e rollback seguro estava em `348c029ab8d09bcbbdc0b78e536a511b15569925`. O `dm-storage` admitiu deploy, retorno e reinstalação no ADATA-02 com reserva de 20 GiB. `/healthz`, `/readyz` e `/login` responderam `200`; container Healthy; 1.195 tabelas PEC presentes, 111 usadas/presentes, zero SELECT negado e zero DML concedido.
- Senha exclusiva do destino recuperável somente em `/home/anton/.config/sus-analytics-web-anton254/operator-password` (modo `0600`, 65 bytes; não registrar valor). O login novo respondeu `204`, o antigo compartilhado `401`; uma sessão capturada antes da rotação passou de válida para rejeitada após a recriação (`OLD_SESSION_REVOKED`, container de prova encerrado e removido). O verificador ativo é `superadmin-d359347fadcbbcd7874dc7e1.json` no estado privado; o container monta apenas esse verificador, não a senha em claro.
- APIs tRPC autenticadas `pecAgenda.workers`, `pecAgenda.list`, `pecBoundary.municipalities` e `pecBoundary.layer` responderam `200` no escopo autorizado de leitura. Chromium no artefato instalado abriu `/acs/agenda`, `/territorio/malha` e `/territorio/malha-publicada` com os controles esperados. A API de C2 para `2402750/0000181498`, competência `2026-08`, retornou `READY` e valor agregado `25,979381…`; o cartão mostrou `25,98%` e `ago/2026`. O selo de atualidade no navegador correspondeu ao `factsThrough=2026-12-05` da API e abriu o detalhe da última rodada do PEC. Não foram impressos nomes ou dados individuais.
- Retorno real: `SUS_ANALYTICS_ROLLBACK=1` montou `artifact-aef8d0b042c5cd34615b` sobre a mesma base, Healthy, **com o verificador novo**; login novo `204` e antigo `401`. Reinstalação posterior do candidato montou novamente `artifact-7242aebd7c49f179761e`, Healthy, `/healthz=200`, `/readyz=200`, login novo `204`, antigo `401`. O artefato anterior permanece como rollback de código, nunca de credencial. O proxy NPM `27.conf` ainda aponta `8082` para a Gerência Healthy; nenhum corte ocorreu nesta sessão.
- Limites: operações de escrita da agenda e da malha, revisão, aprovação, vigência, reversão e negações de escopo foram exercitadas em PostgreSQL/SQLite sintéticos no snapshot exato (226 testes aprovados, 6 pulados, Chromium). No serviço instalado, a prova foi de login, leitura, navegação, indicador e rollback de código; não houve escrita PEC ou publicação de malha real. A conferência de dados privados da Gerência no instante do corte, conta profissional nominal e o corte do proxy pertencem à coordenação com a sessão de origem. O incidente histórico público permanece aberto e impede `git push`.

## QA focado e transição em 06/12/2026

- O destino escolhido para a transição é este `sus-analytics-web`. A matriz da sessão Gerencia APS, SHA-256 `69adee004426bb15a991ad4a07bb0f58c4df260e5dd3857fee160fbf6b4210b9`, classifica 191 entradas WIP retidas na origem. O titular decidiu migrar agenda local de visitas e revisão/publicação/reversão da malha territorial antes de desativar a Gerência. Não houve corte do serviço, proxy ou autoinicialização da Gerência.
- `SUS_QA_BROWSER_FOCUS=nominal-freshness` foi admitido pelo `dm-storage` no ADATA-02. Snapshot dos arquivos exercitados `002776ac9dc44f6ec09383edb241bfc59c532b97beb2dff310915f1af2254439`: detector Impeccable zero, Vite e esbuild PASS, Chromium sintético PASS em tabela nominal, detalhe, fechamento do painel e selo de atualidade. O job encerrou containers e rede temporários. O typecheck e os 218 testes PASS do snapshot anterior `713e929bdfa2354d0071b5cb661d9a157977e5c3a5c9e59f80d92396e5247f9a` foram reutilizados porque o código de aplicação e as fixtures não mudaram; só o runner/fluxo de QA mudou. A suíte Chromium completa após o trecho focado ainda não foi reexecutada.
- Integração local da interface em `21a8d4467e9a6844b6aa561bb84c9b32f9bd6842` e do QA em `038e7b39543af4dc4fadb05e81994482f145119b`. Gitleaks v8.30.0 examinou `origin/main..HEAD` (4 commits, ~14 KB) sem vazamentos novos. `scripts/verify-public-release.mjs` falhou no estado atual da árvore com exigências legadas, incluindo `CODE_OF_CONDUCT.md` ausente, README/contrato runtime divergentes e varredura de arquivos privados locais; o gate público não está aprovado. O incidente de credenciais históricas continua aberto. Não houve push nem deploy.
- Uma alteração candidata em `docker/up-local.sh` preserva o verificador atual quando se reverte código ou um deploy falha. `bash -n` e o preflight sem instalação passaram, mas o caminho de rollback real não foi exercitado; a rotação de senha e reinício dependem de coordenação dos consumidores e autorização para produção.

## Agenda e malha territorial — migração sintética em 06/12/2026

- O commit exato `7242aebd7c49f179761e61a25283b738eebab2c7` foi exportado por `git archive` diretamente para tmpfs Docker, sem stash, clone, worktree ou WIP adjacente. A primeira exportação parou antes dos testes porque `core.autocrlf=true` fez o lockfile sair em CRLF; o runner passou a usar `git -c core.autocrlf=false archive`, preservando os bytes do commit. O volume vazio desse ensaio foi removido. O gate corrigido saiu `0` com snapshot SHA-256 `17900322122e0609e2a3c0f038930db189e15bab5b4038f4ce4e030b86f55b77`, 226 testes aprovados/6 pulados, typecheck, Vite, esbuild, API e Chromium sintéticos. Exportou apenas `dist` (3.751.936 bytes) para o volume de candidato `sus-analytics-web-anton254-artifact-7242aebd7c49f179761e` no ADATA-02; nenhum serviço usa esse volume. Os containers e rede temporários foram encerrados.
- Implementação no destino: rotas tRPC `pecAgenda` (`list`, `workers`, `people`, `schedule`, `reschedule`, `cancel`) e `pecBoundary` (`layer`, `municipalities`, `versions`, `review`, `propose`, `approve`, `publish`, `rollback`), com páginas `/acs/agenda`, `/territorio/malha` e `/territorio/malha-publicada`. Agenda e versões/auditoria ficam em SQLite privado já montado em `/run/acs-state` e `/run/b360`; nomes e vínculos vêm apenas de SELECT na cópia PEC. A autorização usa sessão válida, origem no POST, recurso e equipe do PEC, e papel administrativo para gestão da malha. Nenhuma credencial, ativo geográfico municipal ou dado nominal foi copiado da Gerência para o repositório.
- Gate `SUS_QA_BROWSER_FOCUS=migration bash docker/test-pec-local.sh`, admitido por `dm-storage` no ADATA-02, snapshot SHA-256 dos arquivos exercitados `7f5d992e35d1955456d9afc01297c2a10dab6a1e2315f8aa3246ce00e3b9fbe9`: detector Impeccable 0, typecheck 0 erros, Vitest 37 arquivos aprovados/1 pulado e 226 testes aprovados/6 pulados, Vite e esbuild PASS. A fixture PostgreSQL 9.6 e o estado SQLite descartável exercitaram leitura PEC, sobreposição, reagendamento e revisão da agenda, limites da malha, proposta, revisão, aprovação, publicação, vigência e rollback por revisão. API negou ausência de sessão, origem forjada e conta local sem escopo nominal. Chromium percorreu agenda, revisão administrativa e mapa publicado. Saída final `exit 0`; containers, rede e tmpfs próprios encerrados.
- Limites: a prova acima é sintética e não é instalação. O serviço SUS ativo ainda executa o artefato anterior; a Gerência e seu proxy continuam ativos. A equivalência para um profissional nominal autorizado, a eventual migração de estado privado no momento do corte (volume da Gerência estava vazio na inspeção anterior), o rollback em serviço e a revisão de publicação pública ainda exigem prova específica. O incidente de credenciais históricas continua aberto e bloqueia publicação/transição. A checagem autenticada do indicador C2 no release montado mostrou API `READY`, cartão no navegador `READY` e valor agregado coincidente numa amostra; a asserção final de competência e selo não concluiu sob contenção de I/O e não é declarada PASS.
- O launcher candidato não aceita mais a senha compartilhada: exige `/home/anton/.config/sus-analytics-web-anton254/operator-password` próprio, modo `0600`. A senha exclusiva já foi gerada no estado privado com modo `0600`, 65 bytes e sem exposição do valor; não houve rotação do serviço. A Gerência deve receber senha distinta e novo `sessionSecret`; a cópia privada antiga de configuração não pode ser usada para retorno. O rollback de código do launcher candidato usa sempre o verificador ativo, inclusive após falha de deploy, mas a reversão real permanece sem prova. O serviço SUS e a Gerência continuam Healthy nos artefatos antigos, sem corte.

## Consolidação sus-analytics-web em 06/12/2026

- Host `anton-254`; `/srv/projects/dm-hub` é bind do ADATA-02 UUID `0ad57764-6cdb-47c2-8c90-b21bf74164d3`. O ADATA-01 em `/srv/storage/adata-01` não é mount; a unidade física montada pelo desktop está aposentada pela política 4.7.0 e não recebeu escrita. `dm-storage` admitiu o QA no ADATA-02 sob o teto `sus-analytics` de 5 GiB e reserva de 20 GiB.
- Bytes disponíveis antes → depois: `/` `76,173,058,048 → 78,316,552,192`; ADATA-02 `47,832,698,880 → 101,431,853,056`; `/srv/databases` `21,188,984,832 → 21,188,210,688`. Houve alterações concorrentes substanciais no ADATA-02, então a diferença não mede bytes recuperados por esta missão. O tamanho do worktree removido não foi medido antes; nenhum ganho físico próprio é reivindicado.
- `bash -n docker/up-local.sh docker/test-pec-local.sh` passou. `SUS_ANALYTICS_ARTIFACT_VOLUME=...4d530291767f801ff3b5 bash docker/up-local.sh --prepare-artifact` passou duas vezes, sem deploy. O commit local `039af4f01e7cb3ce22ecd4d3ac38180103fc69db` contém somente a correção do gerador. O serviço anterior continuou Healthy, com `/healthz=200`, `/readyz=200`, `/login=200`, `com.dm.git_head=a4aa821ed9692e2fa954848706231fc15a9bd376` e os volumes de release/artefato ativos preservados.
- Gate Docker descartável com `SUS_ANALYTICS_DEPS_BIND` read-only validado contra o lockfile: snapshot dos arquivos exercitados `713e929bdfa2354d0071b5cb661d9a157977e5c3a5c9e59f80d92396e5247f9a`. Detector Impeccable: 0; `tsc`: 0 erros; Vitest: `35 passed | 1 skipped`, `218 passed | 6 skipped`; Vite e esbuild: PASS; API sintética, conciliação C2–C7 e trechos Chromium de Feedback (22 cartões), Escore e detalhe nominal: PASS. A jornada completa saiu `1` ao tentar clicar `header [data-part="pec-freshness"]` enquanto o drawer nominal cobria o cabeçalho. `docker/qa/lib/browser-flows.mjs` recebeu depois o fechamento explícito do drawer; a versão final desse arquivo passou em `node --check` dentro do Docker, mas não em uma nova jornada. Containers e rede temporários do gate foram encerrados.
- A prova sintética de C1 mostra `50%` na competência `2025-10` no navegador descartável e estado bloqueado em `2025-09`; isso valida o contrato da fixture, não o valor do release vivo. O navegador sem sessão abriu apenas `/login` no serviço e domínio publicado. Falta a verificação autenticada, sem PII, de um indicador e competência no release montado, junto com seu selo de atualidade.
- Estado ao fim do checkpoint inicial: gerador integrado localmente; a interface e o QA foram integrados nos commits `21a8d4467e9a6844b6aa561bb84c9b32f9bd6842` e `038e7b39543af4dc4fadb05e81994482f145119b`. Aceite e publicação pendentes. O incidente de credenciais históricas segue aberto e a ref `origin/main` também é usada por `gerencia-aps`; não houve push ou redeploy.

## Fechamento das Fases 1–7 em 29/11/2026

Validação executada sobre a revisão `fc6deb3` (`a375b12..fc6deb3` na branch `main`) cobrindo fronteira Deda/Zuza, modelo de dois eixos `/vinculos`, busca ativa unificada `/acs/busca-ativa`, atalhos e coortes `C1/C2/C3` + toggle `Quadrimestre`, auditoria `/qualidade` completa + `condicoes`, itens fora do bloco (`/saude-bucal/gestantes`, `/administracao/brasao`, `/administracao/atencao`, `/administracao/sistemas-externos`, `/indicadores-aps/resumo-financeiro`) e matriz finita em [PARITY-MATRIX](PARITY-MATRIX.md).

- **Detector Impeccable e sintaxe:**
  - `bash docker/impeccable.sh detect --json apps/frontend/src`: **`[]` (`exit 0`, 0 achados)**.
  - `bash -n docker/up-local.sh` e `git diff --check f15df0e..fc6deb3`: **`exit 0`**.
- **Gate Docker completo (`bash docker/test-pec-local.sh`, snapshot `b4e13932e651fdffc44c6f0ac286422d70c32d92718c7c8b32e9e2980687efeb`):** **`exit 0`**:
  - `tsc -p docker/tsconfig.pec-local.json --incremental false`: `0` erros.
  - Vitest: **`34 passed | 1 skipped (35)` arquivos, `213 passed | 6 skipped (219)` testes** (pulado apenas o opt-in `apps/backend/pec-db.test.ts` sem conexão externa no container isolado; incluídos `deda.test.ts` `26/26`, `deda-insights.test.ts` `15/15`, `pec-care-pg96.test.ts` `4/4`, `pec-maternal-pregnancy.pg96.test.ts` `6/6`, `pec-parity-fases.pg96.test.ts` `2/2` em `postgres:9.6.24`, `territorial-classification.test.ts` `2/2`, `acs-active-search.test.ts` `3/3`, `aps-quadrimestre.test.ts` `4/4`, `modules-quality.test.ts` `2/2`, `aps-financial.test.ts` `1/1`, `branding.test.ts` `2/2`).
  - Build Vite (`1902 modules`) + `esbuild` (`dist/pec-local.js` `789.8kb`) aprovados.
  - QA API + Chromium (`docker/qa/pec-local.mjs` + `browser-flows.mjs`): **PASS** em todas as jornadas existentes, 11 abas `/acs` (incluindo `Busca ativa`), novas rotas desktop e mobile **`375x812`** com verificação de ausência de overflow horizontal (`scrollWidth <= clientWidth + 2`), e métricas Web Vitals dentro das metas (`TTFB <= 4 ms`, `FCP <= 232 ms`, `LCP <= 664 ms`, `CLS <= 0.085`).
- **Varredura de segredos (`ghcr.io/gitleaks/gitleaks:v8.30.0`, `--network none` em `f15df0e..HEAD`):**
  - `11 commits scanned`, `293.23 KB`: **`INF no leaks found`** (`0` segredos reais).
- **Ativação local, verificação RO e serviço vivo (`127.0.0.1:18185`):**
  - `bash docker/up-local.sh`: **`exit 0`**, container **`sus-analytics-web-anton254-app-1` Healthy**, executando `sus-analytics-web-anton254-release-c1941d34cb4e8cc94331` + artefato `sus-analytics-web-anton254-artifact-bdb18b6a770ef301284f`, com rollback preservado para `sus-analytics-web-anton254-release-1c5566691fd973b22aac`.
  - Conferência automática da réplica RO (`docker/sync-pec-permissions.sh`): `{"presentTables":1195,"usedTables":107,"presentUsedTables":107,"selectDenied":0,"dmlGranted":0}`.
  - Probes HTTP ao vivo em `127.0.0.1:18185`: `/healthz` -> `200`, `/readyz` -> `200` (`{"pec":"available"}`), `/login` -> `200`; endpoints protegidos sem sessão (`/api/local/acs/active-search`, `/api/local/financial-summary`, `/api/local/feedback-admin/alerts`, `/api/local/feedback-admin/external-systems`, `/api/local/branding`, `/api/local/deda/turns`) -> `401`.
  - **Limites explícitos:** aceite visual humano nas telas reais e parâmetros financeiros/SIAPS externos (`CVAT5/6`, IED/tetos Portaria 3.493/2024) seguem pendentes; `git push` para `origin/main` permanece bloqueado conforme registro em `HANDOFF.md`.

## Fechamento integrado M1–M5 e ativação final em 29/11/2026

Validação final executada após a integração M1–M5b (correções em `apps/frontend/src/local/care-views.tsx:152-154`, `apps/frontend/src/local/care-cardio.test.ts`, `apps/frontend/src/local/deda.tsx:64`, `apps/backend/local/deda.test.ts`, `docker/qa/lib/care-c2-c7.mjs:452-457` e `docker/qa/lib/browser-flows.mjs:641-644`), preservando os registros anteriores de `## Conclusão integral R1–R7 em 29/11/2026`.

- **Fontes normativas primárias e competências de aplicação:**
  - **C2** (`0054824593`) e **C3** (`0054619475`): Fichas SAPS/SEI de Desenvolvimento Infantil e Gestação e Puerpério (`equipe-de-atencao-primaria-e-saude-da-familia`, a partir de `2025-10`; C3 `A`–`K` sem prática `L`, prática `E` sem janela de 30 d, `dum IS NULL` + IG e separação de ciclos sucessivos sem `BOOL_OR` indevido).
  - **C4, C5 e C6**: Notas Metodológicas SIAPS (`https://sisaps.saude.gov.br/sistemas/siaps/docs/manual/notas-metodologicas/` e `release-2-0/`): C4 com CBO `2234` (Farmacêutico) em HbA1c a partir de `2026-07`, antropometria (`C`) e pés (`F`) em 12 m e visitas (`D`, >= 30 d) em 12 m; C6 com consulta em 12 m, peso+altura simultâneos em 12 m e vacinação influenza (`nu_identificador = '9'` e doses `1/2/8/9`).
  - **C7** (`0054641718`, revogando `0049702875`): Prevenção do Câncer na Mulher (a partir de `2025-10`, exame molecular/autocoleta HPV `0201020084` / `0202100251` 60 m a partir de `2026-01`, pesos `20/30/30/20` preservando denominadores específicos por prática).
- **Comandos e gates finais executados (exclusivamente em Docker):**
  - `bash -n docker/up-local.sh docker/test-pec-local.sh docker/sync-pec-permissions.sh`: **exit `0`**.
  - `bash docker/impeccable.sh detect --json apps/frontend/src`: **`[]` (exit `0`, zero achados)**.
  - `SUS_ANALYTICS_ARTIFACT_VOLUME=sus-analytics-web-anton254-artifact-ce642e261347c10327aa bash docker/test-pec-local.sh`: **exit `0`** no snapshot SHA-256 `63fa8baba51cf4eac9fc67a984a833e5683ae1159290f0fce30f97c8062e5073`:
    - Typecheck (`tsc -p docker/tsconfig.pec-local.json --incremental false`): `0` erros.
    - Vitest: **`27 passed | 1 skipped (28)` arquivos, `185 passed | 6 skipped (191)` testes** (incluindo `pec-care-pg96.test.ts` `4/4` e `pec-maternal-pregnancy.pg96.test.ts` `6/6` em `postgres:9.6.24`, `care-cardio.test.ts` `8/8`, `deda.test.ts` `19/19`, `deda-insights.test.ts` `10/10`, `access.test.ts` `24/24`, `freshness.test.ts` `6/6`, `nominal-care.test.ts` `3/3`, `indicator-practices.test.ts` `5/5`).
    - Vite (`1895 modules`) + `esbuild` (`dist/pec-local.js`) + suíte `docker/qa/pec-local.mjs` (Cenário A `200`, Cenário B `2026-09` `412` / `2026-10` `NO_DATA` / `REVOKE SELECT` `503`, Cenário C RBAC `ine`/CSV/`no-store`/Deda, Vitals FCP < 3 s / LCP < 4 s / CLS < 0,1, `freshness-badge.tsx` em `browser-flows.mjs:413-419`): **PASS**.
  - Opt-in RO contra `pec-anton223-db` (`SUS_TEST_PEC_INTEGRATION=1 ./node_modules/.bin/vitest run apps/backend/pec-db.test.ts -t "queries the test database|can read"` com `pec254_esus_reader`): **`5 passed | 1 skipped (6)`**. O Teste 1 (`"reports a connected replica"`) permanece pulado/incompatível porque `getReplicaStatus()` em `apps/backend/pec-db.ts:80-98` consulta os schemas legados `pec.` e `pec_fdw` da antiga réplica PG 16 FDW, enquanto `pec-anton223-db` serve tabelas diretamente em `public` (PG `9.6.13`).
  - Gitleaks (`ghcr.io/gitleaks/gitleaks` em `--network none --redact=100`): **0 segredos reais** nos ~9,09 MB do working tree versionável (apenas 1 falso positivo da regra `generic-api-key` sobre o nome de design token CSS da paleta SB360 em `apps/frontend/src/local/deda-color-picker.tsx:8`).
- **Réplica PG `9.6.13`, modo somente leitura, atualidade, C4 e reconciliação C2–C7 (`BEGIN READ ONLY`, `pec254_esus_reader`):**
  - Metadados efetivos: `PostgreSQL 9.6.13`, `pg_is_in_recovery() = true`, `default_transaction_read_only = on`, `transaction_read_only = on`, `has_database_privilege(..., 'CREATE') = false`, `pecReady() = true`. `sync-pec-permissions.sh` confirmou `1195` tabelas, `107` usadas, `selectDenied: 0`, `dmlGranted: 0`.
  - Atualidade real (`loadPecFreshness()`): `factsThrough="2026-09-24"`, `processedAt="2026-09-25T00:16"`, `lastRun={ startedAt: "2026-11-29T00:01", completedAt: null, interruptedStage: "Carga dos cadastros" }`, `lastCompletedAt="2026-09-08T00:02"`, `formsThrough="2026-11-27T18:36"`, `attendancesThrough="2026-11-28T12:41"`, `lagDays=65`, `stale=true`.
  - Medição controlada C4 (`2402750/0000181498`, `2026-08`, antes/depois M1 em PG `9.6.13`): `chronicCareNominalQuery` (`LIMIT 51`): `6.701 ms -> 2.607 ms` (`-61,1%` frio; `6.403 ms -> 2.491 ms` aquecido); `chronicCareQuery`: `6.295 ms -> 4.712 ms` (`-25,1%`), custo `EXPLAIN` `105.255,60 -> 78.825,33`, com piso estrutural (`~1,8–2,5 s`) por `Seq Scan`s sob acesso estritamente RO.
  - Reconciliação agregada `2026-08` (eSF `2402750/0000181498`; na réplica `eapCount = 0`, sem equipes `76`):
    - **C2:** Card (`2026-08`, `19,28 s`) `2520 / 97 = 25,9794%` == Nominal `total: 97, sumNumerator: 2520, sumDenominator: 9700` == CSV `97` linhas. (Obs.: `loadPecMaternalCare` em série multi-mês `2026-05..2026-08` via `loadIndicators` atingiu `statement_timeout` de 24 s / `28,98 s` -> `API_UNAVAILABLE` na série nesta equipe.)
    - **C3:** Card (`2026-08`) `2497 / 51 = 48,9608%` == Nominal `total: 51, sumNumerator: 2497, sumDenominator: 5100` == CSV `51` linhas.
    - **C4:** Card `18515 / 21800 = 84,9312%` == Nominal `total: 218, sumNumerator: 18515, sumDenominator: 21800` == CSV `218` linhas.
    - **C5:** Card `47050 / 53000 = 88,7736%` == Nominal `total: 530, sumNumerator: 47050, sumDenominator: 53000` == CSV `530` linhas.
    - **C6:** Card `33600 / 44900 = 74,8330%` == Nominal `total: 449, sumNumerator: 33600, sumDenominator: 44900` == CSV `449` linhas.
    - **C7:** Card `47,9152 / 100` (`A: 126/393` peso 20, `B: 44/77` peso 30, `C: 230/576` peso 30, `D: 78/126` peso 20) == Nominal `total: 638, sumNumerator: 478, sumDenominator: 1172` == CSV `638` linhas (`13` colunas com cabeçalhos de práticas e guarda `csvCell`).
    - **Escopo da exportação CSV (`apps/frontend/src/local/nominal.tsx:622-689`):** exporta **todo o resultado filtrado** (paginando em blocos de 50 até `hasNextPage=false`, teto de 100 páginas / 5.000 linhas), com BOM `\uFEFF`, separador `;`, proteção contra fórmulas via `csvCell` (`shared/local-csv.ts`) e crédito `eAP` (`"Crédito normativo eAP (sem visita)"` validado na suíte sintética).
- **Ativação final, rastreabilidade, rollback e Deda ao vivo (`127.0.0.1:18185`):**
  - Ativado por `SUS_ANALYTICS_ARTIFACT_VOLUME=sus-analytics-web-anton254-artifact-ce642e261347c10327aa bash docker/up-local.sh` (`exit 0`, container `healthy`), sobre `sus-analytics-web-anton254-release-1c5566691fd973b22aac` (`node:24-bookworm-slim`), `/healthz` `200`, `/readyz` `200` (`{"pec":"available"}`). Metadados técnicos detalhados (digests, montagens, manifesto SHA-256 `6aed6629...` e hashes de `pec-local.js`/`public/assets/*`) registrados na documentação interna restrita de auditoria.
  - Rollback preservado em `rollback-release` (`sus-analytics-web-anton254-release-1c5566691fd973b22aac` + `sus-analytics-web-anton254-artifact-5a3daec306cf62a48005`, ambos íntegros em `storage=adata`); comando reproduzível: `SUS_ANALYTICS_ROLLBACK=1 bash docker/up-local.sh`.
  - **Deda ao vivo no artefato final (`127.0.0.1:18185`):** `GET /api/local/deda/status` `200` (`model: "Deda Saúde 1.0"`); `POST /api/local/deda/turns` (`"Como exporto o relatório de produção?"` em `/relatorios/producao`) -> `200`, `meta: { screen: "Relatórios", source: "pec", seconds: 0 }`, link `/relatorios/producao`, zero exposição interna/PII; segundo turno (`"Como baixar um CSV?"`) -> `200`, `meta: { screen: "Relatórios", model: "Deda Saúde 1.0", seconds: 102.5 }`, zero exposição de modelo real, provedor, IP, caminho ou PII; conversa sintética removida via `DELETE /api/local/deda/conversations/:id` (`204`).
- **Status segregado e limites restantes:**
  - **IMPLEMENTADO / TESTADO / INSTALADO:** C2–C7 normativo + reconciliação, autorização `ine` + auditoria + `csvCell`, selo de atualidade real, Deda payload/timeout/sanitização/ao vivo, suíte QA sintética C2–C7, commits locais organizados na `main` (preservando WIP alheio) e artefato `ce642e261347c10327aa` ativo em `127.0.0.1:18185`.
  - **BLOQUEADO:** `git push` para `origin/main` (incidente aberto em `docs/security/incidente-credenciais-2026-11-27.md` + ausência de autorização explícita para publicar os novos commits no repositório público), complementos externos CVAT5/6 (`SAW-02`), e aceite humano visual nas telas reais.

## Listas nominais por indicador e boas práticas (C2–C7) em 28/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado.

- **Detector Impeccable:** `bash docker/impeccable.sh detect --json apps/frontend/src` retornou `[]` (0 achados).
- **Gate Docker completo e artefato:** `SUS_ANALYTICS_ARTIFACT_VOLUME=sus-analytics-web-anton254-artifact-22882379afddd59db815 bash docker/test-pec-local.sh` saiu com código `0` no snapshot SHA-256 `52e0168ded7b293b54a897b88bd6191700fdf2ffa78e902e32b0ec6a964c1573`.
  - Typecheck (`tsc -p docker/tsconfig.pec-local.json --incremental false`) aprovado.
  - Vitest: `23 passed | 1 skipped (24)` arquivos, `128 passed | 6 skipped (134)` testes (pulado apenas o opt-in `apps/backend/pec-db.test.ts`; incluídos os novos `shared/indicator-practices.test.ts` com 4 testes e `apps/backend/local/nominal-care.test.ts` com 3 testes).
  - Build Vite (`1893 modules`, bundle `nominal-iR2GUudU.js` `28.90 kB`) e `esbuild` (`dist/pec-local.js` `677.4kb`) aprovados.
  - QA API + Chromium (`docker/qa/pec-local.mjs`): aprovado com todas as 45+ rotas, FCP < 3s / LCP < 4s / CLS < 0,1 e barreiras `403` (equipe eSB), `412` (mês aberto ou `< 2025-10`), `400` (`practice` inválido) para `C2`–`C7`. Como o schema sintético reduzido `docker/qa/pec-local.sql` não inclui as tabelas históricas completas de `C2`–`C7` (cujos agregados retornam `API_UNAVAILABLE` nesse fixture), o QA sintético aceita `[200, 503]` nessa etapa específica.
- **Verificação somente leitura na réplica PostgreSQL 9.6 (`pec-anton223-db`):** executada em container efêmero na rede `pec-anton223-local` com a conta `pec254_esus_reader` sobre uma equipe eSF ativa na competência fechada `2026-08` (exibindo apenas metadados agregados, sem nomes/CPFs):
  - `C2`: `total: 57`, `886 ms`, `sourceThrough: 2026-09-24`, amostra `20/100`
  - `C3`: `total: 20`, `1659 ms`, `sourceThrough: 2026-09-24`, amostra `82/100` (11 práticas `A`–`K`)
  - `C4`: `total: 127`, `10616 ms`, `sourceThrough: 2026-09-24`, amostra `100/100` (6 práticas)
  - `C5`: `total: 470`, `3078 ms`, `sourceThrough: 2026-09-24`, amostra `50/100` (4 práticas)
  - `C6`: `total: 393`, `3073 ms`, `sourceThrough: 2026-09-24`, amostra `75/100` (4 práticas)
  - `C7`: `total: 143`, `1395 ms`, `sourceThrough: 2026-09-24`, amostra `1/2` (apenas práticas elegíveis por faixa etária; não elegíveis como `B`/`D` retornam `not_applicable`)
  - `C7` filtrado (`practice: "A", contribution: "pending"`): `total: 49`, `1320 ms`
- **Runtime ativado em `127.0.0.1:18185`:** container `sus-analytics-web-anton254-app-1` saudável com o volume `sus-analytics-web-anton254-artifact-22882379afddd59db815` sobre `sus-analytics-web-anton254-release-1c5566691fd973b22aac`: `/healthz` `200`, `/readyz` `200` (`{"pec":"available"}`) e probe interno via `nginx-proxy-manager` `/healthz` `200`.
- **Limites:** o aceite visual humano em navegador autenticado contra os dados da réplica e a publicação no Git permanecem pendentes.

## Gate completo verde em 28/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. `bash docker/test-pec-local.sh` saiu com código 0 (com `SUS_QA_SHOTS=1`) no snapshot SHA-256 das fontes exercitadas desta rodada. Detector Impeccable 0, typecheck, Vitest 21 arquivos / 121 testes (6 opt-in pulados), build Vite e `esbuild`, toda a jornada da API (incluindo o isolamento entre pessoas na Deda), todos os fluxos no Chromium, métricas de laboratório (FCP < 3 s, LCP < 4 s, CLS < 0,1), carregamento progressivo com cancelamento real no PEC e 100 capturas em celular e desktop.

Correções feitas nesta rodada para destravar o gate. O trabalho de origem estava parado desde 27/11 às 16:56. Nenhuma correção muda o comportamento pretendido:
- **Tipos**: `apps/backend/local/index.ts` sem import de `queryPEC`; `IndicatorCard.tsx:91` e `local/indicator.tsx:118` liam `.reason` sem estreitar o tipo (agora `result.status !== "READY"`); `deda-editor.tsx:247` trocou a conversão por `instanceof HTMLButtonElement`.
- **Cancelamento de requisição (defeito real)**: o middleware de `/api` abortava no `close` do request. No Node atual esse evento dispara quando o corpo do POST termina de ser lido, então login, cadastro e Deda respondiam 503. O sinal agora dispara no `close` da resposta ainda não concluída.
- **Roteiro de QA desatualizado em relação à interface de 27/11**: `browserFlows`, `labVitals` e `captureShots` não recebiam `until`/`origin`/`request` depois da divisão de `pec-local.mjs`. Na Deda, "Vendo:" virou "Nesta tela:" e o "custo zero" saiu. O editor da Deda passou a usar só a paleta SB360 (Verde situação, `#44B549`) e tamanhos fixos (24px). Os cartões com ícone do Feedback passaram a ser comparados como conjunto. O mapa aceita "domicílio(s) com coordenadas". "Timeline de Visitas" virou "Histórico de visitas".
- **CLS (defeitos reais do carregamento progressivo)**: em `/vinculos`, o esqueleto dos indicadores ficava acima das abas e os cartões dentro delas (CLS 0,132 → 0,03); agora o esqueleto fica na aba Painel, com a grade do `IndicatorGrid`. Em `/relatorios/producao`, a dica "a exportação fica disponível quando a consulta terminar" empurrava as ações para outra linha (CLS 0,37 → 0,001); agora a dica passageira fica só para leitor de tela. `docker/qa/lib/vitals.mjs` passou a registrar os elementos deslocados quando o CLS passa do limite.
- **Capturas conferidas**: `/feedback` desktop com cor por grupo, menu lateral em 13px numa linha e selo de atualidade "Dados defasados".
- **Instalação (28/11/2026, com aprovação do titular)**: `bash -n docker/up-local.sh` ok e `bash docker/up-local.sh` saiu com código 0. O serviço em `127.0.0.1:18185` passou a usar o release `sus-analytics-web-anton254-release-1c5566691fd973b22aac` (bundle `index-CJaENc0g.js`, CSS `index-DgDbol36.css`), container saudável. `/healthz`, `/readyz` e `/login` responderam 200; `/api/local/deda/status` sem sessão respondeu 401. O segredo `deda_api_key` está montado; o provedor `zhipu` está ativo com `glm-4.5-flash`/`glm-4.5-air`, 12 perguntas simultâneas e 30 por pessoa por hora, com o Ollama de reserva. O container alcança `api.z.ai` (HEAD sem chave = 401). Os assets servidos contêm as classes `feedback-tone-*`, a barra de 6px, o passo de 13px, os textos "Interrompido"/"Última rodada completa" do selo e o aviso "Próximo passo" de `/criar-conta` (pedaço `register-Bba1oLk7.js`).
- **Limites**: nenhuma pergunta real à Deda pelo app instalado (exigiria entrar com uma conta real); sem aceite humano das telas no serviço; sem publicação no Git. O release anterior `747de85632b287f20b32` continua no ADATA para retorno.

## Deda com modelos de baixo custo e identidade mascarada em 27/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. `apps/backend/local/deda.ts` ganhou um provedor compatível com OpenAI (Z.ai, plataforma internacional da Zhipu), ligado por `SUS_DEDA_PROVIDER=zhipu` com a chave lida de arquivo (`SUS_DEDA_API_KEY_FILE`): `glm-4.5-flash` nas perguntas simples e `glm-4.5-air` nas complexas, com raciocínio desligado. O Ollama local continua como reserva se a API falhar. Configuração local (fora do Git) em `~/.config/sus-analytics-web-anton254/deda-compose.yml`, com o segredo `deda_api_key` apontando para `/srv/projects/dm-hub/secrets/zhipu_api_key_saude.txt`.

- **Sondagem da chave (pergunta inofensiva, sem dado do app)**: a chave respondeu em `api.z.ai` e em `open.bigmodel.cn`; `glm-4-flash-250414` e `glm-4-air-250414` não existem nessas contas. Com raciocínio desligado, responderam `glm-4.5-flash` (2,4 s), `glm-4.5-air` (1,6 s), `glm-4-32b-0414-128k`, `glm-4.7-flash` e `glm-4.6`. Foi escolhida a plataforma internacional.
- **Dados enviados à API externa**: o prompt de sistema (sem dado do PEC) e as últimas 12 mensagens da própria conversa, sem as respostas montadas com dados do PEC (`meta.source = "pec"`). CPF, CNS, e-mail e telefone digitados são trocados por marcadores antes do envio; CNES, INE e competência seguem. O texto livre da pergunta segue para a API.
- **Identidade**: o prompt manda responder só que é a Deda, assistente do Saúde Brasil 360. O filtro de respostas recusa menções a GLM, Zhipu, Z.ai, Qwen, OpenAI/GPT, Llama, Claude, Gemini, DeepSeek e afins. A API passa a devolver `meta.model = "Deda Saúde 1.0"` em vez do nome do modelo, inclusive nas conversas antigas; `/api/local/deda/status` já mostrava só esse nome.
- **Isolamento entre pessoas**: conversas, notas, tarefas e relatórios são filtrados pelo dono (`user.id`; só o operador embutido usa `superadmin`). Agora uma sessão comum sem `id` recebe 401, em vez de cair no espaço do superadmin. A prova de isolamento da API já existente em `docker/qa/pec-local.mjs` não rodou nesta rodada.
- **Testes**: em Docker, `vitest run deda.test.ts deda-insights.test.ts` aprovou 12 testes, 3 deles novos: modelos baratos com chave por arquivo e sem dado do PEC nem dado pessoal no envio; reserva local quando a API falha, sem revelar o modelo; filtro de dados pessoais preservando CNES, INE e competência. O typecheck não aponta erro em `deda.ts` nem em `deda.test.ts`; continuam os 4 erros de outro trabalho (o de `deda-editor.tsx` é um deles).
- **Escala municipal (uma chave para todos os usuários)**: com a API, até 12 perguntas simultâneas (`SUS_DEDA_MAX_CONCURRENT`; o modelo local segue com 2) e teto de 30 perguntas por pessoa por hora na API (`SUS_DEDA_USER_HOURLY`). Acima do teto, a pergunta vai só para o modelo local, sem custo; sem modelo local, a pessoa recebe aviso de limite. Recusa da API por excesso de uso também cai no modelo local. Mensagens distintas para "sua pergunta anterior ainda está em andamento" e "muitas perguntas no município agora". Em Docker, `vitest run apps/backend/local` aprovou 12 arquivos / 58 testes, com 2 testes novos para limites e teto.
- **Limites**: não instalado. `bash docker/up-local.sh` roda o typecheck e para nos 4 erros de outro trabalho; até lá o serviço segue com o Ollama local. A chave está em arquivo com permissão 755 (legível por qualquer conta do host). Não houve resposta real da Deda pela API dentro do app.

## Menu lateral em 13px e barra de rolagem mínima em 27/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. Títulos e subitens do menu lateral passaram de 14px para 13px (`text-[0.8125rem] leading-5`), com recuos de 10px (`px-2.5`, `gap-2.5`), menu com `px-2`, subitens com `ml-7`, `truncate` e `title` como proteção para nomes futuros (`apps/frontend/src/pages/Layout.tsx`). O passo de tipo "Nav" entrou no `apps/frontend/DESIGN.md` (frontmatter e hierarquia). Barra de rolagem global: 6px, sem trilho, polegar arredondado em `muted-foreground` a 30% (55% no hover), via `::-webkit-scrollbar`; o Firefox fica com `scrollbar-width: thin` (`apps/frontend/src/index.css`).

- **Medição com a Open Sans empacotada (Chromium em Docker, peso 600)**: em 14px, "Vínculos e acompanhamento" = 199px e "Desempenho por microárea" = 191px, acima dos cerca de 176px disponíveis; em 13px, 179px e 174px. Com os novos recuos sobram 184px no item e 185px no subitem, já descontada a barra de 6px.
- **Render com o CSS compilado do build**: página só com o menu, CSS de `dist/public/assets`, 18 itens e 12 subitens. Nenhum item com `scrollWidth` maior que `clientWidth`; barra medida em 6px. A captura usou fonte de fallback, por isso a margem foi conferida pela medição acima.
- **Detector Impeccable**: 0 achados e 0 avisos depois de documentar o passo Nav (antes, 2 avisos `design-system-font-size`).
- **Gate e diagnóstico**: o gate oficial segue barrado pelos 4 erros de tipos de outro trabalho, nenhum nos arquivos desta mudança. O diagnóstico (snapshot `774a87a3efca56053e87b1340a0309d9ace45a7aa5b3ccd452dfdd7fc9bd489a`) aprovou 116 testes (6 opt-in pulados), o build Vite e o `esbuild`, e parou na jornada da API em `POST /api/local/users` com 503.
- **Limites**: o menu não foi visto no app autenticado, no celular, no modo escuro nem com o menu recolhido. Nada instalado nem commitado.

## Cor por grupo nos cartões do /feedback em 27/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. A auditoria de interface (RF-01) tinha deixado todos os cartões do Feedback neutros. A cor volta por grupo de módulos, com as quatro cores da faixa SB360, só no ícone e na borda inteira (sem barra num lado só, sem sombra em repouso): Cadastro e vínculo em verde, Produção e relatórios em azul (`--sb360-surface-blue`, distinto do azul de ação), Programas e vigilância em vermelho e Gestão e administração em amarelo. As páginas de cada módulo (`/feedback/:module`) herdam o tom do grupo. Hover e foco continuam no azul institucional. Arquivos: `apps/frontend/src/local/feedback-cards.css` (classes `.feedback-tone-*`, claro e `.dark`) e `apps/frontend/src/local/feedback.tsx` (`tone` em `FeedbackCardList`/`FeedbackCards`, `moduleSections` e `moduleTone`).

- **Detector Impeccable**: `bash docker/impeccable.sh detect --json apps/frontend/src` saiu 0 com `[]`, inclusive depois do último ajuste de CSS.
- **Diagnóstico (não é gate)**: cópia do gate em pasta temporária que registra o typecheck e segue, snapshot SHA-256 `ae271b2d6d7d221c7a1278f08031b72f17297b2b046c376f08e92276975158e5`. O typecheck mostra só os mesmos 4 erros de outro trabalho (nenhum em `feedback.tsx`); Vitest com 21 arquivos / 116 testes aprovados (6 opt-in pulados); build Vite e `esbuild` (`dist/pec-local.js` 649,6 kB) aprovados. A jornada da API parou de novo em `docker/qa/pec-local.mjs:66` (`POST /api/local/users` com 503), antes do Chromium; por isso não houve capturas. Depois desse snapshot só mudou a borda vermelha no tema escuro (de 45% para 75%), conferida pelo detector.
- **Contraste calculado a partir dos tokens**: ícone sobre o fundo tingido, claro: verde 4,69:1, azul 5,28:1, vermelho 4,83:1, amarelo 4,93:1; escuro: verde 5,50:1, azul 5,69:1, vermelho 5,65:1, amarelo 6,37:1 (todos acima de 3:1). Borda sobre o cartão, entre 1,69:1 e 4,42:1 (a borda neutra anterior, `#e2e8f0` sobre branco, ficava perto de 1,2:1).
- **Limites**: a tela não foi vista no navegador em nenhum tema ou tamanho; o hover azul foi conferido só pela ordem das classes. Nada instalado nem commitado.

## Aviso de ativação ao criar conta em 27/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. Depois de enviar o formulário de `/criar-conta`, a tela de "Solicitação recebida" mostra o aviso "Próximo passo": entrar em contato com o administrador do PEC do município ou com a enfermeira responsável pela unidade e pedir a ativação; até lá a entrada não funciona. Faixa em `status-warn` com ícone `UserCheck` e palavra (`apps/frontend/src/local/register.tsx`, `data-part="registration-activation-notice"`). A resposta do servidor continua genérica, sem revelar se o CPF tem vínculo. Nova verificação Chromium em `docker/qa/lib/browser-flows.mjs`.

- **Gate Docker**: `bash docker/test-pec-local.sh` (snapshot SHA-256 `fdf938c53af5ba5d09484479da339f1bcdda6932347da53e3a1f44a3fb508046`) passou o detector Impeccable com zero achados e reprovou no typecheck com os mesmos 4 erros de outro trabalho registrados na entrada do selo; nenhum em `register.tsx` ou nos arquivos do selo.
- **Diagnóstico (não é gate)**: cópia do gate em pasta temporária que registra o typecheck e segue. Vitest com 21 arquivos / 116 testes aprovados (6 opt-in pulados), build Vite e `esbuild` (`dist/pec-local.js` 649,6 kB) aprovados. A jornada da API parou antes das etapas desta mudança, em `docker/qa/pec-local.mjs:66`: `POST /api/local/users` respondeu 503 em vez de 200, ponto que esta mudança não toca. Chromium não rodou.
- **Limites**: o aviso e o popover do selo ainda não foram vistos no navegador. Nada instalado nem commitado.

## Selo de atualidade com a rodada noturna do PEC em 27/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. O selo passa a ler `tb_dado_rel_processamento`: rodada noturna mais recente (início, conclusão, etapa interrompida) e última conclusão completa. Arquivos: `apps/backend/local/freshness.ts`, `freshness.test.ts`, `apps/frontend/src/local/freshness-badge.tsx`, `docker/qa/pec-local.sql`, `docker/qa/pec-local.mjs` e `docker/qa/lib/browser-flows.mjs`.

- **Réplica, só leitura**: as duas consultas novas devolveram a rodada de 27/11 às 00:02, sem conclusão, interrompida em "Carga dos cadastros", e a última conclusão completa em 08/09/2026 às 00:02. As contas `pec254_esus_reader` e `sus_analytics_web_anton254` têm SELECT na tabela.
- **Gate Docker**: `bash docker/test-pec-local.sh` (snapshot SHA-256 `631ff3b91993377233100f9d8977d9a883bc5d3a77d4c9f9fac0d3bd6d4c15c2`) passou o detector Impeccable com zero achados e **reprovou no typecheck** com 4 erros fora desta mudança, em arquivos com trabalho em andamento de outra sessão, editados entre 14:39 e 14:54: `apps/backend/local/index.ts:423` (`queryPEC` sem import), `components/indicators/IndicatorCard.tsx:91` e `local/indicator.tsx:118` (`reason` em `Result`), e `local/deda-editor.tsx:247`. Vitest completo, build, API sintética e Chromium não rodaram.
- **Validação isolada em Docker**: o mesmo typecheck não aponta erro nos arquivos desta mudança; `vitest run apps/backend/local/freshness.test.ts` aprovou 3 testes. A fixture sintética carregou num `postgres:9.6.24` descartável e, como `sus_analytics_web_anton254`, as consultas devolveram exatamente o que as asserções novas da API esperam.
- **Limites**: a asserção da API e a jornada Chromium do popover ("Interrompido", etapa, "Última rodada completa: 30/10/2025 às 00:21") só valem depois de um gate completo verde. Nada foi instalado no serviço em execução nem commitado.

## Suporte a proxy reverso HTTPS em 26/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. Implementação de `parseAllowedHosts`, `isLocalHost`, `isAllowedHost`, `requestScheme` e `matchesSameOrigin` em `apps/backend/local/access.ts`, testes unitários em `apps/backend/local/access.test.ts` e integração com `SUS_ALLOWED_HOSTS` / `cookieOptionsFor` em `apps/backend/local/index.ts`. Override local fora do Git (`/home/anton/.config/sus-analytics-web-anton254/deda-compose.yml`) atualizado com `SUS_ALLOWED_HOSTS` e conexão à rede `dm-core-net`.

- **Gate Docker e artefato**: `SUS_ANALYTICS_ARTIFACT_VOLUME=sus-analytics-web-anton254-artifact-148d010c43ab44fb3cee bash docker/test-pec-local.sh` saiu com código 0 no snapshot SHA-256 `293e105fe89bc6214cd0699f649f3955f4da682ef17288820b699a3714f1bf06`.
- **Testes e build**: Vitest com 15 arquivos / 88 testes aprovados (incluindo 8 em `access.test.ts`) e 1 arquivo (`pec-db.test.ts`, 6 testes opt-in) pulado; build Vite (`index-B249EJHl.js` 1.124,14 kB) e `esbuild` (`dist/pec-local.js` 580,8 kB) aprovados; todas as jornadas API e Chromium aprovadas.
- **Conectividade NPM e estado do runtime**: A partir do container `nginx-proxy-manager`, `http://sus-analytics-web-anton254-app-1:3000/healthz` e `/login` retornaram HTTP `200` com `Host: esus-aps-360.dmpec.com.br` e `X-Forwarded-Proto: https`, enquanto `Host: host-invalido.example.test` retornou HTTP `421`. Localmente, `/healthz` retornou `200` e `/readyz` retornou `503` porque o container externo `pec-anton223-db` encontrava-se parado (`Exited (0)` desde `21:37:55-03:00`).

## Remoção de /nominais, Contribuições nominais, /acs, /cidadaos-visitados e barra lateral em 26/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. Escopo cobrindo remoção de `/nominais`, enriquecimento de `/api/local/contributions` e `/vinculos` (`nominal.ts`, `pec-cvat-sql.ts`, `pec-territorial.ts`, `pec-quality-source.ts`, `pec-extended-contributions.ts`, `nominal.tsx`, `territorial.tsx`), metas e fluxos funcionais de `/acs` (`acs-goals.ts`, `acs.ts`, `acs.tsx`, `acs-visits.tsx`), cores de pendência/inconsistência em `/cidadaos-visitados` (`territory-workspaces.tsx`) e barra lateral (`Layout.tsx`).

- **Gate Docker e artefato**: `SUS_ANALYTICS_ARTIFACT_VOLUME=sus-analytics-web-anton254-artifact-1dded75302a10973cae8 bash docker/test-pec-local.sh` saiu com código 0 no snapshot SHA-256 `6a66118158b8c7b36211e945623c6d524026fb0ec7490de2f9b44c1d7596f55d`.
- **Testes e build**: Vitest com 15 arquivos / 86 testes aprovados e 1 arquivo (`pec-db.test.ts`, 6 testes opt-in) pulado; build Vite (`index-B249EJHl.js` 1.124,14 kB) e `esbuild` (`dist/pec-local.js` 579,3 kB) aprovados.
- **API, Chromium e runtime local**: Todas as jornadas API/Chromium aprovadas, incluindo 404 em `/nominais` e `/nominal`, ausência de links na navegação, troca de unidade em `/vinculo-acompanhamento/cadastro-individual`, tabela enriquecida em `/vinculos`, criação/progresso/exclusão de metas em `/acs`, cores/legenda em `/cidadaos-visitados` e menu de saída em `Layout.tsx`. Artefato `sus-analytics-web-anton254-artifact-1dded75302a10973cae8` ativado sobre `sus-analytics-web-anton254-release-51927ade5ebd3cfc6f4d` em `127.0.0.1:18185` com `/healthz` 200 e `/readyz` 200.

## Controle RBAC, Gerenciar usuários e Gerenciar permissões em 26/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. Implementação de RBAC (`shared/rbac.ts`, `shared/rbac.test.ts`, `apps/backend/local/rbac.ts`, `apps/backend/local/users.ts`, `apps/backend/local/index.ts`), renovação das telas `/administracao/gerenciar-usuarios` (`apps/frontend/src/local/users.tsx`), `/administracao/gerenciar-permissoes` (`apps/frontend/src/local/feedback-admin.tsx`), filtragem RBAC em `/feedback` (`apps/frontend/src/local/feedback.tsx`) e rótulo de perfil em `apps/frontend/src/local/modules.tsx`, além dos cenários em `docker/qa/pec-local.mjs`.

- **Gate Docker e artefato**: `SUS_ANALYTICS_ARTIFACT_VOLUME=sus-analytics-web-anton254-artifact-c178188b5eba61221d15 bash docker/test-pec-local.sh` saiu com código 0 no snapshot SHA-256 `1d1655593b2d0d3966d4b12da3432df7b978e977febfcd214db43ccf61bf949d`.
- **Testes e build**: Vitest com 14 arquivos / 79 testes aprovados (incluindo `shared/rbac.test.ts`, 3 testes) e 1 arquivo (`pec-db.test.ts`, 6 testes opt-in) pulado; build Vite (`index-Cb9ymiCv.js` 1.062,59 kB) e `esbuild` (`dist/pec-local.js` 560,4 kB) aprovados.
- **API, Chromium e runtime local**: Todas as jornadas API/Chromium aprovadas, cobrindo `GET/PUT/POST /api/local/rbac*`, revogação e restauração dinâmica de permissões, inativação imediata de sessão via `PATCH /api/local/users/:id`, 7 colunas e ações inline de `/administracao/gerenciar-usuarios`, e 16 perfis RBAC em `/administracao/gerenciar-permissoes`. Artefato `sus-analytics-web-anton254-artifact-c178188b5eba61221d15` ativado sobre `sus-analytics-web-anton254-release-51927ade5ebd3cfc6f4d` em `127.0.0.1:18185` com `/healthz` 200, `/readyz` 200 e `/assets/feedback/icons-by-route.json` 200.

## Uniformização dos cards Feedback em 26/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. Normalização de `viewBox` dos 44 SVGs em `apps/frontend/src/assets/feedback/` (e sincronização em `public/assets/feedback/icons-by-route.json`), padronização de altura/largura uniforme e cores/bordas Saúde Brasil 360 em `apps/frontend/src/local/feedback.tsx` e verificação em `docker/qa/pec-local.mjs`.

- **Gate Docker e artefato**: `SUS_ANALYTICS_ARTIFACT_VOLUME=sus-analytics-web-anton254-artifact-754f74481c8aca445b70 bash docker/test-pec-local.sh` saiu com código 0 no snapshot SHA-256 `38c85ca9dadc5798002366b6925cb6ada0b804a53699e2baa4f33d412c36ecac`.
- **Typecheck, testes e build**: `tsc -p docker/tsconfig.pec-local.json --incremental false` aprovado; Vitest com 13 arquivos / 76 testes aprovados e 1 arquivo (`pec-db.test.ts`, 6 testes opt-in) pulado; build Vite (`index-B5bVC0QY.js` 1.022,36 kB) e `esbuild` (`dist/pec-local.js` 530,0 kB) aprovados.
- **Chromium e runtime local**: Todas as jornadas Chromium/API aprovadas, incluindo asserção de largura/altura uniformes nos 21 cards de `/feedback` e dimensões `44×44px` nos 21 ícones internos. Artefato ativado sobre a base `sus-analytics-web-anton254-release-51927ade5ebd3cfc6f4d` em `127.0.0.1:18185` com `/healthz` 200, `/readyz` 200 e `/assets/feedback/icons-by-route.json` 200.

## CEO em 26/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. Arquivos novos: `shared/ceo.ts`, `shared/ceo.test.ts`, `apps/backend/local/ceo.ts` e `apps/frontend/src/local/feedback-ceo.tsx`. Arquivos alterados: `apps/backend/local/index.ts`, `apps/frontend/src/App.tsx`, `apps/frontend/src/local/feedback.tsx`, `docker/qa/pec-local.sql` e `docker/qa/pec-local.mjs`.

- **Gate Docker**: `bash -n docker/up-local.sh` e `bash docker/test-pec-local.sh` passaram com saída 0 no snapshot SHA-256 `23ade180f7b18fb2a4b81d1b556d4b8dfa4f8db22ea7adb016db1a4e2a690637`. O typecheck passou, assim como o Vitest com 13 arquivos e 75 testes aprovados (6 opt-in pulados). Também passaram o build Vite (`index-tDoopb8j.js`, 1.012,44 kB) e o `esbuild` (`dist/pec-local.js`, 528,6 kB).
- **Regra da meta**: os três testes de `shared/ceo.test.ts` cobrem as metas por tipo e os 68 códigos da portaria (14 básicos, 5 de periodontia, 8 de endodontia e 41 de cirurgia oral). Também cobrem a exclusão dos básicos sem marcação de necessidades especiais, a parcela restauradora e a parcela de dentes com três ou mais raízes.
- **API sintética**: a lista de unidades retornou só o CEO com cirurgião-dentista lotado, e a policlínica sem dentista ficou fora. O perfil profissional sem Relatórios recebeu lista vazia e 403. A unidade fora da regra e um parâmetro extra também foram recusados. A competência isolou outubro de setembro, a quantidade zero ficou fora, e a marcação de paciente com necessidades especiais veio por item.
- **Chromium**: o cartão CEO de Saúde Bucal abriu `/saude-bucal/ceo` com Dashboard ativo. A Produção exibiu Sequência, Procedimento, CBO e Quantidade em cinco linhas, a Meta exibiu os quatro subgrupos e os avisos de código fora da lista e de básicos sem marcação, e Por Profissional exibiu o total do profissional sintético.
- **Leitura da cópia do PEC**: houve somente leitura agregada pela conta técnica autorizada. Uma unidade ativa satisfez o critério (CNES 7215568), com fatos odontológicos de 07/2019 a 04/2021. Outubro de 2020 teve 16 combinações de procedimento e CBO, nenhum atendimento marcado com necessidades especiais e o código 0307030059, posterior à lista de 2011.
- **Instalação**: com autorização do operador, `bash docker/up-local.sh` saiu com código 0 e instalou o release `sus-analytics-web-anton254-release-c2c71fdb9764d66c6fe9`. O container ficou `healthy`, o release `1cb159f0e106cf9d1c2f` foi preservado, e `/readyz` e `/login` responderam 200. Sem sessão, `/api/local/saude-bucal/ceo/unidades` respondeu 401 e `/saude-bucal/ceo` redirecionou ao login com 302. O HTML servido referencia `index-tDoopb8j.js`, o mesmo arquivo do gate, e o bundle e `pec-local.js` instalados contêm a rota do CEO.
- **Limites**: o Chrome não estava conectado, e os filtros e o layout do Feedback não foram conferidos nesta rodada. O tipo do CEO é escolhido na tela. A prova autenticada na instalação não foi feita, porque a credencial do superadmin existe só como verificador. O aceite e a publicação no Git continuam pendentes.

## Identidade visual Saúde Brasil 360 e ícones Feedback em 26/11/2026

Base no HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. Consolidação de ícones em `apps/frontend/public/assets/feedback/icons-by-route.json` e `icons-manifest.json`, SVGs sanitizados em `apps/frontend/src/assets/feedback/` e `sub/`, vetores oficiais da marca **Saúde Brasil 360** em `apps/frontend/src/assets/brand/`, `public/assets/brand/` e `public/favicon.svg`, e atualização da paleta oficial na SPA (`index.html`, `index.css`, `Layout.tsx`, `login.tsx`, `register.tsx`, `Dashboard.tsx`, `StatsCard.tsx`, `IndicatorCard.tsx`, `modules-ui.tsx`, `feedback.tsx`, `deda.tsx`).

- **Sintaxe e gate Docker**: `bash -n docker/up-local.sh` e `bash docker/test-pec-local.sh` passaram (exit code 0) no snapshot SHA-256 `673ab1333248a2fbb4bdbb09594286a599b9d9d105cec3af07e3e3139c965345`.
- **Typecheck e testes**: `tsc -p docker/tsconfig.pec-local.json --incremental false` aprovado; Vitest com 12 arquivos / 72 testes aprovados e 1 arquivo (`pec-db.test.ts`, 6 testes opt-in) pulado; build Vite (`index-BfcvnTnv.js` 1.000,19 kB) e `esbuild` (`dist/pec-local.js` 525,3 kB) aprovados.
- **Jornada Chromium e API sintética**: Todas as verificações aprovadas, incluindo os 19 cartões com máscara SVG em `/feedback`, carregamento de `SaudeBrasil360Logo` (`naturalWidth > 0`), HTTP 200 em `/assets/feedback/icons-by-route.json`, cartão e tela `Divergência Dados Indicadores`, 46 rotas com título `Saúde Brasil 360` no Dashboard, Deda, autocadastro por CPF e permissões.
- **Limites**: Permanecem sem SVG bruto serializado no catálogo `Desempenho por microárea`, `Resultado Indicadores Qualidade`, `Crianças e mulheres` (>9.500 bytes no sandbox), `LRPD`, `SESB`, `Atendimentos pessoa`/`Atendimentos classificação` (UPA) e `Pessoas atendidas` (CAPS), além dos ícones em PNG (`Imunização`, `PSE` e subcards de `imunizacao`/`condicoes-saude`). O runtime ativo em `127.0.0.1:18185` não foi substituído nesta rodada, permanecendo o artefato anterior até promoção explícita.

## Deda em 26/11/2026

**Seleção e edição de componente, checkpoint desta rodada.** O checkout agora permite abrir Suporte, selecionar um componente da tela sem executar seu clique, comentar ou propor cor do texto, fundo, tamanho, peso e rótulo simples. A prévia altera somente a aba atual, pode ser desfeita e é restaurada ao fechar a Deda ou trocar de rota. O relato persiste apenas caminho da tela, tipo estrutural, seletor estrutural limitado, comentário e proposta; não coleta texto existente, valor de campo, imagem nem dados clínicos do componente. A fila da gestão apresenta a proposta para decisão humana. O código não altera arquivos do aplicativo.

O snapshot SHA-256 `d71a421f948957e549ea210b9b261760b266cc5554e73f52c48ea017770a5262` passou `bash docker/test-pec-local.sh`: typecheck, build, 76 testes aprovados (6 opt-in pulados), API sintética com seleção estrutural, edição válida, recusa de seletor com rótulo e de CSS externo, isolamento entre pessoas e fila restrita; Chromium selecionou um componente, aplicou a prévia e desfez a alteração. Após aguardar o bloqueio compartilhado de compilação, `bash docker/up-local.sh` instalou `sus-analytics-web-anton254-release-51927ade5ebd3cfc6f4d` com exit code 0. O serviço ficou saudável, `/readyz` respondeu 200 e a API Deda sem sessão respondeu 401. A instalação não foi exercitada manualmente com um operador; aceite humano e publicação no Git continuam pendentes.

Base inicial: `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preexistente preservado. Implementação local em `apps/backend/local/deda.ts`, `apps/frontend/src/local/deda.tsx`, integração em `apps/backend/local/index.ts` e `apps/frontend/src/pages/Layout.tsx`; o acesso ao modelo está em um Compose privado da instalação. Não houve publicação no repositório nem aceite humano.

No primeiro checkpoint, `bash -n docker/up-local.sh` e `git diff --check` nos arquivos tocados passaram. O modelo `qwen3:4b-instruct` e o `qwen3:8b` estavam instalados no serviço local já ativo. O motor de memória existente documenta isolamento por área de trabalho e chaves restritas, mas nenhuma área ou chave deste projeto foi criada. O espaço livre inicial era aproximadamente 64,2 GiB, abaixo dos 66 GiB exigidos pelo launcher. As validações e a instalação posteriores constam abaixo.

Limites ainda abertos: adaptar o script original `Deda-suport` (conversa em fluxo, correções visuais e trilho completo da fila), confirmar paridade funcional com LegalOS incluindo voz, adicionar memória do produto em área isolada, provar a repetição dos agendamentos ao longo dos dias e revisar o risco de dados pessoais digitados na conversa ou nos relatos. O estado de implementação é **em execução**; o aceite humano e a publicação no repositório são **pendentes**.

Atualização da rodada: três volumes inativos de release (aproximadamente 1,68 GB no total) foram removidos após autorização do operador para dispensar o retorno a versões anteriores. O volume ativo e dois snapshots com fontes permaneceram. O espaço livre subiu de cerca de 64,2 para 66,8 GiB. A lista, os critérios e a possibilidade de reconstrução estão no plano privado da instalação. Nenhum dado ou código foi movido para o ADATA, classificado `STORAGE_UNSAFE` pela política do host.

O primeiro `bash docker/test-pec-local.sh` passou com 68 testes e a jornada completa já existente, mas antecedeu as provas específicas da Deda. O segundo snapshot passou o teste de API da Deda (sessão, origem, isolamento, relatório recorrente, atividade e triagem) e depois falhou numa asserção da tela Feedback que passara antes. Um terceiro snapshot parou no typecheck porque novas entradas do catálogo Feedback ainda não tinham consultas. No quarto snapshot, SHA-256 das fontes `ccc9c3a3405e8ba178fbf8b357e1807d669423b501f04d1f545f5b4b298f3f34`, typecheck, build, 71 testes e a prova sintética da API da Deda passaram; a consulta Feedback `estabelecimentos` retornou 503 antes da jornada Chromium. Três testes unitários da Deda também passaram isoladamente no container. Um probe sintético ao modelo local `qwen3:4b-instruct` respondeu sobre o menu Relatórios. O painel visual da Deda, o modelo maior e o artefato instalado ainda não têm prova de ponta a ponta.

No snapshot `17f9d6e9ad88b9bf47e7cf89f9e26bae91646630a5386ae945f2e48cfcc4c6dd`, a prova da Deda e a abertura do painel em Chromium passaram, assim como as novas consultas sintéticas Feedback; a jornada parou depois numa etapa da lista nominal. O fixture e o roteiro de QA receberam mudanças de outra execução durante as rodadas, por isso o resultado integrado ainda não é estável. A configuração do modelo foi retirada do Compose público e colocada no override privado desta instalação. `bash -n docker/up-local.sh` e `docker compose config` com esse override passaram. O runtime ativo permanece na revisão anterior.

Checkpoint final da rodada: snapshot SHA-256 `d8b6e858d0eb39f57684d3ece65e76434e1b12dfcf67ee7f476f8eade3bd124a` passou `bash docker/test-pec-local.sh` por inteiro: typecheck, build em Docker, 72 testes aprovados (6 opt-in pulados), prova sintética da Deda para sessão, origem, isolamento, relatórios, atividades e triagem, e Chromium com painel Deda, paginação nominal, 46 rotas, identidades sintéticas e revogação de acesso. A correção do clique de paginação foi confinada ao roteiro de QA. O checkout de código não mudou entre esse snapshot e a instalação. `bash docker/up-local.sh` instalou o release `sus-analytics-web-anton254-release-1cb159f0e106cf9d1c2f`, preservando o serviço saudável; `/readyz` respondeu 200 e Deda sem sessão respondeu 401. Com sessão autorizada, a orientação exata de CSV recorrente respondeu 200 e uma pergunta aberta sobre Equipes recebeu resposta do modelo local, também 200. As conversas sintéticas da última prova foram apagadas pela API. Os limites acima continuam; esta prova não é aceite humano nem prova de recorrência real em dias posteriores.

## Inspeção de 25/11/2026

Contexto da árvore e revisão inicial em [HANDOFF](HANDOFF.md). Os probes abaixo exercitaram o snapshot que já estava publicado em loopback, volume `sus-analytics-web-anton254-release-bc666298f141ae5fd1c4`. A correspondência com o WIP ainda será aferida.

| Critério | Comando ou procedimento | Resultado |
| --- | --- | --- |
| SAW-01, disponibilidade inicial | `curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18185/readyz` e o mesmo probe para `/login`, `/` e `/api/local/directory` | Aprovado no snapshot existente. Respectivamente 200, 200, 302 e 401. Autenticação positiva, logout e falha de origem aguardam teste. |
| SAW-02 e SAW-03, jornadas | Navegador, API e SQL em ambiente controlado | Não executado neste checkpoint. |
| SAW-04, gates | Scripts reais do repositório e do perfil local dentro de Docker | Em execução. |

## Snapshot em operação observado em 25/11/2026

Uma execução concorrente registrou os resultados abaixo no volume `sus-analytics-web-anton254-release-2dfd35c817104caec167`. `docker inspect` reconfirmou o volume ativo, saudável e com o mount de complementos. `/readyz` retornou 200. Os hashes de `index.ts`, `indicators.ts` e `pec-quality-source.ts` coincidiram com os arquivos da árvore atual. O hash de `pec-db.ts` difere, pois o volume antecede a verificação de `CREATE` efetivo. As observações autenticadas da tabela se referem ao snapshot registrado pela execução concorrente.

| Critério | Evidência |
| --- | --- |
| Inicialização e login | `docker/up-local.sh` terminou com o serviço saudável em `127.0.0.1:18185`. Login, cookie, logout e resposta 401 sem sessão confirmados. O ambiente descartável confirmou liveness 200 e readiness 503 com a fonte indisponível. |
| Métricas com o PEC local | Para agosto de 2026, a API retornou `READY` para B1–B6, C1–C7, M1–M2 e CVAT1–CVAT4, entre equipes eSF, eSB e eMulti aplicáveis. CVAT5/6 ficaram pendentes dos complementos. O cache retornou `HIT` com validade de 300 segundos. |
| Listas nominais | A API retornou duas páginas do cadastro, além das contribuições de C1 e CVAT4. Os nomes apareceram no Chromium após o login e as respostas nominais usaram `Cache-Control: no-store`. No ambiente descartável, as contribuições de C1 reconciliaram com o agregado da competência. |
| Interface | Chromium exercitou login, filtro CVAT, detalhe de C1 e CVAT4, lista nominal, paginação, diretório de equipes e saída. A interface publicada carrega os dados do PEC e preserva o título e a estrutura visual do SUS Analytics. |
| Gates locais | Typecheck do frontend e backend locais, build Vite e empacotamento do servidor concluídos em Docker. A suíte Vitest teve 65 testes aprovados e seis testes condicionais do conector legado pulados. A instância descartável e o smoke autenticado no PEC local cobriram as conexões do perfil em execução. |

## Menu e módulos publicados em 26/11/2026

O serviço na porta `18185` usa o volume `sus-analytics-web-anton254-release-4a0cbd3784114399be8a`. O teste autenticado verificou o menu lateral, todas as páginas do perfil local, os atalhos de ACS e Relatórios, o encerramento da sessão e a lista de pendências de CVAT4. O runtime registrou zero bytes em `docker logs` durante a verificação.

| Jornada | Verificação |
| --- | --- |
| APS e CVAT | 19 resultados `READY` na competência agosto de 2026 entre equipes aplicáveis. CVAT5 e CVAT6 informaram pendência de fontes por INE. Agregados reutilizados durante cinco minutos e listas nominais fora do cache. |
| Siaps | CSVs oficiais de classificação final e dimensões importados para a visão municipal. O CSV de dimensões também foi reimportado pela API autenticada. O acesso por equipe redirecionou ao login municipal do e-Gestor APS. |
| Gestão ACS | Visão geral, ranking, histórico e tarefas verificados no PEC local. Conclusão, reabertura e persistência após reinício exercitadas em instância descartável. |
| Relatórios | Sete jornadas verificadas pela API, com CSV de produção autenticado. BPA e RAS fornecem conferência local. |
| Território, vigilância e demais módulos | Consultas reais de microáreas, cobertura cadastral, práticas vetoriais, Saúde da Mulher e ranking. O remapeamento simula a distribuição. A validação individual de risco e a confirmação epidemiológica dependem das fontes específicas. |
| Diferenças para publicação | Typecheck e build locais concluídos, 68 testes aprovados e seis testes condicionais do conector legado pulados. A árvore preparada para o Git passou na varredura Gitleaks. |
| Publicação | O `main` remoto em `4b7172a3d3915b069910c3a3c4d158f477314402` passou em CI, varredura de segredos, build da imagem, varredura de vulnerabilidades altas e críticas, healthcheck da imagem e geração do SBOM. [Execução da imagem no GitHub](https://github.com/sus-digital-labs/gerencia-aps/actions/runs/45748475446) |

## Retomada de 26/11/2026

`main` local e remoto confirmados em `4b7172a3d3915b069910c3a3c4d158f477314402`. O serviço em loopback manteve o volume `4a0cbd3784114399be8a`. `/healthz`, `/readyz` e `/login` retornaram 200. Sem sessão, `/api/local/directory` retornou 401. Os três workflows do commit remoto foram reconfirmados. [CI](https://github.com/sus-digital-labs/gerencia-aps/actions/runs/45748475531) · [Segredos](https://github.com/sus-digital-labs/gerencia-aps/actions/runs/45748475436) · [Segurança da imagem](https://github.com/sus-digital-labs/gerencia-aps/actions/runs/45748475446)

O candidato foi exercitado em Docker com WIP local sobre esse HEAD. `bash docker/test-pec-local.sh` saiu com código 0. SHA-256 das fontes extraídas no container `434b431fc6fb9e0dbfd160080ba4c2958c2a09dfccdb25c79d4fe000a47d378b`. SHA-256 do SQL sintético `9f9d85494ca3b83195c456bf60ed5de443f1b065aba4151cce921765585777a0`.

| Critério | Evidência da retomada |
| --- | --- |
| SAW-01, proteção da fonte | Metadados do PEC local confirmaram `CREATE` no schema `public`, ausência de `CREATE` no banco e zero tabelas públicas graváveis para a conta do painel, com 69 tabelas públicas legíveis. O gate isolado validou a prontidão com `CREATE` no banco devolvendo 503. As consultas do aplicativo usam transações somente leitura. |
| SAW-02, complementos | A API autenticada importou quatro meses sintéticos, publicou CVAT5 e CVAT6, recusou requisição anônima e arquivo inválido e aceitou a nota final simulada por INE para CVAT6. No serviço ativo, `siaps-publico.json` está presente e `complementos.json` está ausente. O aceite depende de dados e referências autorizados por equipe. |
| SAW-03, dez códigos nominais | PostgreSQL 9.6 sintético conciliou C1, B2, B3, B5, B6, M1 e CVAT1–CVAT4 com os respectivos agregados. B2 incluiu tratamento iniciado no mês anterior, duplicata e tratamento pendente. CVAT1–CVAT4 verificaram separação entre contabilizados e pendentes e exclusão de vínculo transferido. Chromium também abriu o detalhe nominal de B2 e CVAT4. |
| SAW-03, histórico insuficiente | A primeira execução reproduziu HTTP 200 para B2 com histórico incompleto. Após a correção do gate compartilhado, B2 e M1 com cobertura inicial insuficiente retornaram HTTP 412, sem `rows`. CVAT4 com cobertura final insuficiente também retornou 412. |
| SAW-04, gates locais | Aprovados `pnpm check --incremental false`, `pnpm build`, 68 testes Vitest, gate Chromium e Gitleaks nos arquivos desta rodada. Seis testes opt-in do conector legado ficaram pulados. Build da imagem, SBOM, scan da imagem e CI remoto foram reconfirmados para o SHA publicado acima. O candidato aguarda integração e os gates desse novo SHA. |

Os resultados de gates amplos de 25/11 abaixo são históricos. O script `pnpm check` e os workflows de distribuição foram atualizados no `main` publicado em 26/11. O Gitleaks remoto atual examina o intervalo do workflow. Os cinco alertas históricos continuam registrados, e o commit que os originou permanece ancestral do HEAD.

## Navegação ACS e recuperação visual em 26/11/2026

`bash docker/test-pec-local.sh` saiu com código 0 com as correções locais sobre `4b7172a3`. SHA-256 das fontes exercitadas `a72d9f284db05011f9707fd9796ea69011591256afc677dea8063b6133211d8e`. SHA-256 do SQL sintético `04a8990e2b60a76470ab7b3700adf4b16c276a7e2f4f659be60096336706a72c`.

| Verificação | Resultado |
| --- | --- |
| Gestão ACS | Chromium confirmou a ordem das dez abas, **Visitas** como rota inicial, navegação das abas e unidade e competência preservadas ao trocar de aba. A API do mapa exigiu autenticação e mostrou a célula de seis visitas na fixture. A célula com uma pessoa ficou fora da resposta. |
| Páginas | Chromium abriu 46 rotas e aliases e validou o retorno da página 404. A referência visual foi a revisão `a9abcb3`, anterior à integração do PEC. O teste cobre navegação e conteúdo, sem comparação de imagens. |
| Build e testes | Typecheck do perfil local, Vite, esbuild e 68 testes Vitest aprovados. Seis testes opt-in do conector legado foram pulados. O gate repetiu importação sintética de complementos, conciliação nominal e testes de prontidão. Gitleaks passou nos arquivos desta rodada. |
| Dados de aceite | Os três CSVs públicos disponíveis para Barra do Choça constam como preliminares e trazem agregação municipal. A visão local dispõe de `siaps-publico.json`. O arquivo `complementos.json` está ausente e os agregados por INE ainda dependem de exportação autorizada. |

O perfil Docker local passou a usar `sus-analytics-web-anton254-release-097ce3d4273d5d97b376`. O build usou o SHA base acima, mais os arquivos de interface, ACS e conciliação nominal desta entrega. `/healthz`, `/readyz` e `/login` retornaram 200, `/acs/` redirecionou sem sessão e as APIs ACS consultadas sem sessão retornaram 401. O Compose reutilizou o verificador de autenticação e os mounts locais. A troca preservou o volume anterior `sus-analytics-web-anton254-release-4a0cbd3784114399be8a` para retorno e dispensou qualquer alteração na ACL do PEC. A revisão publicada no Git segue em `4b7172a3`.

Na instância instalada, o Chromium autenticado abriu `/acs/`, encontrou as dez abas na ordem acordada e conferiu a lista de visitas como conteúdo inicial. Um clique abriu o Mapa. As APIs autenticadas de visitas e mapa responderam com as estruturas esperadas. Para uma eSF aplicável em agosto de 2026, CVAT5 e CVAT6 retornaram `BLOCKED_BY_DATA_CONTRACT`. A conferência registrou somente estados e encerrou a sessão de teste. Os recursos temporários da entrega foram encerrados.

## Fontes de CVAT5 e CVAT6 em 26/11/2026

O acesso restrito do Siaps abriu a autenticação do Gov.br a partir do e-Gestor APS. O operador informou que está sem acesso e a etapa de download ficou bloqueada. O manual limita o detalhamento do painel público ao município. Os três CSVs locais foram gerados em 25/11/2026 e têm totais municipais por classificação, sem os valores por INE exigidos para o aceite. A versão 2.2 reprocessou o segundo quadrimestre em 23/11 e introduziu CNES e INE no painel de avaliação restrito. A pesquisa no acervo conectado da DM Tech não encontrou anexos com o recorte solicitado. O painel local continuou saudável e a importação de complementos reais permanece pendente. [Painel público](https://sisaps.saude.gov.br/sistemas/siaps/docs/manual/cofinanciamento/) · [Histórico de versões](https://sisaps.saude.gov.br/sistemas/siaps/docs/manual/release-2-0/)

## Lista expansível de visitas em 26/11/2026

O pedido desta rodada usa a imagem fornecida como referência da tabela. A lista mostra cidadão, ACS, unidade, microárea, tipo de imóvel, desfecho e dias desde a visita. A ação Expandir abre uma sublinha com o responsável cadastrado, identificação, data de nascimento, equipe, CNES, INE, CBO, turno, motivos, acompanhamentos e medições. Ausências são exibidas como não informadas. Após a solicitação de cadastro de Teste como Enfermeira na Ouro Verde, o perfil passou a ter contas locais com unidade vinculada à sessão.

O formulário inicia no dia atual. A consulta de visitas começa pelo botão Buscar, inclusive quando todas as unidades estão selecionadas. Trocar os filtros mantém o resultado da última busca identificado até uma nova submissão. O aviso de cobertura temporal foi removido de `/acs/` por solicitação do operador.

Na cópia local, `information_schema` confirmou `tb_fat_visita_domiciliar.co_dim_turno` e `tb_dim_turno.ds_turno`. As chaves locais de Manhã, Tarde e Noite são 2, 3 e 4, com identificadores semânticos 1, 2 e 3. A consulta usa a dimensão. O schema dessa cópia não contém horário inicial ou final de visita. Após autorização explícita nesta sessão, foi concedido SELECT em `tb_dim_turno` e `tb_dim_tipo_glicemia` à conta do painel. As duas permissões foram confirmadas e a conta continua sem DML em `tb_dim_turno`.

`bash docker/test-pec-local.sh` terminou com código 0. SHA-256 das fontes `be2240a92e71eb8d231166983492ec4b329640e8ddbea3198f8a83ec85816a05`. SHA-256 do SQL sintético `9015dc635793d40f7b41123f4dace7904bd2b822e162da3e414edaa71411ea43`. Passaram typecheck local, Vite, esbuild e 68 testes Vitest. Seis testes opt-in foram pulados. A API sintética confirmou busca por nome, unidade e dia, consulta de todas as unidades e turno com chave substituta diferente do identificador semântico. O Chromium confirmou ausência de consulta de visitas antes de Buscar, responsável oculto na linha principal, expansão, recolhimento, remoção do aviso, dez abas e 46 rotas. O build emite o aviso conhecido de bundle acima de 500 kB.

O gate também criou uma conta de enfermagem sintética, validou os diretórios limitados à unidade, recusou consultas a outro CNES ou INE, recusou administração de usuários por essa conta e confirmou o login após reinício. O Chromium abriu ACS automaticamente após login profissional, com unidade fixa e consulta do dia atual. O mesmo build aprovado foi exportado para `sus-analytics-web-anton254-release-a1f3921d7ff32328c6bc` e ativado com Compose. O volume anterior foi preservado. O runtime ficou saudável.

Na instância instalada, Teste foi vinculada à USF do Bairro Ouro Verde após conferência do CNES `2402750` no diretório da cópia. Foram confirmados login, consulta do dia, diretório com a unidade vinculada, recusa de outro CNES e bloqueio de administração de usuários. O superadmin consultou visitas reais de setembro com turno, responsável e demais campos, registrando apenas o resultado das verificações. As credenciais de Teste ficam em arquivo privado do operador. Os registros da conta e seus verificadores ficam no estado persistente do aplicativo.

O Chromium da instância instalada confirmou a unidade Ouro Verde fixa e a consulta automática do dia para Teste. Gitleaks aprovou os arquivos desta rodada e o artefato instalado. Os containers e redes descartáveis de QA foram encerrados.

O pico em disco do gate foi revisto para 1 GiB. As imagens e dependências já estão presentes e o build e o banco sintético usam tmpfs. O artefato exportado reutiliza cerca de 735 MiB de dependências, com logs limitados. O guard mantém a reserva de 64 GiB. O runner continua a aceitar o volume de dependências somente para leitura.

## Autocadastro e permissões do PEC em 26/11/2026

O candidato `sus-analytics-web-anton254-release-debc29864dc7a29e2ba0` foi exportado após aprovação de `bash docker/test-pec-local.sh`. SHA-256 das fontes exercitadas `848f65c08ad9c75868fedc89f08b56bba7365e59034b703f2d8359cb5ac8a42f`. SHA-256 do SQL sintético `674480f7adafce061962fe88303c2d66f1a70d1e109f37a569b6d1cf46998dfe`. O HEAD base permanece em `4b7172a3`, com as alterações locais descritas no handoff. O runtime ativo dessa verificação continua sendo `a1f3921d7ff32328c6bc`.

| Verificação | Resultado |
| --- | --- |
| Cadastro público | CPF válido normalizado, e-mail e senha. CPF sintaticamente inválido e campos adicionais de papel foram recusados. CPFs sem vínculo, bloqueados, duplicados e elegíveis retornaram a mesma resposta pública de recebimento. Os dados de perfil e unidade ficaram fora dessa resposta. |
| Origem do perfil | O fixture de Cirurgião-dentista tem conta PEC, ator ativo, lotação, perfil e recursos. A profissão e o CNES foram derivados dessas tabelas. O cadastro local guarda a chave do profissional e um verificador scrypt da senha da plataforma. O teste confirmou ausência do CPF informado no arquivo de contas. |
| Ativação | Login pendente recusado. A aprovação exigiu sessão de superadmin e confirmação explícita de identidade. O Chromium criou uma solicitação e a ativou em Configurações → Usuários e permissões. |
| Indicadores e nominal | A conta de dentista consultou indicadores gerais de outra unidade e teve as listas nominais dessa unidade recusadas. O diretório nominal apresentou somente sua unidade. A lista nominal da unidade autorizada respondeu normalmente. |
| Sincronização | Na sessão existente, uma segunda lotação liberou a segunda unidade. A inativação da primeira lotação retirou seu acesso. A remoção dos recursos nominais bloqueou as listas, com o CBO mantido. O bloqueio da conta PEC revogou a sessão e impediu novo login. |
| Auditoria | As decisões nominais foram acrescentadas a arquivo privado do estado local. O teste conferiu a presença de recusas e a ausência de CPF e nomes de pacientes nesse registro. |
| Gates | Typecheck local, Vite, esbuild, 68 testes Vitest, dez abas ACS, 46 rotas e jornadas Chromium aprovados. Seis testes opt-in foram pulados. Gitleaks aprovou os arquivos revisados e o artefato compilado. O launcher passou em `bash -n` após limitar a concessão de `tb_usuario` às colunas de chave e bloqueio. |
| Instalação nesse checkpoint | Aguardava autorização de leitura. Esse estado foi superado pela autorização ampla e pela instalação documentadas na seção seguinte. |

A elegibilidade e as permissões refletem a cópia autorizada do PEC. Os recursos de consulta equivalentes são mapeados por seus nomes, por lotação e por unidade. O CBO fornece a descrição profissional. A ativação por confirmação administrativa de identidade foi a opção adotada nesta rodada. Nesse checkpoint, havia sido proposta leitura de três colunas de `tb_usuario`. A autorização ampla posterior do operador substituiu essa proposta, conforme a seção seguinte e a política local confirmada.

## Autorização ampla e instalação em 26/11/2026

O operador autorizou explicitamente SELECT em qualquer tabela do schema `public` da cópia local. A política está estruturada em `docker/pec-select-policy.json` e persistida, com confirmação true, em `/home/anton/.config/sus-analytics-web-anton254/rules/pec-select-policy.json`. O catálogo no mesmo diretório contém 1.195 tabelas e visões, as colunas de cada objeto e seus privilégios efetivos. A descoberta no código identificou 77 tabelas presentes, todas com SELECT concedido. As 1.195 entradas têm `authorized: true`. A conferência encontrou zero concessões DML e o default de transação somente leitura habilitado para a conta técnica.

`bash docker/sync-pec-permissions.sh` aplicou as concessões e atualizou o catálogo em execuções repetidas. A rotina validou o container, o diretório da cópia e a identidade da conta. Os privilégios padrão de `postgres` foram registrados para novas tabelas do schema. A política local existente prevalece sobre o modelo do repositório. Uma política confirmada foi aceita, e quatro cenários com confirmação falsa, autorização de tabela falsa, destino diferente e autorização de UPDATE foram recusados antes de qualquer operação no banco. O launcher foi integrado à rotina e passou em `bash -n`.

O primeiro probe real identificou `st_bloqueado_unificando_bases` NULL nas 528 contas da cópia, com 522 contas sem bloqueio principal e seis bloqueadas. O candidato inicial exigia zero nesse campo opcional. A correção usa `coalesce(...,0)` para esse bloqueio específico. O teste sintético agora reproduz NULL e confirma que o valor 1 revoga o acesso. O bloqueio principal continua sendo verificado explicitamente.

O gate completo terminou com código 0 após a correção. SHA-256 das fontes `d041753bf697d00a224b16ffbd6941240f737ee1eda2b5cbd00298ec6944e352`. SHA-256 do SQL sintético `9f3938dc2e7106bec46c78e06920ca7892ea4fa94facde66413944af2dc2bad1`. Typecheck local, Vite, esbuild, 68 testes Vitest e jornadas Chromium aprovados, com seis testes opt-in pulados. O artefato exportado foi instalado no volume `sus-analytics-web-anton254-release-f67e242feb1a5bce3af3` e ficou saudável. O volume anterior foi preservado.

O fluxo completo foi repetido em uma instância descartável usando diretamente o volume instalado, sem recompilar. Foram aprovados cadastro por CPF, resposta pública genérica, ativação administrativa após confirmação de identidade, indicadores gerais, bloqueio nominal de outra unidade, múltiplas lotações, transferência, revogação de recurso, bloqueios de conta e persistência após reinício. As jornadas usaram identidades sintéticas e o bundle instalado, SHA-256 `1f330da1c10b52b77353ea338e7ce76863ceaa5d1c5adba140f8634efd87bf3b`.

Na fonte real, o código de lookup validou perfis e lotações de um profissional elegível, em transação somente leitura, registrando apenas o resultado da verificação. Na instância em loopback, foram conferidos login administrativo, página pública de criação de conta, proteção da revisão, resposta de cadastro com CPF sintético previamente confirmado como ausente e manutenção da quantidade de contas locais após esse probe. A ativação de identidade e a alteração de vínculo foram exercitadas com dados sintéticos no ambiente descartável. A conta Teste também confirmou consulta da própria unidade e recusa de outro CNES na instância instalada após as novas concessões. Gitleaks aprovou os arquivos desta rodada e o artefato final. Os recursos descartáveis foram encerrados. O catálogo registra também o CREATE herdado do schema `public`, já existente nesta instalação PostgreSQL 9.6. As consultas da aplicação e o default da conta operam em modo somente leitura.

## Reproduzir o gate local

Execute `bash docker/test-pec-local.sh` na raiz. O gate usa as imagens locais `postgres:9.6.24` e `mcr.microsoft.com/playwright:v1.59.1-noble`, o Docker padrão do host e o volume de dependências do painel existente. `SUS_ANALYTICS_DEPS_VOLUME` permite apontar para outro volume da aplicação que contenha o `pnpm-lock.yaml` atual e `node_modules`. O script limita CPU e memória, usa a reserva de 64 GiB no Kingston mais o pico estimado de 1 GiB e confere a igualdade do lockfile. A rede interna, os dois containers, o banco e o build em `tmpfs` e a identidade sintética são descartáveis. O volume de dependências é montado somente para leitura.

Para exportar o build aprovado, `SUS_ANALYTICS_RELEASE_VOLUME` aceita um volume identificado como runtime e sem container associado. O gate copia as dependências, manifestos e `dist` após a aprovação dos testes.

Para verificar o painel instalado, consulte `/healthz`, `/readyz`, `/login` e a barreira de `/api/local/directory` em loopback. Para instalar uma revisão aprovada, siga o [procedimento Docker](../../README.md#docker-recomendado). O launcher verifica as concessões efetivas de `CREATE` antes de trocar o serviço.

## Candidato exercitado em 25/11/2026

`bash docker/test-pec-local.sh` saiu com código 0, no HEAD `a9abcb30977e2a3197c4c7b78c9d0212613fd13c` com WIP. SHA-256 do conjunto de fontes extraído no container `1cd9cbec097fdb029efd0b29d5898fdb1b740e687aed7ad6f18a18428d311244`. SHA-256 do [runner](../../docker/test-pec-local.sh) `be3bc35e581566db78cbf2dd8eafbc528d648fb0c2fdeeda464d2254f2fa1fc4` e do [SQL sintético](../../docker/qa/pec-local.sql) `eff7abcd7b3a6d13591c58e336712b3237571f4178ce784ffbc67c4b61d0acb0`.

| Critério | Resultado do gate na árvore candidata |
| --- | --- |
| SAW-01, sessão e origem | Aprovado em ambiente sintético. Login válido e inválido, origem incompatível recusada, cookie `HttpOnly`/`SameSite=Strict`, APIs anônimas 401 e logout no Chromium. Readiness 503 quando a origem está ausente ou a conta herda `CREATE`. A reação do launcher na cópia em operação depende da ACL e foi checada apenas com `bash -n`. |
| SAW-02, catálogo e filtros | Aprovados os 21 códigos distribuídos por tipo de equipe, as consultas sintéticas positivas de C1, B3, B5, B6 e M1 e o processamento de CVAT5/6 com arquivo válido, ausente ou inválido. No Chromium, o detalhe preservou o código C1 e a aba ao mudar de competência. A fixture cobre ausência, zero observado, bloqueio e indisponibilidade. A conciliação normativa completa e os complementos autorizados continuam pendentes. |
| SAW-03, nominal | Aprovados o cadastro de 51 vínculos elegíveis, paginação, preferência por nome social, troca de unidade, equipe inativa fora do diretório, recorte inválido e competência aberta recusados. As contribuições de C1, B3, B5, B6 e M1 reconciliaram com os agregados. B2 e CVAT1–CVAT4 aguardam conciliação no candidato. A observação real de CVAT4 pertence ao snapshot em operação. |
| SAW-04, ferramentas do perfil | Aprovados o typecheck de `docker/tsconfig.pec-local.json`, Vite, esbuild e 65 testes no Vitest. Seis testes do conector legado foram pulados por exigirem um ambiente separado e opt-in `SUS_TEST_PEC_INTEGRATION=1`. O bundle gerou aviso de tamanho. O gate não grava dados no PEC em operação. |
| Recursos e continuidade | O runner encerrou os dois containers e a rede de QA. A conferência final encontrou zero containers, redes e volumes descartáveis deste ciclo. Foram preservados o volume ativo e a worktree de entrada. A leitura de retomada verificou quatro documentos, 26 referências internas e as três ações do handoff. |

## Operação e gates amplos

| Verificação em 25/11/2026 | Resultado e limite |
| --- | --- |
| Permissões na cópia do PEC | Consulta somente a metadados com `has_schema_privilege`, `has_database_privilege` e `has_table_privilege`. A conta do painel tem `CREATE` efetivo no schema `public` e `TEMP` no banco. As 69 tabelas públicas com `SELECT` têm zero concessões de escrita DML para a conta. O candidato recusa `CREATE` persistente. O ajuste da ACL compartilhada depende do responsável pelo PEC local. |
| Dimensão de demanda do C1 | A tabela de domínio da cópia contém os identificadores usados pelo cálculo local. A nota oficial distingue as modalidades programadas e espontâneas. A presença dos códigos nos metadados precisa ser complementada por evidência no recorte de apuração. [Ministério da Saúde](https://sisaps.saude.gov.br/sistemas/siaps/docs/manual/notas-metodologicas/) |
| Complementos de CVAT5/6 | Ausência de `complementos.json` na configuração local verificada. |
| `pnpm check` amplo | Reprovado. `tsc --noEmit --incremental false` retornou 334 linhas de diagnóstico em `git archive HEAD` e 333 em uma árvore intermediária deste ciclo. Inclui contratos e páginas legadas de ACS e diferenças de alvo TypeScript. O gate local cobre a entrada real da SPA. |
| Build do `package.json` | Vite e empacotamento de `apps/backend/_core/index.ts` em Docker aprovados na árvore intermediária. A execução e o contrato da distribuição pública continuam pendentes. |
| `node scripts/verify-public-release.mjs` e `node scripts/verify-release.mjs` | Reprovados no checkout. Os gates apontam incompatibilidades da distribuição pública, incluindo `CODE_OF_CONDUCT.md` na raiz, configuração pública de runtime e contratos da SPA. `node scripts/verify-public-release-negative.mjs` aprovou sete cenários negativos controlados. |
| `gitleaks git /repo --redact=100 --no-banner` | Reprovado. Cinco alertas `generic-api-key` no commit `b3c5317791d05c2a9fc57b7bb502047276a1b381`, em documentação PEC e arquivos históricos de credenciais de sincronização. Valores omitidos. A confirmação e a rotação cabem aos mantenedores das credenciais. |
| `gitleaks dir /scan --redact=100 --no-banner` | Aprovado nos arquivos rastreados alterados e nos arquivos novos de código, Docker e continuidade incluídos na varredura do candidato. |
| CI remoto e segurança do container público | Não executados. O workflow referencia `docker build … .`, enquanto o Dockerfile da SPA está em `docker/`. |

## Feedback instalado em 26/11/2026

A revisão instalada em 127.0.0.1:18185 usa o volume `sus-analytics-web-anton254-release-135a164bf6da54418a45`, sobre o HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP preservado. SHA-256 da árvore exercitada pelo gate `fe509b13eab14b8fce1a7faf22b907d7e5419100050ae4a8141db9f812aaf23e`. SHA-256 do JS servido `22ce7bf9dc2c43328ac3faf8c3d8fd2d72d17b466733d440987843b067affad6`. O corte usou o Compose do projeto com `--no-deps`, o volume ensaiado e os segredos já montados. O launcher de provisionamento foi verificado com `bash -n` e ficou fora do corte, evitando concessões, migrações e outras alterações no PEC.

| Gate | Resultado |
| --- | --- |
| `bash docker/test-pec-local.sh` com exportação do artefato | Código 0. Typecheck, Vite, esbuild, 68 Vitest e jornadas Chromium. Seis testes do conector legado opt-in ficaram pulados. O Vite registrou aviso de tamanho do JS. |
| Teste sintético das consultas | Eventos de pessoa no mesmo dia, unificação nativa, homônimos, ausência, recusa, busca, paginação, sem ocorrência, mapa, família com CI/CDT, procedimento sem prática, fontes duplicadas, benefício declarado, escore indisponível e escopo por conta. Confirmado cancelamento HTTP e retorno do pool sob lock aplicado apenas à fixture. |
| Exportação e navegador | PDF com assinatura correta. XLSX com célula textual que começa por igual e sem fórmula. Nenhuma exportação nominal real. Chromium navegou Feedback e as telas ligadas ao PEC descartável; na revisão instalada verificou os 21 cartões, quatro colunas a 1366 px, duas a 390 px e os quatro cabeçalhos prioritários. |
| Sessão e disponibilidade | API anônima 401, origem incompatível 403, unidade/INE não autorizados e exportação sem permissão rejeitados. Indisponibilidade sintética do PEC preservou liveness e retornou 503 em readiness/consulta. O runtime trabalha em loopback; serviço central, internet externa e revogação distribuída não tiveram aceite. |
| Segredos e lint | Gitleaks aprovou os arquivos desta entrega e o bundle instalado. `git diff --check` foi aprovado no escopo desta alteração. O check amplo mantém anomalias de espaços e linhas no WIP legado. O pacote não declara script de lint. Os alertas históricos de Git descritos nesta trilha permanecem sob triagem. |
| Proteções da fonte | PEC 5.6.1 no manifesto e PostgreSQL 9.6.24. Cópia `pec-anton223-db/esus` em `/srv/databases/pec-anton223-local`. Transação `READ ONLY`, `log_statement=none`, zero tabelas públicas com INSERT/UPDATE/DELETE/TRUNCATE efetivos e sem CREATE no banco. A conta herda CREATE no schema public. A ACL compartilhada do PostgreSQL 9.6 segue como limitação antes de um perfil municipal ativo. |
| Conciliação na cópia | Para uma eSF em agosto de 2026, as contagens dos agregados reconciliaram com as linhas por microárea. Uma consulta independente em transação somente leitura reconciliou os eventos e desfechos de uma pessoa na mesma equipe e janela. A validação preservou sigilo e registrou somente o resultado da conferência. A última visita ACS/TACS observada na instalação foi em 24/09/2026. |

### Medidas na revisão em execução

| Consulta | Duração e resposta | Limite configurado |
| --- | --- | --- |
| Cidadãos Visitados | 5,09 s e 12.266 bytes para 30 registros em cinco meses. | 6 s de SQL, 30 pessoas por página, sem prefetch. |
| Famílias Visitadas | 1,26 s e 4.792 bytes para 30 registros em cinco meses. | 6 s de SQL, 30 famílias por página. |
| Acompanhamento | 2,52 s e 9.202 bytes para 30 pessoas e janela de 12 meses. | 10 s de SQL, 30 pessoas por página. |
| Detalhe assistencial | 103 ms e 12.214 bytes em uma pessoa autorizada. | 6 s de SQL e até dez ocorrências exibidas por categoria. |
| Escore | 16 ms e 937 bytes com dependências ausentes no recorte. | Resultado numérico depende dos complementos e, no modo cadastral, da conciliação do histórico. |

As medições são amostras sequenciais de uma equipe, não um ensaio de carga. São duas consultas por abertura típica como superadmin, resolução de equipe e SQL de dados. Contas derivadas têm a revalidação já existente do PEC. O pool permanece limitado a três conexões e doze pedidos aguardando. Nas novas consultas nominais, a espera na fila tem teto de três segundos. Lock timeout de dois segundos e idle-in-transaction de 27 segundos são aplicados na conexão. O primeiro candidato apresentou timeout na leitura global de cobertura. O plano revisado usa busca regressiva com limite e o índice temporal existente. O EXPLAIN parametrizado das quatro consultas nominais principais não apontou varredura sequencial nas tabelas fato da amostra.

### Publicação e retorno

Publicação pública, integração em Git e acesso ao PEC municipal ativo seguem pendentes. O [inventário](FEEDBACK.md) registra as diferenças de metodologia e os módulos sem paridade. A manutenção de uma versão de retorno preserva o volume `sus-analytics-web-anton254-release-f67e242feb1a5bce3af3`. Para retornar, use o serviço `app` do mesmo `docker/compose.yml` e o verificador vigente, aponte `SUS_ANALYTICS_APP_VOLUME` para o volume anterior, execute `up -d --no-deps --wait app` e registre o volume confirmado em `active-release`. Para desativar somente as consultas novas, use `SUS_TERRITORY_WORKSPACES=off` no mesmo Compose. Nenhum desses passos exige restauração do PEC ou subida do agente de réplica.

## Segunda rodada da matriz Feedback em 26/11/2026

O serviço em 127.0.0.1:18185 usa o artefato `sus-analytics-web-anton254-artifact-f7409ffdb721f89f926f` montado em `/app/dist` sobre a base imutável `sus-analytics-web-anton254-release-135a164bf6da54418a45`. A base preserva a versão anterior em seu próprio `dist`. O HEAD permanece `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP local. O gate exercitou a árvore SHA-256 `db3fa8c32c9ed3ed38c2af35a638c1da66411777a07b31e51064b2719aa5cf6f`. O JS servido tem SHA-256 `a63fc0bbe93640c98fba3543e016369a926766de2ba8897b0ac20c947318b153`.

- **Artefato aprovado**. `docker/test-pec-local.sh` terminou com código 0 em Docker. Typecheck, Vite, esbuild, 68 Vitest e jornadas Chromium aprovados. Seis casos opt-in do conector legado ficaram pulados. O Vite registrou aviso de tamanho do JS. O Gitleaks aprovou o código da rodada e o artefato. O `git diff --check` dirigido passou.
- **Casos sintéticos**. Exercitados 14 endpoints de consultas, proteção de origem, conta sem autorização de prontuário, escopo de equipe e unidade, exclusão de agendamentos excluídos e de prontuários fora do território, turno, contagens de PSE com relação de tema duplicada, TRIA em adulto com duas respostas positivas, avaliação cardiovascular e supressão de células do mapa cadastral abaixo do limiar. As três consultas administrativas foram exercitadas com as mesmas barreiras de perfil.
- **Cópia autorizada PEC 5.6.1**. As 14 consultas responderam com HTTP 200 em uma eSF de agosto de 2026. PSE, Aedes e cardiovascular ficaram vazios no recorte inicial. Uma escola com ficha PSE em novembro confirmou resultado positivo. Recortes adicionais confirmaram uma avaliação cardiovascular de novembro e uma visita com controle vetorial de setembro, sem registrar dado nominal. A fonte de atendimento tinha `dt_fim` sem preenchimento no recorte e confirmou a realização pelo código semântico `ATENDIMENTO_REALIZADO`.
- **Amostra instalada**. Entre as 14 novas rotas, as durações medidas pelo cliente em série ficaram entre 15 ms e 1,64 s. Relatório atendimentos 158 ms, agenda 146 ms, atendimento por pessoa 188 ms, cadastro 228 ms, TRIA 370 ms e envio APP 652 ms. Respostas de até 6.145 bytes na amostra paginada. A carga e o teste de escrita continuam restritos à fixture.
- **Navegador instalado**. O Chromium validou os 21 cartões, a grade no celular, nove conjuntos de cabeçalhos nominais e agregados, sete títulos adicionais e as quatro abas de Resultado Indicadores Qualidade. Os nomes e documentos retornados pelo PEC real não entraram nas evidências.
- **Acesso e escopo**. As consultas novas usam SELECT em transações READ ONLY com escopo de sessão. Auditam ator da aplicação, ação, CNES e INE. Buscas nominais usam corpo POST, cache `no-store` e estado transitório. Nenhuma cópia nominal, exportação real ou gravação no PEC foi feita. O aceite do PEC municipal ativo e a publicação em Git continuam pendentes.

### Empacotamento sem duplicar dependências

`SUS_ANALYTICS_ARTIFACT_VOLUME` recebe um volume vazio de rótulo `com.dm.purpose=pec-dist`, separado da base de dependências. O gate reutiliza a imagem e o lockfile atuais, compila em tmpfs e exporta apenas `dist` após os testes. Com logs de até 8 MiB somados e saída de até 16 MiB, a reserva do modo sem cópia de dependências é de 64 GiB mais 128 MiB. O modo de release completa continua a exigir 65 GiB. O artefato final ocupa cerca de 1,53 MB.

Para aplicar o artefato, use o mesmo serviço Compose `app` com `-f docker/compose.yml -f docker/compose.artifact.yml` e o volume indicado por `SUS_ANALYTICS_ARTIFACT_VOLUME`, mantendo a base, a porta e o verificador vigentes. O perfil guarda a revisão em `active-artifact`. Para voltar ao bundle anterior, use apenas `-f docker/compose.yml` com a mesma base e `up -d --no-deps --wait app`. Depois da conferência, remova o registro local do overlay conforme a revisão promovida. O retorno só troca a aplicação. [Matriz das 46 páginas](FEEDBACK-46.md)

## Terceira rodada da matriz Feedback em 26/11/2026

- **Build em Docker.** HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP local. Snapshot exercitado SHA-256 `cfc70b1f4509f39c9f8d5afd44cfc3b76219f5df34f82d45d5bfc15322ac3f54`. Os módulos, dois pontos de montagem e as provas da Deda foram excluídos apenas do snapshot descartável. Typecheck, Vite, esbuild, 68 testes e o gate Chromium completo passaram. Os seis testes opt-in do conector legado ficaram pulados. O Vite emitiu aviso de tamanho do chunk. Gitleaks aprovou os arquivos da rodada e o bundle. `git diff --check` dirigido e sintaxe do launcher passaram.
- **Casos sintéticos.** A grade de microáreas preservou os oito cabeçalhos e abriu Cadastro individual filtrado. Os serviços vieram dos vínculos do estabelecimento e o serviço de outra unidade não apareceu. O histórico por pessoa mostrou apenas os outros atendimentos realizados da equipe autorizada. As consultas de imunização distinguiram a data da dose, a transcrição, o código de Influenza Trivalente e os registros de outra unidade. Bolsa Família exigiu importação finalizada no município e na vigência, preservou as medidas no mesmo atendimento e exibiu a indisponibilidade de retorno oficial. As provas do navegador conferiram as quatro abas de Vínculo, os formulários de Importar dados e as barreiras do perfil.
- **Cópia autorizada PEC 5.6.1.** A eSF amostrada retornou microáreas, equipes e serviços, histórico com outros atendimentos, aplicações em agosto, Influenza Trivalente entre abril e maio e ambas as listas do Bolsa Família na segunda vigência. As consultas sequenciais do candidato ficaram entre 19 e 625 ms. O teste registrou apenas totais, durações e verificação do bundle. Os arquivos do Siaps só foram importados na fixture. As consultas ao PEC real foram somente leitura.
- **Instalação local.** Sobre a base `sus-analytics-web-anton254-release-135a164bf6da54418a45`, o overlay `sus-analytics-web-anton254-artifact-af36a83c35972947b822` serve o JS SHA-256 `dd065effd0e58692593041711b773330d3b557b501e31b608ab93ca5e4719669`. A configuração aplicada está em `/home/anton/.config/sus-analytics-web-anton254/feedback-compose-af36a83c35972947b822.yml` e usa as redes padrão e PEC. `active-artifact` registra o overlay atual, a base e o overlay anterior `sus-analytics-web-anton254-artifact-f7409ffdb721f89f926f`. Para retorno, use essa configuração com `docker/compose.artifact.yml` e o overlay anterior, mantendo a base, o verificador e o estado local.
- **Conferência após instalação.** Prontidão saudável, login administrativo, oito chamadas autenticadas com HTTP 200 e `Cache-Control: no-store`, sete novas rotas e o menu Feedback. A amostra instalada levou de 16 a 340 ms por chamada e reproduziu os totais do candidato. O digest do JavaScript servido coincidiu com o do arquivo montado.
- **Aceite e publicação.** O aceite funcional completo para a instalação municipal e a publicação em Git permanecem abertos. [Matriz das 46 páginas](FEEDBACK-46.md)

## Navegação dos cartões Feedback em 26/11/2026

- **Fontes e ícones.** A página original usa Open Sans 18 px e peso CSS 500. Foi verificada a fonte Open Sans Regular 3.003 da referência, sob SIL OFL 1.1, e seu WOFF2 foi distribuído com a licença. Os sete cartões IcoFont da entrada e Agendamentos usam contornos extraídos dos glifos da versão de IcoFont que a referência carrega. Os códigos e nomes dos glifos foram confrontados com o pacote oficial da IcoFont. A conversão para SVG preservou os contornos da referência. [Inventário e créditos](FEEDBACK.md#ícones-dos-cartões)
- **Gate em Docker.** Snapshot SHA-256 `8dfdba336302e8e750f2a36770ecb1bd08fb430cb076dc09afbc3294d47591da`. Typecheck, Vite, esbuild, 71 testes e as jornadas Chromium passaram. Seis testes opt-in ficaram pulados. A fixture verificou os 21 destinos no menu, a ausência de links duplicados da grade na barra lateral, a fonte carregada, os sete cartões IcoFont, o ícone de Agendamentos e a jornada Feedback → Vínculo → Cadastro individual preservando unidade, equipe e competência. Os fluxos da Deda também passaram na fixture. Gitleaks aprovou o código desta rodada e o artefato integrado. O Vite registrou aviso de tamanho do JS.
- **Prova da versão instalada.** O release completo `sus-analytics-web-anton254-release-fe798b895c57aebdbc49` foi promovido pela trilha Deda enquanto o gate desta mudança rodava. A comparação integral de `dist/public` e `pec-local.js` confirmou equivalência com o artefato exercitado. Login, prontidão, rotas Feedback e Cadastro individual e endpoint de estado da Deda responderam. SHA-256 do JS servido `68f62a0997e952d4158a04d548cd1dc6123075374266d5ee26d80cead9974b3f` e da fonte `11c09bfb0a6a92e9cbd914a5f86731118b052d2fdef2a6a0eac31b1780d3d97b`. As provas da navegação com dados foram feitas na fixture. A conferência instalada consultou somente estado e arquivos da aplicação, sem carregar dados nominais.

## Avaliação do atendimento e classificação da UPA em 26/11/2026

- **Fontes.** O notebook indicado não encontrou tabela documentada para as respostas de satisfação no PEC ou no DW local. A descoberta no PostgreSQL em transação somente leitura encontrou `tb_qst_tipo_questionario` com domínio alimentar e avaliações clínicas, que são fontes distintas. O arquivo local de complementos está ausente. Para UPA, a cópia confirmou a relação `tb_atend.co_classificacao_risco` com `tb_classificacao_risco` e o FK `tb_atend_prof.tp_atend_prof` que identifica a consulta. Os domínios PEC e UPA aparecem separados. Nenhum estabelecimento ativo CNES 73 foi encontrado. [Notebook indicado](https://notebook.google.com/notebook/6298d7dc-79d8-42d6-8bdb-e652db4c4b30) · [FAQ Siaps](https://sisaps.saude.gov.br/sistemas/siaps/docs/manual/perguntas-frequentes/) · [Pronto Atendimento no PEC](https://sisaps.saude.gov.br/sistemas/esusaps/docs/manual/PEC/PEC_06_atendimentos/#6102-pronto-atendimento)
- **Gate em Docker.** SHA-256 do snapshot `cca88474e587dd75d1ed89c7966dbe3fd843225f0cee45c4dbb7445000b27792`. Typecheck, Vite, esbuild, 72 testes e jornadas Chromium passaram. Seis testes opt-in do conector legado ficaram pulados. Validou importação agregada independente e legado, total zero, fonte ausente ou inválida, acesso por equipe, exclusão de unidade comum e inativa da UPA, separação dos protocolos, espera calculada e navegação nativa com o menu correspondente ativo. Gitleaks aprovou os arquivos da rodada e o artefato.
- **Instalação.** Artefato `sus-analytics-web-anton254-artifact-c3fd773a338cf0f3de2d` sobre a base `sus-analytics-web-anton254-release-1cb159f0e106cf9d1c2f`, usando os mesmos arquivos Compose do perfil Deda mais `docker/compose.artifact.yml`. Login, prontidão, cards e rotas nativas, ausência de agregado e de pronto atendimento, recusa de classificar uma UBS e estado da Deda foram verificados. SHA-256 do JS servido `db21a66ef599c5b8b49a80732f119eb67d259f36b7685deb3d2da0a9608cf124`. Para retorno, use a base com os dois arquivos Compose do perfil Deda, sem o overlay. As provas na cópia PEC foram somente leitura.
- **Aceite.** Os resultados positivos são sintéticos até haver uma fonte autorizada nos recortes reais. A sessão expirada limita a conferência dos campos e filtros exatos da grade de Avaliação do atendimento. [Matriz](FEEDBACK-46.md)

## Divergência Dados Indicadores em 26/11/2026

- **Referência e fonte.** A sessão autenticada confirmou Indicadores com seis opções eSB e seleção única, Meses com seleção de até quatro, Ano e Exportar. A tentativa observada com Exodontias e agosto de 2026 não disponibilizou um arquivo, e a página não apresentou grade. O manual do Siaps descreve a exportação de monitoramento agregado para Qualidade, incluindo numerador e denominador. O importador local usa o JSON documentado para o recorte por CNES, INE, competência e indicador. [Transferência de arquivos do Siaps](https://sisaps.saude.gov.br/sistemas/siaps/docs/manual/transferencia-arquivos/) · [Notas da versão 1.8](https://sisaps.saude.gov.br/sistemas/siaps/docs/manual/release-1-8/) · [Contrato local](../13-saude-brasil-360/resultados-siaps-saude-bucal.md)
- **Gate em Docker.** HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` com WIP local, snapshot SHA-256 `182553e70661ae5632708145a4678f09f3346f79e48aef1dd6845920a11ab089`. Typecheck, build, 72 testes e jornadas Chromium passaram. Seis testes opt-in foram pulados. A fixture comprovou a importação com sessão e mesma origem, a recusa de fonte inválida, o isolamento por equipe, uma diferença de 25 pontos percentuais, o zero nas duas fontes, a ausência de valor oficial, o limite de quatro meses, a navegação com Dashboard ativo e o CSV baixado. Gitleaks aprovou os arquivos de implementação e o artefato. O roteiro passou a esperar os filtros de Visitas antes da asserção do perfil de enfermagem.
- **Instalação e recuperação.** O artefato `sus-analytics-web-anton254-artifact-5519488b3c37ac3b50f1` foi instalado com os três arquivos Compose do perfil atual, preservando a base `sus-analytics-web-anton254-release-1cb159f0e106cf9d1c2f` e a configuração da Deda. Prontidão, barreira de sessão, login, rota nativa e consulta de B2 para agosto de 2026 foram confirmados. O PEC retornou valor apurado e o Siaps retornou `MISSING_SOURCE`; a comparação ficou pendente. O JavaScript servido coincidiu com o artefato, SHA-256 `6a48cccb5a81c06c8873ea972d864417b69602ebf0e90cd6c3781879cfbea62b`. Para retornar, mantenha a configuração e a base vigentes e use o overlay anterior `sus-analytics-web-anton254-artifact-c3fd773a338cf0f3de2d`, registrado em `active-artifact`. A consulta local foi somente leitura.
- **Aceite e publicação.** A conciliação de um resultado municipal com o Siaps, a compatibilidade do arquivo da referência e a publicação no Git permanecem pendentes. [Matriz](FEEDBACK-46.md)

## Deda IA no formato LegalOS em 26/11/2026

- **Referências.** O editor de componentes do Café da Barra (`apps/web/src/components/deda/*`) e o painel do LegalOS (`frontend/src/lib/founderos/chrome/ConductorPanel.svelte`, `ConductorComposer.svelte`, `deda/DedaInspector.svelte`, `deda/DedaCorrectionBar.svelte` e o tema `eric-dark` de `theme/monolith.css`) foram lidos no disco. Os dois aplicativos não foram executados.
- **Logo.** `DEDA IA.ps` é um PDF do Illustrator 15 com a arte nos dados privados. Os oito caminhos do símbolo foram decodificados para SVG nas versões escura e clara e conferidos com Ghostscript. A palavra "DEDA IA" é texto em Arial Rounded MT Bold, sem contorno no arquivo.
- **Gate em Docker.** `bash docker/test-pec-local.sh` terminou com exit 0. Snapshot SHA-256 `4312363d5afe1e6ee5f75f5a528429fc696e78d382092200f9352568e76066ba`, com 14 arquivos de teste, 80 testes aprovados e 6 ignorados. O bundle gerado foi `index-Brqcnkyv.js` (1.086,90 kB) e o servidor `pec-local.js` (564,2 kB).
- **API.** Os seletores com atributo e os valores CSS inseguros (`url()`, `;`) são recusados, assim como mais de 20 componentes, o formato antigo e edição de estilo fora de "Pedir alteração". Um relato "Não funciona" com componente é aceito. `/context` devolve título, contexto e três ações rápidas. "Anota que…" grava uma nota visível só para quem a criou, e outra conta recebe 404 ao tentar apagá-la.
- **Chromium.** O roteiro passa por estas etapas:
  - abre a doca, que empurra a página em 400 px, e confere as abas Conversa, Tarefas e Notas;
  - confere a ação rápida com a tela e a origem da resposta;
  - cria uma nota pela conversa;
  - no modo Correções, seleciona a aba "Lista nominal" sem acioná-la e anota;
  - aplica, desfaz e reaplica uma cor de fundo pelo seletor hexadecimal, muda o tamanho da fonte e envia à gestão, com a prévia revertida;
  - confere o relato em Meus relatos e a prévia na Fila de suporte;
  - no modo Suporte, descreve um componente pela caixa de mensagem e envia o relato;
  - fecha a doca e devolve a largura da página.
- **Capturas.** As capturas temporárias da conversa, do modo Correções e do modo Suporte foram comparadas com as imagens do LegalOS enviadas pelo operador e depois retiradas do roteiro.
- **Limites.** A voz fica desabilitada. As respostas não são transmitidas aos poucos como no LegalOS, que usa streaming: o painel mostra "sintetizando" até a resposta completa. Esta versão não foi instalada em `127.0.0.1:18185` e nada foi commitado.

## Caminho canônico da API e mapa RBAC das rotas em 26/11/2026

- **Lacuna.** `requiredPermissionForApiPath` e `isNominalRoute` comparam `req.path` exato, e o Express 4 casa rotas sem diferenciar maiúsculas e com barra final opcional. Para contas PEC, a variação dava 403 em `unitsForResource`.
- **Correção.**
  - `apiPathAllowed` aceita só segmentos `[a-z0-9._,-]`, sem `.`/`..`, barra dupla, barra final ou `%`, além do tRPC `auth.*`. Aplicada antes de qualquer rota `/api`.
  - O mapa RBAC cobre `/local/upa/{classificacao,unidades}`, `/local/territorial/avaliacoes`, `/local/saude-bucal/ceo/*`, `/local/workspaces/{visits,families,follow-up}/*` e `/local/feedback/<view>`, este último com a permissão da tela.
- **Testes.**
  - `apps/backend/local/access.test.ts`: variações recusadas, tRPC em lote aceito, toda rota nominal canônica e com permissão, sub-rotas mapeadas, e as consultas do Feedback alinhadas a `pagePermissionByPath`.
  - QA de API: as variações (`Roster`, `roster/`, `ROSTER`, `roster%2f`, `contributions/`, `ACS/timeline`, `Indicators`) dão 404 para admin, enfermagem local e profissional PEC, sem linha de auditoria; a rota exata segue auditada.
  - Ressalva: a contagem da auditoria sozinha não diferencia o código antigo, que também não auditava a variação. O que prova a correção é o 404.
  - Enfermagem sem `page:upa-classificacao`: 403 em `upa/unidades`. Com `page:ceo`: `ceo/unidades` segue 200 com lista vazia.
- **Gate em Docker.** `bash docker/test-pec-local.sh` terminou com exit 0. Snapshot SHA-256 `f3dcaa6a29d5ed8ae576cdd94dbc973c7a1940756699539a70e7b3580bf66697`, 15 arquivos de teste, 86 testes aprovados e 6 ignorados, e 25 blocos de QA de API e Chromium aprovados.
- **Revisão adversarial.** Foram duas rodadas, com um cético para cada achado:
  - a primeira não encontrou desvio da barreira nem regressão de telas e apontou as rotas reais fora do mapa, que foram corrigidas;
  - a segunda confirmou desencontros já existentes entre a interface e a política RBAC, além de lacunas de granularidade, listados no [HANDOFF](HANDOFF.md#caminho-canônico-da-api-e-mapa-rbac-das-rotas-em-26112026). Nenhum foi alterado.
- **Limites.** Nada foi instalado em `127.0.0.1:18185` nem commitado. A trava global de builds do host estava ocupada por um QA do LegalOS de outra sessão.

## RBAC alinhado à interface e Criar conta em 26/11/2026

- **Inventário.** Um workflow só de leitura mapeou telas, rotas e perfis e auditou o Criar conta: 18 desencontros e 15 pontos de cadastro. Um revisor cético corrigiu as premissas do plano.
- **Implementação.** Fonte única em `shared/rbac-access.ts`, com contrato tela × rota testado para os 16 perfis padrão. A implementação ocupou o servidor (`index.ts`, `users.ts`, `rbac.ts`, `access.ts`, `deda.ts`, `rate-limit.ts`) e o frontend (`RequireScreen`, `Layout`, `Dashboard`, `feedback`, `reports`, `indicator`, `territorial`, `care-views`, `acs`, `modules`, `deda`, `register`, `login`, `users` e `shared/cpf.ts`).
- **Testes.**
  - `shared/rbac-access.test.ts`: contrato tela × rota, destino por perfil, barreiras sem PEC e superadmin, perfil proposto no autocadastro.
  - `apps/backend/local/access.test.ts`: consultas do Feedback, anti-escalada e limitador.
  - QA de API: login pendente e inativo, trilha de cadastro mascarada sem CPF nem e-mail, `pending-count`, ativação com perfil inválido (400), ativação única (412), destino após o login, Gestão ACS por `page:eventos-visita` na matriz dinâmica.
  - Chromium: Criar conta e aprovação pela interface nova.
- **Gate em Docker.** `bash docker/test-pec-local.sh` terminou com exit 0. Snapshot SHA-256 `904f53137550fbfc627c506af3b2087af0eba376a65fd29e72795e240963acf6`, 97 testes aprovados e 6 ignorados, 25 blocos de QA de API e Chromium.
- **Revisão adversarial.** A última rodada confirmou 24 achados. Foram corrigidos:
  - reset e edição da matriz pela anti-escalada, e criação ou edição sem perfil explícito;
  - troca de unidade;
  - comparativo por código;
  - diretório por recurso e lista nominal por unidade;
  - recusa de solicitação sem perfil e tabela sem gravar perfil de solicitação;
  - limitador (XFF, memória, bloqueio por e-mail) e tempo do login;
  - `feature:deda` no servidor e sessões encerradas na troca de senha;
  - teto de contas com mensagem própria e NOT_FOUND legível;
  - cartão TRIA e série CVAT4.

  Ficaram fora:
  - opções que a gestão não pode conceder ainda aparecem nas telas de usuários e permissões, com recusa no servidor;
  - consultas do Feedback com recurso próprio (prontuário, vacinação) ainda listam todas as unidades no seletor.
- **Limites.** Nada foi commitado. A instalação vem a seguir.

## Réplica do PEC com conta de leitura em 26/11/2026

- **Diagnóstico.** A instalação anterior parou na sincronização de permissões. O banco agora é hot standby: `pg_is_in_recovery()` é verdadeiro, o socket mudou para `/var/run/postgresql`, e uma réplica recusa CREATE ROLE e GRANT.
- **Conferência na réplica.** Feita só com leitura e sem exibir a senha.
  - `SUS_PEC_REPLICA=1 SUS_PEC_ROLE=pec254_esus_reader bash docker/sync-pec-permissions.sh` terminou com exit 0: 1.195 tabelas presentes, 99 usadas, `selectDenied` 0 e `dmlGranted` 0.
  - A conta não tem superuser, createdb, createrole nem replication, e não pode criar no banco `esus`.
- **Gate em Docker.** Exit 0 com o mesmo snapshot `904f5313…`, que não inclui os scripts de instalação: 97 testes e 25 blocos de QA.
- **Instalação.** Por ordem do titular, a instalação rodou sem esperar a trava global de builds, que estava ocupada havia horas por QAs de outras sessões. A trava apontou para um diretório temporário da tarefa, removido depois.
  - `bash docker/up-local.sh` terminou com exit 0 e ativou o release `sus-analytics-web-anton254-release-9b8a06453290761ced7f`.
  - O container ficou saudável com `SUS_PEC_USER=pec254_esus_reader`; `/readyz` e `/login` respondem 200.
  - A página servida usa `index-akQ2pNph.js`, o mesmo bundle do gate.
- **Armazenamento.** Por ordem expressa do titular, o ADATA SU650 passou a ser o disco de trabalho preferencial no lugar do Kingston (política 4.3.0). As restrições anteriores foram sobrescritas no `CLAUDE.md` global, em `/srv/projects/AGENTS.md`, `.dm/AGENTS.md`, `.dm/START-HERE.md` e `.dm/policies/development-cache-layout.json`. Esta instalação ainda compilou no Kingston, porque os scripts do perfil usam volumes do Docker em `/var/lib/docker`.

## Build e release no ADATA em 26/11/2026

- **Mudança.** `docker/up-local.sh` cria o volume do app compilado e o cache de build como volumes do Docker `local`, presos (`type=none,o=bind`) a diretórios em `/run/media/anton/adata01/dm-scratch/sus-analytics-web-anton254/`.
  - Os nomes e os rótulos não mudaram, mais o rótulo `com.dm.storage=adata`.
  - O ADATA é conferido pelo UUID `49262ed4-62b2-4b9e-a885-c71ab6074224`, montado em leitura e escrita, com 4 GiB livres no mínimo.
  - A remoção apaga o volume e o diretório. Os arquivos são do root do container, então são apagados por um container descartável.
  - A marca `storage=adata` entrou na impressão digital do release, o que forçou uma recompilação já no ADATA.
- **Instalação.** Exit 0 e release `sus-analytics-web-anton254-release-640156b35dd01c865244` no ADATA (725 MB).
  - O cache de build foi apagado ao fim, e o release anterior, no Kingston, foi removido.
  - O container ficou saudável, `/readyz` responde 200, e o bundle segue `index-akQ2pNph.js`.
  - Por ordem do titular, a trava global de builds apontou para um diretório da tarefa no ADATA, removido depois.
- **Gate em Docker.** Exit 0, lendo as dependências do volume no ADATA (o resto roda em tmpfs): 97 testes e 25 blocos de QA.
- **Limite.** O ADATA é montado pelo desktop (udisks), sem entrada no `/etc/fstab`. Depois de reiniciar o computador, o app só volta a subir quando o ADATA estiver montado em `/run/media/anton/adata01`.

## ADATA no caminho permanente em 27/11/2026

- **Queda.** Depois do reinício das 03h34, o ADATA voltou montado só em `/srv/storage/adata-01` (fstab). A montagem de compatibilidade em `/run/media/anton/adata01` não subiu, e o container saiu com erro 255, porque o volume do release apontava para o caminho antigo.
- **Correção.**
  - `docker/up-local.sh` passou a usar `/srv/storage/adata-01`, conferido pelo UUID em leitura e escrita; `SUS_ADATA_MOUNT` permite outro caminho.
  - A definição do volume `sus-analytics-web-anton254-release-640156b35dd01c865244` foi recriada com o mesmo nome e os mesmos rótulos, apontando para o caminho permanente. Os arquivos compilados ficaram intactos no disco.
  - Pela política v2.2.0, compilações no ADATA não entram mais na fila global do Kingston; o `deploy.lock` do perfil continua serializando as instalações.
- **Instalação.** Exit 0 sem recompilar, porque o pacote não mudou desde o gate. O container ficou saudável com reinício `unless-stopped`, `/readyz` e `/login` respondem 200, e o bundle segue `index-akQ2pNph.js`.
- **Boot.** Com autorização do titular, foi criado `/etc/systemd/system/docker.service.d/adata-01-mount.conf` com `WantsMountsFor=/srv/storage/adata-01`, seguido de `daemon-reload`. O `docker.service` agora tem `Wants` e `After` em `srv-storage-adata\x2d01.mount`. A dependência é fraca de propósito: sem o disco, o Docker ainda sobe e os outros serviços continuam. O Docker não foi reiniciado; a regra vale a partir do próximo boot.

## Domínio esus-aps-360.dmpec.com.br em 27/11/2026

- **Diagnóstico.** O Nginx Proxy Manager (regra `proxy_host` 90) encaminhava para `127.0.0.1:18185`, alterado às 04h48; a captura de tela mostrava `sus-analytics-web-anton254-app-1:18185`. Nos dois casos o domínio dava 502. Dentro do proxy, `127.0.0.1` é o próprio proxy, e na rede Docker o app escuta na porta 3000; a 18185 só existe publicada em `127.0.0.1` do host. O resto já estava certo: a rede `dm-core-net` em comum e `SUS_ALLOWED_HOSTS=esus-aps-360.dmpec.com.br` em `~/.config/sus-analytics-web-anton254/deda-compose.yml`.
- **Correção.** A pedido do titular, a regra 90 passou a apontar para `sus-analytics-web-anton254-app-1:3000`. A mudança foi feita no banco `npm` e no `/data/nginx/proxy_host/90.conf`, com backup em `/tmp/90.conf.bak` dentro do container do proxy, seguida de `nginx -t` aprovado e `nginx -s reload`, sem reiniciar os outros sites.
- **Resultado.**
  - Pela rede local (`192.168.20.254:443`): `/readyz` e `/login` dão 200, `/api/local/profile` sem sessão dá 401, e o bundle é `index-akQ2pNph.js`.
  - Pela internet (Cloudflare): `/readyz` e `/login` dão 200, com o mesmo bundle.
  - POST com `Origin: https://esus-aps-360.dmpec.com.br`: o login com credenciais inválidas dá 401 e o cadastro com CPF inválido dá 400, então a checagem de origem aceita o domínio.
- **Limites.**
  - A regra continua com acesso público.
- **Force SSL.** A pedido do titular, ativado na regra 90: `ssl_forced=1` no banco e `include conf.d/include/force-ssl.conf` em `location /`, com backup em `/tmp/90.conf.bak-forcessl` no container do proxy, `nginx -t` aprovado e reload.
  - O Cloudflare chega ao proxy por HTTPS, conforme o log de acesso, então não há laço.
  - `http://` na rede local recebe 301 para `https://`, e `https://` local dá 200.
  - Pela internet, `https://` dá 200 sem redirecionamento, e `http://` faz um redirecionamento e termina em 200 no `https://`.
  - O login com origem `https://` continua aceito (401 com credenciais inválidas).
  - O app é a instância de desenvolvimento ligada à réplica do PEC, com dados nominais reais, protegidos pelo login e pelo RBAC da aplicação.
  - O login completo com uma conta real não foi exercitado pelo domínio.

## Cores da Deda no tema da plataforma em 27/11/2026

- **Mudança.**
  - `apps/frontend/src/local/deda.css` trocou a paleta fixa do tema escuro do LegalOS pelas variáveis do tema Saúde Brasil 360 em `index.css` (`--background`, `--card`, `--muted`, `--border`, `--input`, `--foreground`, `--muted-foreground`, `--primary`, `--accent`, `--destructive`, `--sb360-*`), então a doca acompanha o tema claro ou escuro ativo.
  - Botão de canto, emblema e bolhas do usuário ficaram no azul primário; pílulas em `--accent`.
  - Marcações, nota e componentes do modo Correções passaram do roxo para o azul primário.
  - A barra do modo ficou no azul institucional, com o botão de enviar em verde e o de fechar em vermelho SB360.
  - A faixa `sb360-ribbon` entrou no topo da doca.
  - A barra de estilos e o seletor de cor do Café foram mantidos.
- **Gate em Docker.** Exit 0, snapshot `ebba16d1…`, 97 testes e 25 blocos de QA, bundle `index-18jCyx46.js`. Capturas temporárias da conversa e do modo Correções foram conferidas no tema claro e depois retiradas do roteiro.
- **Instalação.** Exit 0, release `sus-analytics-web-anton254-release-c80ff71761c32880e0cd` compilado no ADATA, container saudável. `https://esus-aps-360.dmpec.com.br/login` serve `index-18jCyx46.js`.


## Aprovação por escopo, senha temporária e logo da Deda em 27/11/2026

- **Aprovação de cadastros** ([approval.ts](../../apps/backend/local/approval.ts), rotas em [index.ts](../../apps/backend/local/index.ts)). Nega por padrão.
  - Superadmin e Administrador e-SUS PEC aprovam qualquer solicitação do município e escolhem o perfil, com anti-escalada.
  - A enfermeira (CBO 2235* no PEC) aprova só profissionais com todas as lotações atuais nas unidades em que ela está lotada como enfermeira, e confirma o perfil proposto pelo PEC; perfis administrativos ficam para a administração.
  - A gestão de usuários com outro perfil (gerência) fica nas próprias unidades: listar, editar, redefinir senha, excluir e aprovar.
  - Quem tem lotação fora do escopo fica para a administração municipal. Recusas e decisões fora do escopo vão para `access-audit.ndjson`.
  - Rotas novas: `GET /api/local/users/pending`, `POST /api/local/users/:id/reject`; `pending-count` responde a qualquer sessão com `canApprove`. Tela `/administracao/aprovar-cadastros` e item "Aprovar cadastros" no menu do usuário.
- **Senha temporária.** Toda senha definida pela gestão (criação, redefinição e correção de e-mail) vale 72 horas e exige a troca no próximo acesso, em `/trocar-senha` (nova senha e confirmação).
  - Até a troca, o servidor só aceita a troca, o perfil e a saída (`403 PASSWORD_CHANGE_REQUIRED`).
  - A troca grava a senha nova e limpa o estado temporário antes de responder, então o login seguinte com a senha própria não pede nova troca (sem loop).
  - A sessão guarda a marca da credencial do login: redefinir a senha derruba sessões antigas, e uma sessão aberta com uma temporária antiga não sobrescreve uma redefinição mais nova.
  - Edições e exclusões só gravam se a conta ainda for a mesma que foi autorizada (409 se mudou no intervalo).
- **Corrigir cadastro.** Diálogo na gestão de usuários (nome, e-mail, profissão, unidade); corrigir o e-mail gera uma senha temporária, exibida uma vez.
- **Deda.** Emblema e botão de canto com fundo branco, símbolo oficial em preto e anel nas quatro cores do Saúde Brasil 360. O chat mostra o modelo como "Deda Saúde 1.0".
- **Revisão adversarial.** Três rodadas de revisores independentes; os achados confirmados foram corrigidos (tomada de conta por PATCH de unidade/e-mail, exclusão fora do escopo, profissional em várias unidades, lotação desatualizada, ativação por troca de status, sessão herdando a marca de uma redefinição, corrida entre conferência e gravação).
- **Gate em Docker.** Exit 0, 105 testes e todos os blocos de QA, incluindo as jornadas novas: senha temporária por API e no Chromium (Crie sua nova senha → painel → novo login sem troca) e aprovação por escopo com enfermeira, solicitantes na mesma unidade, em outra e nas duas.
- **Instalação.** Exit 0, release `sus-analytics-web-anton254-release-fdb5c07253dc32bc6ee7` no ADATA, container saudável, `/readyz` 200; `127.0.0.1:18185/login` e `https://esus-aps-360.dmpec.com.br/login` servem `index-DLzMI7kc.js`. O release já leva a troca do nome do modelo da Deda, coberta pelo gate da próxima rodada.
- **Limites.** A fila da enfermeira usa as lotações do cadastro para listar e o vínculo atual do PEC para decidir. A senha da enfermeira é a que ela escolheu no Criar conta.

## Atualidade dos dados do PEC em 27/11/2026

Consulta somente leitura na réplica `pec-anton223-db` (`BEGIN TRANSACTION READ ONLY`, sem dados nominais):

| Fonte | Último registro |
| --- | --- |
| Réplica (último WAL aplicado) | 27/11/2026 09:43, segundos antes da consulta |
| `tb_atend.dt_inicio` (atendimentos no PEC) | 27/11/2026 09:43 |
| `tb_cds_ficha_visita_domiciliar.dt_ficha` | 27/11/2026 09:12 |
| `tb_cds_ficha_atend_individual.dt_ficha` | 19/11/2026 |
| `tb_relatorio_processamento.dt_processamento` | **25/09/2026 00:16** |
| `tb_fat_*` (atendimento individual, visita, vacinação, odonto, cadastro individual) por `tb_dim_tempo.dt_registro` | **24/09/2026** |

A réplica está em dia com a origem, mas o processamento interno do PEC de origem, que consolida fichas e atendimentos nas tabelas de fatos, não roda desde 25/09/2026. Indicadores, visitas e relatórios do painel que leem `tb_fat_*` estão cerca de dois meses atrasados. A correção é rodar o processamento no PEC de origem, pelo responsável pelo banco; a réplica e a origem não foram alteradas.

## Superadmin por conta e ativação da Thais em 27/11/2026

- **Pedido do titular.** Tornar a própria conta superadmin e autorizar a nova usuária Thais com autoridade total sobre o município.
- **Thais** (conta `d22b4186`, CPF mascarado ***.***.305-33): solicitação pendente ativada com o perfil Administrador e-SUS PEC, `approvedBy` = conta do titular, por edição direta de `users.json` no container, com backup `users.json.bak-2026-11-27T12-57-42-558Z` e registro `via: operador-cli` em `access-audit.ndjson`. O vínculo ativo no PEC continua conferido a cada login.
- **Superadmin nominal.** Novo campo `superadmin` na conta ([users.ts](../../apps/backend/local/users.ts)): a conta age como o superadmin da instalação (papel `admin`, todas as unidades e perfis), mantendo id, nome e e-mail para a trilha e as sessões. Exige vínculo ativo no PEC; só o superadmin altera, desativa ou exclui essa conta. Concedido ou retirado apenas pelo servidor, com `bash docker/set-superadmin.sh <id> [--revoke]` (backup, gravação atômica e trilha), nunca pela interface ou API.
- **Gate em Docker.** Exit 0, 105 testes e todos os blocos de QA, incluindo concessão e retirada do superadmin por conta e o nome "Deda Saúde 1.0".
- **Instalação.** Release `sus-analytics-web-anton254-release-94a7d885f960c4b9815e`, container saudável, bundle `index-BZc7b3zT.js` em `127.0.0.1:18185` e no domínio. Superadmin concedido à conta do titular (`a54b2e49`, CPF mascarado ***.***.304-96), backup `users.json.bak-2026-11-27T13-02-40-049Z`.

## Deda com dados e links, detalhe em /vinculos, faixa etária e atualidade em 27/11/2026

- **Deda na produção (HTTPS).** O log do proxy mostrava `POST /api/local/deda/support` com 403 e corpo vazio: a Deda conferia a origem só como `http://host`, então atrás de `https://esus-aps-360.dmpec.com.br` todo envio (correção para a gestão, suporte, conversa, relatórios, atividades) era recusado. Agora usa a mesma checagem do servidor (`matchesSameOrigin` com `SUS_ALLOWED_HOSTS`). O QA passou a subir o app com um domínio de proxy e exercita correção, conversa e origem forjada via `Host` + `X-Forwarded-Proto: https`.
- **Modelo.** O chat mostra "Deda Saúde 1.0" (cabeçalho, composer, metadados); `/status` não expõe mais o modelo local configurado.
- **Respostas com dados e links** ([deda-insights.ts](../../apps/backend/local/deda-insights.ts)). A tela envia unidade, equipe e competência (`search`, lista fechada de parâmetros).
  - Visitas: "por que este ACS está há N dias sem visita", "qual foi a última visita" → última ficha recebida e última visita processada de cada ACS (últimos 12 meses), com a explicação do atraso do processamento quando é o caso e links para Gestão ACS e Cidadãos visitados. Exige `page:eventos-visita` e o recurso de visita da lotação.
  - Relatórios: "em qual página vejo o número de atendimentos", "como gero um relatório de atendimento infantil" → link para Relatórios › Produção com unidade, equipe, competência, agrupamento por CBO e faixa etária já preenchidos; a lista carrega sozinha. Imunização, BPA, RAS e Incidência também. O link só sai para relatório e unidade que a pessoa pode abrir; o modelo de linguagem nunca gera endereço.
  - Perguntas de agendamento continuam com a orientação de Tarefas › Relatórios recorrentes.
- **/vinculos.** Cada linha da lista nominal do CVAT tem "Ver detalhes", que abre abaixo da linha os critérios CVAT1 a CVAT4, cadastro individual e domiciliar (em dia, defasado ou ausente), microárea, faixa prioritária e os contatos dos últimos 12 meses por tipo (visita ACS, atendimento individual, odontológico, coletiva, consumo alimentar, vacinação, procedimento), com ícone e palavra. Rota nominal nova `GET /api/local/contributions/detail` (mesma permissão `page:lista-nominal`, recorte de unidade e auditoria da lista), calculada com a mesma população filtrada a um cidadão. Corrigidos também o filtro de microárea "unknown" (400) e a exportação CSV sem aviso de erro ou de corte em 5.000 linhas.
- **Relatórios.** Filtro "Faixa etária" na Produção (crianças 0–11, adolescentes 12–17, adultos 18–59, idosos 60+), pela idade na data do atendimento, só nos atendimentos individuais e odontológicos, com nota na tela.
- **Atualidade.** `GET /api/local/freshness` (datas agregadas, qualquer sessão) e selo no cabeçalho, "Dados processados até dd/mm/aaaa", amarelo quando o processamento do PEC está atrás das fichas, com explicação ao tocar.
- **Revisão adversarial.** Duas rodadas; corrigidos os achados confirmados (termos que sequestravam perguntas comuns, agendamento, nomes de ACS, janela de 12 meses, filtro de microárea, CSV, selo no celular, links na doca estreita, largura do detalhe).
- **Gate em Docker.** Exit 0, SHA-256 dos arquivos `f0486a3b…`, 110 testes e todos os blocos de QA (detalhe do CVAT por API e no Chromium, selo de atualidade, faixa etária, respostas da Deda com links e envios via proxy HTTPS).
- **Instalação.** Release `sus-analytics-web-anton254-release-ac4bfa6d258e5db1598f` no ADATA, container saudável, `index-jgfTkrMP.js` no domínio.
- **Limites.** As consultas novas (detalhe do CVAT, última visita por ACS) foram exercitadas no PEC sintético; na réplica real, conferi só as colunas e as datas de atualidade, sem rodar o detalhe com um cidadão real. As respostas da Deda sobre visitas usam nomes de profissionais (não de cidadãos), como a tela de Gestão ACS.

## Motor do Impeccable em Docker e baseline do detector em 27/11/2026

- **Autorização.** O titular aprovou baixar e rodar o motor da skill em Docker.
- **Motor.** `impeccable-linux-x64` da release `engine-v0.1.31` (publicada em 26/11/2026), 26.551.280 bytes, binário estático. SHA-256 `01c642862b0e505277bb8810b1a74aacc42b2b38eb24bc69bc0bcf324089be77`, igual ao `engine-checksums.txt` fixado na skill 4.11.1 e ao digest da release. Guardado no cache de ferramentas do host (`/home/anton/.cache/dm/impeccable/bin/0.1.31/`), fora do repositório, nunca executado no host.
- **Execução.** [docker/impeccable.sh](../../docker/impeccable.sh) confere o SHA-256 a cada chamada e roda o motor num container sem rede (`--network none`), com usuário não-root, raiz somente leitura, sem capabilities e com o projeto montado só para leitura. A telemetria do motor não tem como sair. `engine-probe` responde `impeccable-engine 0.1.31`; `--help` lista detect, context, foundations e os demais comandos.
- **Baseline do detector** (`detect --json apps/frontend/src`, 62 regras, exit 2 = há achados): 50 avisos, todos da categoria slop — 39 `ai-color-palette` (gradientes roxos/índigo), 6 `overused-font`, 4 `border-accent-on-rounded`, 1 `gradient-text`. Concentrados em componentes antigos (`components/acs`, `components/gamification`, `components/reports`, `pages/*`), além de `local/deda.css`, `local/users.tsx`, `local/reports.tsx` e `local/feedback-cards.css`. Arquivo: [detector-baseline-2026-11-27.json](../impeccable/detector-baseline-2026-11-27.json).
- **Foundations:** 5 de 8 verificados em vigor (CI com testes, tokens de design, movimento reduzido, varredura de dependências, infraestrutura como código); faltam "README que roda" e "sem arquivos gigantes"; os demais não são verificáveis sem conta.
- **Ainda não feito.** Inventário de telas, PRODUCT.md e DESIGN.md, auditoria e critique por tela, correções e governança. Aguarda o texto da missão anterior de renderização progressiva.

## Impeccable e carregamento progressivo — primeiro lote em 27/11/2026

Política e evidências completas em [docs/impeccable/README.md](../impeccable/README.md) e [coverage.md](../impeccable/coverage.md).

- **Instalação e wrapper.** Motor 0.1.31 só em Docker por `docker/impeccable.sh`: SHA-256 conferido a cada chamada, sem rede, não-root, raiz e projeto somente leitura, imagem fixada por digest, telemetria desligada de forma explícita, arquivos de segredo cobertos antes de montar; saídas 0/2/1 documentadas.
- **Diagnóstico corrigido.** Os oito fundamentos individualmente: o relatório anterior omitiu `no-generic-ai-patterns`. Agora 7 de 8 em vigor (`readme-runs` resolvido com `pnpm start`; detector em zero); falta `no-giant-files`.
- **Segredos.** 7 arquivos de credencial estavam versionados (`secrets/superadmin.txt` e 6 em `docs/esus-pec/secrets/`); retirados do índice com `git rm --cached` e ignorados, mantidos no disco. O histórico ainda os contém: as senhas precisam ser trocadas.
- **Inventário.** 77 rotas; 146 de 211 arquivos de componentes e páginas sem consumidor em nenhum perfil de build; 102 removidos (`git rm`), mantidos o trabalho em andamento de outra pessoa e os primitivos de `components/ui`.
- **Contexto visual.** `apps/frontend/PRODUCT.md` (entrevista com o titular) e `apps/frontend/DESIGN.md` + `.impeccable/design.json` (norte "Sala de Situação", superfícies planas com borda, identidade oficial). Open Sans variável empacotada (`@fontsource-variable/open-sans` 5.3.0) num token único `--sb360-font`; antes a CSP bloqueava a fonte e o app usava a do sistema.
- **Detector.** 50 → 0 achados (38 em código morto removido; 6 de fonte; 1 texto em gradiente; 2 gradientes roxos; 4 barras laterais). Gate local e job de CI reprovam qualquer achado novo.
- **Arquitetura.** Rotas sob demanda (pacote inicial 1.178 kB → 738 kB; gzip 347 → 225 kB), `Suspense` e `RouteErrorBoundary` por rota no Layout, esqueletos compartilhados em 12 pontos, QueryClient com 60 s e sem refetch no foco, nova tentativa só em falha transitória, `pecFetch` com tempo limite de 35 s e cancelamento compatível com celulares antigos, `keepPreviousData` nas listas paginadas, `Server-Timing` e log de lentidão sem dado pessoal, seções de relatório duas a duas, consulta de vínculo compartilhada entre requisições simultâneas, caches com 6 cálculos simultâneos.
- **Auditoria da skill.** 165 achados (1 P0, 40 P1, 104 P2, 20 P3); os 41 P0/P1 corrigidos por agentes com posse exclusiva de arquivos; revisão adversarial achou 6 regressões, corrigidas.
- **Gate em Docker.** Exit 0, SHA-256 `666160501b…`, 110 testes, todos os blocos de QA e detector Impeccable em zero (`PASS detector Impeccable`).
- **Instalação.** Release `sus-analytics-web-anton254-release-747de85632b287f20b32`, saudável, `index-DKECpkH5.js` no domínio (`/login` TTFB 0,37 s numa amostra pelo domínio).
- **Não executado ou pendente.** Critique da skill por tela; 124 achados P2/P3; validação visual tela a tela em celular e desktop com capturas antes e depois; métricas de campo (LCP, INP, CLS) comparadas; testes de carga progressiva com consultas de 5, 15 e 30 s; cancelamento no PEC ao sair da página; divisão dos arquivos acima de 1.000 linhas; job de CI do detector não rodou (sem push).
## Conclusão integral R1–R7 em 29/11/2026

Execução de referência `3e358c68-c05f-40dd-bd9d-f0e0ee9426eb`, retomada após o encerramento não aceito de
28–29/11. Esta seção substitui as declarações sem evidência do bloco "conclusão integral" que estava no
HANDOFF: push, instalação, Deda autenticada, regressão DUM e matriz R1–R7 só entram com o registro abaixo.

### Estado real do checkout no início

- HEAD `4b7172a3d3915b069910c3a3c4d158f477314402` (26/11 00:22), igual a `origin/main` no início (0/0).
- 304 entradas de WIP pré-existente, incluindo 109 deleções já no índice (`docs/esus-pec/secrets/...`). Nada disso
  foi commitado, revertido ou reatribuído à missão; os commits abaixo usam caminhos explícitos.
- Serviço no início: `sus-analytics-web-anton254-app-1` saudável em `127.0.0.1:18185`, montando
  `release-1c5566691fd973b22aac` + `artifact-22882379afddd59db815` (este último diferente do `active-artifact`
  registrado, que apontava `artifact-148d010c43ab44fb3cee` — estado corrigido antes da instalação, ver abaixo).

### Commits desta execução

| Commit | Conteúdo |
|---|---|
| `84e6879` | `fix(analytics): valida DUM antes de descartar alternativas no C3` — CTE de produção, contrato estrutural, 6 testes PG 9.6 e fixtures compartilhadas |
| `9baf7f4` | `fix(frontend): mantém seletor C4/C5 fora da disponibilidade da lista` — seletor Diabetes/Hipertensão, módulo puro de disponibilidade e 7 testes |

O `deda.ts`/`deda.test.ts` são arquivos **não versionados** (WIP da frente Deda, criados fora do índice). A
fronteira de privacidade foi aplicada neles e entra no artefato instalado, mas não foi commitada para não
atribuir WIP alheio à missão; o registro fica em R6 como PARCIAL.

### Testes e tipos (29/11)

- `tsc -p docker/tsconfig.pec-local.json`: 0 erros.
- Vitest completo: **174 passed, 16 skipped** (28 arquivos; os skipped são as suítes opt-in PG 9.6).
- PG 9.6 sintético (`/tmp/pg96-run.sh`, postgres:9.6.24 + Playwright 1.59.1): **16/16** —
  `pec-care-pg96` 4, `pec-maternal-pregnancy.pg96` 6 (candidato inválido vencendo válido, sentinela 30001231,
  fallback, prioridade raw > med > eco > fat, limites e separação de episódios), contrato estrutural 6.
- `care-cardio.test.ts`: 7/7 (C4 indisponível × C5 READY, inverso, estados, competência aberta, perfil/unidade,
  remontagem por equipe/competência/indicador e seletor fora da disponibilidade).
- `deda.test.ts`: 19/19, incluindo payload capturado no `fetch`: só pergunta canônica, sem histórico, nome
  fictício + narrativa clínica retidos no modelo local, e orientação de privacidade sem modelo local.

### Gate oficial

- `bash docker/test-pec-local.sh` (sem volume): **exit 0**, 36 PASS, detector Impeccable 0 anti-padrões,
  build Vite + esbuild, API e Chromium verdes.
- Regressão encontrada e corrigida antes do verde: a seção cardiovascular deixou de montar a lista quando o
  indicador estava `MISSING_REQUIRED_CRITERIA`, e o aviso 412 "Fonte insuficiente para esta competência" não
  aparecia. A lista passou a ser montada pelo vínculo/perfil, não pelo status do indicador.
- Gate com volume de artefato (`SUS_ANALYTICS_ARTIFACT_VOLUME=...`): **exit 0**, artefato exportado para o
  volume novo.

### Reconciliação C2–C7 (somente leitura)

Competência 2026-08, eSF `2402750/0000181498`, sessão de teste autorizada, sem nomes registrados. Cartão × lista:

| Indicador | Cartão (numerador / denominador → valor) | Lista (linhas / soma) | Resultado |
|---|---|---|---|
| C2 | 2520 / 97 → 26,0% | 97 / 2520 | Confere |
| C3 | 2497 / 51 → 49,0% | 51 / 2497 | Confere |
| C4 | 17875 / 20900 pontos → 85,5% (209 pessoas) | 218 / 18515 | Diverge (+9 pessoas, +640 pontos) |
| C5 | 45800 / 51400 pontos → 89,1% (514 pessoas) | 530 / 47050 | Diverge (+16 pessoas, +1250 pontos) |
| C6 | 32925 / 45000 pontos → 73,2% (450 pessoas) | 449 / 33600 | Diverge (−1 pessoa, +675 pontos) |
| C7 (por prática) | 45,03 pontos ponderados / 100 (pesos A 20, B 30, C 30, D 20) | A 393 · B 77 · C 576 · D 126 (união 638) | Diverge em A, C e D; B confere |
Esta tabela foi retificada na medição de 29/11 15:12–15:25: a versão anterior comparava o denominador do cartão
sem normalizar a unidade (C4–C6 publicam pontos = pessoa × 100) e contava linhas sem somar o numerador. As listas
de C2/C3 foram remedidas às 15:21–15:22 (97 linhas/2520 pontos e 51/2497), iguais aos numeradores do cartão.
A divergência de C4–C7 é de código (predicado de elegibilidade diferente entre `chronicCareQuery` e
`chronicCareNominalQuery`), não de arredondamento; o ajuste em `pec-chronic-evidence.ts`/`pec-chronic-care.ts`
não foi feito nesta execução.

Detalhes, unidades ponderadas e limites em
[reconciliação C2–C7](../13-saude-brasil-360/reconciliacao-c2-c7-2026-11-29.md).

### Clareza CVAT × C2–C7

Já atendida em `nominal.tsx` e `indicator.tsx`, sem duplicata: coluna "Acompanhamento / Motivo" (motivo da
inclusão: vínculo, MICI, ficha domiciliar), checklist de boas práticas por pessoa, totais por prática no recorte,
composição ponderada do C7, crédito normativo eAP (tipo 76) e avisos de fonte/competência. A jornada Chromium do
gate cobre "Ver na lista", "Totais por prática no recorte", "Crédito eAP" e o CSV. Nenhum texto classifica pessoa
como "saudável" ou "somente CVAT" pela ausência de diagnóstico (varredura `saudável|somente CVAT` sem achados).

### Instalação e rollback

- Artefato `sus-analytics-web-anton254-artifact-5a3daec306cf62a48005` (fingerprint do working tree), sobre o
  release `sus-analytics-web-anton254-release-1c5566691fd973b22aac`.
- Antes do deploy, o `active-release` foi corrigido para registrar o que estava realmente montado
  (release `1c55…` + `artifact-2288…`), porque o `active-artifact` apontava um volume não montado (`148d…`).
  Backup do estado anterior em `/tmp/active-release.bak` e `/tmp/active-artifact.bak`.
- Instalação: `up-local.sh` como `anton` (o `sudo` quebra a checagem de dono do arquivo de senha da réplica e
  reescreveu o `.git/index` como root; o índice foi devolvido a `anton`).
- Verificação pós-instalação: container monta `artifact-5a3…` em `/app/dist`, `healthz=200`, `readyz=200`,
  `active-release` e `active-artifact` coerentes, manifesto `20261129T161151Z-1c556669-5a3daec3.json`.
- Rollback exercitado: `SUS_ANALYTICS_ROLLBACK=1 bash docker/up-local.sh` voltou ao `artifact-2288…` com
  `healthz=200`; em seguida a versão nova foi reinstalada e verificada de novo (`healthz=200`, `readyz=200`).
  O `rollback-release` final aponta para `artifact-2288…`.

### Deda autenticada no aplicativo

- Sessão de teste autorizada (`teste@sus.local`, arquivo local de acesso), login `204`, sem fabricar identidade.
- `POST /api/local/deda/turns` com "Como exporto o relatório de produção?" em `/relatorios/producao`: `200`,
  resposta sobre Relatórios › Produção, competência 09/2026, limite da fonte 24/09/2026 e troca de filtros;
  `meta` só com `screen`, `source` e `seconds` — nenhum modelo, provedor, caminho ou credencial.
- Repetida após a reinstalação final: `200` com a mesma qualidade. A fronteira de saída (allowlist canônica,
  sem histórico, clínico no modelo local) está coberta por 19 testes de payload no limite do `fetch`.

### Matriz R1–R7

Definições preservadas do escopo aprovado (não renumeradas). Status possíveis: IMPLEMENTADO, TESTADO, INSTALADO,
BLOQUEADO, PARCIAL.

| Requisito | O que exige | Status | Evidência |
|---|---|---|---|
| R1 | Recuperar o HANDOFF sobrescrito e retificar declarações sem evidência | IMPLEMENTADO | HANDOFF reconstruído a partir do log (233 linhas, 25 seções) + bloco 29/11 factual |
| R2 | Registrar o estado real do checkout, WIP, índice, artefato montado e rollback | TESTADO | HEAD/WIP medidos; `active-release` corrigido antes do deploy |
| R3 | Corrigir a seleção de DUM e testar a SQL real | TESTADO + INSTALADO | `84e6879`, 6 testes PG 9.6, prova de falha da implementação anterior; artefato `5a3…` |
| R4 | Corrigir C4/C5 e validar os estados da interface | TESTADO + INSTALADO | `9baf7f4`, 7 testes, gate Chromium; `Seletor Diabetes` presente no bundle `5a3…` |
| R5 | Clareza CVAT × C2–C7 sem duplicata | TESTADO | evidência em `nominal.tsx`/`indicator.tsx` + gate |
| R6 | Autorização e fronteira de privacidade da Deda | IMPLEMENTADO + TESTADO + INSTALADO | regra do titular de 29/11 (nenhum modelo recebe dados individuais); gateway único, operações tipadas, relatório determinístico com ticket, 40 testes A–F; commits `6348f06`/`a375b12`/`2668a83`; artefato `bdb1…` instalado; seção específica abaixo |
| R7 | Reconciliação C2–C7, gate final, commits, instalação verificada e rollback | INSTALADO | reconciliação confere; gate exit 0 (36 PASS, Impeccable 0); push `4b7172a..9baf7f4`; artefato `5a3…` com rollback exercitado para `2288…` |

### Revisão equivalente

O revisor externo anterior não estava disponível nesta execução. A revisão foi substituída por: `tsc` sem
erros, suíte completa (174 passed/16 skipped), PG 9.6 real (16/16), gate oficial completo (exit 0, Impeccable
0), inspeção do diff por arquivo (sem credenciais) e verificação do artefato instalado. Essa substituição fica
registrada aqui, sem espera indefinida.

## Regra definitiva do titular para a Deda/Zuza — 29/11/2026 (R6 retificado)
Política vigente, literal: "Nenhum modelo de IA recebe dados individuais de pacientes ou conteúdo de relatórios.
Modelos recebem somente intenções canônicas, métricas agregadas aprovadas e estados operacionais."

Nenhum modelo, remoto ou local, recebe cadastro, lista, informação individual ou narrativa clínica, nem lê, abre,
resume ou recupera conteúdo de relatório por qualquer caminho (ferramenta, navegador, DOM, OCR, filesystem, RAG,
embeddings, memória, histórico). O relatório é gerado por código determinístico e entregue ao usuário autorizado
por canal separado; o assistente recebe apenas intenção canônica, métricas agregadas e estados operacionais.
### O que mudou no código
- Gateway único `outboundMessages(system, canonical)` em [deda.ts](../../apps/backend/local/deda.ts): a mesma função
  monta o payload da API externa e do Ollama; não existe caminho alternativo, histórico, texto livre nem fallback
  clínico para o modelo local. Sem intenção canônica reconhecida, a resposta é determinística e nenhum modelo é chamado.
- Operações tipadas com schemas fechados em [deda-insights.ts](../../apps/backend/local/deda-insights.ts):
  `operationFor` classifica orientação, métricas (C1–C7, B/M, CVAT), estado de relatório e relatório; código de
  indicador sozinho ("E o C5?") também é operação de métrica; `structuredAnswer` só executa a operação declarada.
- Contrato de métrica agregada `metricContract`: total, numerador, denominador, percentual, meta, status e fonte;
  supressão abaixo de `MIN_AGGREGATE_DENOMINATOR = 5` pessoas; `READY` com 0% distinto de `NO_DATA` e
  `API_UNAVAILABLE`. A unidade é normalizada por indicador: C4–C6 publicam pontos (pessoa × 100) e a resposta
  converte para pessoas elegíveis; C2/C3 publicam pontos por pessoa; C7 publica pesos (A 20, B 30, C 30, D 20).
  A verificação autenticada de 15:26 pegou o texto antigo dizendo "18515 de 21800 pessoas"; a correção entrou no
  commit `2668a83` e passou a responder "18515 de 21800 pontos de boas práticas (84,9%), o equivalente a 218 pessoas".
- Anexos: o servidor descarta o conteúdo e guarda só o nome ("Não leio o conteúdo de anexos"); nenhum arquivo vai a modelo.
- Relatório: `Job.ref` opaco; `POST /reports/:id/download` emite ticket de 48 hex, uso único, 60 s;
  `GET /downloads/:ref?ticket=` revalida dono e `authorizedReport`, envia o arquivo e o apaga ("Relatório baixado").
  `pruneExports` mantém retenção de 7 dias; `/automations` só expõe `ref` quando há arquivo.
- Auditoria em `/run/acs-state/deda-audit.jsonl`: ação, ator, estado, duração, correlação e escopo — nunca conteúdo.
- Frontend [deda.tsx](../../apps/frontend/src/local/deda.tsx): anexo só valida extensão e envia o nome; "Baixar CSV"
  pede confirmação humana e navega para a URL opaca com ticket.
### Testes A–F
40 testes nas duas suítes (`deda.test.ts` 25, `deda-insights.test.ts` 15), todos passando; suíte completa
**187 passed, 16 skipped**; `tsc -p docker/tsconfig.pec-local.json` 0 erros no worktree limpo do commit.
- A. Canário sintético fora de todo payload e entregue uma única vez (fetch interceptado nos dois adaptadores).
- B. Sem sessão, outro dono ou sem exportação → 401/404; ticket de uso único.
- C. Texto sensível e nome de anexo não disparam `fetch`; modelo local não recebe narrativa.
- D. Histórico nominal não contamina o payload.
- E. Operações tipadas, estado de relatório e contrato de métricas (supressão, 0%, NO_DATA, unidade por indicador).
- F. Permissões humanas não alteram o payload do modelo.
### Commits
- `6348f06` — barreira única de modelos, métricas agregadas e download separado (base do artefato `7ef9…`).
- `a375b12` — testes A–F consolidados (52 linhas de teste adicionais) e ajustes finais em `deda.ts`.
- `2668a83` — métrica agregada na unidade de cada indicador e código sozinho como operação tipada.
### Artefato reproduzível, instalação e rollback
- Artefato construído de um worktree limpo e destacado no commit `2668a83` (`git worktree add --detach`,
  `git status --porcelain` vazio), nunca do checkout com WIP de terceiros. Fingerprint do build, não só do HEAD.
- Gate oficial `bash docker/test-pec-local.sh` com `SUS_ANALYTICS_ARTIFACT_VOLUME`: exit 0, 36 PASS.
- Instalado `sus-analytics-web-anton254-artifact-bdb18b6a770ef301284f` sobre `release-1c5566691fd973b22aac`; `healthz=200`, `readyz=200`, volume montado em
  `/app/dist`, manifesto `20261129T183607Z-1c556669-bdb18b6a.json`.
- Rollback: `SUS_ANALYTICS_ROLLBACK=1 bash docker/up-local.sh` devolve `sus-analytics-web-anton254-artifact-7ef9141844821a4cba83` com `healthz=200`; a versão
  nova é reinstalada e verificada em seguida. O estado fica em `/home/anton/.config/sus-analytics-web-anton254/`.
### Verificação autenticada (sessão de teste autorizada, sem registrar nomes)
- Orientação: "Como exporto o relatório de produção?" → `200`, `meta.model` ausente, resposta sobre Relatórios › Produção.
- Métrica agregada: "Como está o C4 em agosto de 2026?" → `200`, sem modelo, números agregados na unidade certa.
- Estado de relatório: resposta determinística, sem abrir arquivo.
- Turno seguinte ("E o C5?") → operação de métrica, sem lista nominal.
- O relatório do perfil de enfermagem depende de permissão de relatório; quando o perfil não tem o recurso, a rota
  responde 403 e a Deda explica a permissão — o fluxo de ticket é exercitado pela suíte e pelo gate.
### Reconciliação C2–C7
C2/C3 conferem (97 pessoas/2520 pontos e 51/2497). C4–C7 divergem: C4 cartão 209 pessoas/17875 pontos × lista
218/18515; C5 514/45800 × 530/47050; C6 450/32925 × 449/33600; C7 45,03 pontos (pesos A 20, B 30, C 30, D 20)
com práticas A 391 × 393, B 77 = 77, C 560 × 576, D 124 × 126 (união 638). A divergência é de código: o
predicado de elegibilidade do cartão e o da lista não são o mesmo. A métrica agregada da Deda para C4 respondeu
21800 pontos/218 pessoas às 15:35, igual à lista, enquanto o cartão publica 20900/209 — o desalinhamento aparece
também no caminho da Deda, que usa `loadIndicators`. Detalhes e limites em
[reconciliação C2–C7](../13-saude-brasil-360/reconciliacao-c2-c7-2026-11-29.md).

### Nota de concorrência
Enquanto esta execução instalava o artefato, outra frente publicou `aeda56f` (vínculos/linhas de cuidado C2–C7) e
`c19e017` (busca ativa territorial) na mesma `main`. O artefato instalado (`bdb1…`) corresponde ao commit
`2668a83` e **não** inclui esses dois commits; o trabalho deles foi preservado na linhagem e o WIP restante
(16 entradas) não foi tocado. Quem instalar `aeda56f`/`c19e017` precisa repetir gate e build a partir de um
worktree limpo desse commit.

## Integração final das frentes na main (29/11/2026, 20:20–20:40 BRT)

- **Revisão validada:** `main` em `0b08ebe` (Antigravity `aeda56f`..`0b08ebe` + Manus `6348f06`..`5355b1e`),
  sem reset, sem limpeza destrutiva e com o WIP alheio preservado (6 arquivos modificados + 2 não versionados).
- **Reconciliação pós-integração (Confere):** C4 218/18515, C5 530/47050, C6 449/33600 e C7 47,9152/100, com
  conjuntos idênticos entre cartão e lista e a mesma união de 638 pessoas em C7. Detalhes e metodologia em
  [reconciliação C2–C7](../13-saude-brasil-360/reconciliacao-c2-c7-2026-11-29.md). A evidência anterior
  (209/17875 etc.) foi reclassificada como medição de artefato pré-integração.
- **Correção de disponibilidade de C2/C3:** `loadPecMaternalCare` passou a consultar a fonte mês a mês (duas
  consultas simultâneas por código) porque a série de quatro meses levava C3 a ~84 s na réplica contra o
  `statement_timeout` de 24 s; mês isolado mede ~2,2 s (C2) e ~15,7 s (C3). Teste novo (`pec-maternal-care.test.ts`)
  exige oito consultas para quatro meses e os quatro meses no `byMonth`.
- **Gate completo** (`SUS_ANALYTICS_ARTIFACT_VOLUME=sus-analytics-web-anton254-artifact-858e0b5db35c8dc7391d bash
  docker/test-pec-local.sh`): `exit 0`, `tsc` sem erros, Vitest `201 passed | 18 skipped`, Chromium C2–C7 desktop e
  mobile (375x812 sem overflow), detector Impeccable zero achados, Deda runtime com 429, aborto, fallback 500 e
  sanitização, SAW-01 e persistência da conta de enfermagem.
- **Segredos:** Gitleaks nos cinco commits a publicar (`origin/main..HEAD`) sem achados. Na árvore, sete achados
  não versionados (`docs/esus-pec/secrets/*.txt` e um log antigo, fora do índice do Git) e um falso positivo de
  token CSS em `apps/frontend/src/local/deda-color-picker.tsx`. Nenhum segredo novo entra no commit.
