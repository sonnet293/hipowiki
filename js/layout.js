// js/layout.js — 모든 페이지 공통 요소: 내비 바, 검색, 사용자 메뉴, 하단, 떠 있는 버튼, 토스트
import { icons } from './icons.js';
import { SITE_NAME, FRONT_PAGE } from './config.js';
import { store, isAdmin } from './store.js';
import { esc, docHref } from './namumark.js';
import { BUILTIN } from './templates.js';

export const qs = (k) => new URLSearchParams(location.search).get(k);
export const currentUser = { value: undefined }; // undefined = 아직 로그인 상태를 모름
const authWaiters = [];

/** Firebase가 처음 로그인 상태를 알려주면 완료되는 Promise */
export const authReady = () =>
  new Promise((res) => (currentUser.value !== undefined ? res(currentUser.value) : authWaiters.push(res)));

let titlesP;
/** 전체 문서 제목 목록 (검색 자동완성, 랜덤 문서, 빨간 링크용으로 한 번만 불러와 캐시) */
export function allDocs(force = false) {
  if (force || !titlesP) {
    titlesP = store.listDocs().catch((e) => { console.warn('listDocs', e); return []; }).then((docs) => {
      // 아직 저장하지 않은 기본 틀도 "있는 문서"로 취급 (빨간 링크 방지)
      const have = new Set(docs.map((d) => d.title));
      return [...docs, ...Object.keys(BUILTIN).filter((t) => !have.has(t)).map((title) => ({ title, updatedAt: null, length: BUILTIN[title].length }))];
    });
  }
  return titlesP;
}

/** 일반 문서인지 (틀 문서는 문서 목록, 모든 문서, 랜덤 문서에서 뺌) */
export const isArticle = (title) => !title.startsWith('틀:');

/* ------------------------------------------------------------ 토스트 알림 */
export function toast(msg, ms = 2400) {
  let wrap = document.querySelector('.toast-wrap');
  if (!wrap) { wrap = document.createElement('div'); wrap.className = 'toast-wrap'; document.body.append(wrap); }
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = msg;
  wrap.append(t);
  setTimeout(() => { t.classList.add('out'); t.addEventListener('animationend', () => t.remove()); }, ms);
}

/* ------------------------------------------------------------ 드롭다운 */
function bindDropdown(dd) {
  const btn = dd.querySelector('[data-toggle]');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !dd.classList.contains('open');
    closeAllDropdowns();
    dd.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
  });
}
export function closeAllDropdowns() {
  document.querySelectorAll('.dropdown.open').forEach((d) => {
    d.classList.remove('open');
    d.querySelector('[data-toggle]')?.setAttribute('aria-expanded', 'false');
  });
}
document.addEventListener('click', (e) => { if (!e.target.closest('.dropdown-menu')) closeAllDropdowns(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAllDropdowns(); });
export { bindDropdown };

/* ------------------------------------------------------------ 검색 */
function searchFormHtml(id) {
  return `<form class="search-form" role="search" data-search="${id}" autocomplete="off">
    <input type="search" name="q" placeholder="여기에서 검색" aria-label="검색" />
    <button type="submit" class="search-btn" name="mode" value="search" title="검색">${icons.search}</button>
    <button type="submit" class="go-btn" name="mode" value="go" title="이동">${icons.arrowRight}</button>
  </form>`;
}

function bindSearch(form) {
  const input = form.querySelector('input');
  let list = null;
  let active = -1;
  let mode = 'go';
  // 실제 마우스 클릭만 모드를 바꿈 (Enter를 누를 때 생기는 가짜 클릭은 detail이 0이라 무시)
  form.querySelectorAll('button[type=submit]').forEach((b) => b.addEventListener('click', (e) => { if (e.detail > 0 || e.pointerType) mode = b.value; }));
  form.querySelectorAll('button[type=submit]').forEach((b) => b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') mode = b.value; }));
  const close = () => { list?.remove(); list = null; active = -1; };
  input.addEventListener('input', async () => {
    const q = input.value.trim().toLowerCase();
    if (!q) return close();
    const docs = await allDocs();
    const hits = docs.map((d) => d.title).filter((t) => t.toLowerCase().includes(q))
      .sort((a, b) => a.toLowerCase().indexOf(q) - b.toLowerCase().indexOf(q) || a.length - b.length).slice(0, 10);
    if (!hits.length) return close();
    if (!list) { list = document.createElement('ul'); list.className = 'search-suggest'; form.append(list); }
    list.innerHTML = hits.map((t) => `<li><a href="${esc(docHref(t))}">${esc(t)}</a></li>`).join('');
    active = -1;
  });
  input.addEventListener('keydown', (e) => {
    // Enter = 검색 결과가 아니라 해당 문서로 바로 이동 (→ 버튼과 같음)
    if (e.key === 'Enter' && !e.isComposing) { mode = 'go'; }
    if (!list) return;
    const items = [...list.querySelectorAll('a')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((a, k) => a.classList.toggle('active', k === active));
      input.value = items[active].textContent;
    }
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return input.focus();
    const m = mode; mode = 'go';
    location.href = m === 'search' ? `all.html?q=${encodeURIComponent(q)}` : docHref(q);
  });
}

export async function goRandom() {
  const docs = (await allDocs()).filter((d) => isArticle(d.title));
  if (!docs.length) return toast('아직 문서가 없습니다.');
  const pick = docs[Math.floor(Math.random() * docs.length)];
  location.href = docHref(pick.title);
}

/* ------------------------------------------------------------ 사용자(로그인) 메뉴 */
function renderUserMenu(menu, user) {
  const back = encodeURIComponent(location.pathname.split('/').pop() + location.search);
  if (!user) {
    menu.innerHTML = `
      <div class="dropdown-header">편집하려면 로그인하세요.</div>
      <a class="dropdown-item dropdown-login" href="login.html?redirect=${back}" data-testid="login-link">${icons.signIn} 로그인</a>`;
    return;
  }
  menu.innerHTML = `
    <div class="dropdown-header"><b>${esc(user.email || '')}</b>${isAdmin(user) ? '관리자 (편집 가능)' : '편집 권한 없음'}<br>
      <span>UID: <code>${esc(user.uid)}</code></span></div>
    <button class="dropdown-item" data-act="copy-uid">${icons.copy} UID 복사</button>
    <div class="dropdown-divider"></div>
    <button class="dropdown-item" data-act="logout" data-testid="logout">${icons.signOut} 로그아웃</button>`;
  menu.querySelector('[data-act=copy-uid]').onclick = async () => {
    try { await navigator.clipboard.writeText(user.uid); toast('UID를 복사했습니다.'); } catch { toast(user.uid, 5000); }
    closeAllDropdowns();
  };
  menu.querySelector('[data-act=logout]').onclick = async () => {
    await store.logout();
    closeAllDropdowns();
    toast('로그아웃했습니다.');
  };
}

/* ------------------------------------------------------------ 공통 요소 붙이기 */
export function mountLayout({ sidebar = true, floating = sidebar } = {}) {
  const nav = document.createElement('nav');
  nav.className = 'nav';
  nav.innerHTML = `
    <div class="nav-inner">
      <a class="nav-logo" href="${esc(docHref(FRONT_PAGE))}" aria-label="${esc(SITE_NAME)} 대문">${icons.logo}<span>${esc(SITE_NAME)}</span></a>
      <div class="nav-menu">
        <a class="nav-link" href="all.html" title="모든 문서">${icons.list}<span class="label">모든 문서</span></a>
        <button class="nav-link" data-act="random" title="랜덤 문서">${icons.dice}<span class="label">랜덤 문서</span></button>
        <div class="dropdown">
          <button class="nav-link" data-toggle aria-expanded="false" aria-haspopup="true" title="특수 기능">${icons.tools}<span class="label">특수 기능</span>${icons.caret.replace('class="ic"', 'class="ic caret"')}</button>
          <div class="dropdown-menu" role="menu">
            <a class="dropdown-item" href="all.html">${icons.list} 모든 문서</a>
            <button class="dropdown-item" data-act="random">${icons.dice} 랜덤 문서</button>
            <button class="dropdown-item" data-act="new">${icons.plus} 새 문서 만들기</button>
          </div>
        </div>
      </div>
      <div class="nav-spacer"></div>
      <div class="nav-search">
        <button class="random-btn" data-act="random" title="랜덤 문서">${icons.shuffle}</button>
        ${searchFormHtml('desk')}
      </div>
      <div class="nav-icons">
        <button class="nav-link" data-act="notice" title="알림">${icons.bell}</button>
        <div class="dropdown">
          <button class="nav-link user-btn" data-toggle aria-expanded="false" aria-haspopup="true" title="로그인" data-testid="user-btn">${icons.user}</button>
          <div class="dropdown-menu right user-menu" role="menu"></div>
        </div>
      </div>
    </div>`;
  const msearch = document.createElement('div');
  msearch.className = 'm-search';
  msearch.innerHTML = `<button class="random-btn" data-act="random" title="랜덤 문서">${icons.shuffle}</button>${searchFormHtml('mobile')}`;
  document.body.prepend(nav, msearch);

  nav.querySelectorAll('.dropdown').forEach(bindDropdown);
  document.querySelectorAll('.search-form').forEach(bindSearch);
  document.querySelectorAll('[data-act=random]').forEach((b) => b.addEventListener('click', goRandom));
  nav.querySelector('[data-act=notice]').addEventListener('click', () => toast('새 알림이 없습니다.'));
  nav.querySelector('[data-act=new]').addEventListener('click', () => {
    closeAllDropdowns();
    const t = prompt('새 문서 제목');
    if (t && t.trim()) location.href = `edit.html?w=${encodeURIComponent(t.trim())}`;
  });

  if (!sidebar) document.querySelector('.sidebar')?.remove();

  const foot = document.createElement('footer');
  foot.className = 'site-footer';
  foot.innerHTML = `<div class="row"><b>${esc(SITE_NAME)}</b><a href="${esc(docHref(FRONT_PAGE))}">대문</a><a href="all.html">모든 문서</a></div>
    <div class="small">문서는 Firebase Firestore, 이미지는 Supabase Storage에 저장됩니다.</div>`;
  document.body.append(foot);

  const fl = document.createElement('div');
  fl.className = 'float-btns';
  fl.innerHTML = `<button class="float-btn" data-act="toc" title="목차" hidden>${icons.list}</button>
    <div class="grp"><button class="float-btn" data-act="top" title="맨 위로">${icons.arrowUp}</button>
    <button class="float-btn" data-act="bottom" title="맨 아래로">${icons.arrowDown}</button></div>`;
  if (floating) document.body.append(fl);
  fl.querySelector('[data-act=top]').onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
  fl.querySelector('[data-act=bottom]').onclick = () => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
  fl.querySelector('[data-act=toc]').onclick = () => document.getElementById('toc')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const userBtn = nav.querySelector('.user-btn');
  const menu = nav.querySelector('.user-menu');
  store.onAuth((user) => {
    currentUser.value = user;
    renderUserMenu(menu, user);
    userBtn.classList.toggle('logged-in', !!user);
    userBtn.title = user ? user.email || '계정' : '로그인';
    authWaiters.splice(0).forEach((r) => r(user));
    document.dispatchEvent(new CustomEvent('wiki:auth', { detail: user }));
  });
}

/** 사이드바 "문서 목록" 채우기 (최근 수정 순) */
export async function renderSidebar() {
  const side = document.querySelector('.sidebar');
  if (!side) return;
  side.innerHTML = `<section class="side-box"><h3>${icons.book}<span>문서 목록</span><a class="more" href="all.html" title="모든 문서">${icons.chevronRight}</a></h3>
    <ul class="side-list"><li class="skeleton" style="height:20px"></li><li class="skeleton" style="height:20px"></li><li class="skeleton" style="height:20px"></li></ul></section>`;
  const docs = (await allDocs()).filter((d) => isArticle(d.title)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 10);
  side.querySelector('.side-list').innerHTML = docs.length
    ? docs.map((d) => `<li><a href="${esc(docHref(d.title))}"><span class="t">${esc(d.title)}</span><span class="d">${relTime(d.updatedAt)}</span></a></li>`).join('')
    : '<li class="side-empty">아직 문서가 없습니다.</li>';
}

export function relTime(d) {
  if (!d) return '';
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (s < 60) return `${Math.floor(s)}초 전`;
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}일 전`;
  return fmtDate(d).slice(0, 10);
}
export const fmtDate = (d) => {
  if (!d) return '-';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
