import { expect, test } from '@playwright/test'

test('public Nexus entry, SPA deep links, and gateway compatibility share one edge', async ({ page, request }, info) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/Nexus/)
  await page.screenshot({ path: info.outputPath('nexus-landing.png'), fullPage: true })
  const deepLink = await request.get('/infrastructure', { headers: { Accept: 'text/html' } })
  expect(deepLink.ok()).toBe(true)
  expect(deepLink.headers()['content-type']).toContain('text/html')
  const legacyCatalog = await request.get('/catalog')
  expect(legacyCatalog.ok()).toBe(true)
  expect((await request.get('/api/v1/catalog')).ok()).toBe(true)
  expect((await request.get('/metrics')).status()).toBe(403)
  expect((await request.get('/api/v1/MeTrIcS/')).status()).toBe(403)
  expect((await request.get('/api/v1/observability/health')).status()).toBe(401)
  expect((await request.get('/logs', { headers: { Accept: 'application/json' } })).status()).toBe(401)
  expect((await request.get('/logs', { headers: { Accept: 'text/html' } })).ok()).toBe(true)
})

test('an administrator can read live health and subscribe through the Socket.IO reverse proxy', async ({ page, request }) => {
  const token = process.env.NEXUS_E2E_TOKEN
  expect(token, 'set NEXUS_E2E_TOKEN for the Compose deployment').toBeTruthy()
  const response = await request.get('/api/v1/observability/health', { headers: { Authorization: `Bearer ${token}` } })
  expect(response.ok()).toBe(true)
  expect((await response.json()).data.nodes.some(({ id }) => id === 'gateway')).toBe(true)
  await page.goto('/')
  const relay = await page.evaluate((credential) => new Promise((resolve, reject) => {
    const endpoint = new URL('/telemetry/socket.io/?EIO=4&transport=websocket', location.href)
    endpoint.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(endpoint)
    const timer = setTimeout(() => { socket.close(); reject(new Error('Telemetry handshake timed out')) }, 8000)
    socket.onerror = () => { clearTimeout(timer); reject(new Error('WebSocket upgrade failed')) }
    socket.onmessage = ({ data }) => {
      if (data.startsWith('0')) socket.send(`40${JSON.stringify({ token: credential })}`)
      if (data.startsWith('40')) socket.send('420["telemetry:subscribe",{"services":["catalog"]}]')
      if (data.startsWith('430')) { clearTimeout(timer); socket.close(); resolve(JSON.parse(data.slice(3))[0]) }
      if (data.startsWith('44')) { clearTimeout(timer); socket.close(); reject(new Error('Telemetry authentication failed')) }
    }
  }), token)
  expect(relay).toMatchObject({ ok: true, redisReady: true })
})
