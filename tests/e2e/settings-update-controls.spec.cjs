const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mubarak.ui-language.v1', 'fa'));
});

function openMenu(page) {
  return page.getByRole('button', { name: 'منوی برنامه', exact: true }).click();
}

test('About is last in the menu, the version stays at its safe bottom, and About returns to the menu', async ({ page }) => {
  await page.goto('/s/1');
  await openMenu(page);
  const menu = page.locator('.drawer');
  const about = menu.locator('.drawer-footer-about');
  const footer = menu.locator('.drawer-version-footer');
  await expect(footer.locator('.drawer-footer-row')).toHaveText(['تنظیمات', 'درباره قرآن مبارک']);
  await expect(footer).toContainText(/نسخه [۰-۹.]+/);
  const row = footer.locator('.drawer-version-meta');
  expect(await row.evaluate(element => {
    const centers = Array.from(element.children, child => {
      const box = child.getBoundingClientRect();
      return box.top + box.height / 2;
    });
    return centers.length === 3 && Math.max(...centers) - Math.min(...centers) < 1 &&
      element.scrollWidth === element.clientWidth;
  })).toBe(true);
  await page.setViewportSize({ width: page.viewportSize().width, height: 360 });
  await page.evaluate(() => document.documentElement.style.setProperty('--native-safe-area-bottom', '24px'));
  await expect.poll(async () => {
    const [panel, bottom] = await Promise.all([menu.boundingBox(), footer.boundingBox()]);
    return Math.round(panel.y + panel.height - bottom.y - bottom.height);
  }).toBe(24);
  await about.click();
  const panel = page.getByRole('dialog', { name: 'درباره قرآن مبارک', exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.locator('.about-mobarak img')).toHaveAttribute('src', '/icons/logo-5-192.png');
  await expect(panel.locator('.about-meaning strong')).toHaveCount(6);
  await expect(panel.locator('.about-perks li')).toHaveCount(3);
  expect(await panel.locator('.about-verse-ending').evaluate(end => {
    const word = document.createRange();
    word.selectNodeContents(end.firstChild);
    const reference = end.querySelector('.about-reference').getBoundingClientRect();
    const line = word.getBoundingClientRect();
    return reference.top < line.bottom && reference.bottom > line.top;
  })).toBe(true);
  await panel.getByRole('button', { name: 'معرفی به دیگران' }).click();
  const share = page.getByRole('dialog', { name: 'معرفی مبارک' });
  await expect(share.getByRole('textbox')).toHaveValue(/https:\/\/mobarak.app$/);
  await expect(share.getByRole('button', { name: 'کپی متن و لینک' })).toBeVisible();
  await share.getByRole('button', { name: 'بستن' }).click();
  await panel.getByRole('button', { name: 'مشارکت در توسعه' }).click();
  const develop = page.getByRole('dialog', { name: 'مشارکت در توسعه' });
  await expect(develop.getByRole('link')).toHaveAttribute('href', 'https://github.com/MohsenIT/mobarak');
  await develop.getByRole('button', { name: 'بستن' }).click();
  await panel.getByRole('button', { name: 'حمایت از مبارک' }).click();
  const support = page.getByRole('dialog', { name: 'حمایت از مبارک' });
  await expect(support).toContainText('مسیر حمایت مالی هنوز مشخص نشده است.');
  await support.getByRole('button', { name: 'بستن' }).click();
  await page.goBack();
  await expect(about).toBeFocused();
  await about.click();
  await panel.getByRole('button', { name: 'بازگشت به منوی اصلی' }).click();
  await expect(footer).toBeVisible();
  await menu.getByRole('button', { name: 'تنظیمات', exact: true }).click();
  await expect(page.locator('.settings-screen-tabs')).not.toContainText(/درباره|به‌روزرسانی/);
});

test('version history opens from the menu and update status distinguishes success from failure', async ({ page }) => {
  const version = await (await page.request.get('/api/version')).json().catch(() => null);
  test.skip(!version?.version, 'The static installer checks GitHub Releases instead of the web version endpoint.');
  let update = 'latest';
  await page.route('**/api/version', route => update === 'error' ? route.abort() :
    route.fulfill({ json: update === 'latest' ? version : { ...version, version: 'new-build' } }));
  await page.goto('/s/1');
  await openMenu(page);
  const footer = page.locator('.drawer-version-footer');
  await expect(footer).not.toContainText('به‌روزرسانی جدید');
  await expect(footer.locator('[role=status]')).toBeEmpty();
  await footer.getByRole('button', { name: 'تاریخچهٔ نسخه‌ها' }).click();
  const notes = page.locator('.release-notes-dialog');
  await expect(notes).toBeVisible();
  await expect(notes.locator('.release-notes-list section').first()).toBeVisible();
  await notes.locator('.release-action-secondary').click();
  const check = footer.getByRole('button', { name: 'بررسی به‌روزرسانی' });
  await check.click();
  await expect(footer.getByRole('status')).toHaveText('برنامه به‌روز است.');
  update = 'error';
  await check.click();
  await expect(footer.getByRole('status')).toContainText('بررسی یا دریافت انجام نشد');
  update = 'new';
  await check.click();
  await expect(footer).toContainText('نسخهٔ جدید آماده است');
  await expect(footer.getByRole('button', { name: 'به‌روزرسانی', exact: true })).toBeVisible();
  await page.context().setOffline(true);
  await expect(footer.locator('.drawer-update-notice')).toHaveCount(0);
  await check.click();
  await expect(footer.getByRole('status')).toContainText('آفلاین هستید');
});

test('the native menu identifies the installer separately and checks GitHub Releases', async ({ page }) => {
  const response = await page.request.get('/api/version');
  test.skip(response.ok(), 'This check runs against the static installer frontend.');
  await page.route('https://api.github.com/repos/MohsenIT/mobarak/releases/latest', route =>
    route.fulfill({ json: { assets: [
      { name: 'app-arm64-release.apk' },
      { name: 'Quran.Mubarak_99.0.0_x64_en-US.msi' },
    ] } }));
  await page.goto('/s/1');
  await openMenu(page);
  const footer = page.locator('.drawer-version-footer');
  await expect(footer).toContainText('نسخهٔ جدید آماده است');
  await expect(footer.getByRole('link', { name: 'دریافت نصب‌کننده از گیت‌هاب' })).toHaveAttribute('href', 'https://github.com/MohsenIT/mobarak/releases/latest');
});

test('About invokes the system share sheet on touch devices with Web Share', async ({ page }) => {
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = query => query === '(pointer: coarse)' ? { matches: true } : matchMedia(query);
    navigator.share = async payload => { window.sharedMobarak = payload; };
  });
  await page.goto('/s/1');
  await openMenu(page);
  await page.locator('.drawer-footer-about').click();
  await page.getByRole('button', { name: 'معرفی به دیگران' }).click();
  expect(await page.evaluate(() => window.sharedMobarak)).toMatchObject({
    url: 'https://mobarak.app', text: expect.stringContaining('مبارک رو امتحان کن'),
  });
});
