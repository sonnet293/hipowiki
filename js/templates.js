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

import { esc, docHref, headingOf, imageSrc } from './mark.js';
import { JOB_SECTIONS, JOB_ETC, namuHref } from './jobs.js';
import { RELATED_HOME, RELATED_TABLE } from './related.js';

const LOGO = 'img/mafia42-logo.webp';
const CLASSIC = 'img/mafia42-classic.webp';

/* ----------------------------------------------------------- 틀 조각 */

/**
 * 팀별 색 (원본의 마담 = 마피아팀, 경찰 = 시민팀, 교주 = 교주팀 문서에서 확인한 값)
 * 틀 안의 @색|팀:포인트@ 자리: 색= 을 직접 적었으면 그 값, 아니면 문서의 팀 색.
 * 문서의 팀은 직업 정보 틀의 팀= 값이고, 틀 하나만 바꾸려면 그 틀에 팀= 을 적으면 됨
 */
export const TEAM_THEME = {
  마피아팀: { 포인트: '#b20001', 일러스트: '#7E2321', 고티어: '#ff0500', 고티어글자: '#000000', 배지: '#FFBBBC', 배지글자: '#0a477d', 팀공용: '#FF0000', 강조: '#FF0000' },
  시민팀: { 포인트: '#0028e8', 일러스트: '#283D73', 고티어: '#0000ff', 고티어글자: '#d4d4d4', 배지: '#D7DFF2', 배지글자: '#001475', 팀공용: '#0000FF', 강조: '#0000FF' },
  교주팀: { 포인트: '#b5a888', 일러스트: '#A6A21D', 고티어: '#ff0500', 고티어글자: '#000000', 배지: '#F7ECD0', 배지글자: '#786F5A', 팀공용: '#FF0000', 강조: '#FFCC00' },
};
const themeOf = (team) => {
  const t = String(team || '').trim();
  return /^시민/.test(t) ? TEAM_THEME.시민팀 : /^교주/.test(t) ? TEAM_THEME.교주팀 : TEAM_THEME.마피아팀;
};

// 직업별 상호작용 / 상성 상자의 색 제목 칸 하나 (제목 띠 + 검은 내용 칸)
const colorSection = (key, label, color, extra = '') => `{{{#!if ${key} != null
{{{#!wiki style="width:100%;margin:2px 0px 5px 0px;text-align:left"
{{{#!wiki style="border:2px solid #C19240;margin-bottom:5px;background-color:${color}"
{{{#!wiki style="padding:10px 0px 3px 13px;font-size:1.7em;line-height:1.5;color:#fff"
'''@${key}_제목=${label}@'''
}}}
{{{#!wiki style="padding:10px;max-width:100%;font-size:0.8em;letter-spacing:-0.8px;background-color:#040404;color:#F0F0F2"
${extra}@${key}|그림=7%@
}}}
}}}
}}}
}}}`;

// 상성의 "상호작용 대상 직업" 줄
const targetRow = (key) => `{{{#!if ${key} 대상 != null
{{{#!wiki style="margin-bottom:2px"
{{{#!wiki style="padding-left:10px;color:#fff;font-size:0.9em"
'''상호작용 대상 직업'''
}}}
@${key} 대상|대상줄@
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
{{{#!wiki style="margin-top:4px;border:1px solid @색|팀:포인트@;border-radius:6px;background:#0F0F0F;overflow:hidden;text-align:left"
{{{#!wiki style="padding:0px 10px;background:@색|팀:포인트@;color:#FFFFFF"
'''@제목${n}=${def}@'''
}}}
{{{#!wiki style="padding:10px;font-size:0.78em;letter-spacing:-0.8px;color:#F0F0F2"
@내용${n}= * 상황
  * 대사@
}}}
}}}
}}}`;

// 스킬 / 듀얼 스킬 표: 팀 색 제목 + (아이콘 | 설명) 줄들 + 접어 둔 고티어 특성
const skillTable = (title) => `{{{#!wiki style="clear:both"
||<tablewidth=100%><tablebgcolor=#100503><tablecolor=#ffffff><tablebordercolor=@색|팀:포인트@><-2><bgcolor=@색|팀:포인트@><:> '''@제목=${title}@''' ||
@스킬|스킬줄@
{{{#!if 고티어1 != null
||<-2><nopad><bgcolor=@색|팀:포인트@><:>
{{{#!folding '''( @고티어 제목=그 외 사용할 수 있는 고티어 특성@ [ 펼치기 · 접기 ] )'''
${[1, 2, 3, 4, 5, 6].map((n) => `{{{#!if 고티어${n} != null
{{{#!wiki style="margin:0"
||<tablewidth=100%><tablebgcolor=#100503><tablecolor=#ffffff><-2><bgcolor=@고티어${n} 색|팀:고티어@><:> {{{@고티어${n} 글자색|팀:고티어글자@ '''@고티어${n} 제목=공용 고티어 특성@'''}}} ||
@고티어${n}|스킬줄@
}}}
}}}`).join('\n')}
}}}
||
}}}
}}}`;

// 추천 옵션 / 추천 조합 표
const optionTable = (title, key, width) => `{{{#!wiki style="clear:both;width:${width};margin:0 auto"
||<tablewidth=100%><tablebgcolor=#100503><tablecolor=#ffffff><tablebordercolor=@색|팀:포인트@><-2><bgcolor=@색|팀:포인트@><:> '''@제목=${title}@''' ||
@${key}|${key}줄@
}}}`;

/* ----------------------------------------------------------- 기본 틀 */

// 원본 위키 틀의 구조와 스타일을 그대로 옮긴 기본 틀
export const BUILTIN = {
  // 상단 "○○ 관련 문서" 상자 (빨간 테두리, 접기)
  '틀:관련 문서': `{{{#!wiki style="clear:both;margin:0 auto 15px;padding:1px;max-width:750px;width:100%;text-align:center;font-size:1.2em;border:1.3px solid #000;border-radius:5px;letter-spacing:-0.8px;background-color:@색=#c21700@"
{{{#!wiki style="background-image:linear-gradient(to bottom, #0F0F0F, #0F0F0F 5%);border-radius:5px 5px 0px 0px;border:1px solid @색=#c21700@;padding:10px"
{{{#!wiki style="background-color:#100503;color:#ECE8E1;padding-top:7px"
[[@문서=${RELATED_HOME}@|[[파일:@로고=${LOGO}@|width=112]]]]
{{{+1 '''[[@문서=${RELATED_HOME}@|{{{#ffffff @제목=마피아@}}}{{{@색=#c21700@ @강조=42@}}}]] {{{#ffffff @부제=관련 문서@}}}'''}}}
}}}
}}}
{{{#!wiki style="margin:3px;background:@색=#c21700@;max-width:100%;font-size:0.8em;text-align:center;color:#ffffff"
{{{#!folding [ 펼치기 · 접기 ]
{{{#!wiki style="margin:10px;background-color:#eeeeee;border-radius:6px;border:1px solid #fff;padding:0px 10px;text-align:center;color:#111111;word-break:keep-all"
${RELATED_TABLE}
}}}
}}}
}}}
}}}`,

  // 상단 "로고 | ○○ 직업 목록" 상자. 펼치면 js/jobs.js 의 직업과 "직업 정보" 틀을 쓴 문서가 팀별 카드로 표시됨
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
  '틀:직업 정보': `##직업 목록용 값: 팀=@팀=@ 카드=@카드=@ 클래식=@클래식=@ 2인=@2인=@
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
{{{#!wiki style="flex:none;align-self:flex-start;margin:5px 5px 5px auto;width:34px;height:33px;border-radius:50px;background-color:@포인트|팀:포인트@"
}}}
}}}
{{{#!wiki style="background-color:#16151A;color:#ECE8E1"
{{{#!wiki style="border:12px solid @일러스트테두리|팀:일러스트@;background-color:#000000"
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
{{{#!wiki style="display:inline-block;width:20%;border-radius:3px;background-color:@포인트|팀:포인트@;color:#fff;text-align:center"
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

  // 개요: 왼쪽 팀 색 띠 + 인용문 + 소제목/내용
  '틀:개요': `{{{#!wiki style="clear:both"
||<tablewidth=100%><tablebgcolor=#050100><tablecolor=#ffffff><tablebordercolor=#ffffff><bgcolor=@색|팀:포인트@><nopad><width=9><|2> ||<(> {{{+2 '''@인용="인용문"@'''}}} ||
||<color=#d4cccc>
{{{#!wiki style="text-align:left"
{{{#!if 소제목 != null
'''@소제목=소제목@'''
}}}
@내용=내용@
}}}
||
}}}`,

  // 스킬: 팀 색 제목 + (회색 상자 아이콘 | 설명) 줄들 + 접어 둔 고티어 특성 (넘긴 것만 보임, 스킬 사이는 ----)
  '틀:스킬': skillTable('능력 및 설명'),
  // 듀얼 스킬: 같은 표에 제목만 다름
  '틀:듀얼 스킬': skillTable('전용 고유 특성'),

  // 추천 옵션: 순위마다 옵션 카드들
  '틀:추천 옵션': optionTable('추천 옵션', '옵션', '100%'),
  // 추천 조합: 조합 이름 + 카드들을 + 로 이음 (원본처럼 가운데 70% 너비)
  '틀:추천 조합': optionTable('추천조합', '조합', '70%'),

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
{{{#!wiki style="padding:0px 10px;border-radius:2px;color:@배지글자색|팀:배지글자@;background:@배지색|팀:배지@;font-size:0.76em"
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

/** 틀 예시에서 그림이 들어갈 자리를 알려 주는 문구. 지우지 않고 저장해도 문서 화면에는 안 나옴 */
export const IMAGE_HINT = '(여기를 지우고 이미지 삽입)';
const stripHints = (text) => text.split('\n').map((l) => (l.includes(IMAGE_HINT) ? l.replace(/\(여기를 지우고 이미지 삽입\)[ \t]*/g, '') : l)).join('\n');

/**
 * 양식을 편집창에서 구별하기 쉽게 문단과 틀 사이에 빈 줄을 넣음 (제목과 바로 아래 내용은 붙여 둠).
 * 블록 사이의 빈 줄은 파서가 버리므로 문서 화면은 그대로임. 틀 안쪽은 값이 바뀔 수 있어 건드리지 않음
 */
function spaceBlocks(text) {
  const out = [];
  let inside = false; // 여러 줄 틀 안
  let prev = '';
  for (const line of text.split('\n')) {
    if (!inside && prev && line && !headingOf(prev)
      && (headingOf(line) || line.startsWith('[include(') || prev.endsWith(')]'))) out.push('');
    out.push(line);
    if (line.startsWith('[include(')) inside = !line.endsWith(')]');
    else if (line === ')]') inside = false;
    prev = line;
  }
  return out.join('\n');
}

/** 새 문서 양식: 팀에 맞춘 직업 문서 전체 (편집 페이지의 "마피아팀 / 시민팀 / 교주팀 문서" 버튼) */
export function teamDocument(team, title) {
  const name = title.replace(/\s*\([^)]*\)\s*$/, '');
  const citizen = team === '시민팀';
  const strong = { 시민팀: '파란색', 교주팀: '노란색' }[team] || '붉은색';
  return spaceBlocks(`[include(틀:관련 문서, 제목=마피아, 강조=42)]
[include(틀:직업 목록, 제목=마피아, 강조=42)]
[include(틀:직업 정보
이름=${name}
영문=Name
팀=${team}
정보=나이/키
대사="대사가 들어가는 자리"
아이콘=${IMAGE_HINT}
일러스트=${IMAGE_HINT}
카드=${IMAGE_HINT}
클래식=
내용=성우 이름
)]
[목차]
# 개요
[include(틀:개요
인용="인용문이 들어가는 자리"
소제목=${name}의 스토리
내용=스토리 내용
)]
# 스킬
[include(틀:스킬
제목=능력 및 설명
스킬=
${IMAGE_HINT} '''[스킬 이름]''' 스킬 설명
----
${IMAGE_HINT} '''[스킬 이름]''' 스킬 설명
)]
## 듀얼 스킬
 * 스킬 사진을 누르면 스킬 설명으로 이동합니다.
[include(틀:듀얼 스킬
제목=${name} 전용 고유 특성
스킬=
${IMAGE_HINT} '''[특성 이름]''' 특성 설명
고티어 제목=그 외 ${name} 문서에서 볼 수 있는 고티어 특성
고티어1 제목=${citizen ? '시민팀' : '마피아팀&교주팀'} 공용 고티어 특성
고티어1=
${IMAGE_HINT} '''[특성 이름]''' 특성 설명
고티어2 제목=전 직업 공용 고티어 특성
고티어2=
${IMAGE_HINT} '''[특성 이름]''' 특성 설명
)]
 * ${strong} 글자의 옵션은 ${name} 능력과 특히 잘 어울리는 옵션
${EXAMPLES['틀:추천 옵션']}
### 추천 조합
${EXAMPLES['틀:추천 조합']}
# 직업 설명
직업 설명
# 총평
## 성능
${EXAMPLES['틀:성능']}
## 직업별 상호작용
${EXAMPLES['틀:직업별 상호작용'].replace('이름=이름', '이름=' + name)}
## 상성
${EXAMPLES['틀:상성'].replace('이름=이름', '이름=' + name)}
# 역사
역사
# 대사
${EXAMPLES['틀:대사']}
# 기타
 * 기타 내용
`);
}

/* 편집기의 "틀" 메뉴에서 넣는 예시 (여러 줄 틀은 예시가 있어야 쓰기 편함) */
export const EXAMPLES = {
  '틀:관련 문서': '[include(틀:관련 문서, 제목=마피아, 강조=42)]',
  '틀:직업 목록': '[include(틀:직업 목록, 제목=마피아, 강조=42)]',
  '틀:직업 정보': `[include(틀:직업 정보
이름=이름
영문=Name
팀=시민팀
정보=23세/157cm
대사="대사가 들어가는 자리"
아이콘=${IMAGE_HINT}
일러스트=${IMAGE_HINT}
카드=${IMAGE_HINT}
클래식=O
내용=성우 이름
)]`,
  '틀:개요': `[include(틀:개요
인용="인용문이 들어가는 자리"
소제목=소제목
내용=내용
)]`,
  '틀:스킬': `[include(틀:스킬
제목=능력 및 설명
스킬=
${IMAGE_HINT} '''[스킬 이름]''' 스킬 설명
----
${IMAGE_HINT} '''[스킬 이름]''' 스킬 설명
)]`,
  '틀:듀얼 스킬': `[include(틀:듀얼 스킬
제목=전용 고유 특성
스킬=
${IMAGE_HINT} '''[특성 이름]''' 특성 설명
----
${IMAGE_HINT} '''[특성 이름]''' 특성 설명
고티어 제목=그 외 사용할 수 있는 고티어 특성
고티어1 제목=팀 공용 고티어 특성
고티어1=
${IMAGE_HINT} '''[특성 이름]''' 특성 설명
고티어2 제목=전 직업 공용 고티어 특성
고티어2=
${IMAGE_HINT} '''[특성 이름]''' 특성 설명
)]`,
  '틀:추천 옵션': `[include(틀:추천 옵션
옵션=
1순위
${IMAGE_HINT} 옵션 이름 | 강조
${IMAGE_HINT} 옵션 이름 | 공용
----
2순위
${IMAGE_HINT} 옵션 이름 | 팀
${IMAGE_HINT} 옵션 이름 | 공용
)]`,
  '틀:추천 조합': `[include(틀:추천 조합
조합=
조합 이름
${IMAGE_HINT} 옵션 이름
${IMAGE_HINT} 옵션 이름 | 팀
${IMAGE_HINT} 옵션 이름 | 공용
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
일러스트=${IMAGE_HINT}
마피아팀=
${IMAGE_HINT} 마피아를 대상으로 했을 때의 효과
----
${IMAGE_HINT} 다른 효과
시민팀=
${IMAGE_HINT} 시민을 대상으로 했을 때의 효과
)]`,
  '틀:상성': `[include(틀:상성
이름=이름
일러스트=${IMAGE_HINT}
매우 우세 대상=
${IMAGE_HINT} 직업1
${IMAGE_HINT} 직업2
매우 우세=
{{{#4630ab '''[직업1]'''}}} 설명
----
{{{#4630ab '''[직업2]'''}}} 설명
우세 대상=
${IMAGE_HINT} 직업3
우세=
{{{#719cd1 '''[직업3]'''}}} 설명
균형 대상=
${IMAGE_HINT} 직업4
균형=
{{{#6abd73 '''[직업4]'''}}} 설명
불리 대상=
${IMAGE_HINT} 직업5
불리=
{{{#f29661 '''[직업5]'''}}} 설명
매우 불리 대상=
${IMAGE_HINT} 직업6
매우 불리=
{{{#F15F5F '''[직업6]'''}}} 설명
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

/**
 * 설명 칸(@키|그림=7%@)의 값 다듬기: 줄 맨 앞의 그림을 글 왼쪽의 작은 아이콘으로 만듦
 *  - [[파일:경로]] 또는 경로만 적어도 되고, 크기를 안 적었으면 칸 너비의 7% (원본과 같음)
 *  - 그림만 있는 줄이면 바로 다음 줄의 글과 한 줄로 이음
 */
const ICON_RE = /^\s*(?:\[\[파일:([^|\]]+)(?:\|([^\]]*))?\]\]|((?:uploads\/|img\/|https?:\/\/)\S+?\.(?:png|jpe?g|gif|webp|svg))(?=\s|$))[ \t]*(.*)$/i;
export function iconText(text, width) {
  const lines = String(text).split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = ICON_RE.exec(lines[i]);
    if (!m) { out.push(lines[i]); continue; }
    const opts = (m[2] || '').split('&').filter(Boolean);
    if (!opts.some((o) => /^\s*(width|height)\s*=/.test(o))) opts.unshift('width=' + width);
    let rest = m[4];
    const next = lines[i + 1];
    // 다음 줄이 보통 글일 때만 이음 (구분선, 목록, 표, 블록, 다른 그림은 그대로 둠)
    if (!rest && next && !/^(\s|----|\|\||>|#|\{\{\{(#!|$))/.test(next) && !ICON_RE.test(next)) { rest = next; i++; }
    out.push(`[[파일:${(m[1] || m[3]).trim()}|${opts.join('&')}]] ${rest}`.trimEnd());
  }
  return out.join('\n');
}

/**
 * 상성의 "상호작용 대상 직업" 줄(@키|대상줄@): 아이콘 밑에 직업 이름이 있는 45px 칸을 나란히 놓음
 *  - 한 줄에 하나씩 "[[파일:…]] 직업 이름" (한 줄에 이어 써도 그림마다 칸이 나뉨)
 *  - [[문서|[[파일:…]]]] 로 쓰면 아이콘을 눌렀을 때 그 문서로 이동
 *  - 그림이 하나도 없으면 이름만 글자로 나옴
 */
const TARGET_IMG = /\[\[[^[\]|]+\|\[\[파일:[^\]]+\]\]\]\]|\[\[파일:[^\]]+\]\]|(?<!\S)(?:uploads\/|img\/|https?:\/\/)\S+?\.(?:png|jpe?g|gif|webp|svg)(?!\S)/gi;
/**
 * 그림과 이름을 짝지음 (추천 옵션, 추천 조합, 상성 대상에서 사용). 줄 목록 → [{ img, text }]
 *  - "그림 이름" / "이름 그림" 처럼 한 줄에 있으면 그대로 한 칸
 *  - 그림만 있는 줄은 이름만 있는 줄과 순서대로 짝지음 (그림이 먼저면 다음 이름, 이름이 먼저면 앞의 이름)
 */
function pairImages(lines) {
  const out = [];
  const waiting = []; // 아직 이름을 못 만난 그림
  let nameFirst = null;
  const flush = () => { while (waiting.length) out.push({ img: waiting.shift(), text: '' }); };
  for (const line of lines) {
    const imgs = line.match(TARGET_IMG) || [];
    const parts = line.split(TARGET_IMG).map((s) => s.replace(/^[\s·,/]+|[\s·,/]+$/g, ''));
    if (!imgs.length) {
      nameFirst ??= true;
      out.push({ img: waiting.shift() || '', text: line });
    } else if (parts.every((s) => !s)) {
      nameFirst ??= false;
      for (const img of imgs) {
        const empty = nameFirst && out.find((x) => !x.img);
        if (empty) empty.img = img;
        else waiting.push(img);
      }
    } else {
      nameFirst ??= false;
      flush();
      if (imgs.length === 1) out.push({ img: imgs[0], text: parts.filter(Boolean).join(' ') });
      else {
        const before = parts[0] && !parts[parts.length - 1]; // "이름 그림 이름 그림"
        if (parts[0] && !before) out.push({ img: '', text: parts[0] });
        imgs.forEach((img, i) => out.push({ img, text: parts[before ? i : i + 1] }));
      }
    }
  }
  flush();
  return out;
}

export function targetTiles(text) {
  const lines = String(text).split('\n').map((l) => l.trim()).filter((l) => l && !/^-{4,9}$/.test(l));
  if (!lines.some((l) => l.match(TARGET_IMG))) {
    return `{{{#!wiki style="padding:4px 6px;background-color:#0F0F0F;font-size:0.8em"\n${lines.join(' · ')}\n}}}`;
  }
  const tile = ({ img, text: name }) => {
    const link = /^\[\[([^[\]|]+)\|(\[\[파일:.*\]\])\]\]$/.exec(img);
    const pic = img && `[[파일:${filePath(link ? link[2] : img)}|width=41]]`;
    const icon = link ? `[[${link[1]}|${pic}]]` : pic;
    return `{{{#!wiki style="flex:none;width:45px;padding:2px;text-align:center;line-height:1.5"\n${[icon, name].filter(Boolean).join('[br]')}\n}}}`;
  };
  return `{{{#!wiki style="display:flex;flex-wrap:wrap;background-color:#0F0F0F;font-size:0.7em"\n${pairImages(lines).map(tile).join('\n')}\n}}}`;
}

/**
 * 추천 옵션 / 추천 조합 칸(@키|옵션줄@, @키|조합줄@)의 값을 표의 줄로 바꿈: ---- 로 나눈 덩어리 하나가 한 줄
 *  - 덩어리의 첫 줄은 왼쪽 칸 이름(1순위, 기확유 …), 그다음은 한 줄에 카드 하나 "[[파일:…]] 이름"
 *  - 이름 뒤에 | 를 쓰고 종류를 적음: 팀 = 팀 공용, 공용 = 전 직업 공용(안 적으면 직업 전용), 강조 = 이름을 팀 강조색으로
 *  - [[문서|[[파일:…]]]] 로 쓰면 아이콘을 눌렀을 때 그 문서로 이동
 */
export function optionRows(text, theme, { combo = false } = {}) {
  const card = ({ img, text: line }) => {
    // [[주소|글자]] 링크 안의 | 는 나누지 않음
    const [name, ...tags] = line.split(/\s*[|](?!(?:(?!\[\[)[^\n])*\]\])\s*/).map((s) => s.trim());
    const has = (k) => tags.some((x) => x.split(/[\s,]+/).includes(k));
    const bar = has('공용') ? '#E0E0E2' : has('팀') ? theme.팀공용 : theme.포인트;
    const link = /^\[\[([^[\]|]+)\|(\[\[파일:.*\]\])\]\]$/.exec(img);
    const pic = img && `[[파일:${filePath(link ? link[2] : img)}|width=100%]]`;
    const icon = link ? `[[${link[1]}|${pic}]]` : pic;
    // 이름이 없으면(그림만 올렸을 때) 이름 칸을 뺌
    const label = name && `{{{#!wiki style="padding:0 5px;border-radius:4px;font-size:0.88em;letter-spacing:-0.8px;background-color:#AEAFBF;color:${has('강조') ? theme.강조 : '#000000'}"
${combo ? name : `'''${name}'''`}
}}}`;
    return `{{{#!wiki style="display:inline-block;width:130px;max-width:22.5%;margin:2px 2px 6px 2px;text-align:center"
{{{#!wiki style="border-radius:0px 4px;background-color:#121212;background-image:linear-gradient(45deg, #121212 88%, transparent 88%), linear-gradient(270deg, ${bar} 4px, transparent 4px)"
{{{#!wiki style="width:80%;margin:0 auto;padding:5px 0 6px"
${icon}
}}}
${label}
}}}
}}}`;
  };
  const plus = `{{{#!wiki style="display:inline-block;vertical-align:30px;margin:0 5px"\n'''+'''\n}}}`;
  return String(text).split(/^-{4,9}[ \t]*$/m).map((chunk) => {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return '';
    // 왼쪽 칸 이름(1순위 …) = 처음 나오는 글자만 있는 줄. "옵션=" 바로 뒤에 그림을 올려서
    // 그림이 순위보다 먼저 있거나, 순위 줄 끝에 그림이 붙어 있어도 됨 (그 그림은 첫 카드로)
    let label = '';
    const at = lines.findIndex((l) => l.replace(TARGET_IMG, '').trim());
    if (at >= 0 && !lines[at].replace(/\[\[(?:(?!\]\]).)*\]\]/g, '').includes('|')) {
      const m = /^(.*?)\s*((?:\[\[|uploads\/|img\/).*)?$/.exec(lines[at]);
      const rest = m[2] || '';
      if (!lines[at].match(TARGET_IMG)) label = lines.splice(at, 1)[0];
      else if (m[1] && rest.match(TARGET_IMG) && !rest.replace(TARGET_IMG, '').trim()) { label = m[1]; lines[at] = rest; }
    }
    const cards = pairImages(lines).map(card);
    return `||<width=${combo ? 15 : 12}%><:>${label || ' '}||<${combo ? ':' : '('}>\n${cards.join('\n' + (combo ? plus + '\n' : ''))}\n||`;
  }).filter(Boolean).join('\n');
}

/**
 * 스킬 칸(@키|스킬줄@)의 값을 표의 줄로 바꿈: ---- 로 나눈 덩어리 하나가 스킬 하나
 *  - 덩어리 맨 앞의 그림은 왼쪽 칸 아이콘(80px), 나머지는 오른쪽 설명
 *  - [[문서|[[파일:…]]]] 처럼 쓰면 아이콘을 눌렀을 때 그 문서로 이동
 *  - 아이콘이 하나도 없으면 왼쪽 칸 없이 설명만 나옴
 */
export function skillRows(text) {
  const rows = String(text).split(/^-{4,9}[ \t]*$/m).map((s) => s.replace(/^(?:[ \t]*\n)+/, '').trimEnd()).filter(Boolean).map((chunk) => {
    const nl = chunk.indexOf('\n');
    let first = nl < 0 ? chunk : chunk.slice(0, nl);
    const more = nl < 0 ? '' : chunk.slice(nl + 1);
    let link = '';
    const lm = /^\s*\[\[([^|\]]+)\|(\[\[파일:[^\]]+\]\])\]\](.*)$/.exec(first);
    if (lm) { link = lm[1]; first = lm[2] + lm[3]; }
    const m = ICON_RE.exec(first);
    if (!m) return { icon: '', desc: chunk };
    const opts = (m[2] || '').split('&').filter(Boolean);
    if (!opts.some((o) => /^\s*width\s*=/.test(o))) opts.unshift('width=80');
    const img = `[[파일:${(m[1] || m[3]).trim()}|${opts.join('&')}]]`;
    return { icon: link ? `[[${link}|${img}]]` : img, desc: [m[4], more].filter((s) => s.trim()).join('\n') };
  });
  const hasIcon = rows.some((r) => r.icon);
  return rows.map(({ icon, desc }) => {
    const box = icon && `\n{{{#!wiki style="display:inline-block;border-radius:6px;margin-top:5%;margin-bottom:6px;background-color:#AEAFBF"\n${icon}\n}}}\n`;
    return `${hasIcon ? `||<width=15%><:>${box || ' '}||<(>` : '||<-2><(>'}\n{{{#!wiki style="text-align:left"\n${desc}\n}}}\n||`;
  }).join('\n');
}

export function applyParams(text, params = {}, { showAll = false, team = '' } = {}) {
  const theme = themeOf(params['팀'] || team);
  const value = (k, def) => (Object.prototype.hasOwnProperty.call(params, k.trim()) ? params[k.trim()] : def ?? '');
  return applyIf(text, params, showAll)
    // @키|팀:이름@ 자리: 직접 적은 색이 없으면 팀 색
    .replace(/@([^@=|\n]{1,40})\|팀:([^@\n]{1,20})@/g, (m, k, slot) => {
      if (params[k.trim()]) return params[k.trim()];
      // 고티어 묶음 제목이 "전 직업 …" 이면 원본처럼 팀과 상관없이 금색
      const n = /^고티어\d+/.exec(k);
      if (n && /^전 직업/.test(params[n[0] + ' 제목'] || '')) return slot === '고티어' ? '#bd9a5c' : '#000000';
      return theme[slot] || '';
    })
    // [[파일:@키@…]] 자리: 값이 [[파일:…]] 이어도 경로만 넣음
    .replace(/\[\[파일:@([^@=\n]{1,40})(?:=([^@\n]*))?@/g, (m, k, def) => '[[파일:' + filePath(value(k, def)))
    // @키|대상줄@ 자리: 아이콘 + 이름 칸들로
    .replace(/@([^@=|\n]{1,40})\|대상줄@/g, (m, k) => targetTiles(value(k) || '직업 이름'))
    // @키|옵션줄@, @키|조합줄@ 자리: 추천 옵션 / 추천 조합 카드로
    .replace(/@([^@=|\n]{1,40})\|(옵션|조합)줄@/g, (m, k, kind) => optionRows(value(k) || (kind === '옵션' ? '1순위\n옵션 이름 | 강조\n옵션 이름 | 공용' : '조합 이름\n옵션 이름\n옵션 이름 | 공용'), theme, { combo: kind === '조합' }))
    // @키|스킬줄@ 자리: 표의 줄들로
    .replace(/@([^@=|\n]{1,40})\|스킬줄@/g, (m, k) => skillRows(value(k) || "'''[스킬 이름]''' 스킬 설명"))
    // @키|그림=너비@ 자리: 줄 앞의 그림을 작은 아이콘으로
    .replace(/@([^@=|\n]{1,40})\|그림=([\d.]+(?:%|px)?)@/g, (m, k, w) => iconText(value(k), w))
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
    const [k, icon] = m[1].trim().split('|'); // "키|그림=7%" 의 7% 는 기본값이 아님
    const def = icon ? '' : m[2] ?? '';
    if (!map.has(k) || (map.get(k) === '' && def)) map.set(k, def);
  }
  return [...map];
}

/** 그림 경로만 넣는 칸 이름들 (아이콘, 일러스트, 로고, 카드 …) — 편집기의 이미지 올리기에서 사용 */
export const IMAGE_KEYS = new Set(['카드', ...Object.values(BUILTIN).flatMap((t) => [...t.matchAll(/\[\[파일:@([^@=\n]{1,40})/g)].map((m) => m[1].trim()))]);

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
  body = stripHints(body);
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

/** 문서의 팀: 직업 정보 틀에 적은 팀= 값 */
export const docTeam = (source) => findIncludes(source).find((x) => x.title === '틀:직업 정보')?.params['팀'] || '';

/**
 * 원문 안의 [include(틀:…)] 를 틀 내용으로 바꿈 (틀 안의 틀도 최대 5단계까지).
 * getContent(title) → 문서 내용 문자열 또는 null
 */
export async function expandIncludes(source, getContent, depth = 0, seen = [], team = docTeam(source)) {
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
        // 예전 양식이 넣던 문서=마피아42 는 지금 기본값(나무위키 문서)과 같은 뜻으로 봄
        if (inc.title === '틀:관련 문서' && inc.params['문서'] === '마피아42') delete inc.params['문서'];
        // 틀의 분류는 불러온 문서에 붙이지 않음
        const filled = applyParams(raw.replace(/\[\[분류:[^\]]*\]\]\n?/g, ''), inc.params, { team });
        body = await expandIncludes(filled, getContent, depth + 1, [...seen, inc.title], inc.params['팀'] || team);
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

// 카드 색 (원본 틀의 색)
const TEAM_STYLE = {
  마피아팀: { bg: '#872F2E', bd: '#D9D1BE' },
  시민팀: { bg: '#44549C', bd: '#D9D1BE' },
  교주팀: { bg: '#C2AF34', bd: '#D9D1BE' },
};
const OTHER_STYLE = { bg: '#1B1B1B', bd: '#D9D1BE' };
const GOLD = '#C19240'; // 중요직업과 교주의 테두리
const EXT = ' target="_blank" rel="noopener"';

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
      rev: d.rev,
      updatedAt: d.updatedAt,
    });
  }
  return jobs;
}

/** 직업 카드 하나. j = { name, href, title, src, team, classic, two, gold, bold, ext } */
function jobCard(j) {
  const st = TEAM_STYLE[j.team] || OTHER_STYLE;
  const name = j.bold ? `<strong>${esc(j.name)}</strong>` : esc(j.name);
  const mark = j.classic ? `<img class="job-card-mark" src="${CLASSIC}" alt="클래식">` : '';
  return `<a class="job-card" href="${esc(j.href)}" title="${esc(j.title)}"${j.ext ? EXT : ''}><span class="job-card-box" style="border-color:${j.gold ? GOLD : st.bd};background-color:${st.bg}">`
    + `<span class="job-card-img"><img src="${esc(j.src || 'img/job-silhouette.svg')}" alt="" loading="lazy">${mark}</span>`
    + `<span class="job-card-name">${name}${j.two ? '²' : ''}</span></span></a>`;
}

const KNOWN_JOBS = new Set(JOB_SECTIONS.flatMap((s) => s.jobs.map((j) => j.name)));

/** 문서를 처음 만든 시각 = 1판을 저장한 시각 (한 번 읽은 값은 페이지 안에 기억) */
const createdCache = new Map();
function createdAt(store, j) {
  if (j.rev === 1) return j.updatedAt;
  if (!createdCache.has(j.title)) {
    createdCache.set(j.title, store.getRevision(j.title, 1).then((r) => r?.updatedAt).catch(() => null));
  }
  return createdCache.get(j.title).then((t) => t || j.updatedAt);
}

/**
 * 직업 목록 HTML: 나무위키에서 옮긴 직업(js/jobs.js, 나무위키로 연결) +
 * 그 목록에 이름이 없는 이 위키의 직업 문서(문서로 연결, 만든 순서대로 팀 줄 끝에 붙음)
 */
export function renderJobList(jobs, current = '') {
  const currentName = jobs.find((j) => j.title === current)?.name;
  const own = jobs.filter((j) => !KNOWN_JOBS.has(j.name))
    .sort((a, b) => (a.created || 0) - (b.created || 0) || a.name.localeCompare(b.name, 'ko'));
  const namuCards = (s, last) => s.jobs.filter((j) => !!j.last === last).map((j) => jobCard({
    ...j, team: j.team || s.team, href: namuHref(j.doc), title: j.doc, src: j.img, bold: j.name === currentName, ext: true,
  })).join('');
  const ownCards = (team) => own.filter((j) => j.team === team).map((j) => jobCard({
    ...j, href: docHref(j.title), src: j.card && imageSrc(j.card), bold: j.title === current,
  })).join('');
  const section = ({ team, doc }, cards) => {
    const title = doc ? `<a href="${esc(namuHref(doc))}"${EXT}>${esc(team)}</a>` : esc(team);
    return `<div class="job-team" data-team="${esc(team)}"><div class="job-team-title">${title}</div><div class="job-team-cards">${cards}</div></div>`;
  };
  // 원본에 없는 팀은 "기타" 앞에 (첫 문서를 만든 순서대로)
  const extra = [...new Set(own.map((j) => j.team))]
    .filter((t) => t !== JOB_ETC.team && !JOB_SECTIONS.some((s) => s.team === t));
  const etc = JOB_ETC.jobs.map((j) => `<a class="job-chip" href="${esc(namuHref(j.doc))}" title="${esc(j.doc)}"${EXT}>${esc(j.name)}</a>`).join('');
  // 한 줄 6칸: 원본처럼 모자란 칸을 빈칸으로 채워 마지막 줄도 왼쪽부터 놓이게
  const fill = (cards) => cards + '<span class="job-card" aria-hidden="true"></span>'.repeat((6 - (cards.split('<a class="job-card"').length - 1) % 6) % 6);
  // 기본 직업(악인, 시민)은 직접 쓴 문서보다 뒤, 팀의 맨 끝에
  return JOB_SECTIONS.map((s) => section(s, fill(namuCards(s, false) + ownCards(s.team) + namuCards(s, true)))).join('')
    + extra.map((team) => section({ team }, fill(ownCards(team)))).join('')
    + section(JOB_ETC, etc + ownCards(JOB_ETC.team));
}

/** 화면 안의 [직업목록] 자리를 문서 목록으로 채움 */
export async function fillJobLists(root, store, current = '') {
  const boxes = root.querySelectorAll('[data-job-list]');
  if (!boxes.length) return;
  // 문서 목록을 못 읽어도 기본 직업은 보여 줌
  const docs = await store.listDocs().catch(() => []);
  const jobs = collectJobs(docs);
  await Promise.all(jobs.filter((j) => !KNOWN_JOBS.has(j.name)).map(async (j) => { j.created = await createdAt(store, j); }));
  const html = renderJobList(jobs, current);
  boxes.forEach((b) => { b.innerHTML = html; });
}
