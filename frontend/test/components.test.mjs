import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' })
after(() => vite.close())

test('the closed assistant stays collapsed and the opened assistant requires monitoring credentials', async (t) => {
  const { default: AssistantPanel } = await vite.ssrLoadModule('/src/components/assistant.tsx')
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })
  t.after(() => client.clear())
  function render(open) {
    return renderToStaticMarkup(createElement(QueryClientProvider, { client },
      createElement(MemoryRouter, null, createElement(AssistantPanel, { open, close() {} }))))
  }
  assert.equal(render(false), '')
  const panel = render(true)
  assert.match(panel, /aria-labelledby="assistant-title"/)
  assert.match(panel, /monitoring administrator token/)
  assert.match(panel, /href="\/settings"/)
  assert.doesNotMatch(panel, /<textarea/)
})

test('the production landing page shows the Nexus workspace entry', async () => {
  const { default: Landing } = await vite.ssrLoadModule('/src/pages/Landing.tsx')
  const markup = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Landing)))
  assert.match(markup, /Nexus/i)
  assert.match(markup, /href="\/(?:overview|login)"/)
})
