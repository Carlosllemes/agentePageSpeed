# Arquitetura - agentePageSpeed (v1.0.1)

Data: 2026-03-15

## Objetivo da revisao
Evoluir a saida para formato `codex-ready` e incorporar guardrails de qualidade para casos onde o gargalo de performance e video.

## Novidades da v1.0.1
- Novo parametro `--llm-output` (`json` padrao, ou `markdown`).
- Novo parametro `--target-repo` para contextualizar o plano de patch.
- Guardrail de video habilitado por padrao:
  - preserva qualidade perceptivel;
  - evita reduzir resolucao/fps como primeira opcao;
  - prioriza estrategias de entrega e codec eficiente.
- Novo parametro `--allow-video-quality-loss` para excecao controlada.
- Extracao de recursos pesados (`network-requests`) para evidenciar assets que dominam payload.
- Persistencia de plano estruturado:
  - `codex-plano-latest.json`
  - `codex-plano-latest.md`

## Componentes principais
Arquivo: `src/agente-pagespeed.mjs`

### Entrada e validacao
- `parseArgs(argv)`
- `normalizeUrl(inputUrl)`
- `resolveStrategies(strategy)`
- `resolveLlmOutput(llmOutput)`

### Coleta e extracao
- `runPageSpeedAudit({ apiKey, url, strategy })`
- `extractScores(pageSpeedResponse)`
- `extractFailingAudits(pageSpeedResponse)`
- `extractHeavyResources(pageSpeedResponse)`

### Prompt e LLM
- `buildLlmPrompt({ ... })`
- `askOpenAi({ model, prompt })`
- `extractJsonFromText(content)`

### Persistencia de saidas
- `saveOutputs({ ... })`
- `codexPlanToMarkdown(codexPlan)`

## Contratos externos
- PageSpeed API oficial (Google)
- OpenAI Chat Completions API

## Regras de negocio
- Threshold padrao: 95.
- Score `null` vira `N/A` e entra como nao-conforme.
- Se `llm-output=json`, o agente tenta parse automatico para plano de patch.
- Sem parse JSON valido, o texto bruto da LLM e mantido para revisao manual.

## Seguranca
- Chaves somente via ambiente.
- Sem persistir tokens em arquivos versionados.
- Artefatos de execucao fora do versionamento (com `.gitkeep`).
