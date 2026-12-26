// js/mark.js — 위키 문법(나무마크 스타일)을 HTML로 바꾸는 작은 파서
//
// 지원하는 문법:
//   # 대제목  ## 소제목 … ###### (#! 제목 은 접힌 상태로 시작)
//   = 제목 = … ====== 제목 ======   (==# 제목 #== 은 접힌 상태로 시작)
//   '''굵게''' ''기울임'' __밑줄__ ~~취소~~ --취소-- ^^위^^ ,,아래,,
//   [[문서]] [[문서|표시]] [[문서#s-1]] [[https://url|표시]] [[분류:이름]]
//   [[파일:uploads/x.png|width=300&align=center]]  [[파일:https://…]]
//   [* 각주] [*A 이름 있는 각주]  [각주]  [목차]  [br]  [clearfix]  [직업목록]  [youtube(영상ID, width=100%, height=250)]
//   {{{#red 글자색}}} {{{#ff0000 …}}} {{{+1 크게}}} {{{-1 작게}}} {{{문법 무시}}}
//   {{{#!folding 제목 … }}}  {{{#!wiki style="…" … }}}  {{{ 코드 블록 }}}
//   || 표 || <bgcolor=#eee> <-2> <|2> <:> <(> <)> <tablewidth=100%> <nopad> …
//   목록 ( * / 1. / a. / A. / i. / I. 앞에 공백), 들여쓰기(공백), > 인용, ---- 구분선, ##주석(## 뒤에 공백 없이)
//
// 모든 글자는 HTML 이스케이프되고, style과 URL은 허용 목록에 있는 것만 통과합니다.
import { fileUrl } from './config.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

export const docHref = (title, hash = '') =>
  `index.html?w=${encodeURIComponent(title)}${hash ? '#' + encodeURIComponent(hash).replace(/%2E/gi, '.') : ''}`;

const COLOR_RE = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|#[0-9a-f]{8}|[a-z]{3,20}|transparent)$/i;
const safeColor = (c) => {
  c = String(c || '').split(',')[0].trim();
  if (/^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(c)) c = '#' + c;
  return COLOR_RE.test(c) ? c : null;
};
const safeLen = (v) => (/^\d+(\.\d+)?(px|%|em|rem)?$/.test(String(v).trim()) ? (/\d$/.test(v) ? v + 'px' : v) : null);
const safeUrl = (u) => (/^https?:\/\//i.test(u) ? u : null);

/** 그림 주소: http(s) 주소, 사이트 안 그림(img/…), 그 밖에는 Supabase에 올린 파일 */
export const imageSrc = (name) =>
  safeUrl(name) || (/^img\/[\w\-.]+$/.test(name) && !name.includes('..') ? name : fileUrl(name));

const STYLE_PROPS = new Set([
  'color', 'background', 'background-color', 'background-image', 'font', 'font-family', 'border', 'border-top', 'border-bottom', 'border-left', 'border-right',
  'border-color', 'border-width', 'border-style', 'border-radius', 'padding', 'padding-top', 'padding-bottom',
  'padding-left', 'padding-right', 'margin', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right',
  'text-align', 'font-size', 'font-weight', 'font-style', 'line-height', 'width', 'max-width', 'min-width',
  'height', 'max-height', 'min-height', 'display', 'box-shadow', 'word-break', 'white-space', 'letter-spacing',
  'vertical-align', 'text-decoration', 'overflow', 'overflow-x', 'float', 'clear', 'opacity', 'text-shadow',
  'gap', 'flex', 'flex-wrap', 'justify-content', 'align-items', 'align-self', 'flex-direction',
]);
/** 사용자가 쓴 style에서 허용된 안전한 속성만 남김 */
export function sanitizeStyle(style) {
  return String(style || '')
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => {
      const i = d.indexOf(':');
      if (i < 0) return null;
      const prop = d.slice(0, i).trim().toLowerCase();
      const val = d.slice(i + 1).trim();
      if (!STYLE_PROPS.has(prop)) return null;
      if (/url\s*\(|expression|javascript:|@import|[<>\\{}]/i.test(val)) return null;
      return `${prop}:${val}`;
    })
    .filter(Boolean)
    .join(';');
}

/* --------------------------------------------------------------------- */
/** 문자열 안의 `{{{` 개수 - `}}}` 개수 */
const braceDelta = (s) => (s.match(/\{\{\{/g) || []).length - (s.match(/\}\}\}/g) || []).length;

/** `from` 위치에서 시작한 `{{{`와 짝이 맞는 `}}}`의 위치 */
function findBraceClose(s, from) {
  let depth = 1;
  for (let i = from; i < s.length; i++) {
    if (s.startsWith('{{{', i)) { depth++; i += 2; } else if (s.startsWith('}}}', i)) {
      depth--;
      if (!depth) return i;
      i += 2;
    }
  }
  return -1;
}
/** `from` 위치의 `[`와 짝이 맞는 `]`의 위치 */
function findBracketClose(s, from) {
  let depth = 0;
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '[') depth++;
    else if (s[i] === ']' && --depth === 0) return i;
  }
  return -1;
}

const PAIRS = [["'''", 'strong'], ["''", 'em'], ['__', 'u'], ['~~', 'del'], ['--', 'del'], ['^^', 'sup'], [',,', 'sub']];
const LIST_RE = /^(\*|1\.|a\.|A\.|i\.|I\.)(#\d+)?\s?(.*)$/;
const LIST_CLASS = { '*': '', '1.': 'wiki-list-decimal', 'a.': 'wiki-list-alpha', 'A.': 'wiki-list-upper-alpha', 'i.': 'wiki-list-roman', 'I.': 'wiki-list-upper-roman' };
const HEADING_RE = /^(={1,6})(#?) (.+?) \2\1\s*$/;
// 마크다운식 제목: # 대제목 / ## 소제목 / ### … (#! 처럼 ! 를 붙이면 접힌 상태로 시작)
const MD_HEADING_RE = /^(#{1,6})(!?)[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;
/** 줄이 문단 제목이면 {level, folded, text}, 아니면 null. # 은 == 와 같은 크기(h2)부터 시작 */
export function headingOf(line) {
  let m = HEADING_RE.exec(line);
  if (m) return { level: m[1].length, folded: !!m[2], text: m[3] };
  m = MD_HEADING_RE.exec(line);
  if (m) return { level: Math.min(6, m[1].length + 1), folded: !!m[2], text: m[3] };
  return null;
}

/* --------------------------------------------------------------------- */
export function parse(source, { title = '' } = {}) {
  const ctx = { title, footnotes: [], fnFlushed: 0, categories: [], links: new Set(), headings: [], tocUsed: false };
  const text = String(source || '').replace(/\r\n?/g, '\n');

  /* ---------------- 한 줄 안의 문법 (굵게, 링크, 각주 등) ---------------- */
  function inline(s) {
    let out = '';
    let i = 0;
    outer: while (i < s.length) {
      const c = s[i];
      if (c === '\\' && i + 1 < s.length) { out += esc(s[i + 1]); i += 2; continue; }
      if (s.startsWith('{{{', i)) {
        const end = findBraceClose(s, i + 3);
        if (end >= 0) { out += inlineBrace(s.slice(i + 3, end)); i = end + 3; continue; }
      }
      if (s.startsWith('[[', i)) {
        let end = s.indexOf(']]', i + 2);
        // [[문서|[[파일:…]]]] : 표시 글자에 그림이 있으면 그림의 ]] 다음에 나오는 ]] 까지가 링크
        for (let from = i + 2, at; end >= 0 && (at = s.indexOf('[[파일:', from)) >= 0 && at < end; from = at + 2) {
          const next = s.indexOf(']]', end + 2);
          if (next < 0) break;
          end = next;
        }
        if (end >= 0) { out += link(s.slice(i + 2, end)); i = end + 2; continue; }
      }
      if (s.startsWith('[*', i)) {
        const end = findBracketClose(s, i);
        if (end >= 0) { out += footnote(s.slice(i + 2, end)); i = end + 1; continue; }
      }
      if (c === '[') {
        const m = /^\[(목차|tableofcontents|각주|footnote|br|clearfix|직업목록)\]/i.exec(s.slice(i));
        if (m) { out += macro(m[1].toLowerCase()); i += m[0].length; continue; }
        const yt = /^\[youtube\(([\w-]{11})((?:,[^()\]]*)?)\)\]/i.exec(s.slice(i, i + 200));
        if (yt) { out += youtube(yt[1], yt[2]); i += yt[0].length; continue; }
      }
      for (const [mark, tag] of PAIRS) {
        if (s.startsWith(mark, i)) {
          const end = s.indexOf(mark, i + mark.length);
          if (end > i + mark.length) {
            out += `<${tag}>${inline(s.slice(i + mark.length, end))}</${tag}>`;
            i = end + mark.length;
            continue outer;
          }
        }
      }
      out += esc(c);
      i++;
    }
    return out;
  }

  function inlineBrace(inner) {
    let m;
    if ((m = /^#([0-9a-zA-Z]+(?:,#?[0-9a-zA-Z]+)?)[ \n]([\s\S]*)$/.exec(inner)) && safeColor(m[1])) {
      return `<span style="color:${safeColor(m[1])}">${inline(m[2])}</span>`;
    }
    if ((m = /^([+-])([1-5])[ \n]([\s\S]*)$/.exec(inner))) {
      return `<span class="wiki-size-${m[1] === '+' ? 'up' : 'down'}-${m[2]}">${inline(m[3])}</span>`;
    }
    // 글 사이에 끼운 스타일 상자: {{{#!wiki style="display:inline-block;…" 내용}}} (한 줄)
    if ((m = /^#!wiki\s+style\s*=\s*"([^"]*)"(?:[ \n]([\s\S]*))?$/.exec(inner))) {
      return `<div style="${esc(sanitizeStyle(m[1]))}">${inline(m[2] || '')}</div>`;
    }
    return `<code class="wiki-code-inline">${esc(inner)}</code>`;
  }

  function macro(name) {
    if (name === 'br') return '<br>';
    if (name === 'clearfix') return '<div class="wiki-clearfix"></div>';
    // 직업 목록: 화면에 그린 뒤 templates.js 의 fillJobLists 가 문서 목록으로 채움
    if (name === '직업목록') return '<div class="job-list" data-job-list><div class="job-list-empty">직업 목록을 불러오는 중…</div></div>';
    if (name === '목차' || name === 'tableofcontents') { ctx.tocUsed = true; return '\u0000TOC\u0000'; }
    return flushFootnotes();
  }

  /** [youtube(영상ID, width=640, height=360)] */
  function youtube(id, opts) {
    const size = (k, d) => safeLen(new RegExp(`${k}\\s*=\\s*([\\d.]+(?:px|%)?)`).exec(opts)?.[1] || '') || d;
    return `<iframe class="wiki-youtube" src="https://www.youtube-nocookie.com/embed/${id}" style="width:${size('width', '640px')};height:${size('height', '360px')}" title="YouTube 영상" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
  }

  function footnote(body) {
    const m = /^(\S*)\s?([\s\S]*)$/.exec(body);
    const n = ctx.footnotes.length + 1;
    const label = m[1] || String(n);
    // 각주 안에 각주가 있으면 번호가 겹치지 않게 자리를 먼저 잡음
    const f = { n, label, html: '' };
    ctx.footnotes.push(f);
    f.html = inline(m[2]);
    return `<a class="wiki-fn-content" href="#fn-${n}" id="rfn-${n}" data-fn="${n}">[${esc(label)}]</a>`;
  }
  function flushFootnotes() {
    const list = ctx.footnotes.slice(ctx.fnFlushed);
    ctx.fnFlushed = ctx.footnotes.length;
    if (!list.length) return '';
    return `<div class="wiki-macro-footnote">${list
      .map((f) => `<span class="footnote-list" id="fn-${f.n}"><a href="#rfn-${f.n}">[${esc(f.label)}]</a> <span class="fn-body" data-fn-body="${f.n}">${f.html}</span></span>`)
      .join('')}</div>`;
  }

  function splitPipe(s) {
    let depth = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '\\') { i++; continue; }
      if (s.startsWith('{{{', i)) depth++;
      if (s.startsWith('}}}', i)) depth--;
      if (s[i] === '|' && depth <= 0) return [s.slice(0, i), s.slice(i + 1)];
    }
    return [s, null];
  }

  function link(body) {
    let [target, label] = splitPipe(body);
    target = target.trim();
    if (/^분류:/.test(target)) {
      const name = target.slice(3).replace(/#blur$/, '').trim();
      if (name && !ctx.categories.includes(name)) ctx.categories.push(name);
      return '';
    }
    if (/^파일:/.test(target)) return image(target.slice(3).trim(), label);
    const ext = safeUrl(target);
    // 글씨에 건 링크([[주소|글씨]])는 파란 글씨, 주소만 쓴 링크([[주소]])는 초록색 + 사슬 아이콘
    if (ext) return `<a class="${label?.trim() ? 'wiki-link-text' : 'wiki-link-external'}" href="${esc(ext)}" target="_blank" rel="noopener nofollow">${label != null ? inline(label) : esc(target)}</a>`;
    if (/^(javascript|data|vbscript):/i.test(target)) return esc(body);
    let page = target.replace(/\\#/g, '\u0001');
    let hash = '';
    const h = page.indexOf('#');
    if (h >= 0) { hash = page.slice(h + 1); page = page.slice(0, h); }
    page = page.replace(/\u0001/g, '#');
    if (page.startsWith('../')) page = ctx.title.split('/').slice(0, -1).join('/') + page.slice(2).replace(/^\//, '/');
    else if (page.startsWith('/')) page = ctx.title + page;
    page = page.replace(/^\//, '');
    const shown = label != null ? inline(label) : esc(target);
    if (!target) return shown; // [[|글자]] 처럼 대상이 비면 링크 없이 글자만
    if (!page) return `<a class="wiki-link-internal" href="#${esc(hash)}">${shown}</a>`;
    if (page === ctx.title && !hash) return `<a class="wiki-self-link" href="${esc(docHref(page))}">${shown}</a>`;
    ctx.links.add(page);
    return `<a class="wiki-link-internal" href="${esc(docHref(page, hash))}" data-title="${esc(page)}" title="${esc(page)}">${shown}</a>`;
  }

  function image(name, opts) {
    if (!name) return ''; // 틀에서 이미지 값을 비워 둔 경우
    const src = imageSrc(name);
    const o = {};
    String(opts || '').split('&').forEach((kv) => {
      const [k, v] = kv.split('=');
      if (k && v) o[k.trim()] = v.trim();
    });
    const align = ['left', 'right', 'center', 'middle', 'normal'].includes(o.align) ? (o.align === 'middle' ? 'center' : o.align) : 'normal';
    const st = [];
    const w = o.width && safeLen(o.width);
    const hgt = o.height && safeLen(o.height);
    // 7%, 100% 같은 비율은 그림을 감싼 상자에 줘야 칸 너비 기준으로 계산됨 (작은 그림도 칸에 맞게 커짐)
    const boxW = w && w.endsWith('%') && align !== 'center' ? w : '';
    if (w) st.push(`width:${boxW ? '100%' : w}`);
    if (hgt) st.push(`height:${hgt}`);
    const bg = o.bgcolor && safeColor(o.bgcolor);
    if (bg) st.push(`background-color:${bg}`);
    const alt = name.split('/').pop();
    return `<span class="wiki-image-align-${align}"${boxW ? ` style="width:${boxW}"` : ''}><img class="wiki-image" src="${esc(src)}" alt="${esc(alt)}" loading="lazy"${st.length ? ` style="${st.join(';')}"` : ''}></span>`;
  }

  /* ---------------- 표 ---------------- */
  /** 표의 한 줄을 || 기준으로 나눔. {{{ }}} 안의 || 는 칸 구분이 아님 (칸 안에 표를 넣을 수 있음) */
  function splitRow(row) {
    if (!row.includes('{{{') || braceDelta(row) !== 0) return row.split(/((?:\|\|)+)/);
    const parts = [''];
    let depth = 0;
    for (let i = 0; i < row.length;) {
      if (row.startsWith('{{{', i)) { depth++; parts[parts.length - 1] += '{{{'; i += 3; continue; }
      if (row.startsWith('}}}', i)) { depth--; parts[parts.length - 1] += '}}}'; i += 3; continue; }
      const sep = depth <= 0 && /^(?:\|\|)+/.exec(row.slice(i, i + 400));
      if (sep) { parts.push(sep[0], ''); i += sep[0].length; continue; }
      parts[parts.length - 1] += row[i++];
    }
    return parts;
  }
  function parseTable(rows) {
    const tStyle = [];
    let wrapClass = '';
    let tWidth = '';
    const out = [];
    for (const row of rows) {
      const parts = splitRow(row);
      // parts 모양: ['', '||', 칸, '||', 칸, '||', '']
      const cells = [];
      for (let k = 1; k < parts.length - 1; k += 2) {
        const sep = parts[k];
        const content = parts[k + 1];
        if (k + 2 >= parts.length && content.trim() === '') break;
        if (k + 1 === parts.length - 1 && content === '') break;
        cells.push({ span: sep.length / 2, content });
      }
      let rowStyle = '';
      const tds = cells.map(({ span, content }) => {
        const st = [];
        const attrs = [];
        if (span > 1) attrs.push(`colspan="${span}"`);
        let c = content;
        let align = null;
        let m;
        while ((m = /^\s*<([^<>]{1,80})>/.exec(c))) {
          const a = m[1].trim();
          let mm;
          if ((mm = /^-(\d+)$/.exec(a))) attrs.push(`colspan="${Math.min(+mm[1], 50)}"`);
          else if ((mm = /^[\^v]?\|(\d+)$/.exec(a))) {
            attrs.push(`rowspan="${Math.min(+mm[1], 200)}"`);
            if (a[0] === '^') st.push('vertical-align:top');
            if (a[0] === 'v') st.push('vertical-align:bottom');
          } else if (a === ':') align = 'center';
          else if (a === '(') align = 'left';
          else if (a === ')') align = 'right';
          else if (a === 'nopad') attrs.push('class="nopad"');
          else if ((mm = /^(table)?(bgcolor|color|bordercolor|width|height|align|rowbgcolor|rowcolor)=(.+)$/i.exec(a))) {
            const isTable = !!mm[1];
            const key = mm[2].toLowerCase();
            const val = mm[3].trim();
            if (isTable) {
              if (key === 'bgcolor' && safeColor(val)) tStyle.push(`background-color:${safeColor(val)}`);
              if (key === 'color' && safeColor(val)) tStyle.push(`color:${safeColor(val)}`);
              if (key === 'bordercolor' && safeColor(val)) tStyle.push(`border:2px solid ${safeColor(val)}`);
              if (key === 'width' && safeLen(val)) tWidth = safeLen(val);
              if (key === 'align') wrapClass = val === 'center' ? 'table-center' : val === 'right' ? 'table-right' : '';
            } else if (key === 'bgcolor' && safeColor(val)) st.push(`background-color:${safeColor(val)}`);
            else if (key === 'color' && safeColor(val)) st.push(`color:${safeColor(val)}`);
            else if (key === 'width' && safeLen(val)) st.push(`width:${safeLen(val)}`);
            else if (key === 'height' && safeLen(val)) st.push(`height:${safeLen(val)}`);
            else if (key === 'rowbgcolor' && safeColor(val)) rowStyle += `background-color:${safeColor(val)};`;
            else if (key === 'rowcolor' && safeColor(val)) rowStyle += `color:${safeColor(val)};`;
          } else if (safeColor(a)) st.push(`background-color:${safeColor(a)}`);
          else break;
          c = c.slice(m[0].length);
        }
        const multi = c.includes('\n');
        if (!align && !multi) {
          const lead = /^ /.test(c), trail = / $/.test(c);
          if (lead && trail && c.trim()) align = 'center';
          else if (lead && !trail) align = 'right';
        }
        if (align) st.push(`text-align:${align}`);
        // 여러 줄짜리 칸은 앞 공백을 유지해야 칸 안의 목록/들여쓰기가 동작함
        const inner = renderBlocks((multi ? c.replace(/\s+$/, '') : c.trim()).split('\n'), true);
        return `<td${attrs.length ? ' ' + attrs.join(' ') : ''}${st.length ? ` style="${st.join(';')}"` : ''}><div class="wiki-paragraph">${inner}</div></td>`;
      });
      out.push(`<tr${rowStyle ? ` style="${rowStyle}"` : ''}>${tds.join('')}</tr>`);
    }
    // 폭은 바깥 div에 지정(max-width:100%)해서 작은 화면에서는 표가 줄어들게 함
    if (tWidth) tStyle.push('width:100%');
    return `<div class="wiki-table-wrap ${wrapClass}"${tWidth ? ` style="width:${tWidth}"` : ''}><table class="wiki-table"${tStyle.length ? ` style="${tStyle.join(';')}"` : ''}><tbody>${out.join('')}</tbody></table></div>`;
  }

  /* ---------------- 여러 줄 단위 문법 (문단, 표, 목록, 접기 등) ---------------- */
  // 블록 안쪽(틀, 접기, 인용 등)을 HTML 문자열로 변환.
  // renderBlocks 는 배열을 돌려주므로 그대로 문자열에 넣으면 사이에 쉼표가 생김 → 직접 이어 붙임
  function nested(lines) {
    return renderBlocks(lines)
      .map((b) => (typeof b === 'string' ? b : `<div class="wiki-paragraph"><strong>${inline(b.text)}</strong></div>`))
      .join('');
  }

  function renderBlock3(lines) {
    // lines: {{{ … }}} 블록 전체 (첫 줄은 {{{ 로 시작)
    const all = lines.join('\n');
    const start = all.indexOf('{{{');
    const end = findBraceClose(all, start + 3);
    const body = all.slice(start + 3, end < 0 ? undefined : end);
    const nl = body.indexOf('\n');
    const head = nl < 0 ? body : body.slice(0, nl);
    const rest = nl < 0 ? '' : body.slice(nl + 1);
    let m;
    if ((m = /^#!folding\s*(.*)$/.exec(head))) {
      return `<div class="wiki-folding"><div class="wiki-folding-title" role="button" tabindex="0">${inline(m[1] || '[ 펼치기 · 접기 ]')}</div><div class="wiki-folding-body">${nested(rest.split('\n'))}</div></div>`;
    }
    if ((m = /^#!wiki\s*(.*)$/.exec(head))) {
      const sm = /style\s*=\s*"([^"]*)"/.exec(m[1]);
      const style = sm ? sanitizeStyle(sm[1]) : '';
      return `<div${style ? ` style="${esc(style)}"` : ''}>${nested(rest.split('\n'))}</div>`;
    }
    if ((m = /^#!syntax\s*(\S*)/.exec(head)) || /^#!html/.test(head)) {
      return `<pre class="wiki-pre"><code>${esc(rest.replace(/\n$/, ''))}</code></pre>`;
    }
    if ((m = /^#([0-9a-zA-Z]+(?:,#?[0-9a-zA-Z]+)?)$/.exec(head.trim())) && safeColor(m[1])) {
      return `<div style="color:${safeColor(m[1])}">${nested(rest.split('\n'))}</div>`;
    }
    if ((m = /^([+-])([1-5])$/.exec(head.trim()))) {
      return `<div class="wiki-size-${m[1] === '+' ? 'up' : 'down'}-${m[2]}">${nested(rest.split('\n'))}</div>`;
    }
    return `<pre class="wiki-pre"><code>${esc(body.replace(/^\n/, '').replace(/\n$/, ''))}</code></pre>`;
  }

  /**
   * 여러 줄을 HTML로 변환. `bare` = 표 칸 안이라서 문단(div)으로 감싸지 않음.
   * 문단 제목은 표시용 객체로 내보내고, 나중에 한꺼번에 문단 구역으로 묶음.
   */
  function renderBlocks(lines, bare = false) {
    const out = [];
    let para = [];
    const flushPara = () => {
      if (!para.length) return;
      while (para.length && para[para.length - 1] === '') para.pop();
      while (para.length && para[0] === '') para.shift();
      // 결과가 비어 있는 줄(예: [[분류:…]]만 있는 줄)은 버림
      const parts = para.map((l) => [l, inline(l)]).filter(([l, h]) => l === '' || h !== '');
      while (parts.length && parts[0][0] === '') parts.shift();
      while (parts.length && parts[parts.length - 1][0] === '') parts.pop();
      if (parts.length) {
        const html = parts.map(([, h]) => h).join('<br>');
        out.push(bare ? html : `<div class="wiki-paragraph">${html}</div>`);
      }
      para = [];
    };
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trimStart();

      // 여러 줄짜리 {{{ … }}} 블록
      if (trimmed.startsWith('{{{') && braceDelta(line) > 0) {
        let depth = braceDelta(line);
        let j = i;
        while (depth > 0 && j + 1 < lines.length) { j++; depth += braceDelta(lines[j]); }
        flushPara();
        out.push(renderBlock3([trimmed, ...lines.slice(i + 1, j + 1)]));
        i = j + 1;
        continue;
      }
      // 문단 제목 (== 제목 == 또는 # 제목)
      let m;
      const hd = bare ? null : headingOf(line);
      if (hd) {
        flushPara();
        out.push({ heading: true, ...hd });
        i++;
        continue;
      }
      // 주석 (##주석 — ## 뒤에 바로 글자. "## 글자"는 소제목)
      if (line.startsWith('##')) { i++; continue; }
      // 구분선 (----)
      if (/^-{4,9}\s*$/.test(line)) { flushPara(); out.push('<hr class="wiki-hr">'); i++; continue; }
      // 표
      if (trimmed.startsWith('||')) {
        flushPara();
        const rows = [];
        while (i < lines.length && lines[i].trimStart().startsWith('||')) {
          let row = lines[i].trim();
          // 여러 줄짜리 행: 줄 끝이 || 로 끝날 때까지 이어 붙임
          const from = i;
          const first = row;
          while (!/\|\|\s*$/.test(row) && i + 1 < lines.length) { i++; row += '\n' + lines[i]; }
          // 칸 안에 {{{ 로 감싼 표가 있으면 }}} 이 닫힐 때까지 계속 이어 붙임
          if (braceDelta(row) > 0) {
            let j = from;
            let all = first;
            while (j + 1 < lines.length && !(braceDelta(all) === 0 && /\|\|\s*$/.test(all))) { j++; all += '\n' + lines[j]; }
            if (braceDelta(all) === 0 && /\|\|\s*$/.test(all)) { row = all; i = j; }
          }
          rows.push(row.trim());
          i++;
        }
        out.push(parseTable(rows));
        continue;
      }
      // 인용 (>)
      if (line.startsWith('>')) {
        flushPara();
        const q = [];
        while (i < lines.length && lines[i].startsWith('>')) { q.push(lines[i].replace(/^> ?/, '')); i++; }
        out.push(`<blockquote class="wiki-quote">${nested(q)}</blockquote>`);
        continue;
      }
      // 목록 / 들여쓰기 (앞 공백)
      if (/^ +\S/.test(line)) {
        flushPara();
        const n = line.length - trimmed.length;
        if (LIST_RE.test(trimmed) && /^(\*|1\.|a\.|A\.|i\.|I\.)/.test(trimmed)) {
          const kind = LIST_RE.exec(trimmed)[1];
          const startNum = LIST_RE.exec(trimmed)[2];
          const items = [];
          while (i < lines.length) {
            const l = lines[i];
            const lt = l.trimStart();
            const ln = l.length - lt.length;
            if (!/\S/.test(l) || ln < n) break;
            if (ln === n) {
              const mm = LIST_RE.exec(lt);
              if (!mm || mm[1] !== kind) break;
              items.push({ text: mm[3], children: [] });
            } else items[items.length - 1].children.push(l.slice(n));
            i++;
          }
          const tag = kind === '*' ? 'ul' : 'ol';
          const cls = ['wiki-list', LIST_CLASS[kind]].filter(Boolean).join(' ');
          out.push(
            `<${tag} class="${cls}"${startNum ? ` start="${+startNum.slice(1)}"` : ''}>${items
              .map((it) => `<li><div class="wiki-paragraph">${inline(it.text)}</div>${it.children.length ? renderBlocks(it.children, true) : ''}</li>`)
              .join('')}</${tag}>`,
          );
        } else {
          const block = [];
          while (i < lines.length) {
            const l = lines[i];
            const ln = l.length - l.trimStart().length;
            if (!/\S/.test(l) || ln < n) break;
            if (ln === n && LIST_RE.test(l.trimStart()) && /^(\*|1\.|a\.|A\.|i\.|I\.)/.test(l.trimStart())) break;
            block.push(l.slice(n));
            i++;
          }
          out.push(`<div class="wiki-indent">${nested(block)}</div>`);
        }
        continue;
      }
      para.push(line);
      i++;
    }
    flushPara();
    if (bare) return out.join('');
    return out;
  }

  /* ---------------- 문단 번호를 매기고 구역으로 묶기 ---------------- */
  const blocks = renderBlocks(text.split('\n'));
  const headingBlocks = blocks.filter((b) => typeof b === 'object');
  const minLevel = Math.min(6, ...headingBlocks.map((h) => h.level));
  const counters = [0, 0, 0, 0, 0, 0];
  const html = [];
  const open = []; // 아직 닫지 않은 문단의 레벨들
  let secIndex = 0;
  let tocPlaced = ctx.tocUsed;
  for (const b of blocks) {
    if (typeof b === 'string') { html.push(b); continue; }
    const depth = Math.max(0, b.level - minLevel);
    counters[depth]++;
    for (let k = depth + 1; k < 6; k++) counters[k] = 0;
    const num = counters.slice(0, depth + 1).map((c) => c || 1).join('.') + '.';
    while (open.length && open[open.length - 1] >= b.level) { html.push('</div>'); open.pop(); }
    if (!tocPlaced && headingBlocks.length >= 1) { html.push('\u0000TOC\u0000'); tocPlaced = true; }
    secIndex++;
    const id = 's-' + num.slice(0, -1);
    const textHtml = inline(b.text);
    ctx.headings.push({ id, num, depth, html: textHtml, section: secIndex });
    html.push(
      `<h${b.level} class="wiki-heading${b.folded ? ' wiki-heading-folded' : ''}" id="${id}" data-section="${secIndex}">` +
        `<span class="wiki-edit-section"><a href="edit.html?w=${encodeURIComponent(ctx.title)}&amp;section=${secIndex}" rel="nofollow">[편집]</a></span>` +
        `<a class="num" href="#toc">${num}</a><span class="heading-text">${textHtml}</span></h${b.level}>` +
        `<div class="wiki-heading-content${b.folded ? ' wiki-heading-content-folded' : ''}">`,
    );
    open.push(b.level);
  }
  while (open.length) { html.push('</div>'); open.pop(); }
  html.push(flushFootnotes());

  // 목차
  let toc = '';
  if (ctx.headings.length) {
    const build = (start, depth) => {
      let s = '<div class="toc-indent">';
      let k = start;
      while (k < ctx.headings.length && ctx.headings[k].depth >= depth) {
        const h = ctx.headings[k];
        if (h.depth === depth) {
          s += `<span class="toc-item"><a href="#${h.id}">${h.num.slice(0, -1)}</a>. ${h.html.replace(/<a class="wiki-fn-content"[^>]*>.*?<\/a>/g, '')}</span>`;
          k++;
        } else {
          const [inner, next] = build(k, depth + 1);
          s += inner;
          k = next;
        }
      }
      return [s + '</div>', k];
    };
    toc = `<div class="wiki-macro-toc" id="toc"><details open><summary>목차</summary>${build(0, 0)[0]}</details></div>`;
  }
  const body = html.join('').split('\u0000TOC\u0000').join(toc);
  return { html: body, categories: ctx.categories, links: [...ctx.links], headings: ctx.headings, footnotes: ctx.footnotes };
}

/* --------------------------------------------------------------------- */
/**
 * 문단 편집용: k번째 문단(1부터)의 줄 범위 {start, end}를 돌려줌.
 * 범위는 그 문단 제목 줄부터, 같거나 더 높은 레벨의 다음 문단 제목 직전까지.
 */
export function sectionRange(source, k) {
  const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
  const heads = [];
  let depth = 0;
  lines.forEach((l, idx) => {
    if (depth === 0) {
      const hd = headingOf(l);
      if (hd) heads.push({ idx, level: hd.level });
    }
    if (l.trimStart().startsWith('{{{') || depth > 0) depth = Math.max(0, depth + braceDelta(l));
  });
  const h = heads[k - 1];
  if (!h) return null;
  let end = lines.length;
  for (let j = k; j < heads.length; j++) if (heads[j].level <= h.level) { end = heads[j].idx; break; }
  return { start: h.idx, end, lines };
}
