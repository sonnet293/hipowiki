-- =====================================================================
-- 위키 이미지용 Supabase 설정
-- 실행 방법: Supabase 대시보드 > SQL Editor > New query 에 붙여넣고 > Run (한 번만)
--
-- 확인할 값:
--   UID         -> 편집 계정의 Firebase UID (firestore.rules 와 같은 값, 이미 넣어 둠)
--   wiki-22437  -> Firebase 프로젝트 ID (이 프로젝트 값으로 이미 맞춰 둠)
--
-- 인증 방식: Supabase에 Firebase를 외부 로그인으로 등록하면
-- (Authentication > Sign In / Providers > Third-Party Auth > Firebase),
-- supabase-js가 보낸 Firebase 토큰의 서명을 Supabase가 검증합니다.
-- Firebase 토큰에는 role 값이 없어서 요청은 anon 역할로 실행되지만,
-- 검증된 토큰 내용(sub / iss / aud)은 auth.jwt()로 읽을 수 있어서 아래 정책이 이것을 확인합니다.
-- =====================================================================

-- 1) 공개 버킷: 누구나 공개 URL로 이미지를 볼 수 있음
--    업로드는 10MB까지, PNG/JPG/GIF/WEBP만 (SVG는 스크립트를 담을 수 있어서 일부러 뺌)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wiki-images', 'wiki-images', true, 10485760,
        array['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 2) 이 요청이 우리 Firebase 프로젝트의 토큰이고, 관리자 UID인지 확인하는 함수
create or replace function public.is_wiki_admin()
returns boolean
language sql
stable
as $$
  select coalesce(
       auth.jwt() ->> 'iss' = 'https://securetoken.google.com/wiki-22437'
   and auth.jwt() ->> 'aud' = 'wiki-22437'
   and auth.jwt() ->> 'sub' = any (array[
       'UdZHgIDFFLUHE3BWJF2UaLDtYjt1',
       'KXNEKq7Nxja5eY9ytMd4l2L9sOl1',
       'rwuS3KQwZ1ZUbT1rG7ZQUHPnC9o1'
     ]),
  false);
$$;

-- 3) Storage 정책 (보기는 누구나, 올리기/수정/삭제는 관리자만)
drop policy if exists "wiki-images public read"  on storage.objects;
drop policy if exists "wiki-images admin insert" on storage.objects;
drop policy if exists "wiki-images admin update" on storage.objects;
drop policy if exists "wiki-images admin delete" on storage.objects;

create policy "wiki-images public read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'wiki-images');

create policy "wiki-images admin insert"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'wiki-images' and (select public.is_wiki_admin()));

create policy "wiki-images admin update"
  on storage.objects for update
  to anon, authenticated
  using (bucket_id = 'wiki-images' and (select public.is_wiki_admin()))
  with check (bucket_id = 'wiki-images' and (select public.is_wiki_admin()));

create policy "wiki-images admin delete"
  on storage.objects for delete
  to anon, authenticated
  using (bucket_id = 'wiki-images' and (select public.is_wiki_admin()));

-- 확인: 정책 4개가 나오면 성공
select policyname, cmd, roles from pg_policies
where schemaname = 'storage' and tablename = 'objects' and policyname like 'wiki-images%';
