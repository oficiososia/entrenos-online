-- Notas privadas del entrenador · 2 de 2: vaciar `athletes.coach_notes` (27-dic-2026).
--
-- Deshacer: REVERTIR_NO_APLICADA_notas_privadas_vaciar_columna.sql.
--
-- ⚠ BORRA EL TEXTO DE LA COLUMNA. APLICAR SOLO cuando entrenos-online con
--   `athlete_coach_notes` esté desplegado y comprobado. ESTA es la que cierra la
--   fuga: desde aquí la fila que lee el atleta ya no lleva la nota.
--
-- QUÉ HACE, en una transacción y con las dos tablas bloqueadas para escritura:
--   1. Comprueba que CADA nota de la columna está, idéntica, en la tabla. Si falta
--      o difiere una sola, aborta sin tocar nada.
--   2. Quita los disparadores que mantenían iguales las dos.
--   3. Vacía la columna y pone un CHECK para que nadie vuelva a escribir en ella:
--      una versión vieja de la app da error al guardar, en vez de perder la nota
--      en silencio o volver a abrir la fuga.
--
-- La columna no se borra: la app vieja (una vuelta atrás del despliegue) la nombra
-- en sus consultas y fallaría la ficha entera. Vacía y con el CHECK no enseña nada.

begin;
set local lock_timeout = '5s';

lock table public.athletes, public.athlete_coach_notes in share row exclusive mode;

do $$
declare
  v_faltan integer;
begin
  select count(*) into v_faltan
    from public.athletes a
    left join public.athlete_coach_notes n on n.athlete_id = a.id
   where nullif(btrim(a.coach_notes), '') is not null
     and n.notes is distinct from a.coach_notes;
  if v_faltan > 0 then
    raise exception 'notas_privadas: % nota(s) no están igual en athlete_coach_notes; no se vacía nada', v_faltan;
  end if;
end $$;

drop trigger if exists trg_notas_privadas_de_columna_a_tabla on public.athletes;
drop trigger if exists trg_notas_privadas_de_tabla_a_columna on public.athlete_coach_notes;
drop function if exists private.fn_notas_privadas_de_columna_a_tabla();
drop function if exists private.fn_notas_privadas_de_tabla_a_columna();

update public.athletes set coach_notes = null where coach_notes is not null;

alter table public.athletes drop constraint if exists athletes_coach_notes_retirada;
alter table public.athletes
  add constraint athletes_coach_notes_retirada check (coach_notes is null);

comment on column public.athletes.coach_notes is
  'RETIRADA, siempre NULL (CHECK athletes_coach_notes_retirada): el atleta lee su fila entera. Las notas están en athlete_coach_notes.';

commit;
