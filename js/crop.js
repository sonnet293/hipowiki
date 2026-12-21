// js/crop.js — 이미지를 올리기 전에 필요한 부분만 자르는 창

const RATIOS = [['자유', 0], ['1:1', 1], ['3:4', 3 / 4], ['4:3', 4 / 3]];
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

/** 자를 수 있는 그림인지 (움직이는 GIF/WEBP는 자르면 멈춘 그림이 되므로 제외) */
export async function canCrop(file) {
  if (!EXT[file.type]) return false;
  if (file.type !== 'image/webp') return true;
  const b = new Uint8Array(await file.slice(0, 21).arrayBuffer());
  return !(String.fromCharCode(...b.slice(12, 16)) === 'VP8X' && b[20] & 2);
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
    img.alt = '';
    img.draggable = false;
    img.src = url;
  });
}

async function cut(img, file, r) {
  const canvas = document.createElement('canvas');
  canvas.width = r.w;
  canvas.height = r.h;
  canvas.getContext('2d').drawImage(img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, file.type, 0.92));
  if (!blob) throw new Error('이미지를 자르지 못했습니다.');
  // 브라우저가 WEBP로 저장하지 못하면 PNG가 되므로 확장자를 실제 형식에 맞춤
  return new File([blob], `${file.name.replace(/\.[^.]*$/, '')}.${EXT[blob.type] || 'png'}`, { type: blob.type });
}

/** 자르기 창을 띄움 → 자른 File, 원본 그대로면 원래 File, 취소하면 null. ratio = 처음 비율 (0 = 자유) */
export async function cropImage(file, { ratio = 0 } = {}) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const W = img.naturalWidth;
    const H = img.naturalHeight;
    const min = Math.max(1, Math.min(W, H) * 0.05);
    const box = { x: 0, y: 0, w: W, h: H }; // 원본 픽셀 기준

    const dlg = document.createElement('dialog');
    dlg.className = 'crop-dialog';
    dlg.setAttribute('aria-label', '이미지 자르기');
    dlg.innerHTML = `<div class="crop-head"><strong>이미지 자르기</strong><span class="crop-size"></span></div>
      <div class="crop-stage"><div class="crop-pic"><div class="crop-box">${['nw', 'ne', 'sw', 'se'].map((c) => `<i data-corner="${c}"></i>`).join('')}</div></div></div>
      <div class="crop-ratios" role="group" aria-label="비율">${RATIOS.map(([n, r]) => `<button type="button" class="btn" data-ratio="${r}">${n}</button>`).join('')}</div>
      <div class="crop-actions"><button type="button" class="btn" data-act="cancel">취소</button><button type="button" class="btn" data-act="original">원본 그대로</button><button type="button" class="btn btn-primary" data-act="crop" autofocus>잘라서 넣기</button></div>`;
    const pic = dlg.querySelector('.crop-pic');
    const el = dlg.querySelector('.crop-box');
    pic.prepend(img);

    const pixels = () => {
      const x = Math.min(Math.round(box.x), W - 1);
      const y = Math.min(Math.round(box.y), H - 1);
      return { x, y, w: clamp(Math.round(box.w), 1, W - x), h: clamp(Math.round(box.h), 1, H - y) };
    };
    const draw = () => {
      el.style.left = `${(box.x / W) * 100}%`;
      el.style.top = `${(box.y / H) * 100}%`;
      el.style.width = `${(box.w / W) * 100}%`;
      el.style.height = `${(box.h / H) * 100}%`;
      const p = pixels();
      dlg.querySelector('.crop-size').textContent = `${p.w} × ${p.h}`;
    };
    const setRatio = (r) => {
      ratio = r;
      dlg.querySelectorAll('[data-ratio]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.ratio) === r)));
      if (r) {
        const cx = box.x + box.w / 2;
        const cy = box.y + box.h / 2;
        box.w = Math.min(W, H * r);
        box.h = box.w / r;
        box.x = clamp(cx - box.w / 2, 0, W - box.w);
        box.y = clamp(cy - box.h / 2, 0, H - box.h);
      }
      draw();
    };
    dlg.querySelectorAll('[data-ratio]').forEach((b) => (b.onclick = () => setRatio(Number(b.dataset.ratio))));

    // 상자 안쪽을 끌면 이동, 모서리를 끌면 반대쪽 모서리를 고정한 채 크기 조절
    let drag = null;
    el.onpointerdown = (e) => {
      if (drag || e.button) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, px: e.clientX, py: e.clientY, corner: e.target.dataset.corner, from: { ...box } };
    };
    el.onpointermove = (e) => {
      if (e.pointerId !== drag?.id) return;
      const scale = W / pic.getBoundingClientRect().width;
      const dx = (e.clientX - drag.px) * scale;
      const dy = (e.clientY - drag.py) * scale;
      const { from, corner } = drag;
      if (!corner) {
        box.x = clamp(from.x + dx, 0, W - box.w);
        box.y = clamp(from.y + dy, 0, H - box.h);
      } else {
        const east = corner[1] === 'e';
        const south = corner[0] === 's';
        const maxW = east ? W - from.x : from.x + from.w;
        const maxH = south ? H - from.y : from.y + from.h;
        box.w = clamp(from.w + (east ? dx : -dx), min, maxW);
        box.h = clamp(from.h + (south ? dy : -dy), min, maxH);
        if (ratio) {
          box.w = Math.min(Math.max(box.w, box.h * ratio), maxW, maxH * ratio);
          box.h = box.w / ratio;
        }
        box.x = east ? from.x : from.x + from.w - box.w;
        box.y = south ? from.y : from.y + from.h - box.h;
      }
      draw();
    };
    el.onpointerup = el.onpointercancel = (e) => { if (e.pointerId === drag?.id) drag = null; };

    document.body.append(dlg);
    setRatio(ratio);
    dlg.showModal();
    const act = await new Promise((resolve) => {
      dlg.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => resolve(b.dataset.act)));
      dlg.onclose = () => resolve('cancel'); // Esc
    });
    dlg.remove();
    if (act === 'cancel') return null;
    const p = pixels();
    return act === 'original' || (p.w === W && p.h === H) ? file : await cut(img, file, p);
  } finally {
    URL.revokeObjectURL(url);
  }
}
