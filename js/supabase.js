// js/supabase.js — Supabase 클라이언트 (이미지 저장에만 사용)
// Supabase에 Firebase를 외부 로그인(Third-Party Auth)으로 등록해 두었기 때문에,
// 업로드할 때마다 Firebase 로그인 토큰이 함께 전송되고 supabase/setup.sql 의 정책이 이를 검사합니다.
// URL과 키는 js/config.js 에 있습니다.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { auth } from './firebase.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  accessToken: async () => (await auth.currentUser?.getIdToken(false)) ?? null,
});
