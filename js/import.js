// js/import.js — 브라우저로 저장한 나무위키 문서(.mhtml, 또는 .html + _files 폴더)를 우리 위키 문법으로 바꿈
//
// 순서: readSaved(파일들) → convert(저장본) → { text, images, … } → fillImages(text, 그림 이름 → 경로)
//
// 나무위키의 클래스 이름은 배포할 때마다 바뀌는 난수라서 이름을 직접 쓰지 않음.
// 대신 CSS 에 ".난수, .wiki-size-up-1 { … }" 처럼 읽을 수 있는 이름이 나란히 있는 것을 이용해 원래 이름을 알아냄.
import { parse, sanitizeStyle } from './mark.js';
import { JOB_SECTIONS } from './jobs.js';

const ZW = '\u200b'; // 글자의 ] } ' 가 바로 뒤 문법 기호와 붙어 잘못 읽히는 것을 막는 보이지 않는 글자
const IMG_OPEN = '\ue000';
const IMG_CLOSE = '\ue001';
const KNOWN = new Map(JOB_SECTIONS.flatMap((s) => s.jobs.map((j) => [j.name, j])));
const baseName = (u) => { const n = String(u || '').split(/[?#]/)[0].split('/').pop(); try { return decodeURIComponent(n); } catch { return n; } };
const squash = (s) => s.replace(/[\s\u200b]+/g, '');

/* =================================================== 저장본 읽기 */

const latin1 = new TextDecoder('latin1');
const toBytes = (bin) => Uint8Array.from(bin, (c) => c.charCodeAt(0) & 255);

/** MHTML → { html, css, files: Map(파일 이름 → Blob), frames: Map(cid → 주소) } */
function parseMhtml(buffer) {
  // latin1(windows-1252)로 읽으면 0x80~0x9f 가 바뀌므로 8비트 본문은 바이트에서 직접 만듦
  const u8 = new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode(...u8.subarray(i, i + 32768));
  const boundary = /boundary="?([^"\r\n;]+)"?/i.exec(bin.slice(0, 5000))?.[1];
  if (!boundary) throw new Error('MHTML 파일이 아니거나 손상된 파일입니다.');
  const out = { html: '', css: '', files: new Map(), frames: new Map() };
  for (const part of bin.split('--' + boundary).slice(1)) {
    const cut = /\r?\n\r?\n/.exec(part);
    if (!cut) continue;
    const head = part.slice(0, cut.index).replace(/\r?\n[ \t]+/g, ' ');
    const get = (k) => new RegExp(`^${k}:\\s*(.+)$`, 'im').exec(head)?.[1].trim() || '';
    let body = part.slice(cut.index + cut[0].length);
    const enc = get('Content-Transfer-Encoding').toLowerCase();
    if (enc === 'base64') body = atob(body.replace(/[^A-Za-z0-9+/=]/g, ''));
    else if (enc === 'quoted-printable') body = body.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
    const type = get('Content-Type').split(';')[0].toLowerCase();
    const loc = get('Content-Location');
    const cid = get('Content-ID').replace(/^<|>$/g, '');
    if (type === 'text/html') {
      if (!out.html) out.html = new TextDecoder().decode(toBytes(body));
      else if (cid) out.frames.set('cid:' + cid, loc);
    } else if (type === 'text/css') out.css += new TextDecoder().decode(toBytes(body)) + '\n';
    else if (type.startsWith('image/')) out.files.set(baseName(loc), new Blob([toBytes(body)], { type }));
  }
  return out;
}

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };

/** 고른 파일들(.mhtml 하나, 또는 .html 과 _files 폴더 안의 파일들)을 읽음 */
export async function readSaved(files) {
  const list = [...files];
  const mht = list.find((f) => /\.(mhtml?|mht)$/i.test(f.name));
  if (mht) return parseMhtml(await mht.arrayBuffer());
  // 폴더 안에도 광고·영상용 html 이 있으므로 나무위키 본문이 든 것만 고름
  let html = '';
  for (const f of list.filter((x) => /\.html?$/i.test(x.name)).sort((a, b) => b.size - a.size)) {
    const t = await f.text();
    if (/namu\.wiki\/w\//.test(t) && /<h2[\s>]/i.test(t)) { html = t; break; }
  }
  if (!html) throw new Error('나무위키 문서를 저장한 파일(.mhtml 또는 .html)을 골라 주세요.');
  const out = { html, css: '', files: new Map(), frames: new Map() };
  for (const f of list) {
    const ext = f.name.split('.').pop().toLowerCase();
    if (ext === 'css') out.css += (await f.text()) + '\n';
    else if (MIME[ext]) out.files.set(f.name, new Blob([f], { type: MIME[ext] }));
  }
  return out;
}

/* =================================================== CSS 읽기 */

function styleRules(css) {
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    return [...sheet.cssRules].filter((r) => r.selectorText);
  } catch { return []; }
}
const classesOf = (sel) => [...sel.replace(/\[[^\]]*\]/g, '').matchAll(/\.((?:\\[0-9a-f]{1,6}\s?|\\.|[\w-]|[^\x00-\x7f])+)/gi)]
  .map((m) => m[1].replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gi, (_, h, c) => (h ? String.fromCodePoint(parseInt(h, 16)) : c)));
const READABLE = /^(wiki-|table-|toc-|footnote-|not-exist)/;

/** 난수 클래스 → 읽을 수 있는 이름. 선택자가 딱 두 개이고 모양이 같은 규칙에서만 짝을 지음 */
function classNames(rules) {
  const map = new Map();
  for (const r of rules) {
    const sels = r.selectorText.split(',').map(classesOf);
    if (sels.length !== 2 || sels[0].length !== sels[1].length) continue;
    const [a, b] = sels.some((s, i) => i && s.some((c) => READABLE.test(c))) ? sels : [sels[1], sels[0]];
    a.forEach((c, i) => { if (c !== b[i] && READABLE.test(b[i]) && !READABLE.test(c)) map.set(c, b[i]); });
  }
  return map;
}

/* =================================================== 스타일 값 정리 */

const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

/** light-dark(밝은 값, 어두운 값) → 밝은 값, rgb() → #rrggbb */
function cleanValue(v) {
  for (let at; (at = v.indexOf('light-dark(')) >= 0;) {
    let depth = 0;
    let comma = -1;
    let i = at + 10;
    for (; i < v.length; i++) {
      if (v[i] === '(') depth++;
      else if (v[i] === ')') { if (--depth === 0) break; } else if (v[i] === ',' && depth === 1 && comma < 0) comma = i;
    }
    v = v.slice(0, at) + v.slice(at + 11, comma < 0 ? i : comma).trim() + v.slice(i + 1);
  }
  return v.replace(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)/g,
    (_, r, g, b, a) => '#' + hex2(r) + hex2(g) + hex2(b) + (a != null && +a < 1 ? hex2(a * 255) : '')).trim();
}

function styleMap(text) {
  const map = new Map();
  for (const d of String(text || '').split(/;(?![^(]*\))/)) {
    const i = d.indexOf(':');
    if (i < 0) continue;
    const k = d.slice(0, i).trim().toLowerCase();
    const v = cleanValue(d.slice(i + 1).replace(/!important/g, '').replace(/"/g, "'"));
    // 원본에서도 효과가 없는 잘못된 값은 버림
    if (!v || (k === 'float' && v === 'center') || (/^padding/.test(k) && /(^|\s)-/.test(v)) || (k === 'background-image' && /^#/.test(v))) continue;
    map.delete(k);
    map.set(k, v);
  }
  return map;
}
const styleText = (map) => sanitizeStyle([...map].map(([k, v]) => `${k}:${v}`).join(';'));
const color = (v) => (v && /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(v) && !/^(inherit|initial|unset|revert|currentcolor)$/i.test(v) ? v.replace(/^#?/, '#') : null);
const lenOpt = (v) => (/^\d+(\.\d+)?(px|%|em|rem)$/.test(v || '') ? v.replace(/px$/, '') : null);

/* =================================================== 변환 */

const BLOCK = new Set(['DIV', 'P', 'TABLE', 'UL', 'OL', 'DETAILS', 'HR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'DL', 'SECTION', 'ARTICLE']);
const BLOCK_SEL = [...BLOCK].join(',').toLowerCase();
const HARD_SEL = 'table,ul,ol,details,hr,h1,h2,h3,h4,h5,h6,blockquote,pre'; // 한 줄 안에 넣을 수 없는 것
const MACRO = '(?:목차|tableofcontents|각주|footnote|br|clearfix|직업목록|include|youtube)';

/** 글자를 우리 문법의 기호로 읽히지 않게 함 */
const escText = (s, brackets) => {
  s = s.replace(/\\/g, '\\\\');
  if (brackets) s = s.replace(/[[\]]/g, '\\$&');
  return s.replace(/([[\]{}'_~\-^,|])(?=\1)/g, '$1\\').replace(new RegExp(`\\[(?=\\*|${MACRO}[\\](])`, 'gi'), '[\\');
};

/**
 * 저장본 → { title, url, text, images, notes, sourceTexts, localPath }
 * titles: 우리 위키에 있는 문서 제목들 (같은 제목이면 나무위키 대신 우리 문서로 연결)
 */
export function convert(saved, { titles = [] } = {}) {
  const dom = new DOMParser().parseFromString(saved.html, 'text/html');
  dom.querySelectorAll('script,noscript,template').forEach((e) => e.remove());
  const own = new Set(titles);
  const notes = [];
  const note = (t) => { if (!notes.includes(t)) notes.push(t); };

  /* ---------------- 문서 제목과 본문 찾기 ---------------- */
  const pageOf = (href) => {
    const m = /^(?:https?:)?\/\/namu\.wiki\/w\/([^?#]+)(\?[^#]*)?(?:#(.*))?$/.exec(href) || /^\/w\/([^?#]+)(\?[^#]*)?(?:#(.*))?$/.exec(href);
    if (!m) return null;
    try { return { title: decodeURIComponent(m[1]), query: m[2] || '', hash: decodeURIComponent(m[3] || '') }; } catch { return null; }
  };
  const heads = [...dom.querySelectorAll('h2,h3,h4,h5,h6')].filter((h) => h.querySelector('a[id^="s-"]'));
  if (!heads.length) throw new Error('문서 본문을 찾지 못했습니다. 문단이 있는 나무위키 문서를 저장한 파일인지 확인해 주세요.');
  const title = pageOf(dom.querySelector('link[rel=canonical]')?.getAttribute('href') || '')?.title
    || pageOf(dom.querySelector('h1 a')?.getAttribute('href') || '')?.title || dom.title.replace(/ - 나무위키$/, '');
  const url = 'https://namu.wiki/w/' + title.split('/').map(encodeURIComponent).join('/');

  // 모든 문단 제목과 각주 목록을 품는 가장 작은 상자
  const marks = [...heads, ...dom.querySelectorAll('span[id^="fn-"]'), dom.querySelector('a[href*="#s-"]')].filter(Boolean);
  let root = heads[0].parentElement;
  while (root.parentElement && !marks.every((h) => root.contains(h))) root = root.parentElement;
  const holdsHead = (e) => heads.includes(e) || heads.some((h) => e.contains(h));

  /* ---------------- 클래스 이름 되돌리기, 숨은 칸과 광고 빼기 ---------------- */
  const rules = styleRules(saved.css);
  const names = classNames(rules);
  if (!names.size) note('CSS 파일이 없어 글자 크기와 정렬은 옮기지 못했습니다.');
  for (const e of root.querySelectorAll('[class]')) {
    const extra = [...e.classList].map((c) => names.get(c)).filter(Boolean);
    if (extra.length) e.classList.add(...extra);
  }
  const is = (e, name) => e.classList.contains(name);
  // 문서 안에 <style> 로 적힌 스타일 (틀에서 쓰는 어두운 테마용 구분) → 그 칸의 스타일로
  const extraStyle = new Map();
  for (const r of styleRules([...root.querySelectorAll('style')].map((s) => s.textContent).join('\n'))) {
    if (/dark/i.test(r.selectorText)) continue;
    const c = classesOf(r.selectorText).pop();
    if (c) extraStyle.set(c, (extraStyle.get(c) || '') + ';' + r.style.cssText);
  }
  root.querySelectorAll('style,link,meta,button,input').forEach((e) => e.remove());
  // 눈에 보이지 않는 빈 칸
  root.querySelectorAll('div').forEach((e) => {
    if (!e.children.length && !e.getAttribute('style') && !is(e, 'wiki-clearfix') && !e.id && !e.textContent.trim()) e.remove();
  });
  // 광고: 본문 바로 아래 상자인데 문단 본문과 클래스가 다르고, 문단 번호가 아닌 글자에 이 문서의 #s-… 링크가 걸려 있음
  const isAd = (e) => e.querySelector('table') && [...e.querySelectorAll('a')].some((a) => {
    const p = pageOf(a.getAttribute('href') || '');
    return p && p.title === title && /^s-\d/.test(p.hash) && a.textContent.trim() && !/^[\d.]+$/.test(a.textContent.trim());
  }) && !holdsHead(e) && !e.querySelector('[id^="rfn-"],.wiki-paragraph,.wiki-table');
  const ads = [...root.children].filter(isAd);
  ads.forEach((e) => { note(`광고로 보이는 상자를 뺐습니다: “${e.textContent.trim().replace(/\s+/g, ' ').slice(0, 30)}…”`); e.remove(); });

  /* ---------------- 그림 ---------------- */
  const images = new Map(); // 이름 → { name, url, width }
  const localPath = new Map(); // 이름 → 사이트에 이미 있는 그림
  const realImg = (img) => img.getAttribute('aria-hidden') !== 'true' && !!imgUrl(img);
  function imgUrl(img) {
    const u = img.getAttribute('data-src') || img.getAttribute('src') || '';
    return /^data:/.test(u) ? '' : u.replace(/^\/\//, 'https://');
  }
  function imageToken(img, width = 0) {
    const u = imgUrl(img);
    // 저장한 파일 안의 이름(src)과 원래 주소(data-src)는 확장자 앞이 같음
    const saveName = baseName(img.getAttribute('src') || '');
    const name = saved.files.has(saveName) ? saveName : baseName(u);
    // 직업 카드 그림은 사이트에 이미 있으므로 다시 올리지 않음
    const job = KNOWN.get(/대표이미지[ _]([^.]+?)(?:\.\w+)?$/.exec(img.alt || '')?.[1]?.trim());
    if (job?.img) localPath.set(name, job.img);
    const old = images.get(name);
    images.set(name, { name, url: /^https?:/.test(u) ? u : '', width: Math.max(width, old?.width || 0) });
    return IMG_OPEN + name + IMG_CLOSE;
  }
  function imageMarkup(box) {
    const img = [...box.querySelectorAll('img')].find(realImg);
    const wrap = img.parentElement;
    const outer = styleMap(box.getAttribute('style'));
    const inner = wrap === box ? new Map() : styleMap(wrap.getAttribute('style'));
    const pick = (k) => lenOpt(outer.get(k)) || (inner.get(k) === '100%' ? null : lenOpt(inner.get(k)));
    const o = [];
    const w = pick('width');
    if (w) o.push('width=' + w);
    const h = pick('height');
    if (h) o.push('height=' + h);
    for (const a of ['left', 'right', 'center', 'middle']) if (is(box, 'wiki-image-align-' + a)) o.push('align=' + a.replace('middle', 'center'));
    const bg = color(outer.get('background-color') || inner.get('background-color'));
    if (bg) o.push('bgcolor=' + bg);
    return `[[파일:${imageToken(img, /^\d+$/.test(w || '') ? +w : 0)}${o.length ? '|' + o.join('&') : ''}]]`;
  }
  /** 크기가 적힌 그림 상자(그림을 두 겹으로 감싼 span의 바깥쪽)인가 */
  const isImageBox = (e) => {
    const imgs = [...e.querySelectorAll('img')].filter(realImg);
    return imgs.length === 1 && !e.textContent.trim() && !e.querySelector(BLOCK_SEL + ',iframe')
      && e === (imgs[0].closest('[class*="wiki-image-align-"]') || imgs[0].parentElement.parentElement);
  };

  /* ---------------- 각주, 링크 ---------------- */
  const fnBody = new Map();
  root.querySelectorAll('span[id^="fn-"]').forEach((s) => fnBody.set(s.id.slice(3), s.parentElement));
  const fnOpen = new Set();
  function footnote(key, label) {
    const box = fnBody.get(key);
    if (!box || fnOpen.has(key)) return '';
    fnOpen.add(key);
    const copy = box.cloneNode(true);
    copy.querySelectorAll('span[id^="fn-"]').forEach((e) => e.remove());
    // 맨 앞의 [번호] (여러 곳에서 쓴 각주는 1.1 1.2 …) 되돌아가기 링크
    copy.querySelectorAll('a').forEach((a) => { if (/^rfn-/.test(pageOf(a.getAttribute('href') || '')?.hash || (a.getAttribute('href') || '').replace(/^#/, ''))) (a.parentElement.tagName === 'SUP' ? a.parentElement : a).remove(); });
    const name = /^\d+$/.test(label) ? '' : label.replace(/\s+/g, '_').replace(/[[\]\\]/g, '');
    let body = oneLine(runsOf(copy, {}));
    let depth = 0;
    let bad = false;
    for (let i = 0; i < body.length; i++) {
      if (body[i] === '\\') i++;
      else if (body[i] === '[') depth++;
      else if (body[i] === ']' && --depth < 0) bad = true;
    }
    if (bad || depth) body = oneLine(runsOf(copy, { brackets: true }));
    fnOpen.delete(key);
    return `[*${name} ${body}]`;
  }

  function linkTarget(href) {
    if (!href || /^(javascript|data|cid):/i.test(href)) return null;
    const p = pageOf(href);
    if (p) {
      if (p.title === title && !p.query) return p.hash ? '#' + p.hash : 'self';
      if (own.has(p.title) && !p.query) return p.title.replace(/#/g, '\\#') + (p.hash ? '#' + p.hash : '');
    }
    let u = href.replace(/^\/\//, 'https://').replace(/^\/(?!\/)/, 'https://namu.wiki/');
    if (!/^https?:/i.test(u)) return u.startsWith('#') ? u : null;
    try { u = decodeURI(u); } catch { /* 풀 수 없는 주소는 그대로 */ }
    return u.replace(/[\s|[\]{}\\@"<>^`]/g, (c) => encodeURIComponent(c));
  }

  /* ---------------- 한 줄 글자 ---------------- */
  // 글자마다 굵기·색·링크를 따로 들고 있다가(run) 마지막에 한꺼번에 문법으로 바꿈. 그래야 겹친 꾸밈이 깨지지 않음
  function childState(e, st) {
    const next = { ...st };
    const t = e.tagName;
    if (t === 'STRONG' || t === 'B') next.bold = true;
    else if (t === 'EM' || t === 'I') next.em = true;
    else if (t === 'U' || t === 'INS') next.u = true;
    else if (t === 'DEL' || t === 'S' || t === 'STRIKE') next.del = true;
    else if (t === 'SUP') next.sup = true;
    else if (t === 'SUB') next.sub = true;
    else if (t === 'A') {
      const target = linkTarget(e.getAttribute('href'));
      if (target === 'self') next.bold = true;
      else if (target) next.link = { target }; // 요소마다 새 객체 = 링크 하나
    }
    const size = [...e.classList].map((c) => /^wiki-size-(up|down)-([1-5])$/.exec(c)).find(Boolean);
    if (size) next.size = [...(st.size || []), (size[1] === 'up' ? '+' : '-') + size[2]];
    if (t !== 'DIV') {
      const c = color(styleMap(e.getAttribute('style')).get('color'));
      if (c) next.color = c;
    }
    return next;
  }

  /** 상자(div)의 스타일. 꾸밈이 없으면 '' */
  function boxStyle(e) {
    const extra = [...e.classList].map((c) => extraStyle.get(c) || '').join(';');
    const map = styleMap(extra + ';' + (e.getAttribute('style') || ''));
    if (is(e, 'wiki-indent') && !map.has('padding-left')) map.set('padding-left', '10px');
    // 원본은 상자를 문단(아래 여백 1rem)이 감싸고 있음. 우리 문법에서는 상자가 바로 놓이므로 여백을 상자에 줌
    const p = e.parentElement;
    if (map.size && p && is(p, 'wiki-paragraph') && !p.closest('td,li,.wiki-quote') && p.parentElement?.closest('div[style]') == null
      && !map.has('margin-bottom') && [...p.childNodes].filter(visible).pop() === e) map.set('margin-bottom', '1rem');
    return styleText(map);
  }
  const isFlow = (style) => /(^|;)display:inline/.test(style);

  function youtube(e) {
    let src = e.getAttribute('src') || '';
    src = saved.frames.get(src) || src;
    const id = /(?:youtube(?:-nocookie)?\.com\/embed\/|youtu\.be\/)([\w-]{11})/.exec(src)?.[1] || /^([\w-]{11})\.html$/.exec(baseName(src))?.[1];
    if (!id) { note('유튜브가 아닌 동영상·외부 화면은 옮기지 못했습니다.'); return ''; }
    const opt = ['width', 'height'].map((k) => [k, e.getAttribute(k)]).filter(([, v]) => /^\d+%?$/.test(v || '')).map(([k, v]) => `, ${k}=${v}`);
    return `[youtube(${id}${opt.join('')})]`;
  }

  function runsOf(node, st, out = []) {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) {
        const s = n.nodeValue.replace(/[ \t\r\n\u00a0]+/g, ' ');
        if (s) out.push({ s, st });
        continue;
      }
      if (n.nodeType !== 1) continue;
      const t = n.tagName;
      if (t === 'BR') { out.push({ br: true }); continue; }
      if (t === 'IFRAME') { out.push({ raw: youtube(n), st: {} }); continue; }
      if (t === 'IMG') { if (realImg(n)) out.push({ raw: `[[파일:${imageToken(n)}]]`, st: { link: st.link } }); continue; }
      if (t === 'CODE') { out.push({ raw: `{{{${n.textContent}}}}`, st: { link: st.link } }); continue; }
      if (t === 'A') {
        const hash = pageOf(n.getAttribute('href') || '')?.hash || /^#(.*)/.exec(n.getAttribute('href') || '')?.[1] || '';
        let key = hash;
        try { key = decodeURIComponent(hash); } catch { /* 그대로 */ }
        if (/^fn-/.test(key) && n.querySelector('[id^="rfn-"]')) {
          out.push({ raw: footnote(key.slice(3), n.textContent.trim().replace(/^\[|\]$/g, '')), st: {} });
          continue;
        }
      }
      const next = childState(n, st);
      if (t === 'SPAN' && isImageBox(n)) { out.push({ raw: imageMarkup(n), st: { link: next.link } }); continue; }
      if (t === 'DIV') {
        const style = boxStyle(n);
        if (style) { out.push({ raw: `{{{#!wiki style="${style}" ${oneLine(runsOf(n, next))}}}}`, st: {} }); continue; }
        if (out.length && !out[out.length - 1].br) out.push({ br: true });
      }
      runsOf(n, next, out);
    }
    return out;
  }

  /** run 하나의 글자에 꾸밈을 입힘 (링크는 묶어서 나중에) */
  function dress(r, last) {
    if (r.raw != null) return r.raw;
    const { st } = r;
    let s = escText(r.s, st.brackets);
    if (!s.trim() && !st.u && !st.del) return s;
    const tail = r.s[r.s.length - 1];
    const wrapped = st.color || st.size?.length;
    if ((tail === '}' && wrapped) || (tail === "'" && (st.bold || st.em || !last)) || (/[[{]/.test(tail) && !last) || (tail === ']' && st.link)) s += ZW;
    for (const [k, m] of [['sup', '^^'], ['sub', ',,'], ['del', '~~'], ['u', '__'], ['em', "''"], ['bold', "'''"]]) if (st[k]) s = m + s + m;
    for (const z of [...(st.size || [])].reverse()) s = `{{{${z} ${s}}}}`;
    if (st.color) s = `{{{${st.color} ${s}}}}`;
    return s;
  }
  const sameLook = (a, b) => ['bold', 'em', 'u', 'del', 'sup', 'sub', 'color', 'link', 'brackets'].every((k) => a[k] === b[k]) && String(a.size || '') === String(b.size || '');

  /** run 들 → 줄마다의 문자열 */
  function linesOf(runs) {
    const lines = [[]];
    for (const r of runs) {
      if (r.br) { lines.push([]); continue; }
      if (r.raw === '') continue;
      const line = lines[lines.length - 1];
      const prev = line[line.length - 1];
      if (r.s != null && prev?.s != null && sameLook(prev.st, r.st)) line[line.length - 1] = { s: (prev.s + r.s).replace(/ {2,}/g, ' '), st: r.st };
      else line.push(r);
    }
    return lines.map((line) => {
      let out = '';
      for (let i = 0; i < line.length;) {
        const { link } = line[i].st;
        if (!link) { out += dress(line[i], i === line.length - 1); i++; continue; }
        let label = '';
        let plain = '';
        for (; i < line.length && line[i].st.link === link; i++) { label += dress(line[i], false); plain += line[i].s ?? '\u0000'; }
        if (!label.trim()) out += label;
        else out += plain === link.target ? `[[${link.target}]]` : `[[${link.target}|${label}]]`;
      }
      out = out.replace(/^ +| +$/g, '');
      // 줄 맨 앞에서만 뜻이 있는 기호
      return /^(\*|>|#|={1,6}#? |\|\|)/.test(out) ? '\\' + out : out;
    });
  }
  function oneLine(runs) {
    const lines = linesOf(runs).map((l) => l.replace(/^\\(?=[*>#=])/, ''));
    while (lines.length && !lines[0]) lines.shift();
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    return lines.join('[br]');
  }

  /* ---------------- 여러 줄 ---------------- */
  const visible = (n) => (n.nodeType === 3 ? !!n.nodeValue.trim() : n.nodeType === 1 && n.tagName !== 'BR' && (!!n.textContent.trim() || !!n.querySelector('img,iframe') || n.tagName === 'IFRAME'));
  /** 글자와 나란히 놓인 inline-block 상자는 줄을 나누면 안 됨 */
  function sitsInText(e) {
    if (e.querySelector(HARD_SEL)) return false;
    const beside = (x) => [...x.parentNode.childNodes].some((n) => n !== x && visible(n) && !(n.nodeType === 1 && (BLOCK.has(n.tagName) || n.querySelector(BLOCK_SEL))));
    // <a><div>국기</div></a> <a>이름</a> 처럼 링크나 색 안에 든 상자는 그 바깥까지 봄
    let x = e;
    while (!beside(x) && x.parentElement && /^(A|SPAN|STRONG|B|EM|I|U|DEL|S)$/.test(x.parentElement.tagName)) x = x.parentElement;
    return beside(x);
  }

  const special = new Map(); // 요소 → 대신 쓸 줄들 (직업 목록, 직업 정보, 목차, 각주)

  function blocksOf(node, st = {}) {
    const out = [];
    let runs = [];
    const flush = () => {
      const lines = linesOf(runs);
      runs = [];
      while (lines.length && !lines[0]) lines.shift();
      while (lines.length && !lines[lines.length - 1]) lines.pop();
      if (lines.length) push(lines, 'text');
    };
    let last = '';
    // 표·목록·인용이 연달아 나오면 하나로 합쳐지므로 빈 줄로 나눔
    const push = (lines, kind) => {
      if (out.length && kind === last && kind !== 'box') out.push('');
      out.push(...lines);
      last = kind;
    };
    const visit = (parent, state) => {
      for (const n of parent.childNodes) {
        if (n.nodeType === 3) { runsOf({ childNodes: [n] }, state, runs); continue; }
        if (n.nodeType !== 1) continue;
        if (special.has(n)) { flush(); push(special.get(n), 'special'); continue; }
        const t = n.tagName;
        const inner = BLOCK.has(t) || n.querySelector(BLOCK_SEL) || [...special.keys()].some((k) => n.contains(k));
        if (!inner) { runsOf({ childNodes: [n] }, state, runs); continue; }
        const next = childState(n, state);
        if (/^H[1-6]$/.test(t)) { flush(); push([heading(n)], 'heading'); continue; }
        if (t === 'TABLE') { flush(); push(table(n, next), 'table'); continue; }
        if (t === 'UL' || t === 'OL') { flush(); const extra = []; push(listLines(n, next, 1, extra), 'list'); extra.forEach((x) => push(x, 'box')); continue; }
        if (t === 'HR') { flush(); push(['----'], 'hr'); continue; }
        if (t === 'PRE') { flush(); push(['{{{', ...n.textContent.replace(/\n$/, '').split('\n'), '}}}'], 'box'); continue; }
        if (t === 'BLOCKQUOTE') { flush(); push(blocksOf(n, next).map((l) => '> ' + l), 'quote'); continue; }
        if (t === 'DETAILS') {
          flush();
          const sum = n.querySelector(':scope > summary');
          const head = sum ? oneLine(runsOf(sum, next)) : '';
          sum?.remove();
          push([`{{{#!folding ${head || '[ 펼치기 · 접기 ]'}`, ...blocksOf(n, next), '}}}'], 'box');
          continue;
        }
        if (is(n, 'wiki-clearfix')) { flush(); push(['[clearfix]'], 'clear'); continue; }
        if (t === 'DIV' && (n.querySelector(':scope > table') || is(n, 'wiki-table-wrap'))) {
          const tb = n.querySelector('table');
          // 표 말고 다른 내용(글, 영상 …)이 같이 있으면 상자째 표로 보지 않고 하나씩 옮김
          const only = tb && [...n.querySelectorAll('img,iframe')].every((x) => tb.contains(x)) && squash(n.textContent) === squash(tb.textContent);
          if (only && !holdsHead(n)) { flush(); push(table(tb, next, n), 'table'); continue; }
        }
        if (t === 'DIV') {
          const style = holdsHead(n) ? '' : boxStyle(n);
          if (style) {
            if (isFlow(style) && sitsInText(n)) { runsOf({ childNodes: [n] }, state, runs); continue; }
            flush();
            push([`{{{#!wiki style="${style}"`, ...blocksOf(n, next), '}}}'], 'box');
            continue;
          }
          flush();
          visit(n, next);
          flush();
          continue;
        }
        visit(n, next); // 상자를 품은 span, a, strong …
      }
    };
    visit(node, st);
    flush();
    return out;
  }

  function heading(h) {
    const copy = h.cloneNode(true);
    copy.querySelectorAll('a[id^="s-"]').forEach((e) => e.remove());
    copy.querySelectorAll('a[href*="/edit/"]').forEach((e) => (e.parentElement.textContent === e.textContent && e.parentElement !== copy ? e.parentElement : e).remove());
    return '#'.repeat(Math.max(1, +h.tagName[1] - 1)) + ' ' + (oneLine(runsOf(copy, {})) || '제목');
  }

  const LIST_MARK = { 'wiki-list-alpha': 'a.', 'wiki-list-upper-alpha': 'A.', 'wiki-list-roman': 'i.', 'wiki-list-upper-roman': 'I.' };
  function listLines(list, st, depth, extra) {
    const mark = list.tagName === 'UL' ? '*' : LIST_MARK[Object.keys(LIST_MARK).find((c) => is(list, c))] || '1.';
    const out = [];
    const start = +list.getAttribute('start') || 1;
    [...list.children].forEach((li, idx) => {
      const copy = document.createElement('div');
      const subs = [];
      for (const n of [...li.childNodes]) {
        if (/^(UL|OL)$/.test(n.tagName || '')) subs.push(n);
        else if (n.nodeType === 1 && (/^(TABLE|DETAILS|BLOCKQUOTE|PRE)$/.test(n.tagName) || n.querySelector(HARD_SEL))) {
          // 목록 안에 넣을 수 없는 표·접기는 목록 바로 뒤에 둠
          const wrap = document.createElement('div');
          wrap.append(n.cloneNode(true));
          extra.push(blocksOf(wrap, st));
          note('목록 안에 있던 표나 접기는 목록 바로 뒤로 옮겼습니다.');
        } else copy.append(n.cloneNode(true));
      }
      const from = idx === 0 && mark !== '*' && start !== 1 ? '#' + start : '';
      out.push(' '.repeat(depth) + mark + from + ' ' + oneLine(runsOf(copy, st)));
      subs.forEach((s) => out.push(...listLines(s, childState(s, st), depth + 1, extra)));
    });
    return out;
  }

  function table(tb, st, wrap) {
    const ts = styleMap(tb.getAttribute('style'));
    const ws = styleMap(wrap?.getAttribute('style'));
    const attrs = [];
    const width = lenOpt(ws.get('width')) || lenOpt(ts.get('width'));
    if (width) attrs.push(`<tablewidth=${width}>`);
    if (wrap && is(wrap, 'table-center')) attrs.push('<tablealign=center>');
    if (wrap && is(wrap, 'table-right')) attrs.push('<tablealign=right>');
    for (const [k, prop] of [['bgcolor', 'background-color'], ['color', 'color']]) if (color(ts.get(prop))) attrs.push(`<table${k}=${color(ts.get(prop))}>`);
    const line = color(ts.get('border-color')) || color(/(?:solid|dashed|double)\s+(\S+)$/.exec(ts.get('border') || '')?.[1]);
    if (line) attrs.push(`<tablebordercolor=${line}>`);
    return [...tb.rows].map((tr, r) => {
      const rs = styleMap(tr.getAttribute('style'));
      let row = '';
      [...tr.cells].forEach((td, c) => {
        const s = styleMap(td.getAttribute('style'));
        const a = c === 0 ? [...(r === 0 ? attrs : [])] : [];
        if (c === 0 && color(rs.get('background-color'))) a.push(`<rowbgcolor=${color(rs.get('background-color'))}>`);
        if (c === 0 && color(rs.get('color'))) a.push(`<rowcolor=${color(rs.get('color'))}>`);
        if (color(s.get('background-color'))) a.push(`<bgcolor=${color(s.get('background-color'))}>`);
        if (color(s.get('color'))) a.push(`<color=${color(s.get('color'))}>`);
        for (const k of ['width', 'height']) if (lenOpt(s.get(k))) a.push(`<${k}=${lenOpt(s.get(k))}>`);
        if (is(td, 'wiki-table-nopadding')) a.push('<nopad>');
        if (td.colSpan > 1) a.push(`<-${td.colSpan}>`);
        const va = { top: '^', bottom: 'v' }[s.get('vertical-align')] || '';
        if (td.rowSpan > 1 || va) a.push(`<${va}|${td.rowSpan}>`);
        const al = { left: '<(>', center: '<:>', right: '<)>' }[s.get('text-align')];
        if (al) a.push(al);
        let lines = blocksOf(td, st);
        // 표 안의 표는 묶음 안에 넣어야 칸이 섞이지 않음
        if (lines.some((l) => /^\|\|/.test(l))) lines = ['{{{#!wiki style="margin:0"', ...lines, '}}}'];
        if (lines.length > 1 || /^( |\{\{\{#!|>|-{4})/.test(lines[0] || '')) row += `||${a.join('') || '<|1>'}\n${lines.join('\n')}\n`;
        else row += `||${a.join('')}${(lines[0] || ' ').replace(/^</, '\\<').replace(/\|$/, '|' + ZW)}`;
      });
      return row + '||';
    }).flatMap((l) => l.split('\n'));
  }

  /* ---------------- 우리 틀로 바꿀 부분 ---------------- */
  // 목차, 각주 목록
  const tocLink = [...root.querySelectorAll('a')].find((a) => pageOf(a.getAttribute('href') || '')?.hash === 's-1' || a.getAttribute('href') === '#s-1');
  if (tocLink) {
    let toc = tocLink.closest('details') || tocLink.parentElement;
    if (toc.parentElement !== root && !visibleOutside(toc)) toc = toc.parentElement;
    if (!holdsHead(toc)) special.set(toc, ['[목차]']);
  }
  function visibleOutside(e) { return [...e.parentElement.childNodes].some((n) => n !== e && visible(n)); }
  const fnLists = [...new Set([...fnBody.values()].map((e) => e.parentElement))].filter((e) => !holdsHead(e));
  fnLists.forEach((e) => special.set(e, ['[각주]']));

  // 직업 목록: 같은 내용의 우리 틀이 있음
  const TEAMS = ['중요직업', '마피아팀', '시민팀', '교주팀', '직업 목록'];
  const cardImgs = (e) => [...e.querySelectorAll('img')].filter((i) => realImg(i) && /대표이미지/.test(i.alt));
  const jobBox = [...root.querySelectorAll('div[style]')].filter((e) => !holdsHead(e) && TEAMS.every((t) => e.textContent.includes(t)) && cardImgs(e).length > 20).pop();
  const jobCards = new Map(); // 직업 이름 → { img, classic, two }
  if (jobBox) {
    for (const img of cardImgs(jobBox)) {
      const name = /대표이미지[ _]([^.]+)/.exec(img.alt)[1].trim();
      let card = img;
      while (card.parentElement !== jobBox && cardImgs(card.parentElement).length === 1) card = card.parentElement;
      const label = card.textContent.trim();
      jobCards.set(label.replace('²', '').trim() || name, { img, classic: [...card.querySelectorAll('img')].some((i) => /클래식/.test(i.alt)), two: label.includes('²') });
    }
    const fresh = [...jobCards.keys()].filter((n) => !KNOWN.has(n));
    if (fresh.length) note(`우리 직업 목록(js/jobs.js)에 없는 직업이 있습니다: ${fresh.join(', ')}`);
    special.set(jobBox, ['[include(틀:직업 목록)]']);
  }

  // 직업 정보: 오른쪽에 뜬 상자 중 "마피아팀/23세/157cm" 같은 줄이 있는 것
  const TEAM_LINE = /^(\S*팀)\s*\/\s*(.+)$/;
  const info = [...root.querySelectorAll('div[style]')].find((e) => {
    const s = styleMap(e.getAttribute('style'));
    return s.get('float') === 'right' && parseInt(s.get('width'), 10) >= 200 && !holdsHead(e) && [...e.querySelectorAll('span,div')].some((x) => !x.children.length && TEAM_LINE.test(x.textContent.trim()));
  });
  if (info) {
    const lines = infobox(info);
    if (lines) special.set(info, lines);
    else note('직업 정보 상자의 구성이 달라 틀 대신 모양 그대로 옮겼습니다. 직업 목록에 카드가 나오게 하려면 "틀:직업 정보"를 직접 넣어 주세요.');
  }
  function infobox(box) {
    const imgs = [...box.querySelectorAll('img')].filter(realImg);
    const teamEl = [...box.querySelectorAll('span,div')].find((x) => !x.children.length && TEAM_LINE.test(x.textContent.trim()));
    const [, team, detail] = TEAM_LINE.exec(teamEl.textContent.trim());
    const nameEl = [...box.querySelectorAll('strong')].find((x) => /\S\s*\/\s*\S/.test(x.textContent));
    if (!nameEl || imgs.length < 2) return null;
    // 이름/영문[각주]
    const [name, eng] = [nameEl.textContent.split('/')[0].trim(), oneLine(runsOf(nameEl, {})).replace(/\{\{\{(?:#\w+|[+-]\d) |\}\}\}/g, '').split('/').slice(1).join('/')];
    const before = (a, b) => !!(a.compareDocumentPosition(b) & 4);
    if (!before(imgs[0], nameEl) || !before(imgs[1], teamEl)) return null;
    // 대사: 일러스트와 팀 줄 사이의 글자
    let quoteBox = teamEl.parentElement;
    while (quoteBox !== box && !visibleOutsideText(teamEl, quoteBox)) quoteBox = quoteBox.parentElement;
    const copy = quoteBox.cloneNode(true);
    copy.querySelectorAll('img').forEach((i) => i.remove());
    [...copy.querySelectorAll('span,div')].filter((x) => !x.children.length && x.textContent === teamEl.textContent).forEach((x) => x.remove());
    const quote = quoteBox === box ? '' : squeeze(copy);
    // 그 아래 줄들: 제목(성우정보 …)과 내용
    const rows = [...box.querySelectorAll('strong')].filter((x) => x !== nameEl && before(teamEl, x) && x.textContent.trim() && !x.closest('details') && color(styleMap(x.parentElement.getAttribute('style')).get('background-color')));
    const parts = rows.map((label) => {
      const cell = label.parentElement.nextElementSibling?.tagName === 'BR' ? label.parentElement.nextElementSibling.nextElementSibling : label.parentElement.nextElementSibling;
      return cell && [label.textContent.trim(), blocksOf(cell)];
    });
    if (parts.some((p) => !p)) return null;
    const [first, ...rest] = parts;
    const card = jobCards.get(name);
    const width = box.offsetWidth || 500;
    return ['[include(틀:직업 정보', `이름=${name}`, `영문=${eng.replace(/'''/g, '')}`, `팀=${team}`, `정보=${detail.trim()}`,
      ...(quote ? [`대사=${quote}`] : []), `아이콘=${imageToken(imgs[0], 60)}`, `일러스트=${imageToken(imgs[1], width)}`,
      ...(card ? [`카드=${imageToken(card.img)}`] : []), ...(card?.classic ? ['클래식=O'] : []), ...(card?.two ? ['2인=O'] : []),
      ...(first ? [`항목=${first[0]}`] : []), '내용=', ...(first ? first[1] : [' ']),
      ...rest.flatMap(([label, body]) => [`{{{#!wiki style="margin-top:8px"`, `'''${escText(label)}'''`, ...body, '}}}']), ')]'];
  }
  function squeeze(e) { return oneLine(runsOf(e, {})).replace(/\{\{\{(?:#\w+|[+-]\d) |\}\}\}/g, '').replace(/(\[br\])+/g, '[br]').replace(/^\[br\]|\[br\]$/g, '').trim(); }
  function visibleOutsideText(e, box) { return squash(box.textContent).length > squash(e.textContent).length; }

  /* ---------------- 조립 ---------------- */
  // 원문 확인용: 옮기기 전의 글자들 (변환하면서 요소를 떼어 내므로 먼저 적어 둠)
  const sourceTexts = [];
  const walk = dom.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const n = walk.currentNode;
    const p = n.parentElement;
    if (!n.nodeValue.trim() || p.closest('a[id^="s-"]') || p.closest('a[href*="/edit/"]') || (p.closest('a') && /^r?fn-/.test(pageOf(p.closest('a').getAttribute('href') || '')?.hash || ''))) continue;
    if ([...special.keys()].some((k) => k !== info && !fnLists.includes(k) && k.contains(n))) continue;
    sourceTexts.push(n.nodeValue.trim());
  }
  // 그림과 영상도 빠지지 않았는지 이름으로 확인
  const skipped = (e) => [...special.keys()].some((k) => k !== info && !fnLists.includes(k) && k.contains(e));
  const wantImages = [...root.querySelectorAll('img')].filter((e) => realImg(e) && !skipped(e))
    .map((e) => { const n = baseName(e.getAttribute('src') || ''); return saved.files.has(n) ? n : baseName(imgUrl(e)); });
  const wantVideos = [...root.querySelectorAll('iframe')].filter((e) => !skipped(e)).map(youtube).filter(Boolean);

  const cats = [...new Set([...dom.querySelectorAll('a')].filter((a) => !root.contains(a)).map((a) => pageOf(a.getAttribute('href') || '')?.title).filter((t) => t?.startsWith('분류:')))];
  const body = blocksOf(root);
  const text = [
    ...cats.map((c) => `[[${c}]]`), ...body, '',
    '{{{#!wiki style="clear:both;margin-top:20px;padding:7px 10px;border:1px solid gray;border-top:5px solid gray"',
    `이 문서는 나무위키의 [[${decodeURI(url)}|${escText(title)}]] 문서를 가져와 수정한 것이며, 원문과 같은 [[https://creativecommons.org/licenses/by-nc-sa/2.0/kr/|CC BY-NC-SA 2.0 KR]] 라이선스에 따라 이용할 수 있습니다.`,
    '}}}',
  ].join('\n');

  const used = [...images.values()].filter((i) => text.includes(IMG_OPEN + i.name + IMG_CLOSE));
  const lack = (list, has) => [...new Set(list)].filter((x) => !has(x)).length;
  const lostImages = lack(wantImages, (n) => text.includes(IMG_OPEN + n + IMG_CLOSE));
  const lostVideos = lack(wantVideos, (v) => text.includes(v));
  if (lostImages) note(`옮기지 못한 그림이 ${lostImages}개 있습니다.`);
  if (lostVideos) note(`옮기지 못한 영상이 ${lostVideos}개 있습니다.`);
  return { title, url, text, notes, sourceTexts, localPath, images: used };
}

/** 그림 자리표시를 실제 경로로 바꿈 */
export const fillImages = (text, paths) => text.replace(new RegExp(`${IMG_OPEN}([^${IMG_CLOSE}]*)${IMG_CLOSE}`, 'g'), (_, name) => paths.get(name) ?? '');

/** 변환 결과를 실제로 그려 보고, 원문에 있는데 결과에 없는 글자를 돌려줌 (빠뜨린 내용 확인) */
export function findMissing(expanded, sourceTexts) {
  const r = parse(expanded);
  const box = new DOMParser().parseFromString(r.html, 'text/html');
  const all = squash(box.body.textContent);
  return sourceTexts.filter((t) => !all.includes(squash(t)));
}

/* =================================================== 올릴 그림 준비 */

/** 저장소는 SVG 를 받지 않으므로 PNG 로 그림. 그 밖에는 그대로 */
export async function uploadable(blob, name, width) {
  if (blob.type !== 'image/svg+xml') return new File([blob], name, { type: blob.type });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('SVG 그림을 읽지 못했습니다.')); img.src = url; });
    const ratio = img.naturalWidth && img.naturalHeight ? img.naturalHeight / img.naturalWidth : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(1024, Math.max(96, (width || img.naturalWidth || 100) * 3));
    canvas.height = Math.max(1, Math.round(canvas.width * ratio));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
    return new File([png], name.replace(/\.svg$/i, '') + '.png', { type: 'image/png' });
  } finally { URL.revokeObjectURL(url); }
}
