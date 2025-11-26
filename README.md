# React Chat Widget + LangChain 템플릿

서비스에 **챗봇(고객센터 / 개발 도우미 등)** 을 빠르게 붙이기 위한 템플릿입니다.

- 프론트: React 플로팅 채팅 위젯
- 백엔드: Node + Express + LangChain + OpenAI (`gpt-5-nano` 기준)
- 주요 기능:
  - 멀티 봇 지원 (`support` / `dev` 등)
  - 봇별 system prompt / history 길이 설정
  - 봇별 FAQ 기반 간단 RAG 컨텍스트
  - 욕설 필터 + LLM 모더레이션
  - `userId` 기반 JSONL 로그
  - 스트리밍 UX (답변이 타이핑되듯이 점점 나옴)

---

## 1. 요구사항

- Node.js 18+
- npm
- OpenAI API 키 (`OPENAI_API_KEY`)

---

## 2. 설치 & 실행

### 2-1. 의존성 설치

```bash
npm install
```

### 2-2. OpenAI API 키 설정

```bash
export OPENAI_API_KEY="YOUR_OPENAI_API_KEY"
```

> 운영 환경에서는 `.env` 또는 인프라 환경변수 기능을 사용하세요.

### 2-3. 프론트 실행

```bash
npm run dev
```

- 접속: http://localhost:5173

### 2-4. 백엔드 실행

```bash
node server.mjs
```

콘솔에 예를 들어 다음과 같이 출력되면 정상입니다.

```text
LangChain Chat API server listening on http://localhost:4000 (default max_history=...)
```

---

## 3. 폴더 구조 (요약)

```text
.
├── src
│   ├── App.jsx
│   └── components
│       ├── ChatWidget.jsx          # 재사용 가능한 채팅 위젯
│       └── FloatingChatLauncher.jsx# 플로팅 버튼 + 위젯 래퍼
├── server.mjs                      # Express + LangChain 백엔드
├── configs
│   ├── chatConfig.json             # 기본 봇 설정 (fallback)
│   ├── support.json                # 고객센터 봇 설정
│   ├── dev.json                    # 개발 도우미 봇 설정
│   ├── faq_support.json            # 고객센터 FAQ
│   └── faq_dev.json                # 개발 도우미 FAQ
└── logs
    └── chat.log                    # JSONL 로그 (실행 후 생성)
```

---

## 4. 프론트엔드

### 4-1. ChatWidget.jsx

재사용 가능한 채팅 위젯입니다. 주요 props만 정리합니다.

- `apiUrl` (기본값: `http://localhost:4000/api/chat`)
  - 일반(논-스트리밍) API 주소 (`POST /api/chat`)
- `streamApiUrl` (기본값: `http://localhost:4000/api/chat/stream`)
  - 스트리밍 API 주소 (`POST /api/chat/stream`)
  - 지정하지 않으면 `apiUrl` 기준으로 자동 추론합니다.
- `useStreaming` (`true` / `false`)
  - `true` 인 경우 서버 스트리밍을 사용해 답변이 점점 채워지는 UX 제공
- `title`, `welcomeMessage`, `width`, `height`
  - UI 관련 설정

동작 개요:

- 브라우저마다 `localStorage` 로 고정 `userId` 생성
- 프론트에서 `messages`(history)를 유지하고, 매 요청 시 `message`, `history`, `userId` 를 함께 서버로 전송
- 스트리밍 모드:
  - 봇 말풍선을 미리 하나 만든 뒤
  - 서버에서 들어오는 텍스트를 누적하며 해당 말풍선 내용을 업데이트

### 4-2. FloatingChatLauncher.jsx

우측 하단 플로팅 버튼 + 봇 선택 탭 + ChatWidget 을 묶은 컴포넌트입니다.

동작:

- 플로팅 버튼 클릭 → 채팅창 열기 / 닫기
- 상단 탭에서 봇 선택:
  - `고객센터` → `bot=support`
  - `개발도우미` → `bot=dev`
- 선택된 봇에 따라:
  - API URL (`/api/chat?bot=...`)
  - 타이틀 / 웰컴 메시지가 변경됩니다.

기존 React 서비스에 붙이려면:

1. `ChatWidget.jsx`, `FloatingChatLauncher.jsx` 를 복사
2. 서비스 레이아웃(예: App, Layout)에 다음처럼 추가:

```jsx
import FloatingChatLauncher from './components/FloatingChatLauncher';

function AppLayout() {
  return (
    <>
      {/* 기존 페이지 내용 */}
      <FloatingChatLauncher />
    </>
  );
}
```

3. 백엔드 주소가 다르면 `FloatingChatLauncher` 내부의 `apiUrl` 생성 부분만 실제 서버 주소로 수정하면 됩니다.

---

## 5. 백엔드 (server.mjs)

백엔드는 Express + LangChain 기반이며, 주요 역할은 다음과 같습니다.

- OpenAI Chat 모델(gpt-5-nano) 호출
- 멀티 봇 설정 / FAQ 로딩
- 욕설/모더레이션 필터
- FAQ 기반 컨텍스트 부여
- 일반 응답 `/api/chat`
- 스트리밍 응답 `/api/chat/stream`
- JSONL 로그 기록

### 5-1. 엔드포인트 정리

#### 1) POST /api/chat

- 쿼리 파라미터
  - `bot`: `support`, `dev` 등
    - 없으면 기본 설정(`chatConfig.json`) 사용
- 요청 바디 예시:

```json
{
  "message": "배송 언제 와요?",
  "history": [
    { "id": 1, "role": "bot", "content": "안녕하세요! 뭐든 물어보세요 🙂" },
    { "id": 2, "role": "user", "content": "ㅎㅇ" }
  ],
  "userId": "user_abc123"
}
```

- 응답 예시:

```json
{
  "reply": "일반 배송은 결제 완료 후 2~3일 정도 소요됩니다. ..."
}
```

#### 2) POST /api/chat/stream

- 쿼리/바디 형식은 `/api/chat` 과 동일 (`bot`, `message`, `history`, `userId`)
- 응답:
  - `Content-Type: text/plain`
  - chunked transfer 로 텍스트가 여러 조각으로 전송
- 구현:
  - LangChain으로 전체 답변을 한 번 호출한 뒤
  - 서버에서 문자열을 일정 길이로 잘라 `res.write()` 로 순차 전송
  - 프론트는 `ReadableStream` 으로 읽으면서 말풍선 내용을 계속 업데이트

---

## 6. 설정 (configs/)

### 6-1. 기본 설정 – chatConfig.json

```json
{
  "name": "default_bot",
  "system_prompt": "너는 한국어로 답하는 일반 어시스턴트이다. 사용자 질문에 정중하고 간결하게 답해라.",
  "max_history": 8
}
```

- `system_prompt`: 기본 봇의 역할/톤
- `max_history`: LLM에 넘길 최근 메시지 개수

### 6-2. 봇별 설정 – support.json / dev.json

예시: `support.json`

```json
{
  "name": "support_bot",
  "system_prompt": "너는 한국어로 답하는 이커머스 고객센터 챗봇이다. 사용자의 배송, 환불, 결제, 계정 관련 문의에만 집중해서 답해라. 서비스 정책에 어긋나는 요구는 정중히 거절하고, 모르는 내용은 추측하지 말고 모른다고 말해라.",
  "max_history": 10
}
```

예시: `dev.json`

```json
{
  "name": "dev_helper_bot",
  "system_prompt": "너는 한국어로 답하는 개발자 도우미이다. 프론트엔드, 백엔드, 인프라, 배포, 디버깅 등 개발 관련 질문에만 답해라. 코드 예시는 간단하고 핵심만 보여주고, 모르는 내용은 추측하지 말고 모른다고 말해라.",
  "max_history": 6
}
```

새 봇 추가 방법:

1. `configs/mybot.json` 파일 생성
2. 프론트에서 `apiUrl="/api/chat?bot=mybot"` 형태로 호출
3. 필요하다면 `configs/faq_mybot.json` 으로 FAQ도 추가

### 6-3. FAQ 파일 – faq_support.json / faq_dev.json

형식 예시:

```json
[
  {
    "q": "배송은 얼마나 걸리나요?",
    "a": "일반 배송은 결제 완료 후 2~3일(영업일 기준) 정도 소요됩니다.",
    "tags": ["배송", "배송기간", "언제", "얼마나"]
  }
]
```

- `tags` 에 실제 사용자가 입력할 법한 키워드를 넣으면 매칭이 잘 됩니다.
- 서버에서는 유저 메시지와 `tags` 를 단순 포함 여부로 점수화하고, 가장 점수가 높은 FAQ 하나를 LLM에 전달하는 컨텍스트로 사용합니다.

---

## 7. 모더레이션 / 욕설 필터

### 7-1. 키워드 필터

`server.mjs` 상단에 `bannedKeywords` 배열이 있습니다.

```js
const bannedKeywords = [
  "시발",
  "씨발",
  "씹팔",
  "좆",
  "병신",
  "꺼져",
  "개새끼",
  "ㅅㅂ",
  "존나"
];
```

- 메시지에 위 단어들이 포함되면:
  - LLM 호출 없이 즉시 차단 메시지 반환

### 7-2. LLM 모더레이션

키워드 필터를 통과한 메시지에 대해서는, LangChain + ChatOpenAI 로 추가 모더레이션을 수행합니다.

- 시스템 프롬프트로:
  - 혐오 표현, 성적 콘텐츠, 자해 조장, 극단적 폭력, 불법 행위 요청 등 여부 판단
  - 출력: `"OK"` 또는 `"BLOCK"` 한 단어만
- 결과가 `BLOCK` 이면 차단, 애매한 경우도 기본적으로 차단 쪽으로 처리하도록 구현할 수 있습니다.

---

## 8. 로그 (logs/chat.log)

`logs/chat.log` 는 JSONL 형식으로 한 줄당 하나의 기록이 쌓입니다.

예시:

```json
{"ts":"2025-11-26T05:00:00.123Z","bot":"support","userId":"user_abc123","source":"model","message":"배송 얼마나 걸려?","reply":"일반 배송은 결제 완료 후 2~3일 정도 소요됩니다.","historyLength":2,"faqMatched":"배송은 얼마나 걸리나요?"}
{"ts":"2025-11-26T05:01:10.456Z","bot":"support","userId":"user_abc123","source":"filter_keyword","message":"시발","reply":"부적절하거나 정책에 맞지 않는 내용이라 답변할 수 없어."}
```

주요 필드:

- `ts`: ISO 타임스탬프
- `bot`: `support`, `dev` 등
- `userId`: 프론트에서 생성된 사용자 ID
- `source`: `model`, `filter_keyword`, `filter_llm`, `model_stream_fake` 등
- `message`: 유저 입력
- `reply`: 최종 응답
- `historyLength`: 해당 시점의 history 길이
- `faqMatched`: 매칭된 FAQ 질문(`q`) 또는 `null`

---

## 9. 다른 서비스에서 활용하는 패턴

### 9-1. 이 리포를 그대로 사용하는 경우

1. 이 리포를 복제
2. `configs/*.json` 파일만 서비스에 맞게 수정
3. 서버 배포 (Node + `server.mjs`)
4. 프론트 빌드:

```bash
npm run build
```

- `dist/` 를 실제 서비스 프론트에 서빙하거나, 별도 서브도메인으로 띄워서 iframe / 스크립트로 붙일 수 있습니다.

### 9-2. 기존 서비스에 “위젯만” 붙이는 경우

1. 프론트 리포에 `ChatWidget.jsx`, `FloatingChatLauncher.jsx` 복사
2. 백엔드 리포에 `server.mjs` 를 참고해 `/api/chat`, `/api/chat/stream` 로직만 이식
3. 프론트 레이아웃에 `<FloatingChatLauncher />` 추가
4. CORS / 도메인 / HTTPS 설정만 맞춰주면 바로 사용 가능합니다.
