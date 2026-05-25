-- Bucket de fotos de perfil de atletas + columna photo_path en athletes.
-- Aplicada vía MCP apply_migration.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'athlete-photos',
  'athlete-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do nothing;

drop policy if exists "athlete_photos_owner_write" on storage.objects;
create policy "athlete_photos_owner_write" on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'athlete-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "athlete_photos_owner_update" on storage.objects;
create policy "athlete_photos_owner_update" on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'athlete-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'athlete-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "athlete_photos_owner_delete" on storage.objects;
create policy "athlete_photos_owner_delete" on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'athlete-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

alter table public.athletes
  add column photo_path text;

comment on column public.athletes.photo_path is
  'Ruta dentro del bucket "athlete-photos" (<coach_id>/<athlete_id>/avatar.<ext>). NULL si no hay foto.';
