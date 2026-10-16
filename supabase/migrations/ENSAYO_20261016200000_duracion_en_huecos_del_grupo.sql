-- =============================================================================
-- ENSAYO de 20261016200000_duracion_en_huecos_del_grupo.sql — NO deja nada escrito
-- =============================================================================
--
-- Pégalo ENTERO en el editor SQL de Supabase y ejecútalo. Va todo dentro de un
-- bloque DO que TERMINA EN ERROR a propósito: el error deshace la migración y
-- la prueba. El mensaje del error ES el resultado. Debe decir exactamente:
--
--   ENSAYO (nada se ha guardado): columna=1 check=1 filas_con_duracion=0 politicas_iguales=1 idempotente=1
--
-- (columna: existe `duracion_pedida_s`; check: su CHECK (> 0) está;
-- filas_con_duracion: ningún hueco que ya había tiene duración (no toca filas);
-- politicas_iguales: las políticas de `group_plan_slots` son las mismas que
-- antes (1 = sí); idempotente: aplicarla otra vez no añade otro CHECK.)
-- Si dice otra cosa, NO apliques la migración y avísame.
--
-- El bloque entre $mig$ es COPIA LITERAL del cuerpo de la migración (lo
-- comprueba lib/grupos/duracion-en-huecos.test.ts, que además ejecuta este
-- ensayo sobre un Postgres en memoria).
-- =============================================================================

do $ensayo$
declare
  v_politicas_antes text;
  v_politicas_despues text;
  v_columna int;
  v_check int;
  v_con_duracion int;
  v_check_otra_vez int;
begin
  select coalesce(string_agg(policyname || ':' || coalesce(qual, '') || ':' || coalesce(with_check, ''), '|' order by policyname), '')
    into v_politicas_antes
  from pg_policies where schemaname = 'public' and tablename = 'group_plan_slots';

  execute $mig$
alter table public.group_plan_slots
  add column if not exists duracion_pedida_s integer
  check (duracion_pedida_s is null or duracion_pedida_s > 0);

comment on column public.group_plan_slots.duracion_pedida_s is
  'Duración que el entrenador pidió para la sesión (s), p. ej. «2 h bici series Z4» = 7200; null = no la dijo. «Aplicar» la lleva a workout_assignments.planned_duration_s de cada atleta (Pide un entreno, 16-oct-2026).';
$mig$;

  select count(*) into v_columna from information_schema.columns
  where table_schema = 'public' and table_name = 'group_plan_slots' and column_name = 'duracion_pedida_s';
  select count(*) into v_check from pg_constraint
  where conrelid = 'public.group_plan_slots'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%duracion_pedida_s%';
  execute 'select count(*)::int from public.group_plan_slots where duracion_pedida_s is not null' into v_con_duracion;
  select coalesce(string_agg(policyname || ':' || coalesce(qual, '') || ':' || coalesce(with_check, ''), '|' order by policyname), '')
    into v_politicas_despues
  from pg_policies where schemaname = 'public' and tablename = 'group_plan_slots';

  execute 'alter table public.group_plan_slots add column if not exists duracion_pedida_s integer check (duracion_pedida_s is null or duracion_pedida_s > 0)';
  select count(*) into v_check_otra_vez from pg_constraint
  where conrelid = 'public.group_plan_slots'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%duracion_pedida_s%';

  raise exception 'ENSAYO (nada se ha guardado): columna=% check=% filas_con_duracion=% politicas_iguales=% idempotente=%',
    v_columna, v_check, v_con_duracion, (v_politicas_antes = v_politicas_despues)::int, (v_check_otra_vez = 1)::int;
end $ensayo$;
