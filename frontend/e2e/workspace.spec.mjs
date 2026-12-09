import { expect, test } from '@playwright/test'

test('leaving a demo profile clears the monitoring session and assistant history', async ({ page }) => {
  const token = process.env.NEXUS_E2E_TOKEN
  expect(token, 'provide a short-lived test operator token').toBeTruthy()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/login')
  const enter = () => page.getByRole('button', { name: 'Continue as demo operator' }).click()
  await enter()
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Admin access token').fill(token)
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByText('Connected for this tab')).toBeVisible({ timeout: 10000 })
  const assistant = page.getByRole('button', { name: 'Observability assistant' })
  await assistant.click()
  await page.getByRole('button', { name: 'Explain the infrastructure architecture.' }).click()
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(page.locator('.assistant-evidence').first()).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: 'Close assistant' }).click()
  await page.getByRole('button', { name: 'User profile' }).click()
  await page.getByRole('button', { name: 'Leave demo profile' }).click()
  // Stay in the same document. A reload would clear the token even if sign-out failed.
  await page.getByRole('link', { name: 'Log in', exact: true }).first().click()
  await enter()
  await expect(page.getByText('Monitoring session disconnected')).toBeVisible()
  await assistant.click()
  await expect(page.getByText(/Connect a monitoring administrator token/)).toBeVisible()
  await expect(page.locator('.assistant-evidence')).toHaveCount(0)
  expect(errors).toEqual([])
})
