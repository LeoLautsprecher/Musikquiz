import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const MUSIC_ROOT = path.resolve(__dirname, 'Music')

const MIME_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
}

function collectFiles(dir: string, root: string, out: string[] = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectFiles(full, root, out)
      continue
    }
    out.push(path.relative(root, full).split(path.sep).join('/'))
  }
  return out
}

// Dev-only server so the app can load Music/ directly (e.g. for screenshots/testing)
// without going through the native folder picker. Never active in production builds.
function devMusicServerPlugin(): Plugin {
  return {
    name: 'dev-music-server',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev-music/list.json', (req, res) => {
        if (!fs.existsSync(MUSIC_ROOT)) {
          res.statusCode = 404
          res.end('[]')
          return
        }
        const url = new URL(req.url || '/', 'http://localhost')
        const songLimit = Number(url.searchParams.get('songs') || '0')
        const all = collectFiles(MUSIC_ROOT, MUSIC_ROOT)

        let result = all
        if (songLimit > 0) {
          const songFiles = all.filter((f) => !f.endsWith('.json'))
          const prefixOrder: string[] = []
          const seen = new Set<string>()
          for (const f of songFiles) {
            const prefix = f.replace(/_(STEM_[^/]+|Lyrics_[^/]+)$/i, '').replace(/\.[^./]+$/, '')
            if (!seen.has(prefix)) {
              seen.add(prefix)
              prefixOrder.push(prefix)
            }
          }
          const allowedPrefixes = new Set(prefixOrder.slice(0, songLimit))
          result = all.filter((f) => {
            if (f.endsWith('.json')) return true
            const prefix = f.replace(/_(STEM_[^/]+|Lyrics_[^/]+)$/i, '').replace(/\.[^./]+$/, '')
            return allowedPrefixes.has(prefix)
          })
        }

        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(result))
      })

      server.middlewares.use('/__dev-music/file', (req, res) => {
        const url = new URL(req.url || '/', 'http://localhost')
        const relPath = url.searchParams.get('path') || ''
        const fullPath = path.resolve(MUSIC_ROOT, relPath)

        if (!fullPath.startsWith(MUSIC_ROOT + path.sep) || !fs.existsSync(fullPath)) {
          res.statusCode = 404
          res.end('Not found')
          return
        }

        const ext = path.extname(fullPath).toLowerCase()
        res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream')
        fs.createReadStream(fullPath).pipe(res)
      })
    },
  }
}

export default defineConfig({
  base: '/Musikquiz/',
  plugins: [
    react(),
    devMusicServerPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'robots.txt', 'icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Spur für Spur',
        short_name: 'Spur für Spur',
        description: 'Spur für Spur — Stem‑basierte Songs zum Quizen',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/Musikquiz/',
        scope: '/Musikquiz/',
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any'
          },
          {
            src: 'logo-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: 'logo-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ]
})
