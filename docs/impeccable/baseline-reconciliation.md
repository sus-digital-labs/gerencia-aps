# Rastreabilidade dos 50 avisos da baseline

Fonte: [detector-baseline-2026-11-27.json](detector-baseline-2026-11-27.json) e [removed-dead-files-2026-11-27.txt](removed-dead-files-2026-11-27.txt). Detector depois das mudanças: 0 achados.

**Totais:** 38 removidos com código morto; 12 corrigidos em código ativo (5 pela fonte oficial, 7 por edição). Correção do relatório anterior: o número intermediário "43 removidos + 7 corrigidos" contou os 5 avisos de fonte em arquivos ativos como se fossem de código removido; o correto é 38 + 12.

| # | Regra | Arquivo:linha | Destino |
|---|---|---|---|
| 0 | ai-color-palette | `apps/frontend/src/components/acs/ACSAuditLog.tsx`:86 | removido com o arquivo morto |
| 1 | ai-color-palette | `apps/frontend/src/components/acs/ACSGoalsManager.tsx`:126 | removido com o arquivo morto |
| 2 | ai-color-palette | `apps/frontend/src/components/acs/ACSPerformanceDashboard.tsx`:259 | removido com o arquivo morto |
| 3 | ai-color-palette | `apps/frontend/src/components/acs/ACSVisitHistory.tsx`:145 | removido com o arquivo morto |
| 4 | ai-color-palette | `apps/frontend/src/components/acs/TaskBulkAssignment.tsx`:237 | removido com o arquivo morto |
| 5 | ai-color-palette | `apps/frontend/src/components/acs/VisitsSummaryTable.tsx`:87 | removido com o arquivo morto |
| 6 | ai-color-palette | `apps/frontend/src/components/dashboard/VaccinationCoverage.tsx`:70 | removido com o arquivo morto |
| 7 | ai-color-palette | `apps/frontend/src/components/dashboard/VaccinationCoverage.tsx`:25 | removido com o arquivo morto |
| 8 | ai-color-palette | `apps/frontend/src/components/data-quality/MissingCPFList.tsx`:139 | removido com o arquivo morto |
| 9 | ai-color-palette | `apps/frontend/src/components/gamification/BadgeCard.tsx`:31 | removido com o arquivo morto |
| 10 | ai-color-palette | `apps/frontend/src/components/gamification/BadgeCard.tsx`:34 | removido com o arquivo morto |
| 11 | ai-color-palette | `apps/frontend/src/components/gamification/BadgeCard.tsx`:41 | removido com o arquivo morto |
| 12 | ai-color-palette | `apps/frontend/src/components/gamification/BadgeCard.tsx`:47 | removido com o arquivo morto |
| 13 | ai-color-palette | `apps/frontend/src/components/gamification/Leaderboard.tsx`:58 | removido com o arquivo morto |
| 14 | ai-color-palette | `apps/frontend/src/components/notifications/NotificationSettings.tsx`:73 | removido com o arquivo morto |
| 15 | ai-color-palette | `apps/frontend/src/components/ranking/TitlesRanking.tsx`:56 | removido com o arquivo morto |
| 16 | ai-color-palette | `apps/frontend/src/components/reports/BPAReport.tsx`:252 | removido com o arquivo morto |
| 17 | ai-color-palette | `apps/frontend/src/components/reports/BPAReport.tsx`:268 | removido com o arquivo morto |
| 18 | ai-color-palette | `apps/frontend/src/components/reports/BPAReport.tsx`:159 | removido com o arquivo morto |
| 19 | ai-color-palette | `apps/frontend/src/components/reports/IncidenceReport.tsx`:181 | removido com o arquivo morto |
| 20 | ai-color-palette | `apps/frontend/src/components/reports/ProductionReport.tsx`:222 | removido com o arquivo morto |
| 21 | ai-color-palette | `apps/frontend/src/components/reports/RASReport.tsx`:238 | removido com o arquivo morto |
| 22 | ai-color-palette | `apps/frontend/src/components/settings/AuditLogs.tsx`:131 | removido com o arquivo morto |
| 23 | ai-color-palette | `apps/frontend/src/components/settings/PermissionsManager.tsx`:134 | removido com o arquivo morto |
| 24 | ai-color-palette | `apps/frontend/src/components/settings/PermissionsManagerV2.tsx`:318 | removido com o arquivo morto |
| 25 | ai-color-palette | `apps/frontend/src/components/settings/UserManagement.tsx`:140 | removido com o arquivo morto |
| 26 | ai-color-palette | `apps/frontend/src/components/territory/AreaStatsCard.tsx`:94 | removido com o arquivo morto |
| 27 | ai-color-palette | `apps/frontend/src/components/territory/TerritoryMap.tsx`:231 | removido com o arquivo morto |
| 28 | overused-font | `apps/frontend/src/local/deda.css`:3 | corrigido: fonte oficial pelo token --sb360-font (Open Sans empacotada) |
| 29 | overused-font | `apps/frontend/src/local/deda.css`:86 | corrigido: fonte oficial pelo token --sb360-font (Open Sans empacotada) |
| 30 | overused-font | `apps/frontend/src/local/deda.css`:96 | corrigido: fonte oficial pelo token --sb360-font (Open Sans empacotada) |
| 31 | gradient-text | `apps/frontend/src/local/deda.css`:42 | corrigido: texto 'sintetizando' com pulsação de opacidade |
| 32 | overused-font | `apps/frontend/src/local/feedback-cards.css`:2 | corrigido: fonte oficial pelo token --sb360-font (Open Sans empacotada) |
| 33 | overused-font | `apps/frontend/src/local/feedback-cards.css`:10 | corrigido: fonte oficial pelo token --sb360-font (Open Sans empacotada) |
| 34 | ai-color-palette | `apps/frontend/src/local/reports.tsx`:287 | corrigido: cabeçalho de relatórios plano com faixa SB360 |
| 35 | ai-color-palette | `apps/frontend/src/local/reports.tsx`:291 | corrigido: cabeçalho de relatórios plano com faixa SB360 |
| 36 | border-accent-on-rounded | `apps/frontend/src/local/users.tsx`:277 | corrigido: contadores planos com marcador de situação |
| 37 | border-accent-on-rounded | `apps/frontend/src/local/users.tsx`:281 | corrigido: contadores planos com marcador de situação |
| 38 | border-accent-on-rounded | `apps/frontend/src/local/users.tsx`:285 | corrigido: contadores planos com marcador de situação |
| 39 | border-accent-on-rounded | `apps/frontend/src/local/users.tsx`:289 | corrigido: contadores planos com marcador de situação |
| 40 | ai-color-palette | `apps/frontend/src/pages/CustomReports.tsx`:71 | removido com o arquivo morto |
| 41 | ai-color-palette | `apps/frontend/src/pages/DashboardNew.tsx`:143 | removido com o arquivo morto |
| 42 | ai-color-palette | `apps/frontend/src/pages/Gamification.tsx`:85 | removido com o arquivo morto |
| 43 | ai-color-palette | `apps/frontend/src/pages/Gamification.tsx`:87 | removido com o arquivo morto |
| 44 | ai-color-palette | `apps/frontend/src/pages/HealthInsights.tsx`:7 | removido com o arquivo morto |
| 45 | ai-color-palette | `apps/frontend/src/pages/HealthInsights.tsx`:9 | removido com o arquivo morto |
| 46 | overused-font | `apps/frontend/src/pages/RemapeamentoInteligente.tsx`:221 | removido com o arquivo morto |
| 47 | ai-color-palette | `apps/frontend/src/pages/TerritoryMapping.tsx`:142 | removido com o arquivo morto |
| 48 | ai-color-palette | `apps/frontend/src/pages/TerritoryMapping.tsx`:144 | removido com o arquivo morto |
| 49 | ai-color-palette | `apps/frontend/src/pages/TerritoryRemapping.tsx`:329 | removido com o arquivo morto |

## Arquivos classificados como mortos

- Analisados: 211 arquivos em `components/`, `pages/`, `local/` e `hooks/`.
- Sem consumidor em nenhum perfil de build: 146.
- Removidos: 102 ([lista](removed-dead-files-2026-11-27.txt)).
- Mantidos: 44 — 41 primitivos de `components/ui` (biblioteca oficial, reaproveitada pelos esqueletos e telas futuras); `components/Layout.tsx` (trabalho em andamento de outra sessão, modificado antes desta missão); `components/GlobalSearchBar.jsx` e `GlobalSearchBar.tsx` (importados por esse `Layout.tsx` mantido). Nenhum foi reclassificado como vivo.
