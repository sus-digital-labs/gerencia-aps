# Cache, deduplicação e escopo de autorização (27/11/2026)

Regra da missão: nunca manter dados de um escopo de autorização anterior depois de uma mudança de identidade ou de permissão.

## Servidor

| Camada | Comportamento | Escopo da chave | Mudança de permissão |
|---|---|---|---|
| Sessão (`index.ts`, `sessions`) | Token em cookie `HttpOnly`/`SameSite=Strict`, tempo de vida limitado, poucas sessões por conta | Digest do token | Troca de senha derruba as outras sessões da conta; selo da credencial (`stamp`) invalida a sessão quando a senha muda em outro lugar; inativar a conta remove as sessões dela |
| Vínculo PEC (`users.ts`, `sharedIdentityLookup`) | Requisições simultâneas da mesma pessoa compartilham **uma** leitura de vínculo no PEC | `pecProfessionalId` | **Sem cache por tempo**: cada requisição nova relê o PEC, então bloqueio, transferência ou recurso revogado valem na requisição seguinte. Teste no QA: "revalidação em sessão existente, múltiplas lotações, transferência, revogação de recurso e bloqueio PEC" |
| Cache de cálculo (`cache.ts`) | TTL por recurso, até 6 cálculos diferentes ao mesmo tempo, chamadas iguais em andamento compartilhadas | Parâmetros da consulta já normalizados **depois** da checagem de escopo (unidade, equipe, competência) | A checagem de acesso roda antes de ler o cache; quem perdeu a unidade recebe 403 sem tocar no cache. O cache guarda agregados por recorte, não por pessoa; recortes nominais seguem a mesma regra |
| Cancelamento | Cliente que desiste aborta a requisição; o servidor cancela a consulta no PostgreSQL (`pg_cancel_backend`) | — | Cálculos compartilhados de cache rodam fora do sinal de quem pediu (`detached`), para que a desistência de um não derrube o resultado do outro |

## Navegador

| Item | Comportamento | Avaliação |
|---|---|---|
| Cache do react-query | Só em memória (sem `persistQueryClient`, sem IndexedDB). `staleTime` 60 s, `gcTime` 5 min | OK |
| Troca de identidade | Login, logout e sessão expirada (401) sempre fazem `window.location.replace`, recarregando a página: o cache em memória some inteiro | OK: não existe troca de conta sem recarga |
| Senha temporária | 403 `PASSWORD_CHANGE_REQUIRED` leva a `/trocar-senha` com recarga | OK |
| Permissão revogada durante a sessão | O servidor recusa a próxima consulta (403). Dados que já estavam na tela continuam até a próxima busca (no máximo 60 s até ficarem velhos; as telas com `gcTime: 0` descartam ao sair) | Risco residual aceito e registrado: o dado foi autorizado no momento em que chegou; nada novo é lido depois da revogação |
| `localStorage` | Tema, largura do painel da Deda e modelos de relatório salvos (só fonte, agrupamento, sistema e código; nenhuma unidade, equipe ou dado) | OK: preferência de aparelho, sem dado de escopo |
| `keepPreviousData` | Relatórios marcam a tabela anterior como desatualizada enquanto o novo filtro carrega. Feedback (consultas), ACS, espaços de território e visitas do ACS mantinham a tabela anterior **sem** marca | Corrigido neste lote (ver VALIDATION): a tabela anterior fica marcada (`aria-busy`, opacidade e aviso "Atualizando…") até a nova chegar |

## Deduplicação

- Servidor: leitura de vínculo compartilhada por pessoa; cálculos de cache iguais compartilhados; seções de relatório em paralelo, duas por vez.
- Navegador: o react-query deduplica consultas com a mesma chave; as chaves incluem o recurso e os filtros da URL, então telas diferentes com o mesmo recorte reaproveitam a resposta.
