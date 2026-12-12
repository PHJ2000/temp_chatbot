import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Copy, ThumbsUp, ThumbsDown, X } from 'lucide-react'
import { channels, labels, request } from '../api.js'

export function Logo({ name }) {
  return (
    <a className="logo" href="/">
      <img width="36" height="36" src="/letter.svg" alt="" />
      {name}
    </a>
  )
}
export function Channel({ bot, change }) {
  return (
    <label className="choice">
      <span className="sr">상담 채널</span>
      <select value={bot} onChange={(e) => change(e.target.value)}>
        {Object.entries(channels).map(([k, title]) => (
          <option key={k} value={k}>
            {title}
          </option>
        ))}
      </select>
      <ChevronDown size={16} aria-hidden="true" />
    </label>
  )
}
export function ErrorLine({ error }) {
  return error ? (
    <p role="alert" className="error">
      {error.message || error}
    </p>
  ) : null
}
export function State({ value }) {
  return <span className={'state ' + value}>{labels[value]}</span>
}
export function Sheet({ open, onClose, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const sheet = ref.current
    if (open && !sheet.open) sheet.showModal()
    if (!open && sheet.open) sheet.close()
    return () => {
      if (sheet.open) sheet.close()
    }
  }, [open])
  return (
    <dialog
      className="sheet"
      ref={ref}
      aria-label="상담과 문의함"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <button type="button" aria-label="상담창 닫기" className="icon dismiss" onClick={onClose}>
        <X />
      </button>
      {children}
    </dialog>
  )
}
export function CopyButton({ text, label = '복사' }) {
  const [status, set] = useState('')
  const input = useRef(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      set('복사했어요')
    } catch {
      set('직접 복사')
      setTimeout(() => input.current?.select(), 0)
    }
  }
  return (
    <>
      <button className="soft small" type="button" onClick={copy}>
        {status === '복사했어요' ? <Check size={16} /> : <Copy size={16} />}
        {status || label}
      </button>
      {status === '직접 복사' && (
        <textarea className="copybox" ref={input} readOnly aria-label="복사할 내용" value={text} />
      )}
    </>
  )
}
export function Feedback({ article }) {
  const [sent, set] = useState(false),
    [error, fail] = useState(null),
    [busy, wait] = useState(false)
  async function vote(useful) {
    wait(true)
    try {
      await request('/api/feedback', { body: { id: article.id, revision: article.revision, useful } })
      set(true)
      fail(null)
    } catch (e) {
      fail(e)
    } finally {
      wait(false)
    }
  }
  if (sent)
    return (
      <span role="status" className="hint">
        의견을 보내 주셔서 고맙습니다.
      </span>
    )
  return (
    <div className="feedback">
      <span>도움이 됐나요?</span>
      <button type="button" disabled={busy} onClick={() => vote(true)}>
        <ThumbsUp size={16} />네
      </button>
      <button type="button" disabled={busy} onClick={() => vote(false)}>
        <ThumbsDown size={16} />
        아니요
      </button>
      <ErrorLine error={error} />
    </div>
  )
}
