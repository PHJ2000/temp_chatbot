import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { bots, channel, ensure, field, hash, id, secret } from './common.mjs'

const perDay = 86400000
const missing = '조회 코드를 확인해 주세요. 삭제됐거나 보관 기간이 지난 문의는 열 수 없습니다.'
const conflict = '그동안 내용이 바뀌었습니다. 새로고침 후 다시 시도해 주세요.'

function cleanFaq(data) {
  const bot = channel(data.bot)
  const category = field(data.category, 1, 20, '주제')
  ensure(category !== '전체', '주제에는 전체 대신 구체적인 이름을 입력해 주세요.')
  const q = field(data.q, 3, 110, '제목')
  const a = field(data.a, 3, 2400, '답변')
  ensure(!/[\n\t]/.test(q + category), '제목과 주제는 한 줄로 입력해 주세요.')
  ensure(Array.isArray(data.tags) && data.tags.length <= 18, '검색어는 18개까지 넣을 수 있습니다.')
  const tags = [...new Set(data.tags.map((t) => field(t, 1, 36, '검색어')))]
  ensure(
    tags.every((t) => !/[\n,\t]/.test(t)),
    '검색어에서 쉼표와 줄바꿈을 빼 주세요.',
  )
  ensure(typeof data.published === 'boolean')
  return [bot, category, q, a, JSON.stringify(tags), Number(data.published)]
}

function codeHash(code) {
  ensure(typeof code === 'string' && /^DJ-[A-Za-z0-9_-]{32}$/.test(code), missing, 404)
  return hash(code)
}
function version(row, expected) {
  ensure(Number.isSafeInteger(expected) && row.revision === expected, conflict, 409)
}

export function openStore(file, days = 30, clock = Date.now) {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout=3500;
    PRAGMA foreign_keys=ON;
    PRAGMA journal_mode=WAL;
    PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS faqs(
      id TEXT PRIMARY KEY, bot TEXT NOT NULL, category TEXT NOT NULL, q TEXT NOT NULL, a TEXT NOT NULL,
      tags TEXT NOT NULL, published INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
      updated INTEGER NOT NULL, good INTEGER NOT NULL DEFAULT 0, bad INTEGER NOT NULL DEFAULT 0,
      UNIQUE(bot,q)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tickets(
      id TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE, bot TEXT NOT NULL, subject TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('open','answered','closed')), revision INTEGER NOT NULL,
      created INTEGER NOT NULL, updated INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ticket_order ON tickets(updated DESC);
    CREATE TABLE IF NOT EXISTS notes(
      ticket TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE, revision INTEGER NOT NULL,
      author TEXT NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(ticket,revision)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS limits(day INTEGER PRIMARY KEY, used INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS flags(key TEXT PRIMARY KEY) STRICT;`)

  const get = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const transact = (fn) => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  const article = (row) => ({ ...row, tags: JSON.parse(row.tags), published: !!row.published })
  const getFaq = (key) => get('SELECT * FROM faqs WHERE id=?', key)
  function persistFaq(data, key) {
    const fields = cleanFaq(data)
    if (key) {
      const row = getFaq(id(key))
      ensure(row, '도움말을 찾지 못했습니다.', 404)
      version(row, data.revision)
    }
    ensure(
      !get('SELECT id FROM faqs WHERE bot=? AND q=? AND id<>?', fields[0], fields[2], key || ''),
      '이 채널에 같은 제목이 이미 있습니다.',
      409,
    )
    if (!key) {
      key = secret(10)
      run(
        'INSERT INTO faqs(id,bot,category,q,a,tags,published,updated) VALUES(?,?,?,?,?,?,?,?)',
        key,
        ...fields,
        clock(),
      )
    } else {
      run(
        `UPDATE faqs SET bot=?,category=?,q=?,a=?,tags=?,published=?,revision=revision+1,
        good=0,bad=0,updated=? WHERE id=?`,
        ...fields,
        clock(),
        key,
      )
    }
    return article(getFaq(key))
  }
  transact(() => {
    if (!get("SELECT 1 FROM flags WHERE key='seed1'")) {
      for (const bot of bots) {
        const items = JSON.parse(
          readFileSync(new URL('../configs/faq_' + bot + '.json', import.meta.url), 'utf8'),
        )
        for (const row of items) persistFaq({ ...row, bot, published: true })
      }
      run("INSERT INTO flags VALUES('seed1')")
    }
  })
  function prune() {
    run('DELETE FROM tickets WHERE updated<=?', clock() - days * perDay)
    run('DELETE FROM limits WHERE day<?', Math.floor(clock() / perDay) - 1)
  }
  prune()
  const columns = 'id,bot,subject,status,revision,created,updated'
  const ticketBy = (key, admin = false) => {
    const value = admin ? id(key) : codeHash(key)
    const row = get(
      'SELECT ' + columns + ' FROM tickets WHERE ' + (admin ? 'id' : 'digest') + '=? AND updated>?',
      value,
      clock() - days * perDay,
    )
    ensure(row, missing, 404)
    const notes = all(
      'SELECT revision,author,text,created FROM notes WHERE ticket=? ORDER BY revision',
      row.id,
    )
    return { ...row, notes, expires: row.updated + days * perDay }
  }
  return {
    close: () => db.close(),
    prune,
    faqs(bot) {
      return all(
        'SELECT id,bot,category,q,a,tags,published,revision,updated FROM faqs WHERE published=1 AND bot=? ORDER BY rowid LIMIT 500',
        channel(bot),
      ).map(article)
    },
    adminFaqs: () => all('SELECT * FROM faqs ORDER BY rowid').map(article),
    saveFaq(data, key) {
      return transact(() => {
        if (!key)
          ensure(
            get('SELECT count(*) AS n FROM faqs').n < 500,
            '도움말은 500개까지 등록할 수 있습니다.',
            409,
          )
        return persistFaq(data, key)
      })
    },
    feedback(key, revision, useful) {
      ensure(typeof useful === 'boolean' && Number.isSafeInteger(revision))
      const col = useful ? 'good' : 'bad'
      const result = run(
        'UPDATE faqs SET ' + col + '=' + col + '+1 WHERE id=? AND published=1 AND revision=?',
        id(key),
        revision,
      )
      ensure(result.changes === 1, '도움말이 바뀌었습니다. 새로고침 후 다시 시도해 주세요.', 409)
    },
    reserve(limit) {
      const result = run(
        `INSERT INTO limits(day,used) VALUES(?,1)
        ON CONFLICT(day) DO UPDATE SET used=used+1 WHERE used<?`,
        Math.floor(clock() / perDay),
        limit,
      )
      ensure(
        result.changes === 1,
        '오늘의 AI 한도를 모두 사용했습니다. 도움말이나 문의함을 이용해 주세요.',
        429,
      )
    },
    open(code, data) {
      const digest = codeHash(code)
      ensure(data.consent === true, '문의 저장에 동의해 주세요.')
      const bot = channel(data.bot)
      const subject = field(data.subject, 2, 90, '제목')
      ensure(!/[\t\n]/.test(subject), '제목을 한 줄로 적어 주세요.')
      const body = field(data.message, 3, 2500, '문의')
      return transact(() => {
        // Same code and initial payload make a network retry safe.
        if (get('SELECT id FROM tickets WHERE digest=?', digest)) {
          const existing = ticketBy(code)
          ensure(
            existing.bot === bot && existing.subject === subject && existing.notes[0].text === body,
            conflict,
            409,
          )
          return existing
        }
        ensure(
          get('SELECT count(*) AS n FROM tickets').n < 10000,
          '문의함이 가득 찼습니다. 잠시 뒤 다시 시도해 주세요.',
          503,
        )
        const key = secret(12),
          now = clock()
        run("INSERT INTO tickets VALUES(?,?,?,?,'open',1,?,?)", key, digest, bot, subject, now, now)
        run("INSERT INTO notes VALUES(?,1,'customer',?,?)", key, body, now)
        return ticketBy(code)
      })
    },
    ticket: ticketBy,
    change(key, data, admin = false) {
      return transact(() => {
        const row = ticketBy(key, admin)
        version(row, data.revision)
        ensure(row.status !== 'closed', '이미 종료된 문의입니다.', 409)
        const now = clock(),
          revision = row.revision + 1
        let next
        if (data.action === 'close') next = 'closed'
        else {
          ensure(data.action === 'reply')
          ensure(row.notes.length < 100, '문의 하나에 메시지 100개까지 보관할 수 있습니다.', 409)
          const body = field(data.message, 1, 2500, '메시지')
          run(
            'INSERT INTO notes VALUES(?,?,?,?,?)',
            row.id,
            revision,
            admin ? 'operator' : 'customer',
            body,
            now,
          )
          next = admin ? 'answered' : 'open'
        }
        run('UPDATE tickets SET status=?,updated=?,revision=? WHERE id=?', next, now, revision, row.id)
        return ticketBy(key, admin)
      })
    },
    remove(code, revision) {
      transact(() => {
        const row = ticketBy(code)
        version(row, revision)
        run('DELETE FROM tickets WHERE id=?', row.id)
      })
    },
    inbox({ status = 'all', bot = 'all', q = '', page = '1' }) {
      ensure(['all', 'open', 'answered', 'closed'].includes(status))
      ensure(bot === 'all' || bots.includes(bot))
      ensure(typeof page === 'string' && /^[1-9]\d{0,3}$/.test(page))
      const query = field(q, 0, 90, '검색어')
      const args = [clock() - days * perDay, bot, bot, query, query]
      const sql = ` FROM tickets WHERE updated>? AND (?='all' OR bot=?)
        AND (instr(lower(subject),lower(?))>0 OR instr(id,?)>0)`
      const counts = { all: 0, open: 0, answered: 0, closed: 0 }
      for (const { status, n } of all('SELECT status,count(*) AS n' + sql + ' GROUP BY status', ...args)) {
        counts[status] = n
        counts.all += n
      }
      const entries = all(
        'SELECT ' +
          columns +
          sql +
          ` AND (?='all' OR status=?)
        ORDER BY updated DESC,id DESC LIMIT 25 OFFSET ?`,
        ...args,
        status,
        status,
        (Number(page) - 1) * 25,
      )
      return { counts, entries, page: Number(page), pages: Math.ceil(counts[status] / 25) }
    },
  }
}
