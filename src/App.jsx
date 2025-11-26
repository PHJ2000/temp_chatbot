// src/App.jsx
import React from 'react';
import FloatingChatLauncher from './components/FloatingChatLauncher.jsx';

function App() {
  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: '#f3f4f6',
      }}
    >
      {/* 여기 기존 페이지 내용 넣어도 됨 */}
      <FloatingChatLauncher />
    </div>
  );
}

export default App;
