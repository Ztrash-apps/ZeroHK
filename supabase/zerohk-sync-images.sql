-- ZeroHK: almacenamiento privado de imágenes compartidas por grupo.
-- Ejecutar una sola vez en Supabase SQL Editor despues de zerohk-sync-groups.sql.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('zerohk-images','zerohk-images',false,15728640,array['image/png','image/jpeg','image/gif','image/webp','image/bmp','image/tiff','image/svg+xml','image/x-icon','image/avif','image/heic','image/heif','application/octet-stream'])
on conflict (id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "ZeroHK members read group images" on storage.objects;
create policy "ZeroHK members read group images" on storage.objects for select to authenticated
using (bucket_id='zerohk-images' and public.zerohk_is_group_member(((storage.foldername(name))[1])::uuid));

drop policy if exists "ZeroHK members upload group images" on storage.objects;
create policy "ZeroHK members upload group images" on storage.objects for insert to authenticated
with check (bucket_id='zerohk-images' and public.zerohk_is_group_member(((storage.foldername(name))[1])::uuid));

drop policy if exists "ZeroHK members update group images" on storage.objects;
create policy "ZeroHK members update group images" on storage.objects for update to authenticated
using (bucket_id='zerohk-images' and public.zerohk_is_group_member(((storage.foldername(name))[1])::uuid))
with check (bucket_id='zerohk-images' and public.zerohk_is_group_member(((storage.foldername(name))[1])::uuid));

drop policy if exists "ZeroHK members delete group images" on storage.objects;
create policy "ZeroHK members delete group images" on storage.objects for delete to authenticated
using (bucket_id='zerohk-images' and public.zerohk_is_group_member(((storage.foldername(name))[1])::uuid));
