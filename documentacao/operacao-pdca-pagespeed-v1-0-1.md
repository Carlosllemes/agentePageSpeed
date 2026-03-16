# Operacao PDCA - agentePageSpeed (v1.0.1)

Data: 2026-03-15

## Objetivo operacional
Produzir recomendacoes objetivas que o Codex consiga transformar em alteracoes de codigo com baixo atrito e alta previsibilidade.

## Fluxo atualizado
1. Coletar PageSpeed (`mobile/desktop`).
2. Estruturar falhas + recursos mais pesados.
3. Gerar plano codex-ready em JSON.
4. Codex aplica patch no repositorio alvo.
5. Reexecutar auditoria para validar melhoria.

## Regras para video
- Preservacao de qualidade ativada por padrao.
- Priorizar entrega inteligente antes de degradar qualidade:
  - codec eficiente + fallback;
  - preload adequado;
  - poster e carregamento por contexto;
  - streaming adaptativo quando justificavel.
- Apenas com `--allow-video-quality-loss` liberar reducao agressiva.

## PDCA
- Plan:
  - padronizar output para execucao automatizada por agente de codigo.
- Do:
  - criar schema JSON fixo para plano de patch.
- Check:
  - validar se plano aponta arquivos, comandos de validacao e criterios de aceite.
- Action:
  - proxima iteracao: incluir mapeamento semiautomatico `audit_id -> receitas de patch` com templates prontos por stack (React, Next.js, etc.).
