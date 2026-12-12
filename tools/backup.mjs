import { DatabaseSync, backup } from 'node:sqlite'
import { mkdirSync, chmodSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { secret } from '../lib/common.mjs'

const source = resolve(process.env.DATA_DIR || 'data', 'dapjang.sqlite')
if (!existsSync(source)) throw new Error('저장소가 없습니다. 먼저 서버를 시작하세요.')
const target = resolve(process.env.BACKUP_DIR || 'backups')
mkdirSync(target, { recursive: true, mode: 0o700 })
const out = resolve(
  target,
  'dapjang-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + secret(6) + '.sqlite',
)
process.umask(0o077)
const db = new DatabaseSync(source, { readOnly: true })
try {
  await backup(db, out)
  chmodSync(out, 0o600)
  const copy = new DatabaseSync(out)
  try {
    if (
      copy.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
      copy.prepare('PRAGMA foreign_key_check').all().length
    )
      throw new Error('무결성 검사 실패')
    console.log('백업 확인 완료', out)
  } finally {
    copy.close()
  }
} finally {
  db.close()
}
