// js/edit.js — 편집 페이지 (edit.html?w=제목[&section=문단번호][&raw=1][&rev=판번호])
import { icons } from './icons.js';
import { SITE_NAME, FRONT_PAGE } from './config.js';
import { store, isAdmin, errorMessage } from './store.js';
import { parse, esc, docHref, sectionRange } from './mark.js';
import { mountLayout, qs, toast, currentUser, allDocs, bindDropdown, closeAllDropdowns } from './layout.js';
import { bindContent } from './content.js';
import { canCrop, cropImage } from './crop.js';
import { importNamu } from './import-dialog.js';
import { BUILTIN, IMAGE_KEYS, IMAGE_HINT, expandIncludes, applyParams, contentFetcher, templateSnippet, fillJobLists, arrangeInfobox, docTeam, teamDocument } from './templates.js';

mountLayout({ sidebar: false });

const title = (qs('w') || FRONT_PAGE).trim();
const section = qs('section') ? parseInt(qs('section'), 10) : null;
const rawOnly = qs('raw') === '1';
const rev = qs('rev') ? parseInt(qs('rev'), 10) : null;
const main = document.querySelector('.content-card');
document.title = `${title} (${rawOnly ? 'RAW' : '편집'}) - ${SITE_NAME}`;

let doc = null;
let baseRev = 0;
let fullSource = '';
let dirty = false;

const TOOLS = [
  ['bold', '굵게', "'''", "'''", '굵은 글씨'],
  ['italic', '기울임', "''", "''", '기울인 글씨'],
  ['color'],
  ['sep'],
  ['heading', '문단 제목', '\n# ', '\n', '문단 제목'],
  ['link'],
  ['quote', '인용', '\n> ', '\n', '인용문'],
  ['list', '목록', '\n * ', '\n', '항목'],
  ['code', '각주', '[* ', ']', '각주 내용'],
  ['sep'],
  ['image', '이미지 올리기', null],
];

// 글자 색 버튼의 색들 (마지막 줄은 원본 문서의 팀 색)
const COLORS = [
  ['#ff0000', '빨강'], ['#f29661', '주황'], ['#ffcc00', '노랑'], ['#6abd73', '초록'], ['#719cd1', '하늘'], ['#0000ff', '파랑'], ['#4630ab', '보라'],
  ['#000000', '검정'], ['#898989', '회색'], ['#ffffff', '흰색'], ['#e6b058', '금색'], ['#b20001', '마피아팀'], ['#0028e8', '시민팀'], ['#b5a888', '교주팀'],
];
const colorTool = () => `<div class="dropdown color-dd"><button class="tool-btn" type="button" data-toggle aria-expanded="false" title="글자 색" data-testid="color-btn"><span class="color-ic">A</span>${icons.caret}</button>
  <div class="dropdown-menu color-menu"><div class="swatches">${COLORS.map(([c, n]) => `<button type="button" class="swatch" data-color="${c}" title="${n}" aria-label="${n}" style="background:${c}"></button>`).join('')}</div>
    <label class="dropdown-item">직접 고르기 <input type="color" value="#ff0000" aria-label="직접 고르기"></label>
    <button type="button" class="dropdown-item" data-color="">색 지우기</button></div></div>`;

const linkTool = () => `<div class="dropdown link-dd"><button class="tool-btn" type="button" data-toggle aria-expanded="false" title="링크 (Ctrl+K)" data-testid="link-btn">${icons.link}</button>
  <form class="dropdown-menu link-menu" autocomplete="off">
    <label>표시할 글자<input class="form-control" name="label" placeholder="비우면 주소가 그대로 보임"></label>
    <label>주소 또는 문서 이름<input class="form-control" name="target" list="link-docs" placeholder="https://… 또는 문서 이름"></label>
    <datalist id="link-docs"></datalist>
    <div class="link-actions"><button type="button" class="btn" data-unlink hidden>링크 지우기</button><button type="submit" class="btn btn-primary">넣기</button></div>
  </form></div>`;

/** 로그인하지 않았을 때: 원본은 불러오지도 보여 주지도 않고 로그인 안내만 */
function renderNeedLogin() {
  main.innerHTML = `<div class="article-head"><div class="title-wrap">
      <h1 class="wiki-title"><a href="${esc(docHref(title))}">${esc(title)}</a> <small>(${rawOnly ? 'RAW' : '편집'})</small></h1></div></div>
    <div class="notice warn" data-testid="need-login">${rawOnly ? '문서의 원본(RAW)을 보려면' : '이 문서를 편집하려면'} 로그인이 필요합니다.
      <a href="login.html?redirect=${encodeURIComponent('edit.html' + location.search)}">[로그인]</a></div>`;
}

function render(user) {
  const can = isAdmin(user) && !rawOnly && !rev;
  const head = `<div class="article-head"><div class="title-wrap">
      <h1 class="wiki-title"><a href="${esc(docHref(title))}">${esc(title)}</a> <small>(${rawOnly ? 'RAW' : section ? `${section} 문단 편집` : doc && !doc._deleted ? '편집' : '새 문서'})</small></h1>
      <div class="wiki-lastmod">${doc && !doc._deleted ? `r${doc.rev} 판 기준` : '아직 존재하지 않는 문서입니다.'}</div></div>
      <div class="article-tools"><div class="btn-group">
        <a class="btn" href="${esc(docHref(title))}">${icons.book}<span>문서</span></a>
        <a class="btn" href="history.html?w=${encodeURIComponent(title)}">${icons.history}<span>역사</span></a>
      </div></div></div>`;

  let notice = '';
  if (!rawOnly && !isAdmin(user)) {
    notice = `<div class="notice error">이 계정(${esc(user.email || '')})은 편집 권한이 없습니다.</div>`;
  }

  // 새 문서면 팀별 양식을 고를 수 있게 함
  const starter = can && (!doc || doc._deleted) && !title.startsWith('틀:') ? `<div class="doc-starter" data-testid="starter"><span>문서 양식</span>
      <button class="btn team-mafia" type="button" data-team="마피아팀">마피아팀 문서</button>
      <button class="btn team-citizen" type="button" data-team="시민팀">시민팀 문서</button>
      <button class="btn team-cult" type="button" data-team="교주팀">교주팀 문서</button>
      <button class="btn" type="button" data-team="">빈 문서</button></div>` : '';
  // 문단 편집에서는 문서 전체를 바꿀 수 없으므로 빼 둠
  const importBtn = can && !section && !title.startsWith('틀:') ? '<button class="tool-btn" type="button" data-testid="import-btn" title="저장한 나무위키 문서를 우리 문법으로 바꿔 넣기">' + icons.book + '<span>나무위키에서 가져오기</span></button>' : '';

  main.innerHTML = head + notice + starter + `
    <div class="edit-tabs" role="tablist">
      <button class="edit-tab active" data-tab="raw" role="tab">${can ? 'RAW 편집' : 'RAW'}</button>
      <button class="edit-tab" data-tab="preview" role="tab" data-testid="preview-tab">미리보기</button>
    </div>
    ${can ? `<div class="edit-toolbar">${TOOLS.map((t) => (t[0] === 'sep' ? '<span class="tool-sep"></span>' : t[0] === 'color' ? colorTool() : t[0] === 'link' ? linkTool() : `<button class="tool-btn" type="button" data-tool="${t[0]}" title="${t[1]}">${icons[t[0]]}${t[0] === 'image' ? '<span>이미지</span>' : ''}</button>`)).join('')}
      <span class="tool-sep"></span>
      <div class="dropdown tool-dd"><button class="tool-btn" type="button" data-toggle aria-expanded="false" title="틀 넣기" data-testid="tpl-btn">${icons.file}<span>틀</span>${icons.caret}</button>
        <div class="dropdown-menu tpl-menu"></div></div>${importBtn}
      <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden multiple data-testid="file-input"></div>
      <div class="upload-progress" hidden><div></div></div>` : ''}
    <textarea class="edit-area" spellcheck="false" ${can ? '' : 'readonly'} data-testid="editor" placeholder="${can ? '여기에 문서 내용을 입력하세요. 이미지는 끌어다 놓거나 붙여넣어도 올라갑니다.' : ''}"></textarea>
    <div class="edit-preview wiki-content" hidden></div>
    ${can ? `<form class="edit-footer" data-testid="save-form">
      <input class="form-control" name="summary" maxlength="190" placeholder="요약 (선택)" aria-label="요약">
      <button class="btn btn-primary" type="submit" data-testid="save-btn" style="height:38px;border-radius:4px;padding:0 24px">저장</button>
    </form>` : ''}`;

  const ta = main.querySelector('.edit-area');
  ta.value = section && doc ? sectionText() : fullSource;
  bindTabs(ta);
  if (can) bindEditor(ta);
  bindStarter(ta);
}

/** 새 문서 양식 버튼: 고른 팀의 양식으로 채움 (직접 쓴 내용이 있으면 먼저 물어봄) */
function bindStarter(ta) {
  let last = ta.value;
  main.querySelectorAll('.doc-starter [data-team]').forEach((b) => (b.onclick = () => {
    if (ta.value.trim() && ta.value !== last && !confirm('지금까지 쓴 내용을 지우고 양식으로 바꿀까요?')) return;
    ta.value = last = b.dataset.team ? teamDocument(b.dataset.team, title) : '';
    ta.dispatchEvent(new Event('input'));
    main.querySelector('[data-tab=raw]').click();
    ta.focus();
    ta.setSelectionRange(0, 0);
    ta.scrollTop = 0;
  }));
}

function sectionText() {
  const r = sectionRange(fullSource, section);
  return r ? r.lines.slice(r.start, r.end).join('\n') : fullSource;
}

function bindTabs(ta) {
  const pv = main.querySelector('.edit-preview');
  const tb = main.querySelector('.edit-toolbar');
  main.querySelectorAll('.edit-tab').forEach((b) => {
    b.onclick = () => {
      main.querySelectorAll('.edit-tab').forEach((x) => x.classList.toggle('active', x === b));
      const prev = b.dataset.tab === 'preview';
      ta.hidden = prev;
      pv.hidden = !prev;
      if (tb) tb.hidden = prev;
      if (prev) {
        pv.innerHTML = '<span class="muted">불러오는 중…</span>';
        expandIncludes(ta.value, contentFetcher(store), 0, [title], docTeam(ta.value) || (section ? docTeam(fullSource) : '')).then((src) => {
          const r = parse(title.startsWith('틀:') ? applyParams(src, {}, { showAll: true }) : src, { title });
          pv.innerHTML = r.html || '<span class="muted">(내용 없음)</span>';
          arrangeInfobox(pv);
          bindContent(pv, r.footnotes); // 이미지 표시, 접기, 각주 팝업
          fillJobLists(pv, store, title);
        });
      }
    };
  });
}

function insert(ta, before, after = '', placeholder = '') {
  const { selectionStart: s, selectionEnd: e, value } = ta;
  const sel = value.slice(s, e) || placeholder;
  ta.setRangeText(before + sel + after, s, e, 'end');
  if (!value.slice(s, e) && placeholder) ta.setSelectionRange(s + before.length, s + before.length + sel.length);
  ta.focus();
  ta.dispatchEvent(new Event('input'));
}

/** 줄 앞에서 색·링크 밖에 둬야 하는 부분: 틀의 "키=", 목록·제목 기호, 줄 앞 그림 */
function lineHead(l, inInclude) {
  let head = (inInclude && /^[가-힣A-Za-z0-9 _]{1,20}=/.exec(l)?.[0]) || '';
  head += /^\s*(?:(?:\*|[1aAiI]\.|>|#{1,6}!?(?=\s))\s*)?/.exec(l.slice(head.length))[0];
  return head + /^(?:(?:\[\[파일:[^\]]*\]\]|\(여기를 지우고 이미지 삽입\))\s*)?/.exec(l.slice(head.length))[0];
}
const insideInclude = (before) => before.lastIndexOf('[include(') > before.lastIndexOf(')]');

/**
 * 글자 색: 선택한 글자를 {{{#색 글자}}} 로 감쌈. 이미 색이 있으면 색만 바꾸고, color 가 비면 색을 지움
 * 여러 줄이면 줄마다 감싸고, 목록·제목 기호나 틀의 "키=", 줄 앞 그림, "| 강조" 는 문법이 깨지지 않게 밖에 둠
 */
function applyColor(ta, color) {
  const { value } = ta;
  let { selectionStart: s, selectionEnd: e } = ta;
  if (s === e && !color) return toast('색을 지울 글자를 먼저 선택하세요.');
  let text = value.slice(s, e);
  // 감싼 글자 안쪽만 선택돼 있으면 바깥 {{{#색 }}} 까지 포함
  const open = /\{\{\{#[0-9a-zA-Z]+(?:,#?[0-9a-zA-Z]+)? $/.exec(value.slice(0, s));
  if (open && value.startsWith('}}}', e)) { s -= open[0].length; e += 3; }
  // 선택 안에 이미 있는 색은 지움 (안쪽부터)
  for (let prev = null; prev !== text;) {
    prev = text;
    text = text.replace(/\{\{\{#[0-9a-zA-Z]+(?:,#?[0-9a-zA-Z]+)? ((?:(?!\{\{\{|\}\}\})[\s\S])*)\}\}\}/g, '$1');
  }
  text ||= '색 글씨';
  if (!color) {
    ta.setRangeText(text, s, e, 'select');
  } else {
    const before = value.slice(0, s);
    const inInclude = insideInclude(before);
    let only = null; // 한 줄이면 글자 부분만 다시 선택해서 다른 색을 바로 눌러 볼 수 있게
    let at = s;
    const lines = text.split('\n').map((l, i) => {
      const lineStart = i > 0 || s === 0 || value[s - 1] === '\n';
      let head = '';
      let tail = '';
      if (lineStart) {
        if (/^(\s*$|-{4,}|\[include\(|\)\]|\|\||\{\{\{|\}\}\}|\[목차\])/.test(l)) { at += l.length + 1; return l; }
        head = lineHead(l, inInclude);
      }
      if (inInclude) tail = /(?:\s*\|\s*(?:팀|공용|강조)(?:[\s,]+(?:팀|공용|강조))*)?\s*$/.exec(l.slice(head.length))[0];
      const body = l.slice(head.length, l.length - tail.length);
      if (!body) { at += l.length + 1; return l; }
      const from = at + head.length + color.length + 4;
      only = only ? [] : [from, from + body.length];
      const out = `${head}{{{${color} ${body}}}}${tail}`;
      at += out.length + 1;
      return out;
    });
    ta.setRangeText(lines.join('\n'), s, e, 'select');
    if (only?.length) ta.setSelectionRange(...only);
  }
  ta.focus();
  ta.dispatchEvent(new Event('input'));
}

function bindColorMenu(ta) {
  const dd = main.querySelector('.color-dd');
  bindDropdown(dd);
  const pick = (c) => { closeAllDropdowns(); applyColor(ta, c); };
  dd.querySelectorAll('[data-color]').forEach((b) => (b.onclick = () => pick(b.dataset.color)));
  dd.querySelector('input[type=color]').onchange = (e) => pick(e.target.value);
}

// [[대상]] 또는 [[대상|글자]] (글자 안의 [[파일:…]] 까지 포함, 그림과 분류는 제외)
const LINK_RE = /\[\[(?!파일:|분류:)((?:(?!\]\])[^|\n])*)(?:\|((?:\[\[파일:(?:(?!\]\])[^\n])*\]\]|(?!\]\])[^\n])*))?\]\]/g;

/** 링크를 걸 범위: 커서나 선택이 이미 있는 링크 안이면 그 링크 전체, 아니면 선택한 글자 */
function linkRange(ta) {
  const { value } = ta;
  let { selectionStart: s, selectionEnd: e } = ta;
  if (value.slice(s, e).trim().includes('\n')) return null;
  const from = value.lastIndexOf('\n', s - 1) + 1;
  const to = (value.indexOf('\n', s) + 1 || value.length + 1) - 1;
  for (const m of value.slice(from, to).matchAll(LINK_RE)) {
    const a = from + m.index;
    const b = a + m[0].length;
    if (s === e ? s > a && s < b : s >= a && e <= b) return { s: a, e: b, target: m[1], label: m[2] ?? m[1], linked: true };
  }
  while (s < e && /\s/.test(value[s])) s++;
  while (e > s && /\s/.test(value[e - 1])) e--;
  if (s < e && !value.slice(from, s).trim()) {
    const head = lineHead(value.slice(s, e), insideInclude(value.slice(0, s))).length;
    if (s + head < e) s += head; // 그림만 선택했으면 그림에 링크를 검
  }
  // 색을 입힌 글자면 색까지 링크 안에 넣어야 색이 그대로 보임
  const open = /\{\{\{#[0-9a-zA-Z]+(?:,#?[0-9a-zA-Z]+)? $/.exec(value.slice(0, s));
  if (s < e && open && value.startsWith('}}}', e)) { s -= open[0].length; e += 3; }
  return { s, e, target: '', label: value.slice(s, e).replace(LINK_RE, (_, t, l) => l ?? t), linked: false };
}

/** 입력한 주소를 문법에 맞게 정리 (www.… 처럼 https:// 가 빠져 있으면 붙임) */
function linkTarget(input, titles) {
  let t = input.trim();
  if (titles.includes(t)) return t.replace(/#/g, '\\#');
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?([/?#]|$)/i.test(t)) t = 'https://' + t;
  if (/^https?:/i.test(t)) t = t.replace(/\|/g, '%7C').replace(/\[/g, '%5B').replace(/\]/g, '%5D').replace(/\s/g, '%20').replace(/@/g, '%40'); // @ 는 틀의 @키@ 와 헷갈리지 않게
  return t;
}

function bindLinkMenu(ta) {
  const dd = main.querySelector('.link-dd');
  const btn = dd.querySelector('[data-toggle]');
  const form = dd.querySelector('form');
  const { label, target } = form.elements;
  const unlink = form.querySelector('[data-unlink]');
  let range = null;
  let titles = [];
  allDocs().then((docs) => {
    titles = docs.map((d) => d.title);
    form.querySelector('datalist').innerHTML = titles.filter((t) => !t.startsWith('틀:')).map((t) => `<option value="${esc(t)}"></option>`).join('');
  });
  bindDropdown(dd);
  btn.addEventListener('click', () => {
    if (!dd.classList.contains('open')) return;
    range = linkRange(ta);
    if (!range) { closeAllDropdowns(); return toast('링크는 한 줄 안에서만 걸 수 있습니다.'); }
    label.value = range.label;
    target.value = range.target.replace(/\\#/g, '#');
    unlink.hidden = !range.linked;
    setTimeout(() => { target.focus(); target.select(); }, 50); // 메뉴가 보이기 시작한 뒤에 커서를 옮김
  });
  const put = (text, from, len) => {
    closeAllDropdowns();
    ta.setRangeText(text, range.s, range.e, 'end');
    ta.focus();
    ta.setSelectionRange(range.s + from, range.s + from + len); // 글자만 선택해 둬서 바로 색을 바꿀 수 있음
    ta.dispatchEvent(new Event('input'));
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const t = linkTarget(target.value, titles);
    if (!t) { target.focus(); return toast('주소나 문서 이름을 입력하세요.'); }
    const l = label.value.trim();
    if (!l || l === t) put(`[[${t}]]`, 2, t.length);
    else put(`[[${t}|${l}]]`, t.length + 3, l.length);
  };
  unlink.onclick = () => { const l = label.value.trim() || range.target; put(l, 0, l.length); };
}

/** 커서가 "(여기를 지우고 이미지 삽입)" 안이나 바로 옆에 있으면 그 문구 전체를 선택 */
function selectHint(ta) {
  const { selectionStart: s, selectionEnd: e, value } = ta;
  const at = value.lastIndexOf(IMAGE_HINT, s);
  if (at >= 0 && e <= at + IMAGE_HINT.length) { ta.setSelectionRange(at, at + IMAGE_HINT.length); return true; }
  return false;
}

/** 여러 장을 올릴 때: 같은 틀 안에 남은 다음 안내 문구를 선택 */
function selectNextHint(ta) {
  const from = ta.selectionEnd;
  const at = ta.value.indexOf(IMAGE_HINT, from);
  const end = ta.value.indexOf('\n)]', from);
  if (at >= 0 && (end < 0 || at < end)) ta.setSelectionRange(at, at + IMAGE_HINT.length);
}

// 올리기 전에 자르기 창을 띄우는 그림 칸과 처음 비율 (0 = 자유, 직업 목록의 카드는 정사각형으로 보임)
const CROP_KEYS = { 일러스트: 0, 카드: 1 };

/** 커서가 틀의 "키=" 바로 뒤면 그 키 */
function fieldKey(ta) {
  const line = ta.value.slice(ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1, ta.selectionStart);
  return /(?:^|,)\s*([^=,[\]{}|]{1,40})=\s*$/.exec(line)?.[1].trim();
}

async function uploadFiles(ta, files) {
  const imgs = [...files].filter((f) => /^image\/(png|jpe?g|gif|webp)$/.test(f.type));
  if (!imgs.length) return toast('PNG, JPG, GIF, WEBP 이미지만 올릴 수 있습니다.');
  const bar = main.querySelector('.upload-progress');
  let hinted = false;
  let next = false;
  try {
    for (let f of imgs) {
      // 안내 문구 자리면 문구를 그림으로 바꿈 (여러 장이면 다음 문구로 이어서)
      if (next) selectNextHint(ta);
      next = false;
      hinted = selectHint(ta) || hinted;
      const ratio = CROP_KEYS[fieldKey(ta)];
      if (ratio != null && await canCrop(f)) f = await cropImage(f, { ratio });
      if (!f) continue; // 자르기 창에서 취소
      if (f.size > 10 * 1024 * 1024) { toast(`${f.name}: 10MB 이하만 올릴 수 있습니다.`); continue; }
      bar.hidden = false;
      const path = await store.uploadImage(f);
      bar.hidden = true;
      selectHint(ta);
      const picked = ta.value.slice(ta.selectionStart, ta.selectionEnd) === IMAGE_HINT;
      if (picked) ta.setRangeText('', ta.selectionStart, ta.selectionEnd, 'end');
      // 틀의 그림 칸(예: "아이콘=" 바로 뒤)이면 경로만, 본문이나 글 칸(예: "마피아팀=")이면 [[파일:…]] 로 넣음
      insert(ta, IMAGE_KEYS.has(fieldKey(ta)) ? path : `[[파일:${path}]]`);
      next = hinted;
      toast(`이미지를 올렸습니다: ${f.name}`);
    }
  } catch (e) {
    toast(errorMessage(e), 5000);
  } finally {
    bar.hidden = true;
  }
}

/** 저장한 나무위키 문서를 가져와 편집창을 채움 (저장은 직접 누름) */
async function openImport(ta) {
  const text = await importNamu({ hasText: !!ta.value.trim() });
  if (!text) return;
  ta.value = text;
  ta.dispatchEvent(new Event('input'));
  main.querySelector('[data-tab=preview]').click();
  toast('가져왔습니다. 미리보기를 확인한 뒤 저장을 눌러 주세요.', 5000);
}

function bindEditor(ta) {
  ta.addEventListener('input', () => (dirty = true));
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') { e.preventDefault(); insert(ta, '    '); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); main.querySelector('.edit-footer').requestSubmit(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); insert(ta, "'''", "'''", '굵은 글씨'); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); main.querySelector('.link-dd [data-toggle]').click(); }
  });
  // 안내 문구를 누르면 문구 전체를 선택 → 바로 그림을 올리거나 지울 수 있음
  ta.addEventListener('click', () => { if (ta.selectionStart === ta.selectionEnd) selectHint(ta); });
  const fileInput = main.querySelector('input[type=file]');
  main.querySelectorAll('.tool-btn[data-tool]').forEach((b) => {
    const t = TOOLS.find((x) => x[0] === b.dataset.tool);
    b.onclick = () => (t[0] === 'image' ? fileInput.click() : insert(ta, t[2], t[3], t[4]));
  });
  main.querySelector('[data-testid=import-btn]')?.addEventListener('click', () => openImport(ta));
  bindTemplateMenu(ta);
  bindColorMenu(ta);
  bindLinkMenu(ta);
  fileInput.onchange = () => { uploadFiles(ta, fileInput.files); fileInput.value = ''; };
  ta.addEventListener('dragover', (e) => { e.preventDefault(); ta.classList.add('dragover'); });
  ta.addEventListener('dragleave', () => ta.classList.remove('dragover'));
  ta.addEventListener('drop', (e) => {
    e.preventDefault();
    ta.classList.remove('dragover');
    if (e.dataTransfer.files.length) uploadFiles(ta, e.dataTransfer.files);
  });
  ta.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); uploadFiles(ta, files); }
  });

  main.querySelector('.edit-footer').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = main.querySelector('[data-testid=save-btn]');
    let content = ta.value.replace(/\r\n?/g, '\n');
    if (section && doc) {
      const r = sectionRange(fullSource, section);
      if (r) content = [...r.lines.slice(0, r.start), ...content.split('\n'), ...r.lines.slice(r.end)].join('\n');
    }
    if (!content.trim()) return toast('내용을 입력하세요.');
    if (doc && !doc._deleted && content === fullSource) return toast('변경된 내용이 없습니다.');
    // Firestore 문서 하나는 1MB 까지 (한글은 한 글자에 3바이트)
    if (content.length > 900000 || new Blob([content]).size > 1000000) return toast('문서가 너무 깁니다. (한글 약 33만 자, 1MB까지)');
    btn.disabled = true;
    btn.textContent = '저장 중…';
    try {
      await store.saveDoc(title, content, e.target.summary.value.trim(), baseRev);
      dirty = false;
      allDocs(true);
      location.href = docHref(title);
    } catch (err) {
      toast(errorMessage(err), 5000);
      btn.disabled = false;
      btn.textContent = '저장';
    }
  });
}

/** 툴바의 "틀" 메뉴: 기본 틀 + 위키에 저장된 틀 목록, 고르면 [include(…)] 삽입 */
function bindTemplateMenu(ta) {
  const dd = main.querySelector('.tool-dd');
  const menu = dd.querySelector('.tpl-menu');
  bindDropdown(dd);
  const fill = async () => {
    const docs = await allDocs();
    // 기본 틀은 문서에 나오는 순서(BUILTIN 순서)대로, 직접 만든 틀은 그 뒤에 가나다순
    const own = docs.map((d) => d.title).filter((t) => t.startsWith('틀:') && !BUILTIN[t]).sort();
    const names = [...new Set([...Object.keys(BUILTIN), ...own])];
    menu.innerHTML = names.map((t) => `<button class="dropdown-item" type="button" data-tpl="${esc(t)}">${esc(t)}</button>`).join('');
    menu.querySelectorAll('[data-tpl]').forEach((b) => (b.onclick = async () => {
      closeAllDropdowns();
      const t = b.dataset.tpl;
      const text = (await contentFetcher(store)(t)) || '';
      insert(ta, (ta.selectionStart && ta.value[ta.selectionStart - 1] !== '\n' ? '\n' : '') + templateSnippet(t, text) + '\n');
    }));
  };
  fill();
}

window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

let loadP;
async function load() {
  doc = rev ? await store.getRevision(title, rev) : await store.getDoc(title);
  baseRev = doc?.rev || 0;
  fullSource = doc?.content || '';
  // 아직 저장하지 않은 기본 틀은 기본 내용으로 채워서 편집 시작
  if ((!doc || doc.deleted) && !rev && BUILTIN[title]) fullSource = BUILTIN[title];
  if (doc?.deleted && !rev) doc = Object.assign(doc, { _deleted: true });
}

// 로그인 상태가 정해지거나 바뀔 때마다 다시 그림 (저장 안 한 내용이 있으면 그대로 둠)
document.addEventListener('wiki:auth', async () => {
  if (dirty) return;
  if (!currentUser.value) return renderNeedLogin();
  try {
    await (loadP ??= load());
  } catch (e) {
    loadP = null;
    if (currentUser.value) main.innerHTML = `<div class="notice error">문서를 불러오지 못했습니다: ${esc(errorMessage(e))}</div>`;
    return;
  }
  // 불러오는 사이에 로그아웃했으면 보여 주지 않음
  if (currentUser.value && !dirty) render(currentUser.value);
});
