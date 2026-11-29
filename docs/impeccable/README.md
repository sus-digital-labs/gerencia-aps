# Interface: Impeccable, design system e carregamento progressivo

Fonte única da política de interface do SUS Analytics Web. AGENTS.md, CONTRIBUTING.md e o modelo de pull request apontam para cá.

## Regra para toda interface nova ou alterada

1. Ler [PRODUCT.md](../../apps/frontend/PRODUCT.md) e [DESIGN.md](../../apps/frontend/DESIGN.md) — identidade oficial Saúde Brasil 360, norte "Sala de Situação".
2. Carregar a skill Impeccable (`/impeccable`, em `.claude/skills/impeccable`) e usar o comando adequado (`audit`, `critique`, `harden`, `optimize`, `polish`, `adapt`, `layout`…).
3. Reusar os primitivos de `components/ui`, os tokens do `index.css` (`--primary`, `--card`, `--border`, `--sb360-*`, `--sb360-font`) e os esqueletos de `components/loading/skeletons.tsx`.
4. Carregamento não bloqueante: cada bloco com seu próprio estado de carregamento (esqueleto na geometria final), erro e vazio; consulta pelo `pecJson`/`pecPost` (tempo limite e cancelamento); listas paginadas com `placeholderData: keepPreviousData`; tela nova entra em `App.tsx` como rota sob demanda (`screen(...)`).
5. Situação sempre com ícone e palavra, nunca só cor; algarismos tabulares em números; funcionar em celular e desktop.
6. Validar no app rodando (gate em Docker com Chromium) e rodar o detector: `bash docker/impeccable.sh detect --json apps/frontend/src` (o gate local e a CI já rodam e reprovam com qualquer achado).
7. Registrar o resultado em `docs/continuity/VALIDATION.md` e atualizar a [matriz de cobertura](coverage.md).

Exceção ao detector só com justificativa, escopo de linha (`impeccable-disable-next-line <regra>` com o motivo ao lado) e registro neste arquivo. Não desligar regras nem diretórios para aprovar.

## Instalação e garantias reais

| Item | Valor |
|---|---|
| Skill | Impeccable 4.11.1, tag `skill-v4.11.1` de github.com/pbakaus/impeccable (Apache-2.0), 63 arquivos conferidos pelo SHA-1 de blob do Git, em `.claude/skills/impeccable` (origem em `.source.txt`). |
| Motor | `impeccable-linux-x64` 0.1.31 (release `engine-v0.1.31`), SHA-256 `01c642862b0e505277bb8810b1a74aacc42b2b38eb24bc69bc0bcf324089be77`, igual a `scripts/engine-checksums.txt` e ao digest da release. Fica no cache de ferramentas do host (`~/.cache/dm/impeccable/bin/0.1.31/`), fora do repositório. |
| Execução | Só por [docker/impeccable.sh](../../docker/impeccable.sh): confere o SHA-256 a cada chamada; container sem rede (`--network none`), usuário não-root, raiz somente leitura, sem capabilities, `no-new-privileges`; repositório montado só para leitura. |
| Imagem base | `node@sha256:873f586f…b34530` (node:24-bookworm-slim de 24/11/2026), fixada por digest; o motor é estático e não usa o Node. |
| Segredos | Sem socket do Docker. Antes de montar, o wrapper cobre `.env` reais, chaves, pastas `secrets` e arquivos `*password*`, `*secret*`, `*token*`, `*credential*`. |
| Telemetria | O motor vem com telemetria ligada. O wrapper desliga de forma explícita (`IMPECCABLE_NO_TELEMETRY=1`, `DO_NOT_TRACK=1`; `telemetry status` responde `off`) e, além disso, o container não tem rede. Fora do wrapper (máquina de outra pessoa), a telemetria segue a configuração dela. |
| Códigos de saída | 0 sem achados; 2 com achados; 1 erro (alvo inexistente, falha do motor). O gate trata 2 como reprovação e a ausência do motor como NOT_RUN. |
| Reprodução em outro host | Baixar o motor da release `engine-v$(cat .claude/skills/impeccable/scripts/VERSION)`, conferir com `engine-checksums.txt` e colocar em `~/.cache/dm/impeccable/bin/<versão>/impeccable` ou apontar `IMPECCABLE_ENGINE`; a CI faz o mesmo no job `impeccable-detector`. |

## Os oito fundamentos (`impeccable foundations --json`)

| Fundamento | Antes (27/11) | Agora | Evidência | Correção / critério |
|---|---|---|---|---|
| `ci-runs-tests` | checked | checked | `.github/workflows/ci.yml` roda `pnpm test` | — |
| `dependency-scanning` | checked | checked | `.github/dependabot.yml` | — |
| `design-tokens` | checked | checked | tokens em `apps/frontend/src/index.css` usados por `var()` | — |
| `infrastructure-as-code` | checked | checked | `docker/compose.yml`, `docker/Dockerfile` | — |
| `reduced-motion` | checked | checked | guardas `prefers-reduced-motion` e `motion-safe:` | — |
| `readme-runs` | failing | checked | o README não mostrava como iniciar o app | Incluído `pnpm start` (script existente que serve o build) |
| `no-generic-ai-patterns` | failing | checked | detector com 50 achados | Detector em zero (abaixo) |
| `no-giant-files` | failing | em andamento | arquivos acima de 1.000 linhas | Divididos pelas costuras existentes, sem mudar comportamento: `pec-preventive-sigtap.ts` (1.514 → 33 linhas; dados SIGTAP em `analytics/data/sigtap.json`, validados ao carregar, com teste) e `docker/qa/pec-local.mjs` (1.729 → 966 linhas; harness, Chromium, fluxos do navegador, capturas e carregamento progressivo em `docker/qa/lib/`). `apps/frontend/src/local/acs.tsx` segue na fila. Exceção formal: `apps/backend/routers/remapeamento.ts` (1.197 linhas), ver abaixo. |

**Exceção formal a `no-giant-files`:** `apps/backend/routers/remapeamento.ts` pertence ao roteador tRPC legado (`apps/backend/routers.ts`), que não entra no build do perfil local (`docker/tsconfig.pec-local.json` só inclui `apps/backend/local`; o esbuild parte de `apps/backend/local/index.ts`). As telas `/territorio/remapeamento*` do perfil local usam `local/territory-views.tsx`, não este roteador. O arquivo tem alteração em andamento de outra sessão (`git diff` com 1 linha), por isso não é dividido aqui: dividir misturaria trabalho alheio. Critério de saída: quando o dono do roteador legado concluir o trabalho, dividir por procedimento tRPC ou remover se o roteador legado for aposentado. O fundamento continua `failing` enquanto a exceção existir.

O relatório anterior citava só dois fundamentos ausentes; o terceiro (`no-generic-ai-patterns`) aparecia como "Next up" e foi omitido por engano.

## Os 50 avisos da baseline

Baseline original preservada em [detector-baseline-2026-11-27.json](detector-baseline-2026-11-27.json). Classificação:

| Grupo | Avisos | Destino |
|---|---|---|
| Em arquivos mortos (sem consumidor em nenhum perfil de build) | 38 | Removidos com os 102 arquivos da [lista](removed-dead-files-2026-11-27.txt) (`git rm`, restauráveis pelo Git). Prova: grafo de imports a partir de `main.tsx` nos dois configs do Vite, busca por nome no repositório e build/typecheck do gate. Mantidos `components/Layout.tsx` e `GlobalSearchBar` (trabalho em andamento de outra pessoa) e os primitivos de `components/ui`. |
| `overused-font` em `local/deda.css` (3) e `local/feedback-cards.css` (2), e 1 em código morto | 6 | Fonte oficial Open Sans empacotada (`@fontsource-variable/open-sans` 5.3.0, OFL) e aplicada pelo token `--sb360-font`; a CSP bloqueava o Google Fonts e o app usava a fonte do sistema. |
| `gradient-text` em `local/deda.css` | 1 | Texto "sintetizando" passou a pulsar a opacidade. |
| `ai-color-palette` em `local/reports.tsx` | 2 | Cabeçalho dos relatórios plano com a faixa SB360, sem gradientes roxos. |
| `border-accent-on-rounded` em `local/users.tsx` | 4 | Contadores planos com borda inteira e marcador de situação. |

Resultado: **0 achados** em `apps/frontend/src` (exit 0). Rastreabilidade aviso a aviso e reconciliação dos números (38 removidos + 12 corrigidos; 211/146/102/44) em [baseline-reconciliation.md](baseline-reconciliation.md).

## Arquitetura de carregamento

- **Shell persistente:** login, Layout (menu, cabeçalho, Deda) e 404 no pacote inicial; cada tela é um pedaço próprio carregado sob demanda, com `Suspense` e esqueleto de página dentro do Layout.
- **Isolamento de erro:** `RouteErrorBoundary` por rota (chave = caminho), com "Tentar novamente" que também limpa os erros das consultas.
- **Consultas:** `staleTime` 60 s (stale-while-revalidate), sem refetch no foco, nova tentativa só em falha transitória (rede, 502–504); tempo limite de 35 s e cancelamento ao trocar filtro ou tela (`pecFetch`); páginas e filtros mantêm a tabela anterior até a nova chegar.
- **Servidor:** cabeçalho `Server-Timing` em toda resposta da API e log de requisições acima de 3 s sem dado pessoal; seções de relatório em paralelo (duas por vez); consultas de vínculo simultâneas da mesma pessoa compartilhadas; caches aceitam até 6 cálculos diferentes ao mesmo tempo.
- **Não feito ainda (registrado):** cancelar no PEC a consulta de quem saiu da página; cache por indicador em vez de painel inteiro; virtualização de tabelas longas (as listas são paginadas em 50).

## Auditoria da skill (27/11/2026)

`audit` da skill (5 dimensões, notas 0–4) em 6 grupos que cobrem todas as rotas: 165 achados — 1 P0, 40 P1, 104 P2, 20 P3 ([audit-2026-11-27.json](audit-2026-11-27.json)). Notas por grupo antes das correções (a11y / desempenho / tema / responsivo / anti-padrões): shell 2/3/2/2/2, indicadores 2/3/2/2/1, ACS e território 2/3/2/2/1, relatórios e Feedback 3/3/2/2/2, administração 2/3/2/2/2, Deda 2/3/2/1/2.

**P0 e P1 corrigidos (41)** — registro em [fixes-p0-p1-2026-11-27.json](fixes-p0-p1-2026-11-27.json): nomes acessíveis e gaveta do menu móvel com foco preso, Escape e `inert`; foco visível em botões e campos; vermelho de texto e de fundo com contraste AA (`--destructive` #C8181D, `--destructive-text`); textos secundários legíveis; tela de erro e 404 em português sem rastro técnico; diálogos com rolagem e rodapé fixo no celular; classificação dos indicadores com palavra além da cor; cabeçalhos com gradiente índigo/âmbar trocados por superfícies planas com a faixa SB360; confirmação antes de excluir meta, conta e restaurar perfil; senha temporária mascarada com mostrar/copiar; tabela de usuários e detalhes de linha utilizáveis no celular; Deda utilizável no celular (Suporte e Correções), Escape sem descartar o trabalho, alvos de toque e texto em tamanhos legíveis. Uma revisão adversarial depois das correções achou 6 regressões (gaveta aberta após navegar pelo menu do perfil, gaveta reabrindo ao girar o tablet, breakpoint em px, link de salto alcançável com a gaveta aberta, paginação durante nova busca de visitas, notas da Deda apagadas numa falha de rede), todas corrigidas.

**P2 e P3 (124) ficam para o próximo lote**, cada um com o motivo registrado no arquivo de correções quando foi adiado.

## Pendências

Ver a [matriz de cobertura](coverage.md): auditoria e critique da skill tela por tela, validação visual responsiva e de acessibilidade por tela, divisão dos arquivos gigantes, métricas de campo (TTFB, LCP, INP, CLS) comparadas antes e depois.
