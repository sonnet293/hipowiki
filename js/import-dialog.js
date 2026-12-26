// js/import-dialog.js — 편집 화면의 "나무위키에서 가져오기" 창
//   파일 고르기 → 변환 결과 확인 → 그림 올리기 → 편집창에 넣을 글을 돌려줌 (취소하면 null)
import { store, errorMessage } from './store.js';
import { esc } from './mark.js';
import { allDocs } from './layout.js';
import { contentFetcher, expandIncludes } from './templates.js';
import { readSaved, convert, fillImages, findMissing, uploadable } from './import.js';

const MAX = 10 * 1024 * 1024; // 저장소의 파일 크기 제한
const uploaded = new Map(); // 그림 이름 → 올린 경로 (다시 가져올 때 또 올리지 않음)

const listHtml = (items, cls = '') => (items.length ? `<ul${cls ? ` class="${cls}"` : ''}>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '');

export function importNamu({ hasText = false } = {}) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'import-dialog';
    dlg.innerHTML = `<h2>나무위키에서 가져오기</h2>
      <ol>
        <li>Chrome에서 나무위키 문서를 열고, 접힌 부분을 펼친 뒤 끝까지 스크롤합니다.</li>
        <li><b>Ctrl+S</b> → 파일 형식 <b>웹페이지, 단일 파일(.mhtml)</b> 로 저장합니다.</li>
        <li>저장한 파일을 아래에서 고릅니다.</li>
      </ol>
      <label>저장한 파일 <small>.mhtml 또는 .html</small>
        <input type="file" accept=".mhtml,.mht,.html,.htm" data-testid="import-file"></label>
      <label data-folder hidden>그림 폴더 <small>.html 로 저장했으면 함께 생긴 “…_files” 폴더도 골라 주세요.</small>
        <input type="file" webkitdirectory data-testid="import-folder"></label>
      <div class="import-status" role="status"></div>
      <progress hidden></progress>
      <div class="import-actions"><button type="button" class="btn" data-cancel>취소</button>
        <button type="button" class="btn btn-primary" data-go disabled data-testid="import-go">가져오기</button></div>`;
    document.body.append(dlg);
    const $ = (s) => dlg.querySelector(s);
    const [file, folder, status, bar, go] = ['[data-testid=import-file]', '[data-testid=import-folder]', '.import-status', 'progress', '[data-go]'].map($);
    let saved = null;
    let result = null;
    let turn = 0; // 파일을 다시 고르면 앞의 작업 결과는 버림
    let closed = false;
    const close = (value) => { if (closed) return; closed = true; dlg.close(); dlg.remove(); resolve(value); };
    $('[data-cancel]').onclick = () => close(null);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(null); });

    const noFile = () => result.images.filter((i) => !saved.files.has(i.name) && !result.localPath.has(i.name) && !uploaded.has(i.name));

    async function read() {
      const my = ++turn;
      result = null;
      go.disabled = true;
      const main = file.files[0];
      $('[data-folder]').hidden = !main || !/\.html?$/i.test(main.name);
      if (!main) { status.textContent = ''; return; }
      status.textContent = '문서를 읽는 중…';
      await new Promise((r) => setTimeout(r, 30)); // 안내가 먼저 보이게
      try {
        const files = $('[data-folder]').hidden ? [main] : [main, ...folder.files];
        const s = await readSaved(files);
        const r = convert(s, { titles: (await allDocs()).map((d) => d.title) });
        const missing = findMissing(await expandIncludes(r.text, contentFetcher(store)), r.sourceTexts);
        if (my !== turn) return;
        saved = s;
        result = r;
        const lost = noFile();
        status.innerHTML = `<b>${esc(r.title)}</b> 문서를 읽었습니다. 글 ${r.sourceTexts.length}조각, 그림 ${r.images.length}개`
          + (missing.length ? `<div class="bad">옮기지 못한 글 ${missing.length}조각이 있습니다.</div>${listHtml(missing.slice(0, 5).map((t) => t.slice(0, 80)), 'bad')}` : ' · 빠진 글 없음')
          + (lost.length ? `<div class="bad">파일에 없는 그림이 ${lost.length}개 있습니다. ${/\.html?$/i.test(main.name) ? '그림 폴더를 골라 주세요.' : '문서를 끝까지 스크롤한 뒤 다시 저장해 주세요.'} 그대로 가져오면 그 그림은 보이지 않을 수 있습니다.</div>` : '')
          + listHtml(r.notes);
        go.disabled = false;
      } catch (e) {
        if (my === turn) status.innerHTML = `<span class="bad">${esc(errorMessage(e))}</span>`;
      }
    }
    file.onchange = read;
    folder.onchange = read;

    go.onclick = async () => {
      if (hasText && !confirm('지금 편집창에 있는 내용을 지우고 가져온 문서로 바꿀까요?')) return;
      go.disabled = file.disabled = folder.disabled = true;
      const paths = new Map();
      const failed = [];
      const todo = [];
      for (const i of result.images) {
        const have = result.localPath.get(i.name) || uploaded.get(i.name);
        if (have) paths.set(i.name, have);
        else if (saved.files.has(i.name)) todo.push(i);
        else paths.set(i.name, i.url);
      }
      const total = todo.length;
      let done = 0;
      bar.hidden = false;
      bar.max = total || 1;
      const show = () => { bar.value = done; status.textContent = `그림을 올리는 중… ${done} / ${total}`; };
      show();
      // 한꺼번에 네 개씩
      await Promise.all([0, 1, 2, 3].map(async () => {
        for (let i; !closed && (i = todo.shift());) {
          try {
            const f = await uploadable(saved.files.get(i.name), i.name, i.width);
            if (f.size > MAX) throw new Error('10MB를 넘는 그림입니다.');
            const path = await store.uploadImage(f);
            uploaded.set(i.name, path);
            paths.set(i.name, path);
          } catch (e) {
            failed.push(errorMessage(e));
            paths.set(i.name, i.url);
          }
          done++;
          show();
        }
      }));
      if (closed) return;
      const text = fillImages(result.text, paths);
      if (!failed.length) return close(text);
      // 올리지 못한 그림이 있으면 알리고, 다시 하거나 그대로 넣을 수 있게 함
      bar.hidden = true;
      status.innerHTML = `<span class="bad">그림 ${failed.length}개를 올리지 못했습니다.</span>${listHtml([...new Set(failed)].slice(0, 3), 'bad')}`;
      go.textContent = '실패한 그림 다시 올리기';
      go.disabled = false;
      hasText = false;
      $('[data-keep]')?.remove();
      go.insertAdjacentHTML('beforebegin', '<button type="button" class="btn" data-keep>그림 없이 넣기</button>');
      $('[data-keep]').onclick = () => close(text);
    };
    dlg.showModal();
  });
}
