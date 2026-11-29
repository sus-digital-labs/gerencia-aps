# SUS Analytics Web

1. Leia [DELIVERY](docs/continuity/DELIVERY.md), [HANDOFF](docs/continuity/HANDOFF.md) e [VALIDATION](docs/continuity/VALIDATION.md), nessa ordem. Confira `git status --short --branch`, `git rev-parse HEAD`, `git diff --stat` e o runtime antes de retomar.
2. Use o [catálogo Saúde Brasil 360](docs/13-saude-brasil-360/README.md) para navegação de domínio e a [ADR-001](docs/adr/ADR-001-PUBLIC-REPOSITORY-SCOPE.md) para a fronteira pública. Relatórios datados descrevem o ambiente e a revisão em que foram produzidos.
3. No ANTON-254, execute build e testes em Docker e siga a política de workspace do host. Preserve WIP, serviços e volumes existentes. Use a [validação](docs/continuity/VALIDATION.md) para repetir comandos e `bash -n docker/up-local.sh` para checar a sintaxe do launcher. `bash docker/up-local.sh` instala ou substitui o perfil local e provisiona permissões na cópia do PEC. A execução exige o ambiente local autorizado descrito no [README](README.md#docker-recomendado).
4. Teste a aplicação em uma instância descartável com dados sintéticos. Na cópia autorizada do PEC, use somente leitura e mantenha credenciais e dados nominais fora de saídas e evidências. Antes de publicar, verifique a ADR e os gates de release, CI e segredos aplicáveis.
5. Atualize a trilha e o handoff a cada checkpoint, conclusão ou bloqueio. Anote em VALIDATION os resultados, a revisão exercitada e os limites. Registre o estado de implementação, aceite e publicação separadamente.

## Réplica do PEC (a partir de 26/11/2026)

Quando `pec-anton223-db` sobe como réplica somente leitura (`/run/pec-standby/standby.conf`), o painel usa a conta de leitura fornecida pelo responsável pelo banco, `pec254_esus_reader`, com a senha em `~/.config/dm-infra/pec223-replica254/reader.password`. Nesse modo, o launcher não cria conta nem aplica concessões, e `docker/sync-pec-permissions.sh` só confere SELECT sem escrita (`SUS_PEC_REPLICA=1`). Não altere a réplica nem a origem.

## Autorização de SELECT no PEC local

Em 26/11/2026, o operador autorizou explicitamente SELECT em qualquer tabela do schema `public` da cópia `pec-anton223-db`, banco `esus`, diretório `/srv/databases/pec-anton223-local`, para a conta `sus_analytics_web_anton254`. Essa autorização cobre o provisionamento das concessões de leitura e os privilégios padrão dos proprietários de tabelas existentes. A autorização confirmada está estruturada em [pec-select-policy.json](docker/pec-select-policy.json).

O estado local fica em `/home/anton/.config/sus-analytics-web-anton254/rules/pec-select-policy.json`. A rotina respeita essa política local quando o arquivo já existe. `bash docker/sync-pec-permissions.sh` aplica as concessões aprovadas e atualiza `pec-table-catalog.json` no mesmo diretório, com `authorized: true`, colunas, referências no código e privilégios efetivos. Use essa rotina para as leituras abrangidas pela autorização, sem solicitar novamente a mesma autorização. O launcher também executa essa sincronização.

A aplicação executa consultas em transações somente leitura. O escopo de cada profissional na plataforma é derivado dos recursos e lotações do PEC e validado no servidor. O catálogo registra as concessões da conta técnica e referencia as regras de autorização da aplicação em `apps/backend/local/access.ts`.

## Interface (Impeccable e carregamento progressivo)

Toda tela ou componente novo ou alterado segue a política única em [docs/impeccable/README.md](docs/impeccable/README.md): ler [PRODUCT.md](apps/frontend/PRODUCT.md) e [DESIGN.md](apps/frontend/DESIGN.md), usar a skill Impeccable, reusar tokens, primitivos e esqueletos, manter o carregamento não bloqueante, validar no app e rodar o detector (`bash docker/impeccable.sh detect --json apps/frontend/src`, só em Docker). A identidade Saúde Brasil 360 é oficial e não muda.

### Arquitetura de renderização progressiva (obrigatória)

Todo componente que depende de dados assíncronos deve respeitar esta arquitetura:

1. **App shell persistente:** menu, cabeçalho, navegação, breadcrumbs e estrutura de conteúdo não aguardam consultas de negócio para renderizar.
2. **Carregamento independente por componente:** cada domínio funcional gerencia seus próprios estados (idle, initial loading, success, empty, error, refreshing, stale, partial success, retry, timeout, cancelled). Uma falha em um gráfico não derruba uma tabela independente.
3. **Orquestração assíncrona:** busca paralela, deduplicação de requisições, cancelamento (AbortSignal), stale-while-revalidate, background revalidation, timeout (35s em `pecFetch`), retry controlado apenas para falhas transitórias.
4. **Cache:** políticas por domínio de negócio, invalidação seletiva, preservação de dados durante atualizações, limpeza após logout/troca de identidade. Nunca compartilhar caches entre tenants ou usuários incompatíveis.
5. **Skeletons:** usar os 18 tipos de `components/loading/skeletons.tsx` (Bone, Card, CardGrid, StatsRow, Table, Section, Page, Avatar, Heading, Indicator, Chart, Calendar, Image, Form, Hierarchical, Panel, List, Custom). Cada esqueleto representa a geometria final, preserva dimensões, respeita dark/light e `prefers-reduced-motion`. Nunca usar skeleton de tela inteira quando apenas uma região carrega.
6. **Detector Impeccable:** `bash docker/impeccable.sh detect --json apps/frontend/src` deve retornar 0 achados antes de qualquer commit.

