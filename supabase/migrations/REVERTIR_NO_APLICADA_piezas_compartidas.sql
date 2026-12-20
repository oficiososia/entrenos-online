-- Deshace 20261220130000_piezas_compartidas.sql (20-dic-2026). NO APLICADA.
-- Quita los enlaces de suaves, las piezas `suave` (solo existen por esta
-- migración), la firma y devuelve la lista de tipos de pieza de antes.

begin;

drop table if exists public.peldano_suaves;

delete from public.workout_sessions where piece_kind = 'suave';

alter table public.workout_sessions
  drop constraint if exists workout_sessions_piece_kind_check;

alter table public.workout_sessions
  add constraint workout_sessions_piece_kind_check
  check (piece_kind = any (array[
    'warmup',
    'preparation',
    'activation',
    'main_block',
    'cooldown',
    'transition',
    'full_session'
  ]));

drop index if exists public.workout_sessions_firma_por_dueno;

alter table public.workout_sessions drop column if exists firma;

commit;
