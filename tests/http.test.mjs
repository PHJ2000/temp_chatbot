import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { openStore } from '../lib/store.mjs'
import { hash, secret } from '../lib/common.mjs'
import { createApp } from '../lib/http.mjs'

async function session(t, opts = {}) {
  const store = openStore(':memory:'),
    key = secret(),
    code = 'DJ-' + secret(24)
  const config = {
    adminHash: hash(key),
    site: '답장',
    days: 30,
    dailyLimit: 1,
    model: 'local-test',
    embeds: ['https://demo.example.org'],
    origin: 'http://127.0.0.1:4000',
    ...opts.config,
  }
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  config.port = server.address().port
  config.origin = 'http://127.0.0.1:' + config.port
  server.on('request', createApp({ store, config, ai: opts.ai }))
  t.after(() => {
    server.close()
    store.close()
  })
  const get = (path, data, token, method, headers = {}) =>
    fetch(config.origin + path, {
      method: method || (data ? 'POST' : 'GET'),
      headers: {
        ...(data ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { authorization: token } : {}),
        ...headers,
      },
      body: data ? JSON.stringify(data) : undefined,
    })
  return { get, key: 'Bearer ' + key, code: 'Ticket ' + code, store }
}
const intake = { subject: '배송 조회', message: '배송일을 알고 싶어요.', bot: 'support', consent: true }
function mock({ flagged = false, fail = false, partial = false } = {}) {
  const sent = []
  return {
    sent,
    moderations: {
      create: async (request) => {
        sent.push(request)
        if (fail) throw Error('private failure')
        return { results: [{ flagged }] }
      },
    },
    responses: {
      create: async function* (data) {
        sent.push(data)
        yield { type: 'response.output_text.delta', delta: '고마' }
        yield { type: 'response.output_text.delta', delta: '워요' }
        yield { type: partial ? 'response.incomplete' : 'response.completed' }
      },
    },
  }
}
test('public metadata excludes private values, control pages deny framing', async (t) => {
  const { get } = await session(t)
  const res = await get('/api/info')
  assert.deepEqual(await res.json(), { name: '답장', retention: 30, ai: false, inbox: true })
  assert.match(res.headers.get('cache-control'), /no-store/)
  assert.match((await get('/admin')).headers.get('content-security-policy'), /frame-ancestors 'none'/)
  assert.match(
    (await get('/widget')).headers.get('content-security-policy'),
    /frame-ancestors 'self' https:\/\/demo.example.org/,
  )
})
test('FAQ and plain text stream identify the public answer, with no AI call', async (t) => {
  const ai = mock(),
    { get } = await session(t, { ai })
  const data = { message: '택배비는 얼마인가요?', ai: true, consent: true }
  const normal = await (await get('/api/chat', data)).json()
  assert.equal(normal.source, 'faq')
  const res = await get('/api/chat/stream?bot=support', data)
  assert.equal(res.headers.get('x-article'), normal.faq)
  assert.equal(await res.text(), normal.reply)
  assert.equal(ai.sent.length, 0)
  assert.equal(
    (await get('/api/feedback', { id: normal.faq, revision: normal.revision, useful: true })).status,
    204,
  )
})
test('invalid bodies, unknown bots, forbidden origins and oversize payloads rejected', async (t) => {
  const { get } = await session(t)
  for (const body of [
    [],
    { message: ' ' },
    { message: 123 },
    { message: '테스트', bot: 'unknown' },
    { message: '길'.repeat(801) },
  ]) {
    assert.equal((await get('/api/chat', body)).status, 400)
  }
  assert.equal(
    (await get('/api/chat', { message: '테스트' }, null, null, { origin: 'https://other.example' })).status,
    403,
  )
  assert.equal((await get('/api/chat', intake, null, null, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await get('/api/chat', { message: 'a'.repeat(30000) })).status, 413)
})
test('no consent, sensitive text or unconfigured AI is never forwarded', async (t) => {
  const ai = mock(),
    { get } = await session(t, { ai })
  assert.equal((await get('/api/chat', { message: '달이 파랗다', ai: true })).status, 400)
  assert.equal((await (await get('/api/chat', { message: '달이 파랗다' })).json()).source, 'guide')
  assert.equal(
    (await (await get('/api/chat', { message: 'a@example.com', ai: true, consent: true })).json()).source,
    'blocked',
  )
  assert.deepEqual(ai.sent, [])
  const no = await session(t)
  assert.equal((await no.get('/api/chat', { message: '질문입니다', ai: true, consent: true })).status, 503)
})
test('explicit AI requests moderate one question, stream deltas, cap daily usage', async (t) => {
  const ai = mock(),
    { get } = await session(t, { ai })
  const data = {
    message: '하늘 질문',
    ai: true,
    consent: true,
    history: [{ role: 'user', content: 'private history' }],
  }
  const res = await get('/api/chat/stream', data)
  assert.equal(await res.text(), '고마워요')
  assert.equal(res.headers.get('x-answer-source'), 'ai')
  assert.equal(ai.sent[0].input, data.message)
  assert.equal(ai.sent[1].store, false)
  assert.equal(ai.sent[1].input, data.message)
  assert.ok(!JSON.stringify(ai.sent).includes('private history'))
  assert.equal((await get('/api/chat', data)).status, 429)
})
test('failed moderation, flagged input and truncated generation never produce a successful JSON answer', async (t) => {
  for (const options of [{ fail: true }, { flagged: true }, { partial: true }]) {
    const ai = mock(options),
      { get } = await session(t, { ai })
    const res = await get('/api/chat', { message: '하늘 질문', ai: true, consent: true })
    const data = await res.json()
    if (options.flagged) {
      assert.equal(data.source, 'blocked')
      assert.equal(ai.sent.length, 1)
    } else {
      assert.equal(res.status, 503)
      assert.ok(!JSON.stringify(data).includes('private failure'))
    }
  }
})
test('ticket codes isolate customers and operator actions need a distinct key', async (t) => {
  const { get, key, code } = await session(t)
  const res = await get('/api/ticket', intake, code)
  assert.equal(res.status, 201)
  const row = await res.json()
  const path = '/api/admin/ticket/' + row.id
  assert.equal((await get('/api/ticket', null, 'Ticket DJ-' + secret(24))).status, 404)
  assert.equal((await get('/api/ticket', null, key)).status, 404)
  assert.equal((await get('/api/admin/inbox', null, code)).status, 401)
  assert.equal((await get(path, null, code)).status, 401)
  assert.equal(
    (await get(path, { revision: 1, action: 'reply', message: '답변' }, key, 'PATCH')).status,
    200,
  )
  const current = await (await get('/api/ticket', null, code)).json()
  assert.equal(current.notes[1].author, 'operator')
  assert.equal((await get('/api/ticket', { revision: current.revision }, code, 'DELETE')).status, 400)
  assert.equal(
    (await get('/api/ticket', { revision: current.revision, confirm: true }, code, 'DELETE')).status,
    204,
  )
  assert.equal((await get(path, null, key)).status, 404)
})
test('simultaneous edits yield one committed response and one conflict', async (t) => {
  const { get, key, code } = await session(t)
  const row = await (await get('/api/ticket', intake, code)).json()
  const codes = await Promise.all(
    ['첫 답장', '두번째 답장'].map((message) =>
      get('/api/admin/ticket/' + row.id, { revision: 1, action: 'reply', message }, key, 'PATCH').then(
        (r) => r.status,
      ),
    ),
  )
  assert.deepEqual(codes.sort(), [200, 409])
  assert.equal((await (await get('/api/ticket', null, code)).json()).notes.length, 2)
})
test('an operator may save unlisted material without exposing it in chat', async (t) => {
  const { get, key } = await session(t)
  const data = {
    bot: 'dev',
    q: '오프라인 보관',
    a: '테스트 중입니다',
    tags: ['오프라인보관'],
    published: false,
    category: '새 주제',
  }
  const res = await get('/api/admin/faqs', data, key)
  const row = await res.json()
  assert.equal(res.status, 201)
  const query = () => get('/api/chat', { bot: 'dev', message: data.q }).then((r) => r.json())
  assert.notEqual((await query()).reply, data.a)
  assert.equal(
    (await get('/api/admin/faqs/' + row.id, { ...row, published: true }, key, 'PUT')).status,
    200,
  )
  assert.equal((await query()).reply, data.a)
})
test('login throttle and disabled ticket intake do not expose credentials', async (t) => {
  const { get, code } = await session(t, { config: { adminHash: undefined } })
  assert.equal((await get('/api/ticket', intake, code)).status, 503)
  for (let i = 0; i < 8; i++) assert.equal((await get('/api/admin/inbox')).status, 401)
  assert.equal((await get('/api/admin/inbox')).status, 429)
})

test('SDK serializes the configured default model and parses a synthetic Responses event stream', async (t) => {
  const { default: OpenAI } = await import('openai')
  const { settings } = await import('../lib/common.mjs')
  const sent = []
  const ai = new OpenAI({
    apiKey: 'test-fixture',
    maxRetries: 0,
    baseURL: 'https://stub.invalid/v1',
    fetch: async (url, options) => {
      const body = JSON.parse(options.body)
      sent.push(body)
      if (String(url).endsWith('/moderations')) return Response.json({ results: [{ flagged: false }] })
      assert.ok(String(url).endsWith('/responses'))
      const records = [
        { type: 'response.output_text.delta', delta: '한글 ' },
        { type: 'response.output_text.delta', delta: '답변' },
        { type: 'response.completed' },
      ]
      const sse = records
        .map((data) => 'event: ' + data.type + '\ndata: ' + JSON.stringify(data) + '\n\n')
        .join('')
      return new Response(sse, { headers: { 'content-type': 'text/event-stream' } })
    },
  })
  const { get } = await session(t, { ai, config: { model: settings({}).model } })
  const res = await get('/api/chat/stream', { message: '새로운 질문', ai: true, consent: true })
  assert.equal(await res.text(), '한글 답변')
  assert.equal(sent[0].model, 'omni-moderation-latest')
  assert.equal(sent[1].model, 'gpt-6-luna')
  assert.deepEqual(sent[1].reasoning, { effort: 'none' })
  assert.equal(sent[1].store, false)
})
