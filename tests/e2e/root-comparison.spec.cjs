const {test,expect}=require('@playwright/test');
// Characterization coverage for range comparison root visibility: which roots
// are highlighted, and what tapping a root does to the hidden/solo state.
// The pure decision logic now lives in src/lib/root-comparison.ts (unit
// tested); these tests pin the same behavior through the real UI, since it was
// previously untested end to end. Surah 55 (Ar-Rahman) verses 1-13 is used
// because its refrains share a substantial set of roots with the rest of the
// surah, which is what makes the comparison non-empty.

async function setup(page, theme='paper'){
 await page.setViewportSize({width:1280,height:900});
 await page.addInitScript(t=>{
  localStorage.setItem('mubarak.ui-language.v1','fa');
  localStorage.setItem('mushaf.safavi-default.v1','true');
  localStorage.setItem('mushaf.theme',JSON.stringify(t));
 },theme);
 await page.route('**/api/version',r=>r.fulfill({json:{version:'fixture',releases:[]}}));
 await page.route('**/offline-manifest.json',r=>r.fulfill({json:{groups:{core:[]}}}));
}
async function openComparison(page, from='1', to='13', defaultSecond=false){
 await page.locator('button[aria-label="منوی برنامه"]').click();
 await page.locator('.drawer-tool-row').filter({hasText:'ارتباط ریشه‌ای بازه آیات'}).click();
 const sheet=page.locator('.surah-index-drawer');
 await expect(sheet).toBeVisible();
 if (!defaultSecond) await sheet.getByRole('button',{name:'باقی‌ماندهٔ سوره',exact:true}).click();
 if (from !== null) await sheet.getByLabel('از آیه',{exact:true}).first().fill(from);
 if (to !== null) await sheet.getByLabel('تا آیه',{exact:true}).first().fill(to);
 // The rows are the shared roots; a range with none is a different test.
 await expect(sheet.locator('.flex-1.overflow-y-auto button').first()).toBeVisible({timeout:20000});
 return sheet;
}

/**
 * The range sheet covers the reader, and its open flag suppresses word taps.
 * Dismissing it leaves the comparison highlighting in place, which is the state
 * the reader actually interacts with.
 */
async function dismissSheet(page){
 await page.getByRole('button',{name:'بازگشت به قرآن',exact:true}).click();
 await expect(page.locator('.surah-index-drawer')).toHaveCount(0);
 // The reader-side band confirms the comparison highlight is still live.
 await expect(page.locator('.comparison-range-band').first()).toBeVisible({timeout:20000});
}

test('comparison highlights shared roots and tapping one mutes exactly that root',async({page})=>{
 await setup(page);
 await page.goto('/s/55',{waitUntil:'domcontentloaded'});
 await expect(page.locator('.reader-toolbar')).toBeVisible({timeout:20000});
 await openComparison(page);
 await dismissSheet(page);
 const shared=page.locator('.quran-word.comparison-shared');
 await expect(shared.first()).toBeAttached({timeout:20000});

 const target=shared.first();
 const root=await target.getAttribute('data-comparison-root');
 const all=[...new Set(await page.locator('.quran-word[data-comparison-root]').evaluateAll(nodes=>nodes.map(n=>n.dataset.comparisonRoot)))];
 expect(all.length).toBeGreaterThan(1);
 const sameRoot=page.locator(`.quran-word[data-comparison-root="${root}"]`);
 const sameRootCount=await sameRoot.count();

 // Tapping a highlighted word mutes its whole root — and only its root.
 await target.click();
 await expect(page.locator('.quran-word.comparison-muted')).toHaveCount(sameRootCount);
 for(const other of all.filter(r=>r!==root)) await expect(page.locator(`.quran-word[data-comparison-root="${other}"].comparison-muted`)).toHaveCount(0);

 // The reader-side chip reports the muted count and restores every root.
 const reset=page.getByRole('button',{name:'روشن کردن همهٔ ریشه‌ها'});
 await expect(reset).toBeVisible();
 await reset.click();
 await expect(page.locator('.quran-word.comparison-muted')).toHaveCount(0);
});

test('tapping a muted root restores it and leaves other muted roots alone',async({page})=>{
 await setup(page);
 await page.goto('/s/55',{waitUntil:'domcontentloaded'});
 await expect(page.locator('.reader-toolbar')).toBeVisible({timeout:20000});
 await openComparison(page);
 await dismissSheet(page);
 const shared=page.locator('.quran-word.comparison-shared');
 await expect(shared.first()).toBeAttached({timeout:20000});

 const firstRoot=await shared.first().getAttribute('data-comparison-root');
 await shared.first().click();
 await expect(page.locator(`.quran-word[data-comparison-root="${firstRoot}"]`).first()).toHaveClass(/comparison-muted/);

 const second=page.locator('.quran-word.comparison-shared:not(.comparison-muted)').first();
 const secondRoot=await second.getAttribute('data-comparison-root');
 expect(secondRoot).not.toBe(firstRoot);
 await second.click();
 await expect(page.locator(`.quran-word[data-comparison-root="${secondRoot}"]`).first()).toHaveClass(/comparison-muted/);
 // Two roots muted, so the chip reports the count and offers to reveal them.
 const mutedChip=page.getByRole('button',{name:'روشن کردن همهٔ ریشه‌ها'});
 await expect(mutedChip).toBeVisible();
 await expect(mutedChip).toContainText('ریشه پنهان');

 // Revealing the first root must not reveal the second.
 await page.locator(`.quran-word[data-comparison-root="${firstRoot}"].comparison-muted`).first().click();
 await expect(page.locator(`.quran-word[data-comparison-root="${firstRoot}"].comparison-muted`)).toHaveCount(0);
 await expect(page.locator(`.quran-word[data-comparison-root="${secondRoot}"]`).first()).toHaveClass(/comparison-muted/);
});

test('long-pressing a root solos it, muting every other root until it is cleared',async({page})=>{
 await setup(page);
 await page.goto('/s/55',{waitUntil:'domcontentloaded'});
 await expect(page.locator('.reader-toolbar')).toBeVisible({timeout:20000});
 await openComparison(page);
 await dismissSheet(page);

 // Solo mode is entered by long-pressing a highlighted word (never a mouse
 // press, and never a plain tap).
 const target=page.locator('.quran-word.comparison-shared').first();
 await expect(target).toBeAttached({timeout:20000});
 const soloName=(await target.getAttribute('data-comparison-root')).trim();
 await target.evaluate(node=>{
  const rect=node.getBoundingClientRect();
  const init={bubbles:true,cancelable:true,pointerType:'touch',pointerId:1,isPrimary:true,button:0,buttons:1,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2};
  node.dispatchEvent(new PointerEvent('pointerdown',init));
 });
 await page.waitForTimeout(700);
 await page.evaluate(()=>window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',pointerId:1,isPrimary:true})));

 // The reader now shows a solo chip naming that root.
 const soloChip=page.getByRole('button',{name:'نمایش همهٔ ریشه‌ها'});
 await expect(soloChip).toBeVisible({timeout:20000});
 await expect(soloChip).toContainText(soloName.split('').join(' '));

 // Every other root is muted; the soloed one is not.
 const others=page.locator(`.quran-word.comparison-shared:not([data-comparison-root="${soloName}"])`);
 const otherCount=await others.count();
 expect(otherCount).toBeGreaterThan(0);
 await expect(page.locator('.quran-word.comparison-muted')).toHaveCount(otherCount);
 await expect(page.locator(`.quran-word[data-comparison-root="${soloName}"].comparison-muted`)).toHaveCount(0);

 // Leaving solo mode restores every root.
 await soloChip.click();
 await expect(page.locator('.quran-word.comparison-muted')).toHaveCount(0);
});

test('reopening the comparison on a narrow screen gives the drawer the workspace', async ({page}) => {
 await setup(page);
 await page.setViewportSize({width:756,height:789});
 await page.goto('/r/s/34?from=1-9&to=31-54',{waitUntil:'domcontentloaded'});
 const sheet=page.locator('.surah-index-drawer');
 const firstOccurrence=sheet.locator('.idx-first-occurrence').first();
 const analysis=page.locator('.root-panel');
 await firstOccurrence.click();
 await expect(sheet).toHaveCount(0);
 await expect(analysis).toBeVisible();

 await page.getByRole('button',{name:'بازگشت به مقایسه',exact:true}).click();
 await expect(sheet).toBeVisible();
 await expect(page.locator('.reader-workspace')).toHaveAttribute('inert','');
 await expect(analysis).toHaveCount(0);

 await firstOccurrence.click();
 await expect(sheet).toHaveCount(0);
 await expect(analysis).toBeVisible();
});

test('comparison checkboxes control the reader highlights and its existing status chip', async ({page}) => {
 await setup(page);
 await page.setViewportSize({width:756,height:789});
 await page.goto('/r/s/34?from=1-9&to=31-54',{waitUntil:'domcontentloaded'});
 const sheet=page.locator('.surah-index-drawer');
 const row=sheet.locator('.comparison-result').first();
 const boxes=sheet.getByRole('checkbox');
 const chosen=sheet.getByRole('checkbox',{name:'ریشهٔ عذب',exact:true});
 await expect(chosen).toBeChecked();
 const total=await boxes.count();
 expect(total).toBeGreaterThan(2);
 await expect(sheet.locator('input[type="checkbox"]:checked')).toHaveCount(total);
 await expect(row.getByRole('checkbox')).toHaveCSS('border-radius','50%');
 const checkbox=await row.getByRole('checkbox').boundingBox();
 const card=await row.boundingBox();
 expect(card.height).toBeGreaterThanOrEqual(80);
 const rootChip=await row.locator('.analysis-position-button').boundingBox();
 expect(card.width).toBeGreaterThan((await sheet.boundingBox()).width-24);
 expect(checkbox.x).toBeGreaterThan(rootChip.x+rootChip.width);
 expect(Math.abs(checkbox.y+checkbox.height/2-card.y-card.height/2)).toBeLessThan(2);

 for (const box of await boxes.all()) {
  if ((await box.getAttribute('aria-label')) !== 'ریشهٔ عذب') await box.uncheck();
 }
 await expect(sheet.locator('input[type="checkbox"]:checked')).toHaveCount(1);
 await dismissSheet(page);
 const band=page.getByRole('button',{name:'نمایش همهٔ ریشه‌ها'});
 await expect(band).toContainText('ع ذ ب');
 const shown='.quran-word.comparison-shared:not(.comparison-muted)';
 await expect(page.locator(`${shown}[data-comparison-root="عذب"]`).first()).toBeAttached();
 await expect(page.locator(`${shown}:not([data-comparison-root="عذب"])`)).toHaveCount(0);

 await page.getByRole('button',{name:'بازگشت به مقایسه',exact:true}).click();
 await expect(chosen).toBeChecked();
 await expect(sheet.locator('input[type="checkbox"]:checked')).toHaveCount(1);
 await chosen.uncheck();
 await dismissSheet(page);
 await expect(page.locator(shown)).toHaveCount(0);
 await page.getByRole('button',{name:'روشن کردن همهٔ ریشه‌ها'}).click();
 await expect(page.locator('.quran-word.comparison-muted')).toHaveCount(0);
});

test('closing the comparison clears every comparison highlight',async({page})=>{
 await setup(page);
 await page.goto('/s/55',{waitUntil:'domcontentloaded'});
 await expect(page.locator('.reader-toolbar')).toBeVisible({timeout:20000});
 await openComparison(page);
 await dismissSheet(page);
 await expect(page.locator('.quran-word.comparison-shared').first()).toBeAttached({timeout:20000});
 await page.getByRole('button',{name:'پاک کردن هایلایت مقایسه'}).click();
 await expect(page.locator('.quran-word.comparison-shared')).toHaveCount(0);
 await expect(page.locator('.quran-word.comparison-muted')).toHaveCount(0);
});

test('same range shows roots repeated inside and closing clears the comparison', async ({page}) => {
 await setup(page);
 await page.goto('/s/21',{waitUntil:'domcontentloaded'});
 const sheet=await openComparison(page);
 await sheet.getByRole('button',{name:'همان',exact:true}).click();
 await expect(sheet.getByRole('button',{name:'همان',exact:true})).toHaveAttribute('aria-pressed','true');
 const root=sheet.locator('.analysis-position-button').first();
 await expect(root).toBeVisible();
 await root.click();
 await expect(page.locator('[data-analysis-picker]').first()).toBeVisible();
 await page.keyboard.press('Escape');
 await sheet.getByRole('button',{name:'بستن مقایسه'}).click();
 await expect(sheet).toHaveCount(0);
 await expect(page.locator('.comparison-range-band')).toHaveCount(0);
});

test('comparison ranges fit the drawer, reset independently and share a reader controls row', async ({page}) => {
 await setup(page);
 await page.setViewportSize({width:768,height:789});
 await page.goto('/s/21',{waitUntil:'domcontentloaded'});
 await page.locator('button[aria-label="منوی برنامه"]').click();
 const navigation=page.locator('.drawer');
 await expect(navigation).toBeVisible();
 const navigationWidth=await navigation.evaluate(element=>getComputedStyle(element).width);
 await navigation.locator('.drawer-tool-row').filter({hasText:'ارتباط ریشه‌ای بازه آیات'}).click();
 const sheet=page.locator('.surah-index-drawer');
 await expect(sheet).toBeVisible();
 await expect(sheet).toHaveCSS('width',navigationWidth);
 await sheet.getByRole('button',{name:'باقی‌ماندهٔ سوره',exact:true}).click();
 await sheet.getByLabel('تا آیه',{exact:true}).first().fill('15');
 const second=sheet.locator('fieldset.comparison-destination');
 const firstField=sheet.getByLabel('از آیه',{exact:true}).first();
 const secondField=second.getByLabel('از آیه',{exact:true});
 const [first, next, drawer, group]=await Promise.all([firstField.boundingBox(),secondField.boundingBox(),sheet.boundingBox(),second.boundingBox()]);
 expect(group.x).toBeGreaterThanOrEqual(drawer.x-1);
 expect(Math.abs(next.x-first.x)).toBeLessThan(2);
 expect(Math.abs(next.width-first.width)).toBeLessThan(2);
 await secondField.fill('105');
 await second.getByLabel('تا آیه',{exact:true}).fill('112');
 await second.getByRole('button',{name:'پاک کردن انتخاب‌ها'}).click();
 await expect(secondField).toHaveValue('');
 await expect(second.getByLabel('تا آیه',{exact:true})).toHaveValue('');
 await expect(firstField).toHaveValue('۱');
 await dismissSheet(page);
 const band=page.getByText('بازهٔ مبدأ ۱–۱۵',{exact:true});
 const reopen=page.getByRole('button',{name:'بازگشت به مقایسه'});
 const [label, control]=await Promise.all([band.boundingBox(),reopen.boundingBox()]);
 expect(control.x).toBeGreaterThan(label.x+label.width);
 await expect(reopen.locator('.lucide-chevron-right')).toBeVisible();
 await expect(page.locator('.lucide-tap')).toBeVisible();
 await expect(page.locator('.lucide-hold')).toBeVisible();
 expect(Math.abs(label.y+label.height/2-control.y-control.height/2)).toBeLessThan(3);
});

test('selects separate contexts on both sides and collapses the second controls', async ({page}) => {
 await setup(page);
 await page.setViewportSize({width:1096,height:789});
 await page.goto('/s/21/a/109/w/8',{waitUntil:'domcontentloaded'});
 const sheet=await openComparison(page,'1','5',true);
 await expect(sheet.getByRole('heading',{name:'ارتباط ریشه‌ای انبیاء',exact:true})).toBeVisible();
 const primary=sheet.getByRole('group',{name:'سیاق‌های مقایسه',exact:true});
 const second=sheet.locator('fieldset.comparison-destination');
 const secondary=second.getByRole('group',{name:'بازهٔ مقصد',exact:true});
 await expect(secondary.getByRole('button').first()).toHaveText(/۱۰۵–۱۱۲/);
 await expect(secondary.getByRole('button').first()).toHaveAttribute('aria-pressed','true');
 await primary.getByRole('button').nth(0).click();
 await primary.getByRole('button').nth(2).click();
 await secondary.getByRole('button').filter({hasText:'۱۶–۳۳'}).click();
 await expect(primary.locator('[aria-pressed=true]')).toHaveCount(2);
 await expect(secondary.locator('[aria-pressed=true]')).toHaveCount(2);
 const toggle=second.getByRole('button',{name:'بازهٔ مقصد',exact:true});
 await toggle.click();
 await expect(toggle).toHaveAttribute('aria-expanded','false');
 await expect(second.getByLabel('از آیه',{exact:true})).toHaveCount(0);
 await expect(secondary).toHaveCount(0);
 await expect(second.getByRole('heading',{name:'بازهٔ مقصد'})).toBeVisible();
 await toggle.click();
 await expect(secondary.locator('[aria-pressed=true]')).toHaveCount(2);
 await expect(second.getByLabel('از آیه',{exact:true})).toBeVisible();
 await dismissSheet(page);
 await expect(page.getByText('بازهٔ مبدأ ۱–۱۵ / ۳۴–۴۷',{exact:true})).toBeVisible();
 await expect(page.locator('[data-verse="16"] [data-comparison-range=true]')).toHaveCount(0);
});

test('the comparison defaults to the first and last contexts and gives each a continuous underline', async ({page}) => {
 await setup(page);
 await page.setViewportSize({width:1096,height:789});
 await page.goto('/s/21/a/109/w/8',{waitUntil:'domcontentloaded'});
 const sheet=await openComparison(page,null,null,true);
 const source=sheet.getByRole('group',{name:'سیاق‌های مقایسه',exact:true});
 const target=sheet.locator('fieldset.comparison-destination');
 await expect(sheet.getByText('بازهٔ مبدأ',{exact:true})).toBeVisible();
 await expect(source.locator('[aria-pressed=true]')).toHaveText(/۱–۱۵/);
 await expect(target.locator('[aria-pressed=true]')).toHaveText(/۱۰۵–۱۱۲/);
 const sourceColor=await source.locator('[aria-pressed=true]').evaluate(el=>getComputedStyle(el).borderColor);
 const targetColor=await target.locator('[aria-pressed=true]').evaluate(el=>getComputedStyle(el).borderColor);
 expect(sourceColor).not.toBe(targetColor);
 const [apply, close, clear, collapse]=await Promise.all([
   sheet.getByRole('button',{name:'بازگشت به قرآن',exact:true}).boundingBox(),
   sheet.getByRole('button',{name:'بستن مقایسه',exact:true}).boundingBox(),
   target.getByRole('button',{name:'پاک کردن انتخاب‌ها',exact:true}).boundingBox(),
   target.getByRole('button',{name:'بازهٔ مقصد',exact:true}).boundingBox(),
 ]);
 expect(apply.x).toBeLessThan(close.x);
 expect(collapse.x).toBeLessThan(clear.x);
 for (const [side,color] of [['source',sourceColor],['destination',targetColor]]) {
   const mark=page.locator(`[data-verse] > [data-comparison-side="${side}"]`).first();
   await expect(mark).toHaveCSS('background-size','100% 2px');
   await expect(mark).toHaveCSS('background-position','50% 100%');
   await expect(mark).toHaveCSS('background-image',`linear-gradient(${color}, ${color})`);
 }
});

test('both range cards fold and clear independently', async ({page}) => {
 await setup(page);
 await page.setViewportSize({width:1096,height:789});
 await page.goto('/s/21',{waitUntil:'domcontentloaded'});
 const sheet=await openComparison(page,null,null,true);
 const source=sheet.locator('fieldset.comparison-source');
 const destination=sheet.locator('fieldset.comparison-destination');
 const title=source.getByRole('heading',{name:'بازهٔ مبدأ',exact:true});
 const toggle=source.getByRole('button',{name:'بازهٔ مبدأ',exact:true});
 await expect(title).toBeVisible();
 await expect(source.locator('[aria-pressed=true]')).toHaveCount(1);
 await expect(source.getByRole('group',{name:'سیاق‌های مقایسه',exact:true})).toHaveCSS('scrollbar-width','thin');
 await toggle.click();
 await expect(title).toBeVisible();
 await expect(toggle).toHaveAttribute('aria-expanded','false');
 await expect(source.getByRole('textbox')).toHaveCount(0);
 await expect(source.getByRole('button')).toHaveCount(1);
 await toggle.click();
 await expect(source.locator('[aria-pressed=true]')).toHaveCount(1);
 await source.getByRole('button',{name:'پاک کردن انتخاب‌ها',exact:true}).click();
 await expect(source.getByLabel('از آیه',{exact:true})).toHaveValue('');
 await expect(source.getByLabel('تا آیه',{exact:true})).toHaveValue('');
 await expect(destination.getByLabel('از آیه',{exact:true})).toHaveValue('۱۰۵');
 await expect(destination.locator('[aria-pressed=true]')).toHaveCount(1);
});

test('relation links restore ranges and both folded cards show their selections',async({page})=>{
 await setup(page);
 await page.setViewportSize({width:1096,height:789});
 await page.goto('/relation/s/21/?from=1-15,34-47&to=106-111',{waitUntil:'domcontentloaded'});
 const sheet=page.locator('.surah-index-drawer');
 const source=sheet.locator('fieldset.comparison-source');
 const destination=sheet.locator('fieldset.comparison-destination');
 const sourceToggle=source.getByRole('button',{name:'بازهٔ مبدأ',exact:true});
 const destinationToggle=destination.getByRole('button',{name:'بازهٔ مقصد',exact:true});
 await expect(source.locator('button[aria-pressed=true]')).toHaveCount(2);
 await expect(destination.getByLabel('از آیه',{exact:true})).toHaveValue('۱۰۶');
 for (const toggle of [sourceToggle,destinationToggle]) {
  const expected=await toggle.evaluate(button=>{
   const probe=document.createElement('span');
   probe.style.backgroundColor='color-mix(in srgb, var(--comparison-side-color) 20%, var(--paper))';
   button.append(probe);
   const color=getComputedStyle(probe).backgroundColor;
   probe.remove();
   return color;
  });
  await toggle.hover();
  await expect(toggle).toHaveCSS('background-color',expected);
 }
 await sourceToggle.click();
 await destinationToggle.click();
 await expect(source.locator('[data-comparison-summary]')).toHaveCount(2);
 await expect(destination.locator('[data-comparison-summary]')).toHaveText('۱۰۶–۱۱۱');
 await expect(destination.getByRole('textbox')).toHaveCount(0);
 await expect(page).toHaveURL(/\/r\/s\/21\?/);
 const title=await destination.locator('h3').boundingBox();
 const chip=await destination.locator('[data-comparison-summary]').boundingBox();
 expect(Math.abs(title.y+title.height/2-chip.y-chip.height/2)).toBeLessThan(2);
 await expect(sheet.locator('.idx-controls')).toHaveCSS('border-bottom-width','1px');
});

test('copying a relation link preserves the edited range and the short route stays shareable',async({page})=>{
 await setup(page);
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedRelation=text}}});
 });
 await page.goto('/r/s/21/',{waitUntil:'domcontentloaded'});
 const sheet=page.locator('.surah-index-drawer');
 await expect(sheet.getByLabel('تا آیه',{exact:true}).first()).toHaveValue('۱۵');
 await expect(sheet.getByLabel('از آیه',{exact:true}).last()).toHaveValue('۱۰۵');
 await sheet.getByLabel('از آیه',{exact:true}).first().fill('۲');
 await sheet.getByRole('button',{name:'باقی‌ماندهٔ سوره',exact:true}).click();
 await sheet.getByRole('button',{name:'کپی لینک',exact:true}).click();
 expect(await page.evaluate(()=>window.copiedRelation)).toBe(new URL('/r/s/21?from=2-15&to=rest',page.url()).href);
 await page.reload({waitUntil:'domcontentloaded'});
 await expect(sheet.getByLabel('از آیه',{exact:true}).first()).toHaveValue('۲');
 await expect(sheet.getByRole('button',{name:'باقی‌ماندهٔ سوره',exact:true})).toHaveAttribute('aria-pressed','true');
 await sheet.getByRole('button',{name:'بستن مقایسه',exact:true}).click();
 await expect(sheet).toHaveCount(0);
 await expect(page).toHaveURL(/\/s\/21$/);
});

test('selecting ranges updates the short URL and Back returns to the original verse',async({page})=>{
 await setup(page);
 await page.goto('/s/21/a/109/w/8',{waitUntil:'domcontentloaded'});
 const sheet=await openComparison(page,null,null,true);
 await expect(page).toHaveURL(/\/r\/s\/21\?from=1-15&to=105-112$/);
 const source=sheet.locator('fieldset.comparison-source');
 await source.locator('.comparison-context-strip button[aria-pressed=false]').first().click();
 await expect.poll(()=>new URL(page.url()).searchParams.get('from')).toBe('1-15,16-33');
 const destination=sheet.locator('fieldset.comparison-destination');
 await destination.getByLabel('از آیه',{exact:true}).fill('');
 await expect.poll(()=>new URL(page.url()).searchParams.get('to')).toBe('105-112');
 await destination.getByLabel('از آیه',{exact:true}).fill('106');
 await expect.poll(()=>new URL(page.url()).searchParams.get('to')).toBe('106-112');
 await page.goBack();
 await expect(page).toHaveURL(/\/s\/21\/a\/109\/w\/8$/);
 await expect(sheet).toHaveCount(0);
 await page.goForward();
 await expect(source.locator('button[aria-pressed=true]')).toHaveCount(2);
 await expect(destination.getByLabel('از آیه',{exact:true})).toHaveValue('۱۰۶');
 await sheet.getByRole('button',{name:'بستن مقایسه',exact:true}).click();
 await expect(page).toHaveURL(/\/s\/21\/a\/109\/w\/8$/);
 await expect(sheet).toHaveCount(0);
});

test('the comparison plots every occurrence against the surah, with distinct range and score colors', async ({page})=>{
 await setup(page);
 await page.setViewportSize({width:1096,height:789});
 await page.goto('/r/s/21?from=1-15&to=105-112',{waitUntil:'domcontentloaded'});
 const row=page.locator('.idx-row').filter({has:page.locator('.analysis-position-title').filter({hasText:/^ذكر$/})});
 const axis=row.getByRole('img',{name:/تکرارها در این سوره/});
 await expect(axis.locator('[data-comparison-side=source]')).toHaveCount(3);
 await expect(axis.locator('[data-comparison-side=destination]')).toHaveCount(1);
 await expect(axis.locator('[data-comparison-side=outside]')).toHaveCount(9);
 const markers=(ayah)=>axis.locator(`[title="آیه ${ayah}"]`);
 const from=await markers('۲').boundingBox();
 const middle=await markers('۶۰').boundingBox();
 const to=await markers('۱۰۵').boundingBox();
 expect(from.x).toBeGreaterThan(middle.x);
 expect((from.x-middle.x)/(from.x-to.x)).toBeCloseTo((60-2)/(105-2),2);
 await expect(markers('۲۴')).toHaveCount(2);
 const heights=await axis.locator('span').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().y));
 expect(new Set(heights).size).toBe(1);
 const neutral=await markers('۶۰').evaluate(node=>getComputedStyle(node).backgroundColor);
 await expect(row.locator('.comparison-connection-fill')).not.toHaveCSS('background-color',neutral);
 const count=row.locator('.analysis-position-count');
 await expect(count).toHaveText('مبدأ ۳ - مقصد ۱');
 await expect(count).toHaveAttribute('dir','rtl');
 const sourceBadge=await count.locator('.comparison-source').boundingBox();
 const destinationBadge=await count.locator('.comparison-destination').boundingBox();
 expect(sourceBadge.x).toBeGreaterThan(destinationBadge.x);
 const chip=await row.locator('.analysis-position-button').boundingBox();
 const track=await axis.boundingBox();
 expect(track.y).toBeGreaterThanOrEqual(chip.y+chip.height);
 expect(track.x+track.width).toBeGreaterThan(chip.x+chip.width/2);
 await expect(row.getByText('بازهٔ مبدأ ۳',{exact:true})).toHaveCount(0);
 await expect(row.getByText('بازهٔ مقصد ۱',{exact:true})).toHaveCount(0);
});

test('comparison occurrence rows show the verse and repeat count with range colors', async ({page})=>{
 await setup(page);
 await page.goto('/r/s/21?from=1-15&to=105-112',{waitUntil:'domcontentloaded'});
 await page.getByRole('button',{name:/^قول، بازهٔ مبدأ/}).click();
 const list=page.getByRole('dialog',{name:'فهرست تکرارها'});
 const source=list.locator('button[data-comparison-side=source]').first();
 const destination=list.locator('button[data-comparison-side=destination]').first();
 await expect(source.locator('.analysis-occurrence-reference')).toHaveText('آیه ۴ (۲ مورد)');
 await expect(destination.locator('.analysis-occurrence-reference')).toHaveText('آیه ۱۰۸');
 await expect(source).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
 await expect(destination).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
 await expect(source.locator('.analysis-occurrence-reference')).toHaveCSS('font-weight','700');
 await expect(source.locator('[data-highlight-state="match"]').first()).toBeVisible();
 await expect(destination.locator('[data-highlight-state="match"]').first()).toBeVisible();
 await expect(list.locator('[aria-current="true"], [data-highlight-state="selected"]')).toHaveCount(0);
 const color=node=>node.evaluate(el=>getComputedStyle(el).color);
 expect(await color(source.locator('.analysis-occurrence-reference'))).not.toBe(await color(destination.locator('.analysis-occurrence-reference')));
 const close=await list.getByRole('button',{name:'بستن فهرست تکرارها'}).boundingBox();
 const shortcut=list.getByRole('button',{name:'این سوره',exact:true});
 const shortcutBox=await shortcut.boundingBox();
 expect(close.x).toBeLessThan(shortcutBox.x);
 await shortcut.click();
 const search=page.locator('[data-search-page], [data-search-and-go]');
 await expect(search.locator('[data-search-address="21:4"]').first()).toBeVisible();
 if (await page.locator('[data-search-and-go]').count()) {
  await expect(search.locator('input').first()).toHaveValue('قول');
 } else {
  await expect(search.locator('.search-active-filter')).toContainText('قول');
 }
});

test('comparison sort and filter menus cover the results timeline', async ({page})=>{
 await setup(page);
 await page.setViewportSize({width:1262,height:909});
 await page.goto('/r/s/21?from=1-15&to=105-112',{waitUntil:'domcontentloaded'});
 const sheet=page.locator('.surah-index-drawer');
 await expect(sheet.locator('.comparison-occurrence-axis').first()).toBeVisible();
 for (const selector of ['.phase3-sort','[data-keyword-filters]']) {
  const panel=sheet.locator(`.idx-controls ${selector}`);
  await panel.locator('summary').click();
  const menu=panel.locator('.reader-display-menu');
  await expect(menu).toBeVisible();
  expect(await menu.evaluate(element=>{
   const rect=element.getBoundingClientRect();
   const axis=document.querySelector('.comparison-occurrence-axis').getBoundingClientRect();
   const x=Math.max(rect.left,axis.left)+2;
   const y=Math.max(rect.top,axis.top)+2;
   return x<Math.min(rect.right,axis.right) && y<Math.min(rect.bottom,axis.bottom) && element.contains(document.elementFromPoint(x,y));
  })).toBe(true);
  await panel.locator('summary').click();
 }
});
