# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Profissionais da Atenção Primária à Saúde (APS) de um município — enfermagem (a enfermeira responde pela unidade), agentes comunitários de saúde (ACS), medicina, odontologia, eMulti, vacinação, recepção — e a gestão municipal (coordenação de unidade, coordenações de imunização e vigilância, secretaria e administração do e-SUS PEC). O trabalho é agir sobre os dados da própria população: conferir indicadores do Brasil 360 (C1–C7, B1–B6, M1–M2, CVAT1–CVAT6), achar quem está pendente nas listas nominais, acompanhar visitas dos ACS, gerar relatórios de produção, BPA, RAS e imunização, aprovar cadastros de colegas e pedir suporte.

Confirmado pelo titular em 27/11/2026: os dois públicos usam no dia a dia, em todos os contextos — computador compartilhado na UBS durante o turno, celular em campo no território (tela pequena, rede instável) e notebook ou projeção em reuniões de equipe e da secretaria. Toda tela precisa funcionar bem em celular e em desktop.

## Product Purpose

Transformar o que já está registrado no PEC do município em decisão e ação na própria semana: indicadores com a regra oficial e a evidência por cidadão, listas nominais para busca ativa, visitas por ACS, relatórios prontos para conferência e exportação. Sucesso é a equipe saber quem precisa de atenção, por quê e o que fazer, sem depender de planilha ou de esperar o retorno federal.

## Positioning

Lê a cópia local do PEC do próprio município (réplica somente leitura), então mostra o retrato da população vinculada com nome, unidade e equipe, no escopo de cada profissional — o que um painel federal ou genérico não entrega. Reproduz a metodologia dos indicadores do Brasil 360 com evidência por cidadão e explica a diferença entre o resultado local e o publicado. Tem a assistente Deda (Deda Saúde 1.0), que orienta pelo aplicativo e responde com dados e links já filtrados.

## Operating Context

- Dados: réplica do PEC (PostgreSQL 9.6), lida em transações somente leitura; o processamento interno do PEC alimenta as tabelas de fatos e pode atrasar em relação às fichas recebidas — o painel avisa até quando os dados foram processados.
- Acesso: conta própria criada pelo CPF e validada no PEC, aprovada pela administração ou pela enfermeira da unidade; perfil RBAC por função; recorte de unidade e equipe pela lotação no PEC; dado nominal só para quem tem a permissão e o recurso no PEC, com trilha de auditoria.
- Rotinas: competência mensal (fechada ou aberta), unidade (CNES) e equipe (INE) como filtros universais; busca ativa a partir das listas; reuniões de equipe com o painel projetado; correções e dúvidas enviadas à gestão pela Deda.
- Implantação: perfil local em Docker no servidor do município, publicado em domínio HTTPS por proxy reverso.

## Capabilities and Constraints

- Telas: Dashboard, Feedback (módulos do e-SUS), Vínculos e acompanhamento (CVAT), detalhe de indicador com lista nominal, Gestão ACS, Território, Vigilância, Relatórios, Saúde da Mulher, Análises, Qualidade de Dados, Gamificação, Equipes, Configurações, administração (usuários, permissões, aprovação de cadastros, auditoria, sincronização).
- Restrições: nunca escrever no PEC; nunca expor CPF ou dado nominal fora do escopo e da permissão; nenhum dado nominal em URL, log ou resposta da assistente; desempenho com consultas pesadas no PEC (CTEs de indicadores) sem travar o resto da tela.
- Terminologia do SUS e do e-SUS APS é a do usuário: competência, CNES, INE, CBO, microárea, CI/CDT, busca ativa, lista nominal, lotação.
- Em aberto: processamento do PEC de origem atrasado desde 25/09/2026 (fora do escopo do produto).

## Brand Commitments

Identidade oficial Saúde Brasil 360, confirmada como obrigatória pelo titular em 27/11/2026: logo Saúde Brasil 360 (`apps/frontend/src/assets/brand/`), faixa nas quatro cores (verde, azul, amarelo, vermelho), azul institucional #183EFF e a família Open Sans. Ajustes acontecem dentro dessa identidade; ela não é trocada. A assistente se chama Deda (símbolo oficial em `deda-simbolo.svg`), exibida como "Deda Saúde 1.0". Voz: português do Brasil, direta e respeitosa, no vocabulário do SUS, sem jargão técnico de software.

## Evidence on Hand

- Dados reais do município na réplica do PEC; dados sintéticos de teste em `docker/qa/pec-local.sql`.
- Regras dos indicadores e documentação de domínio em `docs/13-saude-brasil-360/`.
- Não há depoimentos, clientes, métricas de uso ou números de impacto publicados: não inventar.

## Product Principles

1. O dado leva à ação: cada número abre a lista ou o caminho para agir sobre ele.
2. Escopo e privacidade primeiro: cada pessoa vê só o que a lotação e o perfil permitem, e o dado nominal deixa rastro.
3. Honestidade sobre a fonte: dizer de onde vem o número, até quando ele vai e quando difere do federal.
4. Nada trava: uma consulta lenta não impede o uso do resto da tela.
5. Funciona onde o trabalho acontece: na UBS, no território pelo celular e na reunião.

## Accessibility & Inclusion

WCAG 2.2 AA como alvo. Computadores compartilhados e celulares de entrada em campo: alvos de toque adequados, contraste legível em tela ao sol, sem depender só de cor para situação (ícone e palavra), navegação por teclado e leitor de tela nas jornadas críticas, respeito a movimento reduzido.
