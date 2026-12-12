import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Download, KeyRound, MessagesSquare, X } from 'lucide-react'
import { channels, privateCode, request, saveText } from '../api'
import Conversation from './Conversation'
import ChatWidget from './ChatWidget'
import { CopyButton, ErrorLine, Sheet } from './Shared'

function Inbox({ info, bot, tab, go, body, write, protect }) {
  const [title, setTitle] = useState('')
  const [consent, agree] = useState(false)
  const [key, setKey] = useState('')
  const [ticket, setTicket] = useState(null)
  const [busy, wait] = useState(false)
  const [error, fail] = useState(null)
  const [message, tell] = useState('')
  const [creating, setCreated] = useState(false)
  const draftKey = useRef('')
  const panel = useRef(null)
  useEffect(() => {
    protect(Boolean(ticket || title || body || key))
  }, [protect, ticket, title, body, key])
  useEffect(() => {
    if (ticket && creating) {
      const protect = (e) => {
        e.preventDefault()
        e.returnValue = true
      }
      window.addEventListener('beforeunload', protect)
      return () => window.removeEventListener('beforeunload', protect)
    }
  }, [ticket, creating])
  useEffect(() => {
    panel.current?.scrollTo(0, 0)
  }, [tab, ticket?.id])
  function reset() {
    setTicket(null)
    setKey('')
    setCreated(false)
    fail(null)
    tell('')
  }
  async function show(e, create) {
    e.preventDefault()
    if (busy) return
    wait(true)
    fail(null)
    tell('')
    if (create && !draftKey.current) draftKey.current = privateCode()
    const code = create ? draftKey.current : key.trim()
    try {
      const data = await request('/api/ticket', {
        token: 'Ticket ' + code,
        body: create ? { subject: title, message: body, consent, bot } : undefined,
      })
      setTicket(data)
      setKey(code)
      setCreated(create)
      if (create) {
        setTitle('')
        write('')
        agree(false)
        draftKey.current = ''
      }
      go('lookup')
    } catch (e) {
      fail(e)
    } finally {
      wait(false)
    }
  }
  const onNew = tab === 'new'
  return (
    <div className="inbox scroll" ref={panel}>
      {!info.inbox && !ticket && onNew ? (
        <div className="notice">
          이 센터의 문의 접수는 아직 열리지 않았습니다. 도움말이나 채팅을 이용해 주세요.
        </div>
      ) : ticket ? (
        <>
          <div className="receipt">
            <div className="line">
              <KeyRound size={18} />
              <strong>{creating ? '접수 완료 · 코드를 보관하세요' : '비공개 조회 코드'}</strong>
            </div>
            <p>
              이 코드로 답변을 확인합니다. 복구할 수 없으며 다른 사람과 공유하면 문의 내용이 노출됩니다.
            </p>
            <code>{key}</code>
            <div className="line">
              <CopyButton text={key} label="코드 복사" />
              <button
                type="button"
                className="soft small"
                onClick={() => {
                  saveText(
                    '답장-조회코드.txt',
                    info.name +
                      ' 문의 조회 코드\n' +
                      key +
                      '\n' +
                      location.origin +
                      '/\n내 문의 → 답변 조회\n다른 사람과 공유하지 마세요.',
                  )
                  setCreated(false)
                }}
              >
                <Download size={16} />
                파일 저장
              </button>
            </div>
            {creating && (
              <button className="quiet" onClick={() => setCreated(false)} type="button">
                코드를 따로 보관했어요
              </button>
            )}
          </div>
          <Conversation
            ticket={ticket}
            token={'Ticket ' + key}
            change={setTicket}
            remove={() => {
              reset()
              go('lookup')
              tell('문의를 삭제했습니다.')
            }}
          />
          <button
            type="button"
            className="soft full"
            onClick={() => {
              if (creating && !window.confirm('코드를 보관하셨나요? 닫으면 복구할 수 없습니다.')) return
              reset()
              go(tab)
            }}
          >
            <ArrowLeft size={16} />
            조회 닫고 {onNew ? '새 문의 쓰기' : '다른 문의 확인'}
          </button>
        </>
      ) : onNew ? (
        <form className="form" onSubmit={(e) => show(e, true)}>
          <div>
            <h3>담당자에게 문의하기</h3>
            <p className="hint">
              {channels[bot]} · 작성한 내용만 전달합니다. 답변은 조회 코드로 이곳에서 확인해 주세요.
            </p>
          </div>
          <label>
            제목
            <input
              value={title}
              required
              minLength={2}
              maxLength={90}
              placeholder="어떤 도움이 필요하세요?"
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            문의 내용
            <textarea
              value={body}
              required
              minLength={3}
              maxLength={2500}
              rows={6}
              placeholder="연락처, 계정 비밀번호, 주문번호는 쓰지 마세요."
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <small className="count">{body.length.toLocaleString()} / 2,500</small>
          <label className="check">
            <input type="checkbox" required checked={consent} onChange={(e) => agree(e.target.checked)} />
            <span>
              답변을 위해 제목과 대화 내용을 마지막 활동 후 {info.retention}일간 서버에 저장하는 데
              동의합니다. 조회 화면에서 먼저 삭제할 수 있습니다.
            </span>
          </label>
          <button
            className="fill"
            disabled={busy || !consent || title.trim().length < 2 || body.trim().length < 3}
          >
            {busy ? '접수 중…' : '문의 접수하기'}
          </button>
        </form>
      ) : (
        <form className="form" onSubmit={(e) => show(e, false)}>
          <div>
            <h3>내 문의 확인하기</h3>
            <p className="hint">
              접수할 때 받은 조회 코드로 답변을 확인하세요. 이메일이나 전화번호는 필요하지 않습니다.
            </p>
          </div>
          <label>
            조회 코드
            <input
              value={key}
              required
              maxLength={60}
              autoComplete="off"
              spellCheck="false"
              placeholder="DJ-로 시작하는 코드"
              onChange={(e) => setKey(e.target.value)}
            />
          </label>
          <button className="fill" disabled={busy || !key.trim()}>
            {busy ? '확인 중…' : '답변 확인하기'}
          </button>
          <p className="hint">
            조회 코드를 잃어버렸다면 새 문의를 작성해 주세요. 보관 기간은 마지막 활동일로부터{' '}
            {info.retention}일입니다.
          </p>
        </form>
      )}
      <ErrorLine error={error} />
      {message && (
        <p className="hint" role="status">
          {message}
        </p>
      )}
    </div>
  )
}

export default function FloatingChatLauncher({ info, bot, items, tab, go, protect, embedded = false }) {
  const [draft, write] = useState('')
  const inline = location.pathname === '/widget'
  const current = tab || 'chat'
  function close() {
    if (embedded) window.parent.postMessage('dapjang:close', '*')
    else go(null)
  }
  useEffect(() => {
    if (!embedded) return
    const escape = (e) => {
      if (e.key === 'Escape') window.parent.postMessage('dapjang:close', '*')
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [embedded])
  const body = (
    <div className="desk">
      <header className="deskhead">
        <img width="30" height="30" src="/letter.svg" alt="" />
        <h2>{info.name} 상담</h2>
        {embedded && (
          <button type="button" className="icon" aria-label="상담창 닫기" onClick={close}>
            <X />
          </button>
        )}
      </header>
      <nav className="rail" aria-label="상담 메뉴">
        {Object.entries({ chat: '빠른 질문', new: '문의 쓰기', lookup: '답변 조회' }).map(
          ([key, title]) => (
            <button key={key} type="button" aria-pressed={current === key} onClick={() => go(key)}>
              {title}
            </button>
          ),
        )}
      </nav>
      <div className="pane" hidden={current !== 'chat'}>
        <ChatWidget
          items={items}
          info={info}
          bot={bot}
          compose={(text) => {
            if (!draft || draft === text || window.confirm('작성 중인 문의 내용을 이 질문으로 바꿀까요?')) {
              write(text)
              go('new')
            }
          }}
        />
      </div>
      <div className="pane" hidden={current === 'chat'}>
        <Inbox info={info} bot={bot} tab={current} go={go} body={draft} write={write} protect={protect} />
      </div>
    </div>
  )
  if (inline) return body
  return (
    <>
      <button type="button" className="launch" aria-expanded={!!tab} onClick={() => go('chat')}>
        <MessagesSquare size={22} />
        채팅 상담
      </button>
      <Sheet open={!!tab} onClose={close}>
        {body}
      </Sheet>
    </>
  )
}
