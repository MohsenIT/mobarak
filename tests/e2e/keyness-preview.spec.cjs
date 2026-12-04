const { test, expect: baseExpect } = require('@playwright/test')
const baseline = require('../../docs/keyness/baseline.json')
const experimental = require('../../public/data/keyness/experimental-v1.json')

const legacy = baseline[2].rows.find(r => r.root === 'امن').score
const candidate = experimental.surahs[3]['امن']
const fa = value => String(value).replace(/[0-9]/g, digit => '۰۱۲۳۴۵۶۷۸۹'[+digit])
const percentage = value => fa(Math.round(value * 100)) + '٪'
const expect = baseExpect.configure({ timeout: 25000 })

test.skip(process.env.KEYNESS_PREVIEW_E2E !== '1', 'Run with the beta or local preview configuration')

test.beforeEach(async ({ page }) => {
  test.setTimeout(90000)
  await page.addInitScript(() => {
    localStorage.setItem('mubarak.ui-language.v1', 'fa')
    localStorage.setItem('mushaf.safavi-default.v1', 'true')
  })
  await page.route('**/api/version', route => route.fulfill({ json: { version: 'fixture' } }))
})

async function browseComparison(page, preview) {
  await page.goto('/r/s/3?from=1-50&to=51-200' + (preview ? '&keyness=experimental' : ''), { waitUntil: 'domcontentloaded' })
  return page.locator('.comparison-result').filter({ has: page.getByRole('checkbox', { name: 'ریشهٔ امن', exact: true }) })
    .locator('.comparison-result-scores')
}

test('experimental scores update both readers and preserve the connection score', async ({ page }) => {
  const prior = await browseComparison(page, false)
  await expect(prior).toContainText('کلیدواژگی ' + percentage(legacy))
  const connection = await prior.locator('span').first().textContent()
  const after = await browseComparison(page, true)
  expect(percentage(legacy)).not.toBe(percentage(candidate))
  await expect(after).toContainText('کلیدواژگی ' + percentage(candidate))
  await expect(after.locator('span').first()).toHaveText(connection)

  await page.goto('/s/3?keyness=experimental', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'منوی برنامه' }).click()
  await page.getByRole('button', { name: 'ریشه‌های کلیدی سوره' }).click()
  const index = page.getByRole('dialog', { name: 'ریشه‌های کلیدی سوره' })
  const gauge = index.locator('.idx-row').filter({ has: page.getByRole('button', { name: /^امن،/ }) }).locator('.idx-gauge-fill')
  await expect.poll(async () => {
    const width = await gauge.evaluate(element => element.style.width)
    return Number(width.match(/([\d.]+)%/)?.[1])
  }).toBeCloseTo(candidate * 100, 3)
})

test('the legacy score remains usable if the optional artifact cannot load', async ({ page }) => {
  await page.route('**/data/keyness/experimental-v1.json*', route => route.abort())
  const row = await browseComparison(page, true)
  await expect(row).toContainText('کلیدواژگی ' + percentage(legacy))
})
