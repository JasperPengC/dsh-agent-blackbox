import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const plugin = await import('../lib/index.js')

async function readFinalReliability(base) {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    const response = await fetch(`${base}/blackbox/api/reliability?runtime=dsh&limit=1`)
    assert.equal(response.status, 200)
    const result = await response.json()
    if (result.loading === false) return result
    assert.equal(result.loading, true)
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  assert.fail('reliability API remained loading after 10 seconds')
}

test('exports the cordis plugin name and apply()', () => {
  assert.equal(plugin.name, 'agent-blackbox')
  assert.equal(typeof plugin.apply, 'function')
})

test('declares an open DSH compatibility floor and wildcard peer', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.engines?.dsh, '>=0.2.0-rc.2')
  assert.equal(pkg.peerDependencies?.['@deepseek-ai/dsh'], '*')
  assert.equal(pkg.peerDependenciesMeta?.['@deepseek-ai/dsh']?.optional, true)
})

test('serves the panel and API through a host web server', async () => {
  const roots = mkdtempSync(join(tmpdir(), 'dsh-agent-blackbox-host-roots-'))
  const previousRoots = Object.fromEntries(['DSH_SESSIONS_DIR', 'CLAUDE_PROJECTS_DIR', 'CODEX_SESSIONS_DIR'].map((key) => [key, process.env[key]]))
  for (const [key, dir] of [['DSH_SESSIONS_DIR', 'dsh'], ['CLAUDE_PROJECTS_DIR', 'claude'], ['CODEX_SESSIONS_DIR', 'codex']]) {
    const path = join(roots, dir)
    mkdirSync(path)
    process.env[key] = path
  }
  let handler = null
  plugin.apply({
    inject(_names, fn) {
      fn({
        effect: (run) => run(),
        webServer: {
          register(route) {
            handler = route.handler
            return { dispose() {} }
          },
        },
      })
    },
  }, { file: fileURLToPath(new URL('../fixtures/mission-demo.ndjson', import.meta.url)) })
  assert.equal(typeof handler, 'function')

  const server = http.createServer((req, res) => handler(req, res))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const page = await fetch(`${base}/blackbox/`)
    assert.equal(page.status, 200)
    assert.match(await page.text(), /agent-blackbox|黑匣|会话/)
    const live = await (await fetch(`${base}/blackbox/api/live`)).json()
    assert.equal(typeof live.eventCount, 'number')
    const failures = await (await fetch(`${base}/blackbox/api/failures?direction=first`)).json()
    assert.ok(failures.count > 0)
    assert.equal(typeof failures.event.seq, 'number')
    assert.equal((await fetch(`${base}/blackbox/failure-navigation.js`)).status, 200)
    const reliabilityPage = await fetch(`${base}/blackbox/reliability`)
    assert.equal(reliabilityPage.status, 200)
    assert.match(await reliabilityPage.text(), /可靠性|Reliability/)
    assert.equal((await fetch(`${base}/blackbox/reliability.js`)).status, 200)
    assert.equal((await fetch(`${base}/blackbox/retry-view.js`)).status, 200)
    const retriesResponse = await fetch(`${base}/blackbox/api/retries?at=999999&limit=1`)
    assert.equal(retriesResponse.status, 200)
    const retries = await retriesResponse.json()
    assert.equal(typeof retries.total, 'number')
    assert.ok(Array.isArray(retries.records))
    assert.ok(['full', 'tail'].includes(retries.coverage))

    const reliabilityResponse = await fetch(`${base}/blackbox/api/reliability?runtime=dsh&limit=1`)
    assert.equal(reliabilityResponse.status, 200)
    const initialReliability = await reliabilityResponse.json()
    assert.equal(typeof initialReliability.loading, 'boolean')
    let reliability = initialReliability
    if (reliability.loading) reliability = await readFinalReliability(base)
    assert.equal(reliability.loading, false)
    if (reliability.error !== undefined) {
      assert.equal(typeof reliability.error, 'string')
      assert.ok(reliability.error.length > 0)
    } else {
      assert.ok(Array.isArray(reliability.report.patterns))
      assert.ok(reliability.report.coverage && typeof reliability.report.coverage === 'object')
    }
  } finally {
    server.close()
    for (const [key, value] of Object.entries(previousRoots)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    rmSync(roots, { recursive: true, force: true })
  }
})
