import { get } from 'node:http'
const port = Number(process.env.PORT || 4000)
const host = new URL(process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:' + port).host
const req = get({ hostname: '127.0.0.1', port, path: '/healthz', headers: { Host: host } }, (res) => {
  res.resume()
  if (res.statusCode !== 200) process.exitCode = 1
})
req.setTimeout(3000, () => req.destroy())
req.on('error', () => {
  process.exitCode = 1
})
