#!/usr/bin/env node

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo']
const DEFAULT_THRESHOLD = 95

function parseArgs(argv) {
  const args = {
    url: '',
    strategy: 'both',
    threshold: DEFAULT_THRESHOLD,
    noLlm: false,
    model: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
    outputDir: 'saidas/pagespeed',
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]

    if (arg === '--url') {
      args.url = argv[index + 1] || ''
      index += 1
      continue
    }

    if (arg === '--strategy') {
      args.strategy = argv[index + 1] || args.strategy
      index += 1
      continue
    }

    if (arg === '--threshold') {
      const thresholdValue = Number(argv[index + 1])
      if (!Number.isNaN(thresholdValue)) {
        args.threshold = thresholdValue
      }
      index += 1
      continue
    }

    if (arg === '--model') {
      args.model = argv[index + 1] || args.model
      index += 1
      continue
    }

    if (arg === '--output-dir') {
      args.outputDir = argv[index + 1] || args.outputDir
      index += 1
      continue
    }

    if (arg === '--no-llm') {
      args.noLlm = true
      continue
    }
  }

  return args
}

function getUsage() {
  return [
    'Uso:',
    '  node src/agente-pagespeed.mjs --url https://exemplo.com [--strategy both] [--threshold 95] [--model gpt-4.1-mini]',
    '',
    'Opcoes:',
    '  --url        URL a ser auditada (obrigatorio)',
    '  --strategy   mobile | desktop | both (padrao: both)',
    '  --threshold  score minimo para considerar aprovado (padrao: 95)',
    '  --no-llm     executa apenas a coleta do PageSpeed sem consulta a LLM',
    '  --model      modelo da LLM (padrao: OPENAI_MODEL ou gpt-4.1-mini)',
    '  --output-dir pasta de saida para relatorios (padrao: saidas/pagespeed)',
  ].join('\n')
}

function normalizeUrl(inputUrl) {
  try {
    return new URL(inputUrl).toString()
  } catch {
    throw new Error('URL invalida em --url. Exemplo: --url https://valpsbr.com.br')
  }
}

function resolveStrategies(strategy) {
  if (strategy === 'both') {
    return ['mobile', 'desktop']
  }

  if (strategy === 'mobile' || strategy === 'desktop') {
    return [strategy]
  }

  throw new Error('Estrategia invalida. Use mobile, desktop ou both.')
}

function getPageSpeedApiKey() {
  const apiKey = process.env.PAGESPEED_API_KEY || process.env.GOOGLE_API_KEY
  if (!apiKey) {
    throw new Error('Defina PAGESPEED_API_KEY (ou GOOGLE_API_KEY) no ambiente.')
  }
  return apiKey
}

function normalizeScore(score) {
  if (typeof score !== 'number' || Number.isNaN(score)) {
    return null
  }
  return Number((score * 100).toFixed(2))
}

function extractScores(pageSpeedResponse) {
  const categories = pageSpeedResponse?.lighthouseResult?.categories || {}

  return {
    performance: normalizeScore(categories.performance?.score),
    accessibility: normalizeScore(categories.accessibility?.score),
    'best-practices': normalizeScore(categories['best-practices']?.score),
    seo: normalizeScore(categories.seo?.score),
  }
}

function extractFailingAudits(pageSpeedResponse, limit = 15) {
  const audits = pageSpeedResponse?.lighthouseResult?.audits || {}

  return Object.entries(audits)
    .map(([id, audit]) => ({ id, ...audit }))
    .filter((audit) => typeof audit.score === 'number' && audit.score < 1)
    .sort((left, right) => {
      const leftValue = typeof left.numericValue === 'number' ? left.numericValue : 0
      const rightValue = typeof right.numericValue === 'number' ? right.numericValue : 0
      return rightValue - leftValue
    })
    .slice(0, limit)
    .map((audit) => ({
      id: audit.id,
      title: audit.title || audit.id,
      score: normalizeScore(audit.score),
      displayValue: audit.displayValue || 'N/A',
      description: audit.description || '',
    }))
}

function isBelowThreshold(scores, threshold) {
  return Object.values(scores).some((score) => score === null || score < threshold)
}

async function runPageSpeedAudit({ apiKey, url, strategy }) {
  const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed')
  endpoint.searchParams.set('url', url)
  endpoint.searchParams.set('key', apiKey)
  endpoint.searchParams.set('strategy', strategy)

  for (const category of CATEGORIES) {
    endpoint.searchParams.append('category', category)
  }

  const response = await fetch(endpoint)
  const responseText = await response.text()

  if (!response.ok) {
    throw new Error(`PageSpeed API erro (${strategy}) ${response.status}: ${responseText}`)
  }

  return JSON.parse(responseText)
}

function formatScore(score) {
  if (score === null) {
    return 'N/A'
  }
  return String(score)
}

function buildDeterministicReport({ url, threshold, runs }) {
  const lines = []
  lines.push('# Relatorio objetivo de PageSpeed')
  lines.push('')
  lines.push(`URL: ${url}`)
  lines.push(`Threshold: ${threshold}`)
  lines.push('')

  for (const run of runs) {
    lines.push(`## ${run.strategy.toUpperCase()}`)
    lines.push(`- performance: ${formatScore(run.scores.performance)}`)
    lines.push(`- accessibility: ${formatScore(run.scores.accessibility)}`)
    lines.push(`- best-practices: ${formatScore(run.scores['best-practices'])}`)
    lines.push(`- seo: ${formatScore(run.scores.seo)}`)
    lines.push('')
    lines.push('### Falhas principais')

    if (run.failingAudits.length === 0) {
      lines.push('- Nenhuma falha encontrada nas auditorias selecionadas.')
    } else {
      for (const audit of run.failingAudits) {
        lines.push(`- ${audit.title} (${audit.id}) | score: ${formatScore(audit.score)} | valor: ${audit.displayValue}`)
      }
    }

    lines.push('')
  }

  lines.push('## Proximo passo')
  lines.push('- Enviar este relatorio para a LLM com foco em correcoes de alto impacto e baixo risco.')

  return `${lines.join('\n')}\n`
}

function buildLlmPrompt({ url, threshold, runs }) {
  const compactRuns = runs.map((run) => ({
    strategy: run.strategy,
    scores: run.scores,
    belowThreshold: isBelowThreshold(run.scores, threshold),
    failingAudits: run.failingAudits,
  }))

  return {
    system: [
      'Voce e um especialista em performance web, SEO e acessibilidade.',
      'Responda em portugues do Brasil.',
      'Seja claro, objetivo e assertivo.',
      'Priorize orientacoes que possam ser executadas por um agente de codigo (Codex) no repositorio alvo.',
      'Nao invente dados: use apenas as evidencias recebidas.',
    ].join(' '),
    user: [
      'Analise o diagnostico de PageSpeed abaixo e gere um plano pratico para correcoes no codigo.',
      'Formato obrigatorio da resposta (Markdown):',
      '1) Resumo Executivo (maximo 5 linhas)',
      '2) Prioridades Criticas (lista ordenada por impacto)',
      '3) Correcoes de Codigo Recomendadas (com orientacao tecnica objetiva)',
      '4) Checklist de Validacao apos correcoes',
      '5) Riscos e cuidados',
      '',
      'Dados de entrada (JSON):',
      JSON.stringify({ url, threshold, runs: compactRuns }, null, 2),
    ].join('\n'),
  }
}

async function askOpenAi({ model, prompt }) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    throw new Error('Defina OPENAI_API_KEY para consulta a LLM. Use --no-llm se quiser apenas coleta da API.')
  }

  const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'
  const endpoint = `${baseUrl.replace(/\/$/, '')}/chat/completions`

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
    }),
  })

  const responseText = await response.text()
  if (!response.ok) {
    throw new Error(`LLM API erro ${response.status}: ${responseText}`)
  }

  const parsed = JSON.parse(responseText)
  const content = parsed?.choices?.[0]?.message?.content

  if (!content || typeof content !== 'string') {
    throw new Error('Resposta da LLM veio sem conteudo textual.')
  }

  return content.trim()
}

async function saveOutputs({ outputDir, timestamp, summary, llmResponse }) {
  await mkdir(outputDir, { recursive: true })

  const rawPath = path.join(outputDir, `pagespeed-resumo-${timestamp}.json`)
  const latestRawPath = path.join(outputDir, 'pagespeed-resumo-latest.json')
  await writeFile(rawPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  await writeFile(latestRawPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')

  if (llmResponse) {
    const llmPath = path.join(outputDir, `llm-analise-${timestamp}.md`)
    const latestLlmPath = path.join(outputDir, 'llm-analise-latest.md')
    await writeFile(llmPath, `${llmResponse}\n`, 'utf8')
    await writeFile(latestLlmPath, `${llmResponse}\n`, 'utf8')
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))

  if (!args.url) {
    console.error(getUsage())
    process.exitCode = 1
    return
  }

  if (args.threshold < 0 || args.threshold > 100) {
    throw new Error('Threshold invalido. Use valor entre 0 e 100.')
  }

  const url = normalizeUrl(args.url)
  const strategies = resolveStrategies(args.strategy)
  const pageSpeedApiKey = getPageSpeedApiKey()

  const runs = []
  for (const strategy of strategies) {
    const rawResponse = await runPageSpeedAudit({ apiKey: pageSpeedApiKey, url, strategy })
    runs.push({
      strategy,
      rawResponse,
      scores: extractScores(rawResponse),
      failingAudits: extractFailingAudits(rawResponse),
    })
  }

  const summary = {
    executedAt: new Date().toISOString(),
    url,
    strategy: args.strategy,
    threshold: args.threshold,
    runs: runs.map((run) => ({
      strategy: run.strategy,
      scores: run.scores,
      belowThreshold: isBelowThreshold(run.scores, args.threshold),
      failingAudits: run.failingAudits,
    })),
    deterministicReport: buildDeterministicReport({ url, threshold: args.threshold, runs }),
  }

  let llmResponse = null
  if (!args.noLlm) {
    const prompt = buildLlmPrompt({ url, threshold: args.threshold, runs })
    llmResponse = await askOpenAi({ model: args.model, prompt })
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const outputDir = path.resolve(process.cwd(), args.outputDir)
  await saveOutputs({ outputDir, timestamp, summary, llmResponse })

  console.log(summary.deterministicReport)

  if (llmResponse) {
    console.log('\n---\n')
    console.log('# Resposta da LLM\n')
    console.log(llmResponse)
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
