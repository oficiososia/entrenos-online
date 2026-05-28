-- Entrenos estructurados (fase E1): árbol de pasos parseable en `workouts`.
--
-- `structure`        — JSONB con el árbol de pasos (ver lib/workouts/structure.ts).
--                      NULL mientras no se haya parseado.
-- `structure_status` — estado del parseo:
--                        'parsed'   parseado por completo
--                        'partial'  parseado parcialmente / sanity-check falló
--                        'manual'   construido o editado a mano (editor DnD)
--                        'unparsed' todavía sin estructura (default)
--
-- RLS: la policy existente `workouts_write_authenticated` (cmd ALL, qual/with_check
-- = true) ya permite a `authenticated` escribir `structure`/`structure_status`,
-- por lo que NO se modifica RLS.
alter table public.workouts
  add column structure jsonb,
  add column structure_status text not null default 'unparsed'
    check (structure_status in ('parsed','partial','manual','unparsed'));

create index workouts_structure_status_idx on public.workouts(structure_status);
