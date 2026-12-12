import { createServer } from 'node:http'
import { createApp } from '../lib/http.mjs'
import { openStore } from '../lib/store.mjs'
import { hash } from '../lib/common.mjs'
const port = 41472,
  host = '127.0.0.1'
const store = openStore(':memory:')
const config = {
  origin: 'http://127.0.0.1:41472',
  embeds: ['http://127.0.0.1:41473'],
  site: '답장',
  days: 30,
  port,
  adminHash: hash(process.env.DJ_TEST_KEY),
  model: 'fixture',
  dailyLimit: 30,
}
const ai = {
  moderations: { create: async () => ({ results: [{ flagged: false }] }) },
  responses: {
    create: async function* () {
      yield { type: 'response.output_text.delta', delta: '테스트 ' }
      yield { type: 'response.output_text.delta', delta: '답변입니다.' }
      yield { type: 'response.completed' }
    },
  },
}
createServer((_req, res) => {
  res.setHeader('content-type', 'text/html; charset=UTF-8')
  res.end(
    '<!doctype html><html lang="ko"><title>아침 가게</title><body><h1>아침 가게</h1><script defer src="http://127.0.0.1:41472/widget.js"></script></body></html>',
  )
}).listen(41473, host)
createApp({ store, config, ai }).listen(port, host)
