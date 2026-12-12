import { useState } from 'react'
import { CheckCircle2, RefreshCw, Trash2 } from 'lucide-react'
import { channels, date, request } from '../api'
import { ErrorLine, State } from './Shared'

export default function Conversation({ ticket, token, operator = false, change, remove }) {
  const [message, write] = useState('')
  const [intent, confirm] = useState('')
  const [busy, wait] = useState(false)
  const [error, fail] = useState(null)
  const endpoint = operator ? '/api/admin/ticket/' + ticket.id : '/api/ticket'
  async function act(action) {
    if (busy) return
    wait(true)
    fail(null)
    try {
      if (action === 'delete') {
        await request(endpoint, {
          token,
          method: 'DELETE',
          body: { revision: ticket.revision, confirm: true },
        })
        remove()
      } else {
        const next = await request(endpoint, {
          token,
          method: action === 'read' ? 'GET' : 'PATCH',
          body: action === 'read' ? undefined : { revision: ticket.revision, action, message },
        })
        if (action !== 'read') write('')
        change(next)
      }
      confirm('')
    } catch (e) {
      fail(e)
      confirm('')
    } finally {
      wait(false)
    }
  }
  return (
    <article className="conversation">
      <div className="row">
        <div className="line">
          <State value={ticket.status} />
          <span className="hint">{channels[ticket.bot]}</span>
        </div>
        <button type="button" className="quiet" disabled={busy} onClick={() => act('read')}>
          <RefreshCw size={15} />
          새로고침
        </button>
      </div>
      <h3>{ticket.subject}</h3>
      {ticket.notes.map((n) => (
        <section className="message" key={n.revision}>
          <div className="row">
            <strong>{n.author === 'customer' ? '고객' : '상담원'}</strong>
            <time>{date(n.created)}</time>
          </div>
          <p className={n.author === (operator ? 'operator' : 'customer') ? 'mine' : ''}>{n.text}</p>
        </section>
      ))}
      <ErrorLine error={error} />
      {ticket.status !== 'closed' ? (
        <form
          className="form tight"
          onSubmit={(e) => {
            e.preventDefault()
            act('reply')
          }}
        >
          <label>
            {operator ? '상담원 답변' : '추가 문의'}
            <textarea
              rows={4}
              maxLength={2500}
              required
              value={message}
              placeholder="민감한 정보는 빼고 작성해 주세요."
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <button className="fill" disabled={busy || !message.trim()}>
            {operator ? '답변 등록' : '추가 문의 보내기'}
          </button>
        </form>
      ) : (
        <p className="hint" role="status">
          종료된 문의입니다. 다른 질문이 있으면 새 문의를 남겨 주세요.
        </p>
      )}
      <p className="hint">자동 삭제 예정 · {date(ticket.expires)}</p>
      {intent ? (
        <div className="notice" role="group" aria-label="작업 확인">
          <p>
            {intent === 'delete'
              ? '답변을 포함해 이 문의를 삭제합니다. 복구할 수 없습니다.'
              : '종료하면 더 이상 답변을 주고받을 수 없습니다.'}
          </p>
          <div className="line">
            <button className="soft small" type="button" onClick={() => confirm('')}>
              취소
            </button>
            <button className="danger small" disabled={busy} type="button" onClick={() => act(intent)}>
              {intent === 'delete' ? '영구 삭제' : '종료 확인'}
            </button>
          </div>
        </div>
      ) : (
        <div className="row">
          {ticket.status !== 'closed' && (
            <button className="quiet" type="button" disabled={busy} onClick={() => confirm('close')}>
              <CheckCircle2 size={16} />
              문의 종료
            </button>
          )}
          {!operator && (
            <button className="quiet warn" disabled={busy} type="button" onClick={() => confirm('delete')}>
              <Trash2 size={16} />
              문의 삭제
            </button>
          )}
        </div>
      )}
    </article>
  )
}
