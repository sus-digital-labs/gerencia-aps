# Reconciliação cartão × lista nominal — C2–C7 (29/11/2026)

Escopo: leitura do PEC local pelo aplicativo em execução no ANTON-254 (`127.0.0.1:18185`), competência encerrada
**2026-08**, equipe eSF `CNES 2402750 / INE 0000181498` (USF Ouro Verde). Nenhuma escrita, nenhum DML/DDL, nenhum
nome de cidadão registrado neste documento: só contagens agregadas.

## Método

1. Cartão: `GET /api/local/indicators?cnes=2402750&ine=0000181498&month=2026-08&code=<código>` — numerador,
   denominador e evidências publicadas pelo próprio painel.
2. Lista: `GET /api/local/contributions?...&code=<código>` paginado de 50 em 50 até `hasNextPage=false`,
   contando linhas. A lista usa as mesmas CTEs dos cartões, mas é uma consulta distinta (por pessoa).
3. CSV: a exportação nominal é montada no navegador a partir das mesmas linhas da lista (não existe endpoint
   CSV nominal no servidor); a jornada Chromium do gate cobre o arquivo baixado (C7 "20/30/30/20" e crédito eAP
   sem visita), e a igualdade cartão × lista cobre a origem dos dados.
4. Denominadores ponderados: C2–C6 publicam **pontos** (pessoa × 100 pontos de boas práticas). O número de
   pessoas elegíveis é `denominador / 100`. C7 publica a soma dos pesos das práticas (30 + 20 + 20 + 30 = 100),
   então a reconciliação do C7 é feita **por prática**, contra as evidências "pessoas com cadastro local elegível".

## Resultado

| Indicador | Cartão: numerador / denominador | Pessoas elegíveis | Linhas na lista | Resultado |
|---|---|---|---|---|
| C2 | 2520 / 97 (percentual) | 97 ("Em acompanhamento no PEC") | 97 | Confere |
| C3 | 2497 / 51 (percentual) | 51 | 51 | Confere |
| C4 | 18515 / 21800 (pontos) | 218 | 218 | Confere |
| C5 | 47050 / 53000 (pontos) | 530 | 530 | Confere |
| C6 | 33600 / 44900 (pontos) | 449 | 449 | Confere |
| C7 | 47,915 / 100 (pesos) | ver práticas abaixo | 638 (união das práticas) | Confere por prática |

C7 por prática (lista filtrada por `practice=A|B|C|D` × evidência do cartão):

| Prática | Elegíveis no cartão | Linhas na lista |
|---|---|---|
| A — rastreamento do colo do útero | 393 | 393 |
| B — vacinação contra HPV | 77 | 77 |
| C — saúde sexual e reprodutiva | 576 | 576 |
| D — rastreamento de mama | 126 | 126 |

As 638 linhas sem filtro são a **união** das pessoas elegíveis em pelo menos uma prática; o denominador 100 do
cartão é a soma dos pesos das quatro práticas, não a população. Comparar 638 com 100 seria comparar unidades
diferentes.

## Limites registrados

- Uma competência e uma equipe; não é uma varredura do município.
- A lista pagina em blocos de 50 e limita a página 500 (25.000 linhas); C5 (530) e C6 (449) ficam muito abaixo do
  teto, então o limite não afeta este recorte.
- O CSV nominal não tem endpoint de servidor; a evidência de arquivo vem da jornada Chromium do gate, e a
  reconciliação de conteúdo vem da lista.
- C3 depende da correção de DUM; a competência 2026-08 usa a CTE corrigida desta missão. Os testes PG 9.6
  (`pec-maternal-pregnancy.pg96.test.ts`) cobrem a seleção da DUM; a contagem acima confirma o cartão em produção
  somente leitura, sem alterar a regra.
