# Compatibilidade com modelo 5.2 codex (v1.0.2)

Data: 2026-03-15

## Objetivo
Permitir uso do modelo `gpt-5.2-codex` no agente sem quebrar a integração atual com modelos chat.

## Ajuste aplicado
Arquivo: `src/agente-pagespeed.mjs`

- A chamada de LLM passou a tentar primeiro `POST /v1/responses`.
- Se houver falha nessa rota, o agente faz fallback para `POST /v1/chat/completions`.
- A extração de texto agora suporta payload de `responses` (`output_text` e blocos `output[].content[].text`).

## Regra de compatibilidade
- Modelos orientados a `responses` funcionam sem ajuste adicional.
- Modelos orientados a chat continuam funcionando via fallback.

## PDCA
- Plan:
  - suportar modelo 5.2 codex sem trocar manualmente endpoint.
- Do:
  - implementar estratégia de chamada dupla com fallback controlado.
- Check:
  - reexecutar fluxo completo com `OPENAI_MODEL=gpt-5.2-codex`.
- Action:
  - manter logs de erro separados por endpoint para diagnóstico futuro.
