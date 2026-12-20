// js/content.js — 문서 본문 동작 (문서 보기 페이지와 편집 미리보기에서 같이 씀)
import { esc } from './namumark.js';
import { allDocs } from './layout.js';

/* ----------------------------------------------------- 본문 동작 (접기, 각주, 링크) */
export function animateToggle(el, show, onDone) {
  // 문단 접기와 {{{#!folding}}} 에 쓰는 높이 애니메이션
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return onDone();
  const start = show ? 0 : el.scrollHeight;
  el.classList.add('animating');
  el.style.height = start + 'px';
  el.style.opacity = show ? '0' : '1';
  if (show) onDone();
  requestAnimationFrame(() => {
    el.style.height = (show ? el.scrollHeight : 0) + 'px';
    el.style.opacity = show ? '1' : '0';
  });
  const end = () => {
    el.classList.remove('animating');
    el.style.height = el.style.opacity = '';
    if (!show) onDone();
    el.removeEventListener('transitionend', end);
  };
  el.addEventListener('transitionend', end);
  setTimeout(() => el.classList.contains('animating') && end(), 400);
}

/** 문서 본문의 동작 연결: 문단 접기, [펼치기·접기], 이미지 표시, 각주 팝업, 없는 문서 링크 색 */
export function bindContent(root, footnotes = []) {
  // 문단 제목 클릭 → 접기/펼치기
  root.querySelectorAll('.wiki-heading').forEach((h) => {
    h.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      const content = h.nextElementSibling;
      const folded = !h.classList.contains('wiki-heading-folded');
      h.classList.toggle('wiki-heading-folded', folded);
      if (folded) animateToggle(content, false, () => content.classList.add('wiki-heading-content-folded'));
      else animateToggle(content, true, () => content.classList.remove('wiki-heading-content-folded'));
    });
  });
  // [ 펼치기 · 접기 ] 블록
  root.querySelectorAll('.wiki-folding > .wiki-folding-title').forEach((t) => {
    const toggle = () => {
      const box = t.parentElement;
      const body = t.nextElementSibling;
      const open = !box.classList.contains('open');
      if (open) animateToggle(body, true, () => box.classList.add('open'));
      else animateToggle(body, false, () => box.classList.remove('open'));
      t.setAttribute('aria-expanded', String(open));
    };
    t.addEventListener('click', toggle);
    t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  });
  // 이미지가 로드되면 서서히 나타나게
  root.querySelectorAll('img.wiki-image').forEach((img) => {
    const done = () => img.classList.add('loaded');
    if (img.complete && img.naturalWidth) done();
    img.addEventListener('load', done);
    img.addEventListener('error', () => img.classList.add('broken'));
  });
  // 각주 팝업 (PC: 마우스 올리기, 모바일: 탭)
  let pop = null;
  const hide = () => { pop?.remove(); pop = null; };
  // 팝업 위로 마우스를 옮겨도 바로 닫히지 않게 약간 늦게 닫음
  let hideTimer = null;
  const hideSoon = () => { clearTimeout(hideTimer); hideTimer = setTimeout(hide, 120); };
  const show = (a) => {
    hide();
    const f = footnotes.find((x) => String(x.n) === a.dataset.fn);
    if (!f) return;
    // 원본과 같은 흰 상자: 링크 위쪽에 띄우고, 공간이 없으면 아래쪽
    pop = document.createElement('div');
    pop.className = 'popper';
    pop.innerHTML = `<div class="popper__arrow"></div><div class="popper__inner"><a href="#rfn-${f.n}">[${esc(f.label)}]</a> ${f.html}</div>`;
    document.body.append(pop);
    const r = a.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const center = scrollX + r.left + r.width / 2;
    const left = Math.max(scrollX + 8, Math.min(center - w / 2, scrollX + document.documentElement.clientWidth - w - 8));
    const top = r.top - h - 10 >= 0;
    pop.setAttribute('x-placement', top ? 'top' : 'bottom');
    pop.style.left = left + 'px';
    pop.style.top = (top ? scrollY + r.top - h - 5 : scrollY + r.bottom + 5) + 'px';
    pop.querySelector('.popper__arrow').style.left = Math.max(4, Math.min(w - 14, center - left - 5)) + 'px';
  };
  const touch = matchMedia('(hover: none)').matches;
  root.querySelectorAll('a.wiki-fn-content').forEach((a) => {
    if (!touch) {
      a.addEventListener('mouseenter', () => { clearTimeout(hideTimer); show(a); pop?.addEventListener('mouseenter', () => clearTimeout(hideTimer)); pop?.addEventListener('mouseleave', hideSoon); });
      a.addEventListener('mouseleave', hideSoon);
    }
    a.addEventListener('click', (e) => {
      if (touch) { e.preventDefault(); pop ? hide() : show(a); }
    });
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.wiki-fn-content, .popper')) hide(); });
  // 없는 문서로 가는 링크는 빨간색
  allDocs().then((docs) => {
    const have = new Set(docs.map((d) => d.title));
    root.querySelectorAll('a.wiki-link-internal[data-title]').forEach((a) => {
      if (!have.has(a.dataset.title)) a.classList.add('not-exist');
    });
  });
  // 목차 플로팅 버튼 (문서 보기 페이지에만 있음)
  const tocBtn = document.querySelector('.float-btns [data-act=toc]');
  if (tocBtn) tocBtn.hidden = !root.querySelector('#toc');
}
