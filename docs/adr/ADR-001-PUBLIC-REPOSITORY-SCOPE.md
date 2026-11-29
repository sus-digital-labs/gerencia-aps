# ADR-001: Escopo do repositório público

## Decisão

O repositório público contém o frontend, a API local que consulta o PEC, os testes com dados sintéticos, o empacotamento Docker e a documentação do perfil distribuído. O operador provisiona a conexão autorizada com o PEC no ambiente de execução.

Credenciais, verificadores de login, estado de tarefas, exportações de operação, arquivos do Siaps e dados nominais são artefatos da instalação. Os valores necessários à configuração entram por variáveis de ambiente e arquivos montados no Docker.

## Motivos

- reduzir a superfície de ataque;
- impedir a publicação de detalhes operacionais;
- manter a documentação alinhada ao código executável;
- deixar explícita a responsabilidade da API por autenticação e autorização.

## Consequências

O pacote local serve a interface e sua API na mesma origem. A API autentica o operador, executa consultas de leitura no PEC e mantém o estado administrativo do aplicativo em armazenamento separado. A suíte descartável usa dados sintéticos.

## Consulta territorial direta

O ambiente local atende navegador e API na mesma origem de loopback. A autorização é aplicada na API usando a sessão e as lotações e recursos do PEC. Cada detalhe revalida o cidadão na população autorizada. As consultas aprovadas usam parâmetros, schema explícito, search_path controlado, pool compartilhado e transações `READ ONLY` com timeout. Nomes, documentos, datas de nascimento, endereço, coordenadas individuais, eventos e fatos clínicos ficam na sessão local. A exportação explícita de uma página usa memória durante a geração e é entregue pela mesma origem ao operador autorizado.

A base da aplicação mantém identidade e administração local, auditoria por ator, ação, território, instante e decisão, e os complementos agregados do Siaps aprovados para a instalação. No perfil em uso, toda consulta nominal territorial segue o conector PEC. Os fluxos legados de lotes de fatos, réplica `esus_replica` e comandos de sincronização por WebSocket foram superados para este perfil e estão fora de seu caminho de inicialização. A cópia autorizada em teste é uma instalação histórica preexistente. A origem PEC municipal ativa precisa de ativação e aceite próprios.

## Fronteira do contrato central

O perfil territorial local não configura destino central. A ativação futura usa identidade operacional vinculada no servidor a um município e escopos autorizados. A mensagem de versão 1 prevê `version`, `agentId`, `sequence`, `sentAt`, `status` enumerado, `heartbeat`, métricas operacionais numéricas aceitas por catálogo e indicadores agregados. Cada indicador admite período fechado, nível territorial aprovado, código de regra versionada, numerador e denominador quando aplicáveis. O agente não escolhe o município em nome da identidade. Campos fora do catálogo são rejeitados e o limite de corpo e da fila é acordado antes de expor a integração.

O servidor de destino deverá autenticar a identidade operacional, validar janela temporal e unicidade da sequência por agente, reconciliar reenvios de forma idempotente e manter filas limitadas a métricas sanitizadas. Divulgação de indicadores deve usar dimensões fixas, limiar de grupos pequenos, supressão complementar e controle de versões para impedir diferença entre totais e cortes. A aplicação local não usa a rede central para consultar cidadãos. A sessão local existente expira em oito horas e revalida profissionais vinculados ao PEC. A validação central de sessão/licença, a política de revogação distribuída e a prova do contrato ficam vinculadas à integração de um destino autorizado.
