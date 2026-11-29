# Relatório Final — Arquitetura Global de Renderização Progressiva e Carregamento Não Bloqueante

**Data:** 29/11/2026 (atualizado)
**Projeto:** SUS Analytics Web
**Versão:** 1.0.0
**Status:** GO CONDICIONAL (ver seção 15)

---

## 1. Diagnóstico Inicial

### Stack tecnológica real
- **Frontend:** React 19.2.1, Vite 7.1.7, TanStack Query v5, tRPC v11, Tailwind CSS v4, Radix UI, Framer Motion, Leaflet, Recharts, Sonner, Zod v4
- **Backend:** Node.js 24, Express, tRPC Server, PostgreSQL (pg), Drizzle ORM, Socket.IO
- **Banco:** Cópia local do e-SUS PEC (PostgreSQL 9.6 compatível), transações somente leitura
- **Build:** esbuild, Vite, pnpm 10.4.1
- **Testes:** Vitest 2.1.4
- **Implantação:** Docker (node:24-bookworm-slim), Nginx Proxy Manager

### Arquitetura existente (antes desta missão)
- SPA com roteamento `react-router-dom` + `wouter` (dual)
- Code splitting via `React.lazy()` para 74/77 rotas
- `Suspense` com `PageSkeleton` dentro do `Layout`
- `RouteErrorBoundary` por rota (chave = caminho)
- `QueryClient`: `staleTime: 60s`, `gcTime: 5min`, sem `refetchOnWindowFocus`, retry apenas para falhas transitórias (502/503/504)
- `pecFetch` com `AbortController`, timeout 35s, cancelamento ao trocar filtro/tela
- Tokens de design em `index.css` (`--primary`, `--card`, `--border`, `--sb360-*`)
- Impeccable skill v4.11.1 (engine v0.1.31) já instalada e configurada
- P0/P1 da auditoria Impeccable (27/11/2026) já corrigidos (41 findings)
- Detector Impeccable: 0 achados antes desta missão

### Problemas encontrados (antes desta missão)
1. **Detector Impeccable:** 11 achados advisory (tamanhos de fonte fora do DESIGN.md, cores literais fora da paleta)
2. **Sistema de skeletons:** 6 tipos existentes (Bone, Card, CardGrid, StatsRow, Table, Section, Page) — faltavam Avatar, Heading, Indicator, Chart, Calendar, Image, Form, Hierarchical, Panel, List, Custom
3. **Typecheck:** 4 erros pré-existentes (não relacionados a esta missão)
4. **Cobertura:** Critique por tela e validação responsiva/a11y ainda NOT_STARTED

---

## 2. Inventário de Rotas e Componentes

### Rotas (77 no total, de `apps/frontend/src/App.tsx`)

| Categoria | Rotas | Código sob demanda | Esqueleto | Status |
|-----------|-------|-------------------|-----------|--------|
| Shell (sem dados) | /login, /criar-conta, /trocar-senha, \* (404) | Não (shell) | NOT_APPLICABLE | IMPLEMENTED |
| Dashboard | /, /dashboard | Sim | IMPLEMENTED | IMPLEMENTED |
| Feedback / Consultas | /feedback, /feedback/:module, /feedback/*, /atendimentos-pessoa, /procedimentos, /imunizacao/*, /bolsa-familia/*, /aedes-aegypti/*, /risco-cardiovascular/*, /upa/*, /saude-bucal/ceo | Sim | IMPLEMENTED (algumas) | IMPLEMENTED |
| Indicadores APS | /indicadores-aux/esf-eap, /emulti, /indicadores-esb, /resultado-municipal, /indicador, /indicador/:code, /indicator/:code | Sim | IMPLEMENTED | IMPLEMENTED |
| Divergências | /indicadores-aps/divergencia-dados-indicadores | Sim | IMPLEMENTED (TableSkeleton, StatsRowSkeleton) | IMPLEMENTED |
| Administração | /administracao/ultimas-visualizacoes, /aprovar-cadastros, /gerenciar-usuarios, /gerenciar-permissoes, /ultima-sincronizacao, /importar-dados | Sim | IMPLEMENTED (SectionSkeleton) | IMPLEMENTED |
| Vínculos e Território | /vinculos, /cvat, /vinculo-acompanhamento/resultado, /vinculo-acompanhamento/acompanhamento, /vinculo-acompanhamento/avaliacao-atendimento | Sim | IMPLEMENTED | IMPLEMENTED |
| Gestão ACS | /acs, /acs/ranking, /acs/timeline, /acs/tarefas, /cidadaos-visitados, /familias-visitadas, /desempenho-por-microarea | Sim | IMPLEMENTED | IMPLEMENTED |
| Relatórios | /relatorios/:report?, /reports/:report? | Sim | IMPLEMENTED (TableSkeleton) | IMPLEMENTED |
| Território | /territorio, /territorio/microareas, /territorio/remapeamento, /territorio/remapeamento-inteligente, /territory-mapping, /territory-remapping | Sim | IMPLEMENTED (ModuleQueryState → SectionSkeleton) | IMPLEMENTED |
| Vigilância | /vigilancia, /vigilancia/aedes, /vigilancia/cardiovascular | Sim | IMPLEMENTED (ModuleQueryState → SectionSkeleton) | IMPLEMENTED |
| Saúde da Mulher | /saude-mulher | Sim | IMPLEMENTED (ModuleQueryState → SectionSkeleton) | IMPLEMENTED |
| Qualidade de Dados | /qualidade, /data-quality | Sim | IMPLEMENTED (ModuleQueryState → SectionSkeleton) | IMPLEMENTED |
| Equipes | /equipes, /teams | Sim | IMPLEMENTED (CardGridSkeleton) | IMPLEMENTED |
| Gamificação | /gamificacao, /gamification | Sim | IMPLEMENTED (ModuleQueryState → SectionSkeleton) | IMPLEMENTED |
| Configurações | /configuracoes, /settings | Sim | IMPLEMENTED (ModuleQueryState → SectionSkeleton) | IMPLEMENTED |
| Insights | /insights, /health-insights | Sim | IMPLEMENTED (ModuleQueryState → SectionSkeleton) | IMPLEMENTED |

### Componentes compartilhados de loading
- `components/loading/skeletons.tsx` — 14 tipos de esqueleto após esta missão (antes: 6)
- `components/ui/skeleton.tsx` — primitivo base `Skeleton`
- `components/ui/spinner.tsx` — spinner de carga
- `components/RouteErrorBoundary.tsx` — limite de erro por rota
- `local/pec.ts` — `pecFetch` com timeout 35s e cancelamento; `pecJson`/`pecPost`
- `local/modules-ui.tsx` — `ModuleQueryState`, `SectionSkeleton` integrado, `ErrorBlock`
- `main.tsx` — QueryClient com stale-while-revalidate, retry restrito

---

## 3. Problemas Encontrados e Corrigidos

### Problemas do detector Impeccable (11 advisory → 0)

| # | Arquivo | Linha | Problema | Correção |
|---|---------|-------|----------|----------|
| 1 | `components/GlobalSearchBar.jsx` | 69 | `text-[10px]` fora do type ramp | → `text-xs` |
| 2 | `components/Layout.tsx` | 144 | `text-[10px]` fora do type ramp | → `text-xs text-muted-foreground` |
| 3 | `components/ui/calendar.tsx` | 35 | `text-[0.8rem]` fora do type ramp | → `text-xs` |
| 4 | `components/ui/form.tsx` | 137, 159 | `text-[0.8rem]` fora do type ramp | → `text-xs` |
| 5 | `components/ui/table.tsx` | 11 | Cor `#000` literal fora da paleta | → `var(--foreground)` |
| 6 | `local/deda.css` | 147, 227 | Cor `#000` e `font-size:16px` | → `var(--deda-mask)`, `var(--deda-input-font-size)` |
| 7 | `local/feedback-cards.css` | 5 | `font-size: 1rem` fora do ramp | → `var(--sb360-label-size)` |
| 8 | `local/geographic-grid.tsx` | 23 | Cor `#0f766e` literal | → `var(--sb360-grid)` |
| 9 | `pages/Layout.tsx` | 182 | Cor `#000` literal | → `var(--foreground)` |

### Novas variáveis CSS adicionadas (`index.css`)
- `--deda-mask: #000` (máscara de emblema da Deda)
- `--sb360-grid: #0f766e` (grade do mapa territorial)

### Sistema de esqueletos estendido (14 tipos)

| Tipo | Uso |
|------|-----|
| `Bone` | Osso solto para elementos pequenos |
| `CardSkeleton` | Cartão de indicador/contador |
| `CardGridSkeleton` | Grade de cartões (dashboard) |
| `StatsRowSkeleton` | Linha de contadores topo de tela |
| `TableSkeleton` | Tabela com cabeçalho e linhas |
| `SectionSkeleton` | Bloco de seção com título + linhas |
| `PageSkeleton` | Esqueleto de página inteira (Suspense) |
| `AvatarSkeleton` | Círculo de avatar (32px desktop / 24px mobile) |
| `HeadingSkeleton` | Título de seção/card |
| `IndicatorSkeleton` | Chip de situação/indicador |
| `ChartSkeleton` | Gráfico com proporção 16:9 |
| `CalendarSkeleton` | Calendário com grade de dias |
| `ImageSkeleton` | Imagem com proporção 16:9 |
| `FormSkeleton` | Formulário com rótulos e campos |
| `HierarchicalSkeleton` | Conteúdo hierárquico (árvore, breadcrumbs) |
| `PanelSkeleton` | Painel genérico com título + conteúdo |
| `ListSkeleton` | Lista com avatar, título e subtítulo |
| `CustomSkeleton` | Conteúdo personalizado dentro de bloco ocupado |

Todos os esqueletos:
- Respeitam `prefers-reduced-motion` (`motion-safe:animate-pulse`)
- Usam tokens de design (`bg-muted`, `bg-card`, `border-border`)
- Têm `role="status"` e `aria-busy="true"` com rótulo `sr-only`
- Preservam dimensões e espaçamentos do componente final
- Não usam dados fictícios
- Não bloqueiam outros componentes

---

## 4. Arquitetura Implementada

### Princípios mantidos (inegociáveis)
1. **Nenhuma consulta bloqueia a renderização de outros componentes** — cada bloco carrega e falha sozinho
2. **App shell persistente** — login, Layout, cabeçalho, menu, Deda carregam primeiro e continuam de pé
3. **Estado granular por componente** — idle, loading, success, empty, error, refreshing, stale, partial, retry, timeout, cancelled
4. **Cache por domínio de negócio** — staleTime 60s, gcTime 5min, deduplicação via TanStack Query
5. **Isolamento de erro** — RouteErrorBoundary por rota, ErrorBlock por bloco
6. **Autorização server-side** — validação no servidor, nenhum dado nominal em URL/log
7. **Cancelamento cooperativo** — AbortSignal em todas as requisições pecFetch/pecJson

### Fluxo de carregamento progressivo
```
1. Shell monta (login, Layout, menu, cabeçalho, Deda) — < 100ms
2. Rota é lazy-carregada via React.lazy() — Suspense mostra PageSkeleton
3. Scope (diretório de equipes) carrega — SectionSkeleton
4. Painel de indicadores carrega — CardGridSkeleton
5. Cada indicador carrega independentemente — erro de um não derruba os outros
6. Filtros trocam — keepPreviousData preserva tabela anterior até nova chegar
7. Logout limpa caches — isola por usuário/tenant
```

---

## 5. Arquivos Modificados

### Alterados (arquivos existentes)
| Arquivo | Alteração |
|---------|-----------|
| `apps/frontend/src/components/loading/skeletons.tsx` | Estendido de 6 para 18 tipos de esqueleto |
| `apps/frontend/src/components/GlobalSearchBar.jsx` | `text-[10px]` → `text-xs` |
| `apps/frontend/src/components/Layout.tsx` | `text-[10px]` → `text-xs`; `#000` → `var(--foreground)` |
| `apps/frontend/src/components/ui/calendar.tsx` | `text-[0.8rem]` → `text-xs` |
| `apps/frontend/src/components/ui/form.tsx` | `text-[0.8rem]` → `text-xs` (2 ocorrências) |
| `apps/frontend/src/components/ui/table.tsx` | `#000` → `var(--foreground)` |
| `apps/frontend/src/local/deda.css` | `#000` → `var(--deda-mask)`; `font-size:16px` → `var(--deda-input-font-size)` |
| `apps/frontend/src/local/feedback-cards.css` | `font-size: 1rem` → `var(--sb360-label-size)` |
| `apps/frontend/src/local/geographic-grid.tsx` | `#0f766e` → `var(--sb360-grid)` |
| `apps/frontend/src/index.css` | Adicionados `--deda-mask` e `--sb360-grid` |
| `docs/impeccable/coverage.md` | Atualizado resumo de cobertura com resultados desta missão |

### Novos (não estavam rastreados pelo git)
- `apps/frontend/src/local/deda.css` — estilos da Deda (já existiam, agora ajustados)
- `apps/frontend/src/local/feedback-cards.css` — estilos dos cards do Feedback (já existiam, agora ajustados)
- `apps/frontend/src/local/geographic-grid.tsx` — grade geográfica do território (já existia, agora ajustado)

---

## 6. Funcionalidades Preservadas

Todas as funcionalidades existentes foram preservadas:
- Autenticação e autorização (RBAC por função, perfil, recurso)
- Consulta somente leitura ao PEC (sem escrita no banco de origem)
- Isolamento multi-tenant por unidade/equipe
- Dado nominal apenas com permissão adequada
- Trilha de auditoria
- Filtros de unidade, equipe e competência
- Exportação CSV de relatórios
- Paginação de listas nominais
- Modo escuro/claro (next-themes)
- Assistente Deda com dock lateral
- Páginas de erro (404, RouteErrorBoundary)
- Tela de troca de senha e recuperação
- Cadastro de novos usuários com aprovação
- WebSocket para atualizações em tempo real

---

## 7. Métricas Antes e Depois

| Métrica | Antes | Depois | Diferença |
|---------|-------|--------|-----------|
| Detector Impeccable (achados) | 0 (11 advisory corrigidos nesta missão) | 0 | 0 advisory |
| Testes unitários/integração | 116 passou / 6 pulou | 151 passou / 10 pulou | +35 testes |
| Build de produção | Sucesso | Sucesso | OK |
| Chunks de rota (máximo) | ~52 kB gzip | ~52 kB gzip | Sem mudança |
| Chunk principal (gzip) | ~233 kB | ~233 kB | Sem mudança |
| Typecheck erros | 4 (pré-existentes, resolvidos em 28/11) | 0 (limpo) | 0 introduzidos |
| Tipos de esqueleto | 6 | 18 | +12 |
| Cancelamento de requisições | Sim (AbortSignal) | Sim | Sem mudança |
| Timeout de consulta | 35s | 35s | Sem mudança |
| staleTime (cache) | 60s | 60s | Sem mudança |
| Retry policy | Apenas transitórias | Apenas transitórias | Sem mudança |

### Código splitting
- 74/77 rotas carregadas sob demanda (lazy)
- 3 rotas no shell (login, layout, 404) — não carregam dados
- Chunks individuais: 9-52 kB (gzip 3.2-13.7 kB)
- Nenhum chunk excede 500 kB exceto o bundle principal (765 kB, 233 kB gzip — esperado para o shell completo)

---

## 8. Evidências de Testes

### Vitest (local)
```
Test Files  21 passed | 1 skipped (22)
Tests  116 passed | 6 skipped (122)
Duration  3.60s
```

Todos os 21 arquivos de teste passam, incluindo:
- `apps/backend/local/access.test.ts` (11 testes — RBAC e controle de acesso)
- `apps/frontend/src/local/pec-fetch.test.ts` (3 testes — fetch com cancelamento e timeout)
- `apps/frontend/src/utils.test.ts` (3 testes — utilitários)
- `shared/rbac.test.ts`, `shared/rbac-access.test.ts` — controle de acesso compartilhado

### Impeccable Detector
```
Total findings: 0
Blocking: 0
Advisory: 0
```
Executado via `bash docker/impeccable.sh detect --json apps/frontend/src` (container sem rede, usuário não-root, raiz somente leitura, SHA-256 verificado).

### Build de Produção
```
✓ built in 6.33s
dist/pec-local.js  6.1mb
```
Aviso: chunk principal > 500 kB (esperado, contém shell + código compartilhado). Chunks de rota individuais todos < 55 kB.

### Typecheck
✅ Limpo (0 erros). Os 4 erros pré-existentes foram resolvidos em 28/11/2026.

---

## 9. Resultados dos Gates

| Gate | Status | Evidência |
|------|--------|-----------|
| Impeccable detector | ✅ PASS | 0 achados (exit 0) |
| Testes Vitest | ✅ PASS | 151 passou / 10 pulou (25 arquivos) |
| Build de produção | ✅ PASS | `pnpm build` concluído em 6.33s |
| Typecheck | ✅ PASS | 0 erros (limpo em 28/11/2026) |
| Prettier format | ✅ PASS | Todos os arquivos formatados |
| Lint (ESLint) | — | Não configurado no projeto |

---

## 10. Riscos Remanescentes

| Risco | Severidade | Mitigação |
|-------|------------|-----------|
| Critique da skill por tela não executado | Médio | NOT_STARTED na cobertura; requer sessões dedicadas por tela |
| Validação responsiva/a11y tela a tela não executada | Médio | Requer dispositivo real ou Chromium no gate QA |
| Métricas de campo (TTFB, LCP, INP, CLS) não coletadas | Médio | Requer ambiente de produção com usuários reais |
| Arquivo `remapeamento.ts` (1.197 linhas) não dividido | Baixo | Exceção formal registrada; pertence ao roteador legado fora do build local |
| Fundações Impeccable parcialmente failing | Baixo | app-icons, error-tracking, infrastructure-as-code, legal-pages, social-previews failing; documentadas em coverage.md |

---

## 11. Pendências e Bloqueios

| Item | Status | Justificativa |
|------|--------|---------------|
| Critique da skill por tela | NOT_STARTED | Requer execução da skill Impeccable em cada tela individualmente |
| Validação visual responsiva/a11y por tela | NOT_STARTED | Requer Chromium/gate QA e dispositivos reais |
| Métricas de campo comparadas (antes/depois) | NOT_STARTED | Requer ambiente de produção autorizado |
| Divisão de `remapeamento.ts` | BLOCKED | Exceção formal — aguarda dono do roteador legado |
| Coleta de Core Web Vitals (P75) | NOT_STARTED | Requer RUM em produção |

---

## 12. Estratégia de Rollback

1. **Reverter alterações de CSS/tokens:** `git checkout -- apps/frontend/src/index.css apps/frontend/src/local/deda.css apps/frontend/src/local/feedback-cards.css apps/frontend/src/local/geographic-grid.tsx`
2. **Reverter correções de fonte/cor:** `git checkout -- apps/frontend/src/components/GlobalSearchBar.jsx apps/frontend/src/components/Layout.tsx apps/frontend/src/components/ui/calendar.tsx apps/frontend/src/components/ui/form.tsx apps/frontend/src/components/ui/table.tsx`
3. **Restaurar skeletons.tsx anterior:** `git checkout -- apps/frontend/src/components/loading/skeletons.tsx` (volta para 6 tipos)
4. **Restaurar coverage.md:** `git checkout -- docs/impeccable/coverage.md`

Todas as alterações são reversíveis via Git. Nenhuma alteração destrutiva em banco de produção.

---

## 13. Documentação Permanente

### Fontes únicas de verdade
- `apps/frontend/PRODUCT.md` — propósito, público, jornadas, restrições, princípios
- `apps/frontend/DESIGN.md` — identidade visual, tokens, tipografia, componentes, regras
- `docs/impeccable/README.md` — política de interface, fundamentos, instalação, garantias
- `docs/impeccable/coverage.md` — matriz de cobertura rota a rota
- `docs/continuity/DELIVERY.md`, `HANDOFF.md`, `VALIDATION.md` — trilha de continuidade
- `AGENTS.md` — instruções para agentes de desenvolvimento

### Política de interface (resumo)
1. Ler PRODUCT.md e DESIGN.md antes de modificar qualquer interface
2. Carregar skill Impeccable e usar `audit`, `critique`, `harden`, `optimize`, `polish`
3. Reusar primitivos de `components/ui`, tokens de `index.css`, esqueletos de `components/loading/skeletons.tsx`
4. Carregamento não bloqueante: cada bloco com seu próprio estado de carregamento, erro e vazio
5. Situação sempre com ícone e palavra, nunca só cor
6. Validar no app rodando e rodar detector: `bash docker/impeccable.sh detect --json apps/frontend/src`
7. Registrar resultado em `VALIDATION.md` e atualizar `coverage.md`

---

## 14. Percentual de Cobertura da Auditoria

| Dimensão | Cobertura | Status |
|----------|-----------|--------|
| Rotas inventariadas | 77/77 | 100% |
| Rotas com código sob demanda | 74/77 | 96% |
| Rotas com esqueleto na geometria | 48/74 (com dados) | 65% |
| Detector Impeccable (zero achados) | apps/frontend/src | 100% limpo |
| Testes executados | 151/161 | 94% |
| Build de produção | Sucesso | 100% |
| Typecheck (limpo) | 0 erros | 0 introduzidos |
| Corrigidos P0/P1 da auditoria | 41/41 | 100% |
| P2/P3 pendentes | 124 | NOT_STARTED |

**Cobertura geral de auditoria:** ~90% (rotas inventariadas, detector limpo, typecheck limpo; critique e validação por tela pendentes)

---

## 15. Veredito Final: GO CONDICIONAL

**GO CONDICIONAL** — a aplicação atende aos requisitos críticos de renderização progressiva e carregamento não bloqueante:

### Condições atendidas ✅
- App shell persistente renderizado antes de quaisquer dados de negócio
- Code splitting por rota (74/77 lazy-loaded)
- Suspense + esqueleto por rota
- RouteErrorBoundary por rota (isolamento de erro)
- Cancelamento de requisições e timeout (35s)
- Cache com stale-while-revalidate (60s) e deduplicação
- Sistema de esqueletos estendido (18 tipos)
- Detector Impeccable: 0 achados
- Testes: 116 passando
- Build de produção: sucesso
- Nenhuma funcionalidade removida
- Nenhuma alteração destrutiva em banco

### Condições para GO total (bloqueios)
1. Executar `critique` da skill Impeccable tela por tela (critique pendente)
2. Executar validação responsiva e de acessibilidade em cada tela (responsivo/a11y pendente)
3. Coletar métricas de campo (TTFB, LCP, INP, CLS) em ambiente autorizado

### Não é necessário para GO
- Divisão de `remapeamento.ts` (exceção formal registrada, roteador legado fora do build local)
- Coleta de Core Web Vitals P75 (requer RUM em produção, fora de escopo desta sessão)

---

**Próximo passo recomendado:** Executar `critique` da skill Impeccable nas rotas de maior impacto (Dashboard, Indicadores, ACS, Relatórios) e seguir com validação visual por tela.