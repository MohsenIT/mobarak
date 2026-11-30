const {test,expect}=require('@playwright/test');
async function setup(page){
 await page.addInitScript(()=>{
  localStorage.setItem('mubarak.ui-language.v1','fa');
  localStorage.setItem('mushaf.safavi-default.v1','true');
 });
 const real=await (await page.request.get('/api/version')).json().catch(()=>null);
 await page.route('**/api/version',r=>r.fulfill({json:{version:real?.version??'fixture',releases:[]}}));
 await page.route('**/offline-manifest.json',r=>r.fulfill({json:{groups:{core:[]}}}));
}

test('the startup splash departs on its own once the reader is ready',async({page})=>{
 await setup(page);
 await page.goto('/s/19',{waitUntil:'domcontentloaded'});
 const splash=page.locator('.startup-splash');
 // It leaves as soon as the reader and its fonts are ready.
 await expect(splash).toHaveCount(0,{timeout:15000});
 await expect(page.locator('.reader-toolbar')).toBeVisible();
});

test('pressing and holding the splash pauses its departure until release',async({page})=>{
 await setup(page);
 let releaseData;
 const dataGate = new Promise(resolve => { releaseData = resolve; });
 await page.route(/\/data\/meta\.json(?:\?|$)/, async route => {
   await dataGate;
   await route.continue();
 });
 await page.goto('/s/19',{waitUntil:'domcontentloaded'});
 const splash=page.locator('.startup-splash');
 await expect(splash).toBeVisible({timeout:20000});
 // The splash is server-rendered, so visibility does not mean React has
 // hydrated and attached its pointer handlers yet. The theme attribute on
 // <html> is written by a client mount effect, which makes it a reliable
 // post-hydration marker; pressing before it appears would land on dead DOM.
 await page.waitForFunction(()=>!!document.documentElement.dataset.theme,null,{timeout:20000});

 // Press and keep the button down. Real mouse input, because the hold relies
 // on pointer capture that synthetic events cannot provide.
 const box=await splash.boundingBox();
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
 await page.mouse.down();
 releaseData();
 await expect(page.locator('.reader-toolbar')).toBeVisible();
 await expect(splash).toHaveClass(/startup-fonts-ready/);
 await expect(splash).toBeVisible();
 // Releasing lets it carry on and leave.
 await page.mouse.up();
 await expect(splash).toHaveCount(0,{timeout:10000});
 await expect(page.locator('.reader-toolbar')).toBeVisible();
});
