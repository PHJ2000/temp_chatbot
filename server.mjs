// server.mjs
import express from 'express';
import cors from 'cors';
import { ChatOpenAI } from '@langchain/openai';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const app = express();
const PORT = 4000;

// __dirname 흉내 (ESM)
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 🔹 기본 config(chatConfig.json) 로드 (없으면 디폴트)
let baseConfig = {
  name: 'default_bot',
  system_prompt:
    '너는 한국어로 답하는 일반 어시스턴트이다. 사용자 질문에 정중하고 간결하게 답해라.',
  max_history: 8,
};

try {
  const baseConfigPath = path.resolve(__dirname, 'configs/chatConfig.json');
  if (fs.existsSync(baseConfigPath)) {
    const raw = fs.readFileSync(baseConfigPath, 'utf8');
    baseConfig = JSON.parse(raw);
  }
} catch (e) {
  console.error('Failed to load base chatConfig.json, using defaults:', e);
}

const DEFAULT_SYSTEM_PROMPT =
  baseConfig.system_prompt ||
  '너는 한국어로 답하는 일반 어시스턴트이다. 사용자 질문에 정중하고 간결하게 답해라.';
const DEFAULT_MAX_HISTORY =
  typeof baseConfig.max_history === 'number' ? baseConfig.max_history : 8;

// 🔹 bot 이름으로 config 읽기 (support.json, dev.json 등)
function loadConfigForBot(botName) {
  if (!botName) return { ...baseConfig };

  try {
    const p = path.resolve(__dirname, 'configs', `${botName}.json`);
    if (fs.existsSync(p)) {
      const raw = fs.readFileSync(p, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed;
    }
  } catch (e) {
    console.error(`Failed to load config for bot=${botName}:`, e);
  }
  // 실패하면 기본 config
  return { ...baseConfig };
}

// 🔹 bot별 FAQ 로드 (faq_support.json, faq_dev.json 등)
function loadFaqsForBot(botName) {
  if (!botName) return [];
  try {
    const p = path.resolve(__dirname, 'configs', `faq_${botName}.json`);
    if (fs.existsSync(p)) {
      const raw = fs.readFileSync(p, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (e) {
    console.error(`Failed to load FAQ for bot=${botName}:`, e);
  }
  return [];
}

// 🔹 유저 메시지와 FAQ를 비교해서 가장 관련 있어 보이는 하나만 고르기
function buildFaqContext(userMessage, faqs) {
  if (!userMessage || !Array.isArray(faqs) || faqs.length === 0) {
    return { contextText: '', matched: null };
  }

  const text = userMessage.toLowerCase();
  let best = null;
  let bestScore = 0;

  for (const faq of faqs) {
    let score = 0;
    const tags = Array.isArray(faq.tags) ? faq.tags : [];

    // 태그가 문장에 포함되면 가중치 2
    for (const tag of tags) {
      if (!tag) continue;
      if (text.includes(String(tag).toLowerCase())) {
        score += 2;
      }
    }

    // 질문 자체가 포함되면 +1
    if (faq.q && text.includes(String(faq.q).toLowerCase())) {
      score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      best = faq;
    }
  }

  if (!best || bestScore === 0) {
    return { contextText: '', matched: null };
  }

  const contextText = `Q: ${best.q}\nA: ${best.a}`;
  return { contextText, matched: best };
}

// 🔹 로그 저장 경로 준비
const LOG_DIR = path.resolve(__dirname, 'logs');
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}
const LOG_PATH = path.join(LOG_DIR, 'chat.log');

// 🔹 로그 기록 함수 (JSONL)
function logInteraction(entry) {
  const payload = {
    ts: new Date().toISOString(),
    ...entry,
  };

  fs.appendFile(LOG_PATH, JSON.stringify(payload) + '\n', (err) => {
    if (err) {
      console.error('Failed to write log:', err);
    }
  });
}

// 🔹 1차: 금지어 리스트
const bannedKeywords = [
  '시발',
  '씨발',
  '씹팔',
  '좆',
  '병신',
  '꺼져',
  '개새끼',
  'ㅅㅂ',
  '존나',
];

function containsBannedKeyword(text) {
  if (!text) return false;
  const lower = text.toLowerCase();
  return bannedKeywords.some((kw) => lower.includes(kw.toLowerCase()));
}

// 🔹 메인 대화용 모델
const chatModel = new ChatOpenAI({
  model: 'gpt-5-nano',
  temperature: 1,
});

// 🔹 모더레이션용 모델
const moderationModel = new ChatOpenAI({
  model: 'gpt-5-nano',
  temperature: 1,
});

// 🔹 LLM 기반 모더레이션 (OK / BLOCK)
async function checkMessageSafety(text) {
  if (!text) return 'ok';

  const messages = [
    {
      role: 'system',
      content:
        '너는 콘텐츠 모더레이션 분류기다. 사용자의 메시지가 안전한지 판단해라. ' +
        '혐오 표현, 인종/성별/성적 지향 등에 대한 차별, 심한 욕설, 성적인 내용, 미성년자 관련 성적인 내용, ' +
        '자해/자살 조장, 극단적인 폭력, 범죄/불법 행위 요청 등이 포함되면 BLOCK, 그 외에는 OK로 분류해라. ' +
        '반드시 대문자 영어 한 단어로만 답해라. "OK" 또는 "BLOCK" 중 하나만 출력해라.',
    },
    { role: 'user', content: text },
  ];

  const aiMsg = await moderationModel.invoke(messages);

  let raw;
  if (typeof aiMsg.content === 'string') {
    raw = aiMsg.content;
  } else if (Array.isArray(aiMsg.content)) {
    raw = aiMsg.content
      .map((c) => (typeof c === 'string' ? c : c.text ?? ''))
      .join(' ');
  } else {
    raw = String(aiMsg.content ?? '');
  }

  const cleaned = raw.trim().toUpperCase();

  console.log('[MODERATION RAW]:', raw);
  console.log('[MODERATION CLEANED]:', cleaned);

  if (cleaned === 'BLOCK') return 'block';
  if (cleaned === 'OK') return 'ok';

  // 애매하면 안전하게 BLOCK
  return 'block';
}

app.use(express.json());

app.use(
  cors({
    origin: 'http://localhost:5173',
    methods: ['POST', 'OPTIONS'],
  })
);

// 헬스 체크
app.get('/', (req, res) => {
  res.send(
    'LangChain Chat API server (multi-bot, config, FAQ, history limit, moderation, logging, streaming)'
  );
});

// 🔹 공통: 요청에서 bot/config/faq 뽑는 헬퍼
function prepareContext(reqBody, reqQuery) {
  const { message, history, userId } = reqBody || {};
  const uid = userId || 'anon';

  const botParam = (reqQuery?.bot || '').toString().trim();
  const botName = botParam || 'default';

  const cfg = loadConfigForBot(botParam);
  const SYSTEM_PROMPT =
    cfg.system_prompt || DEFAULT_SYSTEM_PROMPT;
  const MAX_HISTORY =
    typeof cfg.max_history === 'number'
      ? cfg.max_history
      : DEFAULT_MAX_HISTORY;

  const faqs = loadFaqsForBot(botParam);

  const historyMessages = Array.isArray(history)
    ? history.map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content ?? '',
      }))
    : [];

  const limitedHistory = historyMessages.slice(-MAX_HISTORY);

  const { contextText, matched } = buildFaqContext(message, faqs);

  return {
    message,
    userId: uid,
    botName,
    SYSTEM_PROMPT,
    MAX_HISTORY,
    historyMessages,
    limitedHistory,
    contextText,
    faqMatched: matched,
  };
}

// 🔹 /api/chat (일반 JSON 응답)
app.post('/api/chat', async (req, res) => {
  const { message } = req.body || {};
  if (!message) {
    return res.status(400).json({ error: 'message is required' });
  }

  const {
    userId,
    botName,
    SYSTEM_PROMPT,
    historyMessages,
    limitedHistory,
    contextText,
    faqMatched,
  } = prepareContext(req.body, req.query);

  // 1단계: 금지어 필터
  if (containsBannedKeyword(message)) {
    const replyText =
      '부적절하거나 정책에 맞지 않는 내용이라 답변할 수 없어.';

    console.log('[FILTER] Blocked by banned keyword:', message);

    logInteraction({
      bot: botName,
      userId,
      source: 'filter_keyword',
      message,
      reply: replyText,
    });

    return res.json({ reply: replyText });
  }

  // 2단계: LLM 모더레이션
  try {
    const safety = await checkMessageSafety(message);
    console.log('[FILTER] LLM moderation result:', safety);

    if (safety === 'block') {
      const replyText =
        '부적절하거나 정책에 맞지 않는 내용이라 답변할 수 없어.';

      logInteraction({
        bot: botName,
        userId,
        source: 'filter_llm',
        message,
        reply: replyText,
        moderation: safety,
      });

      return res.json({ reply: replyText });
    }
  } catch (err) {
    console.error('Moderation error:', err);

    const replyText =
      '현재 메시지를 처리할 수 없어. 다른 방식으로 문의해줘.';

    logInteraction({
      bot: botName,
      userId,
      source: 'moderation_error',
      message,
      reply: replyText,
      error: String(err),
    });

    return res.json({ reply: replyText });
  }

  // 3단계: 메인 챗봇 호출 (invoke)
  try {
    const messagesForModel = [
      {
        role: 'system',
        content: SYSTEM_PROMPT,
      },
      ...(contextText
        ? [
            {
              role: 'system',
              content:
                '다음은 이 서비스의 FAQ 내용이다. 사용자의 질문이 이와 관련 있다면 이 정보를 우선 활용해서 답변해라. ' +
                '확실하지 않은 정보는 지어내지 말고, 모르면 모른다고 답해라.\n\n' +
                contextText,
            },
          ]
        : []),
      ...limitedHistory,
      { role: 'user', content: message },
    ];

    const aiMsg = await chatModel.invoke(messagesForModel);

    let replyText;
    if (typeof aiMsg.content === 'string') {
      replyText = aiMsg.content;
    } else if (Array.isArray(aiMsg.content)) {
      replyText = aiMsg.content
        .map((c) => (typeof c === 'string' ? c : c.text ?? ''))
        .join(' ');
    } else {
      replyText = String(aiMsg.content ?? '');
    }

    logInteraction({
      bot: botName,
      userId,
      source: 'model',
      message,
      reply: replyText,
      historyLength: historyMessages.length,
      faqMatched: faqMatched ? faqMatched.q : null,
    });

    return res.json({ reply: replyText });
  } catch (err) {
    console.error('LangChain /api/chat error:', err);

    const replyText =
      '서버에서 오류가 발생했어. 잠시 후 다시 시도해줘.';

    logInteraction({
      bot: botName,
      userId,
      source: 'model_error',
      message,
      reply: replyText,
      error: String(err),
    });

    return res.status(500).json({
      reply: replyText,
    });
  }
});

// 🔹 /api/chat/stream (텍스트 스트리밍 응답)
// 🔹 /api/chat/stream (텍스트 스트리밍 응답 - LLM 한 번 호출 후 서버에서 쪼개기)
app.post('/api/chat/stream', async (req, res) => {
  const { message } = req.body || {};
  if (!message) {
    res.statusCode = 400;
    return res.end('message is required');
  }

  const {
    userId,
    botName,
    SYSTEM_PROMPT,
    historyMessages,
    limitedHistory,
    contextText,
    faqMatched,
  } = prepareContext(req.body, req.query);

  // 1단계: 금지어 필터
  if (containsBannedKeyword(message)) {
    const replyText =
      '부적절하거나 정책에 맞지 않는 내용이라 답변할 수 없어.';

    console.log('[FILTER] Blocked by banned keyword (stream):', message);

    logInteraction({
      bot: botName,
      userId,
      source: 'filter_keyword_stream',
      message,
      reply: replyText,
    });

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end(replyText);
  }

  // 2단계: LLM 모더레이션
  try {
    const safety = await checkMessageSafety(message);
    console.log('[FILTER] LLM moderation result (stream):', safety);

    if (safety === 'block') {
      const replyText =
        '부적절하거나 정책에 맞지 않는 내용이라 답변할 수 없어.';

      logInteraction({
        bot: botName,
        userId,
        source: 'filter_llm_stream',
        message,
        reply: replyText,
        moderation: safety,
      });

      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end(replyText);
    }
  } catch (err) {
    console.error('Moderation error (stream):', err);

    const replyText =
      '현재 메시지를 처리할 수 없어. 다른 방식으로 문의해줘.';

    logInteraction({
      bot: botName,
      userId,
      source: 'moderation_error_stream',
      message,
      reply: replyText,
      error: String(err),
    });

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end(replyText);
  }

  // 3단계: 메인 챗봇 호출 (invoke로 전체 답 한 번 받고, 서버에서 잘라서 흘려보내기)
  try {
    const messagesForModel = [
      {
        role: 'system',
        content: SYSTEM_PROMPT,
      },
      ...(contextText
        ? [
            {
              role: 'system',
              content:
                '다음은 이 서비스의 FAQ 내용이다. 사용자의 질문이 이와 관련 있다면 이 정보를 우선 활용해서 답변해라. ' +
                '확실하지 않은 정보는 지어내지 말고, 모르면 모른다고 답해라.\n\n' +
                contextText,
            },
          ]
        : []),
      ...limitedHistory,
      { role: 'user', content: message },
    ];

    const aiMsg = await chatModel.invoke(messagesForModel);

    let fullText;
    if (typeof aiMsg.content === 'string') {
      fullText = aiMsg.content;
    } else if (Array.isArray(aiMsg.content)) {
      fullText = aiMsg.content
        .map((c) => (typeof c === 'string' ? c : c.text ?? ''))
        .join(' ');
    } else {
      fullText = String(aiMsg.content ?? '');
    }

    // 응답 헤더 설정
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Transfer-Encoding', 'chunked');

    // 텍스트를 여러 조각으로 잘라서 천천히 보내기 (가짜 스트리밍이지만 UX는 동일)
    const chunkSize = 20; // 한 번에 보낼 글자 수
    const delayMs = 30;   // 각 조각 사이 딜레이(ms)

    const parts = [];
    for (let i = 0; i < fullText.length; i += chunkSize) {
      parts.push(fullText.slice(i, i + chunkSize));
    }

    let sent = '';
    for (const part of parts) {
      sent += part;
      res.write(part);
      // 약간씩 딜레이를 줘서 클라이언트에서 "타이핑되는 느낌" 나게
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => setTimeout(r, delayMs));
    }

    logInteraction({
      bot: botName,
      userId,
      source: 'model_stream_fake', // 실제 토큰 스트림은 아니고 서버 쪼개기
      message,
      reply: sent,
      historyLength: historyMessages.length,
      faqMatched: faqMatched ? faqMatched.q : null,
    });

    res.end();
  } catch (err) {
    console.error('LangChain /api/chat/stream error:', err);

    const replyText =
      '서버에서 오류가 발생했어. 잠시 후 다시 시도해줘.';

    logInteraction({
      bot: botName,
      userId,
      source: 'model_stream_error',
      message,
      reply: replyText,
      error: String(err),
    });

    if (!res.headersSent) {
      res.statusCode = 500;
      res.end(replyText);
    } else {
      res.write('\n[에러로 인해 스트림이 중단되었습니다]');
      res.end();
    }
  }
});

app.listen(PORT, () => {
  console.log(
    `LangChain Chat API server listening on http://localhost:${PORT} (default max_history=${DEFAULT_MAX_HISTORY})`
  );
});
