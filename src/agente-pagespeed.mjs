#!/usr/bin/env node

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo']
const DEFAULT_THRESHOLD = 95
const DEFAULT_MODEL = process.env.OPENAI_MODEL || 'gpt-4.1-mini'
const DEFAULT_LLM_OUTPUT = 'json'

function parseArgs(argv) {
  const args = {
    url: '',
    strategy: 'both',
    threshold: DEFAULT_THRESHOLD,
    noLlm: false,
    model: DEFAULT_MODEL,
    outputDir: 'saidas/pagespeed',
    llmOutput: DEFAULT_LLM_OUTPUT,
    preserveVideoQuality: true,
    targetRepo: process.env.TARGET_REPO || '',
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

    if (arg === '--llm-output') {
      args.llmOutput = argv[index + 1] || args.llmOutput
      index += 1
      continue
    }

    if (arg === '--target-repo') {
      args.targetRepo = argv[index + 1] || args.targetRepo
      index += 1
      continue
    }

    if (arg === '--no-llm') {
      args.noLlm = true
      continue
    }

    if (arg === '--allow-video-quality-loss') {
      args.preserveVideoQuality = false
      continue
    }
  }

  return args
}

function getUsage() {
  return [
    'Uso:',
    '  node src/agente-pagespeed.mjs --url https://exemplo.com [--strategy both] [--threshold 95]',
    '',
    'Opcoes:',
    '  --url                        URL a ser auditada (obrigatorio)',
    '  --strategy                   mobile | desktop | both (padrao: both)',
    '  --threshold                  score minimo para considerar aprovado (padrao: 95)',
    '  --no-llm                     executa apenas coleta do PageSpeed sem consulta a LLM',
    '  --model                      modelo da LLM (padrao: OPENAI_MODEL ou gpt-4.1-mini)',
    '  --llm-output                 json | markdown (padrao: json)',
    '  --target-repo                repositorio alvo para contexto da resposta',
    '  --allow-video-quality-loss   permite recomendacoes agressivas de reducao de qualidade de video',
    '  --output-dir                 pasta de saida para relatorios (padrao: saidas/pagespeed)',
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

function resolveLlmOutput(llmOutput) {
  if (llmOutput === 'json' || llmOutput === 'markdown') {
    return llmOutput
  }

  throw new Error('Valor invalido para --llm-output. Use json ou markdown.')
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

function extractHeavyResources(pageSpeedResponse, limit = 10) {
  const items = pageSpeedResponse?.lighthouseResult?.audits?.['network-requests']?.details?.items

  if (!Array.isArray(items)) {
    return []
  }

  return items
    .map((item) => ({
      url: item.url || 'N/A',
      transferSize: typeof item.transferSize === 'number' ? item.transferSize : 0,
      resourceType: item.resourceType || 'other',
      mimeType: item.mimeType || 'unknown',
      isVideo: isVideoResource(item),
    }))
    .sort((left, right) => right.transferSize - left.transferSize)
    .slice(0, limit)
}

function isVideoResource(resource) {
  const url = typeof resource.url === 'string' ? resource.url.toLowerCase() : ''
  const mimeType = typeof resource.mimeType === 'string' ? resource.mimeType.toLowerCase() : ''
  const resourceType = typeof resource.resourceType === 'string' ? resource.resourceType.toLowerCase() : ''

  return (
    url.includes('.mp4') ||
    url.includes('.webm') ||
    url.includes('.m3u8') ||
    url.includes('.mpd') ||
    mimeType.includes('video') ||
    resourceType === 'media'
  )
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

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return 'N/A'
  }

  if (bytes < 1024) {
    return `${bytes} B`
  }

  const kib = bytes / 1024
  if (kib < 1024) {
    return `${kib.toFixed(1)} KiB`
  }

  const mib = kib / 1024
  return `${mib.toFixed(2)} MiB`
}

function buildDeterministicReport({ url, threshold, runs, preserveVideoQuality }) {
  const lines = []
  lines.push('# Relatorio objetivo de PageSpeed')
  lines.push('')
  lines.push(`URL: ${url}`)
  lines.push(`Threshold: ${threshold}`)
  lines.push(`Preservar qualidade de video: ${preserveVideoQuality ? 'sim' : 'nao'}`)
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
    lines.push('### Recursos mais pesados')

    if (run.heavyResources.length === 0) {
      lines.push('- Sem dados de recursos de rede nesta execucao.')
    } else {
      for (const resource of run.heavyResources) {
        const marker = resource.isVideo ? ' [video]' : ''
        lines.push(`- ${formatBytes(resource.transferSize)} | ${resource.resourceType}${marker} | ${resource.url}`)
      }
    }

    lines.push('')
  }

  lines.push('## Proximo passo')
  lines.push('- Enviar este relatorio para a LLM com foco em correcoes de alto impacto e baixo risco.')
  lines.push('- Se houver video pesado, otimizar entrega sem reduzir qualidade perceptivel.')

  return `${lines.join('\n')}\n`
}

function buildLlmPrompt({ url, threshold, runs, llmOutput, preserveVideoQuality, targetRepo }) {
  const compactRuns = runs.map((run) => ({
    strategy: run.strategy,
    scores: run.scores,
    belowThreshold: isBelowThreshold(run.scores, threshold),
    failingAudits: run.failingAudits,
    heavyResources: run.heavyResources,
  }))

  const videoGuidance = preserveVideoQuality
    ? [
        'Para qualquer recomendacao envolvendo video, preservar qualidade visual perceptivel.',
        'Nao reduzir resolucao ou frame rate como primeira opcao.',
        'Preferir estrategias de entrega: codec mais eficiente (AV1/VP9) com fallback MP4, preload metadata, poster adequado e stream adaptativo (HLS/DASH) quando cabivel.',
        'Quando sugerir reencode, incluir criterio de validacao de qualidade (ex.: SSIM >= 0.98 ou VMAF >= 95).',
      ]
    : ['Pode incluir reducao de qualidade de video se justificar ganho expressivo de performance.']

  const baseSystem = [
    'Voce e um especialista em performance web, SEO e acessibilidade.',
    'Responda em portugues do Brasil.',
    'Seja claro, objetivo e assertivo.',
    'Priorize orientacoes que possam ser executadas por um agente de codigo (Codex) no repositorio alvo.',
    'Nao invente dados: use apenas as evidencias recebidas.',
    ...videoGuidance,
  ].join(' ')

  const repoHint = targetRepo ? `Repositorio alvo: ${targetRepo}` : 'Repositorio alvo: nao informado'

  if (llmOutput === 'markdown') {
    return {
      system: baseSystem,
      user: [
        'Analise o diagnostico de PageSpeed abaixo e gere um plano pratico para correcoes no codigo.',
        repoHint,
        'Formato obrigatorio da resposta (Markdown):',
        '1) Resumo Executivo (maximo 5 linhas)',
        '2) Prioridades Criticas (lista ordenada por impacto)',
        '3) Correcoes de Codigo Recomendadas (com orientacao tecnica objetiva e referencia de arquivo quando possivel)',
        '4) Checklist de Validacao apos correcoes',
        '5) Riscos e cuidados',
        '',
        'Dados de entrada (JSON):',
        JSON.stringify({ url, threshold, runs: compactRuns }, null, 2),
      ].join('\n'),
    }
  }

  return {
    system: `${baseSystem} Retorne estritamente JSON valido, sem markdown e sem texto fora do JSON.`,
    user: [
      'Gere um plano codex-ready para aplicar patch no repositorio alvo com base no diagnostico.',
      repoHint,
      'Retorne exatamente no schema JSON abaixo:',
      '{',
      '  "resumo_executivo": "string",',
      '  "alvo": {',
      '    "url": "string",',
      '    "threshold": 95,',
      '    "preservar_qualidade_video": true',
      '  },',
      '  "prioridades": [',
      '    {',
      '      "id": "P1",',
      '      "titulo": "string",',
      '      "impacto": "alto|medio|baixo",',
      '      "evidencias": ["audit_id ou recurso"]',
      '    }',
      '  ],',
      '  "acoes_codex": [',
      '    {',
      '      "id": "A1",',
      '      "prioridade": "P1",',
      '      "tipo": "codigo|media|infra|qa",',
      '      "arquivos_alvo": ["caminho/arquivo"],',
      '      "objetivo": "string",',
      '      "mudancas_objetivas": ["instrucoes diretas para patch"],',
      '      "comandos_validacao": ["comandos shell"],',
      '      "criterio_aceite": "string"',
      '    }',
      '  ],',
      '  "checklist_pos_merge": ["string"],',
      '  "riscos": ["string"]',
      '}',
      'Regras obrigatorias:',
      '- Ordene as acoes por impacto e baixo risco primeiro.',
      '- Referencie arquivos quando houver indicios claros.',
      '- Em acoes de video, preserve qualidade perceptivel e priorize estrategia de entrega.',
      '- Nao inclua texto fora do JSON.',
      '',
      'Dados de entrada (JSON):',
      JSON.stringify({ url, threshold, preserveVideoQuality, runs: compactRuns }, null, 2),
    ].join('\n'),
  }
}

function extractResponseApiText(responsePayload) {
  if (typeof responsePayload?.output_text === 'string' && responsePayload.output_text.trim()) {
    return responsePayload.output_text.trim()
  }

  const output = Array.isArray(responsePayload?.output) ? responsePayload.output : []

  for (const block of output) {
    const contents = Array.isArray(block?.content) ? block.content : []
    for (const item of contents) {
      const text = item?.text
      if (typeof text === 'string' && text.trim()) {
        return text.trim()
      }
    }
  }

  return null
}

async function callResponsesApi({ endpoint, apiKey, model, prompt }) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: 'system',
          content: [{ type: 'input_text', text: prompt.system }],
        },
        {
          role: 'user',
          content: [{ type: 'input_text', text: prompt.user }],
        },
      ],
    }),
  })

  const responseText = await response.text()
  if (!response.ok) {
    throw new Error(`RESPONSES_API_ERROR_${response.status}: ${responseText}`)
  }

  const parsed = JSON.parse(responseText)
  const content = extractResponseApiText(parsed)

  if (!content) {
    throw new Error('RESPONSES_API_EMPTY_CONTENT')
  }

  return content
}

async function callChatCompletionsApi({ endpoint, apiKey, model, prompt }) {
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
    throw new Error(`CHAT_COMPLETIONS_API_ERROR_${response.status}: ${responseText}`)
  }

  const parsed = JSON.parse(responseText)
  const content = parsed?.choices?.[0]?.message?.content

  if (!content || typeof content !== 'string') {
    throw new Error('CHAT_COMPLETIONS_API_EMPTY_CONTENT')
  }

  return content.trim()
}

async function askOpenAi({ model, prompt }) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    throw new Error('Defina OPENAI_API_KEY para consulta a LLM. Use --no-llm se quiser apenas coleta da API.')
  }

  const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'
  const normalizedBase = baseUrl.replace(/\/$/, '')
  const responsesEndpoint = `${normalizedBase}/responses`
  const chatCompletionsEndpoint = `${normalizedBase}/chat/completions`

  try {
    return await callResponsesApi({
      endpoint: responsesEndpoint,
      apiKey,
      model,
      prompt,
    })
  } catch (responsesError) {
    const responseMessage = responsesError instanceof Error ? responsesError.message : String(responsesError)

    try {
      return await callChatCompletionsApi({
        endpoint: chatCompletionsEndpoint,
        apiKey,
        model,
        prompt,
      })
    } catch (chatError) {
      const chatMessage = chatError instanceof Error ? chatError.message : String(chatError)
      throw new Error(`LLM API falhou em responses e chat/completions. responses: ${responseMessage} | chat: ${chatMessage}`)
    }
  }
}

function extractJsonFromText(content) {
  const trimmed = content.trim()

  try {
    return JSON.parse(trimmed)
  } catch {
    // segue fluxo
  }

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fencedMatch?.[1]) {
    try {
      return JSON.parse(fencedMatch[1].trim())
    } catch {
      // segue fluxo
    }
  }

  const firstBrace = trimmed.indexOf('{')
  const lastBrace = trimmed.lastIndexOf('}')

  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const probableJson = trimmed.slice(firstBrace, lastBrace + 1)
    try {
      return JSON.parse(probableJson)
    } catch {
      return null
    }
  }

  return null
}

function codexPlanToMarkdown(codexPlan) {
  const lines = []

  lines.push('# Plano codex-ready (LLM)')
  lines.push('')
  lines.push(`## Resumo`)
  lines.push(codexPlan.resumo_executivo || 'N/A')
  lines.push('')

  lines.push('## Prioridades')
  for (const priority of codexPlan.prioridades || []) {
    lines.push(`- ${priority.id}: ${priority.titulo} (impacto: ${priority.impacto})`)
  }
  lines.push('')

  lines.push('## Acoes para patch')
  for (const action of codexPlan.acoes_codex || []) {
    lines.push(`### ${action.id} - ${action.prioridade} - ${action.tipo}`)
    lines.push(`- Objetivo: ${action.objetivo}`)
    lines.push(`- Arquivos alvo: ${(action.arquivos_alvo || []).join(', ') || 'N/A'}`)
    lines.push('- Mudancas objetivas:')
    for (const change of action.mudancas_objetivas || []) {
      lines.push(`  - ${change}`)
    }
    lines.push('- Validacao:')
    for (const command of action.comandos_validacao || []) {
      lines.push(`  - \`${command}\``)
    }
    lines.push(`- Criterio de aceite: ${action.criterio_aceite || 'N/A'}`)
    lines.push('')
  }

  lines.push('## Checklist pos-merge')
  for (const item of codexPlan.checklist_pos_merge || []) {
    lines.push(`- ${item}`)
  }
  lines.push('')

  lines.push('## Riscos')
  for (const risk of codexPlan.riscos || []) {
    lines.push(`- ${risk}`)
  }

  return `${lines.join('\n')}\n`
}

async function saveOutputs({ outputDir, timestamp, summary, llmResponse, llmOutput }) {
  await mkdir(outputDir, { recursive: true })

  const rawPath = path.join(outputDir, `pagespeed-resumo-${timestamp}.json`)
  const latestRawPath = path.join(outputDir, 'pagespeed-resumo-latest.json')
  await writeFile(rawPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  await writeFile(latestRawPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')

  if (!llmResponse) {
    return { codexPlan: null }
  }

  const llmRawPath = path.join(outputDir, `llm-resposta-${timestamp}.txt`)
  const llmRawLatestPath = path.join(outputDir, 'llm-resposta-latest.txt')
  await writeFile(llmRawPath, `${llmResponse}\n`, 'utf8')
  await writeFile(llmRawLatestPath, `${llmResponse}\n`, 'utf8')

  if (llmOutput === 'json') {
    const codexPlan = extractJsonFromText(llmResponse)

    if (!codexPlan) {
      return { codexPlan: null }
    }

    const planPath = path.join(outputDir, `codex-plano-${timestamp}.json`)
    const latestPlanPath = path.join(outputDir, 'codex-plano-latest.json')
    await writeFile(planPath, `${JSON.stringify(codexPlan, null, 2)}\n`, 'utf8')
    await writeFile(latestPlanPath, `${JSON.stringify(codexPlan, null, 2)}\n`, 'utf8')

    const planMarkdown = codexPlanToMarkdown(codexPlan)
    const planMarkdownPath = path.join(outputDir, `codex-plano-${timestamp}.md`)
    const latestPlanMarkdownPath = path.join(outputDir, 'codex-plano-latest.md')
    await writeFile(planMarkdownPath, planMarkdown, 'utf8')
    await writeFile(latestPlanMarkdownPath, planMarkdown, 'utf8')

    return { codexPlan }
  }

  const llmMarkdownPath = path.join(outputDir, `llm-analise-${timestamp}.md`)
  const latestLlmMarkdownPath = path.join(outputDir, 'llm-analise-latest.md')
  await writeFile(llmMarkdownPath, `${llmResponse}\n`, 'utf8')
  await writeFile(latestLlmMarkdownPath, `${llmResponse}\n`, 'utf8')

  return { codexPlan: null }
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

  const llmOutput = resolveLlmOutput(args.llmOutput)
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
      heavyResources: extractHeavyResources(rawResponse),
    })
  }

  const summary = {
    executedAt: new Date().toISOString(),
    url,
    strategy: args.strategy,
    threshold: args.threshold,
    llmOutput,
    preserveVideoQuality: args.preserveVideoQuality,
    targetRepo: args.targetRepo,
    runs: runs.map((run) => ({
      strategy: run.strategy,
      scores: run.scores,
      belowThreshold: isBelowThreshold(run.scores, args.threshold),
      failingAudits: run.failingAudits,
      heavyResources: run.heavyResources,
    })),
    deterministicReport: buildDeterministicReport({
      url,
      threshold: args.threshold,
      runs,
      preserveVideoQuality: args.preserveVideoQuality,
    }),
  }

  let llmResponse = null
  if (!args.noLlm) {
    const prompt = buildLlmPrompt({
      url,
      threshold: args.threshold,
      runs,
      llmOutput,
      preserveVideoQuality: args.preserveVideoQuality,
      targetRepo: args.targetRepo,
    })
    llmResponse = await askOpenAi({ model: args.model, prompt })
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const outputDir = path.resolve(process.cwd(), args.outputDir)
  const { codexPlan } = await saveOutputs({ outputDir, timestamp, summary, llmResponse, llmOutput })

  console.log(summary.deterministicReport)

  if (llmResponse) {
    if (llmOutput === 'json' && !codexPlan) {
      console.log('\n---\n')
      console.log('# Aviso')
      console.log('A LLM foi solicitada para JSON, mas a resposta nao foi parseada com sucesso.')
      console.log('Consulte o arquivo llm-resposta-latest.txt para analise manual.')
    }

    if (codexPlan) {
      console.log('\n---\n')
      console.log('# Plano codex-ready gerado')
      console.log('Arquivo principal: saidas/pagespeed/codex-plano-latest.json')
    } else {
      console.log('\n---\n')
      console.log('# Resposta da LLM\n')
      console.log(llmResponse)
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
