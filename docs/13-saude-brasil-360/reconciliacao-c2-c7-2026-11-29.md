# Reconciliação cartão × lista nominal — C2–C7 (29/11/2026)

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
4. Medição: **29/11/2026, 15:12–15:16 (BRT)**. O cartão é servido pelo cache de 300 s do painel; a consulta
   registrada foi recalculada às `18:12:02Z` (`calculatedAt`).

## Unidades de cada indicador

Os indicadores não publicam a mesma unidade; comparar numerador/denominador sem normalizar produz conclusões erradas.

- **C2 e C3 (desenvolvimento infantil e gestação/puerpério):** `unit = "percent"`. O numerador é a **soma de pontos**
  de boas práticas (até 100 por pessoa) e o denominador é o **número de pessoas elegíveis**; o valor é pontos por
  pessoa (0–100, exibido como percentual). Pessoas elegíveis = denominador, não `denominador / 100`.
- **C4, C5 e C6 (diabetes, hipertensão, pessoa idosa):** numerador e denominador em **pontos** (pessoa × 100
  pontos de boas práticas); pessoas elegíveis = `denominador / 100`; o valor é o percentual de pontos obtidos.
- **C7 (prevenção do câncer):** o numerador é a **soma ponderada** das quatro práticas (30 + 20 + 20 + 30 = 100)
  e o denominador é o peso total (100); o valor é o percentual ponderado. A lista sem filtro é a **união** de
  pessoas elegíveis em pelo menos uma prática e não é comparável ao denominador 100.

## Resultado — cartão × lista no mesmo recorte

| Indicador | Cartão: numerador / denominador → valor | Pessoas no cartão | Lista: linhas | Lista: soma de pontos | Resultado |
|---|---|---|---|---|---|
| C2 | 2520 / 97 → 26,0% (medição anterior) | 97 | 97 | — | Medição anterior; fonte indisponível agora |
| C3 | 2497 / 51 → 49,0% (medição anterior) | 51 | 51 | — | Medição anterior; fonte indisponível agora |
| C4 | 17875 / 20900 pontos → 85,5% | 209 | 218 | 18515 | **Diverge** (+9 pessoas, +640 pontos na lista) |
| C5 | 45800 / 51400 pontos → 89,1% | 514 | 530 | 47050 | **Diverge** (+16 pessoas, +1250 pontos na lista) |
| C6 | 32925 / 45000 pontos → 73,2% | 450 | 449 | 33600 | **Diverge** (−1 pessoa, +675 pontos na lista) |
| C7 | 45,03 / 100 pesos → 45,0% | ver práticas | 638 (união) | — | **Diverge por prática** (abaixo) |

C2 e C3 responderam `API_UNAVAILABLE` nas consultas de 15:12; os valores da tabela são os da medição de 13h do
mesmo dia, quando a fonte respondeu, e ficam registrados como **não revalidados nesta execução**.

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
