import fs from 'node:fs/promises'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

function pintroLayoutPersistencePlugin(): Plugin {
  return {
    name: 'pintro-layout-persistence',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__pintro/fix-layout', (req, res, next) => {
        if (req.method !== 'POST') {
          next()
          return
        }

        const chunks: Buffer[] = []
        req.on('data', (chunk: Buffer) => {
          chunks.push(chunk)
        })

        req.on('end', () => {
          void (async () => {
            try {
              const raw = Buffer.concat(chunks).toString('utf8')
              const parsed = JSON.parse(raw) as {
                order?: unknown
                locked?: unknown
              }

              if (
                !Array.isArray(parsed.order) ||
                !parsed.order.every((id) => typeof id === 'string') ||
                typeof parsed.locked !== 'boolean'
              ) {
                res.statusCode = 400
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ ok: false, error: 'Invalid payload' }))
                return
              }

              const targetPath = path.resolve(process.cwd(), 'src/data/layoutConfig.json')
              const payload = {
                locked: parsed.locked,
                order: parsed.order,
              }

              await fs.writeFile(targetPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')

              res.statusCode = 200
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: true }))
            } catch (error) {
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: false,
                  error: error instanceof Error ? error.message : 'Failed to save layout',
                }),
              )
            }
          })()
        })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), pintroLayoutPersistencePlugin()],
})
