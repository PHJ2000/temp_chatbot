# 답장 · 작은 팀을 위한 고객센터

검색 가능한 도움말, 사이트에 넣는 채팅 위젯과 비공개 문의함을 한 서버에서 운영합니다. 로그인 없이 질문할 수 있고, 상담원 답변은 고객 본인이 가진 조회 코드로 확인합니다. 쇼핑과 개발 가이드 채널이 기본으로 들어 있습니다.

## 5분 체험

Node.js 22.16 이상(22 계열) 또는 24 LTS와 npm이 필요합니다. 서버는 로컬 SQLite를 사용합니다. Node 버전에 따라 `node:sqlite` 실험 기능 경고가 보일 수 있습니다.

```bash
npm ci --ignore-scripts
npm run build
npm run admin
npm start
```

1. `npm run admin`이 **한 번만** 보여 주는 운영 키를 비밀번호 관리자에 보관합니다. 운영 키가 없으면 검색과 채팅만 열립니다.
2. [도움센터](http://127.0.0.1:4000/)에서 ‘무료 배송’으로 검색하거나 채팅을 엽니다. 일반 채팅은 서버에 대화 내역을 적지 않습니다.
3. ‘문의 남기기’로 가상 질문을 보내고 **DJ-로 시작하는 조회 코드**를 복사하거나 파일로 보관합니다. 운영자도 분실한 코드를 복구할 수 없습니다.
4. 다른 창에서 [운영 화면](http://127.0.0.1:4000/admin)에 운영 키로 로그인합니다. ‘답변 대기’에서 문의를 열어 답변합니다.
5. 고객 창에서 ‘내 문의’로 돌아가 코드를 입력합니다. ‘새로고침’으로 최신 답장을 읽고, 이어서 묻거나 종료·삭제합니다. 메일이나 문자 알림은 발송하지 않습니다.

개발 서버는 `npm run dev`로 실행합니다. 같은 포트에서 API와 Vite가 동작합니다. 빌드된 `dist`와 서버가 포함된 실행 ZIP은 `npm ci --omit=dev --ignore-scripts` 후 운영 키를 만들고 `npm start`만 실행할 수 있습니다.

## 내 서비스로 바꾸기

- **공개 전 필수 점검**. 기본 글의 요금, 배송, 반품과 주문 절차는 가상 상점 예시입니다. 운영 화면의 ‘도움말’에서 실제 정책으로 교체하거나 비공개로 전환합니다. 이 앱은 주문 시스템을 조회·환불하지 않습니다.
- 초기 데이터는 `configs/faq_support.json`과 `configs/faq_dev.json`에서 빈 DB에 한 번만 들어갑니다. 운영 중에는 관리 화면에서 작성·편집합니다. 같은 채널에 중복된 질문을 등록할 수 없고 저장하면 해당 글의 평가 횟수가 초기화됩니다. 공개 문서만 검색과 채팅에 사용합니다.
- 질문, 주제, 검색어와 띄어쓰기를 정규화합니다. 단일 질문이 확실히 맞으면 원문과 출처를 보여 주고, 여러 주제가 섞이면 선택지를 돌려줍니다. 요금이나 이용 조건은 운영자가 검토한 원문을 사용하세요.
- 계정 1개를 쓰는 소규모 단일 서버용입니다. 운영 키를 다른 사람에게 배포하지 마세요. 여러 상담원에게 각기 다른 권한이나 감사 기록이 필요하다면 별도 인증·권한 체계가 필요합니다.

### 설정

예시를 참고해 서버 전용 환경 변수를 지정합니다. `.env` 파일은 자동으로 읽지 않습니다. 사용할 때는 `node --env-file=.env tools/admin.mjs`, `node --env-file=.env server.mjs`처럼 같은 설정으로 실행하세요. 키는 브라우저 번들, 설치 코드, 소스 관리에 넣지 않습니다.

| 변수 | 기본값과 용도 |
| --- | --- |
| `SITE_NAME` | 답장. 서비스 표시 이름, 최대 24자 |
| `HOST` · `PORT` | 127.0.0.1 · 4000 |
| `PUBLIC_ORIGIN` | 외부에 노출되는 정확한 HTTPS 출처. 경로와 마지막 빗금은 제외 |
| `EMBED_ORIGINS` | 상담창을 허용할 HTTPS 출처를 쉼표로 구분. 기본은 같은 사이트 |
| `TRUST_PROXY_IP` | 직접 연결을 수락하는 신뢰할 프록시 IP 한 개. 기본은 연결 상대 주소로 제한 |
| `DATA_DIR` | ./data. DB 및 운영 키의 SHA-256 보관 폴더 |
| `RETENTION_DAYS` | 마지막 활동 후 30일, 1~365일 |
| `DAPJANG_ADMIN_KEY` | 선택. 무작위 32자 이상의 키를 서버 환경에서 공급하면 파일보다 먼저 적용 |
| `ENABLE_AI` · `OPENAI_API_KEY` | 기본 꺼짐. true와 서버 키를 함께 설정해야 사용 가능 |
| `OPENAI_MODEL` · `AI_DAILY_LIMIT` | [gpt-6-luna](https://developers.openai.com/api/docs/models/gpt-6-luna/), UTC 하루 50회. 전송 실패와 검토 거절도 할당량에 포함 |

운영 키를 분실했을 때는 서버를 정지한 뒤 `operator.sha256`만 비공개 보관 위치로 이동하고 `npm run admin`으로 새 키를 발급하세요. 환경 변수로 공급 중이라면 해당 변수를 교체합니다. 재시작하면 이전 키가 무효가 됩니다. 기존 문의와 문서는 유지됩니다. 운영 탭은 새로고침하거나 30분간 조작하지 않으면 키를 잊습니다.

### 사이트에 붙이기

1. 상담 서버에 `PUBLIC_ORIGIN=https://help.example.org`와 `EMBED_ORIGINS=https://shop.example.org`를 설정해 재시작합니다.
2. 운영 화면에서 ‘위젯 설치’를 열어 채널을 선택합니다. 가게 사이트의 HTML에 아래처럼 추가합니다.

```html
<script defer src="https://help.example.org/widget.js" data-bot="support"></script>
```

버튼을 누를 때만 별도 프레임을 불러옵니다. 접었다 다시 열면 같은 페이지에서 대화가 유지됩니다. 스크립트 허용이 어려운 환경에서는 `/widget?bot=dev` 같은 주소를 제목이 있는 iframe 또는 별도 링크로 제공합니다. 호스트 페이지의 CSP가 상담 서버를 허용해야 합니다. 인라인 스타일 제약이 있으면 호스트에서 발급한 nonce를 스크립트에 적용하거나 iframe 자체를 사용하세요.

## 운영 방식과 한계

**개인정보**. 일반 채팅은 최근 40회만 화면 메모리에 둡니다. 문의 작성 시 제목과 새로 입력한 내용을 고객의 동의 후 SQLite에 저장합니다. 연락처와 주문번호를 요구하지 않습니다. 전화번호 등 일부 형식은 채팅에서 걸러지지만 완전한 개인정보 제거 장치로 간주하지 마세요. 실제 문의를 받기 전에 운영 주체, 보관 기간, 처리 목적, 이용자 권리를 알리고 관련 절차를 준비하세요.

**조회 코드**. URL에는 넣지 않습니다. 브라우저에서 난수로 생성하고 서버에는 해시만 저장합니다. 코드를 가진 사람은 문의와 답변을 읽거나 삭제할 수 있습니다. 내려받은 텍스트 파일도 비공개로 보관하세요. 종료된 문의는 읽기만 가능하고 고객이 삭제할 수 있습니다. 기한이 지나면 조회를 막고 기동 시점과 한 시간마다 정리합니다. 백업이나 파일 시스템 수준의 사본까지 자동 삭제되지는 않습니다.

**외부 AI 선택**. 설정을 켜도 일반 질문은 내부 자료만 씁니다. 불확실한 질문에서 사용자가 ‘AI에 물어보기 → 동의하고 보내기’를 누르면 이번 질문을 [OpenAI 검토 API](https://developers.openai.com/api/docs/guides/moderation/)로 보냅니다. 통과하면 질문과 관련 공개 자료를 [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create/)에 `store: false`로 전송합니다. [스트리밍](https://developers.openai.com/api/docs/guides/streaming-responses/)으로 출력하며 과거 대화·조회 코드·상담 티켓은 보내지 않습니다. 외부 처리와 API 비용이 발생할 수 있습니다. 모델은 부정확한 내용을 말할 수 있고 생성 도중 출력은 사전 검토되지 않습니다. 실제 모델과 설정 조합은 운영 전 별도로 평가하세요.

**인터넷에 연결하기 전**. HTTPS 프록시 뒤에서만 공개하세요. 허용한 출처와 Host 헤더가 같아야 합니다. 프록시가 임의의 전달 헤더를 버리고 직접 확인한 연결 주소를 넣는 경우에만 `TRUST_PROXY_IP`를 지정합니다. 본문·Authorization 헤더와 응답을 수집하는 로그를 끕니다. API 제한은 서버 한 프로세스 기준입니다. 문의는 IP당 시간당 8건, AI는 분당 6건입니다. 공용망에서는 제한을 공유할 수 있습니다. 추가 트래픽 제한과 모니터링은 프록시에서 설정하세요.

### Docker와 백업

```bash
docker build -t dapjang:1 .
docker run --name dapjang -p 127.0.0.1:4000:4000 \
  --env-file .env.production -v dapjang_data:/srv/data -v dapjang_backups:/srv/backups \
  --security-opt no-new-privileges --cap-drop ALL --read-only dapjang:1
```

`.env.production`에는 실제 `PUBLIC_ORIGIN`과 안전하게 생성한 `DAPJANG_ADMIN_KEY`를 지정합니다. 이미지의 `HOST=0.0.0.0`, `PORT=4000`, `DATA_DIR=/srv/data`는 유지하세요. HTTPS 프록시는 공개 Host를 유지하고 채팅 응답 버퍼링을 끕니다. 헬스체크는 `/healthz`입니다. 단일 쓰기 인스턴스와 영속 로컬 볼륨만 지원합니다. 네트워크 파일 시스템에 DB를 두지 마세요.

- `npm run backup` 또는 `docker exec dapjang node tools/backup.mjs`가 라이브 DB 사본을 만들고 무결성과 관계를 검사합니다. `BACKUP_DIR` 기본값은 `./backups`입니다. 백업은 평문입니다. 별도 접근 제어와 암호화, 보존 기한을 적용합니다.
- 복구할 때는 서버를 정지하고 현재 데이터 폴더 전체를 먼저 보존합니다. 비어 있는 새 폴더에 검증된 사본을 `dapjang.sqlite` 이름으로 넣습니다. 예전 `-wal`, `-shm` 파일을 섞지 않습니다. 새 `DATA_DIR`에 운영 키를 다시 설정하고 비공개 환경에서 문의 건수, 내용, 공개 문서를 확인한 후 서비스로 전환합니다.
- 구버전 `logs/chat.log`는 읽거나 이관하지 않습니다. 예전 로그에 원문이 들어 있을 수 있으므로 별도 확인하고 정책에 맞게 정리하세요.

## 개발 및 검증

```bash
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

기존 Chrome은 `PLAYWRIGHT_CHANNEL=chrome`을 지정할 수 있습니다. 브라우저 테스트가 루프백 41472·41473 포트를 쓰므로 프록시를 사용한다면 `NO_PROXY=127.0.0.1,localhost`를 지정합니다. 테스트는 격리된 DB와 모의 AI를 사용합니다.

`POST /api/chat`은 `{ "bot": "support", "message": "배송비가 얼마인가요?" }`에 답변, 출처 유형과 문서 ID를 반환합니다. `POST /api/chat/stream`은 UTF-8 텍스트와 `X-Answer-Source`, `X-Article`를 보냅니다. 기존 템플릿의 임의 봇 파일명, 외부 출처 호출, 브라우저별 userId 로그와 클라이언트 history 전달은 제거했습니다. 다른 사이트에는 위젯을 사용하세요. 상담 API 예제는 [HTTP 검사](tests/http.test.mjs), 실제 사용 과정은 [브라우저 검사](e2e/desk.spec.mjs)에 있습니다.

MIT 라이선스는 [LICENSE](LICENSE)를 참고하세요.
