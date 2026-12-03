const {test,expect}=require('@playwright/test');

test('quick-search modes and scope share a row while advanced sits beside the field',async({page})=>{
 await page.addInitScript(()=>{localStorage.setItem('mubarak.ui-language.v1','fa');localStorage.setItem('mushaf.safavi-default.v1','true')});
 const version=await (await page.request.get('/api/version')).json();
 await page.route('**/api/version',r=>r.fulfill({json:version}));
 await page.goto('/s/2');
 await page.getByRole('button',{name:'جست‌وجو در قرآن',exact:true}).click();
 const row=page.locator('.quick-search-actions');
 const mode=row.getByRole('group',{name:'روش جست‌وجوی سریع'});
 const form=page.locator('.quick-surah-search form');
 const advanced=form.getByRole('button',{name:'پیشرفته',exact:true});
 const input=form.getByRole('searchbox');
 const settings=form.locator('.dictation-input-shell .quick-search-settings summary');
 await expect(mode.getByRole('button')).toHaveCount(3);
 await expect(form.locator('.dictation-leading-icon svg')).toHaveCount(1);
 await expect(advanced.locator('svg')).toHaveCount(1);
 for(const width of [320,623,1280]){
  await page.setViewportSize({width,height:800});
  await expect.poll(()=>row.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  const bounds=await row.locator(':scope > *').evaluateAll(elements=>elements.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,right:r.right,top:r.top,height:r.height}}));
  expect(Math.max(...bounds.map(r=>r.top))-Math.min(...bounds.map(r=>r.top))).toBeLessThan(1);
  expect(Math.max(...bounds.map(r=>r.height))-Math.min(...bounds.map(r=>r.height))).toBeLessThan(1);
  expect(bounds[1].right).toBeLessThanOrEqual(bounds[0].x);
  const [field, action]=await Promise.all([input.boundingBox(),advanced.boundingBox()]);
  expect(action.x+action.width).toBeLessThanOrEqual(field.x);
  expect(action.height).toBe(field.height);
  const gear=await settings.boundingBox();
  expect(gear.x).toBeGreaterThan(field.x);
  expect(gear.x+gear.width).toBeLessThan(field.x+field.width);
  expect(gear.y).toBeGreaterThan(field.y);
  expect(gear.y+gear.height).toBeLessThan(field.y+field.height);
  const buttons=await mode.getByRole('button').evaluateAll(elements=>elements.map(el=>el.getBoundingClientRect().toJSON()));
  expect(Math.abs(buttons[0].x-buttons[1].right)).toBeLessThan(1);
 }
 await mode.getByRole('button',{name:'ریشه',exact:true}).click();
 await expect(mode.getByRole('button',{name:'ریشه',exact:true})).toHaveAttribute('aria-pressed','true');
 await advanced.click();
 await expect(page.locator('[data-search-page], [data-search-and-go]')).toBeVisible();
});

test('longer translated controls remain on one line at narrow widths',async({page})=>{
 const en=require('../../src/messages/en.json');
 await page.addInitScript(()=>{localStorage.setItem('mubarak.ui-language.v1','en');localStorage.setItem('mushaf.safavi-default.v1','true')});
 await page.setViewportSize({width:320,height:800});
 await page.goto('/s/2');
 await page.getByRole('button',{name:en['ui.cd32ebbeba'],exact:true}).click();
 await expect.poll(()=>page.locator('.quick-search-actions').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 await expect(page.getByRole('button',{name:en['ui.9617b95709'],exact:true})).toBeInViewport();
});

test('quick navigation shows the same destinations as advanced search and Enter opens the first', async ({ page }) => {
 await page.addInitScript(() => {
  localStorage.setItem('mubarak.ui-language.v1', 'fa');
  localStorage.setItem('mushaf.safavi-default.v1', 'true');
 });
 await page.route('**/api/version', r => r.fulfill({ json: { version: 'fixture', releases: [] } }));
 await page.goto('/s/7/a/5');
 const open = () => page.locator('.reader-quick-search-trigger').click();
 await open();
 const field = page.getByRole('searchbox');
 const choices = page.locator('.quick-jump-options');
 await page.getByRole('button', { name: 'ریشه', exact: true }).click();
 await field.fill('۱۰');
 await expect(choices.getByRole('option')).toHaveText([
  'سورهٔ ۱۰', 'آیهٔ ۱۰ سورهٔ اعراف', 'سیاق ۱۰ سورهٔ اعراف', 'صفحهٔ ۱۰', 'جزء ۱۰',
 ]);
 await expect(page).toHaveURL(/\/s\/7\/a\/5$/);
 await field.press('Enter');
 await expect(page).toHaveURL(/\/s\/10\/a\/1$/);
 await page.locator('[data-quick-search-return]').click();
 await expect(page).toHaveURL(/\/s\/7\/a\/5$/);

 await page.goto('/s/101/a/4');
 await open();
 await field.fill('قارعه');
 await expect(choices.getByRole('option', { name: 'سورهٔ قارعه' })).toBeVisible();
 await field.fill('صفحه ۱۰');
 await field.press('Enter');
 await expect(page.locator('[data-quick-search-return]')).toBeVisible();
 await page.locator('[data-quick-search-return]').click();
 await expect(page).toHaveURL(/\/s\/101\/a\/4$/);
});

test('Enter steps through text hits and only follows a full surah name when there are no hits', async ({ page }) => {
 await page.addInitScript(() => localStorage.setItem('mubarak.ui-language.v1', 'fa'));
 await page.route('**/api/version', r => r.fulfill({ json: { version: 'fixture', releases: [] } }));
 await page.goto('/s/10/a/7');
 await page.locator('.reader-quick-search-trigger').click();
 const field = page.getByRole('searchbox');
 const picker = page.locator('.quick-search-status .analysis-position-button');
 await field.fill('یو');
 await expect(picker).toContainText('۱ از ۲۱', { timeout: 20000 });
 await field.press('Enter');
 await expect(picker).toContainText('۲ از ۲۱');
 await expect(field).toHaveValue('یو');
 await expect(page.locator('[data-quick-search-dismiss]')).toHaveCount(0);
 await expect(page.locator('[data-quick-search-return]')).toBeVisible();

 await page.goto('/s/18/a/1');
 await page.locator('.reader-quick-search-trigger').click();
 await field.fill('یو');
 await expect(page.locator('.quick-jump-options')).toBeVisible();
 await field.press('Enter');
 await expect(field).toHaveValue('یو');
 await expect(page).toHaveURL(/\/s\/18(?:\/|$)/);
 await field.fill('یونس');
 await field.press('Enter');
 await expect(page).toHaveURL(/\/s\/10\/a\/1$/);
});

test('quick search allows intervening words only when the setting is enabled', async ({page})=>{
 await page.addInitScript(()=>localStorage.setItem('mubarak.ui-language.v1','fa'));
 await page.goto('/s/12');
 await page.locator('.reader-quick-search-trigger').click();
 const field=page.locator('.quick-surah-search input[type=search]');
 const settings=page.locator('.quick-search-settings');
 const trigger=settings.locator('summary');
 await trigger.click();
 const [fieldBounds, triggerBounds]=await Promise.all([field.boundingBox(),trigger.boundingBox()]);
 expect(triggerBounds.x).toBeGreaterThan(fieldBounds.x);
 expect(triggerBounds.x+triggerBounds.width).toBeLessThan(fieldBounds.x+fieldBounds.width);
 expect(triggerBounds.y).toBeGreaterThan(fieldBounds.y);
 expect(triggerBounds.y+triggerBounds.height).toBeLessThan(fieldBounds.y+fieldBounds.height);
 const switches=settings.getByRole('switch');
 await expect(switches).toHaveCount(4);
 expect(await switches.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-checked')))).toEqual(['true','true','false','false']);
 await trigger.press('Escape');
 await field.fill('دين إلا');
 await expect(page.locator('.quick-search-status')).toContainText('نتیجه‌ای');
 await trigger.click();
 await settings.getByRole('switch',{name:'پذیرش واژهٔ میانی'}).click();
 await expect(page).toHaveURL(/\/s\/12\/a\/76(?:\/w\/\d+)?$/);
 await settings.getByRole('switch',{name:'شامل بخشی از واژه'}).click();
 await trigger.press('Escape');
 await field.fill('إلا دين');
 await expect(page.locator('.quick-search-status')).toContainText('نتیجه‌ای');
 await trigger.click();
 await settings.getByRole('switch',{name:'رعایت توالی واژه‌ها'}).click();
 await expect(page.locator('.quick-search-status .analysis-position-button')).toBeVisible();
 await page.reload();
 await page.locator('.reader-quick-search-trigger').click();
 await trigger.click();
 expect(await switches.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-checked')))).toEqual(['false','false','true','false']);
});
