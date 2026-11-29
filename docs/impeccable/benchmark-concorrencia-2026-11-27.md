# Benchmark de concorrência no PEC local (27/11/2026)

Objetivo: escolher o limite de consultas simultâneas ao PEC (`SUS_PEC_MAX_ACTIVE`) com medida, não por palpite.

## Ambiente e método

- Banco: `pec-anton223-db`, cópia local somente leitura do PEC no ANTON-254 (PostgreSQL 9.6). Não é produção.
- Consulta: agregação real de visitas domiciliares de um mês (`tb_fat_visita_domiciliar` × unidade × CBO × tempo, setembro de 2026, 11 linhas de resultado), em `BEGIN TRANSACTION READ ONLY` com `statement_timeout` de 30 s. Sem escrita e sem dado nominal na saída.
- Carga: 12 execuções por nível, com 2, 4 e 6 em paralelo (`xargs -P`), depois de uma execução de aquecimento (290 ms). A latência inclui a abertura do `psql` em `docker exec`, por isso o valor absoluto fica acima do tempo puro da consulta.
- Carga leve de propósito: a regra da missão proíbe teste de carga agressivo contra o PEC.

## Resultado

| Concorrência | Tempo total (12 consultas) | Vazão | p50 | p95 | Máximo |
|---|---|---|---|---|---|
| 2 | 1.301 ms | 9,22/s | 203 ms | 211 ms | 212 ms |
| 4 | 662 ms | 18,13/s | 202 ms | 210 ms | 211 ms |
| 6 | 458 ms | 26,20/s | 191 ms | 215 ms | 237 ms |

CPU do container do banco depois da rodada: 0,16% (memória 503,6 MiB).

Uma primeira rodada foi descartada: o container de medição tinha a raiz somente leitura e o `docker cp` falhou. Os números acima vêm da segunda rodada, com o SQL enviado por stdin.

## Decisão

- A latência não piora de 2 para 6 (p95 de 210 a 215 ms) e a vazão cresce quase linearmente. Neste host e com esta consulta, 6 em paralelo ainda é seguro.
- O padrão continua `SUS_PEC_MAX_ACTIVE=3`, com fila de 12 (`SUS_PEC_MAX_WAITING`) e até 6 cálculos de cache diferentes (`SUS_CACHE_MAX_PENDING`). Motivo: as consultas reais dos relatórios são mais pesadas do que esta, o PEC é compartilhado com o atendimento e o painel abre vários blocos de uma vez. Subir para 4–6 só depois de medir com as consultas de relatório (produção, BPA) e sob uso real.
- Limites: uma consulta só, uma máquina, sem disputa com o uso do PEC. Não vale como prova de capacidade em produção.
