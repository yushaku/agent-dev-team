import { assert, test } from 'orca/testing'
import { cliTools, describeFailure, hostStatus } from './ledger-host'

void test('a host that never started reports no ingest and no API, and opens no listener', () => {
  assert.deepEqual(hostStatus(), { ingest: undefined, apiError: undefined, apiReady: false })
  assert.ok(!process.getActiveResourcesInfo().includes('TCPServerWrap'))
})

void test('a loading API and a failing API are described differently', () => {
  assert.equal(describeFailure(503, '{"loading":true}'), 'HTTP 503, đang tải')
  assert.equal(describeFailure(503, 'Dashboard data is temporarily unavailable'), 'HTTP 503: Dashboard data is temporarily unavailable')
  assert.equal(describeFailure(503, '{"error":"x"}'), 'HTTP 503: {"error":"x"}', 'a 503 without the loading flag is a failure')
  assert.equal(describeFailure(500, 'Dashboard request failed'), 'HTTP 500: Dashboard request failed')
  assert.equal(describeFailure(404, ''), 'HTTP 404')
})

void test('cliTools reports an API that is not started as offline', async () => {
  await assert.rejects(cliTools(), (e: unknown) => (e as { code?: string }).code === 'offline' && /chưa sẵn sàng/.test((e as Error).message))
})
