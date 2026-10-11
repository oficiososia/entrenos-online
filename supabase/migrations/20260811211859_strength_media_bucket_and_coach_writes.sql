-- Gimnasio: bucket de media para el catálogo de fuerza + quién puede escribir
-- en `strength_exercises` (catálogo GLOBAL, sin coach_id — no hay carpeta de
-- "propietario" a la que acotar como en athlete-photos).
--
-- CONTEXTO (decisión del entrenador, 2026-08-11): quiere poder ver, editar y
-- subir foto/vídeo de los 39 ejercicios él mismo desde Biblioteca > Gimnasio.
-- Hoy `strength_exercises` solo tiene SELECT para authenticated
-- (`strength_exercises_read_authenticated`, 20260807100000) — CERO policy de
-- escritura, ni siquiera para el coach: el catálogo solo lo escribía el seed,
-- por migración/script con service-role.
--
-- DECISIÓN DE PRODUCTO (conservadora, documentada porque el ownership de
-- athlete-photos — `(storage.foldername(name))[1] = auth.uid()::text`, ver
-- 20260525200000_athlete_photos_bucket.sql — NO traslada 1:1 a un catálogo sin
-- fila-por-coach):
--   · El catálogo es compartido por TODOS los coaches (no hay coach_id en la
--     tabla ni tiene sentido añadirlo: es UNA doctrina, no una por coach).
--   · Se acota por ROL, no por fila: cualquier profiles.role IN ('coach',
--     'admin') puede escribir — el MISMO predicado que ya usan
--     workouts/workout_blocks (20260603130000_catalog_rls_coach_only_writes)
--     y knowledge/metodologías (20260723170309_knowledge_methodology_coach_writes_rls),
--     vía el helper `fn_is_coach_or_admin()` que esa migración ya creó. Se
--     reutiliza tal cual: no se reinventa el EXISTS inline contra profiles.
--   · Elegido sobre la alternativa abierta ("to authenticated" sin rol): un
--     futuro usuario autenticado no-coach (p.ej. un atleta, si algún día
--     comparte proyecto Supabase) no debe poder tocar la doctrina compartida.
--   · Si en el futuro hay MÁS DE UN coach, este diseño los deja a TODOS
--     escribir el MISMO catálogo compartido (como una wiki de staff) — no hay
--     aislamiento por coach. Aislar de verdad exigiría coach_id + una tabla de
--     overrides por coach: decisión de producto mayor, fuera de esta migración
--     — se enuncia aquí para que quede escrita, no decidida en silencio.
--   · Solo UPDATE, ni INSERT ni DELETE: los 39 ejercicios son una lista
--     cerrada (alta/baja sigue siendo cosa de script/migración), mismo
--     criterio que training_methodologies_update_coach (20260723170309).
--   · GRANT a nivel de COLUMNA, no de tabla: el coach puede escribir
--     name/note/regimen/media_url, NUNCA code/pattern/equipment/phases/
--     priority — esos son la clasificación doctrinal del catálogo
--     (docs/metodologias/fuerza-resistencia.md vía lib/strength/catalog.ts),
--     no metadata de ficha. Defensa en profundidad además del scope de la UI:
--     aunque un bug de la pantalla mande más campos, Postgres los rechaza con
--     "permission denied for column X" antes de que la RLS entre en juego.
--   · AVISO (no arreglado aquí, solo dejado escrito): el propio seed
--     (20260807100000_strength_exercise_catalog.sql) hace
--     `on conflict (code) do update set name=…, note=…, regimen=…`. Si esa
--     migración se reaplica alguna vez (p. ej. al añadir un ejercicio 40), un
--     name/note/regimen editado desde esta pantalla se PISA con el valor de
--     lib/strength/catalog.ts. `media_url` no está en esa lista de conflicto,
--     así que la foto/vídeo sobrevive; el texto editado no. No es una
--     regresión de este cambio — ya era así — pero ahora hay algo que perder.
--
-- BUCKET `strength-media`: mismo nombre que ya asume
-- `scripts/seed-strength-media.ts` (archivo 2026-10-11-scripts-versionados) (fotos de archivo público-dominio). Acepta
-- TAMBIÉN vídeo (el camino final: vídeo propio grabado por el entrenador).
-- Público (igual que athlete-photos: el atleta debe poder verlo sin sesión de
-- Storage) y con límite de tamaño más alto que athlete-photos (5 MB) porque un
-- vídeo pesa mucho más que una foto — 100 MB de techo de BUCKET; la server
-- action aplica un límite más estricto por tipo (5 MB foto / 80 MB vídeo).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'strength-media',
  'strength-media',
  true,
  104857600, -- 100 MB techo de bucket (defensa en profundidad; el límite real por tipo lo aplica la server action)
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/avif',
    'video/mp4', 'video/webm', 'video/quicktime'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ── storage.objects: coach/admin puede insert/update/delete SOLO en este bucket ──
-- Sin scoping por carpeta (auth.uid()): el catálogo es global, no hay
-- "propietario" de la foto/vídeo de un ejercicio.
drop policy if exists "strength_media_coach_insert" on storage.objects;
create policy "strength_media_coach_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'strength-media'
    and public.fn_is_coach_or_admin()
  );

drop policy if exists "strength_media_coach_update" on storage.objects;
create policy "strength_media_coach_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'strength-media'
    and public.fn_is_coach_or_admin()
  )
  with check (
    bucket_id = 'strength-media'
    and public.fn_is_coach_or_admin()
  );

drop policy if exists "strength_media_coach_delete" on storage.objects;
create policy "strength_media_coach_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'strength-media'
    and public.fn_is_coach_or_admin()
  );

comment on policy "strength_media_coach_insert" on storage.objects is
  'Coach/admin sube foto/vídeo al catálogo compartido de ejercicios desde Biblioteca > Gimnasio. Sin scoping de carpeta (auth.uid()): a diferencia de athlete-photos, strength-media no tiene un "dueño" por fila — es doctrina compartida. Ver cabecera de 20260811200000_strength_media_bucket_and_coach_writes.sql para la decisión completa.';

-- ── strength_exercises: UPDATE acotado a coach/admin, y a columnas de ficha ──
drop policy if exists "strength_exercises_update_coach" on public.strength_exercises;
create policy "strength_exercises_update_coach"
  on public.strength_exercises
  for update
  to authenticated
  using (public.fn_is_coach_or_admin())
  with check (public.fn_is_coach_or_admin());

comment on policy "strength_exercises_update_coach" on public.strength_exercises is
  'Coach/admin edita nombre, nota, regimen y media_url de un ejercicio EXISTENTE desde Biblioteca > Gimnasio. Solo UPDATE (mismo criterio que training_methodologies_update_coach, 20260723170309): alta/baja de ejercicios sigue siendo cosa de script/migración, no de esta pantalla. El scope real de columnas lo impone el GRANT de abajo, no esta policy (RLS es por fila, no por columna).';

-- GRANT de columna: aunque la policy deje pasar la fila, sin este GRANT
-- Postgres rechaza el UPDATE de columnas no concedidas con "permission denied
-- for column X" — así el catálogo doctrinal (code/pattern/equipment/phases/
-- priority) queda protegido aunque un bug de la UI intente mandar más campos
-- de los debidos. `revoke` primero por si algún GRANT ancho ya existiera.
revoke update on public.strength_exercises from authenticated;
grant update (name, note, regimen, media_url, updated_at) on public.strength_exercises to authenticated;
