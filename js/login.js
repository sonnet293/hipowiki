// js/login.js — 로그인 페이지. 계정은 Firebase 콘솔에서 직접 만들고 회원가입은 없습니다.
// config.js / 규칙에 등록된 UID만 편집할 수 있습니다.
import { SITE_NAME } from './config.js';
import { store, isAdmin, errorMessage } from './store.js';
import { mountLayout, qs, toast, authReady } from './layout.js';
import { esc } from './namumark.js';

mountLayout({ sidebar: false });
document.title = `로그인 - ${SITE_NAME}`;

const main = document.querySelector('.content-card');
// 로그인 후 돌아갈 주소는 이 사이트 안의 페이지만 허용 (외부 주소로 튕기기 방지)
const raw = qs('redirect') || 'index.html';
const redirect = /^[a-z]+\.html(\?.*)?$/i.test(raw) ? raw : 'index.html';

main.innerHTML = `<div class="login-wrap">
  <h1>로그인</h1>
  <form novalidate data-testid="login-form">
    <div class="form-group"><label for="email">이메일</label>
      <input class="form-control" id="email" name="email" type="email" autocomplete="username" required></div>
    <div class="form-group"><label for="password">비밀번호</label>
      <input class="form-control" id="password" name="password" type="password" autocomplete="current-password" required></div>
    <div class="form-group"><label class="form-check"><input type="checkbox" name="remember" checked> 자동 로그인</label></div>
    <div class="form-error" role="alert"></div>
    <button class="btn btn-primary" type="submit" data-testid="login-submit">로그인</button>
  </form>
  <p class="muted" style="margin-top:24px;font-size:14.4px">회원가입은 지원하지 않습니다. 관리자가 지정한 계정으로만 로그인할 수 있습니다.</p>
</div>`;

const form = main.querySelector('form');
const err = main.querySelector('.form-error');
const btn = form.querySelector('button[type=submit]');

authReady().then((u) => {
  if (u) err.innerHTML = `<span class="muted">이미 ${esc(u.email || '')} 계정으로 로그인되어 있습니다.</span>`;
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  err.textContent = '';
  const email = form.email.value.trim();
  const password = form.password.value;
  if (!email || !password) {
    err.textContent = '이메일과 비밀번호를 입력하세요.';
    form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
    return;
  }
  btn.disabled = true;
  btn.textContent = '로그인 중…';
  try {
    const user = await store.login(email, password, form.remember.checked);
    toast(isAdmin(user) ? '로그인했습니다. 이제 문서를 편집할 수 있습니다.' : '로그인했지만 이 계정에는 편집 권한이 없습니다.');
    setTimeout(() => (location.href = redirect), 600);
  } catch (ex) {
    err.textContent = errorMessage(ex);
    form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
    btn.disabled = false;
    btn.textContent = '로그인';
  }
});
