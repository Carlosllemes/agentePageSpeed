# agentePageSpeed

Agente de linha de comando para:
- consultar a API oficial do Google PageSpeed Insights;
- identificar erros e auditorias abaixo do threshold;
- enviar os achados para uma LLM com resposta clara, objetiva e assertiva.

## Requisitos
- Node.js 20+
- Chave da API PageSpeed (`PAGESPEED_API_KEY`)
- Chave da LLM (`OPENAI_API_KEY`) se nao usar `--no-llm`

## Uso rapido
```bash
cp .env.example .env

# Coleta + analise da LLM
PAGESPEED_API_KEY="SUA_CHAVE" OPENAI_API_KEY="SUA_CHAVE_OPENAI" npm run run -- --url https://exemplo.com --strategy both --threshold 95

# So coleta PageSpeed (sem LLM)
PAGESPEED_API_KEY="SUA_CHAVE" npm run run -- --url https://exemplo.com --strategy mobile --no-llm
```

## Saidas
Arquivos gerados em `saidas/pagespeed/`:
- `pagespeed-resumo-<timestamp>.json`
- `pagespeed-resumo-latest.json`
- `llm-analise-<timestamp>.md` (quando LLM habilitada)
- `llm-analise-latest.md` (quando LLM habilitada)

## Fluxo operacional esperado
`Codex -> site -> apiPageSpeed -> codex -> LLM -> codex -> alteracoes no site -> commit/push`

Detalhes tecnicos: ver pasta `documentacao/`.
