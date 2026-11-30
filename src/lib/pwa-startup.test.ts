import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

test('a saved reader document resolves without waiting for the network', async () => {
  let handleFetch = (_event: unknown) => {}
  let result: Promise<Response> | undefined
  let fetched = false
  const html = 'saved reader<script src="/_next/static/polyfill.js" noModule=""></script>'
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    self: {
      location: { origin: 'https://mobarak.app' },
      addEventListener: (kind: string, handler: typeof handleFetch) => {
        if (kind === 'fetch') handleFetch = handler
      },
    },
    caches: { open: async (name: string) => ({ match: async (key: string) =>
      name === 'quran-startup-v1' && key === '/__last-successful-document' ? new Response(html) : undefined,
    }) },
    URL, Response, AbortSignal,
    fetch: async () => { fetched = true; return new Response('server', { status: 403 }) },
  })
  handleFetch({
    request: { method: 'GET', url: 'https://mobarak.app/', mode: 'navigate' },
    respondWith: (response: Promise<Response>) => { result = response },
    waitUntil: () => {},
  })
  expect(await (await result)?.text()).toBe(html)
  expect(fetched).toBe(false)
})

test('a versioned Quran request rejects a stale pack and caches matching network bytes', async () => {
  const origin = 'https://mobarak.app'
  const path = '/data/surah/1.json'
  const hash = new Bun.CryptoHasher('sha256').update('current').digest('hex')
  const url = `${origin}${path}?sha256=${hash}`
  const entries = new Map<string, Response>()
  let fetchHandler = (_event: unknown) => {}
  let network = 'incorrect'
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    self: {
      location: { origin },
      addEventListener: (kind: string, handler: typeof fetchHandler) => {
        if (kind === 'fetch') fetchHandler = handler
      },
    },
    caches: { open: async (name: string) => name === 'quran-offline-packs-v1'
      ? { match: async () => new Response('older layout') }
      : {
        match: async (key: string | { url: string }) => entries.get(typeof key === 'string' ? key : key.url)?.clone(),
        put: async (key: { url: string }, response: Response) => { entries.set(key.url, response) },
      } },
    URL, Response, AbortSignal, crypto, Uint8Array,
    fetch: async () => new Response(network),
  })
  function read() {
    return new Promise<Response>((resolve) => {
      fetchHandler({
        request: { method: 'GET', url, mode: 'cors' },
        respondWith: resolve,
      })
    })
  }
  await expect(read()).rejects.toThrow('Reader data version')
  network = 'current'
  expect(await (await read()).text()).toBe('current')
  network = 'incorrect'
  expect(await (await read()).text()).toBe('current')
})
