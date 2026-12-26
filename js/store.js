// js/store.js — 데이터 읽기/쓰기를 한곳에 모은 파일
//   문서   : Firestore  docs/{id}  +  docs/{id}/revisions/{판번호}
//   이미지 : Supabase Storage 버킷 (config.SUPABASE_BUCKET)
//   로그인 : Firebase Auth (이메일/비밀번호, 지정한 계정만)
//
// window.__WIKI_MOCK__ 가 있으면(Playwright 테스트에서만 넣음) 메모리 안의 가짜 저장소를 씁니다.
// 실제 계정 없이 화면을 테스트하기 위한 것이고, 실제 사이트에서는 쓰이지 않습니다.
import { ADMIN_UIDS, SUPABASE_BUCKET } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const mock = typeof window !== 'undefined' && window.__WIKI_MOCK__;

/** 제목 → Firestore 문서 ID ('/'와 '.'은 ID에 그대로 못 써서 인코딩) */
export const docId = (title) => encodeURIComponent(title).replace(/\./g, '%2E');

export const isAdmin = (user) => !!user && ADMIN_UIDS.includes(user.uid);

let firebaseP;
function fb() {
  firebaseP ??= Promise.all([
    import('./firebase.js'),
    import(FB + 'firebase-auth.js'),
    import(FB + 'firebase-firestore.js'),
  ]).then(([base, A, F]) => ({ ...base, A, F }));
  return firebaseP;
}

const toDate = (v) => (v?.toDate ? v.toDate() : v ? new Date(v) : null);
const norm = (d) => (d ? { ...d, updatedAt: toDate(d.updatedAt) } : null);

/* ======================================================= 실제 저장소 (Firebase / Supabase) */
const real = {
  async onAuth(cb) {
    const { auth, A } = await fb();
    return A.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, email: u.email } : null));
  },
  async login(email, password, remember) {
    const { auth, A } = await fb();
    await A.setPersistence(auth, remember ? A.browserLocalPersistence : A.browserSessionPersistence);
    const cred = await A.signInWithEmailAndPassword(auth, email, password);
    return { uid: cred.user.uid, email: cred.user.email };
  },
  async logout() {
    const { auth, A } = await fb();
    await A.signOut(auth);
  },
  async getDoc(title) {
    const { db, F } = await fb();
    const snap = await F.getDoc(F.doc(db, 'docs', docId(title)));
    return snap.exists() ? norm(snap.data()) : null;
  },
  async getRevision(title, rev) {
    const { db, F } = await fb();
    const snap = await F.getDoc(F.doc(db, 'docs', docId(title), 'revisions', String(rev)));
    return snap.exists() ? norm(snap.data()) : null;
  },
  async listRevisions(title) {
    const { db, F } = await fb();
    const q = F.query(F.collection(db, 'docs', docId(title), 'revisions'), F.orderBy('rev', 'desc'), F.limit(100));
    return (await F.getDocs(q)).docs.map((d) => norm(d.data()));
  },
  // 모든 문서 (제목, 수정 시각, 길이, 내용). 내용은 직업 목록 틀에서 씀
  async listDocs() {
    const { db, F } = await fb();
    const snap = await F.getDocs(F.collection(db, 'docs'));
    return snap.docs.filter((d) => !d.data().deleted).map((d) => ({ title: d.data().title, rev: d.data().rev, updatedAt: toDate(d.data().updatedAt), length: d.data().length || 0, content: d.data().content || '' }));
  },
  async saveDoc(title, content, summary, baseRev, deleted = false) {
    const { db, F, auth } = await fb();
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('로그인이 필요합니다.');
    const ref = F.doc(db, 'docs', docId(title));
    return F.runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.exists() ? snap.data().rev : 0;
      if (cur !== baseRev) throw Object.assign(new Error('편집 도중에 다른 사람이 먼저 문서를 수정했습니다.'), { code: 'conflict' });
      const rev = cur + 1;
      const data = {
        title, content, rev, summary: summary || '', deleted,
        length: content.length, updatedBy: uid, updatedAt: F.serverTimestamp(),
      };
      tx.set(ref, data);
      tx.set(F.doc(db, 'docs', docId(title), 'revisions', String(rev)), data);
      return rev;
    });
  },
  async deleteDoc(title, baseRev) {
    return real.saveDoc(title, '', '문서 삭제', baseRev, true);
  },
  async uploadImage(file) {
    const { supabase } = await import('./supabase.js');
    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    const path = `uploads/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase.storage.from(SUPABASE_BUCKET).upload(path, file, {
      contentType: file.type || undefined, cacheControl: '31536000', upsert: false,
    });
    if (error) throw new Error('이미지 업로드 실패: ' + error.message);
    return path;
  },
};

/* ======================================================= 테스트용 가짜 저장소 */
function mockBackend(cfg) {
  const KEY = '__wiki_mock_db__';
  const seed = () => ({ docs: cfg.docs || {}, revs: Object.fromEntries(Object.entries(cfg.docs || {}).map(([k, d]) => [k, [d]])) });
  const load = () => JSON.parse(sessionStorage.getItem(KEY) || 'null') || seed();
  const save = (s) => sessionStorage.setItem(KEY, JSON.stringify(s));
  const listeners = new Set();
  const getUser = () => JSON.parse(sessionStorage.getItem('__wiki_mock_user__') || 'null');
  const setUser = (u) => { sessionStorage.setItem('__wiki_mock_user__', JSON.stringify(u)); listeners.forEach((l) => l(u)); };
  const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
  return {
    async onAuth(cb) { listeners.add(cb); setTimeout(() => cb(getUser()), 0); return () => listeners.delete(cb); },
    async login(email, password) {
      await wait(200);
      const acc = (cfg.accounts || []).find((a) => a.email === email && a.password === password);
      if (!acc) throw Object.assign(new Error('auth/invalid-credential'), { code: 'auth/invalid-credential' });
      setUser({ uid: acc.uid, email: acc.email });
      return getUser();
    },
    async logout() { setUser(null); },
    async getDoc(title) { await wait(); return norm(load().docs[title] || null); },
    async getRevision(title, rev) { return norm((load().revs[title] || [])[rev - 1] || null); },
    async listRevisions(title) { return (load().revs[title] || []).slice().reverse().map(norm); },
    async listDocs() { return Object.values(load().docs).filter((d) => !d.deleted).map((d) => ({ title: d.title, rev: d.rev, updatedAt: toDate(d.updatedAt), length: d.content.length, content: d.content })); },
    async saveDoc(title, content, summary, baseRev, deleted = false) {
      const u = getUser();
      if (!isAdmin(u)) throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
      const s = load();
      const cur = s.docs[title]?.rev || 0;
      if (cur !== baseRev) throw Object.assign(new Error('편집 도중에 다른 사람이 먼저 문서를 수정했습니다.'), { code: 'conflict' });
      const d = { title, content, rev: cur + 1, summary, deleted, length: content.length, updatedBy: u.uid, updatedAt: new Date().toISOString() };
      s.docs[title] = d; (s.revs[title] ||= []).push(d); save(s);
      return d.rev;
    },
    async deleteDoc(title, baseRev) { return this.saveDoc(title, '', '문서 삭제', baseRev, true); },
    async uploadImage(file) { await wait(300); return 'mock/' + file.name; },
  };
}

export const store = mock ? mockBackend(mock) : real;

/** Firebase 오류를 읽기 쉬운 한국어 메시지로 */
export function errorMessage(e) {
  const c = e?.code || '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return '이메일 또는 비밀번호가 올바르지 않습니다.';
  if (/too-many-requests/.test(c)) return '시도 횟수가 너무 많습니다. 잠시 후 다시 시도해 주세요.';
  if (/network-request-failed|unavailable/.test(c)) return '네트워크 연결을 확인해 주세요.';
  if (/permission-denied/.test(c)) return '권한이 부족합니다. (Firestore 규칙의 관리자 UID를 확인하세요)';
  return e?.message || String(e);
}
