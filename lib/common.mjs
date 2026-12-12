import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const bots = ['support', 'dev']
export class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function ensure(ok, message = '입력한 내용을 확인해 주세요.', status = 400) {
  if (!ok) throw new Problem(status, message)
}
export function field(value, min, max, title) {
  ensure(typeof value === 'string' && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))
  const clean = value.replace(/\r\n?/g, '\n').trim().normalize('NFC')
  ensure(
    clean.length >= min && clean.length <= max,
    title + '은(는) ' + min + '~' + max + '자로 입력해 주세요.',
  )
  return clean
}
export function channel(bot) {
  ensure(bots.includes(bot), '지원하지 않는 상담 채널입니다.')
  return bot
}
export function id(value) {
  ensure(typeof value === 'string' && /^[A-Za-z0-9_-]{6,48}$/.test(value))
  return value
}
export function secret(bytes = 32) {
  return randomBytes(bytes).toString('base64url')
}
export function hash(value) {
  return createHash('sha256').update(value).digest('hex')
}
export function same(a, b) {
  return (
    typeof a === 'string' &&
    typeof b === 'string' &&
    a.length === 64 &&
    b.length === 64 &&
    timingSafeEqual(Buffer.from(a, 'ascii'), Buffer.from(b, 'ascii'))
  )
}

export function publicUrl(source) {
  const url = new URL(source)
  if (
    url.origin !== source ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
  )
    throw new Error('Use exact HTTPS origins without paths or trailing slashes. Loopback HTTP is allowed.')
  return url.origin
}

export function settings(env = process.env) {
  const host = env.HOST || '127.0.0.1'
  const port = Number(env.PORT || 4000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port.')
  const local = ['127.0.0.1', 'localhost'].includes(host)
  if (!local && !env.PUBLIC_ORIGIN) throw new Error('Set PUBLIC_ORIGIN behind a trusted HTTPS proxy.')
  const origin = publicUrl(env.PUBLIC_ORIGIN || 'http://' + host + ':' + port)
  if (!local && !origin.startsWith('https://')) throw new Error('Public service requires HTTPS.')
  const embeds = (env.EMBED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(publicUrl)
  const dir = resolve(env.DATA_DIR || 'data')
  let adminHash
  if (env.DAPJANG_ADMIN_KEY) {
    if (!/^[A-Za-z0-9._-]{32,160}$/.test(env.DAPJANG_ADMIN_KEY))
      throw new Error('Set a strong, random operator key.')
    adminHash = hash(env.DAPJANG_ADMIN_KEY)
  } else {
    try {
      adminHash = readFileSync(resolve(dir, 'operator.sha256'), 'utf8').trim()
      if (!/^[a-f0-9]{64}$/.test(adminHash)) throw new Error('Invalid operator hash.')
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  if (!adminHash && !local) throw new Error('Run npm run admin first.')
  const days = Number(env.RETENTION_DAYS || 30),
    dailyLimit = Number(env.AI_DAILY_LIMIT || 50)
  if (
    !Number.isInteger(days) ||
    days < 1 ||
    days > 365 ||
    !Number.isInteger(dailyLimit) ||
    dailyLimit < 1 ||
    dailyLimit > 10000
  )
    throw new Error('Invalid RETENTION_DAYS or AI_DAILY_LIMIT.')
  const aiKey = env.ENABLE_AI === 'true' ? env.OPENAI_API_KEY : undefined
  if (env.ENABLE_AI === 'true' && !aiKey) throw new Error('Set OPENAI_API_KEY to enable AI.')
  const site = field(env.SITE_NAME || '답장', 1, 24, '이름')
  ensure(!/[\n\t]/.test(site), '이름을 한 줄로 입력해 주세요.')
  return {
    host,
    port,
    origin,
    embeds,
    dir,
    adminHash,
    days,
    dailyLimit,
    aiKey,
    model: env.OPENAI_MODEL || 'gpt-6-luna',
    site,
  }
}
