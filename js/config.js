// js/config.js — 사이트 설정. 이 값들만 바꾸면 됩니다.

export const SITE_NAME = '위키';
export const FRONT_PAGE = '대문';

// 문서를 편집할 수 있는 Firebase Auth UID 목록
// Firebase 콘솔 > Authentication > Users 의 "사용자 UID" 값을 복사해 넣으세요.
// firestore.rules, supabase/setup.sql 의 UID와 똑같이 맞춰야 합니다.
export const ADMIN_UIDS = [
  'UdZHgIDFFLUHE3BWJF2UaLDtYjt1',
  'KXNEKq7Nxja5eY9ytMd4l2L9sOl1',
  'rwuS3KQwZ1ZUbT1rG7ZQUHPnC9o1',
];

// 이미지를 저장할 Supabase Storage 버킷 이름 (supabase/setup.sql 참고)
export const SUPABASE_BUCKET = 'wiki-images';

// Supabase 대시보드 > Project Settings > API (또는 상단 "Connect" 버튼)
export const SUPABASE_URL = 'https://ceytzzlynlbiavuaxkcq.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_qzdwVNuvpn43yU37yu7ePw_aJ93OpGR';

// 업로드한 이미지 경로의 공개 URL을 만듭니다. 예: "uploads/1734000000-ab12cd.png"
export const fileUrl = (path) =>
  `${SUPABASE_URL}/storage/v1/object/public/${SUPABASE_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
