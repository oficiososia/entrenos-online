-- ROLLBACK de `supabase/migrations/20260812190000_recompose_swim_warmups_from_history.sql`
--
-- Deshace SOLO la recomposición de calentamientos de natación del 2026-08-12:
-- borra las 46 piezas compuestas creadas y, por CASCADE, sus 122 series.
--
-- NO CONFUNDIR con los otros dos rollbacks de calentamientos que ya hay en
-- `scripts/`:
--   · `tmp-rollback-calentamientos-natacion-20260811.sql` deshace TODA la
--     migración origen, incluidos los 92 bloques buenos.
--   · `tmp-rollback-retiro-calentamientos-generada-20260811.sql` deshace la
--     retirada de las 3 piezas GENERADA.
--
-- SEGURO POR CONSTRUCCIÓN:
--   · Los ids van LISTADOS UNO A UNO (deterministas, sha256 de la forma): este
--     script no puede tocar ninguna pieza que no creara esa migración.
--   · `session_segments.session_id` es ON DELETE CASCADE → las series se van solas.
--   · `workout_blocks.default_warmup_session_id` y las columnas de override de
--     `workout_assignments` son ON DELETE SET NULL → ningún huérfano silencioso.
--     Aun así, el bloque de arriba AVISA si alguien ya enganchó una.
--
--   psql "$DATABASE_URL" -f scripts/tmp-rollback-recomposicion-calentamientos-20260812.sql

begin;

create temporary table _recompuestas_20260812 (id uuid primary key);
insert into _recompuestas_20260812 (id) values
  ('16cf0f50-d48d-40da-b4c4-3329a458b602'),
  ('510bd620-9f74-40e6-b9c7-7a07ccec02a6'),
  ('3c9484e9-d0eb-4525-8799-2846f3142f86'),
  ('fefddece-7ecc-471a-af04-1990e493a0df'),
  ('8f6bddf6-da0f-4555-b0e6-70d80ca86df6'),
  ('f51e191c-9f29-4039-9196-580a1f4a05dc'),
  ('e6d67304-52c9-4cb7-add0-87c57185e7d1'),
  ('85b33fff-591c-4bd9-a80a-17b6804fb5c7'),
  ('353e24d3-5235-49a7-b868-20a79ec2dd13'),
  ('db03cbc9-90b1-442b-9a00-8e7a100f8d9a'),
  ('1299a8db-c260-4227-a3bd-75c0350b8834'),
  ('f541ed9f-8cb8-4a56-8feb-8f71e18ef08c'),
  ('106a8647-a283-4701-ac99-4d67e86e9715'),
  ('50759224-e5a5-43a0-a93b-93f6b61f740f'),
  ('58a31540-f451-4ee9-b931-737ee576b4c4'),
  ('a991e36e-9ee1-4ee7-885d-d7c47d06c14b'),
  ('cd3cb603-51c2-43a6-81f7-755f8056e4d6'),
  ('72986118-7e00-4499-b45c-972f6cce9979'),
  ('a351b67b-19de-4b9f-a5ce-5deb6010e771'),
  ('f35a7e37-df88-45ca-a32d-f6e0b64c550e'),
  ('744f7c86-b3c0-4a26-b6da-b1b1617cc507'),
  ('77010353-5702-4b6f-8ff5-5e0ccdb843f9'),
  ('5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96'),
  ('5f706fe1-d912-42f4-819c-7c81ad3f36ea'),
  ('8bbe522b-185e-4d31-b3d2-4f6184b38f2e'),
  ('dace5969-f900-4f2d-8d57-d2bbec9de048'),
  ('7e37e6fd-58ed-4339-865a-8fbd44d998a5'),
  ('9804e48d-9e1f-48fb-b6f5-035c4c0be9b9'),
  ('7c4996d1-4ba6-414e-bf5a-0a49e4b83cda'),
  ('0aa757ee-1b2d-4685-a4fa-56d76e25df4a'),
  ('56463fb7-1f31-446b-a86f-5901dd737a68'),
  ('ea92e7f3-1bee-42cb-98e0-a41f9fa2893d'),
  ('dcdbd370-e782-44ce-a5d0-51a59fc1ddb4'),
  ('6fc55761-ae14-4aa7-98de-fef6eea710a8'),
  ('1186a868-9492-4254-ba56-83565ce92f89'),
  ('04146afc-8ad0-43ea-b034-f63f1ddb7517'),
  ('f5bf7829-8e4c-4d5f-9c4b-0a455a8e7fc2'),
  ('e6943e12-84d3-4a7e-83b2-778518d8d1c2'),
  ('fb186e69-4894-4e8b-a9d7-477bd9b3b2b6'),
  ('8c58f45d-236c-4385-b658-14f5d18ff871'),
  ('5ac841a0-6489-415d-896e-67be07dc766e'),
  ('048d1b49-39da-49a5-b324-c641104cc271'),
  ('27378e04-8a69-4637-bb0f-7b9a91d8e5c2'),
  ('9b27f472-3104-4bc1-80ea-a8d2833848af'),
  ('51a70a5d-91d2-4502-b0d3-c6f469e0a444'),
  ('ddf8435b-29d3-4fc3-9ef3-5a116f63f8fe');

-- Aviso (no bloqueante): ¿alguien enganchó ya una de estas piezas?
do $$
declare
  n_bloques int;
  n_overrides int;
begin
  select count(*) into n_bloques from public.workout_blocks wb
    where wb.default_warmup_session_id in (select id from _recompuestas_20260812)
       or wb.default_cooldown_session_id in (select id from _recompuestas_20260812);
  select count(*) into n_overrides from public.workout_assignments wa
    where wa.override_warmup_session_id in (select id from _recompuestas_20260812)
       or wa.override_cooldown_session_id in (select id from _recompuestas_20260812)
       or wa.session_id in (select id from _recompuestas_20260812);
  raise notice 'Bloques que apuntan a estas piezas: % (quedarán a NULL). Asignaciones: %.',
    n_bloques, n_overrides;
end $$;

delete from public.workout_session_tags
  where session_id in (select id from _recompuestas_20260812);

delete from public.workout_sessions
  where id in (select id from _recompuestas_20260812);

-- Verificación: no puede quedar ninguna.
do $$
declare n int;
begin
  select count(*) into n from public.workout_sessions
    where notes like '%[recompuesto-historico-20260812]%';
  if n <> 0 then
    raise exception 'Quedan % piezas recompuestas sin borrar', n;
  end if;
end $$;

commit;
