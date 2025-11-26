// src/components/ChatWidget.jsx
import React, { useState, useRef, useEffect } from 'react';

const DEFAULT_API_URL = 'http://localhost:4000/api/chat';
const DEFAULT_STREAM_API_URL = 'http://localhost:4000/api/chat/stream';

export default function ChatWidget({
  apiUrl = DEFAULT_API_URL,
  streamApiUrl = DEFAULT_STREAM_API_URL,
  useStreaming = true,
  title = 'Chat Widget',
  welcomeMessage = '안녕하세요! 뭐든 물어보세요 🙂',
  width = 360,
  height = 500,
}) {
  // 브라우저마다 고정 userId 하나 만들기 (localStorage 활용)
  const [userId] = useState(() => {
    if (typeof window === 'undefined') return 'anon';

    const key = 'chat_widget_user_id';
    const existing = window.localStorage.getItem(key);
    if (existing) return existing;

    const random =
      'user_' +
      (window.crypto?.randomUUID
        ? window.crypto.randomUUID()
        : Date.now().toString(36));
    window.localStorage.setItem(key, random);
    return random;
  });

  const [messages, setMessages] = useState([
    { id: 1, role: 'bot', content: welcomeMessage },
  ]);
  const [text, setText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const listRef = useRef(null);

  // 새 메시지 생길 때마다 아래로 스크롤
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  const effectiveStreamUrl =
    streamApiUrl || apiUrl.replace('/api/chat', '/api/chat/stream');

  // 일반(논-스트리밍) 호출
  const callChatApi = async (message, history) => {
    const url = apiUrl;

    if (!url) {
      await new Promise((r) => setTimeout(r, 300));
      return `너가 보낸 말: "${message}"`;
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message,
          history,
          userId,
        }),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();

      if (typeof data.reply === 'string') {
        return data.reply;
      }

      return JSON.stringify(data);
    } catch (err) {
      console.error(err);
      return '응답을 불러오는 중 오류가 발생했어.';
    }
  };

  // 스트리밍 호출
  const callChatApiStream = async (message, history, onPartial) => {
    const url = effectiveStreamUrl;

    if (!url) {
      // 스트림 URL 없으면 일반 호출 fallback
      const full = await callChatApi(message, history);
      onPartial(full);
      return full;
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message,
          history,
          userId,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let fullText = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        if (!chunk) continue;
        fullText += chunk;
        onPartial(fullText);
      }

      return fullText;
    } catch (err) {
      console.error('stream error:', err);
      const fallback = await callChatApi(message, history);
      onPartial(fallback);
      return fallback;
    }
  };

  const sendMessage = async () => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;

    const userMsg = {
      id: Date.now(),
      role: 'user',
      content: trimmed,
    };
    const botId = Date.now() + 1;

    // API에 보낼 history는 "현재까지 메시지 + 방금 보낸 유저 메시지"
    const historyForApi = [...messages, userMsg];

    // 화면에는 유저 메시지 + 빈 봇 말풍선 추가
    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: botId, role: 'bot', content: '' },
    ]);

    setText('');
    setIsLoading(true);

    if (useStreaming) {
      // 스트리밍 버전
      await callChatApiStream(trimmed, historyForApi, (partial) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === botId ? { ...m, content: partial } : m
          )
        );
      });
      setIsLoading(false);
    } else {
      // 논-스트리밍 버전
      const replyText = await callChatApi(trimmed, historyForApi);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === botId ? { ...m, content: replyText } : m
        )
      );
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    // 한글 입력 조합 중일 때는 무시
    if (e.nativeEvent.isComposing) return;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div
      style={{
        width,
        height,
        border: '1px solid #ddd',
        borderRadius: 12,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
        backgroundColor: '#fafafa',
      }}
    >
      {/* 헤더 */}
      <div
        style={{
          padding: '10px 14px',
          borderBottom: '1px solid #eee',
          backgroundColor: '#ffffff',
          fontWeight: 600,
        }}
      >
        {title}
      </div>

      {/* 메시지 리스트 */}
      <div
        ref={listRef}
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '12px',
        }}
      >
        {messages.map((m) => (
          <div
            key={m.id}
            style={{
              display: 'flex',
              justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start',
              marginBottom: 8,
            }}
          >
            <div
              style={{
                maxWidth: '75%',
                padding: '8px 10px',
                borderRadius: 12,
                fontSize: 14,
                lineHeight: 1.4,
                whiteSpace: 'pre-wrap',
                backgroundColor: m.role === 'user' ? '#DCF8C6' : '#ffffff',
                border: '1px solid #e5e5e5',
              }}
            >
              {m.content || (m.role === 'bot' && isLoading ? '...' : '')}
            </div>
          </div>
        ))}

        {/* 논-스트리밍 모드에서만 "답변 작성 중..." 버블 표시하고 싶으면 이렇게:
        {!useStreaming && isLoading && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-start',
              marginBottom: 8,
            }}
          >
            <div
              style={{
                maxWidth: '75%',
                padding: '8px 10px',
                borderRadius: 12,
                fontSize: 13,
                lineHeight: 1.4,
                backgroundColor: '#e5e7eb',
                border: '1px solid #d1d5db',
                color: '#4b5563',
              }}
            >
              답변 작성 중...
            </div>
          </div>
        )}
        */}
      </div>

      {/* 입력창 */}
      <div
        style={{
          borderTop: '1px solid #eee',
          padding: '8px',
          backgroundColor: '#ffffff',
        }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="메시지를 입력하고 Enter를 눌러 보내세요 (Shift+Enter 줄바꿈)"
            rows={2}
            style={{
              flex: 1,
              resize: 'none',
              fontSize: 14,
              padding: '6px 8px',
              borderRadius: 8,
              border: '1px solid #ddd',
              outline: 'none',
            }}
          />
          <button
            onClick={sendMessage}
            disabled={isLoading}
            style={{
              padding: '0 14px',
              borderRadius: 8,
              border: 'none',
              backgroundColor: '#4F46E5',
              color: 'white',
              fontWeight: 600,
              fontSize: 14,
              cursor: isLoading ? 'default' : 'pointer',
              opacity: isLoading ? 0.6 : 1,
            }}
          >
            {isLoading ? '생성 중...' : '보내기'}
          </button>
        </div>
      </div>
    </div>
  );
}
