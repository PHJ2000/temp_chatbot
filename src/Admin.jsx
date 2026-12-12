import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Code2,
  Inbox,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react'
import { channels, date, labels, request } from './api'
import { CopyButton, ErrorLine, Logo, State } from './components/Shared'
import Conversation from './components/Conversation'
import { ranked } from './search'

function OperatorLogin({ info, enter }) {
  const [key, write] = useState('')
  const [error, fail] = useState(null)
  const [pending, busy] = useState(false)
  async function login(e) {
    e.preventDefault()
    busy(true)
    try {
      const token = 'Bearer ' + key.trim()
      await request('/api/admin/inbox', { token })
      enter(token)
    } catch (e) {
      fail(e)
    } finally {
      busy(false)
    }
  }
  return (
    <main className="sign">
      <form className="form login" onSubmit={login}>
        <Logo name={info.name} />
        <div>
          <h1>운영자 로그인</h1>
          <p>고객에게 답변하고 공개 도움말을 관리합니다.</p>
        </div>
        {info.inbox ? (
          <>
            <label>
              운영 키
              <input
                type="password"
                value={key}
                required
                onChange={(e) => write(e.target.value)}
                autoComplete="off"
                placeholder="발급받은 키를 입력하세요"
              />
            </label>
            <button className="fill" disabled={pending || !key.trim()}>
              <KeyRound size={17} />
              운영 화면 열기
            </button>
            <p className="hint">
              키는 현재 탭의 메모리에만 유지됩니다. 새로고침하거나 30분간 활동이 없으면 다시 로그인해야
              합니다.
            </p>
          </>
        ) : (
          <p className="notice">
            서버에서 <code>npm run admin</code>을 실행한 뒤 서버를 재시작해 주세요.
          </p>
        )}
        <ErrorLine error={error} />
        <a className="quiet" href="/">
          <ArrowLeft size={16} />
          도움센터로
        </a>
      </form>
    </main>
  )
}

function InboxList({ token }) {
  const [filters, filter] = useState({ bot: 'all', status: 'open', q: '', page: 1 })
  const [query, write] = useState('')
  const [page, set] = useState(null)
  const [current, select] = useState(null)
  const [reload, tick] = useState(0)
  const [error, fail] = useState(null)
  const [opening, busy] = useState(false)
  const refresh = useCallback(() => tick((n) => n + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    request('/api/admin/inbox?' + new URLSearchParams(filters), { token, signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) {
          set(result)
          fail(null)
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e)
      })
    return () => controller.abort()
  }, [filters, reload, token])
  async function view(id) {
    busy(true)
    try {
      select(await request('/api/admin/ticket/' + id, { token }))
      fail(null)
    } catch (e) {
      fail(e)
    } finally {
      busy(false)
    }
  }
  function change(patch) {
    filter({ ...filters, page: 1, ...patch })
    set(null)
  }
  if (current)
    return (
      <section className="narrow">
        <button
          className="quiet"
          onClick={() => {
            select(null)
            refresh()
          }}
        >
          <ArrowLeft size={17} />
          목록으로
        </button>
        <Conversation
          key={current.id}
          operator
          ticket={current}
          token={token}
          change={(next) => {
            select(next)
            refresh()
          }}
        />
      </section>
    )
  return (
    <>
      <div className="row">
        <h2>문의함</h2>
        <button className="soft small" onClick={refresh}>
          <RefreshCw size={15} />
          새로고침
        </button>
      </div>
      <div className="filters admin-filter">
        {Object.entries({ ...labels, all: '전체' }).map(([value, label]) => (
          <button
            key={value}
            onClick={() => change({ status: value })}
            aria-pressed={filters.status === value}
          >
            {label} {page?.counts[value]}
          </button>
        ))}
      </div>
      <form
        className="searchrow"
        onSubmit={(e) => {
          e.preventDefault()
          change({ q: query.trim() })
        }}
      >
        <select
          aria-label="문의 채널"
          value={filters.bot}
          onChange={(e) => change({ bot: e.target.value })}
        >
          <option value="all">모든 채널</option>
          <option value="support">{channels.support}</option>
          <option value="dev">{channels.dev}</option>
        </select>
        <input
          placeholder="문의 제목으로 검색"
          aria-label="문의 제목"
          value={query}
          maxLength={90}
          onChange={(e) => write(e.target.value)}
        />
        <button className="fill" aria-label="문의 검색">
          <Search size={17} />
        </button>
      </form>
      <ErrorLine error={error} />
      {page?.entries.map((item) => (
        <button className="listing" disabled={opening} key={item.id} onClick={() => view(item.id)}>
          <State value={item.status} />
          <span className="expand">
            <strong>{item.subject}</strong>
            <small>
              {channels[item.bot]} · {date(item.updated)}
            </small>
          </span>
          <ChevronRight size={19} />
        </button>
      ))}
      {!page?.entries.length && (
        <div className="empty">
          <Inbox size={35} />
          <h3>{page ? '조건에 맞는 문의가 없습니다' : '문의를 확인하고 있습니다'}</h3>
        </div>
      )}
      {page && (page.page > 1 || page.pages > 1) && (
        <div className="pager">
          <button
            className="icon"
            disabled={page.page <= 1}
            aria-label="이전 페이지"
            onClick={() => change({ page: page.page - 1 })}
          >
            <ChevronLeft />
          </button>
          {page.page} / {page.pages}
          <button
            className="icon"
            disabled={page.page >= page.pages}
            aria-label="다음 페이지"
            onClick={() => change({ page: page.page + 1 })}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </>
  )
}

function Edit({ initial, token, finish }) {
  const [form, set] = useState({ ...initial, tags: initial.tags.join(', ') })
  const [error, fail] = useState(null)
  const [saving, busy] = useState(false)
  const change = (key) => (e) => set({ ...form, [key]: e.target.value })
  async function save(e) {
    e.preventDefault()
    busy(true)
    try {
      const body = {
        ...form,
        tags: form.tags
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }
      const result = await request('/api/admin/faqs' + (initial.id ? '/' + initial.id : ''), {
        token,
        method: initial.id ? 'PUT' : 'POST',
        body,
      })
      finish(result)
    } catch (e) {
      fail(e)
    } finally {
      busy(false)
    }
  }
  return (
    <form className="form narrow" onSubmit={save}>
      <h2>{initial.id ? '도움말 수정' : '도움말 작성'}</h2>
      <div className="pair">
        <label>
          채널
          <select value={form.bot} onChange={change('bot')}>
            {Object.entries(channels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          주제
          <input value={form.category} required maxLength={20} onChange={change('category')} />
        </label>
      </div>
      <label>
        질문
        <input value={form.q} required minLength={3} maxLength={110} onChange={change('q')} />
      </label>
      <label>
        답변
        <textarea value={form.a} required minLength={3} maxLength={2400} rows={7} onChange={change('a')} />
      </label>
      <label>
        검색어
        <input value={form.tags} placeholder="쉼표로 구분, 18개까지" onChange={change('tags')} />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={form.published}
          onChange={(e) => set({ ...form, published: e.target.checked })}
        />
        도움센터와 채팅에 공개
      </label>
      <p className="hint">
        저장하면 이 글의 도움 평가가 초기화됩니다. 개인 정보가 포함되지 않았는지 확인해 주세요.
      </p>
      <ErrorLine error={error} />
      <div className="line">
        <button className="soft" type="button" disabled={saving} onClick={() => finish(null)}>
          취소
        </button>
        <button className="fill" disabled={saving}>
          {form.published ? '공개 저장' : '비공개 저장'}
        </button>
      </div>
    </form>
  )
}

function Knowledge({ token }) {
  const [items, set] = useState([])
  const [editing, edit] = useState(null)
  const [query, find] = useState('')
  const [error, fail] = useState(null)
  const [notice, tell] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    request('/api/admin/faqs', { token, signal: controller.signal })
      .then((data) => set(data.items))
      .catch((e) => {
        if (!controller.signal.aborted) fail(e)
      })
    return () => controller.abort()
  }, [token])
  function finish(item) {
    if (item) {
      set((items) => [item, ...items.filter((row) => row.id !== item.id)])
      tell((item.published ? '공개' : '비공개') + '로 저장했습니다.')
      find('')
    }
    edit(null)
  }
  if (editing) return <Edit initial={editing} finish={finish} token={token} />
  return (
    <>
      <div className="row">
        <h2>도움말 관리</h2>
        <button
          className="fill small"
          onClick={() => edit({ q: '', a: '', bot: 'support', category: '', tags: [], published: false })}
        >
          <Plus size={16} />새 도움말
        </button>
      </div>
      <p className="hint">
        각 항목을 눌러 수정하세요. 공개 항목은 새로 연 도움센터와 다음 질문에 반영됩니다.
      </p>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="searchrow">
        <input
          aria-label="도움말 검색"
          placeholder="질문 또는 검색어"
          value={query}
          onChange={(e) => find(e.target.value)}
        />
      </div>
      <ErrorLine error={error} />
      {ranked(items, query).map(({ item }) => (
        <button className="listing" onClick={() => edit(item)} key={item.id}>
          <span className={'state ' + (item.published ? 'answered' : 'closed')}>
            {item.published ? '공개' : '비공개'}
          </span>
          <span className="expand">
            <strong>{item.q}</strong>
            <small>
              {channels[item.bot]} · {item.category} · 도움 됨 {item.good} / 안 됨 {item.bad}
            </small>
          </span>
          <ChevronRight size={19} />
        </button>
      ))}
    </>
  )
}
function Install() {
  const [bot, choose] = useState('support')
  const snippet = '<script defer src="' + location.origin + '/widget.js" data-bot="' + bot + '"></script>'
  return (
    <section className="form narrow">
      <h2>위젯 설치</h2>
      <p>
        운영 서버의 <code>EMBED_ORIGINS</code>에 대상 사이트의 HTTPS 출처를 등록하고 서버를 재시작하세요.
        빗금과 경로는 제외합니다.
      </p>
      <label>
        상담 채널
        <select value={bot} onChange={(e) => choose(e.target.value)}>
          {Object.entries(channels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        사이트에 넣을 HTML
        <textarea rows={4} readOnly value={snippet} />
      </label>
      <CopyButton text={snippet} label="설치 코드 복사" />
      <small>
        외부 사이트에 설치하기 전에 아래 코드는 공개 HTTPS 주소에서 복사하세요. 사이트에서도 이 출처의
        스크립트와 프레임을 허용해야 합니다.
      </small>
      <a className="quiet" href={'/widget?bot=' + bot} target="_blank" rel="noopener noreferrer">
        상담창 미리 보기 ↗
      </a>
    </section>
  )
}

export default function Admin({ info }) {
  const [token, enter] = useState('')
  const [tab, go] = useState('inbox')
  useEffect(() => {
    if (!token) return
    let timer
    function renew() {
      clearTimeout(timer)
      timer = setTimeout(() => enter(''), 30 * 60 * 1000)
    }
    renew()
    window.addEventListener('pointerdown', renew)
    window.addEventListener('keydown', renew)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointerdown', renew)
      window.removeEventListener('keydown', renew)
    }
  }, [token])
  if (!token) return <OperatorLogin info={info} enter={enter} />
  return (
    <>
      <header className="top">
        <div className="wrap row">
          <div className="brand">
            <Logo name={info.name} />
            <span>운영</span>
          </div>
          <button type="button" className="quiet" onClick={() => enter('')}>
            <LogOut size={17} />
            로그아웃
          </button>
        </div>
      </header>
      <main className="wrap operator">
        <nav aria-label="운영 메뉴">
          <h1>운영 화면</h1>
          <button aria-pressed={tab === 'inbox'} onClick={() => go('inbox')}>
            <Inbox size={18} />
            문의함
          </button>
          <button aria-pressed={tab === 'faq'} onClick={() => go('faq')}>
            <BookOpen size={18} />
            도움말
          </button>
          <button aria-pressed={tab === 'widget'} onClick={() => go('widget')}>
            <Code2 size={18} />
            위젯 설치
          </button>
        </nav>
        <section className="grow">
          {tab === 'inbox' ? (
            <InboxList token={token} />
          ) : tab === 'faq' ? (
            <Knowledge token={token} />
          ) : (
            <Install />
          )}
        </section>
      </main>
    </>
  )
}
