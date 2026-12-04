import type { NextConfig } from "next";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { keynessAsset } from './src/lib/keyness/preview';
import { createHash, randomUUID } from "node:crypto";

// Match the page map, surahs, and fonts to the application build.
const readingPaths = ['/data/meta.json',
  ...(existsSync(`public${keynessAsset}`) ? [keynessAsset] : []),
  ...readdirSync('public/data/surah').filter(name => /^\d+\.json$/.test(name)).map(name => `/data/surah/${name}`),
  ...readdirSync('public/data/fonts').filter(name => name.endsWith('.woff2')).map(name => `/data/fonts/${name}`),
];
const readingHashes = Object.fromEntries(readingPaths.map(path => [
  path, createHash('sha256').update(readFileSync(`public${path}`)).digest('hex'),
]));

const nextConfig: NextConfig = {
  output: "standalone",
  env: { NEXT_PUBLIC_APP_VERSION: process.env.VERCEL_GIT_COMMIT_SHA || randomUUID(),
    NEXT_PUBLIC_KEYNESS_PREVIEW: process.env.VERCEL_GIT_COMMIT_REF === 'beta' || process.env.NEXT_PUBLIC_KEYNESS_PREVIEW === '1' ? '1' : '0', NEXT_PUBLIC_READING_HASHES: JSON.stringify(readingHashes) },
  async headers() {
    return ['/data/:path*', '/offline-manifest.json'].map(source => ({ source, headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }] }))
  },
  async redirects() {
    return [{ source: '/s=:surah(\\d+)', destination: '/?s=:surah', permanent: false }]
  },
  async rewrites() {
    return [
      { source: '/about', destination: '/about/index.html' },
      { source: '/q', destination: '/' },
      { source: '/search', destination: '/' },
      { source: '/relation/s/:s(\\d+)', destination: '/' },
      { source: '/r/s/:s(\\d+)', destination: '/' },
      { source: '/s/:s(\\d+)/a/:a(\\d+)/w/:w(\\d+)', destination: '/' },
      { source: '/s/:s(\\d+)/a/:a(\\d+)', destination: '/' },
      { source: '/s/:s(\\d+)', destination: '/' },
      { source: '/p/:p(\\d+)', destination: '/' },
      { source: '/surah/:s(\\d+)/ayah/:a(\\d+)/word/:w(\\d+)', destination: '/' },
      { source: '/surah/:s(\\d+)/ayah/:a(\\d+)', destination: '/' },
      { source: '/surah/:s(\\d+)', destination: '/' },
      { source: '/page/:p(\\d+)', destination: '/' },
    ]
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  reactStrictMode: false,
  allowedDevOrigins: ["*.space-z.ai", "*.app.github.dev"],
};

export default nextConfig;
