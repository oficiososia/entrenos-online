-- ============================================================================
-- PROPUESTA — NO APLICADA (auditoría de seguridad ronda 2, 14-dic-2026, R2-M1)
--
-- La cuota de IA (`lib/ai/cuota.ts`) suma las filas propias de `ai_usage` en
-- una ventana. Hoy la política `ai_usage_owner` es `for all` y `authenticated`
-- tiene DELETE y UPDATE sobre la tabla: un entrenador con su JWT y la clave
-- anon puede `delete from ai_usage` o poner `cost_usd = 0` y la cuota vuelve a
-- cero (y su `/usage` miente). Justo el actor contra el que se puso la cuota.
--
-- Arreglo: `ai_usage` es un registro de gasto, solo se añade.
--   · `ai_usage_owner` (ALL) se cambia por dos políticas: SELECT e INSERT de
--     las filas propias (`user_id = auth.uid()`), las mismas condiciones.
--   · `revoke update, delete, truncate` a `anon` y `authenticated`: sin
--     privilegio no hay escritura aunque alguien añada otra política luego.
--     (TRUNCATE no pasa por la RLS; PostgREST no lo emite, pero no se deja.)
--
-- Quién escribe hoy (comprobado 14-dic):
--   · el código solo INSERTA: `lib/ai/usage-recorder.ts` (`.insert`, nunca
--     upsert/update/delete). Lo leen `lib/ai/cuota.ts` y `app/(app)/usage`.
--   · ninguna función de la base menciona `ai_usage` (pg_proc), y la tabla no
--     tiene triggers.
--   · `scripts/cleanup-demo-account.ts` borra filas, pero es un script local
--     con la clave de servicio: `service_role` no se toca.
--   · Borrar la cuenta sigue funcionando: la FK `user_id → auth.users` es
--     ON DELETE CASCADE y la de `conversation_id` es ON DELETE SET NULL; las
--     acciones referenciales corren como dueño de la tabla, no como el usuario.
--   · El recorder no manda `cost_usd` negativos y `decidirCuota` ignora los
--     que hubiera (0 negativos de 337 filas el 14-dic): insertar filas falsas
--     solo puede SUBIR el gasto propio, nunca bajarlo.
--
-- Comprobación previa (lo que hay ahora; debe dar la política ALL y los
-- privilegios DELETE/UPDATE de authenticated):
--   select policyname, cmd, qual, with_check from pg_policies
--    where schemaname = 'public' and tablename = 'ai_usage';
--   select grantee, privilege_type from information_schema.role_table_grants
--    where table_schema = 'public' and table_name = 'ai_usage'
--      and grantee in ('anon', 'authenticated') order by 1, 2;
--   select p.proname from pg_proc p where p.prosrc ilike '%ai_usage%';  -- 0 filas
--
-- Comprobación posterior: la primera consulta da `ai_usage_select_propio`
-- (SELECT) y `ai_usage_insert_propio` (INSERT); la segunda, solo INSERT,
-- REFERENCES, SELECT y TRIGGER para cada rol.
--
-- Deshacer: REVERTIR_NO_APLICADA_ai_usage_solo_insertar.sql
-- ============================================================================

begin;

drop policy if exists ai_usage_owner on public.ai_usage;

create policy ai_usage_select_propio on public.ai_usage
  for select
  using (user_id = (select auth.uid()));

create policy ai_usage_insert_propio on public.ai_usage
  for insert
  with check (user_id = (select auth.uid()));

revoke update, delete, truncate on public.ai_usage from anon, authenticated;

commit;
