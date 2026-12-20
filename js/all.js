// js/all.js — 모든 문서 / 검색 결과 페이지 (all.html[?q=검색어])
import { SITE_NAME } from './config.js';
import { esc, docHref } from './namumark.js';
import { mountLayout, renderSidebar, qs, allDocs, isArticle } from './layout.js';

mountLayout();
renderSidebar();
const q = (qs('q') || '').trim();
document.title = `${q ? `"${q}" 검색 결과` : '모든 문서'} - ${SITE_NAME}`;
const main = document.querySelector('.content-card');
main.innerHTML = `<div class="article-head"><div class="title-wrap"><h1 class="wiki-title">${q ? `"${esc(q)}" 검색 결과` : '모든 문서'}</h1>
  <div class="wiki-lastmod" id="count"></div></div></div><div id="list"><div class="skeleton" style="height:120px"></div></div>`;

(async () => {
  let docs = (await allDocs()).slice().sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  // 모든 문서 목록에는 일반 문서만, 검색 결과에는 틀도 포함
  docs = q ? docs.filter((d) => d.title.toLowerCase().includes(q.toLowerCase())) : docs.filter((d) => isArticle(d.title));
  main.querySelector('#count').textContent = `${docs.length}개 문서`;
  main.querySelector('#list').innerHTML = (q ? `<div class="wiki-paragraph"><a href="${esc(docHref(q))}">'${esc(q)}' 문서로 바로 가기</a></div>` : '') +
    (docs.length ? `<ul class="doc-list">${docs.map((d) => `<li><a href="${esc(docHref(d.title))}">${esc(d.title)}</a></li>`).join('')}</ul>`
      : '<p class="muted">문서가 없습니다.</p>');
})();
