# Reconciliação cartão × lista nominal — C2–C7 (29/11/2026)

## Retificação pós-integração — 29/11/2026, 20:25–20:33 BRT

Depois que a `main` passou a conter os commits do Antigravity (`aeda56f`…`0b08ebe`) e o artefato
`858e0b5d35c8dc7391d` foi construído a partir dela, a medição foi repetida na réplica PEC somente leitura
(`BEGIN READ ONLY ISOLATION LEVEL REPEATABLE READ`, uma transação para cartão e lista), competência `2026-08`,
CNES `2402750`, INE `0000181498`, com os **parâmetros reais de produção**:

- cartão crônico: `chronicCareQuery` com a janela `assessmentCompetences` (`2026-05`..`2026-08`);
- lista crônica: `chronicCareNominalQuery` com **um único mês**. O CTE `latest_link` do modo nominal colapsa a
  série no primeiro mês da janela; passar quatro meses mede maio, não agosto. Foi esse parâmetro errado que
  produziu a comparação inválida registrada abaixo;
- cartão de C7: `preventiveCareSql` com a mesma janela de quatro meses; lista: `preventiveCareNominalSql` de um mês.

| Indicador | Cartão | Lista (total) | Conjuntos | Resultado |
|---|---|---|---|---|
| C2 | 2520 / 97 = 25,9794% | 97 (2520 pontos) | 97 = 97 | Confere |
| C3 | 2497 / 51 = 48,9608% | 51 (2497 pontos) | 51 = 51 | Confere |
| C4 | 18515 / 21800 = 84,9312% | 218 | 218 = 218, interseção 218, sem duplicatas | Confere |
| C5 | 47050 / 53000 = 88,7736% | 530 | 530 = 530, interseção 530, sem duplicatas | Confere |
| C6 | 33600 / 44900 = 74,8330% | 449 | 449 = 449, interseção 449, sem duplicatas | Confere |
| C7 | 47,9152 pontos ponderados / 100 (pesos A 20, B 30, C 30, D 20) | 638 (união) | A 393/126, B 77/44, C 576/230, D 126/78; interseção por prática igual à cardinalidade; união 638 = 638 | Confere |

A API instalada confirma os mesmos valores: `GET /api/local/indicators` devolve C4 `18515/21800` e C7 `47,9152`;
`GET /api/local/contributions` devolve `total` 218 (C4), 530 (C5), 449 (C6) e 638 (C7), com
`practiceSummary.A = { weight: 20, eligible: 393, met: 126 }`.

**Reclassificação da evidência anterior.** Os números 209/17875 (C4), 514/45800 (C5), 450/32925 (C6) e 45,03 (C7)
foram medidos às 15:12–15:25, quando o serviço ainda rodava o artefato anterior à integração (`bdb1…`, código
`2668a83`), e/ou em execuções separadas que não comparavam o mesmo código, a mesma janela e o mesmo instante.
Eles não descrevem divergência entre cartão e lista no código atual: são **coincidência histórica** de versões
diferentes e ficam registrados abaixo apenas como histórico.


Escopo: leitura do PEC local pelo aplicativo em execução no ANTON-254 (`127.0.0.1:18185`), competência encerrada
**2026-08**, equipe eSF `CNES 2402750 / INE 0000181498` (USF Ouro Verde), `sourceThrough` **2026-09-24**. Nenhuma
escrita, nenhum DML/DDL, nenhum nome de cidadão registrado neste documento: só contagens agregadas.

## Método

1. Cartão: `GET /api/local/indicators?cnes=2402750&ine=0000181498&month=2026-08&code=<código>` — numerador,
   denominador, valor e evidências publicadas pelo painel (`calculatedAt` registrado abaixo).
2. Lista: `GET /api/local/contributions?...&code=<código>` paginado de 50 em 50 até `hasNextPage=false`,
   contando linhas e somando `numerator` por linha.
3. CSV: a exportação nominal é montada no navegador a partir das mesmas linhas da lista (não existe endpoint
   CSV nominal no servidor); a jornada Chromium do gate cobre o arquivo baixado.
4. Medição: **29/11/2026, 15:12–15:25 (BRT)** (listas de C2/C3 remedidas às 15:21–15:22; C5 remedido com páginas de 50 às 15:25). O cartão é servido pelo cache de 300 s do painel; a consulta
   registrada foi recalculada às `18:12:02Z` (`calculatedAt`).

## Unidades de cada indicador

Os indicadores não publicam a mesma unidade; comparar numerador/denominador sem normalizar produz conclusões erradas.

- **C2 e C3 (desenvolvimento infantil e gestação/puerpério):** `unit = "percent"`. O numerador é a **soma de pontos**
  de boas práticas (até 100 por pessoa) e o denominador é o **número de pessoas elegíveis**; o valor é pontos por
  pessoa (0–100, exibido como percentual). Pessoas elegíveis = denominador, não `denominador / 100`.
- **C4, C5 e C6 (diabetes, hipertensão, pessoa idosa):** numerador e denominador em **pontos** (pessoa × 100
  pontos de boas práticas); pessoas elegíveis = `denominador / 100`; o valor é o percentual de pontos obtidos.
- **C7 (prevenção do câncer):** o numerador é a **soma ponderada** das quatro práticas, com os pesos reais do
  código (`shared/indicator-practices.ts`): **A 20, B 30, C 30, D 20 = 100**; o denominador é o peso total (100);
  o valor é o percentual ponderado. A lista sem filtro é a **união** de pessoas elegíveis em pelo menos uma
  prática e não é comparável ao denominador 100.

## Resultado — cartão × lista no mesmo recorte

| Indicador | Cartão: numerador / denominador → valor | Pessoas no cartão | Lista: linhas | Lista: soma de pontos | Resultado |
|---|---|---|---|---|---|
| C2 | 2520 / 97 → 26,0% | 97 | 97 | 2520 | Confere (lista remedida às 15:21) |
| C3 | 2497 / 51 → 49,0% | 51 | 51 | 2497 | Confere (lista remedida às 15:22) |
| C4 | 17875 / 20900 pontos → 85,5% | 209 | 218 | 18515 | **Diverge** (+9 pessoas, +640 pontos na lista) |
| C5 | 45800 / 51400 pontos → 89,1% | 514 | 530 | 47050 | **Diverge** (+16 pessoas, +1250 pontos na lista) |
| C6 | 32925 / 45000 pontos → 73,2% | 450 | 449 | 33600 | **Diverge** (−1 pessoa, +675 pontos na lista) |
| C7 | 45,03 pontos ponderados / 100 (pesos A 20, B 30, C 30, D 20) → 45,0% | ver práticas | 638 (união) | — | **Diverge por prática** (abaixo) |

O cartão de C2 e C3 respondeu `API_UNAVAILABLE` às 15:12; os numeradores/denominadores da tabela são os da
medição de 13h, quando a fonte respondeu. As **listas** foram remedidas às 15:21–15:22 e somam exatamente esses
numeradores (2520 pontos em 97 linhas; 2497 em 51), por isso o resultado é **Confere** para C2/C3.

C7 por prática (evidência "pessoas com cadastro local elegível" × lista filtrada por `practice=A|B|C|D`):

| Prática | Cartão | Lista | Resultado |
|---|---|---|---|
| A — rastreamento do colo do útero | 391 | 393 | **Diverge** (+2 na lista) |
| B — vacinação contra HPV | 77 | 77 | Confere |
| C — saúde sexual e reprodutiva | 560 | 576 | **Diverge** (+16 na lista) |
| D — rastreamento de mama | 124 | 126 | **Diverge** (+2 na lista) |

A união de 638 linhas da lista continua sendo a união das pessoas elegíveis em ao menos uma prática; o
denominador 100 do cartão é a soma dos pesos das quatro práticas, não a população. Comparar 638 com 100 seria
comparar unidades diferentes.

## Divergência encontrada e estado

As listas nominais de C4–C7 (e as evidências do cartão de C7) contam mais pessoas do que o denominador do cartão
depois da consolidação das regras C2–C7 (commit `62f4801`). O cartão e a lista usam consultas SQL distintas
(`chronicCareQuery` com o modo de evidência × `chronicCareNominalQuery` no modo nominal): a consolidação mudou a
elegibilidade publicada pelo cartão, mas a consulta nominal não recebeu o mesmo filtro. Exemplo: C4 tem 218
pessoas e 18515 pontos na lista, contra 209 pessoas e 17875 pontos no cartão.

Isso é uma divergência de código, não de arredondamento: os dois lados deveriam compartilhar o mesmo predicado de
elegibilidade. Enquanto não forem alinhados, o documento registra **Diverge** (e não "Confere") e a diferença em
pessoas e pontos de cada indicador. O ajuste exige alterar `pec-chronic-evidence.ts`/`pec-chronic-care.ts` e
repetir este recorte; não foi feito nesta execução porque a missão em curso trata da fronteira da Deda.

## Limites registrados

- Uma competência e uma equipe; não é uma varredura do município.
- A lista pagina em blocos de 50 e limita a página 500 (25.000 linhas); C5 (530) e C6 (449) ficam muito abaixo do
  teto, então o limite não afeta este recorte.
- O CSV nominal não tem endpoint de servidor; a evidência de arquivo vem da jornada Chromium do gate, e a
  reconciliação de conteúdo vem da lista.
- C3 depende da correção de DUM; a competência 2026-08 usa a CTE corrigida desta missão. Os testes PG 9.6
  (`pec-maternal-pregnancy.pg96.test.ts`) cobrem a seleção da DUM; a contagem acima confirma o cartão em produção
  somente leitura, sem alterar a regra.
- Nenhum nome, CNS, CPF ou linha de relatório é transcrito aqui; os números são agregados por indicador e prática.
