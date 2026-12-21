// js/history.js — 역사(판 목록) 페이지 (history.html?w=제목)
import { icons } from './icons.js';
import { SITE_NAME, FRONT_PAGE } from './config.js';
import { store, isAdmin, errorMessage } from './store.js';
import { esc, docHref } from './namumark.js';
import { mountLayout, renderSidebar, qs, toast, fmtDate, authReady, allDocs } from './layout.js';

mountLayout();
renderSidebar();
const title = (qs('w') || FRONT_PAGE).trim();
document.title = `${title} (역사) - ${SITE_NAME}`;
const main = document.querySelector('.content-card');
const t = encodeURIComponent(title);

main.innerHTML = `<div class="article-head"><div class="title-wrap">
  <h1 class="wiki-title"><a href="${esc(docHref(title))}">${esc(title)}</a> <small>(역사)</small></h1></div>
  <div class="article-tools"><div class="btn-group">
    <a class="btn" href="${esc(docHref(title))}">${icons.book}<span>문서</span></a>
    <a class="btn" href="edit.html?w=${t}">${icons.edit}<span>편집</span></a></div></div></div>
  <ul class="history-list"><li class="skeleton" style="height:22px"></li></ul>`;

(async () => {
  let revs;
  try { revs = await store.listRevisions(title); } catch (e) {
    main.querySelector('.history-list').outerHTML = `<div class="notice error">${esc(errorMessage(e))}</div>`;
    return;
  }
  const user = await authReady();
  const list = main.querySelector('.history-list');
  if (!revs.length) { list.outerHTML = '<p class="muted">역사가 없습니다.</p>'; return; }
  list.innerHTML = revs.map((r, k) => {
    const prev = revs[k + 1];
    const diff = (r.length || 0) - (prev?.length || 0);
    return `<li><time>${fmtDate(r.updatedAt)}</time>
      <span>(<a href="index.html?w=${t}&rev=${r.rev}">보기</a>${
        user ? ` | <a href="edit.html?w=${t}&raw=1&rev=${r.rev}">RAW</a>` : ''}${
        isAdmin(user) && k > 0 ? ` | <a href="#" data-revert="${r.rev}">이 판으로 되돌리기</a>` : ''})</span>
      <span class="rev">r${r.rev}</span>
      <span class="diff ${diff >= 0 ? 'plus' : 'minus'}">(${diff >= 0 ? '+' : ''}${diff})</span>
      ${r.summary ? `<span class="muted">(${esc(r.summary)})</span>` : ''}</li>`;
  }).join('');
  list.querySelectorAll('[data-revert]').forEach((a) => (a.onclick = async (e) => {
    e.preventDefault();
    const n = +a.dataset.revert;
    if (!confirm(`r${n} 판으로 되돌릴까요?`)) return;
    try {
      const old = await store.getRevision(title, n);
      await store.saveDoc(title, old.content, `r${n}으로 되돌림`, revs[0].rev);
      allDocs(true);
      toast('되돌렸습니다.');
      setTimeout(() => location.reload(), 600);
    } catch (ex) { toast(errorMessage(ex), 5000); }
  }));
})();
