import { useState, useRef, useEffect } from 'react'
import { SendHorizontal, Square, RotateCcw, MessagesSquare, ArrowUpRight, Sparkles } from 'lucide-react'
import { channels, request } from '../api.js'
import { Feedback } from './Shared.jsx'

export default function ChatWidget({
  bot = 'support',
  items = [],
  info = {},
  compose,
  apiUrl = '/api/chat',
  streamApiUrl = '/api/chat/stream',
  useStreaming = true,
}) {
  const [turns, setTurns] = useState([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [aiInput, setAI] = useState('')
  const controller = useRef(null)
  const list = useRef(null)
  const input = useRef(null)

  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    const panel = list.current
    if (panel) panel.scrollTop = panel.scrollHeight
  }, [turns, aiInput])
  function cancel() {
    controller.current?.abort()
    controller.current = null
    setBusy(false)
  }
  function stop() {
    cancel()
    setTurns((rows) =>
      rows.map((t) => (t.pending ? { ...t, pending: false, issue: '답변 받기를 멈췄습니다.' } : t)),
    )
  }
  async function send(text, ai = false) {
    const message = text.trim()
    if (!message || busy || controller.current) return
    const current = new AbortController()
    controller.current = current
    const key = crypto.randomUUID()
    function update(patch) {
      if (current.signal.aborted) return
      setTurns((prior) => prior.map((row) => (row.key === key ? { ...row, ...patch } : row)))
    }
    setAI('')
    if (message === draft.trim()) setDraft('')
    setTurns((prior) => [...prior.slice(-39), { key, message, pending: true, reply: '' }])
    setBusy(true)
    try {
      const body = { bot, message, ...(ai ? { ai: true, consent: true } : {}) }
      if (!useStreaming) {
        const data = await request(apiUrl, { body, signal: current.signal })
        update({ ...data, pending: false })
        return
      }
      const response = await request(streamApiUrl, { body, stream: true, signal: current.signal })
      if (!response.body || !response.headers.get('content-type')?.startsWith('text/plain'))
        throw new Error('서버 주소를 확인해 주세요.')
      const headers = response.headers
      const metadata = {
        source: headers.get('x-answer-source'),
        faq: headers.get('x-article'),
        revision: Number(headers.get('x-revision')),
        related: (headers.get('x-related') || '').split(',').filter(Boolean),
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let reply = ''
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          reply += value
          update({ reply, ...metadata })
        }
      } catch {
        throw new Error('답변이 중단되었습니다. 아래 내용은 일부만 도착했습니다.')
      }
      if (!reply) throw new Error('답변이 비어 있습니다.')
      update({ reply, pending: false, ...metadata })
    } catch (error) {
      update({ issue: error.message, pending: false })
    } finally {
      if (controller.current === current) {
        controller.current = null
        setBusy(false)
        if (document.activeElement === document.body) input.current?.focus()
      }
    }
  }

  return (
    <section className="chat" aria-label="도움말 채팅">
      <div className="subhead">
        <span>
          <i className="light" />
          {channels[bot]}
        </span>
        <button
          type="button"
          className="quiet"
          disabled={!turns.length}
          onClick={() => {
            cancel()
            setTurns([])
            setAI('')
          }}
        >
          <RotateCcw size={15} />
          대화 지우기
        </button>
      </div>
      <div className="thread" ref={list} role="log" aria-label="대화 내용" aria-busy={busy}>
        <div className="by">
          <img src="/letter.svg" width="22" height="22" alt="" />
          {info.name} 도우미
        </div>
        <p className="bubble">
          어떤 점이 궁금하세요?
          <br />한 번에 한 가지씩 도움말에서 찾아드려요.
        </p>
        {!turns.length && (
          <div className="suggestions">
            {items.slice(0, 3).map((item) => (
              <button type="button" key={item.id} onClick={() => send(item.q)}>
                {item.q}
                <ArrowUpRight size={16} />
              </button>
            ))}
          </div>
        )}
        {turns.map((t) => {
          const related = t.related?.map((id) => items.find((item) => item.id === id)).filter(Boolean) || []
          const article = items.find((item) => item.id === t.faq)
          const unresolved = ['guide', 'suggest'].includes(t.source)
          return (
            <div key={t.key} className="turn">
              <p className="bubble mine">
                <span className="sr">내 질문 </span>
                {t.message}
              </p>
              <div className="by">
                {t.source === 'ai' ? <Sparkles size={16} /> : <MessagesSquare size={16} />}
                {t.source === 'ai'
                  ? 'AI 답변 · 정확성을 확인해 주세요'
                  : t.source === 'faq'
                    ? '도움말 답변'
                    : info.name + ' 도우미'}
              </div>
              {(t.reply || t.pending) && <p className="bubble">{t.reply || '답변을 준비하고 있어요…'}</p>}
              {t.issue ? (
                <div className="suggestions">
                  <p role="alert" className="error">
                    {t.issue}
                  </p>
                  <button disabled={busy} type="button" onClick={() => send(t.message)}>
                    도움말에서 다시 찾기
                  </button>
                </div>
              ) : null}
              {article && !t.pending && (
                <>
                  {' '}
                  <p className="cite">출처 · {article.q}</p>
                  <Feedback article={{ id: t.faq, revision: t.revision }} />
                </>
              )}
              {unresolved && !t.pending && !t.issue && (
                <div className="suggestions">
                  {related.map((item) => (
                    <button type="button" disabled={busy} key={item.id} onClick={() => send(item.q)}>
                      {item.q}
                      <ArrowUpRight size={15} />
                    </button>
                  ))}
                  {info.inbox && (
                    <button type="button" onClick={() => compose(t.message)}>
                      이 질문으로 문의 쓰기
                    </button>
                  )}
                  {info.ai && (
                    <button type="button" disabled={busy} onClick={() => setAI(t.message)}>
                      <Sparkles size={15} />
                      AI에 물어보기
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {aiInput && (
        <div className="permission">
          <strong>이 질문만 OpenAI에 보낼까요?</strong>
          <p>{aiInput}</p>
          <small>
            질문과 관련 공개 도움말을 보냅니다. 개인정보를 빼 주세요. 이전 대화는 전송하지 않습니다.
          </small>
          <div className="line">
            <button type="button" className="soft small" onClick={() => setAI('')}>
              취소
            </button>
            <button type="button" className="fill small" onClick={() => send(aiInput, true)}>
              동의하고 보내기
            </button>
          </div>
        </div>
      )}
      <form
        className="compose"
        onSubmit={(e) => {
          e.preventDefault()
          send(draft)
        }}
      >
        <div className="textline">
          <textarea
            ref={input}
            rows={2}
            maxLength={800}
            aria-label="질문 입력"
            placeholder="궁금한 내용을 입력하세요"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send(draft)
              }
            }}
          />
          {busy ? (
            <button type="button" aria-label="응답 중단" className="send" onClick={stop}>
              <Square size={17} />
            </button>
          ) : (
            <button disabled={!draft.trim()} aria-label="질문 보내기" className="send">
              <SendHorizontal size={20} />
            </button>
          )}
        </div>
        <p className="hint">일반 대화는 저장되지 않아요. 개인정보는 적지 마세요.</p>
      </form>
    </section>
  )
}
