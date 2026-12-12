import express from 'express'
import { once } from 'node:events'
import { isIP } from 'node:net'
import { fileURLToPath } from 'node:url'
import { hash, same, channel, ensure, Problem } from './common.mjs'
import { answer } from './chat.mjs'

function limiter(config) {
  const windows = new Map()
  return (req, group, count, duration = 60000) => {
    const peer = req.socket.remoteAddress
    const forwarded = req.get('x-forwarded-for')?.split(',').at(-1)?.trim()
    const ip = config.proxy && peer === config.proxy && isIP(forwarded) ? forwarded : peer
    const key = group + '|' + ip,
      now = Date.now()
    if (windows.size >= 8192) {
      for (const [token, row] of windows) if (row.until <= now) windows.delete(token)
      ensure(windows.has(key) || windows.size < 8192, '잠시 뒤 다시 시도해 주세요.', 429)
    }
    const row = windows.get(key)
    if (!row || row.until <= now) windows.set(key, { n: 1, until: now + duration })
    else ensure(++row.n <= count, '요청이 많습니다. 잠시 쉬었다가 다시 시도해 주세요.', 429)
  }
}

export function createApp({ store, config, ai, dev = false }) {
  const app = express()
  app.disable('x-powered-by')
  app.disable('etag')
  app.set('case sensitive routing', true)
  const limit = limiter(config)
  const url = new URL(config.origin)
  const hosts = [url.host]
  if (url.hostname === '127.0.0.1') hosts.push('localhost:' + config.port)
  const origins = hosts.map((host) => url.protocol + '//' + host)
  app.use((req, res, next) => {
    const embedded = req.path === '/widget'
    res.set('Referrer-Policy', 'no-referrer')
    res.set('X-Content-Type-Options', 'nosniff')
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
    if (!embedded) res.set('X-Frame-Options', 'DENY')
    if (url.protocol === 'https:') res.set('Strict-Transport-Security', 'max-age=31536000')
    if (!dev)
      res.set(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors " +
          (embedded ? ["'self'", ...config.embeds].join(' ') : "'none'"),
      )
    ensure(hosts.includes(req.get('host')), '이 주소에서는 열 수 없습니다.', 403)
    next()
  })
  app.get('/healthz', (_req, res) => {
    store.faqs('support')
    res.json({ ok: true })
  })
  app.use(
    '/api',
    (req, res, next) => {
      res.set('Cache-Control', 'private, no-store')
      res.set('Cross-Origin-Resource-Policy', 'same-origin')
      ensure(
        !req.get('origin') || origins.includes(req.get('origin')),
        '같은 사이트에서 다시 시도해 주세요.',
        403,
      )
      ensure(req.get('sec-fetch-site') !== 'cross-site', '같은 사이트에서 다시 시도해 주세요.', 403)
      if (!['GET', 'HEAD'].includes(req.method))
        ensure(req.is('application/json'), 'JSON 요청만 지원합니다.', 415)
      limit(req, 'all', 300)
      next()
    },
    express.json({ limit: '24kb', strict: true, inflate: false }),
    (req, res, next) => {
      if (!['GET', 'HEAD'].includes(req.method))
        ensure(req.body && typeof req.body === 'object' && !Array.isArray(req.body))
      next()
    },
  )

  app.get('/api/info', (_req, res) =>
    res.json({
      name: config.site,
      retention: config.days,
      ai: !!ai,
      inbox: !!config.adminHash,
    }),
  )
  app.get('/api/faqs', (req, res) => res.json({ items: store.faqs(channel(req.query.bot || 'support')) }))
  app.post('/api/feedback', (req, res) => {
    limit(req, 'feedback', 25)
    store.feedback(req.body.id, req.body.revision, req.body.useful)
    res.status(204).end()
  })
  app.post(['/api/chat', '/api/chat/stream'], async (req, res) => {
    limit(req, 'chat', 40)
    if (req.body.ai === true) limit(req, 'ai', 6)
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(35000)])
    res.once('close', () => controller.abort())
    const result = await answer({ store, ai, config, query: req.query, body: req.body, signal })
    const { parts, ...response } = result
    const streaming = req.path.endsWith('/stream')
    if (streaming) {
      res.type('text/plain').set('X-Accel-Buffering', 'no')
      res.set('X-Answer-Source', response.source).set('X-Related', response.related.join(','))
      if (response.faq) res.set('X-Article', response.faq).set('X-Revision', String(response.revision))
    }
    if (parts) {
      try {
        for await (const part of parts) {
          if (signal.aborted) break
          if (streaming) {
            if (!res.write(part)) await once(res, 'drain', { signal })
          } else response.reply += part
        }
        if (signal.aborted) throw new Error('timeout')
      } catch {
        if (res.headersSent || res.destroyed) {
          res.destroy()
          return
        }
        throw new Problem(503, 'AI 답변이 중단되었습니다. 다시 시도해 주세요.')
      }
    }
    if (streaming) res.end(response.reply)
    else res.json(response)
  })

  const code = (req) => req.get('authorization')?.match(/^Ticket ([A-Za-z0-9_-]+)$/)?.[1]
  app.post('/api/ticket', (req, res) => {
    limit(req, 'create', 8, 3600000)
    ensure(config.adminHash, '아직 상담원이 등록되지 않았습니다.', 503)
    res.status(201).json(store.open(code(req), req.body))
  })
  app.get('/api/ticket', (req, res) => {
    limit(req, 'lookup', 50)
    res.json(store.ticket(code(req)))
  })
  app.patch('/api/ticket', (req, res) => {
    limit(req, 'note', 24)
    res.json(store.change(code(req), req.body))
  })
  app.delete('/api/ticket', (req, res) => {
    ensure(req.body.confirm === true, '삭제 확인이 필요합니다.')
    store.remove(code(req), req.body.revision)
    res.status(204).end()
  })
  app.use('/api/admin', (req, _res, next) => {
    const token = req.get('authorization')?.match(/^Bearer ([A-Za-z0-9._-]{32,160})$/)?.[1]
    if (!token || !same(hash(token), config.adminHash)) {
      limit(req, 'login', 8, 600000)
      throw new Problem(401, '운영 키를 확인해 주세요.')
    }
    next()
  })
  app.get('/api/admin/inbox', (req, res) => res.json(store.inbox(req.query)))
  app.get('/api/admin/ticket/:id', (req, res) => res.json(store.ticket(req.params.id, true)))
  app.patch('/api/admin/ticket/:id', (req, res) => res.json(store.change(req.params.id, req.body, true)))
  app.get('/api/admin/faqs', (_req, res) => res.json({ items: store.adminFaqs() }))
  app.post('/api/admin/faqs', (req, res) => res.status(201).json(store.saveFaq(req.body)))
  app.put('/api/admin/faqs/:id', (req, res) => res.json(store.saveFaq(req.body, req.params.id)))
  app.use('/api', () => {
    throw new Problem(404, '요청한 항목이 없습니다.')
  })

  if (!dev) {
    const dist = fileURLToPath(new URL('../dist/', import.meta.url))
    app.get(['/', '/admin', '/widget'], (_req, res) =>
      res.set('Cache-Control', 'no-cache').sendFile('index.html', { root: dist }),
    )
    app.use(express.static(dist, { index: false, redirect: false }))
    app.use((_req, res) => res.status(404).type('text/plain').send('페이지가 없습니다.'))
  }
  // Errors and access logs must never include ticket codes, authorization or message text.
  app.use((error, _req, res, _next) => {
    if (res.headersSent) {
      res.destroy()
      return
    }
    if (error instanceof Problem) res.status(error.status).json({ error: error.message })
    else if (error.status >= 400 && error.status < 500)
      res.status(error.status).json({ error: '요청 크기와 형식을 확인해 주세요.' })
    else res.status(500).json({ error: '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.' })
  })
  return app
}
