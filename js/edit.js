// js/edit.js — 편집 페이지 (edit.html?w=제목[&section=문단번호][&raw=1][&rev=판번호])
import { icons } from './icons.js';
import { SITE_NAME, FRONT_PAGE } from './config.js';
import { store, isAdmin, errorMessage } from './store.js';
import { parse, esc, docHref, sectionRange } from './namumark.js';
import { mountLayout, qs, toast, authReady, allDocs, bindDropdown, closeAllDropdowns } from './layout.js';
import { bindContent } from './content.js';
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
  ['sep'],
  ['heading', '문단 제목', '\n# ', '\n', '문단 제목'],
  ['link', '링크', '[[', ']]', '문서 이름'],
  ['quote', '인용', '\n> ', '\n', '인용문'],
  ['list', '목록', '\n * ', '\n', '항목'],
  ['code', '각주', '[* ', ']', '각주 내용'],
  ['sep'],
  ['image', '이미지 올리기', null],
];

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
  if (!rawOnly && !user) {
    notice = `<div class="notice warn" data-testid="need-login">이 문서를 편집하려면 로그인이 필요합니다. 아래는 문서의 원본입니다.
      <a href="login.html?redirect=${encodeURIComponent('edit.html' + location.search)}">[로그인]</a></div>`;
  } else if (!rawOnly && user && !isAdmin(user)) {
    notice = `<div class="notice error">이 계정(${esc(user.email || user.uid)})은 편집 권한이 없습니다.
      js/config.js 와 firestore.rules 에 UID <code>${esc(user.uid)}</code> 를 추가하세요.</div>`;
  }

  // 새 문서면 팀별 양식을 고를 수 있게 함
  const starter = can && (!doc || doc._deleted) && !title.startsWith('틀:') ? `<div class="doc-starter" data-testid="starter"><span>문서 양식</span>
      <button class="btn team-mafia" type="button" data-team="마피아팀">마피아팀 문서</button>
      <button class="btn team-citizen" type="button" data-team="시민팀">시민팀 문서</button>
      <button class="btn team-cult" type="button" data-team="교주팀">교주팀 문서</button>
      <button class="btn" type="button" data-team="">빈 문서</button></div>` : '';

  main.innerHTML = head + notice + starter + `
    <div class="edit-tabs" role="tablist">
      <button class="edit-tab active" data-tab="raw" role="tab">${can ? 'RAW 편집' : 'RAW'}</button>
      <button class="edit-tab" data-tab="preview" role="tab" data-testid="preview-tab">미리보기</button>
    </div>
    ${can ? `<div class="edit-toolbar">${TOOLS.map((t) => (t[0] === 'sep' ? '<span class="tool-sep"></span>' : `<button class="tool-btn" type="button" data-tool="${t[0]}" title="${t[1]}">${icons[t[0]]}${t[0] === 'image' ? '<span>이미지</span>' : ''}</button>`)).join('')}
      <span class="tool-sep"></span>
      <div class="dropdown tool-dd"><button class="tool-btn" type="button" data-toggle aria-expanded="false" title="틀 넣기" data-testid="tpl-btn">${icons.file}<span>틀</span>${icons.caret}</button>
        <div class="dropdown-menu tpl-menu"></div></div>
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

async function uploadFiles(ta, files) {
  const imgs = [...files].filter((f) => /^image\/(png|jpe?g|gif|webp)$/.test(f.type));
  if (!imgs.length) return toast('PNG, JPG, GIF, WEBP 이미지만 올릴 수 있습니다.');
  const bar = main.querySelector('.upload-progress');
  bar.hidden = false;
  let hinted = false;
  try {
    for (const f of imgs) {
      if (f.size > 10 * 1024 * 1024) { toast(`${f.name}: 10MB 이하만 올릴 수 있습니다.`); continue; }
      const path = await store.uploadImage(f);
      // 안내 문구 자리면 문구를 그림으로 바꿈 (여러 장이면 다음 문구로 이어서)
      if (hinted) selectNextHint(ta);
      hinted = selectHint(ta) || hinted;
      const picked = ta.value.slice(ta.selectionStart, ta.selectionEnd) === IMAGE_HINT;
      if (picked) ta.setRangeText('', ta.selectionStart, ta.selectionEnd, 'end');
      // 틀의 그림 칸(예: "아이콘=" 바로 뒤)이면 경로만, 본문이나 글 칸(예: "마피아팀=")이면 [[파일:…]] 로 넣음
      const line = ta.value.slice(ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1, ta.selectionStart);
      const key = /(?:^|,)\s*([^=,[\]{}|]{1,40})=\s*$/.exec(line)?.[1].trim();
      insert(ta, IMAGE_KEYS.has(key) ? path : `[[파일:${path}]]`);
      toast(`이미지를 올렸습니다: ${f.name}`);
    }
  } catch (e) {
    toast(errorMessage(e), 5000);
  } finally {
    bar.hidden = true;
  }
}

function bindEditor(ta) {
  ta.addEventListener('input', () => (dirty = true));
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') { e.preventDefault(); insert(ta, '    '); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); main.querySelector('.edit-footer').requestSubmit(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); insert(ta, "'''", "'''", '굵은 글씨'); }
  });
  // 안내 문구를 누르면 문구 전체를 선택 → 바로 그림을 올리거나 지울 수 있음
  ta.addEventListener('click', () => { if (ta.selectionStart === ta.selectionEnd) selectHint(ta); });
  const fileInput = main.querySelector('input[type=file]');
  main.querySelectorAll('.tool-btn[data-tool]').forEach((b) => {
    const t = TOOLS.find((x) => x[0] === b.dataset.tool);
    b.onclick = () => (t[0] === 'image' ? fileInput.click() : insert(ta, t[2], t[3], t[4]));
  });
  bindTemplateMenu(ta);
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
    if (content.length > 900000) return toast('문서가 너무 깁니다. (최대 약 90만 자)');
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
    const names = [...new Set([...Object.keys(BUILTIN), ...docs.map((d) => d.title).filter((t) => t.startsWith('틀:'))])].sort();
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

(async () => {
  try {
    doc = rev ? await store.getRevision(title, rev) : await store.getDoc(title);
  } catch (e) {
    main.innerHTML = `<div class="notice error">문서를 불러오지 못했습니다: ${esc(errorMessage(e))}</div>`;
    return;
  }
  baseRev = doc?.rev || 0;
  fullSource = doc?.content || '';
  // 아직 저장하지 않은 기본 틀은 기본 내용으로 채워서 편집 시작
  if ((!doc || doc.deleted) && !rev && BUILTIN[title]) fullSource = BUILTIN[title];
  if (doc?.deleted && !rev) doc = Object.assign(doc, { _deleted: true });
  const user = await authReady();
  render(user);
  document.addEventListener('wiki:auth', (e) => { if (!dirty) render(e.detail); });
})();
