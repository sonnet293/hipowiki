// Playwright 화면 테스트 (메모리 안의 가짜 저장소 사용)
//   npm i -D playwright && npx playwright install chromium
//   node tests/e2e.js [스크린샷 폴더]
// 가짜 저장소는 window.__WIKI_MOCK__ 로 켜며(addInitScript로 주입),
// 실제 사이트에서는 이 값이 없으므로 항상 Firebase / Supabase를 씁니다.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 5599;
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
    const txt = await page.textContent('.wiki-content');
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
  await test('직업 목록: 펼치면 팀별 카드 (문서 목록에서 자동)', async () => {
    const fold = page.locator('.wiki-folding-title').nth(1);
    await fold.click();
    await page.waitForSelector('.job-team .job-card', { state: 'visible' });
    await page.waitForTimeout(400);
    const teams = await page.$$eval('.job-team', (e) => e.map((t) => t.dataset.team + ':' + [...t.querySelectorAll('.job-card-name')].map((n) => n.textContent).join('/')));
    assert(teams.join(' ') === '마피아팀:스파이²/예시 시민팀:경찰/의사', teams.join(' '));
    assert(await page.$eval('.job-team[data-team="마피아팀"] .job-card-name strong', (e) => e.textContent === '예시'), 'current doc bold');
    const st = await page.$eval('.job-team[data-team="시민팀"] .job-card-box', (e) => getComputedStyle(e).backgroundColor);
    assert(st === 'rgb(68, 84, 156)', 'citizen color ' + st);
    assert((await page.$$('.job-card-mark')).length === 2, 'classic marks');
    assert((await page.getAttribute('.job-team[data-team="시민팀"] .job-card', 'href')).includes(encodeURIComponent('경찰 예시')), 'card link');
    await page.locator('.job-list').screenshot({ path: path.join(OUT, 'mine-joblist.png') });
    await fold.click();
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
  await test('없는 문서 링크는 빨간색, 외부 링크는 초록색', async () => {
    await page.waitForTimeout(200);
    const red = await page.locator('a[data-title="없는 문서"]').evaluate((a) => getComputedStyle(a).color);
    const green = await page.locator('a.wiki-link-external').first().evaluate((a) => getComputedStyle(a).color);
    const blue = await page.locator('a[data-title="예시 게임"]').first().evaluate((a) => getComputedStyle(a).color);
    assert(red === 'rgb(255, 0, 0)', 'red ' + red);
    assert(green === 'rgb(0, 153, 0)', 'green ' + green);
    assert(blue === 'rgb(2, 117, 216)', 'blue ' + blue);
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
  await test('비로그인 편집 페이지: 읽기 전용 + 로그인 안내', async () => {
    await page.goto(doc('예시 문서'));
    await ready(page);
    await page.click('[data-testid=edit-btn]');
    await page.waitForSelector('.edit-area');
    assert(await page.isVisible('[data-testid=need-login]'), 'need-login');
    assert(await page.locator('.edit-area').evaluate((t) => t.readOnly), 'readonly');
    assert(!(await page.$('[data-testid=save-btn]')), 'no save button');
  });
  await test('네비게이션바 사용자 버튼 → 로그인 페이지', async () => {
    await page.click('[data-testid=user-btn]');
    await page.waitForTimeout(200);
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
    await page.waitForFunction(() => [...document.querySelectorAll('.edit-preview img[src="img/mafia42-logo.webp"]')].every((i) => i.classList.contains('loaded')), null, { timeout: 3000 });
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
  await test('이미지 업로드 → [[파일:…]] 삽입', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    await page.setInputFiles('[data-testid=file-input]', { name: 'pic.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => document.querySelector('.edit-area').value.includes('[[파일:mock/pic.png]]'), null, { timeout: 3000 });
    await page.locator('.edit-area').evaluate((t) => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); t.setRangeText('\n아이콘=', t.value.length, t.value.length, 'end'); });
    await page.setInputFiles('[data-testid=file-input]', { name: 'pic2.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => document.querySelector('.edit-area').value.includes('아이콘=mock/pic2.png'), null, { timeout: 3000 });
    await page.locator('.edit-area').evaluate((t) => { t.value = t.value.replace('\n아이콘=mock/pic2.png', ''); t.dispatchEvent(new Event('input')); });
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
      const { parse, sectionRange } = await import('./js/namumark.js');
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
    assert((await page.$$('.doc-list li')).length === 7, 'template search');
  });

  /* ------------------------------------------------ 모바일 */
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

  await test('콘솔/페이지 에러 없음', async () => { assert(!errors.length, errors.slice(0, 3).join(' | ')); });

  console.log(results.join('\n'));
  console.log(`\n${passed} passed, ${failed} failed. Screenshots: ${OUT}`);
  await browser.close();
  server.kill();
  process.exit(failed ? 1 : 0);
})();
