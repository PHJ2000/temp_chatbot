// src/components/FloatingChatLauncher.jsx
import React, { useState } from 'react';
import ChatWidget from './ChatWidget.jsx';

export default function FloatingChatLauncher() {
  const [isOpen, setIsOpen] = useState(false);
  const [bot, setBot] = useState('support'); // 'support' | 'dev'

  const toggle = () => setIsOpen((prev) => !prev);

  const apiUrl = `http://localhost:4000/api/chat?bot=${bot}`;
  const title = bot === 'support' ? '고객센터 챗봇' : '개발자 도우미 봇';
  const welcomeMessage =
    bot === 'support'
      ? '배송, 환불, 기타 문의를 남겨주세요 🙌'
      : '코드, 에러, 기술 관련 질문을 남겨주세요 💻';

  return (
    <>
      {/* 우측 하단 채팅 버튼 */}
      <button
        onClick={toggle}
        style={{
          position: 'fixed',
          right: 24,
          bottom: 24,
          width: 56,
          height: 56,
          borderRadius: '9999px',
          border: 'none',
          backgroundColor: '#4F46E5',
          color: 'white',
          fontWeight: 700,
          fontSize: 14,
          boxShadow: '0 10px 25px rgba(15,23,42,0.35)',
          cursor: 'pointer',
          zIndex: 1000,
        }}
      >
        {isOpen ? '닫기' : '채팅'}
      </button>

      {/* 채팅 위젯 */}
      {isOpen && (
        <div
          style={{
            position: 'fixed',
            right: 24,
            bottom: 96,
            zIndex: 999,
          }}
        >
          {/* 봇 선택 탭 */}
          <div
            style={{
              marginBottom: 8,
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 4,
              fontFamily:
                'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
            }}
          >
            <button
              onClick={() => setBot('support')}
              style={{
                padding: '4px 8px',
                borderRadius: 999,
                border: '1px solid #ddd',
                fontSize: 12,
                cursor: 'pointer',
                backgroundColor:
                  bot === 'support' ? '#4F46E5' : '#ffffff',
                color: bot === 'support' ? '#ffffff' : '#374151',
              }}
            >
              고객센터
            </button>
            <button
              onClick={() => setBot('dev')}
              style={{
                padding: '4px 8px',
                borderRadius: 999,
                border: '1px solid #ddd',
                fontSize: 12,
                cursor: 'pointer',
                backgroundColor:
                  bot === 'dev' ? '#4F46E5' : '#ffffff',
                color: bot === 'dev' ? '#ffffff' : '#374151',
              }}
            >
              개발도우미
            </button>
          </div>

          <ChatWidget
            apiUrl={apiUrl}
            title={title}
            welcomeMessage={welcomeMessage}
            width={380}
            height={520}
          />
        </div>
      )}
    </>
  );
}
