import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { openStore } from '../lib/store.mjs'
import { hash, secret, settings } from '../lib/common.mjs'
import { match, ranked } from '../src/search.js'

const code = () => 'DJ-' + secret(24)
const intake = { subject: '배송 조회', bot: 'support', message: '물건이 언제 오나요?', consent: true }
function memory(t, clock) {
  const store = openStore(':memory:', 30, clock)
  t.after(() => store.close())
  return store
}
const status = (n) => (error) => error.status === n
function temp(t) {
  const folder = mkdtempSync(join(tmpdir(), 'dapjang-'))
  t.after(() => rmSync(folder, { recursive: true }))
  return folder
}

test('public configuration rejects non-HTTPS, ambiguous origins and missing credentials', () => {
  assert.equal(settings({}).site, '답장')
  for (const env of [
    { HOST: '0.0.0.0' },
    { HOST: '0.0.0.0', PUBLIC_ORIGIN: 'https://support.test' },
    { EMBED_ORIGINS: 'https://example.org/a' },
    { EMBED_ORIGINS: 'javascript:alert(1)' },
    { DAPJANG_ADMIN_KEY: 'demo' },
    { RETENTION_DAYS: '0' },
    { AI_DAILY_LIMIT: '1.5' },
    { ENABLE_AI: 'true' },
  ])
    assert.throws(() => settings(env))
  assert.deepEqual(
    settings({
      HOST: '0.0.0.0',
      PUBLIC_ORIGIN: 'https://desk.test',
      DAPJANG_ADMIN_KEY: secret(),
      EMBED_ORIGINS: 'https://shop.test',
    }).embeds,
    ['https://shop.test'],
  )
})
test('one-time operator key is hashed and does not overwrite the existing key', (t) => {
  const dir = temp(t)
  const run = () =>
    execFileSync(process.execPath, ['tools/admin.mjs'], { env: { DATA_DIR: dir }, stdio: 'pipe' })
      .toString()
      .trim()
      .split('\n')
      .at(-1)
  const key = run()
  assert.equal(readFileSync(join(dir, 'operator.sha256'), 'utf8').trim(), hash(key))
  assert.throws(run)
  assert.equal(settings({ DATA_DIR: dir }).adminHash, hash(key))
})
test('normalized search separates price, ETA, ambiguous inputs and channels', (t) => {
  const db = memory(t)
  const items = db.faqs('support')
  assert.match(match(items, '배송은 언제 와요?').faq.q, /얼마나/)
  assert.match(match(items, '무료 배 송  비가 얼마야').faq.q, /배송비/)
  assert.match(match(items, '운송장 번호').faq.q, /택배/)
  assert.equal(match(items, '환불과 배송비가 궁금해요').faq, undefined)
  assert.ok(match(items, '배송').related.length > 1)
  assert.equal(match(items, '위젯 설치').faq, undefined)
  assert.ok(match(db.faqs('dev'), '위젯 설치').faq)
  assert.ok(ranked(items, '3,000원').length)
  assert.equal(ranked(items, '').length, items.length)
})
test('receipt creation can be retried but a different body cannot replace it', (t) => {
  const db = memory(t),
    key = code()
  const original = db.open(key, intake)
  assert.deepEqual(db.open(key, intake), original)
  assert.throws(() => db.open(key, { ...intake, message: '다른 내용' }), status(409))
  assert.equal(db.inbox({}).counts.all, 1)
  assert.doesNotMatch(JSON.stringify(original), new RegExp(hash(key)))
  assert.ok(!JSON.stringify(db.inbox({})).includes(intake.message))
  assert.throws(() => db.ticket(code()), status(404))
  assert.throws(() => db.ticket(original.id), status(404))
})
test('consent, size, normalized text and channel are checked on creation', (t) => {
  const db = memory(t)
  for (const patch of [
    { consent: false },
    { message: '' },
    { subject: 'x\nx' },
    { bot: 'test' },
    { bot: {} },
    { subject: 'x'.repeat(91) },
    { message: 'x'.repeat(2501) },
  ]) {
    assert.throws(() => db.open(code(), { ...intake, ...patch }), status(400))
  }
  assert.equal(db.open(code(), { ...intake, message: ' 가나다\r\n라 ' }).notes[0].text, '가나다\n라')
})
test('two readers, optimistic reply, customer follow-up, resolution, removal', (t) => {
  const db = memory(t),
    key = code(),
    row = db.open(key, intake)
  const fresh = db.change(row.id, { action: 'reply', message: '답변입니다', revision: row.revision }, true)
  assert.equal(fresh.status, 'answered')
  assert.throws(
    () => db.change(key, { action: 'reply', message: '늦은 요청', revision: row.revision }),
    status(409),
  )
  assert.deepEqual(
    db.ticket(key).notes.map((r) => r.author),
    ['customer', 'operator'],
  )
  const next = db.change(key, { action: 'reply', message: '그리고요?', revision: fresh.revision })
  assert.equal(next.status, 'open')
  const done = db.change(key, { action: 'close', revision: next.revision })
  assert.equal(done.status, 'closed')
  assert.throws(
    () => db.change(done.id, { action: 'reply', message: '추가', revision: done.revision }, true),
    status(409),
  )
  assert.throws(() => db.remove(key, fresh.revision), status(409))
  db.remove(key, done.revision)
  assert.throws(() => db.ticket(key), status(404))
  assert.throws(() => db.ticket(row.id, true), status(404))
  assert.equal(db.inbox({}).counts.all, 0)
})
test('visibility expires at the deadline even before periodic deletion', (t) => {
  let now = 1700000000000
  const db = memory(t, () => now),
    key = code(),
    row = db.open(key, intake)
  now = row.expires - 1
  assert.ok(db.ticket(key))
  now += 1
  assert.equal(db.inbox({}).counts.all, 0)
  assert.throws(() => db.ticket(key), status(404))
  db.prune()
  assert.notEqual(db.open(key, intake).id, row.id)
})
test('literal substring search, counts and pagination are consistent', (t) => {
  const db = memory(t)
  for (let i = 0; i < 27; i++) db.open(code(), { ...intake, subject: '진행 단계 ' + i })
  const a = db.inbox({}),
    b = db.inbox({ page: '2' })
  assert.equal(a.entries.length, 25)
  assert.equal(b.entries.length, 2)
  assert.equal(new Set([...a.entries, ...b.entries].map((x) => x.id)).size, 27)
  assert.equal(db.inbox({ q: '단계 24' }).counts.all, 1)
  assert.equal(db.inbox({ q: '%' }).counts.all, 0)
  assert.equal(db.inbox({ bot: 'dev' }).counts.all, 0)
  assert.throws(() => db.inbox({ page: '0' }), status(400))
})
test('article editing is versioned, public list excludes drafts, old feedback expires', (t) => {
  const db = memory(t),
    row = db.faqs('support')[0]
  db.feedback(row.id, row.revision, true)
  assert.equal(db.adminFaqs()[0].good, 1)
  assert.equal(db.faqs('support')[0].good, undefined)
  const draft = db.saveFaq({ ...row, published: false }, row.id)
  assert.ok(!db.faqs('support').find((x) => x.id === row.id))
  assert.equal(draft.good, 0)
  assert.throws(() => db.feedback(row.id, row.revision, true), status(409))
  assert.throws(() => db.saveFaq(row, row.id), status(409))
  assert.throws(() => db.saveFaq(row), status(409))
  const added = db.saveFaq({ ...row, q: '좋아하는 색상은?' })
  assert.ok(db.faqs('support').find((x) => x.id === added.id))
  assert.throws(() => db.saveFaq({ ...row, q: '짧' }), status(400))
  assert.throws(() => db.saveFaq({ ...row, tags: ['a,b'] }), status(400))
})
test('daily AI budget is atomic and resets by UTC day', (t) => {
  let now = 0
  const db = memory(t, () => now)
  db.reserve(1)
  assert.throws(() => db.reserve(1), status(429))
  now += 86400000
  db.reserve(1)
})
test('consistent live backup and restart preserve data without credential file', (t) => {
  const dir = temp(t),
    key = code()
  const file = join(dir, 'dapjang.sqlite')
  const db = openStore(file)
  const original = db.open(key, intake)
  db.reserve(1)
  const count = db.adminFaqs().length
  let out
  try {
    out = execFileSync(process.execPath, ['tools/backup.mjs'], {
      env: { DATA_DIR: dir, BACKUP_DIR: dir },
      stdio: 'pipe',
    })
      .toString()
      .trim()
      .split('완료 ')[1]
  } finally {
    db.close()
  }
  for (const path of [file, out]) {
    const reopened = openStore(path)
    assert.deepEqual(reopened.ticket(key), original)
    assert.throws(() => reopened.reserve(1), status(429))
    assert.equal(reopened.adminFaqs().length, count)
    reopened.close()
    assert.ok(!readFileSync(path).includes(key))
  }
})
