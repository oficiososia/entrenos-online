-- Deshace 20261227110000_notas_privadas_vaciar_columna.sql. SIN APLICAR.
--
-- ⚠ VUELVE A ABRIR LA FUGA: el atleta puede leer otra vez las notas en su fila.
--   Solo hace falta para volver a la versión de entrenos-online que lee
--   `athletes.coach_notes`: aplicarla ANTES de dar esa vuelta atrás.
--
-- Devuelve las notas a la columna (desde la tabla, que las tiene todas) y vuelve a
-- poner los disparadores de convivencia de 20261227100000.

begin;
set local lock_timeout = '5s';

lock table public.athletes, public.athlete_coach_notes in share row exclusive mode;

alter table public.athletes drop constraint if exists athletes_coach_notes_retirada;

update public.athletes a
   set coach_notes = n.notes
  from public.athlete_coach_notes n
 where n.athlete_id = a.id
   and a.coach_notes is distinct from n.notes;

create function private.fn_notas_privadas_de_columna_a_tabla()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.coach_notes is not distinct from old.coach_notes then
    return null;
  end if;
  if nullif(btrim(new.coach_notes), '') is null then
    delete from public.athlete_coach_notes n where n.athlete_id = new.id;
  else
    insert into public.athlete_coach_notes as n (athlete_id, notes)
    values (new.id, new.coach_notes)
    on conflict (athlete_id) do update
      set notes = excluded.notes
      where n.notes is distinct from excluded.notes;
  end if;
  return null;
end $$;
revoke all on function private.fn_notas_privadas_de_columna_a_tabla() from public, anon, authenticated;

create function private.fn_notas_privadas_de_tabla_a_columna()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.athletes a set coach_notes = null
     where a.id = old.athlete_id and a.coach_notes is not null;
  else
    update public.athletes a set coach_notes = new.notes
     where a.id = new.athlete_id and a.coach_notes is distinct from new.notes;
  end if;
  return null;
end $$;
revoke all on function private.fn_notas_privadas_de_tabla_a_columna() from public, anon, authenticated;

create trigger trg_notas_privadas_de_columna_a_tabla
  after insert or update of coach_notes on public.athletes
  for each row execute function private.fn_notas_privadas_de_columna_a_tabla();

create trigger trg_notas_privadas_de_tabla_a_columna
  after insert or update or delete on public.athlete_coach_notes
  for each row execute function private.fn_notas_privadas_de_tabla_a_columna();

comment on column public.athletes.coach_notes is
  'EN RETIRADA: el atleta lee su fila entera, así que aquí no puede haber notas. Están en athlete_coach_notes. La vacía 20261227110000.';

commit;
