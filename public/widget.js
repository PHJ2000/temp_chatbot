;(() => {
  const entry = document.currentScript
  if (!entry || document.getElementById('dapjang-chat')) return
  const base = new URL(entry.src).origin
  const bot = entry.dataset.bot === 'dev' ? 'dev' : 'support'
  const host = document.createElement('div')
  host.id = 'dapjang-chat'
  const dom = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  if (entry.nonce) style.nonce = entry.nonce
  style.textContent =
    ':host{position:fixed;right:max(14px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));z-index:2147483000;display:grid;justify-items:end;gap:10px} button{border:0;padding:15px 21px;border-radius:36px;background:#005744;color:white;font:700 16px system-ui;cursor:pointer;box-shadow:0 5px 20px #0124} iframe{background:white;border:1px solid #cedcd6;box-shadow:0 10px 50px #0313;border-radius:20px;width:min(416px,calc(100vw - 32px));height:min(676px,calc(100dvh - 102px))} [hidden]{display:none}'
  const btn = document.createElement('button')
  btn.textContent = '문의하기'
  btn.type = 'button'
  btn.setAttribute('aria-expanded', 'false')
  const box = document.createElement('iframe')
  box.title = '고객지원 상담'
  box.referrerPolicy = 'no-referrer'
  box.hidden = true
  box.allow = 'clipboard-write'
  function visible(open) {
    if (open && !box.hasAttribute('src')) box.src = base + '/widget?bot=' + bot + '&embedded=1'
    box.hidden = !open
    btn.setAttribute('aria-expanded', String(open))
    btn.textContent = open ? '상담창 접기' : '문의하기'
    if (!open) btn.focus()
    else box.focus()
  }
  btn.addEventListener('click', () => visible(box.hidden))
  window.addEventListener('message', (event) => {
    if (event.origin === base && event.source === box.contentWindow && event.data === 'dapjang:close')
      visible(false)
  })
  dom.append(style, box, btn)
  document.body.append(host)
})()
