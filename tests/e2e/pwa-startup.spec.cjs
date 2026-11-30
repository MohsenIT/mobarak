const { test, expect } = require('@playwright/test');
const { createServer, request } = require('node:http');

test.use({ serviceWorkers: 'allow' });
test.beforeEach(async ({ request }) => {
  const version = await request.get('/api/version');
  test.skip(version.status() === 404, 'The static installer has no version endpoint or service worker.');
  expect(version.ok()).toBe(true);
});

async function readerProxy(baseURL, legacyURL) {
  const current = new URL(baseURL);
  let upstream = legacyURL ? new URL(legacyURL) : current;
  let network = 'healthy';
  let missingFonts = false;
  let fontGate;
  let packFiles = [];
  let incompatibleHafs = false;
  const sockets = new Set();
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, current).pathname;
    if (path === '/offline-manifest.json') {
      // Keep cache-eviction scenarios deterministic. Verified packs are tested separately.
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ groups: { core: [], tahqiq: [], fixture: packFiles } }));
    }
    if (path.startsWith('/data/fonts/')) {
      if (fontGate) await fontGate;
      if (missingFonts) {
        res.writeHead(404);
        return res.end();
      }
    }
    if (network === 'pending') return;
    if (network !== 'healthy') {
      res.writeHead(Number(network));
      return res.end();
    }
    const target = request(new URL(req.url, upstream), {
      method: req.method,
      headers: { ...req.headers, host: upstream.host, 'accept-encoding': 'identity' },
    }, async response => {
      if (incompatibleHafs && response.headers['content-type']?.includes('text/html')) {
        // Simulate a deployment referencing a revised Hafs whose bytes cannot be fetched yet.
        const chunks = [];
        for await (const chunk of response) chunks.push(chunk);
        const html = Buffer.concat(chunks).toString().replace(
          /(hafs\.woff2\?sha256=)[a-f0-9]{64}/g, (_, prefix) => prefix + '0'.repeat(64),
        );
        delete response.headers['content-length'];
        res.writeHead(response.statusCode, response.headers);
        return res.end(html);
      }
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    target.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    res.on('close', () => target.destroy());
    req.pipe(target);
  });
  server.on('connection', socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    network: value => { network = value; },
    missingFonts: value => { missingFonts = value; },
    holdFonts: () => {
      let release;
      fontGate = new Promise(resolve => { release = resolve; });
      return () => { fontGate = undefined; release(); };
    },
    incompatibleHafs: value => { incompatibleHafs = value; },
    packFiles: files => { packFiles = files; },
    upgrade: () => { upstream = current; },
    close: () => {
      for (const socket of sockets) socket.destroy();
      return new Promise(resolve => server.close(resolve));
    },
  };
}

async function readerReady(page) {
  await expect(page.locator('.startup-splash')).toHaveCount(0);
  await expect(page.locator('.reader-toolbar')).toBeVisible();
  await expect(page.locator('[data-reading-scroll] [data-pos]').first()).toBeVisible();
  expect(await page.evaluate(() => ['16px Hafs', '400 16px Vazirmatn', '700 16px Vazirmatn']
    .every(face => document.fonts.check(face)))).toBe(true);
}

async function warmReader(page) {
  await readerReady(page);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await expect.poll(() => page.evaluate(async () => {
    const cache = await caches.open('quran-startup-v1');
    const resources = await cache.keys();
    return !!(await cache.match('/__last-successful-document')) &&
      ['/data/fonts/hafs.woff2', '/data/meta.json'].every(path =>
        resources.some(request => new URL(request.url).pathname === path));
  })).toBe(true);
}

test('a first visit and warm restarts survive offline, stalled, 403 and 503 connections', async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const proxy = await readerProxy(baseURL);
  try {
    await page.goto(proxy.url);
    await warmReader(page);
    expect((await page.reload()).fromServiceWorker()).toBe(true);
    await readerReady(page);

    await context.setOffline(true);
    expect((await page.reload()).fromServiceWorker()).toBe(true);
    await readerReady(page);
    await page.goto(`${proxy.url}/s=1`);
    await expect(page).toHaveURL(/\/(?:s\/1|\?s=1)$/);
    await readerReady(page);
    await context.setOffline(false);

    for (const fault of ['pending', '403', '503']) {
      proxy.network(fault);
      expect((await page.reload({ timeout: 4000, waitUntil: 'commit' })).fromServiceWorker()).toBe(true);
      await readerReady(page);
    }
    proxy.network('healthy');
    expect(await page.evaluate(async () => (await fetch('/api/version', { cache: 'no-store' })).ok)).toBe(true);
  } finally {
    await proxy.close();
  }
});

for (const mode of ['mushaf', 'flow']) {
  test(`missing essential data in ${mode} exposes retry and recovers when online`, async ({ page, context, baseURL }) => {
    const proxy = await readerProxy(baseURL);
    try {
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      await page.goto(`${proxy.url}${mode === 'mushaf' ? '/p/1' : '/s/19/a/1'}`);
      await expect(page.locator('[data-continuous-mushaf]')).toHaveCount(mode === 'mushaf' ? 1 : 0);
      await warmReader(page);
      if (mode === 'mushaf') await context.setOffline(true);
      else proxy.network('pending');
      await page.evaluate(async () => {
        const cache = await caches.open('quran-startup-v1');
        for (const request of await cache.keys()) {
          if (new URL(request.url).pathname.startsWith('/data/surah/')) await cache.delete(request);
        }
      });
      await page.reload({ waitUntil: 'commit' });
      const retry = page.locator('.startup-error button');
      await expect(retry).toBeVisible();
      proxy.network('healthy');
      await context.setOffline(false);
      await retry.click();
      await readerReady(page);
      await expect(page).not.toHaveURL(/_startupRetry/);
      proxy.network('pending');
      await page.reload({ waitUntil: 'commit', timeout: 4000 });
      await readerReady(page);
      expect(pageErrors).toEqual([]);
    } finally {
      await proxy.close();
    }
  });
}

test('the splash text appears once with its final fonts and geometry', async ({ page, baseURL }) => {
  const proxy = await readerProxy(baseURL);
  const releaseFonts = proxy.holdFonts();
  try {
    await page.goto(proxy.url, { waitUntil: 'domcontentloaded' });
    const splash = page.locator('.startup-splash');
    await page.waitForFunction(() => !!document.documentElement.dataset.theme);
    const before = await splash.evaluate(element => {
      const logo = element.querySelector('.startup-logo');
      const hidden = ['.startup-bism', '.startup-caption', '.reader-toolbar'].map(selector =>
        document.querySelector(selector) ? getComputedStyle(document.querySelector(selector)).visibility : 'hidden');
      return { hidden, logo: logo.getBoundingClientRect().toJSON(), logoVisible: getComputedStyle(logo).visibility };
    });
    expect(before.hidden).toEqual(['hidden', 'hidden', 'hidden']);
    expect(before.logoVisible).toBe('visible');
    const logo = before.logo;
    const bismillah = splash.locator('.startup-bism');
    const caption = splash.locator('.startup-caption');
    await page.mouse.move(logo.x + logo.width / 2, logo.y + logo.height / 2);
    await page.mouse.down();
    releaseFonts();
    await expect(bismillah).toBeVisible();
    await expect(caption).toBeVisible();
    const boxes = [await bismillah.boundingBox(), await caption.boundingBox()];
    await page.evaluate(() => document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => resolve()))));
    expect([await bismillah.boundingBox(), await caption.boundingBox()]).toEqual(boxes);
    await page.mouse.up();
    await readerReady(page);
  } finally {
    releaseFonts();
    await proxy.close();
  }
});

test('missing Hafs shows recovery without revealing fallback text or the reader', async ({ page, baseURL }) => {
  const proxy = await readerProxy(baseURL);
  try {
    proxy.missingFonts(true);
    await page.goto(proxy.url);
    const retry = page.locator('.startup-error button');
    await expect(retry).toBeVisible();
    await expect(page.locator('.startup-verse')).toBeHidden();
    await expect(page.locator('.reader-toolbar')).toBeHidden();
    proxy.missingFonts(false);
    await retry.click();
    await readerReady(page);
  } finally {
    await proxy.close();
  }
});

test('same-origin upgrade keeps the saved reader settings and works offline', async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const legacyURL = process.env.READER_LEGACY_URL;
  test.skip(!legacyURL, 'Run with the previous production build at READER_LEGACY_URL.');
  const proxy = await readerProxy(baseURL, legacyURL);
  try {
    await page.goto(proxy.url);
    await readerReady(page);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.reload();
    await warmReader(page);
    const manifest = await (await page.request.get(new URL('/offline-manifest.json', legacyURL).href)).json();
    const packed = manifest.groups.core.find(entry => entry.url === '/data/fonts/hafs.woff2');
    expect(packed).toBeDefined();
    proxy.packFiles([packed]);
    await page.evaluate(() => new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = ({ data }) => {
        if (!data.error && !data.complete) return;
        channel.port1.close();
        if (data.error) reject(new Error(data.error));
        else resolve();
      };
      navigator.serviceWorker.controller.postMessage({ type: 'DOWNLOAD_PACKS', groups: ['fixture'] }, [channel.port2]);
    }));
    await page.evaluate(() => {
      localStorage.setItem('mushaf.theme', '"night"');
      localStorage.setItem('mushaf.pinned-surahs', '[19]');
      localStorage.setItem('mushaf.marks', '[2,17]');
      localStorage.setItem('mushaf.surah', '19');
    });
    await page.goto(`${proxy.url}/s/19`);
    await readerReady(page);
    proxy.upgrade();
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      const changed = new Promise(resolve =>
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
      await registration.update();
      await changed;
    });
    proxy.incompatibleHafs(true);
    await page.goto(`${proxy.url}/?_refresh=unavailable-font`);
    await expect(page.locator('.startup-error button')).toBeVisible();
    await context.setOffline(true);
    await page.goto(proxy.url);
    await readerReady(page);
    await context.setOffline(false);
    proxy.incompatibleHafs(false);
    await page.goto(`${proxy.url}/?_refresh=upgrade-test`);
    await warmReader(page);
    await expect.poll(() => page.evaluate(async () => {
      const shell = await caches.match('/__last-successful-document', { cacheName: 'quran-startup-v1' });
      return (await shell?.text())?.includes('/data/fonts/hafs.woff2?sha256=');
    })).toBe(true);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
    expect(await page.evaluate(() => [
      localStorage.getItem('mushaf.pinned-surahs'),
      localStorage.getItem('mushaf.marks'),
      localStorage.getItem('mushaf.surah'),
    ])).toEqual(['[19]', '[2,17]', '19']);
    expect(await page.evaluate(async path => {
      const cached = await caches.match(path, { cacheName: 'quran-offline-packs-v1' });
      return cached?.headers.get('x-content-sha256');
    }, packed.url)).toBe(packed.sha256);
    await context.setOffline(true);
    await page.goto(proxy.url);
    await readerReady(page);
  } finally {
    await proxy.close();
  }
});
