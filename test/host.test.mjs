import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { fileURLToPath } from 'node:url'

const plugin = await import('../lib/index.js')

test('exports the cordis plugin name and apply()', () => {
  assert.equal(plugin.name, 'agent-blackbox')
  assert.equal(typeof plugin.apply, 'function')
})

test('serves the panel and API through a host web server', async () => {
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
    assert.equal((await fetch(`${base}/blackbox/api/reliability?runtime=unsupported`)).status, 400)
    const reliabilityApi = await (await fetch(`${base}/blackbox/api/live`)).json()
    assert.equal(typeof reliabilityApi.eventCount, 'number')
  } finally {
    server.close()
  }
})
