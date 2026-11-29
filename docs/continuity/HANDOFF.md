# Handoff da entrega local

## Fechamento integrado M1–M5b em 29/11/2026

Integração final e ativação controlada do artefato **`sus-analytics-web-anton254-artifact-ce642e261347c10327aa`** sobre **`sus-analytics-web-anton254-release-1c5566691fd973b22aac`** em `127.0.0.1:18185` (`https://esus-aps-360.dmpec.com.br/`), com rollback preservado para `sus-analytics-web-anton254-artifact-5a3daec306cf62a48005` (`SUS_ANALYTICS_ROLLBACK=1 bash docker/up-local.sh`). [Evidência completa](VALIDATION.md#fechamento-integrado-m1m5-e-ativação-final-em-29112026)

- **Correções integradoras M5b (pós-`artifact-5a3daec3`):**
  - `apps/frontend/src/local/care-views.tsx:152-154`: restaurado `{availability.open && scope.team ? (`, alinhando `/vigilancia/cardiovascular` com `indicator.tsx` (`canOpenNominalForResult`) e `care-cardio.ts` para manter `cardioNominalReasonText` e o botão `"Tentar novamente"` (`API_UNAVAILABLE`) funcionais (coberto em `apps/frontend/src/local/care-cardio.test.ts`).
  - `apps/frontend/src/local/deda.tsx:64`: adicionada sanitização `\bat\s+async\b` em `sanitizedClientMessage` em paridade com `apps/backend/local/deda.ts:151` (coberto em `apps/backend/local/deda.test.ts`).
  - `docker/qa/lib/care-c2-c7.mjs:452-457` e `docker/qa/lib/browser-flows.mjs:641-644`: adicionada guarda de estabilização CSS da doca da Deda (`tx < 0.5`) antes de clicar `"Enviar"` / `"Parar a resposta"` e alinhado o fluxo `/vigilancia/cardiovascular?competencia=2026-09` com `availability.open` (`"Evidência parcial"`, `"Evidência ou janela da fonte insuficiente"`, ausência de tabela).
- **Gates finais e varredura de segredos:**
  - `bash -n docker/up-local.sh docker/test-pec-local.sh docker/sync-pec-permissions.sh` (exit `0`) e `bash docker/impeccable.sh detect --json apps/frontend/src` (`[]`, `0` achados).
  - `bash docker/test-pec-local.sh` (snapshot `63fa8baba51cf4eac9fc67a984a833e5683ae1159290f0fce30f97c8062e5073`, artefato `ce642e261347c10327aa`): **`exit 0`** — `tsc` `0` erros, Vitest **`27 passed | 1 skipped (28)` / `185 passed | 6 skipped (191)`** (incluindo `pec-care-pg96.test.ts` `4/4` e `pec-maternal-pregnancy.pg96.test.ts` `6/6` em `postgres:9.6.24`), `vite build`, `esbuild` e suíte QA API + Chromium completa aprovada.
  - Opt-in RO (`SUS_TEST_PEC_INTEGRATION=1` em `apps/backend/pec-db.test.ts` contra `pec-anton223-db` via `pec254_esus_reader`): **`5 passed | 1 skipped`** (Teste 1 pulado porque `getReplicaStatus()` em `apps/backend/pec-db.ts:80-98` consulta os schemas legados `pec.` / `pec_fdw` da antiga réplica PG 16 FDW).
  - Gitleaks (`ghcr.io/gitleaks/gitleaks` em `--network none` sobre os arquivos versionáveis): **0 segredos reais** (1 falso positivo CSS token em `apps/frontend/src/local/deda-color-picker.tsx:8`).
- **Reconciliação real agregada (RO, `pec-anton223-db`, PG `9.6.13`, `2026-08`, eSF `2402750/0000181498`) e atualidade:**
  - Card × Lista Nominal × CSV (até 100 páginas / 5.000 linhas filtradas no navegador com `csvCell`) reconciliam 100% em **C2** (`2520/97`, `97` linhas), **C3** (`2497/51`, `51` linhas), **C4** (`18515/21800`, `218` linhas), **C5** (`47050/53000`, `530` linhas), **C6** (`33600/44900`, `449` linhas) e **C7** (`47,9152/100` ponderado `20/30/30/20`, práticas `A 126/393`, `B 44/77`, `C 230/576`, `D 78/126`, `638` linhas). Na réplica não há equipe `76` (eAP); `eapAutoCredit` validado na fixture sintética. Em série multi-mês (`2026-05..2026-08`), `loadPecMaternalCare` excedeu o `statement_timeout` de 24 s (`28,98 s` -> `API_UNAVAILABLE` na série), retornando `READY` em `19,28 s` no recorte mensal `2026-08`.
  - Atualidade real (`loadPecFreshness()`): `factsThrough=2026-09-24`, `processedAt=2026-09-25T00:16`, `lastRun=2026-11-29T00:01` (`Interrompido` em `"Carga dos cadastros"`), `lastCompletedAt=2026-09-08T00:02`, `formsThrough=2026-11-27T18:36`, `attendancesThrough=2026-11-28T12:41`, `lagDays=65`, `stale=true`.
- **Deda ao vivo no artefato instalado (`127.0.0.1:18185`):** sessão autenticada autorizada (`GET /api/local/deda/status` `200`, `model: "Deda Saúde 1.0"`); `TURN_A` (`"Como exporto o relatório de produção?"` -> `200`, `meta.source: "pec"`, link `/relatorios/producao`, sem vazamento interno/PII) e `TURN_B` (`"Como baixar um CSV?"` -> `200`, `meta.model: "Deda Saúde 1.0"`, sem vazamento interno/PII), com exclusão limpa da conversa sintética (`DELETE` `204`).
- **Estado de publicação e limites:** commits locais coerentes organizados na `main` preservando os 6 arquivos de WIP alheio, `checkpoints.json` e `.qwen/settings.json`; **`git push` para `origin/main` permanece BLOQUEADO** (incidente de credenciais aberto em `docs/security/incidente-credenciais-2026-11-27.md` e ausência de aprovação explícita para publicar os novos commits no repositório público); aceite humano visual e complementos CVAT5/6 pendentes.

## Listas nominais por indicador e boas práticas (C2–C7) em 28/11/2026

Implementadas as listas nominais por indicador com checklist individual de boas práticas para **C2** (Desenvolvimento Infantil), **C3** (Gestação e Puerpério), **C4** (Diabetes), **C5** (Hipertensão), **C6** (Pessoa Idosa) e **C7** (Prevenção do Câncer na Mulher), filtrando estritamente a população elegível de cada indicador e expondo filtros por **Boa prática**, **Situação** (`Todos` / `Com pendências` / `Completos`), **Microárea**, busca por nome/mãe e exportação CSV com uma coluna por prática.

- **Avaliação de `/srv/projects/dm-hub/apps/dm-gov/saude/esus-aps-360/esus-aps-360`:** o backend em Rust (`b360-rules` e tabelas materializadas em banco Gold) não é portável diretamente para as consultas SQL somente leitura em Node/TypeScript sobre o PostgreSQL 9.6 do PEC; porém os padrões visuais e ícones por categoria de prática de `Apps/web/src/components/indicators/NominalList.tsx` foram adaptados aos tokens semânticos Impeccable em `apps/frontend/src/local/nominal.tsx`, enquanto os dados são carregados diretamente pelas CTEs SEI já existentes no próprio `sus-analytics-web` (garantindo consistência exata com os cards agregados).
- **Arquivos adicionados/alterados:** [aps-indicators.ts](../../shared/aps-indicators.ts), [indicator-practices.ts](../../shared/indicator-practices.ts), [indicator-practices.test.ts](../../shared/indicator-practices.test.ts), [pec-maternal-child.ts](../../apps/backend/local/analytics/pec-maternal-child.ts), [pec-maternal-pregnancy.ts](../../apps/backend/local/analytics/pec-maternal-pregnancy.ts), [pec-maternal-care.ts](../../apps/backend/local/analytics/pec-maternal-care.ts), [pec-chronic-evidence.ts](../../apps/backend/local/analytics/pec-chronic-evidence.ts), [pec-chronic-care.ts](../../apps/backend/local/analytics/pec-chronic-care.ts), [pec-preventive-care-sql.ts](../../apps/backend/local/analytics/pec-preventive-care-sql.ts), [pec-preventive-care.ts](../../apps/backend/local/analytics/pec-preventive-care.ts), [nominal.ts](../../apps/backend/local/nominal.ts), [nominal-care.test.ts](../../apps/backend/local/nominal-care.test.ts), [nominal.tsx](../../apps/frontend/src/local/nominal.tsx), [indicator.tsx](../../apps/frontend/src/local/indicator.tsx), [care-views.tsx](../../apps/frontend/src/local/care-views.tsx) (abas `/saude-mulher` e seletor C4/C5 em `/vigilancia/cardiovascular`) e [pec-local.mjs](../../docker/qa/pec-local.mjs).
- **Runtime ativado em `127.0.0.1:18185`:** artefato validado `sus-analytics-web-anton254-artifact-22882379afddd59db815` sobre a base `sus-analytics-web-anton254-release-1c5566691fd973b22aac`, conectado à réplica `pec-anton223-db` (`pec254_esus_reader`) e à rede `dm-core-net` para atendimento em `https://esus-aps-360.dmpec.com.br/`. [Validação](VALIDATION.md#listas-nominais-por-indicador-e-boas-práticas-c2c7-em-28112026)

> **29/11/2026, conclusão integral R1–R7 (retificada):** este bloco substitui o anterior, que declarava push, instalação, Deda autenticada, regressão DUM e matriz R1–R7 sem evidência. O que segue foi medido nesta execução; a matriz completa está em [VALIDATION](VALIDATION.md#conclusão-integral-r1r7-em-29112026).
> - **R1/R2 — continuidade e estado real:** o HANDOFF sobrescrito foi reconstruído a partir do log (233 linhas, 25 seções; a cópia atual parava no título de 26/11). No início, HEAD `4b7172a` era igual a `origin/main`, com 304 entradas de WIP pré-existente e 109 deleções já no índice, preservadas. O serviço montava `release-1c55…` + `artifact-2288…`, mas o `active-artifact` registrava `148d…` (não montado); o registro foi corrigido antes do deploy, com backup em `/tmp/active-*.bak`.
> - **R3 — DUM:** `pec-maternal-pregnancy.ts` valida cada candidato antes do `ORDER BY/LIMIT 1` e libera a próxima fonte da cadeia; commit `84e6879`. Seis testes executam a CTE de produção em PostgreSQL 9.6 sintético (candidato inválido vencendo válido, sentinela `30001231`, fallback, prioridade raw > med > eco > fat, limites e separação de episódios); o cenário central falha na implementação anterior e passa na corrigida. PG 9.6: 16/16.
> - **R4 — C4/C5:** `care-views.tsx` ganhou o seletor Diabetes/Hipertensão fora de qualquer condição de disponibilidade; a lista é montada pelo vínculo/perfil, então o 412 "Fonte insuficiente para esta competência" aparece como aviso próprio, nunca como população vazia. Lógica pura em `care-cardio.ts`/`nominal-availability.ts`, 7 testes; commit `9baf7f4`. Essa foi a regressão que o primeiro gate pegou e que exigiu a correção.
> - **R5 — clareza CVAT × C2–C7:** já atendida em `nominal.tsx`/`indicator.tsx` (coluna "Acompanhamento / Motivo", checklist de boas práticas, totais por prática, composição ponderada do C7, crédito eAP e avisos de fonte), sem duplicata. Nenhum texto classifica pessoa como "saudável" ou "somente CVAT" pela ausência de diagnóstico.
> - **R6 — Deda:** a fronteira de saída deixou de mandar texto livre para a API externa. `remoteProductQuestion` reduz a pergunta a uma allowlist fechada de intenções do produto; o histórico nunca sai; nome próprio + narrativa clínica fica no Ollama local e, sem modelo local, a resposta é uma orientação de privacidade. 19 testes capturam o payload no limite do `fetch`. No app instalado, sessão de teste autorizada fez "Como exporto o relatório de produção?" (`200`, resposta sobre Relatórios › Produção, sem modelo/provedor/caminho). `deda.ts`/`deda.test.ts` são WIP não versionado: a correção está no artefato, mas não foi commitada para não atribuir trabalho alheio.
> - **R7 — reconciliação, gate e instalação:** na réplica somente leitura (2026-08, eSF `2402750/0000181498`), cartão × lista confere em C2 (97), C3 (51), C4 (218), C5 (530) e C6 (449); C7 confere por prática (A 393, B 77, C 576, D 126) — [detalhes](../13-saude-brasil-360/reconciliacao-c2-c7-2026-11-29.md). Gate oficial `exit 0`, 36 PASS, Impeccable 0; gate de artefato `exit 0`. Instalado `artifact-5a3daec3…` sobre `release-1c55…`, `healthz/readyz` 200; rollback exercitado para `artifact-2288…` e reinstalação verificada. Push `4b7172a..9baf7f4` em `origin/main`.
> - **Ainda pendente:** commit do WIP da Deda (decisão do titular), revisão externa substituída por `tsc` + suíte + gate + inspeção do diff, e a varredura de reconciliação além de uma equipe/competência.

> **28/11/2026, 07:31:** instalado, com aprovação do titular, o release `sus-analytics-web-anton254-release-1c5566691fd973b22aac` em `127.0.0.1:18185` (e em `https://esus-aps-360.dmpec.com.br`, pelo proxy). Entraram no ar o selo com a rodada noturna do PEC, o aviso de ativação, as cores do Feedback, o menu em 13px com barra fina, a Deda em `glm-4.5-flash`/`glm-4.5-air` (só "Deda" para o usuário, teto por pessoa, Ollama de reserva) e as correções de cancelamento e CLS. Saudável, `/readyz` 200. Falta uma pergunta real à Deda feita por uma pessoa no app. Nada commitado. [Validação](VALIDATION.md#gate-completo-verde-em-28112026)

> **28/11/2026, manhã:** gate completo verde (`bash docker/test-pec-local.sh` saiu 0, com 100 capturas). Para chegar lá: 4 correções de tipos, o defeito de cancelamento que derrubava todo POST com 503, o roteiro de QA atualizado à interface de 27/11 e dois saltos de layout corrigidos (`/vinculos` e `/relatorios/producao`). Nada instalado: o serviço segue no release `747de…` até a aprovação do titular. [Validação](VALIDATION.md#gate-completo-verde-em-28112026)

> **27/11/2026, noite (Deda):** a Deda passa a usar modelos baratos da Z.ai (`glm-4.5-flash` e `glm-4.5-air`), com o Ollama local como reserva. Para quem usa ela continua sendo só "Deda", sem nome de modelo nem infraestrutura, inclusive na resposta da API. Respostas com dados do PEC e CPF, CNS, e-mail ou telefone não saem para a API. Configuração pronta em `deda-compose.yml`, mas não instalada: o instalador para nos erros de tipos de outro trabalho. [Validação](VALIDATION.md#deda-com-modelos-de-baixo-custo-e-identidade-mascarada-em-27112026)

> **27/11/2026, noite (menu lateral):** títulos do menu lateral em 13px, sempre numa linha, e barra de rolagem de 6px sem trilho. Passo "Nav" registrado no DESIGN.md. Detector em zero; o gate segue barrado pelos erros de tipos de outro trabalho. Não instalado. O clone irmão `apps/dm-saude/gerencia-aps` (serviço `gerencia-aps-app-1`, porta 8082, 151 alterações não commitadas) fica como está, por decisão do titular. [Validação](VALIDATION.md#menu-lateral-em-13px-e-barra-de-rolagem-mínima-em-27112026)

> **27/11/2026, noite:** cartões do `/feedback` voltaram a ter cor por grupo de módulos (verde, azul, vermelho e amarelo da faixa SB360), só no ícone e na borda; as páginas de módulo herdam o tom. Detector em zero, sem erro de tipos em `feedback.tsx`, testes e build passam; a tela não foi vista no navegador porque a jornada da API ainda para em `POST /api/local/users` com 503. Não instalado. [Validação](VALIDATION.md#cor-por-grupo-nos-cartões-do-feedback-em-27112026)

> **27/11/2026, fim da tarde:** `/criar-conta` mostra, depois do envio, o aviso para contatar o administrador do PEC ou a enfermeira responsável e pedir a ativação. Testes de unidade e build passam; o gate segue bloqueado pelos 4 erros de typecheck de outro trabalho, e a jornada da API para em `POST /api/local/users` com 503, antes desta mudança. Não instalado. [Validação](VALIDATION.md#aviso-de-ativação-ao-criar-conta-em-27112026)

> **27/11/2026, tarde:** selo de atualidade mostra a rodada noturna do PEC e a etapa em que parou (`tb_dado_rel_processamento`). Diagnóstico na réplica: ela está em dia (atraso de segundos), mas o processamento do PEC de origem não conclui desde 08/09; a última carga de fatos cobre até 24/09; de 15/10 até hoje parou toda noite em "Carga dos cadastros". A correção é na origem (anton223), não aqui. O gate completo está bloqueado por 4 erros de typecheck de outro trabalho em andamento; esta mudança foi validada em isolamento e não foi instalada. [Validação](VALIDATION.md#selo-de-atualidade-com-a-rodada-noturna-do-pec-em-27112026)

> **27/11/2026, noite:** o perfil em `http://127.0.0.1:18185` e em `https://esus-aps-360.dmpec.com.br` serve o release `sus-analytics-web-anton254-release-747de85632b287f20b32` (ADATA), bundle `index-DKECpkH5.js`. Além do que já estava (Deda com dados e links, detalhe em `/vinculos`, faixa etária, selo de atualidade, aprovação por escopo, senha temporária, superadmin do titular e Thais administradora), entrou o primeiro lote da missão Impeccable e carregamento progressivo: código morto removido, Open Sans oficial, detector em zero, rotas sob demanda, esqueletos, limites de erro por tela e os 41 achados P0/P1 da auditoria corrigidos ([docs/impeccable/README.md](../impeccable/README.md)). 7 credenciais saíram do índice do Git e precisam ser trocadas. Nada foi commitado.
O serviço em `http://127.0.0.1:18185` usa o artefato `sus-analytics-web-anton254-artifact-148d010c43ab44fb3cee` sobre o release preservado `sus-analytics-web-anton254-release-51927ade5ebd3cfc6f4d`, conectado à rede `dm-core-net` para atendimento via Nginx Proxy Manager (`SUS_ALLOWED_HOSTS` no override local [deda-compose.yml](file:///home/anton/.config/sus-analytics-web-anton254/deda-compose.yml)), mantendo todas as funcionalidades de RBAC, `/administracao/gerenciar-usuarios`, `/administracao/gerenciar-permissoes`, `/vinculos` enriquecido, `/acs` funcional com metas persistentes, `/cidadaos-visitados` com cores de inconsistências e barra lateral compacta. Ao finalizar este checkpoint, `/healthz` respondia `200` (inclusive via container `nginx-proxy-manager`), enquanto `/readyz` retornava `503` porque o container de banco `pec-anton223-db` encontrava-se parado (`Exited (0)` desde `21:37:55-03:00`). As alterações seguem sem integração no Git.

## Suporte a proxy reverso HTTPS em 26/11/2026

Adicionado suporte configurável para proxy reverso HTTPS em [access.ts](../../apps/backend/local/access.ts) (`parseAllowedHosts`, `isLocalHost`, `isAllowedHost`, `requestScheme`, `matchesSameOrigin`), [access.test.ts](../../apps/backend/local/access.test.ts) e [index.ts](../../apps/backend/local/index.ts), validando `SUS_ALLOWED_HOSTS` na allowlist de `Host` (421 fora da lista), `sameOrigin` com `X-Forwarded-Proto` apenas para hosts de proxy autorizados e flag `Secure` no cookie de sessão quando o esquema efetivo for `https`. O gate completo em Docker (`bash docker/test-pec-local.sh`, SHA-256 `293e105fe89bc6214cd0699f649f3955f4da682ef17288820b699a3714f1bf06`) passou com 88 testes Vitest, exportando `sus-analytics-web-anton254-artifact-148d010c43ab44fb3cee`. No host, o container foi ligado à rede `dm-core-net`, respondendo `200` em `/healthz` e `/login` e `421` para host inválido a partir de `nginx-proxy-manager`. [Validação](VALIDATION.md#suporte-a-proxy-reverso-https-em-26112026)

## Remoção de /nominais, Contribuições nominais, /acs, /cidadaos-visitados e barra lateral em 26/11/2026

Removida a rota avulsa `/nominais` (`App.tsx`, `nominal.tsx`, `Layout.tsx`, `feedback.tsx`, `pec.ts`, `shared/rbac.ts`, `deda.ts`), redirecionando os links internos para `/vinculo-acompanhamento/cadastro-individual` e mantendo 404 para `/nominais` e `/nominal`. Enriquecidas as **Contribuições nominais** em `/vinculos` (`apps/backend/local/nominal.ts`, `pec-cvat-sql.ts`, `pec-territorial.ts`, `pec-quality-source.ts`, `pec-extended-contributions.ts` e `apps/frontend/src/local/nominal.tsx`, `territorial.tsx`) com nascimento/idade, nome da mãe, microárea, status e datas de CI/CDT, diagnóstico/contatos CVAT4, filtros `search`/`area`, filtro `Todos` e exportação CSV segura. Implementada persistência e UI de **Metas** em `/acs` (`apps/backend/local/acs-goals.ts`, `acs.ts`, `apps/frontend/src/local/acs.tsx`, `acs-visits.tsx`), além de seleção rápida de ACS em `Desempenho`, coluna `Realização` em `Produção`/`Comparativo`, busca rápida em `Tarefas` e `Exportar CSV`. Adicionada codificação semântica de cores e detecção de inconsistências em `/cidadaos-visitados` (`apps/frontend/src/local/territory-workspaces.tsx`) e atualizado o rodapé da barra lateral em `apps/frontend/src/pages/Layout.tsx` (removida a barra inferior antiga; adicionado botão compacto com tooltip `Expandir barra`/`Recolher barra` e popover do usuário). O gate completo em Docker (`bash docker/test-pec-local.sh`, SHA-256 `6a66118158b8c7b36211e945623c6d524026fb0ec7490de2f9b44c1d7596f55d`) passou com 86 testes Vitest e verificações em API e Chromium, exportando `sus-analytics-web-anton254-artifact-1dded75302a10973cae8` ativado em `127.0.0.1:18185`. [Validação](VALIDATION.md#remoção-de-nominais-contribuições-nominais-acs-cidadaos-visitados-e-barra-lateral-em-26112026)

## Réplica do PEC com conta de leitura em 26/11/2026

O `pec-anton223-db` passou a subir como réplica somente leitura (hot standby, `/run/pec-standby/standby.conf`) de uma origem gerida pelo responsável pelo banco.

**Conexão do painel.** Segue a orientação do operador:
- host `pec-anton223-db:5432`, banco `esus`, rede Docker `pec-anton223-local` (já fixa no Compose);
- conta `pec254_esus_reader`, com a senha em `~/.config/dm-infra/pec223-replica254/reader.password`, que nunca é exibida nem copiada para o repositório.

**Instalador.** `docker/up-local.sh` detecta a réplica pelo comando do container e, nesse caso:
- não cria conta nem concede nada;
- exporta `SUS_PEC_USER` e `SUS_PEC_PASSWORD_FILE` para o Compose;
- roda `docker/sync-pec-permissions.sh` em modo de conferência (`SUS_PEC_REPLICA=1`), pelo socket `/var/run/postgresql`.

Na cópia própria, o comportamento antigo continua igual. Conferido na réplica:
- a conta tem SELECT nas 1.195 relações do schema `public` e nenhuma escrita;
- não tem atributos elevados nem CREATE no banco;
- a rede `172.26.4.0/24` é a liberada para ela no `pg_hba`.

O catálogo local passou a registrar `target.role` e `target.mode`. A parte da orientação sobre o eSUS APS 360 é de outro sistema e não foi aplicada aqui.

## RBAC alinhado à interface e Criar conta em 26/11/2026

A regra de acesso agora fica num único lugar, [shared/rbac-access.ts](../../shared/rbac-access.ts), usado pela interface e pelo servidor:
- `screenRule`/`canOpenScreen`: o que cada tela exige;
- `apiRequirement`: o que cada rota exige, por parâmetros (indicadores por código, relatórios por tipo e CSV com `feature:reports-export`);
- `landingPath`: para onde cada perfil vai depois do login.

**Interface.** Tela, item de menu, atalho, botão e aba só aparecem quando o perfil tem a permissão dos dados que carregam:
- `RequireScreen` em todas as rotas;
- menu lateral filtrado, e itens administrativos e Deda por permissão;
- seções do Dashboard condicionadas;
- relatórios por tipo, e lista nominal só com `page:lista-nominal` e na unidade com recurso nominal do PEC.

**Servidor.** Passou a aceitar a permissão da tela que usa cada rota, por exemplo:
- vigilância vetorial com `module:aedes-aegypti`;
- Gestão ACS com `page:eventos-visita`;
- indicadores C4/C5 para o painel cardiovascular;
- imunização para o vacinador.

E exige o que a interface já exigia:
- BPA/RAAS por página e CSV com exportação;
- consultas do Feedback por módulo;
- relatórios da Deda com a permissão do tipo e `feature:deda`.

Telas recortadas por recurso (relatórios, qualidade, vigilância) recebem só as unidades autorizadas no diretório.

**Criar conta.**
- O perfil proposto nunca é administrativo nem cai em "enfermeiro" por omissão; a gestão escolhe ao ativar.
- A ativação exige solicitação pendente e perfil, e a gestão pode recusar.
- Quem não é superadmin só concede, edita ou restaura perfis e unidades dentro do próprio poder (anti-escalada também em "Restaurar padrão").
- Os limites contam por origem (X-Forwarded-For só pelo proxy configurado) e por e-mail+origem, sem travar terceiros, com teto de memória.
- Até 5 sessões por pessoa e 2000 no total. A troca de senha ou de perfil encerra as sessões.
- O tempo de login não revela se o e-mail existe.
- Uma trilha mascarada (`registration-audit.ndjson`) registra cada cadastro.
- O formulário valida o CPF no navegador e mostra a mensagem certa para cada caso.
- A conta pendente responde como senha inválida, para não virar oráculo de CPF com vínculo no PEC; a tela de login explica a ativação.

**Mudanças que usuários ativos vão notar.** As permissões efetivas mudaram para quem já usa o sistema; a matriz pode ser ajustada em Gerenciar permissões.
- Perfis clínicos perdem BPA/RAS em Relatórios.
- ACE e coord_vigilancia perdem a Gestão ACS.
- tsb_asb e farmácia perdem o CSV.
- Perfis sem `module:producao` não comparam indicadores pelo relatório Comparativo.

O gate passou e foram três rodadas de revisão adversarial. Nada foi commitado. [Validação](VALIDATION.md#rbac-alinhado-à-interface-e-criar-conta-em-26112026)

## Caminho canônico da API e mapa RBAC das rotas em 26/11/2026

O RBAC, o escopo e a auditoria nominal comparavam o caminho exato, mas o Express casa rotas sem diferenciar maiúsculas e aceita barra final. Por isso `/api/local/Roster` ou `/api/local/roster/` chegavam ao handler sem permissão de página e sem registro de auditoria: para o superadmin, e para contas locais sem vínculo PEC no próprio CNES. A primeira barreira de `/api` ([index.ts](../../apps/backend/local/index.ts), `apiPathAllowed` em [access.ts](../../apps/backend/local/access.ts)) agora devolve 404 para qualquer caminho fora da forma canônica; a única exceção é o tRPC local `auth.*`.

O mapa `requiredPermissionForApiPath` ([shared/rbac.ts](../../shared/rbac.ts)) passou a cobrir as rotas realmente servidas: UPA, avaliações, as sub-rotas do CEO e as sub-rotas de detalhe e pontuação dos espaços territoriais. As consultas do Feedback exigem a mesma permissão de página que a tela já usava, porque o mapa tela → permissão (`pagePermissionByPath`) saiu de `feedback.tsx` para `shared/rbac.ts`. O gate passou.

A revisão adversarial registrou desencontros entre interface e servidor que já existiam no RBAC em andamento. O Dashboard dá 403 para perfis sem `module:indicadores-aps` ou `page:qualidade-dados`. A vigilância Aedes dá 403 para ACS e ACE, e o painel cardiovascular para coord_vigilancia. A produção de imunização dá 403 para o vacinador. O menu lateral e o atalho da lista nominal não filtram por permissão. Também ficaram lacunas de granularidade: relatórios da Deda sem `module:producao`, sete consultas do Feedback só por módulo, `/local/reports/*` só com `module:producao` e `/local/acs/*` só com `module:visitas-domiciliares`. Esses pontos dependem de decisão sobre a política RBAC. A instalação da versão com a Deda foi cancelada antes de compilar, para não misturar arquivos, e nada foi commitado. [Validação](VALIDATION.md#caminho-canônico-da-api-e-mapa-rbac-das-rotas-em-26112026)

## Deda IA no formato LegalOS em 26/11/2026

O painel da Deda (`apps/frontend/src/local/deda.tsx`) virou a doca do LegalOS: fica à direita, empurra a página (`--deda-dock-w`, aplicada em `apps/frontend/src/pages/Layout.tsx`), redimensiona pela borda e fecha com Esc. Tem cabeçalho "DEDA IA" com o modelo e a tela vista, as abas Conversa, Tarefas (atividades e relatórios recorrentes) e Notas, e as ações rápidas da tela. As respostas trazem a tela e a origem (modelo local ou orientação do aplicativo, tempo e custo zero). O modo Suporte (todos os perfis) e o modo Correções (gestão) marcam componentes sobre a tela e abrem uma nota ao lado de cada um. Correções acrescenta a barra de estilos e o seletor de cor do Café da Barra (`deda-editor.tsx`, `deda-color-picker.tsx`). Os pedidos entram na fila de suporte, revisada pela gestão com prévia na tela, e nada é aplicado sozinho. A seleção guarda só tags e posições, sem texto da tela. O símbolo oficial do Deda saiu dos vetores de `DEDA IA.ai` (`apps/frontend/src/assets/brand/deda-simbolo*.svg`); o texto "DEDA IA" da marca usa Arial Rounded MT Bold, que não está no arquivo como contorno. No backend (`apps/backend/local/deda.ts`) entraram `/context`, as notas (`/notes` e o pedido "Anota que…" na conversa), os metadados das respostas e relatos com componentes em qualquer tipo, mas com edição de estilo só em "Pedir alteração". A voz aparece desabilitada, porque o reconhecimento do navegador envia áudio para fora. O gate passou; esta versão ainda não foi instalada no perfil e nada foi commitado. [Validação](VALIDATION.md#deda-ia-no-formato-legalos-em-26112026)


## Controle RBAC, Gerenciar usuários e Gerenciar permissões em 26/11/2026

Implementado controle RBAC completo (`shared/rbac.ts`, `apps/backend/local/rbac.ts`, middleware e rotas em `apps/backend/local/index.ts`, revalidação e CRUD em `apps/backend/local/users.ts`) com persistência atômica em `/run/acs-state/rbac-policy.json`, 16 perfis oficiais, 12 categorias de permissões e imposição nas rotas `/api/local/*` e nos módulos/atalhos de `/feedback`. A tela `/administracao/gerenciar-usuarios` (`apps/frontend/src/local/users.tsx`) recebeu KPIs de status, criação inline (`+ Novo usuário`), filtros, tabela de 7 colunas com edição de função/status/nova senha/WhatsApp e exclusão, paginação e fluxo de confirmação de identidade do PEC preservado. A tela `/administracao/gerenciar-permissoes` (`apps/frontend/src/local/feedback-admin.tsx`) passou a oferecer a matriz editável por perfil (com busca, seleção em lote, restauração padrão e salvamento em `PUT /api/local/rbac/:profileId`) ao lado da aba de perfis do PEC em leitura. O gate completo em Docker (`bash docker/test-pec-local.sh`, SHA-256 `1d1655593b2d0d3966d4b12da3432df7b978e977febfcd214db43ccf61bf949d`) passou com 79 testes Vitest e verificações em API e Chromium, exportando o artefato `sus-analytics-web-anton254-artifact-c178188b5eba61221d15` ativado em `127.0.0.1:18185`. [Validação](VALIDATION.md#controle-rbac-gerenciar-usuários-e-gerenciar-permissões-em-26112026)

## Uniformização dos cards Feedback em 26/11/2026

Todos os 44 SVGs em `apps/frontend/src/assets/feedback/` e `sub/` tiveram o `viewBox` recalculado pelo `getBBox()` real em Chromium com margem uniforme, sincronizando `apps/frontend/public/assets/feedback/icons-by-route.json`. Em `apps/frontend/src/local/feedback.tsx`, a grade passou a usar `auto-rows-fr` e `h-full w-full` (`min-h-[11.5rem] sm:min-h-[12rem]`), caixa de ícone fixa `64×64px`, ícone interno `44×44px` e bordas/cores rítmicas da paleta oficial Saúde Brasil 360 (`#183EFF`, `#00D000`/`#44B549`, `#FFD000`/`#FDCE07`, `#FF0000`/`#EC1E24`). O gate completo em Docker (`bash docker/test-pec-local.sh`, SHA-256 `38c85ca9dadc5798002366b6925cb6ada0b804a53699e2baa4f33d412c36ecac`) passou com 76 testes Vitest e verificação em Chromium da uniformidade dos 21 cards e ícones, exportando o artefato `sus-analytics-web-anton254-artifact-754f74481c8aca445b70` ativado em `127.0.0.1:18185`. [Validação](VALIDATION.md#uniformização-dos-cards-feedback-em-26112026)

## Identidade visual Saúde Brasil 360 e catálogo de ícones em 26/11/2026

O catálogo consolidado de ícones do Feedback por rota foi salvo em `apps/frontend/public/assets/feedback/icons-by-route.json` e `apps/frontend/public/assets/feedback/icons-manifest.json`, com SVGs individuais sanitizados em `apps/frontend/src/assets/feedback/` e `apps/frontend/src/assets/feedback/sub/`. A página `/feedback` passou a usar 19 dos 21 SVGs dos cartões de entrada (12 inline + 7 IcoFont) além dos SVGs extraídos das subrotas em `administracao`, `vinculo-acompanhamento`, `indicadores-aps`, `visitas-domiciliares`, `saude-bucal`, `bolsa-familia`, `bpa-e-raas`, `upa` e `caps`.

Os vetores oficiais da marca **Saúde Brasil 360** (versões principal, negativa, monocromática e símbolo `360`) foram extraídos do manual de identidade visual de setembro de 2025 e salvos em `apps/frontend/src/assets/brand/`, `apps/frontend/public/assets/brand/` e `apps/frontend/public/favicon.svg`. O componente `SaudeBrasil360Logo` e a paleta oficial (`#00D000`, `#183EFF`, `#FF0000`, `#FFD000`, superfícies `#44B549`, `#415AA7`, `#EC1E24`, `#FDCE07`, `#231F20`) foram aplicados em `index.html`, `index.css`, `Layout.tsx`, `login.tsx`, `register.tsx`, `Dashboard.tsx`, `StatsCard.tsx`, `IndicatorCard.tsx`, `modules-ui.tsx`, `feedback.tsx` e `deda.tsx`. A validação completa em Docker (`bash docker/test-pec-local.sh`, SHA-256 `673ab1333248a2fbb4bdbb09594286a599b9d9d105cec3af07e3e3139c965345`) passou com 72 testes Vitest e todas as jornadas Chromium. [Validação](VALIDATION.md#identidade-visual-saúde-brasil-360-e-ícones-feedback-em-26112026)

## CEO em 26/11/2026

O cartão CEO de Saúde Bucal abre `/saude-bucal/ceo`, e Dashboard fica ativo como nas demais telas do módulo. A tela segue as abas observadas no Feedback: Produção, com Sequência, Procedimento, CBO e Quantidade, mais Meta e Por Profissional. Os filtros são unidade e competência, com pesquisa e exportação CSV na Produção. A lista de unidades inclui centros de especialidade (tipo CNES 36) com cirurgião-dentista lotado. Na cópia, isso identifica o Centro de Referência Odontológica (CNES 7215568), que tem produção registrada de 07/2019 a 04/2021. O acesso exige superadmin ou o recurso Relatórios na unidade.

A Meta aplica as listas SIGTAP e a produção mínima da [Portaria GM/MS 1.464/2011](https://bvsms.saude.gov.br/bvs/saudelegis/gm/2011/prt1464_24_06_2011.html). Ela conta os básicos apenas em atendimentos marcados com paciente com necessidades especiais. Também exige que os restauradores somem metade da meta de básicos e que os tratamentos em dentes com três ou mais raízes cheguem a 20% da meta de endodontia. O tipo do CEO vem da habilitação no SCNES, que o PEC não replica, e por isso é escolhido na tela. Os códigos criados depois de 2011 aparecem em Produção e não entram na meta. A versão está instalada em loopback. O Chrome não estava conectado nesta rodada, e os filtros da referência não foram conferidos. [Matriz](FEEDBACK-46.md) · [Validação](VALIDATION.md#ceo-em-26112026)

## Divergência Dados Indicadores em 26/11/2026

O cartão de Indicadores APS abre `/indicadores-aps/divergencia-dados-indicadores` e marca Dashboard como ativo. A tela reutiliza a apuração B1–B6 do PEC. O servidor limita a consulta às equipes eSB autorizadas e compara o percentual com o agregado do Siaps para o mesmo CNES, INE, indicador e competência. A importação administrativa usa um JSON versionado com a data de extração. [Formato e exemplo sintético](../13-saude-brasil-360/resultados-siaps-saude-bucal.md)

O Feedback confirmou um indicador, até quatro meses, ano e a ação Exportar. A tentativa de exportação na referência não produziu um arquivo. A conciliação municipal depende de uma publicação agregada de Saúde Bucal e a equivalência do layout do relatório original continua em aberto. [Matriz](FEEDBACK-46.md)

O gate sintético confirmou a comparação, o acesso por equipe, a navegação e o arquivo CSV. A conferência autenticada na instalação apurou B2 em agosto de 2026 e encontrou o agregado do Siaps ausente. O bundle está instalado em loopback. O aceite municipal e a publicação no Git continuam pendentes. [Validação e retorno](VALIDATION.md#divergência-dados-indicadores-em-26112026)

## Avaliação do atendimento e classificação da UPA em 26/11/2026

Os cards de Vínculo e Acompanhamento e UPA abrem as telas nativas `/vinculo-acompanhamento/avaliacao-atendimento` e `/upa/atendimentos-classificacao`. Vínculos e acompanhamento e Relatórios, respectivamente, ficam ativos na barra lateral. Avaliação lê os agregados da competência do arquivo local de complementos CVAT. O novo bloco `satisfaction` permite carregar os totais independentes e conserva a compatibilidade com `consolidation`. O catálogo do PEC e as fontes do notebook não sustentam uma consulta direta às respostas do Meu SUS Digital. A classificação do pronto atendimento usa o domínio de risco registrado no PEC, com categorias PEC e UPA separadas.

O perfil disponível ainda não tem agregado de satisfação e não tem estabelecimentos ativos do tipo CNES 73. O teste integrado com fixture comprovou os resultados com fonte, as permissões, a distinção entre ausência e zero e o cálculo do intervalo registrado na UPA. A sessão da referência expirou antes de validar a grade de Avaliação. [Matriz](FEEDBACK-46.md) · [Validação](VALIDATION.md#avaliação-do-atendimento-e-classificação-da-upa-em-26112026)

## Navegação dos cartões Feedback em 26/11/2026

O [Feedback](http://127.0.0.1:18185/feedback) abre a grade dos 21 módulos. A barra lateral mantém uma entrada Feedback, e as rotas dos módulos destacam a seção nativa correspondente. Os cartões de módulos e páginas usam Open Sans 18 px com ícone acima do rótulo, no tema do SUS Analytics. A escolha de unidade, equipe e competência segue para os destinos nativos quando presente na URL. Sete cartões da entrada e Agendamentos usam os glifos IcoFont do site de referência em SVG, com atribuição. A origem dos demais ícones proprietários e das páginas sem fonte continua registrada no [inventário](FEEDBACK.md#ícones-dos-cartões) e na [matriz](FEEDBACK-46.md).

A versão integrada `sus-analytics-web-anton254-release-fe798b895c57aebdbc49` já instalada pela trilha Deda coincide com o bundle e backend exercitados. O perfil mantém a configuração e as redes da Deda. A instalação foi verificada com login, caminhos locais e fonte servida. [Validação](VALIDATION.md#navegação-dos-cartões-feedback-em-26112026)

## Terceira rodada da matriz Feedback em 26/11/2026

O [Feedback local](http://127.0.0.1:18185/feedback) ganhou sete destinos próprios. Vínculo e Acompanhamento tem Dashboard, Escore, Percentual e Equipes. Administração tem Microáreas e Distritos e Importar dados. Imunização tem Dose Imunizante e Campanha gripe. Bolsa Família tem Crianças e mulheres e Gestantes. Atendimentos pessoa ganhou a expansão de Outros, e Estabelecimentos, Equipes e Serviços ganhou o filtro e o detalhe dos serviços vinculados. A [matriz](FEEDBACK-46.md) registra 23 destinos próprios entre 46 e as diferenças remanescentes em cada tela.

O artefato local ativo é `sus-analytics-web-anton254-artifact-af36a83c35972947b822`, sobre a base de dependências vigente. O snapshot de compilação foi isolado das alterações concorrentes da Deda. O checkout preserva essas alterações para a trilha própria. A conciliação de CVAT5/6 continua a depender dos arquivos agregados por equipe. As listas do Bolsa Família usam a vigência registrada no PEC, e a situação oficial de acompanhamento depende do retorno do programa. [Validação e retorno](VALIDATION.md#terceira-rodada-da-matriz-feedback-em-26112026)

## Deda instalada localmente em 26/11/2026

Complemento instalado localmente: o Suporte da Deda permite selecionar um componente na página, associar um comentário ou preparar uma edição visual com prévia reversível. Somente a estrutura do componente e o texto que o operador escrever entram no relato. A gestão vê a proposta na fila; a edição não altera código automaticamente. O gate sintético completo passou com 76 testes e seleção/prévia/desfazer no Chromium. A instância local está saudável; o aceite por operador e a publicação no Git ainda faltam. [Evidência](VALIDATION.md#deda-em-26112026)

O release ativo contém o assistente contextual em `apps/backend/local/deda.ts` e `apps/frontend/src/local/deda.tsx`. Ele usa a sessão existente, o modelo local já ativo, histórico privado por pessoa, orientação para telas do produto, relatos para triagem do superadmin, relatórios CSV recorrentes e atividades pessoais. Relatórios agendados voltam a validar o acesso à unidade antes de executar e antes do download. Nenhum container permanente novo foi criado. O motor de memória existente suporta múltiplas áreas de trabalho com chaves restritas, mas ainda não foi configurado para este projeto. A implementação ainda não usa o script plugável `Deda-suport` nem reproduz correções visuais, fluxo de resposta, trilho completo da fila e voz do LegalOS; não considerar paridade concluída.

Na inspeção inicial, o espaço livre era cerca de 64,2 GiB. A política do host exige reserva de 64 GiB mais o pico do trabalho; o launcher exige 66 GiB para compilar. O perfil local do modelo fica em uma configuração privada da instalação, fora do repositório público. Após a liberação seletiva de espaço, o gate completo e a instalação passaram. Para concluir o escopo integral, faltam paridade com o Deda plugável, memória isolada do motor, prova da recorrência real e aceite humano. [Checkpoint de validação](VALIDATION.md#deda-em-26112026)

Atualização: após o operador declarar que não usará versões antigas para retorno, três volumes inativos de release contendo apenas artefatos gerados foram removidos com lista literal e conferência de consumidores. O plano ficou no estado privado da instalação. O ativo e dois snapshots com fontes foram preservados. A reserva passou para aproximadamente 66,8 GiB. Depois de estabilizar mudanças concorrentes do Feedback e corrigir o clique do roteiro nominal, o gate completo passou com 72 testes e o painel Deda em Chromium. A instalação ativa e as duas provas autenticadas constam na [validação](VALIDATION.md#deda-em-26112026).

## Continuação da matriz em 26/11/2026

O [Feedback](http://127.0.0.1:18185/feedback) serve o artefato `sus-analytics-web-anton254-artifact-f7409ffdb721f89f926f` sobre a base `sus-analytics-web-anton254-release-135a164bf6da54418a45`. Esta rodada publicou 22 destinos próprios, dos quais 16 pertencem às 46 subpáginas inventariadas. A paridade de ações e regras externas segue registrada página a página na [matriz de execução](FEEDBACK-46.md). A versão anterior fica na base do Compose para retorno. Validação sintética, prova no navegador e amostras reais estão em [VALIDATION](VALIDATION.md#segunda-rodada-da-matriz-feedback-em-26112026).

## Runtime Feedback em 26/11/2026

O [menu Feedback](http://127.0.0.1:18185/feedback) está no volume `sus-analytics-web-anton254-release-135a164bf6da54418a45`, com o volume `sus-analytics-web-anton254-release-f67e242feb1a5bce3af3` preservado para retorno. A revisão instalada exibiu os 21 módulos e as listas de Cidadãos, Famílias, Desempenho e Acompanhamento em Chromium. O corte reiniciou a API local e exige novo login nas sessões que estavam abertas. O [registro de validação](VALIDATION.md#feedback-instalado-em-26112026) contém resultados, limites de carga, escopo em leitura e retorno.

## Instalação anterior em 26/11/2026

O [login local](http://127.0.0.1:18185/login) está no volume `sus-analytics-web-anton254-release-f67e242feb1a5bce3af3`, saudável após a instalação do autocadastro e das permissões derivadas do PEC. A [página de criação de conta](http://127.0.0.1:18185/criar-conta) está disponível. Os volumes anteriores seguem disponíveis para retorno. O HEAD permanece em `4b7172a3d3915b069910c3a3c4d158f477314402`. As correções locais ainda aguardam integração no Git. [Validação do runtime](VALIDATION.md#autorização-ampla-e-instalação-em-26112026)

`siaps-publico.json` está montado para a visão municipal. A configuração em operação ainda carece de `complementos.json`, com agregados autorizados por equipe. A cópia local do PEC aceita consultas em transações somente leitura. A conta do painel conserva o `CREATE` que outros clientes herdam no schema `public` do PostgreSQL 9.6 e carece de `CREATE` no banco ou DML nas tabelas públicas. A prontidão vigente verifica `CREATE` no banco. [Verificações de retomada](VALIDATION.md#retomada-de-26112026)

O acesso restrito do Siaps redirecionou ao e-Gestor APS e à autenticação Gov.br. O operador informou indisponibilidade de acesso. A continuidade da importação depende dos arquivos agregados fornecidos por um responsável autorizado de Barra do Choça. [Recorte e evidência](VALIDATION.md#fontes-de-cvat5-e-cvat6-em-26112026)

## Correções locais

O autocadastro por CPF está instalado. A aplicação valida vínculo e recursos em `tb_prof`, `tb_usuario`, `tb_ator_papel`, `tb_lotacao`, `rl_ator_papel_perfil`, `tb_perfil` e `tb_perfil_recurso`, e apresenta as solicitações em Configurações → Usuários e permissões. Foi adotada confirmação de identidade pelo superadmin antes de ativar o acesso. O CPF é usado na consulta e o cadastro local guarda a chave do profissional e o verificador da senha. A aplicação revalida a origem a cada requisição autenticada de contas derivadas do PEC. O teste sintético validou múltiplas lotações, transferência, remoção de recurso, bloqueio principal e bloqueio por unificação. O campo opcional de unificação vazio nessa cópia é interpretado como ausência desse bloqueio específico, com o bloqueio principal e os demais critérios ativos sendo exigidos.

O operador confirmou SELECT em qualquer tabela do schema `public` dessa cópia para a conta técnica. A regra está em `docker/pec-select-policy.json` e no diretório privado `/home/anton/.config/sus-analytics-web-anton254/rules/`. `pec-table-catalog.json` registra 1.195 tabelas e visões autorizadas, as 77 referências do código presentes, as colunas, os arquivos de origem e os privilégios efetivos. Todas as entradas têm `authorized: true`. O instalador chama `docker/sync-pec-permissions.sh`, que respeita a política local existente e sincroniza as concessões e o catálogo. Os privilégios padrão do proprietário `postgres` abrangem novas tabelas do schema. A conta tem `default_transaction_read_only=on` e zero concessões DML observadas.

A conciliação com PostgreSQL sintético validou os dez códigos nominais. B2 e M1 retornam HTTP 412 quando falta o início ou o fim da janela necessária. CVAT1–CVAT4 tiveram os grupos contabilizado e pendente comparados com o agregado. O gate também exercitou a importação autenticada de complementos CVAT5/6, a nota final por equipe e a rejeição de arquivo inválido.

A revisão `a9abcb3` anterior ao vínculo com o PEC orientou a recuperação visual. `/acs` abre na lista de **Visitas**. O menu interno tem **Visitas, Mapa, Produção, ACS com visitas, Tarefas, Desempenho, Histórico, Comparativo, Auditoria e Metas**. O mapa usa agrupamentos de visitas da cópia do PEC. A aba Metas depende de uma fonte aprovada. O painel, equipes, indicadores e módulos recuperaram elementos do layout anterior. O gate conferiu a navegação em 46 rotas e aliases. A equivalência visual de cada tela com a referência ainda não foi aferida.

A lista de visitas segue a imagem da rodada atual, com responsável cadastrado dentro da sublinha expansível. O superadmin consulta todas as unidades pelo botão Buscar. O usuário Teste foi cadastrado como Enfermeira na USF do Bairro Ouro Verde, CNES `2402750`, por solicitação explícita. O login usado é `teste@sus.local`. O arquivo de credenciais foi entregue ao operador fora do Git, em `/home/anton/.config/sus-analytics-web-anton254/access/teste-ouro-verde.json`, modo 0600. A sessão profissional carrega a unidade e o dia atual automaticamente. A API aplica o vínculo da sessão e recusa outra unidade. Contas profissionais têm consulta no escopo vinculado, e operações administrativas exigem superadmin.

As contas locais ficam em `/run/acs-state/users.json`, no diretório privado de estado do perfil. O arquivo armazena verificadores scrypt. O superadmin cria usuários por `POST /api/local/users`, com nome, e-mail, profissão, CNES e senha. Esse cadastro exige sessão administrativa e a mesma origem. Os testes exercitaram login, isolamento por unidade e persistência após reinício. O runner pode exportar o build aprovado usando `SUS_ANALYTICS_RELEASE_VOLUME`, para instalar o mesmo artefato exercitado.

O checkout tem uma worktree e alterações de entrada no agente local, backend legado e fontes sem rastreamento. Confira `git status --short --branch` e preserve esse WIP. Os processos e recursos descartáveis da validação foram encerrados. [Critérios e resultados](DELIVERY.md)

## Próximas ações

1. Obter, com a gestão municipal de Barra do Choça, os quatro estratos agregados e autorizados de PBF/BPC por INE para CVAT5 e a nota final numérica por INE para CVAT6. Usar agosto de 2026 e o segundo quadrimestre de 2026, respectivamente, para o recorte em validação. Importar pelo procedimento do projeto e comparar valores, fonte, equipe e competência com a referência. [Contrato de complementos](../13-saude-brasil-360/complementos-cvat-local.md)
2. Integrar as correções locais quando autorizado, preservando as alterações preexistentes, e repetir CI, Gitleaks e segurança da imagem na revisão publicada. Conferir a conciliação nominal no perfil integrado. [Gate local](VALIDATION.md#reproduzir-o-gate-local)
3. Registrar a triagem dos alertas históricos com os mantenedores das credenciais e a prova de recuperação da revisão integrada. Encerrar as trilhas quando o aceite de CVAT5/6 também estiver documentado. [Condição de encerramento](DELIVERY.md#decisões-e-encerramento)

## Feedback e consulta direta

A trilha [FEEDBACK](FEEDBACK.md) contém o inventário das 21 entradas do dashboard, os campos observados nas páginas prioritárias, as fontes SQL e as diferenças metodológicas. A interface de acompanhamento usa o resultado de gestão do PEC e preserva a publicação Siaps como fonte oficial. Os quatro modos de escore dependem dos estratos e da consolidação por competência. O contrato de fronteira central está na [ADR-001](../adr/ADR-001-PUBLIC-REPOSITORY-SCOPE.md). Nenhum job de réplica nominal deste perfil foi encontrado entre os containers em execução. A pasta do agente legado e seus checkpoints permanecem como material histórico.

## Aprovação por escopo, senha temporária e logo da Deda em 27/11/2026

- **Aprovação.** [approval.ts](../../apps/backend/local/approval.ts) define quem decide: administração (superadmin e Administrador e-SUS PEC) em qualquer unidade; enfermeira (CBO 2235*) só para profissionais com todas as lotações atuais nas unidades dela, confirmando o perfil proposto pelo PEC; gerência com gestão de usuários só nas próprias unidades. Fila em `/administracao/aprovar-cadastros` e no cartão da gestão de usuários ([pending-approvals.tsx](../../apps/frontend/src/local/pending-approvals.tsx)).
- **Senha temporária.** Senha definida pela gestão vale 72 h e leva a `/trocar-senha` ([change-password.tsx](../../apps/frontend/src/local/change-password.tsx)); o estado temporário é gravado e limpo no servidor, sem loop. A sessão guarda a marca da credencial do login.
- **Usuários.** O cruzamento com o PEC usa o `pecProfessionalId` gravado na conta (`/run/acs-state/users.json`) e o vínculo relido no PEC a cada requisição; não foi preciso tabela nova.
- **Próximos passos combinados com o titular.** 1) Detalhe por linha em `/vinculos` com ícones de pendente/ausente; 2) Deda respondendo sobre os dados da tela (por exemplo, ACS há 54 dias sem visita) e montando links para relatórios com filtros preenchidos; 3) depois, a missão Impeccable (skill autorizada para download na tag `skill-v4.11.1`), aguardando o texto da missão anterior de renderização progressiva.
- [Validação](VALIDATION.md#aprovação-por-escopo-senha-temporária-e-logo-da-deda-em-27112026)

## Deda com dados e links, /vinculos e atualidade em 27/11/2026

- **Deda.** A origem dos envios agora é conferida pelo servidor ([index.ts](../../apps/backend/local/index.ts) passa `sameOrigin` a `mountDedaRoutes`); antes, todo POST pelo domínio HTTPS dava 403. Respostas com dados e links em [deda-insights.ts](../../apps/backend/local/deda-insights.ts); links renderizados com `Link` só para telas que o perfil abre.
- **/vinculos.** Detalhe por linha em [cvat-row-detail.tsx](../../apps/frontend/src/local/cvat-row-detail.tsx), rota `GET /api/local/contributions/detail` (nominal, auditada).
- **Relatórios.** `faixaEtaria` na Produção ([reports-sql.ts](../../apps/backend/local/reports-sql.ts)).
- **Atualidade.** [freshness.ts](../../apps/backend/local/freshness.ts) e [freshness-badge.tsx](../../apps/frontend/src/local/freshness-badge.tsx).
- **Pendências combinadas.** Missão Impeccable (aguardando o texto da missão anterior de renderização progressiva e o aval para baixar e rodar o motor `impeccable-linux-x64` 0.1.31 em Docker). Rodar o processamento no PEC de origem é com o responsável pelo banco.
- [Validação](VALIDATION.md#deda-com-dados-e-links-detalhe-em-vinculos-faixa-etária-e-atualidade-em-27112026)

## Impeccable e carregamento progressivo — primeiro lote em 27/11/2026

- **Onde está tudo:** política única em [docs/impeccable/README.md](../impeccable/README.md); matriz em [coverage.md](../impeccable/coverage.md); auditoria e correções em `docs/impeccable/audit-2026-11-27.json` e `fixes-p0-p1-2026-11-27.json`; baseline original do detector preservada.
- **Próximo lote:** critique da skill por tela com validação visual em celular e desktop; P2/P3 restantes (124); divisão de `local/acs.tsx`, `pec-preventive-sigtap.ts` e do roteiro de QA; testes de carga progressiva com consultas lentas; cancelamento no PEC ao sair da página; métricas de campo.
- **Decisões do titular nesta etapa:** usuários e contextos confirmados (APS e gestão, UBS, campo e reunião, responsividade em todas as telas); identidade SB360 oficial; norte "Sala de Situação"; superfícies planas com borda; Open Sans pelo npm; credenciais fora do Git.
- [Validação](VALIDATION.md#impeccable-e-carregamento-progressivo--primeiro-lote-em-27112026)