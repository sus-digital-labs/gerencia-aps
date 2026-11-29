# Resultados de Saúde Bucal do Siaps

Em **Transferência de Arquivos → Monitoramento** no Siaps, use **Dado agregado**, componente **Qualidade**, e a competência desejada. Use o resultado percentual publicado por equipe para o indicador B1 a B6. Informe os campos de numerador e denominador quando constarem da publicação. Guarde a exportação original e a data para conferência. [Transferência de Arquivos do Siaps](https://sisaps.saude.gov.br/sistemas/siaps/docs/manual/transferencia-arquivos/) · [Notas da versão 1.8](https://sisaps.saude.gov.br/sistemas/siaps/docs/manual/release-1-8/)

Converta o recorte agregado para o JSON abaixo. `value` é o percentual publicado, com `75` representando 75%. O B2 pode ultrapassar 100% quando tratamentos iniciados em meses anteriores são concluídos no período. O exemplo usa identificadores e valores sintéticos. `cnes` e `ine` são textos para preservar os zeros à esquerda. `month` identifica a competência e `exportedAt` a data de extração do Siaps. `numerator` e `denominator` são opcionais e o formulário aceita apenas os campos documentados.

```json
{
  "schema": "sus-analytics-web.siaps-quality-results.v1",
  "results": [
    {
      "cnes": "9900002",
      "ine": "9900000002",
      "month": "2025-10",
      "code": "B2",
      "unit": "percent",
      "value": 75,
      "numerator": 3,
      "denominator": 4,
      "exportedAt": "2025-11-12"
    }
  ]
}
```

Com uma conta de superadmin, abra **Feedback → Administração → Importar dados** e use **Importar resultados Siaps JSON**. Cada linha tem chave `cnes`, `ine`, `month` e `code`. Um arquivo admite uma linha por chave. Uma nova importação preserva chaves de outros recortes e atualiza a mesma chave quando a data de extração é igual ou posterior. O total armazenado suporta até 512 KiB.

Em **Feedback → Indicadores APS → Divergência Dados Indicadores**, escolha equipe, indicador e até quatro meses do mesmo ano. A diferença é o percentual do PEC menos o percentual do Siaps, arredondada a duas casas. A célula fica vazia quando falta um dos resultados. A exportação CSV da tela inclui os totais de cada lado, as datas de referência e a situação da comparação.
