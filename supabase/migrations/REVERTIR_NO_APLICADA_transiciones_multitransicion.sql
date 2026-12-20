-- Deshace 20261220140000_transiciones_multitransicion.sql (20-dic-2026). NO APLICADA.
-- Las transiciones guardadas se quedan con sus tramos UNA vez (se pierde cuántas
-- veces se repetía cada brick y su descanso).

begin;

alter table public.session_segments drop constraint if exists session_segments_brick_completo;
alter table public.session_segments
  drop column if exists brick_descanso_s,
  drop column if exists brick_vueltas,
  drop column if exists brick_grupo;

commit;
