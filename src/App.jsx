import { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  FilePenLine,
  Inbox,
  MessagesSquare,
  Search,
  X,
  RefreshCw,
  BookOpenText,
  KeyRound,
} from 'lucide-react'
import FloatingChatLauncher from './components/FloatingChatLauncher'
import { Channel, ErrorLine, Feedback, Logo, CopyButton } from './components/Shared'
import { channels, request } from './api'
import { ranked } from './search'
import './App.css'

const Admin = lazy(() => import('./Admin'))
const route = location.pathname
const params = new URLSearchParams(location.search)
const inline = route === '/widget'

function Center({ info, items, bot, change }) {
  const [topic, setTopic] = useState('전체')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(null)
  const [tab, go] = useState(inline ? 'chat' : null)
  const search = useRef(null)
  const [protectedDraft, protect] = useState(false)
  const topics = ['전체', ...new Set(items.map((i) => i.category))]
  const results = useMemo(
    () =>
      ranked(
        items.filter((i) => topic === '전체' || i.category === topic),
        query,
      ).map((row) => row.item),
    [items, topic, query],
  )
  useEffect(() => {
    if (inline) return
    const handle = (e) => {
      if (
        e.key === '/' &&
        !tab &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
      ) {
        e.preventDefault()
        search.current?.focus()
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [tab])
  const desk = (
    <FloatingChatLauncher
      info={info}
      items={items}
      bot={bot}
      tab={tab}
      go={go}
      protect={protect}
      embedded={inline && params.get('embedded') === '1' && window.parent !== window}
    />
  )
  if (inline) return <main className="embedded">{desk}</main>
  return (
    <>
      <header className="top">
        <div className="wrap row">
          <div className="brand">
            <Logo name={info.name} />
            <Channel
              bot={bot}
              change={(b) => {
                if (
                  !protectedDraft ||
                  window.confirm(
                    '채널을 바꾸면 임시 대화와 작성 중인 내용이 사라집니다. 필요한 조회 코드를 보관하셨나요?',
                  )
                )
                  change(b)
              }}
            />
          </div>
          <button className="soft" onClick={() => go('lookup')}>
            <Inbox size={18} />내 문의
          </button>
        </div>
      </header>
      <main className="wrap center">
        <section className="hero">
          <div className="copy">
            <h1>{bot === 'support' ? '무엇을 도와드릴까요?' : '어디에서 막히셨나요?'}</h1>
            <p>
              {bot === 'support'
                ? '주문부터 배송, 교환과 환불까지 한곳에서 확인하세요.'
                : '설치, 연동, 운영에 필요한 사용법을 찾아보세요.'}
            </p>
            <form
              role="search"
              onSubmit={(e) => {
                e.preventDefault()
                document.getElementById('articles').scrollIntoView({ block: 'start' })
              }}
            >
              <Search size={23} />
              <input
                type="search"
                ref={search}
                value={query}
                aria-label="도움말 검색"
                placeholder={bot === 'support' ? '배송비, 주문 취소, 영수증…' : '위젯 설치, 운영 키, 백업…'}
                maxLength={160}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setTopic('전체')
                  setOpen(null)
                }}
              />
              {query ? (
                <button
                  type="button"
                  aria-label="검색어 지우기"
                  className="icon"
                  onClick={() => {
                    setQuery('')
                    search.current.focus()
                  }}
                >
                  <X size={18} />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
              <button type="submit" className="send" aria-label="검색 결과 보기">
                <ArrowRight size={22} />
              </button>
            </form>
          </div>
          <img src="/post.svg" width="412" height="286" alt="" />
        </section>

        <div className="mobile-shortcuts">
          <button className="fill" onClick={() => go('chat')}>
            <MessagesSquare size={18} />
            채팅으로 질문
          </button>
          <button className="soft" onClick={() => go('new')}>
            <FilePenLine size={17} />
            문의 남기기
          </button>
        </div>
        <div className="columns">
          <section id="articles" aria-labelledby="articles-title">
            <div className="row">
              <h2 id="articles-title">{query ? '검색 결과' : '자주 묻는 질문'}</h2>
              <span className="hint" role="status">
                {results.length}개 도움말
              </span>
            </div>
            <div className="filters" aria-label="도움말 주제">
              {topics.map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    setTopic(t)
                    setOpen(null)
                  }}
                  aria-pressed={topic === t}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="articles">
              {!results.length && (
                <div className="empty">
                  <BookOpenText size={32} />
                  <h3>일치하는 도움말이 없습니다</h3>
                  <p>다른 단어로 찾아보거나 문의를 남겨 보세요.</p>
                  <button
                    className="soft"
                    onClick={() => {
                      setQuery('')
                      setTopic('전체')
                    }}
                  >
                    전체 도움말 보기
                  </button>
                </div>
              )}
              {results.map((item) => (
                <article key={item.id}>
                  <h3>
                    <button
                      className="question"
                      onClick={() => setOpen((old) => (old === item.id ? null : item.id))}
                      aria-expanded={open === item.id}
                      aria-controls={'a-' + item.id}
                    >
                      <span className="qmark" aria-hidden="true">
                        Q
                      </span>
                      <span>{item.q}</span>
                      <span className="topic">{item.category}</span>
                      <ChevronDown size={19} />
                    </button>
                  </h3>
                  <div id={'a-' + item.id} className="answer" hidden={open !== item.id}>
                    <p>{item.a}</p>
                    <div className="row">
                      <Feedback article={item} />
                      <CopyButton text={item.a} label="답변 복사" />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
          <aside>
            <section className="help-card">
              <div className="postmark">
                <MessagesSquare size={25} />
              </div>
              <h2>더 궁금한 점이 있나요?</h2>
              <p>
                채팅으로 도움말을 찾거나
                <br />
                담당자에게 직접 문의를 남기세요.
              </p>
              <button className="fill full" onClick={() => go('chat')}>
                바로 질문하기
                <ArrowUpRight size={19} />
              </button>
              <button className="soft full" onClick={() => go('new')}>
                <FilePenLine size={17} />
                1:1 문의 남기기
              </button>
            </section>
            <button className="receipt-link" onClick={() => go('lookup')}>
              <KeyRound size={20} />
              <span>조회 코드로 답변 확인</span>
              <ArrowRight size={17} />
            </button>
          </aside>
        </div>
      </main>
      <footer className="wrap">
        <span>
          {info.name} · {channels[bot]}
        </span>
        <a href="/admin">운영자 로그인</a>
      </footer>
      {desk}
    </>
  )
}

export default function App() {
  const [info, setInfo] = useState(null)
  const [items, set] = useState(null)
  const [bot, switchBot] = useState(params.get('bot') === 'dev' ? 'dev' : 'support')
  const [error, fail] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    Promise.all([
      request('/api/info', { signal }),
      route === '/admin' ? null : request('/api/faqs?bot=' + bot, { signal }),
    ])
      .then(([info, faqs]) => {
        if (!signal.aborted) {
          document.title = info.name + ' · ' + (route === '/admin' ? '운영' : channels[bot])
          setInfo(info)
          set(faqs?.items || [])
        }
      })
      .catch((e) => {
        if (!signal.aborted) fail(e)
      })
    return () => controller.abort()
  }, [bot])
  if (error)
    return (
      <main className="empty">
        <ErrorLine error={error} />
        <button onClick={() => location.reload()} className="soft">
          <RefreshCw size={16} />
          다시 시도
        </button>
      </main>
    )
  if (!info || !items)
    return (
      <main className="empty" role="status">
        도움센터를 열고 있습니다…
      </main>
    )
  if (route === '/admin')
    return (
      <Suspense fallback={<main className="empty">운영 화면을 열고 있습니다…</main>}>
        <Admin info={info} />
      </Suspense>
    )
  return (
    <Center
      key={bot}
      info={info}
      items={items}
      bot={bot}
      change={(b) => {
        set(null)
        switchBot(b)
      }}
    />
  )
}
