// Playwright 화면 테스트 (메모리 안의 가짜 저장소 사용)
//   npm i -D playwright && npx playwright install chromium
//   node tests/e2e.js [스크린샷 폴더]
// 가짜 저장소는 window.__WIKI_MOCK__ 로 켜며(addInitScript로 주입),
// 실제 사이트에서는 이 값이 없으므로 항상 Firebase / Supabase를 씁니다.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

// PART=view|edit|mobile 로 나눠 동시에 돌릴 수 있음 (그때는 PORT와 스크린샷 폴더를 서로 다르게)
const PART = process.env.PART || '';
let group = 'view';
const PORT = Number(process.env.PORT) || 5599;
const BASE = `http://localhost:${PORT}/`;
const OUT = path.resolve(process.argv[2] || path.join(__dirname, 'out'));
fs.mkdirSync(OUT, { recursive: true });

// 관리자 UID는 js/config.js 에서 읽어 옴 (테스트 관리자 계정에 같은 UID 사용)
const ADMIN = /ADMIN_UIDS = \[\s*'([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', 'js', 'config.js'), 'utf8'))[1];
const sample = fs.readFileSync(path.join(__dirname, 'sample-doc.txt'), 'utf8');
const now = new Date('2026-12-02T20:09:10').toISOString();
const mk = (title, content) => ({ title, content, rev: 1, summary: '', deleted: false, length: content.length, updatedBy: ADMIN, updatedAt: now });
const MOCK = {
  accounts: [
    { email: 'admin@wiki.test', password: 'test1234', uid: ADMIN },
    { email: 'viewer@wiki.test', password: 'test1234', uid: 'viewer-uid' },
  ],
  docs: {
    '예시 문서': mk('예시 문서', sample),
    '대문': mk('대문', "== 환영합니다 ==\n'''위키'''의 대문입니다. [[예시 문서]]를 확인해 보세요."),
    '문서 하나': mk('문서 하나', '첫 번째 문서'),
    '예시 게임': mk('예시 게임', '게임 문서'),
    // 직업 목록 틀에 자동으로 나와야 하는 문서들
    '경찰 예시': mk('경찰 예시', '[include(틀:직업 정보\n이름=경찰\n팀=시민팀\n클래식=O\n아이콘=[[파일:uploads/icon.png]]\n카드=[[파일:uploads/card.png|width=100]]\n)]\n경찰 문서'),
    '스파이 예시': mk('스파이 예시', '[include(틀:직업 정보, 이름=스파이, 팀=마피아팀, 2인=O)]\n스파이 문서'),
    // 직업 정보를 다른 틀보다 먼저 쓰고 [clearfix]도 없음 → 다른 틀은 한 줄씩, 직업 정보는 목차 옆, 문단 제목은 그 밑
    '의사 예시': mk('의사 예시', '[include(틀:직업 정보, 이름=의사, 팀=시민팀)]\n[include(틀:관련 문서)]\n[include(틀:성능, 장점= * 장점 하나, 단점= * 단점 하나)]\n[목차]\n== 개요 ==\n개요 내용\n== 기타 ==\n기타 내용'),
  },
};

let passed = 0, failed = 0;
const results = [];
async function test(name, fn) {
  if (PART && PART !== group) return;
  try { await fn(); passed++; results.push(`  ✔ ${name}`); }
  catch (e) { failed++; results.push(`  ✘ ${name}\n      ${String(e.message).split('\n')[0]}`); }
}
const assert = (c, msg) => { if (!c) throw new Error(msg || 'assertion failed'); };

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, 'serve.js'), String(PORT)], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 600));
  const browser = await chromium.launch();
  const errors = [];

  async function newPage(viewport = { width: 1440, height: 900 }, opts = {}) {
    const ctx = await browser.newContext({ viewport, locale: 'ko-KR', ...opts });
    ctx.setDefaultTimeout(10000);
    await ctx.addInitScript((m) => { window.__WIKI_MOCK__ = m; }, MOCK);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(`console: ${m.text()}`); });
    page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? '새 문서' : undefined));
    return page;
  }
  const doc = (t, extra = '') => `${BASE}index.html?w=${encodeURIComponent(t)}${extra}`;
  const ready = (page) => page.waitForSelector('.wiki-content, .notice, .login-wrap, .edit-area, .doc-list, .history-list', { timeout: 15000 });

  /* ------------------------------------------------ PC: 문서 보기 */
  const page = await newPage();
  await page.goto(doc('예시 문서'));
  await ready(page);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'mine-desktop-top.png') });
  await page.screenshot({ path: path.join(OUT, 'mine-desktop-full.png'), fullPage: true });

  await test('문서 제목/분류/목차/문단 렌더링', async () => {
    assert((await page.textContent('h1.wiki-title')).trim() === '예시 문서', 'title');
    assert(await page.isVisible('.wiki-category'), 'category box');
    assert(await page.isVisible('#toc'), 'toc');
    assert((await page.$$('.wiki-content h2.wiki-heading')).length === 7, 'h2 count');
    assert((await page.$$('.footnote-list')).length >= 5, 'footnotes');
  });
  await test('틀 렌더링 (관련 문서 / 직업 목록 / 직업 정보 / 성능 / 상호작용 / 상성 / 대사)', async () => {
    // 직업 목록에는 모든 팀이 나오므로 빼고 봄
    const txt = await page.$eval('.wiki-content', (e) => { const c = e.cloneNode(true); c.querySelectorAll('.job-list').forEach((x) => x.remove()); return c.textContent; });
    assert(txt.includes('관련 문서') && txt.includes('직업 목록') && txt.includes('인용문이 들어가는 자리입니다.'), 'template text');
    assert(!txt.includes('@') && !txt.includes('#!if') && !txt.includes('include('), 'no leftover template syntax');
    assert(txt.includes('마피아팀/23세/157cm'), 'team in info line');
    assert(!txt.includes('소개 영상') && !txt.includes('구 버전 일러스트'), 'removed rows');
    const box = await page.locator('.wiki-content div[style*="width:500px"]').evaluate((e) => [getComputedStyle(e).float, Math.round(e.getBoundingClientRect().width)].join());
    assert(box === 'right,500', 'infobox ' + box);
    const logos = await page.$$eval('.wiki-content img[src="img/mafia42-logo.webp"]', (e) => e.filter((i) => i.complete && i.naturalWidth > 0).length);
    assert(logos === 2, 'logos ' + logos);
    // 성능: 장점/단점 칸
    const perf = await page.$$eval('.wiki-content td', (tds) => tds.filter((t) => ['장점', '단점'].includes(t.textContent.trim())).map((t) => getComputedStyle(t).backgroundColor));
    assert(perf.join() === 'rgb(4, 180, 4),rgb(223, 1, 1)', 'perf ' + perf.join());
    // 넘긴 칸만 보임
    for (const t of ['마피아를 대상으로', '시민을 대상으로', '매우 우세', '상호작용 대상 직업', '불리', '게임시작', '능력 사용', '보이스 스킨']) assert(txt.includes(t), 'missing ' + t);
    for (const t of ['교주팀', '균형', '밤에서 낮이 될 때']) assert(!txt.includes(t), 'should be hidden ' + t);
  });
  await test('관련 문서: 원본과 같은 표와 나무위키 링크 (예전 양식의 문서=마피아42 포함)', async () => {
    const r = await page.evaluate(async () => {
      const [{ parse }, { expandIncludes, BUILTIN }] = await Promise.all([import('./js/mark.js'), import('./js/templates.js')]);
      const box = document.createElement('div');
      box.innerHTML = parse(await expandIncludes('[include(틀:관련 문서, 제목=마피아, 강조=42, 문서=마피아42)]', async (t) => BUILTIN[t])).html;
      const links = [...box.querySelectorAll('td a')];
      const find = (t) => decodeURIComponent(links.find((a) => a.textContent === t).getAttribute('href'));
      return { heads: [...box.querySelectorAll('td:first-child')].map((e) => e.textContent.trim()).join(), n: links.length,
        home: [...box.querySelectorAll('a')].slice(0, 2).map((a) => decodeURIComponent(a.getAttribute('href'))).join(), rule: find('룰방'), hash: find('명성'), paren: find('공범1'), left: /[<>~{}|]{2}|=\//.test(box.textContent) };
    });
    assert(r.heads === '규칙,모드,공략,직업,업데이트,아이템,이벤트,퀘스트,시스템,커뮤니티,외부 콘텐츠,기타' && r.n === 104 && !r.left, JSON.stringify(r));
    assert(r.home === 'https://namu.wiki/w/마피아42,https://namu.wiki/w/마피아42' && r.rule === 'https://namu.wiki/w/마피아42/룰방' && r.hash === 'https://namu.wiki/w/마피아42/기타 시스템#명성' && r.paren === 'https://namu.wiki/w/공범(웹예능)', JSON.stringify(r));
  });
  await test('직업 목록: 펼치면 나무위키 직업 카드 + 목록에 없는 이 위키 문서', async () => {
    const fold = page.locator('.wiki-folding-title').nth(1);
    await fold.click();
    await page.waitForSelector('.job-team .job-card', { state: 'visible' });
    await page.waitForTimeout(400);
    const teams = await page.$$eval('.job-team', (e) => e.map((t) => t.dataset.team + ':' + [...t.querySelectorAll('.job-card-name')].map((n) => n.textContent).join('/')));
    const count = await page.$$eval('.job-team', (e) => e.map((t) => t.dataset.team + t.querySelectorAll('a.job-card, .job-chip').length).join());
    assert(count === '중요직업6,마피아팀11,시민팀24,교주팀2,기타5', count);
    assert(teams[1] === '마피아팀:스파이/짐승인간/마담/도둑/마녀/과학자/사기꾼/청부업자/대부/예시/악인', teams[1]);
    assert(teams[2].includes('연인²') && teams[2].includes('비밀결사²'), 'two marks');
    assert(await page.$eval('.job-team[data-team="마피아팀"] .job-card-name strong', (e) => e.textContent === '예시'), 'current doc bold');
    const st = await page.$eval('.job-team[data-team="시민팀"] .job-card-box', (e) => getComputedStyle(e).backgroundColor);
    assert(st === 'rgb(68, 84, 156)', 'citizen color ' + st);
    assert((await page.$$('.job-card-mark')).length === 18, 'classic marks');
    // 그림: 원본에 그림이 없는 속기사와 그림을 안 넣은 예시 문서만 실루엣, 나머지는 모두 열려야 함
    await page.$$eval('.job-card-img > img:first-child', (e) => Promise.all(e.map((i) => { i.loading = 'eager'; return i.decode(); })));
    const noImg = await page.$$eval('a.job-card', (e) => e.filter((c) => c.querySelector('img').src.endsWith('job-silhouette.svg')).map((c) => c.textContent).join());
    assert(noImg === '예시,속기사', 'silhouettes ' + noImg);
    const links = await page.$$eval('a.job-card, .job-chip', (e) => Object.fromEntries(e.map((a) => [a.textContent, decodeURIComponent(a.getAttribute('href'))])));
    assert(links.마담 === 'https://namu.wiki/w/마담(마피아42)', 'namu link ' + links.마담);
    assert(links.짐승인간 === 'https://namu.wiki/w/짐승인간', 'namu link ' + links.짐승인간);
    assert(links.화가 === 'https://namu.wiki/w/마피아42/직업/시민 팀#화가', 'chip link ' + links.화가);
    assert(links.예시 === 'index.html?w=예시 문서', 'own link ' + links.예시);
    await page.locator('.job-list').screenshot({ path: path.join(OUT, 'mine-joblist.png') });
    await fold.click();
  });
  await test('직업 목록: 직접 쓴 문서는 만든 순서 (ㄱㄴㄷ순도, 마지막 수정순도 아님)', async () => {
    const p2 = await newPage();
    await p2.addInitScript(() => {
      const mk = (title, rev, day) => ({ title, rev, content: `[include(틀:직업 정보, 이름=${title}, 팀=시민팀)]`, summary: '', deleted: false, updatedAt: `2026-12-${day}T00:00:00Z` });
      const revs = { 하늘: [mk('하늘', 1, '01'), mk('하늘', 2, '20')], 나비: [mk('나비', 1, '03')], 가람: [mk('가람', 1, '05')] };
      revs.목록 = [{ ...mk('목록', 1, '06'), content: '[직업목록]' }];
      const docs = Object.fromEntries(Object.entries(revs).map(([t, r]) => [t, r[r.length - 1]]));
      sessionStorage.setItem('__wiki_mock_db__', JSON.stringify({ docs, revs }));
    });
    await p2.goto(doc('목록'));
    await p2.waitForSelector('.job-card');
    const own = await p2.$$eval('a.job-card[href^="index.html"]', (e) => e.map((a) => a.textContent).join('/'));
    assert(own === '하늘/나비/가람', own);
    const tail = await p2.$$eval('.job-team[data-team="시민팀"] .job-card-name', (e) => e.slice(-4).map((n) => n.textContent).join('/'));
    assert(tail === '하늘/나비/가람/시민', 'citizen last: ' + tail);
    await p2.context().close();
  });
  await test('직업 정보를 먼저 써도: 다른 틀은 한 줄씩, 직업 정보는 목차 옆, 문단 제목은 그 밑', async () => {
    const p2 = await newPage();
    await p2.goto(doc('의사 예시'));
    await ready(p2);
    const g = await p2.evaluate(() => {
      const box = document.querySelector('.wiki-content div[style*="width:500px"]').getBoundingClientRect();
      const toc = document.querySelector('#toc').getBoundingClientRect();
      const h = document.querySelector('.wiki-content h2.wiki-heading').getBoundingClientRect();
      const nav = [...document.querySelectorAll('.wiki-content div[style*="max-width:750px"]')][0].getBoundingClientRect();
      const perf = [...document.querySelectorAll('.wiki-content td')].find((t) => t.textContent.trim() === '장점').getBoundingClientRect();
      const li = !!document.querySelector('.wiki-content td li');
      return { side: toc.top < box.bottom && toc.right <= box.left, below: h.top >= box.bottom - 1, full: h.width > box.width + toc.width, navAbove: nav.bottom <= box.top + 1, perfBelow: perf.top >= box.bottom - 1 || perf.bottom <= box.top + 1, li };
    });
    assert(g.side, 'toc beside infobox');
    assert(g.below && g.full, 'heading below infobox ' + JSON.stringify(g));
    assert(g.navAbove && g.perfBelow, 'other templates on their own line ' + JSON.stringify(g));
    assert(g.li, 'one-line list value');
    await p2.close();
  });
  await test('틀 그림 칸에 [[파일:…]] 을 넣어도 그림 주소가 맞게 나옴', async () => {
    const p2 = await newPage();
    await p2.goto(doc('경찰 예시'));
    await ready(p2);
    const srcs = await p2.$$eval('.wiki-content img.wiki-image', (e) => e.map((i) => i.getAttribute('src')));
    const icon = srcs.find((x) => x.includes('icon.png'));
    assert(icon && icon.endsWith('/wiki-images/uploads/icon.png') && !icon.includes('%5B'), 'icon src ' + srcs.join(' '));
    assert(!(await p2.textContent('.wiki-content')).includes('[[파일:'), 'no raw markup');
    await p2.close();
  });
  await test('스킬 틀: 아이콘 칸 + 설명 칸, 접어 둔 고티어 특성 (칸 안의 표)', async () => {
    const root = page.locator('.wiki-content table', { hasText: '능력 및 설명' }).first();
    const r = await root.evaluate((t) => [...t.rows].map((x) => [...x.cells].map((c) => [c.colSpan, getComputedStyle(c).backgroundColor, c.textContent.trim().slice(0, 9)].join())));
    assert(r.length === 4 && r[0].join() === '2,rgb(178, 0, 1),능력 및 설명', JSON.stringify(r));
    assert(r[1].length === 2 && r[1][1].endsWith('[능력] 첫 번째'.slice(0, 9)) && r[2].length === 2, JSON.stringify(r));
    assert(await root.locator('tr').nth(2).locator('td').first().locator('a[data-title="예시 게임"] img').count() === 1, 'icon link');
    const g = await root.locator('img').first().evaluate((i) => { const b = i.closest('div[style*="inline-block"]'); const s = getComputedStyle(b); return [i.offsetWidth, b.offsetWidth, s.backgroundColor, s.borderRadius].join('|'); });
    assert(g === '80|80|rgb(174, 175, 191)|6px', 'icon box ' + g);
    const inner = root.locator('table');
    assert(await inner.count() === 2 && !(await inner.first().isVisible()), 'folded');
    await root.locator('.wiki-folding-title').click();
    await page.waitForTimeout(450);
    assert(await inner.first().isVisible(), 'unfolded');
    assert((await inner.nth(1).locator('li').count()) === 2 && (await inner.nth(1).locator('tr').count()) === 3, 'list + rows in inner table');
    await root.screenshot({ path: path.join(OUT, 'mine-skill.png') });
    await root.locator('.wiki-folding-title').click();
    await page.waitForTimeout(450);
  });
  await test('팀 색: 직업 정보의 팀= 하나로 문서 전체 색이 바뀜 (마피아팀 빨강 / 시민팀 파랑 / 교주팀 황토)', async () => {
    for (const [team, want] of [['마피아팀', { point: 'rgb(178, 0, 1)', illust: 'rgb(126, 35, 33)', high: 'rgb(255, 5, 0)', highText: 'rgb(0, 0, 0)', badge: 'rgb(255, 187, 188)' }], ['시민팀', { point: 'rgb(0, 40, 232)', illust: 'rgb(40, 61, 115)', high: 'rgb(0, 0, 255)', highText: 'rgb(212, 212, 212)', badge: 'rgb(215, 223, 242)' }], ['교주팀', { point: 'rgb(181, 168, 136)', illust: 'rgb(166, 162, 29)', high: 'rgb(255, 5, 0)', highText: 'rgb(0, 0, 0)', badge: 'rgb(247, 236, 208)' }]]) {
      const p2 = await newPage();
      await p2.goto(BASE + 'index.html');
      const src = await p2.evaluate(async (t) => (await import('./js/templates.js')).teamDocument(t, '색 예시(마피아42)'), team);
      await p2.addInitScript((c) => { window.__WIKI_MOCK__.docs['색 예시'] = { ...window.__WIKI_MOCK__.docs['대문'], title: '색 예시', content: c }; }, src);
      await p2.goto(doc('색 예시'));
      await ready(p2);
      const r = await p2.evaluate(() => {
        const css = (e, k) => getComputedStyle(e)[k];
        const root = document.querySelector('.wiki-content');
        const td = (t) => [...root.querySelectorAll('td')].filter((e) => e.textContent.trim() === t)[0];
        const box = root.querySelector('div[style*="width:500px"]');
        const voice = [...root.querySelectorAll('strong')].find((e) => e.textContent === '게임시작').closest('div[style*="background"]');
        const high = [...root.querySelectorAll('td')].find((e) => /^(마피아|시민)팀.*공용/.test(e.textContent.trim()));
        const all = td('전 직업 공용 고티어 특성');
        return {
          point: [box.querySelector('div[style*="height:33px"]'), [...box.querySelectorAll('strong')].find((e) => e.textContent === '성우정보').closest('div[style*="width:20%"]'), root.querySelector('td[rowspan="2"]'), td('능력 및 설명'), td('색 예시 전용 고유 특성'), td('추천 옵션'), td('추천조합'), voice].map((e) => css(e, 'backgroundColor')),
          border: css(td('능력 및 설명').closest('table'), 'borderTopColor'),
          illust: css(box.querySelector('div[style*="12px solid"]'), 'borderTopColor'),
          high: css(high, 'backgroundColor'), highText: css(high.querySelector('strong'), 'color'),
          all: css(all, 'backgroundColor') + css(all.querySelector('strong'), 'color'),
          badge: css([...root.querySelectorAll('div')].filter((e) => e.textContent.trim() === '보이스 스킨').pop().closest('div[style*="background"]'), 'backgroundColor'),
          bar: root.querySelector('td[rowspan="2"]').offsetWidth <= 10 && css(root.querySelector('td[rowspan="2"]').nextElementSibling, 'textAlign') === 'left',
          left: /@|#!if|include\(/.test(root.textContent),
        };
      });
      assert(r.point.length === 8 && [...r.point, r.border].every((c) => c === want.point), team + ' ' + JSON.stringify(r));
      for (const k of ['illust', 'high', 'highText', 'badge']) assert(r[k] === want[k], `${team} ${k} ${r[k]}`);
      assert(r.all === 'rgb(189, 154, 92)rgb(0, 0, 0)' && !r.left && r.bar, team + ' ' + JSON.stringify(r));
      await p2.screenshot({ path: path.join(OUT, `mine-team-${{ 시민팀: 'citizen', 교주팀: 'cult' }[team] || 'mafia'}.png`), fullPage: true });
      await p2.context().close();
    }
  });
  await test('상호작용/상성 설명 왼쪽 아이콘 (칸 너비의 7%, 글과 같은 줄)', async () => {
    const W = 'img/mafia42-classic.webp';
    const src = `[include(틀:직업별 상호작용\n이름=이름\n마피아팀=${W}\n경로만 적은 설명\n----\n[[파일:${W}]]바로 붙인 설명\n----\n[[파일:${W}|width=20]] 크기 정한 설명\n시민팀=\n[[파일:${W}]]\n윗줄에 그림\n)]\n[include(틀:상성\n이름=이름\n균형=\n[[파일:${W}]] 상성 설명\n)]`;
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const p2 = await newPage(viewport);
      await p2.addInitScript((c) => { window.__WIKI_MOCK__.docs['아이콘 예시'] = { ...window.__WIKI_MOCK__.docs['대문'], title: '아이콘 예시', content: c }; }, src);
      await p2.goto(doc('아이콘 예시'));
      await ready(p2);
      await p2.waitForFunction(() => document.querySelectorAll('.wiki-content img.wiki-image.loaded').length >= 5);
      const r = await p2.$$eval('.wiki-content img.wiki-image', (els) => els.map((i) => {
        const p = i.closest('.wiki-paragraph'); const b = i.getBoundingClientRect();
        const t = document.createRange(); t.selectNodeContents(i.parentElement.nextSibling); const c = t.getClientRects()[0];
        return { ratio: b.width / p.getBoundingClientRect().width, w: b.width, right: c.left >= b.right, same: c.top < b.bottom && c.bottom > b.top, text: p.textContent.trim() };
      }));
      assert(r.length === 5 && r.every((x) => x.right && x.same), JSON.stringify(r));
      assert(r.every((x, i) => (i === 2 ? x.w === 20 : Math.abs(x.ratio - 0.07) < 0.002)), 'width ' + JSON.stringify(r));
      assert(!(await p2.textContent('.wiki-content')).includes('.webp'), 'path shown as text');
      await p2.locator('.wiki-content').screenshot({ path: path.join(OUT, `mine-icon-${viewport.width}.png`) });
      await p2.context().close();
    }
  });
  await test('상성 대상 직업: 아이콘 + 이름 칸 (45px), 일러스트, 설명 아이콘을 같이', async () => {
    const W = 'img/mafia42-classic.webp';
    const src = `[include(틀:상성\n이름=이름\n일러스트=[[파일:${W}]]\n매우 우세 대상=\n[[파일:${W}]] 테러리스트\n${W} 마술사\n[[예시 게임|[[파일:${W}]]]] 판사\n매우 우세=\n[[파일:${W}]] 설명\n우세 대상=[[파일:${W}]] 군인 · [[파일:${W}]] 연인\n우세=설명\n균형 대상=\n의사\n간호사\n균형=설명\n불리 대상=${Array(12).fill(`[[파일:${W}]]`).join('')}\n불리=설명\n)]`;
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const p2 = await newPage(viewport);
      await p2.addInitScript((c) => { window.__WIKI_MOCK__.docs['대상 예시'] = { ...window.__WIKI_MOCK__.docs['대문'], title: '대상 예시', content: c }; }, src);
      await p2.goto(doc('대상 예시'));
      await ready(p2);
      await p2.waitForFunction(() => document.querySelectorAll('.wiki-content img.wiki-image.loaded').length === 19);
      const r = await p2.evaluate(() => {
        const rows = [...document.querySelectorAll('.wiki-content div[style*="flex-wrap"]')];
        return {
          rows: rows.map((x) => [...x.children].map((t) => t.textContent.trim()).join('/')),
          sizes: [...new Set(rows.flatMap((x) => [...x.children].map((t) => t.offsetWidth + ':' + t.querySelector('img').offsetWidth)))].join(),
          below: rows[0].children[0].querySelector('img').getBoundingClientRect().bottom,
          link: rows[0].children[2].querySelector('a')?.dataset.title,
          text: document.querySelector('.wiki-content').textContent,
          over: document.documentElement.scrollWidth - innerWidth,
        };
      });
      assert(r.rows.slice(0, 2).join(' ') === '테러리스트/마술사/판사 군인/연인' && r.rows.length === 3, JSON.stringify(r.rows));
      assert(r.sizes === '45:41' && r.link === '예시 게임' && r.over <= 0, JSON.stringify(r));
      assert(r.text.includes('의사 · 간호사') && !r.text.includes('.webp'), 'text only targets');
      await p2.locator('.wiki-content').screenshot({ path: path.join(OUT, `mine-target-${viewport.width}.png`) });
      await p2.context().close();
    }
  });
  await test('추천 옵션 / 추천 조합: 카드 크기, 종류별 띠 색, 강조 글자, + 표시', async () => {
    const W = 'img/mafia42-classic.webp';
    const src = `[include(틀:추천 옵션\n팀=시민팀\n옵션=\n1순위\n[[파일:${W}]] 기밀 | 강조\n[[예시 게임|[[파일:${W}]]]] 유품 | 팀\n${W} 확성기 | 공용 강조\n----\n2순위\n[[파일:${W}]][[파일:${W}]]\n)]\n[include(틀:추천 조합\n팀=교주팀\n조합=\n기확유\n[[파일:${W}]] 기밀\n[[파일:${W}]] 확성기 | 공용\n[[파일:${W}]] 유언 | 강조\n)]`;
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const p2 = await newPage(viewport);
      await p2.addInitScript((c) => { window.__WIKI_MOCK__.docs['옵션 예시'] = { ...window.__WIKI_MOCK__.docs['대문'], title: '옵션 예시', content: c }; }, src);
      await p2.goto(doc('옵션 예시'));
      await ready(p2);
      await p2.waitForFunction(() => document.querySelectorAll('.wiki-content img.wiki-image.loaded').length === 8);
      const r = await p2.evaluate(() => [...document.querySelectorAll('.wiki-content table')].map((t) => ({
        rows: [...t.rows].map((x) => [...x.cells].map((c) => c.textContent.trim()).join('/')),
        cards: [...t.querySelectorAll('div[style*="270deg"]')].map((c) => { const n = c.lastElementChild; /* 이름 칸 */ return [c.offsetWidth, /270deg, (rgb\([^)]*\))/.exec(getComputedStyle(c).backgroundImage)[1], getComputedStyle(n).color, (c.querySelector('img').offsetWidth / c.offsetWidth).toFixed(1)].join('|'); }),
        link: t.querySelector('a')?.dataset.title, w: t.offsetWidth / document.querySelector('.wiki-content').clientWidth,
        line: new Set([...t.rows[1].querySelectorAll('div[style*="270deg"]')].map((c) => Math.round(c.getBoundingClientRect().top))).size,
      })));
      const [o, c] = r; const W1 = viewport.width === 1440;
      assert(o.rows.join(' ') === '추천 옵션 1순위/기밀유품확성기 2순위/' && c.rows.join(' ') === '추천조합 기확유/기밀+확성기+유언', JSON.stringify(r));
      assert(o.cards.every((x) => x.endsWith('|0.8')) && (!W1 || o.cards.every((x) => x.startsWith('130|'))) && o.line === 1 && (!W1 || c.line === 1), JSON.stringify(r));
      assert(o.cards[0].includes('rgb(0, 40, 232)|rgb(0, 0, 255)') && o.cards[1].includes('rgb(0, 0, 255)|rgb(0, 0, 0)') && o.cards[2].includes('rgb(224, 224, 226)|rgb(0, 0, 255)'), 'option colors ' + JSON.stringify(o.cards));
      assert(c.cards[0].includes('rgb(181, 168, 136)|rgb(0, 0, 0)') && c.cards[2].includes('rgb(255, 204, 0)') && o.link === '예시 게임' && Math.abs(c.w - 0.7) < 0.01, 'combo ' + JSON.stringify(c));
      assert(await p2.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no overflow');
      await p2.locator('.wiki-content').screenshot({ path: path.join(OUT, `mine-option-${viewport.width}.png`) });
      await p2.context().close();
    }
  });
  await test('추천 옵션 / 상성 대상: 그림을 어디에 올려도 이름과 짝이 맞음', async () => {
    const A = '[[파일:img/a.webp]]', B = '[[파일:img/b.webp]]';
    const r = await page.evaluate(async ([A, B]) => {
      const { optionRows, targetTiles, TEAM_THEME } = await import('./js/templates.js');
      const { parse } = await import('./js/mark.js');
      const show = (src) => { const d = document.createElement('div'); d.innerHTML = parse(src, { title: 't' }).html; return d; };
      const pic = (e) => (e.querySelector('img')?.getAttribute('src') || '-').replace(/.*\/|\.webp/g, '');
      const opt = (t) => [...show(optionRows(t, TEAM_THEME.시민팀)).querySelectorAll('tr')].map((x) => x.cells[0].textContent.trim() + '>' + [...x.querySelectorAll('div[style*="270deg"]')].map((c) => pic(c) + ':' + c.textContent.trim()).join(',')).join(' ');
      const tgt = (t) => [...show(targetTiles(t)).querySelector('div[style*="flex-wrap"]').children].map((c) => pic(c) + ':' + c.textContent.trim()).join(',');
      return {
        afterKey: opt(A + '\n1순위\n가 | 강조\n나 | 공용\n----\n2순위\n다'),
        labelEnd: opt('1순위' + A + '\n가 | 강조\n나'),
        many: opt(A + B + '\n1순위\n가\n나'),
        above: opt('1순위\n' + A + '\n가\n' + B + '\n나'),
        under: opt('1순위\n가\n' + A + '\n나\n' + B),
        inline: opt('1순위\n' + A + ' 가 | 팀\n나 ' + B + ' | 공용'),
        tail: opt('1순위\n가 | 강조' + A + '\n' + B),
        noLabel: opt(A + ' 가\n' + B + ' 나'),
        tgt1: tgt(A + '\n직업1\n직업2'), tgt2: tgt('직업1\n직업2\n' + A + B), tgt3: tgt(A + ' 군인 · ' + B + ' 연인'), tgt4: tgt('https://example.com/a.webp 영매'),
      };
    }, [A, B]);
    const want = { afterKey: '1순위>a:가,-:나 2순위>-:다', labelEnd: '1순위>a:가,-:나', many: '1순위>a:가,b:나', above: '1순위>a:가,b:나', under: '1순위>a:가,b:나', inline: '1순위>a:가,b:나', tail: '1순위>a:가,b:', noLabel: '>a:가,b:나', tgt1: 'a:직업1,-:직업2', tgt2: 'a:직업1,b:직업2', tgt3: 'a:군인,b:연인', tgt4: 'a:영매' };
    for (const k in want) assert(r[k] === want[k], `${k}: ${r[k]} (기대: ${want[k]})`);
  });
  await test('특수 기능 드롭다운 열기/닫기(Esc) 애니메이션', async () => {
    const btn = page.locator('.nav-menu .dropdown [data-toggle]');
    await btn.click();
    await page.waitForTimeout(200);
    assert(await page.locator('.nav-menu .dropdown').evaluate((d) => d.classList.contains('open')), 'open class');
    const op = await page.locator('.nav-menu .dropdown-menu').evaluate((m) => getComputedStyle(m).opacity);
    assert(op === '1', 'opacity after transition ' + op);
    await page.keyboard.press('Escape');
    assert(!(await page.locator('.nav-menu .dropdown').evaluate((d) => d.classList.contains('open'))), 'closed');
  });
  await test('문단 접기/펼치기 (애니메이션 없이 바로, 화살표 방향만 바뀜)', async () => {
    const h = page.locator('h2.wiki-heading').nth(1);
    await h.click({ position: { x: 300, y: 10 } });
    // 클릭 직후 바로 숨겨져야 함 (높이 애니메이션 없음)
    const now = await h.evaluate((el) => ({ hidden: getComputedStyle(el.nextElementSibling).display === 'none', anim: el.nextElementSibling.classList.contains('animating'), arrow: getComputedStyle(el, '::before').transitionDuration + '|' + getComputedStyle(el).transitionDuration }));
    assert(now.hidden && !now.anim, 'instant ' + JSON.stringify(now));
    assert(now.arrow === '0s|0s', 'no transition ' + now.arrow);
    assert(await h.evaluate((el) => getComputedStyle(el, '::before').transform !== 'none'), 'arrow rotated');
    assert(await h.evaluate((el) => el.classList.contains('wiki-heading-folded')), 'folded class');
    await h.click({ position: { x: 300, y: 10 } });
    assert(await h.evaluate((el) => getComputedStyle(el.nextElementSibling).display !== 'none'), 'content shown');
  });
  await test('목차 접기/펼치기 (원본처럼 0.1초 높이 애니메이션)', async () => {
    const rec = () => page.evaluate(() => new Promise((res) => {
      const box = document.getElementById('toc'); const d = box.querySelector('details');
      const out = []; const t0 = performance.now();
      const f = () => { out.push([Math.round(performance.now() - t0), Math.round(box.getBoundingClientRect().height), d.open]); if (performance.now() - t0 < 250) requestAnimationFrame(f); else res(out); };
      d.querySelector('summary').click(); f();
    }));
    const full = await page.locator('#toc').evaluate((b) => Math.round(b.getBoundingClientRect().height));
    const c = await rec();
    const cEnd = c[c.length - 1];
    assert(!cEnd[2] && cEnd[1] < 70, 'closed ' + JSON.stringify(cEnd));
    assert(c.some(([t, h]) => t < 100 && h < full - 5 && h > cEnd[1] + 5), 'closing frames ' + JSON.stringify(c));
    assert(c.filter(([t]) => t >= 150).every(([, h]) => h === cEnd[1]), 'done by 150ms');
    const o = await rec();
    const oEnd = o[o.length - 1];
    assert(oEnd[2] && oEnd[1] === full, 'opened ' + JSON.stringify(oEnd));
    assert(o.some(([t, h]) => t < 100 && h > cEnd[1] + 5 && h < full - 5), 'opening frames ' + JSON.stringify(o));
    assert(await page.locator('#toc .toc-item').first().evaluate((e) => e.innerHTML.startsWith('<a href="#s-1">1</a>. ')), 'number format');
  });
  await test('[ 펼치기 · 접기 ] 접기 블록', async () => {
    const t = page.locator('.wiki-folding-title').first();
    await t.click();
    await page.waitForTimeout(400);
    assert(await t.evaluate((el) => el.parentElement.classList.contains('open')), 'opened');
    assert(await t.evaluate((el) => el.nextElementSibling.offsetHeight > 0), 'body visible');
    await t.click();
    await page.waitForTimeout(400);
    assert(!(await t.evaluate((el) => el.parentElement.classList.contains('open'))), 'closed');
  });
  await test('각주 마우스오버 팝업 (원본과 같은 흰 상자, 링크 위쪽)', async () => {
    const a = page.locator('a.wiki-fn-content').nth(1);
    await a.scrollIntoViewIfNeeded();
    await page.evaluate(() => scrollBy(0, -300));
    await a.hover();
    await page.waitForSelector('.popper', { timeout: 2000 });
    assert((await page.textContent('.popper')).includes('두 번째 각주'), 'popover text');
    const st = await page.locator('.popper').evaluate((p) => { const s = getComputedStyle(p); return [s.backgroundColor, s.padding, s.borderRadius, s.boxShadow, s.fontSize].join('|'); });
    assert(st === 'rgb(255, 255, 255)|15px|3px|rgba(0, 0, 0, 0.5) 0px 0px 2px 0px|15px', st);
    const above = await page.evaluate(() => document.querySelector('.popper').getBoundingClientRect().bottom <= document.querySelectorAll('a.wiki-fn-content')[1].getBoundingClientRect().top);
    assert(above, 'popover above link');
    await page.screenshot({ path: path.join(OUT, 'mine-fn-hover.png') });
    await page.mouse.move(5, 500);
    await page.waitForTimeout(100);
    await page.waitForTimeout(200);
    assert(!(await page.$('.popper')), 'popover hidden');
  });
  await test('별찜 버튼 (카운트 + 팝 애니메이션)', async () => {
    await page.click('[data-act=star]');
    assert((await page.textContent('.star-count')).trim() === '1', 'count 1');
    assert(await page.locator('[data-act=star]').evaluate((b) => b.classList.contains('pop') && b.classList.contains('on')), 'pop/on');
    await page.click('[data-act=star]');
    assert((await page.textContent('.star-count')).trim() === '0', 'count 0');
  });
  await test('없는 문서 링크는 빨간색, 주소만 쓴 외부 링크는 초록색, 글씨 링크는 파란색', async () => {
    await page.waitForTimeout(200);
    const red = await page.locator('a[data-title="없는 문서"]').evaluate((a) => getComputedStyle(a).color);
    const green = await page.locator('a.wiki-link-external').first().evaluate((a) => getComputedStyle(a).color);
    const blue = await page.locator('a[data-title="예시 게임"]').first().evaluate((a) => getComputedStyle(a).color);
    assert(red === 'rgb(255, 0, 0)', 'red ' + red);
    assert(green === 'rgb(0, 153, 0)', 'green ' + green);
    assert(blue === 'rgb(2, 117, 216)', 'blue ' + blue);
    const text = await page.locator('a.wiki-link-text').first().evaluate((a) => getComputedStyle(a).color);
    assert(text === 'rgb(2, 117, 216)', 'text ' + text);
  });
  await test('맨 아래/맨 위/목차 플로팅 버튼', async () => {
    await page.click('.float-btns [data-act=bottom]');
    await page.waitForFunction(() => scrollY > 1000 && Math.abs(scrollY + innerHeight - document.documentElement.scrollHeight) < 4, null, { timeout: 4000 }).catch(() => {});
    assert((await page.evaluate(() => scrollY)) > 1000, 'scrolled down');
    await page.click('.float-btns [data-act=top]');
    await page.waitForFunction(() => scrollY < 5, null, { timeout: 4000 }).catch(() => {});
    assert((await page.evaluate(() => scrollY)) < 5, 'scrolled top');
    await page.click('.float-btns [data-act=toc]');
    await page.waitForTimeout(900);
    const top = await page.locator('#toc').evaluate((e) => e.getBoundingClientRect().top);
    assert(Math.abs(top) < 30, 'toc in view ' + top);
  });
  await test('목차 링크 → 문단 이동', async () => {
    await page.click('#toc a[href="#s-3"]');
    await page.waitForTimeout(300);
    const top = await page.locator('#s-3').evaluate((e) => e.getBoundingClientRect().top);
    assert(Math.abs(top) < 30, 'heading in view ' + top);
  });
  await test('검색 자동완성 + 이동', async () => {
    await page.evaluate(() => scrollTo(0, 0));
    await page.fill('.nav-search input', '문서');
    await page.waitForSelector('.nav-search .search-suggest li', { timeout: 2000 });
    await page.fill('.nav-search input', '문서 하나');
    await page.press('.nav-search input', 'Enter');
    await page.waitForURL(/w=%EB%AC%B8%EC%84%9C%20%ED%95%98%EB%82%98/);
    await ready(page);
    assert((await page.textContent('h1.wiki-title')).trim() === '문서 하나', 'navigated');
  });
  await test('랜덤 문서 버튼', async () => {
    await page.click('.nav-search .random-btn');
    await page.waitForURL(/index\.html\?w=/);
    await ready(page);
    assert(await page.isVisible('h1.wiki-title'), 'random doc shown');
  });
  await test('없는 문서 → "새 문서 만들기" 안내', async () => {
    await page.goto(doc('존재하지 않는 문서'));
    await ready(page);
    assert((await page.textContent('.wiki-content')).includes('찾을 수 없습니다'), 'not found text');
    assert(await page.isVisible('[data-testid=create-link]'), 'create link');
  });

  /* ------------------------------------------------ 로그인 + 편집 */
  group = 'edit';
  await test('비로그인: 편집·RAW 모두 원본 없이 로그인 안내만', async () => {
    await page.goto(doc('예시 문서'));
    await ready(page);
    await page.waitForTimeout(300);
    assert(await page.locator('[data-act=raw]').evaluate((b) => b.hidden && getComputedStyle(b).display === 'none'), 'raw menu hidden');
    const locked = async (name) => {
      await page.waitForSelector('[data-testid=need-login]');
      await page.waitForTimeout(200);
      assert(!(await page.$('.edit-area, .edit-tabs, [data-testid=save-btn]')), name + ': no source');
    };
    await page.goto(`${BASE}history.html?w=${encodeURIComponent('예시 문서')}`);
    await page.waitForSelector('.history-list li .rev');
    assert(!(await page.$('.history-list a[href*="raw=1"]')), 'no RAW link in history');
    for (const q of ['&raw=1', '&raw=1&rev=1', '&section=1']) {
      await page.goto(`${BASE}edit.html?w=${encodeURIComponent('예시 문서')}${q}`);
      await locked(q);
    }
    await page.goto(doc('예시 문서'));
    await ready(page);
    await page.click('[data-testid=edit-btn]');
    await locked('edit');
  });
  await test('네비게이션바 사용자 버튼 → 로그인 페이지', async () => {
    await page.click('[data-testid=user-btn]');
    await page.waitForTimeout(200);
    const inside = await page.locator('[data-testid=login-link]').evaluate((b) => {
      const r = b.getBoundingClientRect(), m = b.closest('.dropdown-menu').getBoundingClientRect();
      return r.left >= m.left && r.right <= m.right;
    });
    assert(inside, 'login button inside menu');
    await page.screenshot({ path: path.join(OUT, 'mine-user-menu.png'), clip: { x: 1040, y: 0, width: 400, height: 200 } });
    await page.click('[data-testid=login-link]');
    await page.waitForSelector('[data-testid=login-form]');
    assert(page.url().includes('login.html?redirect='), 'login url');
  });
  await test('잘못된 비밀번호 → 오류 메시지 + 흔들림', async () => {
    await page.fill('#email', 'admin@wiki.test');
    await page.fill('#password', 'wrong');
    await page.click('[data-testid=login-submit]');
    await page.waitForFunction(() => document.querySelector('.form-error').textContent.length > 0);
    assert((await page.textContent('.form-error')).includes('올바르지 않습니다'), 'error text');
    assert(await page.locator('form[data-testid=login-form]').evaluate((f) => f.classList.contains('shake')), 'shake');
    await page.screenshot({ path: path.join(OUT, 'mine-login.png') });
  });
  await test('관리자 로그인 성공 → 원래 편집 페이지로 복귀', async () => {
    await page.fill('#password', 'test1234');
    await page.click('[data-testid=login-submit]');
    await page.waitForURL(/edit\.html/);
    await page.waitForSelector('[data-testid=save-btn]');
    assert(!(await page.locator('.edit-area').evaluate((t) => t.readOnly)), 'editable');
    assert(await page.locator('.user-btn').evaluate((b) => b.classList.contains('logged-in')), 'logged-in badge');
  });
  await test('새 문서: 마피아팀/시민팀 양식 버튼', async () => {
    const back = page.url();
    assert(!(await page.$('.doc-starter')), 'existing doc has no starter');
    await page.goto(`${BASE}edit.html?w=${encodeURIComponent('새 직업(마피아42)')}`);
    await page.waitForSelector('[data-testid=starter]');
    await page.waitForTimeout(300);
    const btn = await page.$$eval('.doc-starter .team-mafia, .doc-starter .team-citizen', (e) => e.map((b) => getComputedStyle(b).color).join('|'));
    assert(btn === 'rgb(255, 255, 255)|rgb(255, 255, 255)', 'button text ' + btn);
    const ta = page.locator('.edit-area');
    await page.click('.doc-starter [data-team="마피아팀"]');
    assert((await ta.inputValue()).includes('이름=새 직업\n영문=Name\n팀=마피아팀'), 'mafia form');
    await page.click('.doc-starter [data-team="시민팀"]');
    assert((await ta.inputValue()).includes('팀=시민팀') && !(await ta.inputValue()).includes('팀=마피아팀'), 'citizen form');
    await page.click('[data-testid=preview-tab]');
    await page.waitForFunction(() => { const t = [...document.querySelectorAll('.edit-preview td')].find((e) => e.textContent.trim() === '능력 및 설명'); return t && getComputedStyle(t).backgroundColor === 'rgb(0, 40, 232)'; }, null, { timeout: 5000 });
    await page.click('[data-tab=raw]');
    await page.screenshot({ path: path.join(OUT, 'mine-starter.png') });
    await page.click('.doc-starter [data-team="교주팀"]');
    assert((await ta.inputValue()).includes('팀=교주팀'), 'cult form');
    await page.click('.doc-starter [data-team=""]');
    assert((await ta.inputValue()) === '', 'blank');
    await page.goto(back);
    await page.waitForSelector('.edit-area');
  });
  await test('나무위키에서 가져오기: .mhtml → 우리 문법, 그림 올리기, 저장', async () => {
    // 나무위키 문서와 짜임이 같은 작은 저장본 (내용은 지어낸 것)
    const W = 'https://namu.wiki/w/' + encodeURIComponent('시험 직업');
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const img = (n) => '<span><span><img src="https://i.namu.wiki/i/' + n + '" alt="' + n + '"></span></span>';
    const h = (tag, n, t) => '<' + tag + '><a id="s-' + n + '" href="#toc">' + n + '.</a> <span>' + t + '</span></' + tag + '>';
    const html = '<!DOCTYPE html><html><head><title>시험 직업 - 나무위키</title><link rel="canonical" href="' + W + '"></head><body>'
      + '<a href="/w/' + encodeURIComponent('분류:시험 분류') + '">시험 분류</a><div id="root">'
      + '<div style="float:right;width:500px"><div>' + img('icon.png') + '<strong><span>시험직업/Tester</span></strong></div><div>' + img('illust.png') + '</div>'
      + '<div><div>"안녕하세요."</div><div><span>시민팀/20세/170cm</span></div></div>'
      + '<div><span style="background-color:#0000aa"><strong>성우정보</strong></span><div>홍길동</div></div></div>'
      + '<div><a href="#s-1">1</a>. 개요</div>'
      + h('h2', '1', '개요') + '<div><div class="qQ1">첫 <strong>굵은</strong> <span class="zZ9">큰 글자</span> [대괄호] \'\'따옴표\'\''
      + '<a href="' + W + '#fn-1"><span id="rfn-1"></span>[1]</a> <a href="/w/' + encodeURIComponent('문서 하나') + '">문서 하나</a> <a href="/w/' + encodeURIComponent('없는 것') + '">없는 것</a></div>'
      + '<ul><li>목록 하나<ul><li>목록 둘</li></ul></li></ul>'
      + '<div style="background-color:#123456;color:#ffffff">상자 <div style="display:inline-block;color:#ff0000">안쪽</div> 뒤</div></div>'
      + h('h3', '1.1', '표') + '<div><table style="width:100%"><tr><td colspan="2" style="background-color:#abcdef">머리</td></tr><tr><td>왼쪽</td><td>' + img('flag.svg') + '오른쪽</td></tr></table>'
      + '<iframe src="cid:frame-1@x" width="320" height="180"></iframe></div>'
      + '<div><span><span id="fn-1"></span><a href="' + W + '#rfn-1">[1]</a> 각주 <a href="' + W + '#fn-2"><span id="rfn-2"></span>[2]</a> 내용</span><span><span id="fn-2"></span><a href="' + W + '#rfn-2">[2]</a> 각주 속 각주</span></div>'
      + '</div></body></html>';
    const save = (svg) => {
      const part = (type, loc, body, id) => '------B\r\nContent-Type: ' + type + '\r\n' + (id ? 'Content-ID: <' + id + '>\r\n' : '') + 'Content-Transfer-Encoding: base64\r\nContent-Location: ' + loc + '\r\n\r\n' + body.replace(/.{76}/g, '$&\r\n') + '\r\n';
      const b64 = (x) => Buffer.from(x).toString('base64');
      return { name: 'test.mhtml', mimeType: 'multipart/related', buffer: Buffer.from('From: <Saved by Blink>\r\nContent-Type: multipart/related;\r\n\ttype="text/html";\r\n\tboundary="----B"\r\n\r\n'
        + part('text/html', W, b64(html)) + part('text/css', 'https://namu.wiki/a.css', b64('.zZ9, .wiki-size-up-2 { font-size: 1.5em }\n.qQ1, .wiki-paragraph { margin: 0 }'))
        + part('text/html', 'https://www.youtube.com/embed/abcdefghijk', b64('<p>x</p>'), 'frame-1@x')
        + ['icon.png', 'illust.png'].map((n) => part('image/png', 'https://i.namu.wiki/i/' + n, PNG)).join('')
        + part('image/svg+xml', 'https://i.namu.wiki/i/flag.svg', b64(svg)) + '------B--\r\n') };
    };
    const p2 = await newPage();
    await p2.route((u) => u.hostname !== 'localhost', (r) => r.abort());
    await p2.addInitScript((uid) => { if (window === top) sessionStorage.setItem('__wiki_mock_user__', JSON.stringify({ uid, email: 'admin@wiki.test' })); }, ADMIN);
    await p2.goto(BASE + 'edit.html?w=' + encodeURIComponent('시험 직업'));
    const open = async (file) => {
      await p2.click('[data-testid=import-btn]');
      await p2.setInputFiles('[data-testid=import-file]', file);
    };
    // 나무위키 문서가 아닌 파일
    await open({ name: 'other.html', mimeType: 'text/html', buffer: Buffer.from('<p>다른 글</p>') });
    await p2.waitForSelector('.import-status .bad');
    assert(await p2.isDisabled('[data-testid=import-go]'), 'other file blocked');
    await p2.keyboard.press('Escape');
    await p2.waitForSelector('.import-dialog', { state: 'detached' });
    // 못 올린 그림이 있으면 바로 넣지 않고 알림
    await open(save('깨진 그림'));
    await p2.waitForSelector('[data-testid=import-go]:enabled');
    await p2.click('[data-testid=import-go]');
    await p2.waitForSelector('[data-keep]');
    assert((await p2.textContent('.import-status')).includes('그림 1개를 올리지 못했습니다'), 'failed image notice');
    await p2.click('[data-cancel]');
    assert((await p2.inputValue('.edit-area')) === '', 'cancel keeps editor');
    // 정상
    await open(save('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10" fill="red"/></svg>'));
    await p2.waitForSelector('[data-testid=import-go]:enabled');
    const st = await p2.textContent('.import-status');
    assert(st.includes('빠진 글 없음') && st.includes('그림 3개') && !st.includes('파일에 없는') && !st.includes('못한'), 'status ' + st);
    await p2.screenshot({ path: path.join(OUT, 'mine-import.png') });
    await p2.click('[data-testid=import-go]');
    await p2.waitForSelector('.import-dialog', { state: 'detached' });
    const v = await p2.inputValue('.edit-area');
    for (const t of ['[[분류:시험 분류]]', '[include(틀:직업 정보', '이름=시험직업', '영문=Tester', '팀=시민팀', '정보=20세/170cm', '대사="안녕하세요."', '아이콘=mock/icon.png', '일러스트=mock/illust.png', '항목=성우정보', '[목차]', '# 개요', '## 표', '{{{+2 큰 글자}}}', '[[문서 하나]]', 'https://namu.wiki/w/없는%20것', '  * 목록 둘', 'mock/flag.png', '[youtube(abcdefghijk, width=320, height=180)]', '[각주]', 'CC BY-NC-SA 2.0 KR']) assert(v.includes(t), 'markup ' + t);
    await p2.click('[data-testid=save-btn]');
    await p2.waitForURL(/index\.html/);
    await p2.waitForSelector('.wiki-content h2');
    const r = await p2.evaluate(() => {
      const c = document.querySelector('.wiki-content');
      const red = [...c.querySelectorAll('div')].find((e) => !e.children.length && e.textContent.trim() === '안쪽');
      return { text: c.textContent, big: [...c.querySelectorAll('.wiki-size-up-2')].map((e) => e.textContent).find((t) => t === '큰 글자'), red: getComputedStyle(red).color + getComputedStyle(red).display,
        yt: c.querySelector('iframe.wiki-youtube')?.getAttribute('src'), notes: [...c.querySelectorAll('.footnote-list')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).join('|') };
    });
    assert(r.text.includes("[대괄호] ''따옴표''") && !/\{\{\{|\}\}\}|\|\|/.test(r.text), 'escaped text');
    assert(r.big === '큰 글자' && r.red === 'rgb(255, 0, 0)inline-block', JSON.stringify([r.big, r.red]));
    assert(r.yt === 'https://www.youtube-nocookie.com/embed/abcdefghijk', 'youtube ' + r.yt);
    assert(/^\[1\] 각주 ?\[2\] 내용\|\[2\] 각주 속 각주$/.test(r.notes), 'footnotes ' + r.notes);
    await p2.context().close();
  });
  await test('이미지 안내 문구: 클릭하면 선택, 올리면 그림으로 바뀜, 문서에는 안 보임', async () => {
    const back = page.url();
    const H = '(여기를 지우고 이미지 삽입)';
    await page.goto(`${BASE}edit.html?w=${encodeURIComponent('안내 예시')}`);
    await page.click('.doc-starter [data-team="시민팀"]');
    const ta = page.locator('.edit-area');
    const val = () => ta.inputValue();
    for (const line of ['아이콘=' + H, '일러스트=' + H, '카드=' + H, H + " '''[스킬 이름]'''", H + ' 옵션 이름 | 강조', H + ' 마피아를 대상으로', H + ' 직업1']) assert((await val()).includes('\n' + line), 'hint: ' + line);
    // 문구 가운데를 클릭 → 문구 전체 선택
    const click = (text) => ta.evaluate((t, text) => { const at = t.value.indexOf(text) + text.indexOf('(여기') + 5; t.focus(); t.setSelectionRange(at, at); t.dispatchEvent(new MouseEvent('click', { bubbles: true })); return t.value.slice(t.selectionStart, t.selectionEnd); }, text);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const up = async (...names) => { await page.setInputFiles('[data-testid=file-input]', names.map((name) => ({ name, mimeType: 'image/png', buffer: png }))); await page.waitForFunction((n) => document.querySelector('.edit-area').value.includes(n), 'mock/' + names[names.length - 1], { timeout: 3000 }); };
    assert((await click('아이콘=' + H)) === H, 'select on click');
    await up('i1.png');
    assert((await val()).includes('\n아이콘=mock/i1.png\n일러스트=' + H), 'path only in image field');
    await click(H + ' 옵션 이름 | 강조');
    await up('o1.png', 'o2.png', 'o3.png');
    assert((await val()).includes('1순위\n[[파일:mock/o1.png]] 옵션 이름 | 강조\n[[파일:mock/o2.png]] 옵션 이름 | 공용\n----\n2순위\n[[파일:mock/o3.png]] 옵션 이름 | 팀\n' + H + ' 옵션 이름 | 공용'), 'multi upload fills hints');
    // 상성: 다섯 단계 모두 "상호작용 대상 직업" 줄에 그림을 올릴 수 있음
    await click(H + ' 직업1');
    await up('t1.png', 't2.png', 't3.png', 't4.png', 't5.png', 't6.png');
    for (const [i, k] of ['매우 우세', '', '우세', '균형', '불리', '매우 불리'].entries()) assert((await val()).includes(`${k ? `\n${k} 대상=` : ''}\n[[파일:mock/t${i + 1}.png]] 직업${i + 1}\n`), 'target ' + (i + 1));
    // 문구가 없는 곳을 클릭하면 선택하지 않음
    assert((await ta.evaluate((t) => { const at = t.value.indexOf('영문=Name') + 4; t.setSelectionRange(at, at); t.dispatchEvent(new MouseEvent('click', { bubbles: true })); return t.selectionEnd - t.selectionStart; })) === 0, 'no selection elsewhere');
    await page.click('[data-testid=preview-tab]');
    await page.waitForFunction(() => document.querySelector('.edit-preview').textContent.includes('추천조합'), null, { timeout: 5000 });
    assert(!(await page.textContent('.edit-preview')).includes('이미지 삽입'), 'hint hidden in preview');
    const rows = await page.$$eval('.edit-preview div[style*="flex-wrap"]', (els) => els.map((x) => [...x.children].map((t) => (t.querySelector('img') ? '그림:' : '') + t.textContent.trim()).join('/')).join(' '));
    assert(rows === '그림:직업1/그림:직업2 그림:직업3 그림:직업4 그림:직업5 그림:직업6', 'target rows ' + rows);
    assert(await page.$$eval('.edit-preview img', (e) => e.every((i) => !decodeURIComponent(i.src).includes('여기를'))), 'no broken hint image');
    await page.click('[data-tab=raw]');
    await ta.evaluate((t) => { t.scrollTop = 0; });
    await page.screenshot({ path: path.join(OUT, 'mine-hint.png') });
    await page.goto(back);
    await page.waitForSelector('.edit-area');
  });
  await test('일러스트/카드 자르기: 모서리 끌기, 비율, 원본 그대로, 취소, 다른 칸은 창 없음', async () => {
    const back = page.url();
    const H = '(여기를 지우고 이미지 삽입)';
    await page.goto(`${BASE}edit.html?w=${encodeURIComponent('자르기 예시')}`);
    await page.click('.doc-starter [data-team="시민팀"]');
    const ta = page.locator('.edit-area');
    const val = () => ta.inputValue();
    // 왼쪽 위 1/4만 빨강, 나머지는 파랑인 400x600 그림
    const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#00f'; g.fillRect(0, 0, 400, 600); g.fillStyle = '#f00'; g.fillRect(0, 0, 200, 300); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
    // 저장소에 넘어간 파일의 크기와 가운데 색을 기록
    await page.evaluate(async () => {
      const { store } = await import('./js/store.js');
      const up = store.uploadImage;
      window.__ups = [];
      store.uploadImage = async (f) => { const b = await createImageBitmap(f); const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const g = c.getContext('2d'); g.drawImage(b, 0, 0); window.__ups.push([b.width, b.height, ...g.getImageData(b.width >> 1, b.height >> 1, 1, 1).data.slice(0, 3)].join()); return up(f); };
    });
    const pick = async (text, name) => {
      await ta.evaluate((t, x) => { const at = t.value.indexOf(x) + x.indexOf('=') + 1; t.focus(); t.setSelectionRange(at, at); }, text);
      await page.setInputFiles('[data-testid=file-input]', [].concat(name).map((n) => ({ name: n, mimeType: 'image/png', buffer: png })));
    };
    const size = (s) => page.waitForFunction((s) => document.querySelector('.crop-size')?.textContent === s, s, { timeout: 3000 });
    const has = (s) => page.waitForFunction((s) => document.querySelector('.edit-area').value.includes(s), s, { timeout: 3000 });
    const drag = async (sel, fx, fy) => { // 그림 크기에 대한 비율만큼 끌기
      const p = await page.locator('.crop-pic').boundingBox();
      const b = await page.locator(sel).boundingBox();
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + p.width * fx, y + p.height * fy, { steps: 4 }); await page.mouse.up();
    };

    await pick('\n일러스트=' + H, 'a.png');
    await size('400 × 600');
    await drag('[data-corner=se]', -0.5, -0.5);
    await size('200 × 300');
    await page.screenshot({ path: path.join(OUT, 'mine-crop.png') });
    await page.click('[data-act=crop]');
    await has('\n일러스트=mock/a.png\n카드=' + H);

    // 카드는 정사각형으로 시작, 안쪽을 끌면 이동하고 그림 밖으로 나가지 않음
    await pick('\n카드=' + H, 'b.png');
    await size('400 × 400');
    await drag('.crop-box', 0, 0.9);
    await page.click('[data-act=crop]');
    await has('\n카드=mock/b.png\n');

    // 상성 등의 일러스트: 취소하면 그대로, 여러 장 중 하나를 취소하면 그 자리에 다음 그림
    await pick('\n일러스트=' + H, 'c.png');
    await size('400 × 600');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.crop-dialog', { state: 'detached' });
    assert(!(await val()).includes('mock/c.png'), 'cancelled');
    await pick('\n일러스트=' + H, ['d.png', 'e.png']);
    await size('400 × 600');
    await page.click('[data-act=cancel]');
    await size('400 × 600');
    await page.click('[data-act=original]');
    await has('\n일러스트=mock/e.png\n');
    assert(!(await val()).includes('mock/d.png'), 'second fills the same field');

    // 아이콘 칸은 창 없이 바로
    await pick('\n아이콘=' + H, 'f.png');
    await has('\n아이콘=mock/f.png\n');
    const ups = await page.evaluate(() => window.__ups.join(' '));
    assert(ups === '200,300,255,0,0 400,400,0,0,255 400,600,0,0,255 400,600,0,0,255', 'uploaded ' + ups);
    await page.goto(back);
    await page.waitForSelector('.edit-area');
  });
  await test('편집 툴바 + 미리보기 탭', async () => {
    const ta = page.locator('.edit-area');
    await ta.evaluate((t) => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); });
    await page.click('[data-tool=bold]');
    assert((await ta.inputValue()).endsWith("'''굵은 글씨'''"), 'bold inserted');
    await ta.evaluate((t) => { t.setSelectionRange(t.value.length, t.value.length); });
    await page.keyboard.type('\n== 테스트 문단 ==\n새로 추가한 문단[* 새 각주]');
    await page.click('[data-testid=preview-tab]');
    await page.waitForFunction(() => document.querySelector('.edit-preview').textContent.includes('테스트 문단'), null, { timeout: 5000 });
    await page.click('[data-tab=raw]');
    await page.screenshot({ path: path.join(OUT, 'mine-edit.png') });
  });
  await test('편집 미리보기: 틀 그림 표시 + [펼치기·접기] 동작 + 직업 목록', async () => {
    await page.click('[data-testid=preview-tab]');
    await page.waitForFunction(() => document.querySelectorAll('.edit-preview img[src="img/mafia42-logo.webp"]').length === 2, null, { timeout: 3000 });
    await page.waitForFunction(() => [...document.querySelectorAll('.edit-preview img[src="img/mafia42-logo.webp"]')].every((i) => i.classList.contains('loaded') && getComputedStyle(i).opacity === '1'), null, { timeout: 3000 });
    const op = await page.$$eval('.edit-preview img[src="img/mafia42-logo.webp"]', (e) => e.map((i) => getComputedStyle(i).opacity).join());
    assert(op === '1,1', 'logo opacity ' + op);
    await page.locator('.edit-preview .wiki-folding-title').nth(1).click();
    await page.waitForSelector('.edit-preview .job-card', { state: 'visible', timeout: 3000 });
    await page.click('[data-tab=raw]');
  });
  await test('편집기 "틀" 메뉴 → [include(…)] 삽입', async () => {
    const ta = page.locator('.edit-area');
    await ta.evaluate((t) => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); });
    await page.click('[data-testid=tpl-btn]');
    await page.waitForSelector('.tool-dd.open .tpl-menu [data-tpl]');
    await page.waitForTimeout(200);
    await page.click('.tpl-menu [data-tpl="틀:직업 정보"]');
    await page.waitForFunction(() => document.querySelector('.edit-area').value.split('[include(틀:직업 정보').length === 3, null, { timeout: 3000 });
    const v = await ta.inputValue();
    assert(v.includes('[include(틀:직업 정보\n이름=이름\n영문=Name\n팀=시민팀'), v.slice(v.lastIndexOf('[include(틀:직업 정보'), v.lastIndexOf('[include(틀:직업 정보') + 120));
    await page.click('[data-testid=preview-tab]');
    await page.waitForFunction(() => document.querySelector('.edit-preview').textContent.includes('성우정보'));
    await page.click('[data-tab=raw]');
  });
  await test('"틀" 메뉴: 문서에 나오는 순서', async () => {
    const names = await page.$$eval('.tpl-menu [data-tpl]', (e) => e.map((x) => x.dataset.tpl.replace('틀:', '')).join());
    assert(names === '관련 문서,직업 목록,직업 정보,개요,스킬,듀얼 스킬,추천 옵션,추천 조합,성능,직업별 상호작용,상성,대사', names);
  });
  await test('글자 색 버튼: 감싸기 / 색 바꾸기 / 지우기 / 여러 줄 / 틀 안', async () => {
    const ta = page.locator('.edit-area');
    const old = await ta.inputValue();
    const set = (v, sel = v) => ta.evaluate((t, [v, sel]) => { t.value = v; const at = v.indexOf(sel); t.focus(); t.setSelectionRange(at, at + sel.length); }, [v, sel]);
    const pick = async (c) => { await page.click('[data-testid=color-btn]'); await page.waitForSelector('.color-dd.open .swatch'); await page.waitForTimeout(180); await page.click(`.color-menu [data-color="${c}"]`); return ta.inputValue(); };
    const eq = (a, b) => assert(a === b, JSON.stringify(a) + ' != ' + JSON.stringify(b));
    await set('가나다 라마', '나다');
    eq(await pick('#ff0000'), '가{{{#ff0000 나다}}} 라마');
    eq(await pick('#0000ff'), '가{{{#0000ff 나다}}} 라마');
    eq(await pick(''), '가나다 라마');
    await set(' * 하나\n\n# 제목\n본문 {{{#ff0000 색}}}');
    eq(await pick('#0028e8'), ' * {{{#0028e8 하나}}}\n\n# {{{#0028e8 제목}}}\n{{{#0028e8 본문 색}}}');
    eq(await pick(''), ' * 하나\n\n# 제목\n본문 색');
    await set('[include(틀:추천 옵션\n옵션=\n1순위\n[[파일:img/a.webp]] 기밀 | 공용 강조\n)]', '[[파일:img/a.webp]] 기밀 | 공용 강조');
    assert((await pick('#ffcc00')).includes('\n[[파일:img/a.webp]] {{{#ffcc00 기밀}}} | 공용 강조\n'), await ta.inputValue());
    await set('[include(틀:직업 정보\n이름=마담\n)]', '이름=마담');
    assert((await pick('#ffcc00')).includes('\n이름={{{#ffcc00 마담}}}\n'), await ta.inputValue());
    await set('');
    eq(await pick('#ff0000'), '{{{#ff0000 색 글씨}}}');
    await page.locator('.color-menu input[type=color]').evaluate((i) => { i.value = '#123456'; i.dispatchEvent(new Event('change')); });
    eq(await ta.inputValue(), '{{{#123456 색 글씨}}}');
    await page.click('[data-testid=preview-tab]');
    await page.waitForFunction(() => { const s = document.querySelector('.edit-preview span[style]'); return s && getComputedStyle(s).color === 'rgb(18, 52, 86)'; }, null, { timeout: 3000 });
    await page.click('[data-tab=raw]');
    await page.click('[data-testid=color-btn]');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, 'mine-color.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    const box = await page.locator('.color-menu').boundingBox();
    assert(box.x >= 0 && box.x + box.width <= 390, 'mobile menu ' + JSON.stringify(box));
    await page.screenshot({ path: path.join(OUT, 'mine-color-m.png') });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.keyboard.press('Escape');
    await ta.evaluate((t, v) => { t.value = v; t.dispatchEvent(new Event('input')); }, old);
  });
  await test('링크 버튼: 주소 / 문서 / 수정 / 지우기 / 색 글자 / 틀 안', async () => {
    const ta = page.locator('.edit-area');
    const old = await ta.inputValue();
    const set = (v, sel) => ta.evaluate((t, [v, sel]) => { t.value = v; const at = v.indexOf(sel); t.focus(); t.setSelectionRange(at, at + sel.length); }, [v, sel]);
    const open = async () => { await page.click('[data-testid=link-btn]'); await page.waitForFunction(() => document.activeElement?.name === 'target'); };
    const link = async (to) => { await open(); await page.fill('.link-menu [name=target]', to); await page.keyboard.press('Enter'); return ta.inputValue(); };
    const eq = (a, b) => assert(a === b, JSON.stringify(a) + ' != ' + JSON.stringify(b));
    await set('가나다 라마', '나다');
    eq(await link('https://example.com/a?b=1&c=2,3#x'), '가[[https://example.com/a?b=1&c=2,3#x|나다]] 라마');
    eq(await link('www.example.com'), '가[[https://www.example.com|나다]] 라마');
    eq(await link('대문'), '가[[대문|나다]] 라마');
    await open();
    eq(await page.inputValue('.link-menu [name=target]'), '대문');
    await page.click('[data-unlink]');
    eq(await ta.inputValue(), '가나다 라마');
    await set('대문 가기', '대문');
    eq(await link('대문'), '[[대문]] 가기');
    await set(' * 하나', ' * 하나');
    eq(await link('대문'), ' * [[대문|하나]]');
    await set('채널', '채널');
    eq(await link('https://www.youtube.com/@abc'), '[[https://www.youtube.com/%40abc|채널]]');
    await set('가\n나', '가\n나');
    await page.click('[data-testid=link-btn]');
    assert(!(await page.$('.link-dd.open')), '여러 줄은 열리지 않아야 함');
    await set('{{{#ff0000 빨강}}}', '빨강');
    eq(await link('example.com/r'), '[[https://example.com/r|{{{#ff0000 빨강}}}]]');
    const inc = '[include(틀:추천 옵션\n옵션=\n1순위\n[[파일:img/a.webp]] 기밀 | 공용 강조\n)]\n\n[include(틀:개요\n내용=앞 설명 뒤\n)]\n\n{{{#ff0000 빨강}}}';
    await set(inc, '기밀');
    await link('https://example.com/o?a=1,2');
    for (const [w, to] of [['설명', 'https://example.com/s?a=1,2'], ['빨강', 'https://example.com/r']]) {
      await ta.evaluate((t, w) => { const at = t.value.indexOf(w); t.setSelectionRange(at, at + w.length); }, w);
      await link(to);
    }
    await page.click('[data-testid=preview-tab]');
    await page.waitForSelector('.edit-preview a[href="https://example.com/r"]', { timeout: 3000 });
    const got = await page.$$eval('.edit-preview a[href^="https://example.com"]', (e) => e.map((a) => a.textContent + '=' + a.getAttribute('href')).join(' '));
    eq(got, '기밀=https://example.com/o?a=1,2 설명=https://example.com/s?a=1,2 빨강=https://example.com/r');
    const shown = await page.locator('.edit-preview').innerText();
    assert(shown.includes('1순위') && !/공용|강조|\|/.test(shown), '옵션 표시: ' + shown);
    await page.screenshot({ path: path.join(OUT, 'mine-link-preview.png') });
    await page.click('[data-tab=raw]');
    // 원본 2.1 "듀얼 스킬" 처럼(목차와 제목에 한 번씩 나옴): 글씨 링크는 파란색에 아이콘 없음(제목에서도), 주소만 쓴 링크는 초록색 + 아이콘
    await set('[목차]\n# 듀얼 스킬\n[[https://example.com/t|글씨]] [[https://example.com/u]] [[대문|문서 글씨]]', '# 듀얼 스킬');
    eq((await link('https://example.com/h')).split('\n')[1], '# [[https://example.com/h|듀얼 스킬]]');
    await page.click('[data-testid=preview-tab]');
    await page.waitForSelector('.edit-preview a[href="https://example.com/h"]', { timeout: 3000 });
    const looks = await page.$$eval('.edit-preview a[href^="https://example.com/"], .edit-preview a[data-title="대문"]', (els) => els.map((a) => [a.textContent, getComputedStyle(a).color, getComputedStyle(a, '::before').content !== 'none'].join('/')).join(' '));
    eq(looks, '듀얼 스킬/rgb(2, 117, 216)/false 듀얼 스킬/rgb(2, 117, 216)/false 글씨/rgb(2, 117, 216)/false https://example.com/u/rgb(0, 153, 0)/true 문서 글씨/rgb(2, 117, 216)/false');
    await page.screenshot({ path: path.join(OUT, 'mine-link-color.png') });
    await page.click('[data-tab=raw]');
    await set('마피아42 공식 카페', '공식 카페');
    await open();
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, 'mine-link.png') });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const box = await page.locator('.link-menu').boundingBox();
      assert(box.x >= 0 && box.x + box.width <= width, 'mobile menu ' + width + JSON.stringify(box));
      if (width === 390) await page.screenshot({ path: path.join(OUT, 'mine-link-m.png') });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.keyboard.press('Escape');
    await ta.evaluate((t, v) => { t.value = v; t.dispatchEvent(new Event('input')); }, old);
  });
  await test('이미지 업로드 → [[파일:…]] 삽입', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    await page.setInputFiles('[data-testid=file-input]', { name: 'pic.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => document.querySelector('.edit-area').value.includes('[[파일:mock/pic.png]]'), null, { timeout: 3000 });
    await page.locator('.edit-area').evaluate((t) => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); t.setRangeText('\n아이콘=', t.value.length, t.value.length, 'end'); });
    await page.setInputFiles('[data-testid=file-input]', { name: 'pic2.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => document.querySelector('.edit-area').value.includes('아이콘=mock/pic2.png'), null, { timeout: 3000 });
    await page.locator('.edit-area').evaluate((t) => { t.value = t.value.replace('\n아이콘=mock/pic2.png', ''); t.dispatchEvent(new Event('input')); });
    // 글 칸(마피아팀=)에서는 [[파일:…]] 로 들어가야 함
    await page.locator('.edit-area').evaluate((t) => t.setRangeText('\n마피아팀=', t.value.length, t.value.length, 'end'));
    await page.setInputFiles('[data-testid=file-input]', { name: 'pic3.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => document.querySelector('.edit-area').value.includes('마피아팀=[[파일:mock/pic3.png]]'), null, { timeout: 3000 });
    await page.locator('.edit-area').evaluate((t) => { t.value = t.value.replace('\n마피아팀=[[파일:mock/pic3.png]]', ''); t.dispatchEvent(new Event('input')); });
  });
  await test('저장 → 문서에 반영, r2', async () => {
    await page.fill('input[name=summary]', '테스트 편집');
    await page.click('[data-testid=save-btn]');
    await page.waitForURL(/index\.html/);
    await ready(page);
    assert((await page.textContent('.wiki-content')).includes('새로 추가한 문단'), 'content saved');
    assert((await page.textContent('.wiki-license')).includes('r2'), 'rev 2');
  });
  await test('문단 [편집] → 해당 문단만 편집 후 저장', async () => {
    await page.click('#s-2 .wiki-edit-section a');
    await page.waitForSelector('[data-testid=save-btn]');
    const v = await page.locator('.edit-area').inputValue();
    assert(v.startsWith('# 기능') && !v.includes('# 설명'), 'section only');
    await page.locator('.edit-area').fill(v.replace('# 기능', '# 기능(수정)'));
    await page.click('[data-testid=save-btn]');
    await page.waitForURL(/index\.html/);
    await ready(page);
    const txt = await page.textContent('.wiki-content');
    assert(txt.includes('기능(수정)') && txt.includes('설명') && txt.includes('개요'), 'merged');
  });
  await test('# 대제목 / ## 소제목: 문단 번호·목차·접기·주석', async () => {
    const r = await page.evaluate(async () => {
      const { parse, sectionRange } = await import('./js/mark.js');
      const src = '[목차]\n# 개요\n본문\n## 소제목\n##주석은 안 보임\n### 세부\n#! 접힌 제목\n안쪽\n# 마지막 #\n== 옛 문법 ==';
      const box = document.createElement('div');
      box.innerHTML = parse(src, { title: 't' }).html;
      return {
        heads: [...box.querySelectorAll('.wiki-heading')].map((h) => h.tagName + ' ' + h.querySelector('.num').textContent + h.querySelector('.heading-text').textContent),
        toc: [...box.querySelectorAll('.toc-item')].map((x) => x.textContent.trim()),
        folded: box.querySelectorAll('.wiki-heading-folded').length,
        comment: box.textContent.includes('주석은'),
        sec: sectionRange(src, 2).lines.slice(sectionRange(src, 2).start, sectionRange(src, 2).end).join('|'),
      };
    });
    assert(r.heads.join(',') === 'H2 1.개요,H3 1.1.소제목,H4 1.1.1.세부,H2 2.접힌 제목,H2 3.마지막,H2 4.옛 문법', 'heads ' + r.heads.join(','));
    assert(r.toc[0].startsWith('1. 개요') && r.toc.some((x) => x.startsWith('1.1. 소제목')), 'toc ' + r.toc.join('/'));
    assert(r.folded === 1 && !r.comment, 'fold/comment');
    assert(r.sec === '## 소제목|##주석은 안 보임|### 세부', 'section ' + r.sec);
  });
  await test('역사 페이지: r3 → r1 목록 + 되돌리기 링크', async () => {
    await page.goto(`${BASE}history.html?w=${encodeURIComponent('예시 문서')}`);
    await page.waitForSelector('.history-list li .rev');
    const revs = await page.$$eval('.history-list .rev', (e) => e.map((x) => x.textContent));
    assert(revs.join() === 'r3,r2,r1', revs.join());
    assert(await page.isVisible('[data-revert="1"]'), 'revert link');
  });
  await test('로그아웃', async () => {
    await page.click('[data-testid=user-btn]');
    await page.click('[data-testid=logout]');
    await page.waitForTimeout(200);
    assert(!(await page.locator('.user-btn').evaluate((b) => b.classList.contains('logged-in'))), 'logged out');
    // RAW를 보던 중에 로그아웃하면 원본이 바로 사라짐
    await page.goto(`${BASE}login.html?redirect=${encodeURIComponent('edit.html?w=예시 문서&raw=1')}`);
    await page.fill('#email', 'viewer@wiki.test');
    await page.fill('#password', 'test1234');
    await page.click('[data-testid=login-submit]');
    await page.waitForSelector('.edit-area');
    assert((await page.inputValue('.edit-area')).length > 0, 'raw visible when logged in');
    await page.click('[data-testid=user-btn]');
    await page.click('[data-testid=logout]');
    await page.waitForSelector('[data-testid=need-login]');
    assert(!(await page.$('.edit-area')), 'raw removed after logout');
  });
  await test('편집 권한 없는 계정: 읽기 전용 + 안내', async () => {
    await page.goto(`${BASE}login.html?redirect=${encodeURIComponent('edit.html?w=예시 문서')}`);
    await page.fill('#email', 'viewer@wiki.test');
    await page.fill('#password', 'test1234');
    await page.click('[data-testid=login-submit]');
    await page.waitForURL(/edit\.html/);
    await page.waitForSelector('.edit-area');
    assert((await page.textContent('.notice.error')).includes('편집 권한이 없습니다'), 'no-permission notice');
    assert(await page.locator('.edit-area').evaluate((t) => t.readOnly), 'readonly');
  });
  await test('기본 틀 문서 보기 (저장 전에도 표시)', async () => {
    await page.goto(doc('틀:직업 정보'));
    await ready(page);
    assert((await page.textContent('.content-card')).includes('기본으로 들어 있는 틀'), 'builtin notice');
    assert((await page.textContent('.wiki-content')).includes('성우정보'), 'defaults shown');
  });
  await test('모든 문서 페이지 + 사이드바: 틀 제외 (검색에는 포함)', async () => {
    await page.goto(`${BASE}all.html`);
    await page.waitForSelector('.doc-list li');
    const items = await page.$$eval('.doc-list li', (e) => e.map((x) => x.textContent));
    assert(items.length === 7 && !items.some((t) => t.startsWith('틀:')), 'docs only ' + items.join('|'));
    const side = await page.$$eval('.side-list li', (e) => e.map((x) => x.textContent));
    assert(side.length === 7 && !side.some((t) => t.startsWith('틀:')), 'sidebar docs only ' + side.join('|'));
    // 검색 결과에는 틀도 나옴
    await page.goto(`${BASE}all.html?q=${encodeURIComponent('틀:')}`);
    await page.waitForSelector('.doc-list li');
    assert((await page.$$('.doc-list li')).length === 12, 'template search');
  });

  /* ------------------------------------------------ 모바일 */
  group = 'mobile';
  const m = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  await m.goto(doc('예시 문서'));
  await ready(m);
  await m.evaluate(() => document.fonts.ready);
  await m.waitForTimeout(400);
  await m.screenshot({ path: path.join(OUT, 'mine-mobile-top.png') });
  await m.screenshot({ path: path.join(OUT, 'mine-mobile-full.png'), fullPage: true });
  await test('모바일: 검색줄 표시, 사이드바/메뉴 글자 숨김, 가로 스크롤 없음', async () => {
    assert(await m.isVisible('.m-search'), 'mobile search');
    assert(!(await m.isVisible('.sidebar')), 'sidebar hidden');
    assert(!(await m.isVisible('.nav-link .label')), 'labels hidden');
    const sw = await m.evaluate(() => document.documentElement.scrollWidth);
    assert(sw <= 390, 'no horizontal overflow: ' + sw);
  });
  await test('네비게이션바: 1024px 미만은 단색, 이상은 그라데이션', async () => {
    const p2 = await newPage();
    await p2.goto(doc('예시 문서'));
    await ready(p2);
    for (const w of [390, 768, 1023, 1024, 1440]) {
      await p2.setViewportSize({ width: w, height: 800 });
      const bg = await p2.$eval('.nav', (e) => getComputedStyle(e).backgroundColor + '|' + getComputedStyle(e).backgroundImage);
      assert(w < 1024 ? bg === 'rgb(0, 166, 156)|none' : bg.includes('linear-gradient'), w + ' ' + bg);
    }
    await p2.context().close();
  });
  await test('모바일: 각주 탭하면 원본처럼 모달 (어두운 배경 + 닫기)', async () => {
    await m.locator('a.wiki-fn-content').nth(1).tap();
    await m.waitForSelector('.fn-modal.show', { timeout: 2000 });
    await m.waitForTimeout(300);
    const st = await m.evaluate(() => {
      const c = document.querySelector('.fn-modal-content').getBoundingClientRect();
      return { pop: !!document.querySelector('.popper'), bg: getComputedStyle(document.querySelector('.fn-modal-overlay')).backgroundColor, top: Math.round(c.top), left: Math.round(c.left), right: Math.round(innerWidth - c.right), text: document.querySelector('.fn-modal-body').textContent };
    });
    assert(!st.pop && st.bg === 'rgba(0, 0, 0, 0.5)' && st.top === 160 && st.left === 8 && st.right === 8 && st.text.startsWith('['), JSON.stringify(st));
    await m.screenshot({ path: path.join(OUT, 'mine-fn-mobile.png') });
    await m.click('.fn-modal-close');
    await m.waitForSelector('.fn-modal', { state: 'detached', timeout: 2000 });
    await m.locator('a.wiki-fn-content').nth(1).tap();
    await m.waitForSelector('.fn-modal.show');
    await m.mouse.click(20, 60); // 어두운 곳 누르면 닫힘
    await m.waitForSelector('.fn-modal', { state: 'detached', timeout: 2000 });
  });
  await test('모바일: 사용자 메뉴', async () => {
    await m.tap('[data-testid=user-btn]');
    await m.waitForTimeout(200);
    assert(await m.isVisible('[data-testid=login-link]'), 'login link visible');
  });
  const tablet = await newPage({ width: 1100, height: 900 });
  await tablet.goto(doc('예시 문서'));
  await ready(tablet);
  await test('1100px: 사이드바 340px', async () => {
    const w = await tablet.locator('.sidebar').evaluate((s) => s.getBoundingClientRect().width);
    assert(w === 340, 'sidebar ' + w);
  });

  group = PART;
  await test('콘솔/페이지 에러 없음', async () => { assert(!errors.length, errors.slice(0, 3).join(' | ')); });

  console.log(results.join('\n'));
  console.log(`\n${passed} passed, ${failed} failed. Screenshots: ${OUT}`);
  await browser.close();
  server.kill();
  process.exit(failed ? 1 : 0);
})();
