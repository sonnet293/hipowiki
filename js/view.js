// js/view.js — 문서 보기 페이지 (index.html?w=제목[&rev=판번호])
import { icons } from './icons.js';
import { FRONT_PAGE, SITE_NAME } from './config.js';
import { store, isAdmin, errorMessage } from './store.js';
import { parse, esc, docHref } from './namumark.js';
import { BUILTIN, expandIncludes, applyParams, contentFetcher, fillJobLists, arrangeInfobox } from './templates.js';
import { bindContent } from './content.js';
import { mountLayout, renderSidebar, qs, toast, allDocs, fmtDate, bindDropdown, closeAllDropdowns, currentUser } from './layout.js';

mountLayout();
renderSidebar();

const title = (qs('w') || FRONT_PAGE).trim();
const rev = qs('rev') ? parseInt(qs('rev'), 10) : null;
const main = document.querySelector('.content-card');
document.title = `${title} - ${SITE_NAME}`;

main.innerHTML = `<div class="skeleton" style="height:36px;width:40%;margin-bottom:14px"></div>
  <div class="skeleton" style="height:16px;width:25%;margin-bottom:32px"></div>
  <div class="skeleton" style="height:16px;width:90%;margin-bottom:10px"></div>
  <div class="skeleton" style="height:16px;width:80%;margin-bottom:10px"></div>
  <div class="skeleton" style="height:16px;width:85%"></div>`;

const starKey = `wiki-star:${title}`;
const starCountKey = `wiki-star-count:${title}`;

function headHtml(doc) {
  const starred = localStorage.getItem(starKey) === '1';
  const count = +(localStorage.getItem(starCountKey) || 0);
  const t = encodeURIComponent(title);
  return `<div class="article-head">
    <div class="title-wrap">
      <h1 class="wiki-title"><a href="${esc(docHref(title))}">${esc(title)}</a>${rev ? ` <small>(r${rev} 판)</small>` : ''}</h1>
      <div class="wiki-lastmod">${doc?.updatedAt ? `최근 수정 시각: <time>${fmtDate(doc.updatedAt)}</time>` : ''}</div>
    </div>
    <div class="article-tools">
      <div class="btn-group">
        <button class="btn star-btn${starred ? ' on' : ''}" data-act="star" title="별찜" aria-pressed="${starred}">
          <span class="star-count">${count}</span>${starred ? icons.starSolid : icons.star}</button>
        <a class="btn" href="edit.html?w=${t}" data-testid="edit-btn">${icons.edit}<span>편집</span></a>
        <button class="btn" data-act="discuss">${icons.comments}<span>토론</span></button>
        <a class="btn" href="history.html?w=${t}">${icons.book}<span>역사</span></a>
      </div>
      <div class="dropdown">
        <button class="btn solo" data-toggle aria-expanded="false" title="더보기">${icons.ellipsis}</button>
        <div class="dropdown-menu right">
          <button class="dropdown-item" data-act="raw" hidden>${icons.code} RAW 보기</button>
          <button class="dropdown-item" data-act="copy">${icons.link} 링크 복사</button>
          <a class="dropdown-item" href="history.html?w=${t}">${icons.history} 역사</a>
          <button class="dropdown-item danger" data-act="delete" hidden>${icons.trash} 문서 삭제</button>
        </div>
      </div>
    </div>
  </div>`;
}

function bindHead(doc) {
  main.querySelectorAll('.article-head .dropdown').forEach(bindDropdown);
  const star = main.querySelector('[data-act=star]');
  star.onclick = () => {
    const on = localStorage.getItem(starKey) !== '1';
    let n = +(localStorage.getItem(starCountKey) || 0) + (on ? 1 : -1);
    n = Math.max(0, n);
    localStorage.setItem(starKey, on ? '1' : '0');
    localStorage.setItem(starCountKey, String(n));
    star.classList.toggle('on', on);
    star.setAttribute('aria-pressed', String(on));
    star.innerHTML = `<span class="star-count">${n}</span>${on ? icons.starSolid : icons.star}`;
    star.classList.remove('pop'); void star.offsetWidth; star.classList.add('pop');
    toast(on ? '별찜했습니다.' : '별찜을 해제했습니다.');
  };
  main.querySelector('[data-act=discuss]').onclick = () => toast('이 위키에서는 토론 기능을 지원하지 않습니다.');
  main.querySelector('[data-act=copy]').onclick = async () => {
    closeAllDropdowns();
    try { await navigator.clipboard.writeText(location.href); toast('링크를 복사했습니다.'); } catch { toast(location.href, 5000); }
  };
  main.querySelector('[data-act=raw]').onclick = () => {
    closeAllDropdowns();
    location.href = `edit.html?w=${encodeURIComponent(title)}&raw=1${rev ? '&rev=' + rev : ''}`;
  };
  const del = main.querySelector('[data-act=delete]');
  const showByAuth = (u) => {
    main.querySelector('[data-act=raw]').hidden = !u; // RAW는 로그인한 사람만
    del.hidden = !(doc && !doc.builtin && isAdmin(u));
  };
  showByAuth(currentUser.value);
  document.addEventListener('wiki:auth', (e) => showByAuth(e.detail));
  del.onclick = async () => {
    closeAllDropdowns();
    if (!confirm(`'${title}' 문서를 삭제할까요? (역사는 남고, 다시 만들 수 있습니다)`)) return;
    try { await store.deleteDoc(title, doc.rev); allDocs(true); toast('삭제했습니다.'); setTimeout(() => location.reload(), 700); }
    catch (e) { toast(errorMessage(e), 4000); }
  };
}


/* ----------------------------------------------------- 문서 불러와서 그리기 */
async function load() {
  let doc;
  try {
    doc = rev ? await store.getRevision(title, rev) : await store.getDoc(title);
  } catch (e) {
    main.innerHTML = headHtml(null) + `<div class="notice error">문서를 불러오지 못했습니다: ${esc(errorMessage(e))}<br>
      <span class="muted">Firestore가 생성되었는지, 규칙(firestore.rules)이 배포되었는지 확인하세요.</span></div>`;
    bindHead(null);
    return;
  }
  // 위키에 저장되지 않은 기본 틀은 기본 내용으로 보여 줌
  if ((!doc || doc.deleted) && !rev && BUILTIN[title]) doc = { title, content: BUILTIN[title], rev: 0, updatedAt: null, builtin: true };
  if (!doc || (doc.deleted && !rev)) {
    main.innerHTML = headHtml(null) + `<div class="wiki-content">
      <div class="wiki-paragraph">해당 문서를 찾을 수 없습니다.${doc?.deleted ? ' (삭제된 문서입니다. <a href="history.html?w=' + encodeURIComponent(title) + '">역사</a>)' : ''}</div>
      <div class="wiki-paragraph"><a href="edit.html?w=${encodeURIComponent(title)}" data-testid="create-link">[새 문서 만들기]</a></div>
      <div id="similar"></div></div>`;
    bindHead(null);
    const docs = await allDocs();
    const q = title.toLowerCase();
    const sim = docs.filter((d) => d.title.toLowerCase().includes(q) || q.includes(d.title.toLowerCase())).slice(0, 20);
    if (sim.length) {
      main.querySelector('#similar').innerHTML = `<div class="wiki-paragraph"><b>비슷한 제목의 문서</b></div><ul class="wiki-list">${sim
        .map((d) => `<li><a href="${esc(docHref(d.title))}">${esc(d.title)}</a></li>`).join('')}</ul>`;
    }
    return;
  }
  let src = await expandIncludes(doc.content, contentFetcher(store), 0, [title]);
  if (title.startsWith('틀:')) src = applyParams(src, {}, { showAll: true }); // 틀 문서 자체는 기본값으로 미리보기
  const r = parse(src, { title });
  const cats = r.categories.length
    ? `<div class="wiki-category"><h2>분류</h2><ul>${r.categories.map((c) => `<li><a href="${esc(docHref('분류:' + c))}">${esc(c)}</a></li>`).join('')}</ul></div>`
    : '';
  main.innerHTML = headHtml(doc) +
    (doc.builtin ? `<div class="notice">기본으로 들어 있는 틀입니다. 편집해서 저장하면 이 위키 전용 틀이 됩니다.</div>` : '') +
    (rev ? `<div class="notice warn">[주의!] 문서의 이전 버전(r${rev} 판)을 보고 있습니다. <a href="${esc(docHref(title))}">최신 버전으로 이동</a></div>` : '') +
    cats + `<div class="wiki-content">${r.html}</div>` +
    `<div class="wiki-license"><p>${doc.builtin ? '기본 틀' : `이 문서는 r${doc.rev} 판입니다.`} 관리자로 등록된 계정만 문서를 편집할 수 있습니다.<br>
      ${esc(SITE_NAME)}의 문서는 Firebase Firestore에, 이미지는 Supabase Storage에 보관됩니다.</p></div>`;
  bindHead(doc);
  arrangeInfobox(main.querySelector('.wiki-content')); // 직업 정보는 목차 옆으로
  bindContent(main.querySelector('.wiki-content'), r.footnotes);
  fillJobLists(main, store, title); // [직업목록] 자리 채우기
  if (location.hash) {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    target?.scrollIntoView();
  }
}
load();
