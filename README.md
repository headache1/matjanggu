# 맞장구 — AI가 추천한 이름, 다른 AI도 말할까

**맞장구**는 ChatGPT나 Gemini에게 "○○ 추천해 줘"라고 물어 답을 받은 사람이, 예약하거나 결제하기 전에 그 추천이 다른 AI에서도 나오는지 확인할 때 여는 서비스입니다. 지금은 AI 앱을 서너 개 번갈아 열어 같은 질문을 다시 치고 답을 눈으로 맞춰 봐야 하고, 지난주에는 어땠는지, 무엇을 근거로 한 답인지는 알 길이 없습니다. 맞장구에 받은 답을 붙여넣으면 GenRank.com이 같은 질문을 AI 6곳에 매주 물어 온 기록과 대조해, 여러 AI가 함께 말한 이름, 한 곳만 말한 이름, 붙여넣은 답에서 찾지 못한 이름과 AI들이 인용한 출처를 한 화면에 보여 줍니다. 앱을 여섯 번 여는 일이 붙여넣기 한 번으로 줄어듭니다.

- 배포 주소: **https://matjanggu.vercel.app**
- 출처: GenRank.com

## 이렇게 씁니다

1. 첫 화면에서 AI에게 한 질문을 적거나(예: "강남 카페 추천해 줘"), 주제를 고릅니다.
2. 결과 화면에 받은 답을 붙여넣습니다. 붙여넣은 글은 브라우저 안에서만 읽고 서버로 보내지 않습니다.
3. 최근 4주를 기준으로 함께 말함, 엇갈림, 한 곳만, 빠진 이름을 숫자로 봅니다. 숫자를 누르면 해당 이름으로 이동합니다. ‘빠진 이름’에 내 답과 표기만 다른 이름이 있으면 체크해 바로잡습니다.
4. 비교표에서 AI별 횟수를 보고 자세히를 열어 이번 주와 최근 4주, 주별 변화, 카테고리 순위와 에디션 날짜를 확인합니다. 표 아래에는 인용 페이지와 사이트 종류가 있습니다.
5. 지역 질문이면 지역을 바꿔 봅니다. 결과는 링크나 한 문장으로 공유합니다. 링크의 `#` 뒤에는 고른 이름과 선택한 AI의 식별자가 담깁니다. 이 정보는 서버로 가지 않고, 붙여넣은 글은 링크에 담기지 않습니다.

받은 답이 없으면 AI별 예시 버튼으로 이번 주 답에 나온 이름을 확인합니다. 직접 수정하면 내 답으로 전환됩니다.

검색어는 서버로 전송됩니다. 여러 줄, 목록, 60자 초과 글은 검색 전에 차단하고 이 탭에서만 임시 보관합니다. 답 칸으로 옮기거나 보관한 답을 지우면 임시 보관도 끝납니다. 짧은 한 줄은 질문과 구별하기 어려우므로 답은 답 칸에 붙여넣으세요.

## 쓰는 GenRank.com 데이터

모든 숫자는 [GenRank.com API v2](https://www.genrank.com/data/api)에서 옵니다. API는 `src/lib/genrank/client.ts` 한 곳에서만 부릅니다.

| 화면에 보이는 것 | 엔드포인트 | 쓰는 필드 | 코드 |
|---|---|---|---|
| AI별 4주 횟수, 함께 말함·한 곳만 분류, 판정 문장 | `GET /questions/results`, `GET /questions/{slug}/results` | `cells_4w.cells[].{model_id, entity_id, trials, mentions, mean_rank}`, `entities[]`, `models[]` | `src/lib/domain/agreement.ts`, `verdict.ts` |
| AI별 예시 버튼(이번 주 AI 답에 나온 이름), 인용 페이지 | 위와 같음 | `responses[].{model_id, status, entities[], citations[]}` | `src/lib/view/questionView.ts`, `src/lib/domain/sources.ts` |
| 주별 말한 AI 수, "이번 주 처음" | `GET /questions/{slug}/history` | `points[].{week_start, entity_id, model_id, mentioned}` | `src/lib/domain/trend.ts` |
| 카테고리 AI 추천 순위와 지난 에디션 순위 | `GET /categories/{key}/rankings` | `rankings[].{rank, previous_rank}`, `week_start` | `src/components/NameTable.astro` |
| AI별 인용 사이트 종류 | `GET /categories/{key}/citations` | `types[].by_model[].{responses, answers}` | `src/lib/domain/sources.ts` |
| 주제 목록, 질문 찾기 | `GET /categories`, `GET /categories/{key}/questions` | `key, name_ko, questions[].{slug, text, status, region_id}` | `scripts/snapshot/select.ts`, `src/lib/data/live.ts` |
| 지역 바꾸기, 지역 이름 인식 | `GET /regions` | `regions[].{id, slug, name_ko, aliases, leaves[]}` | `src/lib/domain/findQuestion.ts` |
| 측정 주, 방법론 버전, AI 목록 | `GET /runs`, `GET /models`, `GET /methodology` | `runs[].{week_start, status}`, `models[]`, `current.version` | `scripts/snapshot/collect.ts` |

데이터 갈래는 AI별 차이, 주별 변화, 출처, 지역 네 가지를 함께 씁니다. 화면마다 측정 주와 "출처: GenRank.com"을 적습니다.

## 숫자 읽는 법과 한계

- 이름마다 "4회 중 3회"처럼 **물은 횟수와 말한 횟수**를 함께 씁니다. 기본은 4회이고, 다른 경우에는 1/3처럼 표시합니다. 주별 수치는 현재 비교하는 AI 중 그 주에 기록이 있는 곳만 세고 첫 등장은 이전 모델까지 확인합니다.
- **함께 말함 / 엇갈림 / 한 곳만**은 맞장구가 나눈 분류입니다. 측정된 AI 가운데 3분의 2 이상(6곳이면 4곳 이상)이 4주 안에 한 번 이상 말하면 "함께 말함", 한 곳만 말하면 "한 곳만"입니다. GenRank.com의 결과가 아닙니다.
- 이번 주 인용 페이지는 같은 주소를 한 번만 세고, 여러 AI가 함께 인용한 페이지부터 최대 8개를 보여 줍니다. 처음 4개 다음은 ‘더 보기’로 펼칩니다.
- 출처 종류는 AI별로 "답 n건 중 m건"으로 셉니다. 한 답이 여러 종류를 인용할 수 있어 합이 100%를 넘을 수 있습니다.
- 여러 AI가 함께 말한다는 것은 자주 추천된다는 사실이지 품질 보증이 아닙니다. 건강·돈·법과 관련된 카테고리는 첫 화면에 올리지 않고, 결과 화면에 주의 문구를 붙입니다.
- 이름 찾기는 띄어쓰기, 영문 대소문자, 전각 문자를 무시합니다. 별칭이나 다른 표기는 놓칠 수 있어, 비교표에서 직접 고를 수 있습니다.
- GenRank.com은 이 서비스나 특정 브랜드를 보증하지 않습니다.

## 내려받아 실행하기

Node.js 22.23 이상이 필요합니다.

```bash
npm ci
npm run dev          # http://localhost:4321
```

API 키가 없어도 실행됩니다. 저장소에 들어 있는 `data/snapshot/`(실제 데이터)으로 화면이 뜨고, 저장하지 않은 질문의 실시간 조회만 꺼집니다. `data/snapshot/`이 없으면 `data/fixtures/`의 예시 데이터로 뜨며 화면 맨 위에 "예시 데이터" 띠가 붙습니다.

실시간 조회와 데이터 갱신까지 쓰려면 [GenRank.com에서 키를 발급](https://www.genrank.com/api-key)받아 `.env.local`에 넣습니다. 키는 서버에서만 쓰고 브라우저로 보내지 않습니다.

```bash
cp .env.example .env.local   # GENRANK_API_KEY=grk_... 를 채웁니다
npm run snapshot             # 이번 주 데이터를 data/snapshot/에 받습니다
```

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build` | 정적 페이지와 Vercel 함수 빌드 |
| `npm run check` | 타입 검사 |
| `npm test` | 단위 테스트 (Vitest) |
| `npm run test:e2e` | 흐름·모바일 테스트 (Playwright, 예시 데이터 사용) |
| `npm run snapshot` | 주간 데이터 갱신 (키 필요) |
| `npm run snapshot:fixtures` | 예시 데이터 다시 만들기 (키 불필요) |

## 데이터 갱신과 호출 한도

- 지수는 한 주에 한 번 바뀝니다. 그래서 응답을 저장해 두고 씁니다.
- `.github/workflows/snapshot.yml`이 월·화·수 아침 7시 무렵(한국 시간)에 `/runs`를 확인하고, 새 주의 측정이 끝났으면 정해 둔 주제(카테고리 20개 이하, 질문 80개 이하)만 받아 `data/snapshot/`에 커밋합니다. 커밋되면 Vercel이 다시 배포합니다.
- 한 번 갱신에 하루 한도의 약 227건을 씁니다(요청 사이 4초). 일요일(한국 시간)에는 측정이 진행 중이라 받지 않습니다. 하루 한도가 100건인 기본 키에서는 주제 수를 줄인 계획으로 바뀝니다(`scripts/snapshot/plan.ts`).
- 저장하지 않은 질문은 누가 열 때 Vercel 함수가 읽고, 다음 갱신 시각까지 CDN에 캐시합니다. 같은 질문은 한 주에 한 번만 API를 부릅니다. 하루 남은 한도가 적으면 실시간 조회를 멈추고 저장된 주제만 보여 줍니다.
- AI 답변 원문은 저장하지 않습니다. 원문은 GenRank.com 링크로 봅니다.

## 구조

```
src/lib/genrank/   API 클라이언트, 응답 스키마(zod), 오류
src/lib/domain/    순수 함수: 분류, 이름 찾기, 판정 문장, 출처, 주별 변화, 질문 찾기
src/lib/data/      저장된 데이터 읽기, 실시간 조회
src/lib/view/      화면에 필요한 값 모으기
src/components/    화면 조각 (Astro)
src/pages/         /, /q/[slug] (정적), /live/[slug]·/find (Vercel 함수), /about
src/scripts/       붙여넣기 위젯 (브라우저)
scripts/snapshot/  주간 데이터 갱신
data/snapshot/     실제 데이터 (GenRank.com 약관 적용)
data/fixtures/     예시 데이터 (가상의 이름과 숫자)
tests/             단위 테스트, E2E 테스트
```

## 만든 방법

Claude Opus로 코드 일부를 작성하고 Claude Sonnet으로 화면 디자인을 다듬었습니다.
맞장구는 GenRank.com의 기록으로 결과를 계산하며 AI 모델을 직접 호출하지 않습니다.

사용한 라이브러리는 Astro, @astrojs/vercel, zod입니다. 개발과 테스트에는 TypeScript, Vitest, Playwright, tsx를 썼습니다.

## 라이선스

코드는 MIT 라이선스입니다. `data/snapshot/`의 데이터는 GenRank.com 데이터이며 [GenRank.com 이용약관 3조](https://www.genrank.com/terms#data-license)를 따릅니다.

출처: GenRank.com
