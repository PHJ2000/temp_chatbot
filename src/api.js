export const channels = { support: '쇼핑 고객센터', dev: '개발 가이드' }
export const labels = { open: '답변 대기', answered: '답변 도착', closed: '종료' }
export const date = (time) =>
  new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(time)
export const privateCode = () =>
  'DJ-' +
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
export async function request(path, { body, method, token, signal, stream = false } = {}) {
  let res
  try {
    res = await fetch(path, {
      method: method || (body ? 'POST' : 'GET'),
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      redirect: 'error',
      credentials: 'omit',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(40000)]) : AbortSignal.timeout(15000),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('연결이 불안정합니다. 입력한 내용을 확인하고 다시 시도해 주세요.', { cause: error })
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    const error = new Error(data?.error || '요청을 완료하지 못했습니다. 다시 시도해 주세요.')
    error.status = res.status
    throw error
  }
  if (stream) return res
  if (res.status === 204) return null
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw new Error('서버 주소를 확인해 주세요.')
  return res.json()
}
export function saveText(name, content) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(new Blob(['\ufeff' + content], { type: 'text/plain;charset=utf-8' }))
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}
