# 위키 (나무위키 스타일 위키)

HTML + CSS + JS(ES 모듈)만으로 만든 위키입니다. 빌드 과정이 없습니다.
- 문서: **Firebase Firestore**
- 이미지: **Supabase Storage**
- 로그인: **Firebase Auth** (이메일/비밀번호, 지정한 계정만, 회원가입 없음)

```
index.html    문서 보기      index.html?w=제목 (&rev=n 이전 판)
edit.html     편집 페이지    edit.html?w=제목 (&section=n 문단 편집)
login.html    로그인
history.html  역사 (판 목록, 되돌리기)
all.html      모든 문서 / 검색 결과
css/style.css 스킨
js/config.js  ← 설정 (관리자 UID, Supabase URL/키)
firestore.rules, supabase/setup.sql  ← 보안 규칙
tests/        로컬 서버, Playwright 테스트
```

---

## 1. Firebase 설정

### 1-1. 편집 계정 만들기
1. [Firebase 콘솔](https://console.firebase.google.com) → 프로젝트 `wiki-22437`
2. **Authentication → 시작하기 → Sign-in method → 이메일/비밀번호 → 사용 설정**
3. **Authentication → Users → 사용자 추가**: 편집에 쓸 이메일과 비밀번호를 입력합니다.
4. 목록에 나온 **사용자 UID**를 복사합니다. (예: `Xk3...9aQ2`)
5. (권장) **Authentication → 설정 → 사용자 작업**에서 "가입(계정 생성) 허용"을 끕니다. 그러면 다른 사람이 API로 직접 가입할 수도 없습니다. (가입하더라도 아래 규칙 때문에 편집은 못 합니다.)

### 1-2. UID 넣기 (세 곳 모두 같은 값)
| 파일 | 바꿀 곳 |
|---|---|
| `js/config.js` | `ADMIN_UIDS = ['YOUR_ADMIN_UID']` |
| `firestore.rules` | `request.auth.uid in ['YOUR_ADMIN_UID']` |
| `supabase/setup.sql` | `array['YOUR_ADMIN_UID']` |

> UID를 모르겠다면: 사이트에서 로그인한 뒤 오른쪽 위 사람 아이콘을 누르면 UID와 "UID 복사" 버튼이 나옵니다.

### 1-3. Firestore 만들기 + 규칙 배포
1. 콘솔 → **Firestore Database → 데이터베이스 만들기** (프로덕션 모드, 위치 `asia-northeast3 (서울)` 권장)
2. Firestore → **규칙** 탭에 `firestore.rules` 내용을 붙여넣고 **게시**

규칙 요약:
- 읽기: 누구나
- 쓰기: `ADMIN_UID` 계정만, 매번 `rev`가 정확히 1씩 증가해야 하고, 같은 트랜잭션에서 `revisions/{rev}` 기록이 함께 저장되어야 함
- 역사(revisions): 추가만 가능, 수정·삭제 불가
- 문서 삭제 = `deleted: true`인 새 판 저장 (역사가 남고 다시 만들 수 있음)

---

## 2. Supabase 설정 (처음부터)

1. <https://supabase.com> 가입 → **New project**
   - Name: 아무거나 (예: `wiki`), Database Password: 아무거나(보관), Region: **Northeast Asia (Seoul)**
2. **Firebase Auth 연결** (Firebase 로그인 토큰을 Supabase가 믿게 하는 설정)
   - Supabase 대시보드 → **Authentication → Sign In / Providers → Third-Party Auth → Add provider → Firebase**
   - Firebase Project ID: `wiki-22437` 입력 → 저장
3. **버킷 + 정책 만들기**
   - **SQL Editor → New query**에 `supabase/setup.sql` 전체를 붙여넣고 (UID를 바꾼 뒤) **Run**
   - 마지막 결과에 `wiki-images ...` 정책 4개가 보이면 성공
   - **Storage** 메뉴에 `wiki-images` 버킷(Public)이 생깁니다.
4. **URL과 키 넣기**
   - **Project Settings → API** (또는 상단 **Connect** 버튼)
   - `Project URL` → `js/config.js`의 `SUPABASE_URL`
   - `anon public` 키 (또는 새 `Publishable key`) → `SUPABASE_ANON_KEY`
   - ⚠️ `service_role` / `secret` 키는 **절대** 넣지 마세요. 브라우저에 공개됩니다.

동작 방식: 편집 페이지에서 이미지를 올리면 supabase-js가 Firebase ID 토큰을 함께 보냅니다.
Firebase 토큰에는 `role` 값이 없어서 Supabase는 `anon` 역할로 처리하지만, 서명이 검증된 토큰 내용(`sub`, `iss`, `aud`)은
`auth.jwt()`로 읽을 수 있습니다. 정책이 이것을 확인해서 **지정한 UID만 업로드·수정·삭제**할 수 있게 합니다. 보기는 누구나 됩니다.

---

## 3. 실행

ES 모듈을 쓰기 때문에 파일을 더블클릭(`file://`)하면 동작하지 않습니다. 로컬 서버로 여세요.

```
node tests/serve.js        →  http://localhost:5500
```
(VS Code Live Server, `npx serve` 등도 됩니다.)

배포가 필요하면 이 폴더를 그대로 아무 정적 호스팅(GitHub Pages, Netlify, Firebase Hosting 등)에 올리면 됩니다.

처음 접속하면 "대문" 문서가 없다고 나옵니다. 로그인한 뒤 **[새 문서 만들기]**를 누르면 됩니다.

---

## 4. 문법 (요약)

| 문법 | 결과 |
|---|---|
| `# 대제목`, `## 소제목`, `### 세부 제목` … `######`, `#! 접힌 제목` | 문단 (자동 번호, 목차, 접기). 옛 문법 `== 제목 ==`, `==# 접힌 제목 #==` 도 그대로 됨 |
| `'''굵게'''` `''기울임''` `__밑줄__` `~~취소~~` `^^위^^` `,,아래,,` | 글자 꾸밈 |
| `[[문서]]` `[[문서\|표시]]` `[[문서#s-1]]` `[[https://…\|링크]]` | 링크 (없는 문서는 빨간색) |
| `[[분류:이름]]` | 분류 |
| `[[파일:uploads/…png\|width=300&align=center]]` | 이미지 (편집기의 "이미지" 버튼, 끌어다 놓기, 붙여넣기로 올리면 자동 삽입) |
| `[* 각주]` `[각주]` `[목차]` `[br]` `[clearfix]` | 각주, 목차 |
| `{{{#red 글자}}}` `{{{+1 크게}}}` `{{{-1 작게}}}` `{{{문법 무시}}}` | 색/크기 |
| `{{{#!folding [ 펼치기 · 접기 ]` … `}}}` | 접기 |
| `{{{#!wiki style="background:#000;color:#fff"` … `}}}` | 스타일 박스 (안전한 CSS 속성만 허용) |
| `\|\| a \|\| b \|\|`, `<bgcolor=#eee>` `<-2>` `<\|2>` `<:>` `<tablewidth=100%>` `<tablealign=right>` | 표 |
| ` * 항목`, ` 1. 항목`, `> 인용`, `----`, `##주석` (## 뒤에 공백 없이) | 목록, 인용, 구분선, 주석 |

### 틀 (include)

`[include(틀:이름, 키=값, 키=값)]` 로 틀을 불러옵니다. 틀 문서 안에서는 `@키@` 또는 `@키=기본값@` 자리에 값이 들어가고,
`{{{#!if 키 != null` … `}}}` 부분은 그 값을 넘겼을 때만 보입니다. 편집기의 **틀** 버튼을 누르면 예시가 들어갑니다.

긴 내용은 여러 줄로 씁니다. 각 줄을 `키=` 로 시작하면 새 값이고, 그 밑의 줄들은 그 값에 이어집니다. 마지막 줄은 `)]` 만 씁니다.
(한 줄로 쓸 때만 값 안의 쉼표를 `\,` 로 씁니다.)

```
[include(틀:성능
장점=
 * '''장점 제목'''
  * 장점 설명
단점=
 * '''단점 제목'''
  * 단점 설명
)]
```

| 기본 틀 | 내용 | 주요 값 |
|---|---|---|
| `틀:관련 문서` | 빨간 "마피아42 관련 문서" 상자 + 접기 | 제목, 강조, 문서, 색, 로고 |
| `틀:직업 목록` | 금색 "로고 \| 마피아42 직업 목록" 상자. 펼치면 **직업 정보 틀을 쓴 문서가 팀별 카드로 자동 표시** | 제목, 강조, 색, 로고 |
| `틀:직업 정보` | 오른쪽 정보 상자 (아이콘, 일러스트, 대사, 성우정보) | 이름, 영문, **팀**, 정보, 대사, 아이콘, 일러스트, **카드**, **클래식**, **2인**, 내용 |
| `틀:성능` | 초록 장점 / 빨강 단점 표 | 장점, 단점 |
| `틀:직업별 상호작용` | 일러스트 + 마피아팀/시민팀/교주팀 칸 | 이름, 일러스트, 마피아팀, 시민팀, 교주팀 |
| `틀:상성` | 매우 우세 · 우세 · 균형 · 불리 · 매우 불리 칸 | 이름, 일러스트, 각 단계, "단계 대상" (예: `매우 우세 대상=`) |
| `틀:대사` | VOICE 상자 + 빨간 제목 칸 최대 8개 | 스킨, 제목1~8, 내용1~8 |

- **직업 목록 자동 표시:** 문서에 `[include(틀:직업 정보 … 팀=마피아팀 …)]` 가 있으면 직업 목록의 그 팀 줄에 카드가 생깁니다.
  팀 순서는 마피아팀 → 시민팀 → 교주팀 → 그 밖의 팀 → 기타(팀을 안 적은 문서)입니다.
  카드 그림은 `카드=`(없으면 `일러스트=`, 그것도 없으면 실루엣), `클래식=O` 는 클래식 표식, `2인=O` 는 이름 뒤 ² 입니다.
- 칸 안에서 줄을 나눌 때(상호작용, 상성)는 `----` 를 씁니다.
- 그림은 `img/…` (사이트에 들어 있는 그림), `https://…`, 또는 직접 올린 `uploads/…` 경로를 씁니다.
  `img/mafia42-logo.webp`, `img/mafia42-classic.webp` 는 원본 문서에서 받은 공식 로고/표식입니다 (저작권은 게임 제작사에 있음).
- 기본 틀은 `js/templates.js` 에 들어 있고, 같은 이름의 문서를 편집해 저장하면 그 내용이 대신 쓰입니다.

모든 입력은 HTML 이스케이프되고, style·URL은 허용 목록으로 걸러집니다 (`<script>`, `javascript:`, `url()` 차단).

---

## 5. 테스트

```
npm i -D playwright
npx playwright install chromium
node tests/e2e.js
```
메모리 안의 가짜 백엔드(`window.__WIKI_MOCK__`, 테스트에서만 주입)로 로그인, 편집, 저장, 이미지 업로드, 문단 편집,
역사, 권한, 접기 애니메이션, 각주 팝업, 검색, 모바일 레이아웃 등 38개 항목을 확인하고 `tests/out/`에 스크린샷을 남깁니다.
