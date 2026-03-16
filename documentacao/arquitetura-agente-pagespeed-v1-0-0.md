# Arquitetura - agentePageSpeed (v1.0.0)

Data: 2026-03-15
Status em 2026-03-15: substituido pela versao v1.0.1 (`arquitetura-agente-pagespeed-v1-0-1.md`).

## Objetivo do sistema
Fornecer um agente reutilizavel para auditoria de dominios via API PageSpeed e producao de diagnostico tecnico com linguagem executavel por LLM e por agente de codigo.

## Componentes
- `src/agente-pagespeed.mjs`
  - `parseArgs(argv)`
  - `normalizeUrl(inputUrl)`
  - `resolveStrategies(strategy)`
  - `getPageSpeedApiKey()`
  - `runPageSpeedAudit({ apiKey, url, strategy })`
  - `extractScores(pageSpeedResponse)`
  - `extractFailingAudits(pageSpeedResponse, limit)`
  - `buildDeterministicReport({ url, threshold, runs })`
  - `buildLlmPrompt({ url, threshold, runs })`
  - `askOpenAi({ model, prompt })`
  - `saveOutputs({ outputDir, timestamp, summary, llmResponse })`
  - `main()`

## Fluxo de dados
1. Entrada CLI com dominio e parametros.
2. Chamada PageSpeed para `mobile/desktop` conforme estrategia.
3. Normalizacao de scores e extração de auditorias com falha.
4. Montagem de relatorio deterministico.
5. Montagem de prompt estruturado para LLM.
6. Chamada da LLM para gerar plano de acao objetivo.
7. Persistencia de artefatos em `saidas/pagespeed`.

## Contratos externos
- Google PageSpeed Insights API
  - endpoint: `https://www.googleapis.com/pagespeedonline/v5/runPagespeed`
  - autenticacao: `key` via query string
- OpenAI Chat Completions API
  - endpoint padrao: `https://api.openai.com/v1/chat/completions`
  - autenticacao: `Authorization: Bearer <OPENAI_API_KEY>`

## Regras de negocio
- Threshold padrao: 95.
- Score `null` e tratado como `N/A` e considerado nao conforme para priorizacao.
- `--no-llm` permite execucao offline de recomendacoes da LLM.
- O agente nao aplica alteracoes de codigo automaticamente: ele entrega diagnostico e plano objetivo para o agente executor (ex: Codex).

## Seguranca
- Nenhuma chave e gravada em arquivos do projeto.
- Chaves so via variaveis de ambiente.
- Artefatos de saida ficam fora do versionamento (exceto `.gitkeep`).
