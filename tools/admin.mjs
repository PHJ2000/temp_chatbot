import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { secret, hash } from '../lib/common.mjs'

const dir = resolve(process.env.DATA_DIR || 'data')
if (process.env.DAPJANG_ADMIN_KEY)
  throw new Error('환경 변수로 운영 키를 관리 중입니다. DAPJANG_ADMIN_KEY를 변경하세요.')
mkdirSync(dir, { recursive: true, mode: 0o700 })
const key = secret()
try {
  writeFileSync(resolve(dir, 'operator.sha256'), hash(key) + '\n', { mode: 0o600, flag: 'wx' })
  console.log('운영 키를 저장하고 서버를 재시작하세요. 이 키는 다시 표시되지 않습니다.\n' + key)
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.error('운영 키가 이미 있습니다. 교체 절차는 README를 확인하세요.')
  process.exitCode = 1
}
