# agentePageSpeed

Agente CLI para:
- consultar a API oficial do Google PageSpeed Insights;
- detectar erros/auditorias abaixo do threshold;
- gerar saida `codex-ready` para facilitar aplicacao de patch em repositorios alvo;
- preservar qualidade de video quando performance estiver limitada por midia pesada.

## Requisitos
- Node.js 20+
- Chave da API PageSpeed (`PAGESPEED_API_KEY`)
- Chave da LLM (`OPENAI_API_KEY`) se nao usar `--no-llm`

## Uso rapido
```bash
cp .env.example .env

# Coleta + plano codex-ready em JSON
PAGESPEED_API_KEY="SUA_CHAVE" OPENAI_API_KEY="SUA_CHAVE_OPENAI" npm run run -- --url https://exemplo.com --strategy both --threshold 95 --target-repo Carlosllemes/valpsbr.com.br

# So coleta PageSpeed (sem LLM)
PAGESPEED_API_KEY="SUA_CHAVE" npm run run -- --url https://exemplo.com --strategy mobile --no-llm
```

## Parametros importantes
- `--llm-output json|markdown` (padrao: `json`)
- `--target-repo <owner/repo>` para contexto de resposta
- `--allow-video-quality-loss` para liberar recomendacoes agressivas de compressao

## Compatibilidade de modelo LLM
- O agente tenta `v1/responses` primeiro e, se necessario, faz fallback para `v1/chat/completions`.
- Isso permite usar modelos como `gpt-5.2-codex` sem trocar endpoint manualmente.

## Saidas
Arquivos em `saidas/pagespeed/`:
- `pagespeed-resumo-<timestamp>.json`
- `pagespeed-resumo-latest.json`
- `llm-resposta-<timestamp>.txt`
- `llm-resposta-latest.txt`
- `codex-plano-<timestamp>.json` e `codex-plano-latest.json` (quando parse JSON OK)
- `codex-plano-<timestamp>.md` e `codex-plano-latest.md` (resumo legivel do plano)

## Fluxo operacional
`Codex -> site -> apiPageSpeed -> codex -> LLM -> codex -> alteracoes no site -> commit/push`

Detalhes tecnicos: pasta `documentacao/`.
