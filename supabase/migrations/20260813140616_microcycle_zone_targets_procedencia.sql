-- ---------------------------------------------------------------------------
-- PROCEDENCIA en microcycle_zone_targets
--
-- docs/specs/intencion-mesociclo/fase3-reparto-por-bloque.md §4.1 y §6.1 punto 1.
--
-- EL PROBLEMA, en una frase: la tabla guardaba
-- (microcycle_id, zone_code, target_pct, is_manual_override) y nada más, así que
-- NO SE PODÍA SABER DE DÓNDE SALIÓ UNA FILA. Mientras el reparto lo ponía
-- siempre la metodología eso daba igual. En cuanto el entrenador sobreescribe un
-- bloque deja de darlo, y de la peor manera:
--
--   `computeMicrocycleCompliance` compara contra los targets DEL PROPIO
--   microciclo. Si él pone 55/45 en un bloque, el panel diría "cumple al 100 %"
--   contra sus propios números — la divergencia frente a la metodología se
--   vuelve INVISIBLE POR CONSTRUCCIÓN. Un aviso que miente es peor que ninguno.
--
-- Sin estas dos columnas el aviso de divergencia no se puede construir, y
-- cualquier re-siembra pisa los números del coach sin poder distinguirlos.
--
-- MOMENTO: `periodizations`, `mesocycles`, `microcycles` y esta misma tabla
-- están a CERO filas (verificado 2026-08-13 como `postgres`, rolbypassrls). No
-- hay migración de datos, no hay backfill, no hay planes que preservar. El
-- DEFAULT 'methodology' describe correctamente a las cero filas existentes y a
-- todo lo que sembraba el camino de siempre.
-- ---------------------------------------------------------------------------

alter table public.microcycle_zone_targets
  add column if not exists source text not null default 'methodology',
  add column if not exists source_methodology_id uuid references public.training_methodologies(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'microcycle_zone_targets_source_check'
      and conrelid = 'public.microcycle_zone_targets'::regclass
  ) then
    alter table public.microcycle_zone_targets
      add constraint microcycle_zone_targets_source_check
      check (source in ('methodology', 'coach_block', 'coach_manual', 'scaffold'));
  end if;
end $$;

comment on column public.microcycle_zone_targets.source is
  'QUIÉN puso este %. methodology = sembrado desde methodology_zone_templates (modulado por fase/distancia/limitador/modo de bloque). coach_block = el reparto que el ENTRENADOR declaró para ese bloque — manda siempre, nunca se rechaza, pero se avisa con el número. coach_manual = edición puntual de una semana (va de la mano de is_manual_override). scaffold = andamio sembrado SIN metodología: hay números para poder editar, pero NO hay juez — no se pinta cumplimiento ni se emite aviso de divergencia, porque no hay nada de lo que divergir.';

comment on column public.microcycle_zone_targets.source_methodology_id is
  'De QUÉ metodología salió este % cuando source = methodology. Es lo que permite comparar la ejecución contra la PLANTILLA de la metodología para esa fase en vez de contra los propios números de la fila (que es lo que hacía que un bloque sobreescrito por el coach se midiese a sí mismo y saliera al 100 %). NULL cuando el % no viene de una metodología (coach_block, coach_manual, scaffold).';

create index if not exists microcycle_zone_targets_source_idx
  on public.microcycle_zone_targets (source);
