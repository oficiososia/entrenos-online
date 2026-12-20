-- Deshace 20261221100000_piezas_firma_por_disciplina.sql (21-dic-2026). NO APLICADA.
-- Vuelve al índice sin disciplina. Si ya hay dos piezas con la misma firma en
-- dos deportes, el índice viejo no se puede crear: se quita la firma de las
-- repetidas (la más nueva de cada grupo), que siguen siendo piezas normales,
-- solo que ya no se reúsan por firma.
begin;
update public.workout_sessions s
   set firma = null
 where s.firma is not null
   and exists (
     select 1 from public.workout_sessions o
      where o.firma = s.firma
        and o.piece_kind is not distinct from s.piece_kind
        and o.owner_user_id = s.owner_user_id
        and (o.created_at, o.id) < (s.created_at, s.id)
   );
drop index if exists public.workout_sessions_firma_por_dueno;
create unique index workout_sessions_firma_por_dueno
  on public.workout_sessions (owner_user_id, piece_kind, firma)
  where firma is not null;
commit;
