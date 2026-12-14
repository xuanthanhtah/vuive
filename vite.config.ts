import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Khi phát triển, chạy trọng tài ngay trong Vite để chưa deploy Edge Function vẫn chơi được. */
function localReferee(): Plugin {
  return {
    name: 'trong-tai-cuc-bo',
    apply: 'serve',
    configureServer(server) {
      const url = loadEnv('development', process.cwd()).VITE_SUPABASE_URL
      if (!url) return
      server.middlewares.use('/functions/v1/van-bai', (req, res) => {
        const run = async () => {
          const { createHandler, realtimePublisher } = (await server.ssrLoadModule(
            '/supabase/functions/_shared/table/handler.ts',
          )) as typeof import('./supabase/functions/_shared/table/handler.ts')
          const handler = createHandler({
            // Chỉ dùng trên máy phát triển. Bản deploy lấy GAME_SECRET từ Supabase secrets.
            secret: 'khoa-chi-dung-khi-phat-trien-tren-may',
            adminKey: 'khoa-chu-game-tren-may',
            publish: realtimePublisher(url),
          })
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)
          const response = await handler(
            new Request('http://localhost', {
              method: req.method,
              headers: { apikey: String(req.headers.apikey ?? '') },
              body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
            }),
          )
          res.statusCode = response.status
          response.headers.forEach((value, name) => res.setHeader(name, value))
          res.end(await response.text())
        }
        run().catch((error: unknown) => {
          console.error(error)
          res.statusCode = 500
          res.end()
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localReferee()],
  resolve: {
    alias: {
      '@game': fileURLToPath(new URL('./supabase/functions/_shared/game', import.meta.url)),
      '@table': fileURLToPath(new URL('./supabase/functions/_shared/table', import.meta.url)),
    },
  },
})
