-- =============================================================================
-- Unificar conceptos · Objetivo del bloque — se retira `mesocycles.notes`
-- =============================================================================
--
-- ⚠ APLICAR DESPUÉS DE DESPLEGAR LAS DOS APPS:
--   · entrenos-online con la rama `unificar-conceptos` — el código desplegado
--     hoy todavía selecciona e inserta `mesocycles.notes` (lista de bloques,
--     crear/clonar/insertar bloque, guardar horas del bloque).
--   · entrenos-atleta con la rama `unificar-conceptos` — la pantalla de hoy
--     usa `mesocycles.notes` como nombre del bloque (lib/athlete/microcycle.ts);
--     la rama nueva lee `coach_block_objective`.
--   Aplicada antes, las dos apps viejas dan 42703 en esas consultas.
--
-- QUÉ
--   1. Si algún bloque tuviera texto en `notes` y el objetivo vacío, el texto
--      pasa a `coach_block_objective` (recortado a 500, su CHECK).
--   2. drop column `mesocycles.notes`.
--
-- POR QUÉ
--   «UN concepto, UN sitio». `mesocycles.notes` ERA el «Objetivo del bloque»;
--   la fusión de agosto llevó ese concepto a `coach_block_objective` (lo
--   escriben la barra del bloque y el paso «Objetivos de los bloques», lo
--   pinta la Foto) y dejó `notes` como un pasajero: nadie lo editaba ni lo
--   pintaba en la app del entrenador, pero seguía viajando — crear el plan lo
--   copiaba del borrador, «Refinar con IA» le pedía al modelo una nota por
--   bloque que acababa ahí, guardar las horas del bloque lo reenviaba, y la
--   app del ATLETA lo enseñaba como nombre del bloque. Dos columnas para el
--   mismo texto, y la que veía el atleta no era la que escribía el
--   entrenador.
--
--   NO se funde con `mesocycle_discipline_intent`: no es el mismo concepto a
--   otro nivel de detalle, sino la frase del BLOQUE frente a la intención de
--   CADA DISCIPLINA (qué disciplinas participan, énfasis de calidad y banda,
--   que sí mueve el motor). La frase del bloque sigue sin mover el motor y lo
--   dice su pantalla.
--
-- PRUEBA (2026-10-12, antes de aplicar): 106 mesociclos; 0 con `notes` no
--   vacío; 0 con `coach_block_objective`. El paso 1 no mueve nada hoy, pero
--   deja la migración segura si entra texto antes de aplicarla.
--     select count(*) filter (where nullif(btrim(notes), '') is not null)
--     from public.mesocycles;
--   Sin dependencias: ninguna vista ni función de la base menciona
--   `mesocycles.notes` (pg_depend y pg_get_functiondef consultados).
--
-- IDEMPOTENTE: el paso 1 solo corre si la columna existe; el drop lleva
--   `if exists`.
--
-- CÓMO REVERTIR
--   alter table public.mesocycles add column notes text;
--   (Los textos movidos están en `coach_block_objective`; no había ninguno.)
-- =============================================================================

begin;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'mesocycles' and column_name = 'notes'
  ) then
    update public.mesocycles
    set coach_block_objective = left(btrim(notes), 500)
    where nullif(btrim(notes), '') is not null
      and nullif(btrim(coach_block_objective), '') is null;
  end if;
end
$$;

alter table public.mesocycles drop column if exists notes;

comment on column public.mesocycles.coach_block_objective is
  'Objetivo del bloque: LA frase del entrenador para este mesociclo (≤500). Fuente única desde 20261012500300 (se retiró mesocycles.notes). No mueve el motor; lo que sí lo mueve es mesocycle_discipline_intent.';

commit;
