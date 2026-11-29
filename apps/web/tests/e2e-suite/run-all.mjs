import { spawn } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createStaticServer } from './helpers/mock-server.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '../../../..')
const WEB_DIR = path.resolve(REPO_ROOT, 'apps/web')
const E2E_DIR = HERE

const VALID_TIERS = new Set(['1', '2', '3', '4', 'storybook', 'all'])
const VALID_MILESTONES = new Set(['M1', 'M2', 'M3', 'M4'])

const TIER_MAP = {
  1: {
    category: 'e2e-tier1',
    files: [
      'tier1-r1-shell-tokens.e2e.mjs',
      'tier1-r2-streaming-ux.e2e.mjs',
      'tier1-r3-motion-perf-a11y.e2e.mjs',
      'tier1-r4-i18n-responsive.e2e.mjs',
    ],
  },
  2: {
    category: 'e2e-tier2',
    files: ['tier2-boundaries.e2e.mjs'],
  },
  3: {
    category: 'e2e-tier3',
    files: ['tier3-combinations.e2e.mjs'],
  },
  4: {
    category: 'e2e-tier4',
    files: ['tier4-journeys.e2e.mjs'],
  },
  storybook: {
    category: 'e2e-storybook',
    files: ['storybook-smoke.e2e.mjs'],
  },
}

const WORKSPACE_SUITES = [
  'lint',
  'format:check',
  'build',
  'build-storybook',
  'test',
  'test:pwa',
  'test:media',
  'test:requests',
  'test:subtitles',
  'test:subtitle-sync',
  'test:notifications',
]

function printUsage(stream = process.stdout) {
  stream.write(`Usage: node apps/web/tests/e2e-suite/run-all.mjs [options]

HollyFilms v3 E2E & Full Verification Orchestrator (T4-05)

Options:
  --tier=1|2|3|4|storybook|all   Filter E2E suites by tier (default: all)
  --milestone=M1|M2|M3|M4        Filter tests by milestone tag ([M1]..[M4])
  --with-workspace-suites        Run workspace lint/format/builds/unit/API/PWA & CDP perf harnesses
  --with-external                Run external-service suites (test:accounts, test:player) when available
  --json <path>                  Write machine-readable JSON summary report
  -h, --help                     Show this help message and exit 0
`)
}

function parseCliArgs(argv) {
  const options = {
    tier: 'all',
    milestone: null,
    withWorkspaceSuites: false,
    withExternal: false,
    jsonPath: null,
    help: false,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      options.help = true
      continue
    }
    if (arg === '--with-workspace-suites') {
      options.withWorkspaceSuites = true
      continue
    }
    if (arg === '--with-external') {
      options.withExternal = true
      continue
    }

    let flag = arg
    let value
    const eqIdx = arg.indexOf('=')
    if (eqIdx !== -1) {
      flag = arg.slice(0, eqIdx)
      value = arg.slice(eqIdx + 1)
    }

    if (flag === '--tier' || flag === '--milestone' || flag === '--json') {
      if (value === undefined) {
        const next = argv[i + 1]
        if (next === undefined || next.startsWith('-')) {
          throw new Error(`Missing value for ${flag}`)
        }
        value = next
        i += 1
      }
      if (flag === '--tier') {
        if (!VALID_TIERS.has(value)) {
          throw new Error(
            `Invalid --tier value "${value}". Expected one of: 1, 2, 3, 4, storybook, all`,
          )
        }
        options.tier = value
      } else if (flag === '--milestone') {
        if (!VALID_MILESTONES.has(value)) {
          throw new Error(
            `Invalid --milestone value "${value}". Expected one of: M1, M2, M3, M4`,
          )
        }
        options.milestone = value
      } else {
        if (!value.trim()) {
          throw new Error('Missing non-empty path for --json')
        }
        options.jsonPath = value
      }
      continue
    }

    throw new Error(`Unknown argument: ${arg}`)
  }

  return options
}

function runCommand({ label, command, args, cwd, env, quiet = false }) {
  const started = performance.now()
  const display = `${command} ${args.join(' ')}`
  if (!quiet) {
    process.stdout.write(`\n=== [${label}] ${display} ===\n`)
  }

  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env: env ?? process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })

    const stdoutChunks = []
    const stderrChunks = []

    child.stdout?.on('data', (chunk) => {
      stdoutChunks.push(chunk)
      if (!quiet) {
        process.stdout.write(chunk)
      }
    })

    child.stderr?.on('data', (chunk) => {
      stderrChunks.push(chunk)
      if (!quiet) {
        process.stderr.write(chunk)
      }
    })

    child.on('error', (error) => {
      const durationMs = Math.round(performance.now() - started)
      if (!quiet) {
        process.stderr.write(`[${label}] spawn error: ${error.message}\n`)
      }
      resolve({
        exitCode: 1,
        durationMs,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr:
          `${Buffer.concat(stderrChunks).toString('utf8')}\n${error.message}`.trim(),
      })
    })

    child.on('close', (code) => {
      const durationMs = Math.round(performance.now() - started)
      resolve({
        exitCode: code ?? 1,
        durationMs,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
      })
    })
  })
}

function runCorepackYarn({ label, yarnArgs, cwd = REPO_ROOT, env }) {
  if (process.platform === 'win32') {
    const comSpec = process.env.ComSpec || 'cmd.exe'
    return runCommand({
      label,
      command: comSpec,
      args: ['/d', '/s', '/c', 'corepack', 'yarn', ...yarnArgs],
      cwd,
      env,
    })
  }
  return runCommand({
    label,
    command: 'corepack',
    args: ['yarn', ...yarnArgs],
    cwd,
    env,
  })
}

function runNodeScript({ label, args, cwd = REPO_ROOT, env }) {
  return runCommand({
    label,
    command: process.execPath,
    args,
    cwd,
    env,
  })
}

async function fileHasMilestoneTests(filePath, milestone) {
  const source = await fsp.readFile(filePath, 'utf8')
  const pattern = new RegExp(
    `(?:^|[^\\w$.])(?:test|it)\\s*\\(\\s*['"\`][^'"\`]*\\[${milestone}\\]`,
    'm',
  )
  return pattern.test(source)
}

async function checkDockerAvailable() {
  const result = await runCommand({
    label: 'docker-check',
    command: 'docker',
    args: ['info'],
    cwd: REPO_ROOT,
    quiet: true,
  })
  return result.exitCode === 0
}

function buildSummary(results) {
  let passed = 0
  let failed = 0
  let skipped = 0
  for (const entry of results) {
    if (entry.status === 'pass') passed += 1
    else if (entry.status === 'fail') failed += 1
    else if (entry.status === 'skipped') skipped += 1
  }
  return {
    total: results.length,
    passed,
    failed,
    skipped,
  }
}

async function writeJsonReport(jsonPath, report) {
  const resolved = path.resolve(process.cwd(), jsonPath)
  await fsp.mkdir(path.dirname(resolved), { recursive: true })
  await fsp.writeFile(resolved, JSON.stringify(report, null, 2), 'utf8')
  return resolved
}

function selectedTiersForOption(tierOption) {
  if (tierOption === 'all') {
    return ['1', '2', '3', '4', 'storybook']
  }
  return [tierOption]
}

async function main() {
  let options
  try {
    options = parseCliArgs(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(
      `Error: ${error instanceof Error ? error.message : String(error)}\n\n`,
    )
    printUsage(process.stderr)
    return 2
  }

  if (options.help) {
    printUsage(process.stdout)
    return 0
  }

  const startedIso = new Date().toISOString()
  const runStartMs = performance.now()
  const results = []
  const perfSummary = {}

  const distDir = path.resolve(
    process.env.HOLLYFILMS_DIST_DIR || path.join(WEB_DIR, 'dist'),
  )
  const storybookDir = path.resolve(
    process.env.HOLLYFILMS_STORYBOOK_STATIC_DIR ||
      path.join(WEB_DIR, 'storybook-static'),
  )

  const selectedTiers = selectedTiersForOption(options.tier)

  // Pre-plan Phase B files so artifact checks know which tiers will actually execute.
  const plannedPhaseB = []
  for (const tierKey of selectedTiers) {
    const spec = TIER_MAP[tierKey]
    for (const filename of spec.files) {
      const filePath = path.join(E2E_DIR, filename)
      const name = filename.replace(/\.e2e\.mjs$/, '')
      if (!fs.existsSync(filePath)) {
        plannedPhaseB.push({
          tierKey,
          name,
          category: spec.category,
          filePath,
          skipReason: `Test file not found: ${path.relative(REPO_ROOT, filePath)}`,
        })
        continue
      }
      if (options.milestone) {
        const hasMatch = await fileHasMilestoneTests(
          filePath,
          options.milestone,
        )
        if (!hasMatch) {
          plannedPhaseB.push({
            tierKey,
            name,
            category: spec.category,
            filePath,
            skipReason: `No [${options.milestone}] tests in ${filename}`,
          })
          continue
        }
      }
      plannedPhaseB.push({
        tierKey,
        name,
        category: spec.category,
        filePath,
        skipReason: null,
      })
    }
  }

  // Fast artifact validation when --with-workspace-suites is not rebuilding artifacts.
  if (!options.withWorkspaceSuites) {
    const needsDist = plannedPhaseB.some(
      (item) => !item.skipReason && item.tierKey !== 'storybook',
    )
    const needsStorybook = plannedPhaseB.some(
      (item) => !item.skipReason && item.tierKey === 'storybook',
    )

    const missingErrors = []
    if (needsDist && !fs.existsSync(path.join(distDir, 'index.html'))) {
      missingErrors.push(
        `Missing production web build at ${path.join(distDir, 'index.html')}. Run "corepack yarn build:web" or pass --with-workspace-suites.`,
      )
    }
    if (
      needsStorybook &&
      !fs.existsSync(path.join(storybookDir, 'index.json'))
    ) {
      missingErrors.push(
        `Missing Storybook static build at ${path.join(storybookDir, 'index.json')}. Run "corepack yarn build-storybook" or pass --with-workspace-suites.`,
      )
    }

    if (missingErrors.length > 0) {
      for (const message of missingErrors) {
        process.stderr.write(`Error: ${message}\n`)
        results.push({
          name: 'artifact-check',
          category: 'prereq',
          command: 'artifact-check',
          status: 'fail',
          exitCode: 1,
          durationMs: 0,
          reason: message,
        })
      }
      const summary = buildSummary(results)
      if (options.jsonPath) {
        await writeJsonReport(options.jsonPath, {
          id: 'T4-05',
          startedAt: startedIso,
          finishedAt: new Date().toISOString(),
          durationMs: Math.round(performance.now() - runStartMs),
          options: {
            tier: options.tier,
            milestone: options.milestone,
            withWorkspaceSuites: options.withWorkspaceSuites,
            withExternal: options.withExternal,
          },
          ok: false,
          summary,
          results,
          perfSummary,
        })
      }
      return 1
    }
  }

  // Phase A — Workspace static checks, builds & unit/API/PWA suites
  if (options.withWorkspaceSuites) {
    for (const scriptName of WORKSPACE_SUITES) {
      const outcome = await runCorepackYarn({
        label: scriptName,
        yarnArgs: [scriptName],
      })
      results.push({
        name: scriptName,
        category: 'workspace',
        command: `corepack yarn ${scriptName}`,
        status: outcome.exitCode === 0 ? 'pass' : 'fail',
        exitCode: outcome.exitCode,
        durationMs: outcome.durationMs,
      })
    }
  }

  // Phase B — E2E Tiers (--tier & --milestone)
  for (const item of plannedPhaseB) {
    const relPath = path.relative(REPO_ROOT, item.filePath)
    const testArgs = options.milestone
      ? ['--test', `--test-name-pattern=\\[${options.milestone}\\]`, relPath]
      : ['--test', relPath]
    const cmdString = `node ${testArgs.join(' ')}`

    if (item.skipReason) {
      process.stdout.write(
        `\n=== [${item.name}] SKIPPED: ${item.skipReason} ===\n`,
      )
      results.push({
        name: item.name,
        category: item.category,
        command: cmdString,
        status: 'skipped',
        exitCode: null,
        durationMs: 0,
        reason: item.skipReason,
      })
      continue
    }

    const outcome = await runNodeScript({
      label: item.name,
      args: testArgs,
    })
    results.push({
      name: item.name,
      category: item.category,
      command: cmdString,
      status: outcome.exitCode === 0 ? 'pass' : 'fail',
      exitCode: outcome.exitCode,
      durationMs: outcome.durationMs,
    })
  }

  // Phase C — 4 CDP & Playwright Performance Harnesses
  if (options.withWorkspaceSuites) {
    let tmpDir = null
    let sbServer = null
    try {
      tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'hf-e2e-perf-'))
      if (fs.existsSync(path.join(storybookDir, 'index.json'))) {
        sbServer = await createStaticServer(storybookDir)
      }

      const perfCpu = process.env.PERF_CPU || '4'
      const perfTasks = [
        {
          name: 'intro-performance',
          script: 'apps/web/tests/intro-performance.mjs',
          args: [],
          outputFile: path.join(tmpDir, 'intro-performance.json'),
          requiresStorybook: true,
          requiresDist: false,
        },
        {
          name: 'animation-performance',
          script: 'apps/web/tests/animation-performance.mjs',
          args: [],
          outputFile: path.join(tmpDir, 'animation-performance.json'),
          requiresStorybook: true,
          requiresDist: false,
        },
        {
          name: 'landing-journey',
          script: 'apps/web/tests/landing-journey.mjs',
          args: [distDir, path.join(tmpDir, 'landing-journey.json')],
          outputFile: path.join(tmpDir, 'landing-journey.json'),
          requiresStorybook: false,
          requiresDist: true,
        },
        {
          name: 'catalogue-journeys',
          script: 'apps/web/tests/catalogue-journeys.mjs',
          args: [distDir, path.join(tmpDir, 'catalogue-journeys.json')],
          outputFile: path.join(tmpDir, 'catalogue-journeys.json'),
          requiresStorybook: false,
          requiresDist: true,
        },
      ]

      const hasDist = fs.existsSync(path.join(distDir, 'index.html'))

      for (const task of perfTasks) {
        if (task.requiresStorybook && !sbServer) {
          const reason = `Storybook static directory unavailable at ${storybookDir}`
          results.push({
            name: task.name,
            category: 'perf',
            command: `node ${task.script}`,
            status: 'fail',
            exitCode: 1,
            durationMs: 0,
            reason,
          })
          continue
        }
        if (task.requiresDist && !hasDist) {
          const reason = `Production dist unavailable at ${distDir}`
          results.push({
            name: task.name,
            category: 'perf',
            command: `node ${task.script}`,
            status: 'fail',
            exitCode: 1,
            durationMs: 0,
            reason,
          })
          continue
        }

        const taskEnv = {
          ...process.env,
          ...(task.requiresStorybook
            ? {
                PERF_BASE_URL: sbServer.baseUrl,
                PERF_OUTPUT: task.outputFile,
                PERF_CPU: perfCpu,
              }
            : {}),
        }

        const outcome = await runNodeScript({
          label: task.name,
          args: [task.script, ...task.args],
          env: taskEnv,
        })

        if (fs.existsSync(task.outputFile)) {
          try {
            const parsed = JSON.parse(
              await fsp.readFile(task.outputFile, 'utf8'),
            )
            perfSummary[task.name] = parsed
          } catch (error) {
            perfSummary[task.name] = {
              parseError:
                error instanceof Error ? error.message : String(error),
            }
          }
        }

        results.push({
          name: task.name,
          category: 'perf',
          command: `node ${[task.script, ...task.args].join(' ')}`,
          status: outcome.exitCode === 0 ? 'pass' : 'fail',
          exitCode: outcome.exitCode,
          durationMs: outcome.durationMs,
        })
      }
    } finally {
      await sbServer?.close().catch(() => {})
      if (tmpDir) {
        await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {})
      }
    }
  }

  // Phase D — External Services Suites
  if (options.withExternal) {
    const hasAccountsEnv = Boolean(
      process.env.HOLLYFILMS_TEST_DATABASE_URL &&
      process.env.HOLLYFILMS_TEST_JELLYFIN_URL,
    )
    if (hasAccountsEnv) {
      const outcome = await runCorepackYarn({
        label: 'test:accounts',
        yarnArgs: ['test:accounts'],
      })
      results.push({
        name: 'test:accounts',
        category: 'external',
        command: 'corepack yarn test:accounts',
        status: outcome.exitCode === 0 ? 'pass' : 'fail',
        exitCode: outcome.exitCode,
        durationMs: outcome.durationMs,
      })
    } else {
      const reason =
        'Missing HOLLYFILMS_TEST_DATABASE_URL or HOLLYFILMS_TEST_JELLYFIN_URL'
      process.stdout.write(`\n=== [test:accounts] SKIPPED: ${reason} ===\n`)
      results.push({
        name: 'test:accounts',
        category: 'external',
        command: 'corepack yarn test:accounts',
        status: 'skipped',
        exitCode: null,
        durationMs: 0,
        reason,
      })
    }

    const dockerReady = await checkDockerAvailable()
    if (dockerReady) {
      const outcome = await runCorepackYarn({
        label: 'test:player',
        yarnArgs: ['test:player'],
      })
      results.push({
        name: 'test:player',
        category: 'external',
        command: 'corepack yarn test:player',
        status: outcome.exitCode === 0 ? 'pass' : 'fail',
        exitCode: outcome.exitCode,
        durationMs: outcome.durationMs,
      })
    } else {
      const reason = 'Docker daemon unavailable'
      process.stdout.write(`\n=== [test:player] SKIPPED: ${reason} ===\n`)
      results.push({
        name: 'test:player',
        category: 'external',
        command: 'corepack yarn test:player',
        status: 'skipped',
        exitCode: null,
        durationMs: 0,
        reason,
      })
    }
  }

  const finishedIso = new Date().toISOString()
  const durationMs = Math.round(performance.now() - runStartMs)
  const summary = buildSummary(results)
  const ok = summary.failed === 0

  const report = {
    id: 'T4-05',
    startedAt: startedIso,
    finishedAt: finishedIso,
    durationMs,
    options: {
      tier: options.tier,
      milestone: options.milestone,
      withWorkspaceSuites: options.withWorkspaceSuites,
      withExternal: options.withExternal,
    },
    ok,
    summary,
    results,
    perfSummary,
  }

  if (options.jsonPath) {
    const writtenPath = await writeJsonReport(options.jsonPath, report)
    process.stdout.write(`\nWrote JSON report: ${writtenPath}\n`)
  }

  process.stdout.write(
    `\n=== [T4-05 Summary] total=${summary.total} passed=${summary.passed} failed=${summary.failed} skipped=${summary.skipped} durationMs=${durationMs} ===\n`,
  )
  for (const r of results) {
    const detail = r.reason ? ` (${r.reason})` : ''
    process.stdout.write(
      `  - ${r.status.toUpperCase().padEnd(7)} [${r.category}] ${r.name} (${r.durationMs}ms)${detail}\n`,
    )
  }

  return ok ? 0 : 1
}

const exitCode = await main()
process.exit(exitCode)
