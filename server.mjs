import { createServer } from 'node:http'
import { mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { isIP } from 'node:net'
import { settings } from './lib/common.mjs'
import { createApp } from './lib/http.mjs'
import { openStore } from './lib/store.mjs'

process.umask(0o077)
const config = settings()
if (process.env.TRUST_PROXY_IP) {
  if (!isIP(process.env.TRUST_PROXY_IP)) throw new Error('Set TRUST_PROXY_IP to an exact IP.')
  config.proxy = process.env.TRUST_PROXY_IP
}
const dev = process.argv.includes('--dev')
if (dev && !['127.0.0.1', 'localhost'].includes(config.host))
  throw new Error('Use development mode on loopback only.')
if (!dev && !existsSync(new URL('./dist/index.html', import.meta.url)))
  throw new Error('먼저 npm run build를 실행해 주세요.')
mkdirSync(config.dir, { recursive: true, mode: 0o700 })
const store = openStore(resolve(config.dir, 'dapjang.sqlite'), config.days)
const ai = config.aiKey
  ? new (await import('openai')).default({
      apiKey: config.aiKey,
      maxRetries: 0,
      timeout: 30000,
      baseURL: 'https://api.openai.com/v1',
      logLevel: 'off',
    })
  : null
const app = createApp({ store, config, ai, dev })
const http = createServer(app)
http.requestTimeout = 45000
http.headersTimeout = 15000
let vite
if (dev) {
  vite = await (
    await import('vite')
  ).createServer({
    server: {
      middlewareMode: true,
      hmr: { server: http },
      fs: {
        deny: [
          '.env',
          '.env.*',
          '**/*.{sqlite,sqlite-*,sha256}',
          '**/data/**',
          '**/backups/**',
          '**/.git/**',
        ],
      },
    },
  })
  app.use(vite.middlewares)
}
const cleanup = setInterval(() => {
  try {
    store.prune()
  } catch {
    console.error('보관 기간 정리를 완료하지 못했습니다. 저장소를 확인하세요.')
  }
}, 3600000)
cleanup.unref()
http.listen(config.port, config.host, () => {
  console.log(config.site, config.origin)
  if (!config.adminHash)
    console.log(
      '문의 접수가 꺼져 있습니다. 서버를 끄고 npm run admin으로 운영 키를 발급한 뒤 다시 시작하세요.',
    )
})
async function stop() {
  clearInterval(cleanup)
  await vite?.close()
  http.close(() => store.close())
  setTimeout(() => http.closeAllConnections(), 45000).unref()
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
