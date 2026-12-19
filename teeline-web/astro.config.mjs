import { defineConfig } from 'astro/config'
import preact from '@astrojs/preact'
import sitemap from '@astrojs/sitemap'
import tailwindcss from '@tailwindcss/vite'
import { resolve as resolvePath } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unified } from '@astrojs/markdown-remark'
import remarkMath from 'remark-math'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import remarkTemml from './src/lib/remark-temml.mjs'

const configDir = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  site: 'https://tspsolver.com',
  output: 'static',
  integrations: [preact(), sitemap()],
  // Astro's default output asset directory is dist/_astro/, not Vite's
  // dist/assets/. Pin it to 'assets' so scripts/copy-wasm.mjs and
  // public/_headers' Content-Type rule for *.wasm (both hardcode "assets/")
  // don't need to change.
  build: {
    assets: 'assets',
  },
  // Site is dark-themed (Tailwind dark canvas) — match Shiki's theme to the
  // dark palette. (Was github-light when the docs used PicoCSS light.)
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath, remarkTemml],
    }),
    shikiConfig: {
      theme: 'github-dark',
    },
  },
  vite: {
    envPrefix: ['VITE_', 'WEBMCP_'],
    resolve: {
      preserveSymlinks: true,
      alias: {
        react: 'preact/compat',
        'react-dom': 'preact/compat',
        'react-dom/client': 'preact/compat',
      },
    },
    optimizeDeps: { exclude: ['teeline-wasm'] },
    worker: { format: 'es' },
    plugins: [
      // Tailwind v4 (CSS-first config via @theme in src/styles/global.css).
      tailwindcss(),
      // preview2-shim ships separate node/ and browser/ variants.
      // With preserveSymlinks:true, Vite finds the copy nested inside
      // teeline-wasm/js-bindings/node_modules/ and picks the 'node' condition.
      // Intercept here to force the browser variant from our own node_modules.
      {
        name: 'force-preview2-shim-browser',
        resolveId(id) {
          if (!id.startsWith('@bytecodealliance/preview2-shim'))
            return undefined
          const sub = id.slice('@bytecodealliance/preview2-shim'.length)
          const name = sub.replace(/^\//, '') || 'index'
          return resolvePath(
            configDir,
            `node_modules/@bytecodealliance/preview2-shim/lib/browser/${name}.js`,
          )
        },
      },
      sentryVitePlugin({ org: 'timo-sulg', project: 'javascript' }),
    ],
    server: {
      proxy: {
        // Auth service (WebAuthn + API keys) runs as Pages Functions — proxy
        // them from astro dev to `wrangler pages dev` (port 8788) so the UI
        // works locally. Production serves functions on the same origin.
        '/api/auth': {
          target: 'http://localhost:8788',
          changeOrigin: true,
        },
        // User solution uploads/list/delete and private upload management also
        // live in Pages Functions on :8788.
        '/api/solutions': {
          target: 'http://localhost:8788',
          changeOrigin: true,
        },
        '/api/uploads': {
          target: 'http://localhost:8788',
          changeOrigin: true,
        },
        '/tsplib': {
          target: 'https://static.tspsolver.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/tsplib/, '/tsplib'),
        },
        // Published benchmark shards (bench/v2/*): same origin and the same reason as
        // /tsplib above, in its own entry so a failure in one is legible as a failure
        // in that one. Without it, dev renders no benchmarks at all and reads as a bug
        // in the component rather than a missing proxy.
        '/bench': {
          target: 'https://static.tspsolver.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/bench/, '/bench'),
        },
      },
    },
  },
})
