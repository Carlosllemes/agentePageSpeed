# Operacao PDCA - agentePageSpeed (v1.0.0)

Data: 2026-03-15
Status em 2026-03-15: substituido pela versao v1.0.1 (`operacao-pdca-pagespeed-v1-0-1.md`).

## Contexto
Este projeto existe para executar auditorias em qualquer dominio/repositorio sob demanda e devolver orientacao clara para correcoes tecnicas.

## Processo operacional
1. Operador informa URL alvo e estrategia de auditoria.
2. Agente chama PageSpeed API e consolida falhas.
3. Agente envia os dados para LLM.
4. LLM retorna plano de acao objetivo para implementacao.
5. Agente de codigo aplica alteracoes no repositorio alvo.
6. Nova auditoria valida resultado e suporta commit/push.

## Saidas esperadas
- Relatorio tecnico padronizado (JSON + texto).
- Plano de acao priorizado por impacto e risco.
- Checklist de validacao pos-correcoes.

## PDCA
- Plan:
  - definir padrao de coleta e padrao de resposta da LLM.
- Do:
  - executar coleta e consolidar falhas reais.
- Check:
  - revisar se recomendacoes estao claras, objetivas e acionaveis.
- Action:
  - ajustar prompt, thresholds e ordenacao de prioridade para aumentar assertividade.
