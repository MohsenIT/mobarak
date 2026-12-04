const { expect, test } = require('@playwright/test');
const labels = require('../../src/messages/fa.json');

test.skip(process.env.SEARCH_AND_GO_PHASE_3_E2E !== '1', 'Run against the Search and Go Phase 3 preview.');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mubarak.ui-language.v1', 'fa');
    localStorage.setItem('mushaf.safavi-default.v1', 'true');
  });
  await page.route('**/api/version', route => route.fulfill({ json: { version: 'fixture', releases: [] } }));
});

async function showControls(page) {
  const controls = page.locator('[data-phase3-controls]');
  await expect(controls).toBeVisible();
  await expect(page.locator('[data-phase3-scope]')).toBeVisible();
  await expect(controls.locator('[data-phase3-more]')).toBeVisible();
  return controls;
}

const addresses = panel => panel.locator('[data-search-address]').evaluateAll(cards => cards.map(card => card.dataset.searchAddress));

test('quick and advanced search agree on the matches for a multiword query', async ({ page }) => {
  await page.goto('/s/20/a/34');
  await expect(page.locator('.reader-quick-search-trigger [data-reader-search-icon=quick]')).toBeVisible();
  await expect(page.locator('.reader-surah-link > [data-reader-search-icon=advanced]:first-child')).toBeVisible();
  await expect(page.locator('.reader-surah-link > .lucide-chevron-down:last-child')).toBeVisible();
  await page.locator('.reader-quick-search-trigger').click();
  const quick = page.locator('.quick-surah-search');
  await expect(quick.locator('.dictation-leading-icon .lucide-search')).toBeVisible();
  await expect(quick.locator('.quick-search-advanced [data-reader-search-icon=advanced]')).toBeVisible();
  await quick.getByRole('button', { name: 'کل قرآن', exact: true }).click();
  const settings = quick.locator('.quick-search-settings');
  const settingsTrigger = settings.locator('summary');
  await settingsTrigger.click();
  await settings.getByRole('switch', { name: 'پذیرش واژهٔ میانی' }).click();
  await settings.getByRole('switch', { name: 'رعایت توالی واژه‌ها' }).click();
  await settingsTrigger.press('Escape');
  await quick.getByRole('searchbox').fill('صبر نصر');
  await page.locator('.quick-search-status .analysis-position-button').click({ timeout: 30000 });
  const popup = page.locator('.quick-search-result-picker');
  const rows = popup.locator('[data-search-address]');
  await expect(rows.first()).toBeVisible();
  const quickResults = await addresses(popup);
  const matchedWords = await rows.first().locator('[data-search-match]').allTextContents();
  const normalize = text => text.replace(/\p{M}|ـ/gu, '');
  expect(matchedWords.some(word => normalize(word).includes('صبر'))).toBeTruthy();
  expect(matchedWords.some(word => normalize(word).includes('نصر'))).toBeTruthy();
  expect(matchedWords.map(normalize)).not.toContain('و');
  await expect(rows.first().locator('[data-highlight-state="selected"]')).toHaveText(matchedWords[0]);
  await popup.locator('.occurrence-picker-close').click();
  await quick.locator('.quick-search-advanced').click();
  const advanced = page.locator('[data-search-and-go]');
  await expect(advanced.locator('.search-page-input > .lucide-search')).toBeVisible();
  await expect(advanced.getByRole('combobox')).toHaveValue('صبر نصر');
  await expect(advanced.locator('[data-search-address]').first()).toBeVisible({ timeout: 30000 });
  const advancedResults = await addresses(advanced);
  expect(advancedResults).toEqual(quickResults.slice(0, advancedResults.length));
});

test('empty search stays active after blur and clear until Browse is chosen', async ({ page }) => {
  await page.goto('/s/20/a/34');
  await page.locator('.reader-surah-link').click();
  const entry = await page.evaluate(() => navigation.currentEntry.key);
  const panel = page.locator('[data-search-and-go]');
  const input = panel.getByRole('combobox');
  const browse = panel.locator('.drawer-content-shell');
  const empty = panel.locator('.search-and-go-empty');
  await expect(browse).toBeVisible();
  await input.click();
  await expect(browse).toBeHidden();
  await expect(empty.getByRole('heading')).toHaveText(labels['searchP3.emptyTitle']);
  await input.blur();
  await expect(empty).toBeVisible();
  await empty.getByRole('button', { name: 'صبر', exact: true }).click();
  await expect(input).toHaveValue('صبر');
  await expect(panel.locator('[data-search-address]').first()).toBeVisible();
  await expect(panel.locator('.search-results-summary [role=status]')).toHaveText(/آیه · .+ واژه$/);
  await input.fill('');
  await expect(empty).toBeVisible();
  await empty.getByRole('button', { name: labels['searchP3.browse'] }).click();
  await expect(browse).toBeVisible();
  await expect.poll(() => page.evaluate(() => navigation.currentEntry.key)).toBe(entry);
  await panel.getByRole('button', { name: labels['ui.685e0d6bc0'], exact: true }).click();
  await expect(page).toHaveURL(/\/s\/20\/a\/34$/);
});

test('live history saves viewed searches on clear and browser Back, and Enter confirms immediately', async ({ page }) => {
  await page.goto('/s/48');
  const trigger = page.locator('.reader-surah-link');
  await trigger.click();
  const panel = page.locator('[data-search-and-go]');
  const input = panel.getByRole('combobox');
  const chips = panel.locator('.search-and-go-history .chip');
  const results = panel.locator('[data-search-address]');
  await input.fill('نصر و فت');
  await expect(results.first()).toBeVisible();
  await input.fill('');
  await expect(chips).toHaveText(['نصر و فت']);
  await input.fill('نصر و فتح');
  await expect(results.first()).toBeVisible();
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await trigger.click();
  await input.click();
  await expect(chips).toHaveText(['نصر و فتح']);
  await input.fill('نصر');
  await expect(results.first()).toBeVisible();
  await input.fill('');
  await expect(chips).toHaveText(['نصر و فتح']);
  await input.fill('الرسالةز');
  await input.press('Enter');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('mushaf.search-and-go-history.v1')));
  expect(new URL(saved[0].operation.link, page.url()).searchParams.get('q')).toBe('الرسالةز');
  expect(saved[0].source).toBeUndefined();
});

test('outside clicks dismiss the open popup before another action can run', async ({ page }) => {
  await page.goto('/q?q=فتح+نصر&scope=all&rel=all');
  const panel = page.locator('[data-search-and-go]');
  const relation = panel.locator('details:has(.phase3-relation-popup)');
  const scope = panel.locator('[data-phase3-scope]');
  await relation.locator('summary').click();
  await expect(relation).toHaveAttribute('open', '');
  await scope.locator('summary').click();
  await expect(relation).not.toHaveAttribute('open', '');
  await expect(scope).not.toHaveAttribute('open', '');
  await scope.locator('summary').click();
  await expect(scope).toHaveAttribute('open', '');
  const help = panel.getByRole('button', { name: labels['searchAndGo.help'], exact: true });
  await help.click();
  await expect(scope).not.toHaveAttribute('open', '');
  await expect(help).toHaveAttribute('aria-expanded', 'false');
  await help.click();
  await expect(help).toHaveAttribute('aria-expanded', 'true');
});

test('empty focus displays real mixed history with persistent pins and replay', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/s/20/a/34');
  const trigger = page.locator('.reader-surah-link');
  const panel = page.locator('[data-search-and-go]');
  const input = panel.getByRole('combobox');
  await trigger.click();
  await input.fill('طه ۴۰');
  await input.press('Enter');
  await expect(page).toHaveURL(/\/s\/20\/a\/40$/);
  await trigger.click();
  await input.fill('صبر');
  await panel.locator('.search-result-open').first().click();
  await expect(panel).toHaveCount(0);
  await trigger.click();
  await input.click();
  const history = panel.locator('.search-and-go-history');
  await expect(history.locator('li')).toHaveCount(2);
  await expect(history.locator('.lucide-search')).toHaveCount(1);
  await expect(history.locator('[data-reader-search-icon=advanced]')).toHaveCount(0);
  await expect(panel.locator('.search-and-go-empty h2')).toHaveText(labels['searchP3.history']);
  await expect(history.locator('.lucide-mouse-pointer-2')).toHaveCount(1);
  const chips = history.getByRole('button');
  await expect(chips).toHaveCount(2);
  expect((await chips.first().boundingBox()).y).toBe((await chips.last().boundingBox()).y);
  const pin = history.locator('li').filter({ has: page.locator('.lucide-mouse-pointer-2') }).getByRole('button');
  await pin.hover();
  await page.mouse.down();
  await expect(pin).toHaveAttribute('data-pinned', 'true');
  await page.mouse.up();
  await expect(input).toHaveValue('');
  await expect(history.locator('li').first().getByRole('button')).toHaveAttribute('data-pinned', 'true');
  await panel.getByRole('button', { name: labels['ui.685e0d6bc0'], exact: true }).click();
  await expect(panel).toHaveCount(0);
  await page.reload();
  await trigger.click();
  await input.click();
  await expect(history.locator('li').first().getByRole('button')).toHaveAttribute('data-pinned', 'true');
  await history.getByRole('button', { name: 'صبر', exact: true }).click();
  await expect(input).toHaveValue('صبر');
  await expect(panel.locator('.search-result-open').first()).toBeVisible();
});

test('suggestions share one RTL row while arrow selection crosses groups', async ({ page }) => {
  await page.goto('/s/20/a/34');
  await page.locator('.reader-surah-link').click();
  const input = page.locator('[data-search-and-go]').getByRole('combobox');
  await input.fill('طه');
  const row = page.locator('.search-and-go-suggestions');
  const destination = row.locator('.drawer-destination-options').getByRole('option').first();
  const completion = row.locator('[data-search-completions]').getByRole('option').first();
  await expect(completion).toBeVisible();
  await expect(row.locator('.lucide-mouse-pointer-2')).toHaveCount(1);
  await expect(destination.locator('svg')).toHaveCount(0);
  await expect(completion.locator('.lucide-search')).toHaveCount(1);
  await expect(completion.locator('[data-reader-search-icon=advanced]')).toHaveCount(0);
  const [navigationBox, completionBox] = await Promise.all([destination.boundingBox(), completion.boundingBox()]);
  expect(Math.abs(navigationBox.y - completionBox.y)).toBeLessThan(1);
  expect(navigationBox.height).toBe(completionBox.height);
  expect(navigationBox.x).toBeGreaterThan(completionBox.x);
  await expect(destination).toHaveAttribute('aria-selected', 'true');
  await input.press('ArrowDown');
  await expect(completion).toHaveAttribute('aria-selected', 'true');
});

test('a sole exact surah suggestion can be opened by tapping or submitting', async ({ page }) => {
  for (const action of ['list', 'suggestion', 'enter']) {
    await page.goto('/s/34');
    await page.locator('.reader-surah-link').click();
    const panel = page.locator('[data-search-and-go]');
    if (action === 'list') {
      await panel.locator('[data-surah-row="56"]').click();
    } else {
      const field = panel.getByRole('combobox');
      await field.fill('واقعه');
      const suggestion = panel.locator('.drawer-destination-options').getByRole('option', { name: 'سورهٔ واقعه' });
      await expect(suggestion).toHaveAttribute('aria-selected', 'true');
      if (action === 'enter') await field.press('Enter');
      else await suggestion.click();
    }
    await expect(page).toHaveURL(/\/s\/56\/a\/1$/);
    await expect(page.locator('[data-reading-scroll] [data-surah="56"][data-ayah="1"][data-pos]').first()).toBeVisible();
  }
});

test('on a narrow surface, research filters open above the summary without moving the result scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/q?q=${encodeURIComponent('صبر')}&h=0`);
  const panel = page.locator('[data-search-and-go]');
  const list = panel.locator('.search-page-results');
  const summary = panel.locator('.search-results-summary');
  await expect(panel.locator('[data-search-address]').first()).toBeVisible();
  await expect(summary.getByRole('status')).toHaveText('۸۴ آیه · ۹۲ واژه');
  await list.evaluate(element => { element.scrollTop = 300; });
  const before = await summary.boundingBox();
  const historyLength = await page.evaluate(() => history.length);
  const more = (await showControls(page)).locator('[data-phase3-more]');
  await more.click();
  const research = panel.locator('.phase3-research');
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  const box = await research.boundingBox();
  const after = await summary.boundingBox();
  expect(after.y).toBeGreaterThan(before.y);
  expect(after.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
  expect(await list.evaluate(element => element.scrollTop)).toBe(300);
  await more.click();
  await expect(research).toBeHidden();
  expect(await list.evaluate(element => element.scrollTop)).toBe(300);
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
});

test('a narrow visual viewport leaves filter controls and results reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/s/20/a/34');
  await page.locator('.reader-surah-link').click();
  const panel = page.locator('[data-search-and-go]');
  const field = panel.getByRole('combobox');
  await field.fill('صبر');
  await expect(panel.locator('.search-result-card').first()).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => innerHeight - 280 });
    visualViewport.dispatchEvent(new Event('resize'));
  });
  await expect(panel).toHaveCSS('height', '420px');
  const row = panel.locator('.phase3-options');
  await expect(panel.locator('[data-phase3-scope]')).toBeInViewport();
  await row.locator('[data-phase3-more]').click();
  await expect(panel.locator('.phase3-research')).toBeVisible();
  const results = await panel.locator('.search-page-results').boundingBox();
  expect(results.height).toBeGreaterThan(80);
});

test('a shared search restores its scoped results and preserves sort changes after reload', async ({ page }) => {
  await page.goto(`/q?q=${encodeURIComponent('علم')}&at=20&scope=current&rel=any&sort=relevance&sort=mushaf&h=0`);
  const panel = page.locator('[data-search-and-go]');
  await expect(panel.getByRole('combobox')).toHaveValue('علم');
  await expect(panel.locator('[data-search-address]').first()).toBeVisible({ timeout: 20_000 });
  expect(await addresses(panel)).toContain('20:114');
  expect((await addresses(panel)).every(address => address.startsWith('20:'))).toBe(true);

  const controls = await showControls(page);
  const scope = panel.locator('[data-phase3-scope]');
  await scope.locator('summary').click();
  await expect(scope.getByRole('tab', { name: labels['searchP3.scopeTab.single'], exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(scope.locator('.phase3-scope-pick')).toContainText('طه');
  await scope.locator('summary').click();

  await expect(controls.locator('[data-phase3-relation]')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('rel')).toBe('any');
  await controls.locator('[data-phase3-more]').click();
  await expect(controls.locator('[data-phase3-roots]')).toHaveAttribute('aria-pressed', 'false');

  const sort = panel.locator('.search-results-summary [data-phase3-sort]');
  const sortChip = sort.locator('summary');
  const relevanceWidth = (await sortChip.boundingBox()).width;
  await sort.locator('summary').click();
  await expect(sort.getByRole('button', { name: labels['searchP3.sort.relevance'], exact: true })).toHaveAttribute('aria-pressed', 'true');
  await sort.getByRole('button', { name: labels['searchP3.lowToHigh'], exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('dir')).toBe('desc');
  await sort.getByRole('button', { name: labels['searchP3.highToLow'], exact: true }).click();
  await sort.getByRole('button', { name: labels['searchP3.sort.mushaf'], exact: true }).click();
  await expect(sort).not.toHaveAttribute('open', '');
  expect((await sortChip.boundingBox()).width).toBe(relevanceWidth);
  await expect.poll(() => new URL(page.url()).searchParams.getAll('sort')).toEqual(['mushaf', 'relevance']);

  await page.reload();
  await showControls(page);
  await expect(panel.locator('.phase3-research')).toBeVisible();
  await sort.locator('summary').click();
  await expect(sort.getByRole('button', { name: labels['searchP3.sort.mushaf'], exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.locator('[data-search-address]').first()).toBeVisible({ timeout: 20_000 });
  const ayahs = (await addresses(panel)).map(address => Number(address.split(':')[1]));
  expect(ayahs).toEqual([...ayahs].sort((left, right) => left - right));
});

test('Medinan and Meccan scopes filter real phrase results by chapter', async ({ page }) => {
  await page.goto(`/q?q=${encodeURIComponent('الأسماء الحسنى')}&scope=medinan&rel=phrase&h=0`);
  const panel = page.locator('[data-search-and-go]');
  await expect(panel.locator('[data-search-address="59:24"]')).toBeVisible({ timeout: 20_000 });
  expect(await addresses(panel)).toEqual(['59:24']);

  const controls = await showControls(page);
  const scope = panel.locator('[data-phase3-scope]');
  await scope.locator('summary').click();
  await scope.getByRole('button', { name: labels['searchP3.scope.meccan'], exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('scope')).toBe('meccan');
  await expect.poll(async () => (await addresses(panel)).sort()).toEqual(['17:110', '20:8', '7:180']);
});

test('shared research filters restore the attested root, lemma, and form together', async ({ page }) => {
  const params = new URLSearchParams({ q: 'قوم', m: 'r', at: '20', scope: 'current', fr: 'قوم', fl: '>aqaAma', ff: 'IV', h: '0' });
  await page.goto(`/q?${params}`);
  const panel = page.locator('[data-search-and-go]');
  await expect(panel.locator('[data-search-address="20:14"]')).toBeVisible({ timeout: 20_000 });
  expect(await addresses(panel)).toEqual(['20:14']);

  const controls = await showControls(page);
  const research = panel.locator('.phase3-research');
  const toggle = controls.locator('[data-phase3-more]');
  await toggle.click();
  for (const group of ['roots', 'lemmas', 'forms']) {
    await expect(research.getByRole('group', { name: labels[`searchP3.filter.${group}`] }).getByRole('button', { pressed: true })).toHaveCount(1);
  }
  const selectedForm = research.getByRole('group', { name: labels['searchP3.filter.forms'] }).getByRole('button', { pressed: true });
  await selectedForm.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => new URL(page.url()).searchParams.has('ff')).toBe(false);
  await toggle.click();
  await expect(research).toBeHidden();
  await toggle.click();
  await expect(research.getByRole('button', { pressed: true })).toHaveCount(2);
});

test('return restores the original current-surah scope and same-root setting after reading elsewhere', async ({ page }) => {
  await page.goto('/s/20/a/34');
  await expect(page.locator('.startup-splash')).toHaveCount(0);
  await page.locator('.reader-surah-link').click();
  const panel = page.locator('[data-search-and-go]');
  const input = panel.getByRole('combobox');
  await input.fill('علم');
  const controls = await showControls(page);
  const scope = panel.locator('[data-phase3-scope]');
  await scope.locator('summary').click();
  await scope.getByRole('tab', { name: labels['searchP3.scopeTab.single'], exact: true }).click();
  await scope.locator('summary').click();
  await controls.locator('[data-phase3-more]').click();
  const roots = controls.locator('[data-phase3-roots]');
  await roots.click();
  await expect(roots).toHaveAttribute('aria-pressed', 'true');

  const selected = panel.locator('[data-search-address="20:114"]').getByRole('button');
  await selected.click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/s\/20\/a\/114(?:\/w\/\d+)?$/);
  await page.locator('.reader-surah-link').click();
  await input.fill('بقره ۲۵۵');
  await input.press('Enter');
  await expect(page).toHaveURL(/\/s\/2\/a\/255$/);

  await page.locator('[data-advanced-search-return]').click();
  await expect(input).toHaveValue('علم');
  const params = new URL(page.url()).searchParams;
  expect(params.get('at')).toBe('20');
  expect(params.get('scope')).toBe('single');
  await expect(selected).toHaveAttribute('aria-current', 'true', { timeout: 20_000 });
  expect((await addresses(panel)).every(address => address.startsWith('20:'))).toBe(true);
  await expect((await showControls(page)).locator('[data-phase3-roots]')).toHaveAttribute('aria-pressed', 'true');
});

test('wide and narrow search use the same inline filters only after searching', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/s/20/a/34');
  await page.locator('.reader-surah-link').click();
  const surface = page.locator('[data-search-workspace]');
  const field = surface.getByRole('combobox');
  await expect(surface.locator('.search-workspace-research')).toHaveCount(0);
  await expect(surface.locator('[data-phase3-controls]')).toHaveCount(0);
  await expect(surface.locator('.search-page-input [data-phase3-settings]')).toBeVisible();
  await expect.poll(async () => (await surface.boundingBox()).width).toBeLessThan(500);
  await field.fill('صبر');
  await expect.poll(async () => (await surface.boundingBox()).width).toBe(1280);
  await expect(surface.locator('[data-phase3-relation]')).toHaveCount(0);
  const toggle = surface.locator('[data-phase3-more]');
  await toggle.click();
  const tools = surface.locator('[data-phase3-research]');
  await expect(tools).toBeVisible();
  await field.fill('صبر نصر');
  const relation = surface.locator('[data-phase3-relation]');
  await expect(relation.locator('summary')).toHaveText('شامل همهٔ واژه‌ها');
  await expect(relation.locator('xpath=preceding-sibling::*[1]')).toHaveAttribute('data-phase3-roots', 'true');
  await expect(tools).toBeVisible();
  const [inlineWide, results] = await Promise.all([tools.boundingBox(), surface.locator('.search-page-results').boundingBox()]);
  expect(results.y).toBeGreaterThanOrEqual(inlineWide.y + inlineWide.height - 1);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(tools).toBeVisible();
  const [inline, list] = await Promise.all([tools.boundingBox(), surface.locator('.search-page-results').boundingBox()]);
  expect(list.y).toBeGreaterThanOrEqual(inline.y + inline.height - 1);
});

test('a named context jumps to its reading range and استجابت finds the recorded root', async ({ page }) => {
  await page.goto('/s/20/a/34');
  const readerSearch = page.locator('.reader-surah-link');
  await readerSearch.click();
  const surface = page.locator('[data-search-workspace]');
  const field = surface.getByRole('combobox');
  await field.fill('طه سیاق ۳');
  await expect(surface.locator('.drawer-destination-options')).toContainText('سیاق ۳');
  await field.press('Enter');
  await expect(page).toHaveURL(/\/s\/20\/a\/24$/);
  await readerSearch.click();
  await field.fill('استجابت');
  const roots = surface.locator('[data-phase3-roots]');
  if (await roots.getAttribute('aria-pressed') === 'false') await roots.click();
  await expect(surface.locator('[data-search-address="2:186"]')).toBeVisible();
});

for (const width of [320, 390, 1024]) {
  test(`search settings fit in the surah browser at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/s/2');
    await expect(page.locator('.startup-splash')).toHaveCount(0);
    const surface = page.locator('[data-search-workspace]');
    if (!await surface.isVisible()) await page.locator('.reader-surah-link').click();
    await surface.locator('.phase3-settings-trigger').click();
    await expect.poll(() => surface.evaluate(element => {
      const panel = element.getBoundingClientRect();
      const menu = element.querySelector('.phase3-settings > .reader-display-menu').getBoundingClientRect();
      return menu.left >= panel.left && menu.right <= panel.right;
    })).toBe(true);
  });
}

test('search settings travel with the query while research visibility remains a local preference', async ({ page }) => {
  await page.goto(`/q?q=${encodeURIComponent('صبر نصر')}&h=0`);
  const surface = page.locator('[data-search-workspace]');
  const settings = surface.locator('[data-phase3-settings]');
  await expect(surface.locator('.search-page-input').locator('[data-phase3-settings]')).toBeVisible();
  await expect(surface.locator('.phase3-options [data-phase3-roots]')).toBeVisible();
  await settings.locator('summary').click();
  const translation = settings.getByRole('switch', { name: labels['ui.2d6258b160'] });
  await expect(translation.locator('..').locator('svg')).toHaveAttribute('viewBox', '0 0 512 512');
  await expect(settings.getByRole('switch', { name: labels['ui.5105840a21'] })).toBeVisible();
  await expect(settings.getByRole('switch', { name: labels['ui.8a8b5ac72e'] })).toBeVisible();
  await settings.locator('[data-phase3-unit="surah"]').click();
  await settings.locator('[data-phase3-spelling]').click();
  await expect.poll(() => {
    const params = new URL(page.url()).searchParams;
    return [params.get('co'), params.get('sp')];
  }).toEqual(['surah', '1']);
  await page.reload();
  await settings.locator('summary').click();
  await expect(settings.locator('[data-phase3-unit="surah"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(settings.locator('[data-phase3-spelling]')).toHaveAttribute('aria-checked', 'true');
  await settings.locator('summary').click();
  await surface.locator('[data-phase3-more]').click();
  await expect(surface.locator('[data-phase3-research]')).toBeVisible();
  await page.reload();
  await expect(surface.locator('[data-phase3-research]')).toBeVisible();
});

test('search aligns its rows and cards and keeps features only when the query is extended', async ({ page }) => {
  await page.setViewportSize({ width: 1197, height: 850 });
  await page.goto('/q?q=صبر&scope=all&rel=all&h=0');
  const surface = page.locator('[data-search-workspace]');
  const field = surface.getByRole('combobox');
  const list = surface.locator('.search-page-results');
  const firstCard = list.locator('.search-result-card').first();
  await expect(firstCard).toBeVisible();
  const more = surface.locator('[data-phase3-more]');
  await more.click();
  const research = surface.locator('[data-phase3-research]');
  await expect(research).toBeVisible();
  for (const width of [1197, 970, 390]) {
    await page.setViewportSize({ width, height: 850 });
    const header = surface.locator('.search-and-go-header > button');
    await expect(async () => {
      const [a, b, features, card, roots, sort] = await Promise.all([
        header.first().boundingBox(), header.last().boundingBox(), research.boundingBox(), firstCard.boundingBox(),
        surface.locator('[data-phase3-roots]').boundingBox(), surface.locator('[data-phase3-sort] summary').boundingBox(),
      ]);
      const left = Math.min(a.x, b.x);
      const right = Math.max(a.x + a.width, b.x + b.width);
      for (const x of [features.x, card.x, sort.x]) expect(Math.abs(x - left)).toBeLessThan(1);
      for (const x of [features.x + features.width, card.x + card.width, roots.x + roots.width]) expect(Math.abs(x - right)).toBeLessThan(1);
    }).toPass({ timeout: 10000 });
  }
  const feature = research.locator('button[aria-pressed]').first();
  await feature.click();
  await expect(more).toHaveAttribute('data-changed', 'true');
  await field.fill('صبر نصر');
  await expect(more).toHaveAttribute('data-changed', 'true');
  await field.fill('سلم');
  await expect(more).toHaveAttribute('data-changed', 'false');
  await expect(firstCard).toBeVisible();
  await expect(research.locator('button[aria-pressed="true"]')).toHaveCount(0);
});

test('scope tabs retain selections and count matching surahs outside the active scope', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/s/20/a/34');
  await page.locator('.reader-surah-link').click();
  const surface = page.locator('[data-search-workspace]');
  await surface.getByRole('combobox').fill('صبر');
  const scope = surface.locator('[data-phase3-scope]');
  const scopeTrigger = scope.locator('summary');
  const sort = surface.locator('[data-phase3-sort] summary');
  const allColor = await scopeTrigger.evaluate(button => getComputedStyle(button).backgroundColor);
  await scopeTrigger.click();
  expect((await sort.boundingBox()).x).toBeLessThan((await scopeTrigger.boundingBox()).x);
  await scope.getByRole('tab', { name: labels['searchP3.scopeTab.many'] }).click();
  await expect(scopeTrigger).toHaveAttribute('data-changed', 'true');
  expect(await scopeTrigger.evaluate(button => getComputedStyle(button).backgroundColor)).not.toBe(allColor);
  await expect(scope.locator('[role=checkbox]').first()).toBeVisible({ timeout: 20_000 });
  await expect(surface.locator('[data-search-address]')).toHaveCount(0);
  await scope.getByRole('button', { name: labels['searchP3.scopeAllSurahs'], exact: true }).click();
  await expect(scope.locator('[role=checkbox]')).toHaveCount(114);
  await scope.getByRole('searchbox').fill('۱۱۴');
  await scope.locator('[data-surah="114"]').click();
  await scope.getByRole('button', { name: labels['searchP3.scopeHasResults'] }).click();
  await expect(scope.locator('[data-surah="114"]')).toHaveAttribute('aria-checked', 'true');
  await expect(scope.locator('[data-surah="114"] .phase3-scope-count')).toHaveText('۰ مورد');
  await scope.getByRole('tab', { name: labels['searchP3.scopeTab.single'] }).click();
  await expect(scope.locator('.phase3-scope-pick')).toContainText('طه');
  await expect(scope.locator('.phase3-scope-pick')).toContainText(labels['searchP3.scopeCurrent']);
  const stepWidths = await scope.locator('.phase3-scope-stepper > button').evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().width));
  expect(stepWidths[1]).toBeGreaterThan(Math.max(stepWidths[0], stepWidths[2]));
  await scope.getByRole('button', { name: labels['searchP3.scopePrevious'] }).click();
  await expect(scope.locator('.phase3-scope-pick')).toContainText('مریم');
  await scope.getByRole('button', { name: labels['searchP3.scopeNext'] }).click();
  await scope.getByRole('tab', { name: labels['searchP3.scopeTab.many'] }).click();
  await expect(scope.locator('[data-surah="114"]')).toHaveAttribute('aria-checked', 'true');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await surface.getByRole('combobox').fill('صبر');
  await scope.locator('summary').click();
  await expect(scope.getByRole('tab', { name: labels['searchP3.scopeTab.many'] })).toHaveAttribute('aria-selected', 'true');
  await expect(scope.locator('[data-surah="114"]')).toHaveAttribute('aria-checked', 'true');
});

test('explicit roots match and the word order switch persists through search links', async ({ page }) => {
  await page.goto('/q?q=' + encodeURIComponent('برز جحم') + '&at=83&scope=all&rel=all&sort=mushaf');
  const surface = page.locator('[data-search-workspace]');
  const field = surface.getByRole('combobox');
  const result = surface.locator('[data-search-address="79:36"]');
  await expect(result).toBeVisible({ timeout: 20_000 });
  await field.fill('جحم برز');
  await expect(result).toBeVisible({ timeout: 20_000 });
  const settings = surface.locator('[data-phase3-settings]');
  await settings.locator('summary').click();
  const firstSetting = settings.locator('.reader-display-controls > section').first();
  await expect(firstSetting.getByRole('heading')).toHaveText(labels['searchP3.matchWithin']);
  await expect(firstSetting.locator('h3 svg')).toBeVisible();
  await expect(settings.getByRole('switch').first()).toHaveAccessibleName(labels['ui.5105840a21']);
  const order = settings.getByRole('switch', { name: labels['searchP3.orderedWords'] });
  await order.click();
  await expect(order).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => new URL(page.url()).searchParams.get('wo')).toBe('1');
  await expect(result).toHaveCount(0);
  await page.reload();
  await settings.locator('summary').click();
  await expect(order).toHaveAttribute('aria-checked', 'true');
  await field.fill('برز جحم');
  await expect(result).toBeVisible({ timeout: 20_000 });
});

test('opening an ayah highlights the matched stems until search is dismissed', async ({ page }) => {
  await page.goto('/q?q=برز+جحم&s=26&scope=single&rel=all');
  const result = page.locator('[data-search-address="26:91"] .search-result-open');
  await result.click({ timeout: 30000 });
  await expect(page).toHaveURL(/\/s\/26\/a\/91$/);
  const verse = page.locator('main [data-surah="26"][data-ayah="91"]');
  await expect(verse.locator('[data-word-part="stem"][data-highlight-state="match"]')).toHaveCount(2);
  await expect(verse.locator('[data-word-part="prefix"][data-highlight-state]')).toHaveCount(0);
  await page.getByRole('button', { name: labels['ui.4d21d96f48'], exact: true }).click();
  await expect(verse.locator('[data-highlight-state="match"]')).toHaveCount(0);
});

test('reader return bands share the Quran margins and preserve the full advanced query', async ({ page }) => {
  await page.setViewportSize({ width: 686, height: 789 });
  const query = 'قال ...{0,10} موسى';
  await page.goto('/q?q=' + encodeURIComponent(query));
  const panel = page.locator('[data-search-and-go]');
  await panel.locator('[data-search-address="7:104"] button').click({ timeout: 25000 });
  const advanced = page.locator('[data-advanced-search-return]');
  await expect(advanced).toHaveText('بازگشت به جستجوی «قال ...{۰,۱۰}…»');
  await expect(advanced).toHaveAttribute('title', query);

  await page.locator('.reader-quick-search-trigger').click();
  const quick = page.locator('.quick-surah-search');
  const input = quick.getByRole('searchbox');
  await input.fill('آیه ۱۰');
  const destination = quick.locator('.quick-destination-chips .chip').first();
  await expect(destination).toHaveText('آیهٔ ۱۰ سورهٔ اعراف');
  const toolbar = await quick.boundingBox();
  expect((await advanced.boundingBox()).y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height);
  await input.press('Enter');
  const back = page.locator('[data-quick-search-return]');
  await expect(back).toBeVisible();
  await expect(page).toHaveURL(/\/s\/7\/a\/10$/);
  for (const width of [686, 1280]) {
    await page.setViewportSize({ width, height: 789 });
    const text = page.locator('.surah-pull-content [data-quran-copy-surface]').first();
    await expect(text).toBeVisible();
    const quran = await text.boundingBox();
    const reference = await back.boundingBox();
    expect(Math.abs(reference.x + reference.width - quran.x - quran.width)).toBeLessThan(2);
    const button = await advanced.boundingBox();
    expect(Math.abs(button.x + button.width - reference.x - reference.width)).toBeLessThan(2);
    const close = page.locator('.reader-search-dismiss');
    await expect(close).toHaveCount(1);
    expect(Math.abs((await close.boundingBox()).x - quran.x)).toBeLessThan(2);
    await expect(close).toHaveCSS('border-top-width', '0px');
  }
  await advanced.click();
  await expect(panel.getByRole('combobox')).toHaveValue(query);
});


test('navigation starts in a side panel and expands the same search field on focus', async ({ page }) => {
  await page.setViewportSize({ width: 970, height: 789 });
  await page.goto('/s/10/a/7');
  const toolbar = page.locator('.reader-toolbar');
  await expect(toolbar.locator('.reader-quick-search-trigger')).toHaveAttribute('title', 'جستجوی سریع');
  const trigger = toolbar.locator('.reader-surah-link');
  await expect(trigger).toHaveAttribute('title', 'جستجوی پیشرفته و پیمایش');
  await trigger.click();
  const panel = page.locator('[data-search-and-go]');
  const field = panel.getByRole('combobox');
  await expect(panel).toHaveAttribute('data-search-browse-panel', 'true');
  await expect.poll(async () => (await panel.boundingBox()).width).toBeLessThan(500);
  await expect(panel.locator('[data-surah-row]')).toHaveCount(114);
  const input = await field.elementHandle();
  await field.click();
  await expect(panel).not.toHaveAttribute('data-search-browse-panel');
  await expect.poll(async () => (await panel.boundingBox()).width).toBeGreaterThan(960);
  expect(await input.evaluate(element => element === document.activeElement)).toBe(true);
  await panel.getByRole('button', { name: 'راهنمای جستجو' }).click();
  const guide = panel.locator('.search-and-go-help');
  await expect(guide.locator('h2')).toHaveText(['پیمایش', 'جستجوی پیشرفته', 'جست‌وجوی حرفه‌ای']);
  await expect(guide.getByRole('button', { name: 'صفحه ۴۲' })).toBeVisible();
  await expect(guide.getByRole('button', { name: 'اسما الحسنی' })).toBeHidden();
  await guide.locator('summary').getByText('جستجوی پیشرفته', { exact: true }).click();
  await expect(guide.getByRole('button', { name: 'اسما الحسنی' })).toBeVisible();
  await expect(guide.getByRole('button', { name: 'قال ...{2,5} موسى' })).toBeHidden();
});

test('wide navigation leaves the reader and quick-search return usable beside it', async ({ page }) => {
  await page.setViewportSize({ width: 1197, height: 909 });
  await page.addInitScript(() => localStorage.setItem('mushaf.desktop-navigation-width', '384'));
  await page.goto('/s/10/a/7');
  const initial = page.url();
  await page.locator('.reader-surah-link').click();
  const panel = page.locator('[data-search-and-go]');
  const toolbar = page.locator('.reader-toolbar');
  const text = page.locator('.surah-pull-content [data-quran-copy-surface]').first();
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS('inline-size', '384px');
  await expect.poll(async () => {
    const p = await panel.boundingBox();
    const r = await text.boundingBox();
    return r.x + r.width <= p.x + 1;
  }).toBe(true);
  await toolbar.locator('.reader-quick-search-trigger').click();
  await toolbar.getByRole('searchbox').fill('یو');
  const back = page.locator('[data-quick-search-return]');
  await expect(back).toBeVisible({ timeout: 20000 });
  await expect(page.locator('[data-quick-search-dismiss]')).toHaveCount(0);
  const dock = await panel.boundingBox();
  for (const item of [toolbar, back]) {
    const box = await item.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(dock.x + 1);
  }
  await back.click();
  await expect(page).toHaveURL(initial);
  await expect(panel).toBeVisible();
  const field = panel.getByRole('combobox');
  const input = await field.elementHandle();
  await field.click();
  await expect.poll(async () => (await panel.boundingBox()).width).toBeGreaterThan(1190);
  expect(await input.evaluate(element => element === document.activeElement)).toBe(true);
});
