#!/usr/bin/env node

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const temporaryRoot = await mkdtemp(join(tmpdir(), 'dsh-agent-blackbox-pack-'))

try {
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
    assert.equal((await fetch(`${base}/blackbox/api/reliability?runtime=unsupported`)).status, 400)
    const live = await (await fetch(`${base}/blackbox/api/live`)).json()
    assert.equal(typeof live.eventCount, 'number')
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose))
  }

  const manifest = JSON.parse(await readFile(join(installRoot, 'node_modules/dsh-agent-blackbox/package.json'), 'utf8'))
  assert.equal(manifest.version, '0.3.0')
  assert.equal(manifest.peerDependencies?.['@deepseek-ai/dsh'], '>=0.2.0-rc.2 <0.3.0-0 || 0.3.0-rc.3 || 0.4.0-rc.2')
  assert.ok(packed.integrity, 'npm pack should report an SRI integrity value')
  process.stdout.write(`verified ${packed.filename}: ${files.size} files, version ${manifest.version}, integrity ${packed.integrity}, reliability route and retry assets available\n`)
} finally {
  await rm(temporaryRoot, { recursive: true, force: true })
}
