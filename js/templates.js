// js/templates.js — 틀(include) 기능과 기본 틀
//
// 사용법:  [include(틀:관련 문서, 제목=마피아, 강조=42)]
//   - 틀 문서 안에서는 @키@ 또는 @키=기본값@ 으로 값을 받습니다.
//   - 값 안에 쉼표를 넣으려면 \, 로 씁니다.
//   - 긴 내용은 여러 줄로 쓸 수 있습니다. 첫 줄은 [include(틀:이름 으로 시작하고,
//     각 줄을 "키=값" 으로 시작하며(다음 줄들은 그 값에 이어 붙음), 마지막 줄은 )] 만 씁니다.
//     여러 줄로 쓸 때는 쉼표를 \, 로 바꿀 필요가 없습니다.
//   - 틀 안의 {{{#!if 키 != null … }}} 부분은 그 키를 넘겼을 때만 보입니다. (== null 은 반대)
//   - 같은 이름의 문서가 위키에 있으면 그 문서를, 없으면 아래 기본 틀을 씁니다.
//     (기본 틀 문서를 편집해서 저장하면 그때부터는 저장한 내용이 쓰입니다.)

import { esc, docHref, imageSrc } from './namumark.js';

const LOGO = 'img/mafia42-logo.webp';
const CLASSIC = 'img/mafia42-classic.webp';

/* ----------------------------------------------------------- 틀 조각 */

// 직업별 상호작용 / 상성 상자의 색 제목 칸 하나 (제목 띠 + 검은 내용 칸)
const colorSection = (key, label, color, extra = '') => `{{{#!if ${key} != null
{{{#!wiki style="width:100%;margin:2px 0px 5px 0px;text-align:left"
{{{#!wiki style="border:2px solid #C19240;margin-bottom:5px;background-color:${color}"
{{{#!wiki style="padding:10px 0px 3px 13px;font-size:1.7em;line-height:1.5;color:#fff"
'''@${key}_제목=${label}@'''
}}}
{{{#!wiki style="padding:10px;max-width:100%;font-size:0.8em;letter-spacing:-0.8px;background-color:#040404;color:#F0F0F2"
${extra}@${key}@
}}}
}}}
}}}
}}}`;

// 상성의 "상호작용 대상 직업" 줄
const targetRow = (key) => `{{{#!if ${key} 대상 != null
{{{#!wiki style="margin-bottom:6px"
{{{#!wiki style="color:#fff;font-size:0.9em"
'''상호작용 대상 직업'''
}}}
{{{#!wiki style="padding:4px 6px;background-color:#0F0F0F;font-size:0.8em"
@${key} 대상@
}}}
}}}
}}}
`;

// 직업별 상호작용 / 상성 공통 바깥 틀 (왼쪽 일러스트 + 오른쪽 색 제목 칸들)
const sideFrame = (caption, sections) => `{{{#!wiki style="clear:both;margin:0 auto;padding:2px;max-width:100%;text-align:center;font-size:1.2em;border:2px solid #909090;border-radius:4px;letter-spacing:-0.8px;background-color:#fff"
{{{#!wiki style="background-color:#100503;padding:12px 5px 5px 5px;color:#ECE8E1"
{{{#!wiki style="display:inline-block;width:260px;max-width:100%;border:4px solid #D9D1BE;margin-bottom:1%;vertical-align:top;margin-right:2%;background-color:#0F0F0F"
[[파일:@일러스트@|width=100%]]
{{{#!wiki style="background-color:#D9D1BE;color:#100503;line-height:1.6"
@이름=이름@의[br]${caption}
}}}
}}}
{{{#!wiki style="display:inline-block;max-width:600px;width:100%;vertical-align:top;text-align:left;color:#cad3de"
${sections}
}}}
}}}
}}}`;

// 대사 틀의 제목 칸 하나
const voiceSection = (n, def) => `{{{#!if 제목${n} != null
{{{#!wiki style="margin-top:4px;border:1px solid @색=#b20001@;border-radius:6px;background:#0F0F0F;overflow:hidden;text-align:left"
{{{#!wiki style="padding:0px 10px;background:@색=#b20001@;color:#FFFFFF"
'''@제목${n}=${def}@'''
}}}
{{{#!wiki style="padding:10px;font-size:0.78em;letter-spacing:-0.8px;color:#F0F0F2"
@내용${n}= * 상황
  * 대사@
}}}
}}}
}}}`;

/* ----------------------------------------------------------- 기본 틀 */

// 원본 위키 틀의 구조와 스타일을 그대로 옮긴 기본 틀
export const BUILTIN = {
  // 상단 "○○ 관련 문서" 상자 (빨간 테두리, 접기)
  '틀:관련 문서': `{{{#!wiki style="clear:both;margin:0 auto 15px;padding:1px;max-width:750px;width:100%;text-align:center;font-size:1.2em;border:1.3px solid #000;border-radius:5px;letter-spacing:-0.8px;background-color:@색=#c21700@"
{{{#!wiki style="background-image:linear-gradient(to bottom, #0F0F0F, #0F0F0F 5%);border-radius:5px 5px 0px 0px;border:1px solid @색=#c21700@;padding:10px"
{{{#!wiki style="background-color:#100503;color:#ECE8E1;padding-top:7px"
[[파일:@로고=${LOGO}@|width=112]]
'''[[@문서=대문@|{{{#ffffff @제목=마피아@}}}{{{@색=#c21700@ @강조=42@}}}]] {{{#ffffff @부제=관련 문서@}}}'''
}}}
}}}
{{{#!wiki style="margin:3px;background:@색=#c21700@;max-width:100%;font-size:0.8em;text-align:center;color:#ffffff"
{{{#!folding [ 펼치기 · 접기 ]
{{{#!wiki style="margin:10px;background-color:#eeeeee;border-radius:6px;border:1px solid #fff;padding:0px 10px;text-align:center;color:#111111;word-break:keep-all"
||<tablewidth=100%><tablebgcolor=#ffffff><tablecolor=#aaaaaa><tablebordercolor=#eeeeee><bgcolor=#000000><width=20%> '''{{{#ffffff 분류 1}}}''' ||<color=#000000> [[문서 1|{{{#000000 문서 1}}}]] | [[문서 2|{{{#000000 문서 2}}}]] | [[문서 3|{{{#000000 문서 3}}}]] ||
||<bgcolor=#000000> '''{{{#ffffff 분류 2}}}''' ||<color=#000000> [[문서 4|{{{#000000 문서 4}}}]] | [[문서 5|{{{#000000 문서 5}}}]] ||
||<bgcolor=#000000> '''{{{#ffffff 분류 3}}}''' ||<color=#000000> [[문서 6|{{{#000000 문서 6}}}]] · [[문서 7|{{{#000000 문서 7}}}]] · [[문서 8|{{{#000000 문서 8}}}]] ||
}}}
}}}
}}}
}}}`,

  // 상단 "로고 | ○○ 직업 목록" 상자. 펼치면 "직업 정보" 틀을 쓴 문서들이 팀별 카드로 자동 표시됨
  '틀:직업 목록': `{{{#!wiki style="clear:both;margin:0 auto 15px;padding:1px;max-width:750px;width:100%;text-align:center;font-size:1.2em;border:1.3px solid #000;border-radius:5px;letter-spacing:-0.8px;background-color:@색=#bd9a5c@"
{{{#!wiki style="background-image:linear-gradient(to bottom, #0F0F0F, #0F0F0F 5%);border-radius:5px 5px 0px 0px;border:1px solid @색=#bd9a5c@;padding:10px"
{{{#!wiki style="display:flex;margin:0 0 5px;justify-content:center;align-items:center;gap:10px;background-color:#100503;color:#ECE8E1"
{{{#!wiki style="width:90px"
[[파일:@로고=${LOGO}@|width=100%]]
}}}
{{{#!wiki style="border-right:solid 1px #fff;height:40px"
}}}
{{{#!wiki style="text-align:left;font:1.2em/0.9 sans-serif;font-family:revert;color:@색=#bd9a5c@"
'''{{{#ffffff @제목=마피아@}}}@강조=42@'''
{{{-2 @부제=직업 목록@}}}
}}}
}}}
}}}
{{{#!wiki style="margin:3px;background:@색=#bd9a5c@;max-width:100%;font-size:0.8em;text-align:center;color:#ffffff"
{{{#!folding [ 펼치기 · 접기 ]
{{{#!wiki style="padding:5px 0px;color:#000;line-height:1.5"
[[파일:${CLASSIC}|width=15]] '''클래식 모드 등장 직업'''
'''² 2인 배정 직업'''
}}}
{{{#!wiki style="margin:0 5px 5px;background-color:#1e1e1e;border:2px solid @색=#bd9a5c@"
[직업목록]
}}}
}}}
}}}
}}}`,

  // 문서 오른쪽의 정보 상자 (아이콘, 이름, 일러스트, 대사, 성우정보)
  // 팀(마피아팀/시민팀/교주팀…)과 카드(대표 이미지), 클래식, 2인 값은 "직업 목록" 틀이 읽어 감
  '틀:직업 정보': `## 직업 목록용 값: 팀=@팀=@ 카드=@카드=@ 클래식=@클래식=@ 2인=@2인=@
{{{#!wiki style="width:500px;max-width:100%;margin:0 0 10px 10px;text-align:center;float:right"
{{{#!wiki style="border:2px solid @테두리=#949494@;border-radius:4px;background-color:#16151A"
{{{#!wiki style="margin:0 auto;padding:2px 2px;text-align:center;background-color:#ffffff"
{{{#!wiki style="display:flex;align-items:center;padding:10px 10px;font-size:1em;letter-spacing:-0.8px;background-color:#16151A;color:#F0F0F2;text-align:left;background-image:linear-gradient(225deg, @테두리=#949494@ 50px, transparent 50px);border:1px solid #b8b8b8"
{{{#!wiki style="flex:none;margin-left:1%;border:2px solid #DBDADD;border-radius:100px;padding:10px;width:84px;height:84px;overflow:hidden"
[[파일:@아이콘@|width=60]]
}}}
{{{#!wiki style="align-self:flex-start;padding:0px 15px;margin:18px 5px 5px;text-align:center"
'''{{{+2 {{{#ffffff @이름=이름@}}}}}}{{{#ffffff /}}}{{{-2 {{{#ffffff @영문=Name@}}}}}}'''
}}}
{{{#!wiki style="flex:none;align-self:flex-start;margin:5px 5px 5px auto;width:34px;height:33px;border-radius:50px;background-color:@포인트=#b20001@"
}}}
}}}
{{{#!wiki style="background-color:#16151A;color:#ECE8E1"
{{{#!wiki style="border:12px solid @일러스트테두리=#7E2321@;background-color:#000000"
{{{#!wiki style="min-height:120px"
[[파일:@일러스트@|width=100%]]
}}}
{{{#!wiki style="text-align:center;padding:6px 0;color:#fefefe"
{{{+1 @대사="대사가 들어가는 자리"@}}}
{{{#!if 팀 != null
@팀=팀@/@정보=나이/키@
}}}
{{{#!if 팀 == null
@정보=나이/키@
}}}
}}}
}}}
{{{#!wiki style="padding:6px 10px 6px 10px;font-size:0.9em;letter-spacing:-0.8px;background-color:#040404;color:#F0F0F2;text-align:left"
{{{#!wiki style="display:inline-block;width:20%;border-radius:3px;background-color:@포인트=#b20001@;color:#fff;text-align:center"
'''@항목=성우정보@'''
}}}
{{{#!wiki style="margin:2px 30px"
@내용=내용@
}}}
}}}
}}}
}}}
}}}
}}}`,

  // 성능: 초록 "장점" / 빨강 "단점" 표
  '틀:성능': `{{{#!wiki style="clear:both"
||<tablewidth=100%><bgcolor=#04B404><width=10%><:> '''{{{#ffffff @장점_제목=장점@}}}''' ||<bgcolor=#E3F6CE><width=90%>
{{{#!wiki style="padding:10px 0"
@장점= * '''장점'''
  * 설명@
}}}
||
||<bgcolor=#DF0101><:> '''{{{#ffffff @단점_제목=단점@}}}''' ||<bgcolor=#F8E0E0>
{{{#!wiki style="padding:10px 0"
@단점= * '''단점'''
  * 설명@
}}}
||
}}}`,

  // 직업별 상호작용: 왼쪽 일러스트 + 마피아팀/시민팀/교주팀 칸 (넘긴 팀만 보임, 줄 사이는 ----)
  '틀:직업별 상호작용': sideFrame('각 직업별 상호작용', [
    colorSection('마피아팀', '마피아팀', '#f29661'),
    colorSection('시민팀', '시민팀', '#719cd1'),
    colorSection('교주팀', '교주팀', '#a6a21d'),
  ].join('\n')),

  // 상성: 매우 우세 ~ 매우 불리 5단계 (넘긴 단계만 보임)
  '틀:상성': sideFrame('각 직업 별 상성', [
    ['매우 우세', '#4630ab'], ['우세', '#719cd1'], ['균형', '#6abd73'], ['불리', '#f29661'], ['매우 불리', '#F15F5F'],
  ].map(([k, c]) => colorSection(k, k, c, targetRow(k))).join('\n')),

  // 대사: VOICE 상자 + 빨간 제목 칸 최대 8개 (넘긴 칸만 보임)
  '틀:대사': `{{{#!wiki style="clear:both;margin:0 auto;padding:1px;max-width:100%;text-align:center;font-size:1.2em;border:1.3px solid #000;letter-spacing:-0.8px;background:#FFFFFF;border-radius:5px"
{{{#!wiki style="padding:1px;text-align:center;background-color:#0F0F0F;border-radius:5px;border:1px solid #0F0F0F"
{{{#!wiki style="display:flex;justify-content:space-between;align-items:flex-start;padding:5px 5px 0px 10px;letter-spacing:-0.8px"
{{{#e6b058 '''@머리말=VOICE@'''}}}
{{{#!if 스킨 != null
{{{#!wiki style="padding:0px 10px;border-radius:2px;color:#0a477d;background:#FFBBBC;font-size:0.76em"
@스킨@
}}}
}}}
}}}
{{{#!wiki style="background:#100503;padding:5px;color:#ECE8E1"
${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => voiceSection(n, ['게임시작', '능력 사용', '밤에서 낮이 될 때', '낮', '밤', '기타', '제목 7', '제목 8'][n - 1])).join('\n')}
}}}
}}}
}}}`,
};

/* 편집기의 "틀" 메뉴에서 넣는 예시 (여러 줄 틀은 예시가 있어야 쓰기 편함) */
export const EXAMPLES = {
  '틀:관련 문서': '[include(틀:관련 문서, 제목=마피아, 강조=42, 문서=마피아42)]',
  '틀:직업 목록': '[include(틀:직업 목록, 제목=마피아, 강조=42)]',
  '틀:직업 정보': `[include(틀:직업 정보
이름=이름
영문=Name
팀=시민팀
정보=23세/157cm
대사="대사가 들어가는 자리"
아이콘=
일러스트=
카드=
클래식=O
내용=성우 이름
)]`,
  '틀:성능': `[include(틀:성능
장점=
 * '''장점 제목'''
  * 장점 설명
단점=
 * '''단점 제목'''
  * 단점 설명
)]`,
  '틀:직업별 상호작용': `[include(틀:직업별 상호작용
이름=이름
일러스트=
마피아팀=
마피아를 대상으로 했을 때의 효과
----
다른 효과
시민팀=
시민을 대상으로 했을 때의 효과
)]`,
  '틀:상성': `[include(틀:상성
이름=이름
일러스트=
매우 우세 대상=직업1 · 직업2
매우 우세=
{{{#4630ab '''[직업1]'''}}} 설명
----
{{{#4630ab '''[직업2]'''}}} 설명
균형=
{{{#6abd73 '''[직업3]'''}}} 설명
매우 불리=
{{{#F15F5F '''[직업4]'''}}} 설명
)]`,
  '틀:대사': `[include(틀:대사
스킨=보이스 스킨
제목1=게임시작
내용1=
 * 게임을 시작할 때의 대사
제목2=능력 사용
내용2=
 * 능력을 쓸 때
  * 대사
)]`,
};

/* ----------------------------------------------------------- 틀 처리 */

/** {{{ 와 }}} 짝을 맞춰서 from 위치의 {{{ 에 대응하는 }}} 위치를 찾음 */
function braceEnd(s, from) {
  let depth = 0;
  for (let i = from; i < s.length; i++) {
    if (s.startsWith('{{{', i)) { depth++; i += 2; } else if (s.startsWith('}}}', i)) { if (--depth === 0) return i; i += 2; }
  }
  return -1;
}

/** {{{#!if 키 != null … }}} 처리. showAll = 틀 문서 자체를 볼 때(모든 칸을 보여 줌) */
function applyIf(text, params, showAll) {
  let out = '';
  let i = 0;
  for (;;) {
    const at = text.indexOf('{{{#!if ', i);
    if (at < 0) return out + text.slice(i);
    const end = braceEnd(text, at);
    const nl = text.indexOf('\n', at);
    if (end < 0 || nl < 0 || nl > end) { out += text.slice(i, at + 8); i = at + 8; continue; }
    const head = text.slice(at + 8, nl).trim();
    const m = /^(.+?)\s*([!=])=\s*null$/.exec(head) || [null, head, '!'];
    const key = m[1].trim();
    const has = Object.prototype.hasOwnProperty.call(params, key) && params[key] !== '';
    const show = showAll ? m[2] === '!' : m[2] === '!' ? has : !has;
    out += text.slice(i, at);
    if (show) out += applyIf(text.slice(nl + 1, end).replace(/\n$/, ''), params, showAll);
    i = end + 3;
    if (text[i] === '\n' && (out === '' || out.endsWith('\n'))) i++; // 지운 블록 자리에 빈 줄이 남지 않게
  }
}

/** 틀 안의 @키@ / @키=기본값@ 을 값으로 바꿈 (값이 없고 기본값도 없으면 빈칸) */
/**
 * 그림 값 다듬기: 틀의 그림 칸에는 파일 경로만 넣으면 되지만,
 * 이미지 버튼으로 넣은 [[파일:경로|옵션]] 을 그대로 넣어도 경로만 꺼내서 씀
 */
export const filePath = (v) => String(v ?? '').trim().replace(/^\[\[파일:([^|\]]*)(?:\|[^\]]*)?\]\]$/, '$1').trim();

export function applyParams(text, params = {}, { showAll = false } = {}) {
  const value = (k, def) => (Object.prototype.hasOwnProperty.call(params, k.trim()) ? params[k.trim()] : def ?? '');
  return applyIf(text, params, showAll)
    // [[파일:@키@…]] 자리: 값이 [[파일:…]] 이어도 경로만 넣음
    .replace(/\[\[파일:@([^@=\n]{1,40})(?:=([^@\n]*))?@/g, (m, k, def) => '[[파일:' + filePath(value(k, def)))
    .replace(/@([^@=\n]{1,40})(?:=([^@\n]*(?:\n[^@\n]*)*?))?@/g, (m, k, def) => {
    const key = k.trim();
    if (Object.prototype.hasOwnProperty.call(params, key)) return params[key];
    return def ?? '';
  });
}

/** 틀에서 쓰는 매개변수 [이름, 기본값] 목록 (편집기의 "틀" 메뉴에서 사용) */
export function paramList(text) {
  const map = new Map();
  for (const m of text.matchAll(/@([^@=\n]{1,40})(?:=([^@\n]*))?@/g)) {
    const k = m[1].trim();
    if (!map.has(k) || (map.get(k) === '' && m[2])) map.set(k, m[2] ?? '');
  }
  return [...map];
}

/** 틀을 불러오는 [include(…)] 한 줄 만들기 */
export function includeSnippet(title, text) {
  const args = paramList(text).map(([k, v]) => `${k}=${v.replace(/,/g, '\\,')}`);
  return `[include(${[title, ...args].join(', ')})]`;
}

/** 편집기에 넣을 틀 예시 (기본 틀은 준비된 예시, 그 밖에는 매개변수 한 줄) */
export const templateSnippet = (title, text) => EXAMPLES[title] || includeSnippet(title, text);

/** 한 줄 값 다듬기: 앞뒤 공백을 지우되, " * 항목" 처럼 목록으로 시작하면 앞 공백 하나는 남김 */
const keepList = (v) => (/^\s+(\*|\d+\.)\s/.test(v) ? ' ' + v.trim() : v.trim());

/** "틀:이름, 키=값, …" (또는 여러 줄 형식) → { title, params } */
function parseInclude(body) {
  const lines = body.split('\n');
  const parts = [];
  let cur = '';
  const first = lines.shift();
  for (let i = 0; i < first.length; i++) {
    if (first[i] === '\\' && first[i + 1] === ',') { cur += ','; i++; continue; }
    if (first[i] === ',') { parts.push(cur); cur = ''; continue; }
    cur += first[i];
  }
  parts.push(cur);
  const title = parts.shift().trim();
  const params = {};
  for (const p of parts) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).trim()] = keepList(p.slice(eq + 1));
  }
  // 여러 줄 형식: "키=값" 으로 시작하는 줄에서 새 값이 시작되고, 나머지 줄은 앞 값에 이어 붙음
  let key = null;
  for (const line of lines) {
    const m = /^([^\s=,[\]{}'|*>#-][^=\n,[\]{}|]{0,39})=(.*)$/.exec(line);
    if (m) { key = m[1].trim(); params[key] = m[2]; } else if (key) params[key] += '\n' + line;
  }
  if (lines.length) {
    for (const k of Object.keys(params)) {
      let v = params[k].replace(/\\,/g, ',').replace(/\s+$/, '').replace(/,$/, '');
      v = v.includes('\n') ? v.replace(/^[ \t]*\n/, '') : keepList(v);
      params[k] = v;
    }
  }
  return { title, params };
}

/** [include(…)] 의 끝 ")]" 위치. 한 줄이면 괄호 짝으로, 여러 줄이면 ")]" 만 있는 줄을 찾음 */
function findIncludeEnd(s, from) {
  let depth = 1;
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '(') depth++;
    else if (s[i] === ')' && --depth === 0) { if (s[i + 1] === ']') return i; break; }
    else if (s[i] === '\n') break;
  }
  const m = /\n[ \t]*\)\]/.exec(s.slice(from));
  return m ? from + m.index + m[0].indexOf(')') : -1;
}

/** 원문 안의 모든 [include(…)] → [{ at, end, title, params }] */
export function findIncludes(source) {
  const list = [];
  let i = 0;
  for (;;) {
    const at = source.indexOf('[include(', i);
    if (at < 0) return list;
    const end = findIncludeEnd(source, at + 9);
    if (end < 0) { i = at + 9; continue; }
    list.push({ at, end: end + 2, ...parseInclude(source.slice(at + 9, end)) });
    i = end + 2;
  }
}

/**
 * 원문 안의 [include(틀:…)] 를 틀 내용으로 바꿈 (틀 안의 틀도 최대 5단계까지).
 * getContent(title) → 문서 내용 문자열 또는 null
 */
export async function expandIncludes(source, getContent, depth = 0, seen = []) {
  if (depth > 5 || !source.includes('[include(')) return source;
  let out = '';
  let i = 0;
  for (const inc of findIncludes(source)) {
    out += source.slice(i, inc.at);
    let body;
    if (seen.includes(inc.title)) body = `{{{#red [include 오류: ${inc.title} 이(가) 자기 자신을 불러옵니다]}}}`;
    else {
      const raw = await getContent(inc.title);
      if (raw == null) body = `[[${inc.title}]]`;
      else {
        // 틀의 분류는 불러온 문서에 붙이지 않음
        const filled = applyParams(raw.replace(/\[\[분류:[^\]]*\]\]\n?/g, ''), inc.params);
        body = await expandIncludes(filled, getContent, depth + 1, [...seen, inc.title]);
      }
    }
    out += body;
    i = inc.end;
  }
  return out + source.slice(i);
}

/** 문서 내용 가져오기 + 페이지 안 캐시 (위키에 없으면 기본 틀 사용) */
export function contentFetcher(store) {
  const cache = new Map();
  return (title) => {
    if (!cache.has(title)) {
      cache.set(title, store.getDoc(title)
        .then((d) => (d && !d.deleted ? d.content : BUILTIN[title] ?? null))
        .catch(() => BUILTIN[title] ?? null));
    }
    return cache.get(title);
  };
}

/* ----------------------------------------------------------- 배치 */

/**
 * 오른쪽에 뜬 상자(직업 정보 등)를 목차 바로 앞으로 옮김.
 * 문서 맨 위에 직업 정보를 다른 틀보다 먼저 써도, 다른 틀은 한 줄씩 쓰고
 * 직업 정보는 목차와 나란히 놓이게 하기 위함. content = 문서 본문 요소
 */
export function arrangeInfobox(content) {
  if (!content) return;
  const kids = [...content.children];
  const tocAt = kids.findIndex((k) => k.matches('.wiki-macro-toc') || k.querySelector('.wiki-macro-toc'));
  if (tocAt < 0) return;
  const tocBlock = kids[tocAt];
  // 목차보다 앞에 있는, 첫 문단 제목 전의 오른쪽 뜬 상자만 대상
  kids.slice(0, tocAt).filter((k) => k.style && k.style.float === 'right')
    .forEach((k) => content.insertBefore(k, tocBlock));
}

/* ----------------------------------------------------------- 직업 목록 */

// 팀 순서와 카드 색 (원본 틀의 색)
const TEAM_ORDER = ['마피아팀', '시민팀', '교주팀'];
const TEAM_STYLE = {
  마피아팀: { bg: '#872F2E', bd: '#D9D1BE' },
  시민팀: { bg: '#44549C', bd: '#D9D1BE' },
  교주팀: { bg: '#C2AF34', bd: '#C19240' },
};
const OTHER_STYLE = { bg: '#1B1B1B', bd: '#D9D1BE' };

/** 위키 문법을 걷어 낸 짧은 글자 (카드 이름용) */
const plain = (s) => String(s)
  .replace(/\[\*[^\]]*\]/g, '')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
  .replace(/\{\{\{(?:#\w+|[+-]\d)\s+/g, '')
  .replace(/\}\}\}/g, '')
  .replace(/'''|''|__|~~/g, '')
  .trim();

/** 문서들 중 "직업 정보" 틀을 쓴 문서 → 직업 카드 정보 */
export function collectJobs(docs) {
  const jobs = [];
  for (const d of docs) {
    if (!d.content || d.title.startsWith('틀:')) continue;
    const inc = findIncludes(d.content).find((x) => x.title === '틀:직업 정보');
    if (!inc) continue;
    const p = inc.params;
    jobs.push({
      title: d.title,
      name: plain(p.이름 || '') || d.title,
      team: plain(p.팀 || '') || '기타',
      card: filePath(p.카드 || p.일러스트 || ''),
      classic: !!(p.클래식 || '').trim(),
      two: !!(p['2인'] || '').trim(),
    });
  }
  return jobs;
}

/** 직업 카드들을 팀별로 묶은 HTML */
export function renderJobList(jobs, current = '') {
  if (!jobs.length) return '<div class="job-list-empty">아직 "직업 정보" 틀을 쓴 문서가 없습니다.</div>';
  const teams = [...new Set(jobs.map((j) => j.team))].sort((a, b) => {
    const ia = TEAM_ORDER.indexOf(a), ib = TEAM_ORDER.indexOf(b);
    if (a === '기타' || b === '기타') return a === '기타' ? 1 : -1;
    if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    return a.localeCompare(b, 'ko');
  });
  return teams.map((team) => {
    const st = TEAM_STYLE[team] || OTHER_STYLE;
    const cards = jobs.filter((j) => j.team === team).sort((a, b) => a.name.localeCompare(b.name, 'ko')).map((j) => `<a class="job-card" href="${esc(docHref(j.title))}" title="${esc(j.title)}"><span class="job-card-box" style="border-color:${st.bd};background-color:${st.bg}"><span class="job-card-img">${j.card
      ? `<img src="${esc(imageSrc(j.card))}" alt="" loading="lazy">`
      : '<img src="img/job-silhouette.svg" alt="">'}${j.classic ? `<img class="job-card-mark" src="${CLASSIC}" alt="클래식">` : ''}</span><span class="job-card-name">${j.title === current ? `<strong>${esc(j.name)}</strong>` : esc(j.name)}${j.two ? '²' : ''}</span></span></a>`).join('');
    return `<div class="job-team" data-team="${esc(team)}"><div class="job-team-title">${esc(team)}</div><div class="job-team-cards">${cards}</div></div>`;
  }).join('');
}

/** 화면 안의 [직업목록] 자리를 문서 목록으로 채움 */
export async function fillJobLists(root, store, current = '') {
  const boxes = root.querySelectorAll('[data-job-list]');
  if (!boxes.length) return;
  let html;
  try {
    html = renderJobList(collectJobs(await store.listDocs()), current);
  } catch {
    html = '<div class="job-list-empty">직업 목록을 불러오지 못했습니다.</div>';
  }
  boxes.forEach((b) => { b.innerHTML = html; });
}
