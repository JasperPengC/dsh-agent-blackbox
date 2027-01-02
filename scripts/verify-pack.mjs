#!/usr/bin/env node

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const temporaryRoot = await mkdtemp(join(tmpdir(), 'dsh-agent-blackbox-pack-'))
const roots = Object.fromEntries(['dsh', 'claude', 'codex'].map((name) => [name, join(temporaryRoot, `empty-${name}-root`)]))

async function readFinalReliability(base) {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    const response = await fetch(`${base}/blackbox/api/reliability?runtime=dsh&limit=1`)
    assert.equal(response.status, 200)
    const result = await response.json()
    if (result.loading === false) return result
    assert.equal(result.loading, true)
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 25))
  }
  assert.fail('reliability API remained loading after 10 seconds')
}

try {
  await Promise.all(Object.values(roots).map((dir) => mkdir(dir)))
  process.env['DSH_SESSIONS_DIR'] = roots.dsh
  process.env['CLAUDE_PROJECTS_DIR'] = roots.claude
  process.env['CODEX_SESSIONS_DIR'] = roots.codex

  const packOutput = execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', temporaryRoot], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const [packed] = JSON.parse(packOutput)
  assert.ok(packed?.filename, 'npm pack should produce a tarball')
  const files = new Set(packed.files.map((file) => file.path))
  for (const file of [
    'core/retry-diagnostics.js',
    'core/reliability.js',
    'core/reliability-async.js',
    'web/retry-view.js',
    'web/reliability.html',
    'web/reliability.js',
  ]) {
    assert.ok(files.has(file), `tarball is missing ${file}`)
  }

  const tarball = join(temporaryRoot, packed.filename)
  const installRoot = join(temporaryRoot, 'install')
  execFileSync('npm', [
    'install', '--prefix', installRoot, '--no-save', '--package-lock=false',
    '--ignore-scripts', '--no-audit', '--no-fund', '--legacy-peer-deps', tarball,
  ], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

  const pluginPath = join(installRoot, 'node_modules/dsh-agent-blackbox/lib/index.js')
  const plugin = await import(pathToFileURL(pluginPath).href)
  const fixture = join(installRoot, 'node_modules/dsh-agent-blackbox/fixtures/mission-demo.ndjson')
  let handler
  plugin.apply({
    inject(_names, register) {
      register({
        effect(run) { run() },
        webServer: { register(route) { handler = route.handler; return { dispose() {} } } },
      })
    },
  }, { file: fixture })
  assert.equal(typeof handler, 'function', 'installed tarball should register its host route')

  const server = await new Promise((resolveServer, rejectServer) => {
    const instance = http.createServer((request, response) => handler(request, response))
    instance.once('error', rejectServer)
    instance.listen(0, '127.0.0.1', () => resolveServer(instance))
  })
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const reliability = await fetch(`${base}/blackbox/reliability`)
    assert.equal(reliability.status, 200)
    assert.match(await reliability.text(), /reliability|可靠性/i)
    assert.equal((await fetch(`${base}/blackbox/retry-view.js`)).status, 200)
    const retriesResponse = await fetch(`${base}/blackbox/api/retries?at=999999&limit=1`)
    assert.equal(retriesResponse.status, 200)
    const retries = await retriesResponse.json()
    assert.equal(typeof retries.total, 'number')
    assert.ok(Array.isArray(retries.records))
    assert.ok(['full', 'tail'].includes(retries.coverage))

    const initialReliabilityResponse = await fetch(`${base}/blackbox/api/reliability?runtime=dsh&limit=1`)
    assert.equal(initialReliabilityResponse.status, 200)
    const initialReliability = await initialReliabilityResponse.json()
    assert.equal(typeof initialReliability.loading, 'boolean')
    const reliabilityReport = initialReliability.loading ? await readFinalReliability(base) : initialReliability
    assert.equal(reliabilityReport.loading, false)
    if (reliabilityReport.error !== undefined) {
      assert.equal(typeof reliabilityReport.error, 'string')
      assert.ok(reliabilityReport.error.length > 0)
    } else {
      assert.ok(Array.isArray(reliabilityReport.report.patterns))
      assert.ok(reliabilityReport.report.coverage && typeof reliabilityReport.report.coverage === 'object')
    }
    const live = await (await fetch(`${base}/blackbox/api/live`)).json()
    assert.equal(typeof live.eventCount, 'number')
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose))
  }

  const manifest = JSON.parse(await readFile(join(installRoot, 'node_modules/dsh-agent-blackbox/package.json'), 'utf8'))
  const sourceManifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  assert.equal(manifest.version, sourceManifest.version)
  assert.equal(manifest.engines?.dsh, '>=0.2.0-rc.2')
  assert.equal(manifest.peerDependencies?.['@deepseek-ai/dsh'], '*')
  assert.equal(manifest.peerDependenciesMeta?.['@deepseek-ai/dsh']?.optional, true)
  assert.ok(packed.integrity, 'npm pack should report an SRI integrity value')
  process.stdout.write(`verified ${packed.filename}: ${files.size} files, version ${manifest.version}, integrity ${packed.integrity}, reliability route and retry assets available\n`)
} finally {
  await rm(temporaryRoot, { recursive: true, force: true })
}
