-- =============================================================================
-- MAPA DE TEMPORADA · LA CASILLA DE CADA DEPORTE EN CADA BLOQUE (SIN APLICAR)
-- =============================================================================
--
-- Lo pidió el entrenador el 14-oct-2026 (boceto aprobado del mapa de
-- temporada): en cada bloque (mesociclo), por deporte —natación, bici,
-- carrera y fuerza—, una CASILLA que puede ir EN BLANCO o escrita a mano con
-- sus palabras: tipo de bloque (opcional), zona de foco (opcional, «Z5
-- corriendo», «Z4 nadando»), «sin carga, solo rodajes» y una nota libre; o
-- «no entra».
--
-- NO SE CREA UNA TABLA NUEVA: la casilla YA EXISTÍA a medias en
-- `mesocycle_discipline_intent` (20260722120000): una fila por bloque y
-- deporte, cuya EXISTENCIA significa «este deporte entra en el bloque» y cuyo
-- `intent_text` es la frase libre del entrenador para ese deporte en ese
-- bloque. Eso es exactamente «entra / no entra» + «nota». Aquí se le añade lo
-- que le faltaba a la casilla:
--   · `phase_code`  — el tipo de bloque de ESE deporte: `training_phases.code`
--                     para natación/bici/carrera y la fase de fuerza
--                     (`STRENGTH_PHASES`: aa · mxs · conversion ·
--                     mantenimiento) para el gimnasio. NULL = sin decidir.
--   · `focus_zone`  — la zona de foco (Z1…Z8, el vocabulario de la
--                     biblioteca). Solo resistencia. NULL = sin zona.
--   · `load_mode`   — 'sin_carga' («sin cargar, solo rodajes») o 'normal'.
--                     Solo resistencia. NULL = lo que pida la fase.
--
-- LECTURA (lib/periodization/mapa-temporada/casillas-guardadas.ts):
--   · un bloque SIN filas = los cuatro deportes entran EN BLANCO (lo de
--     siempre: sin filas, la doctrina por defecto);
--   · con filas: el deporte con fila entra (en blanco si no trae fase, zona
--     ni carga) y el que no tiene fila NO entra — la regla que ya aplicaba
--     /periodization/[id]/objetivos («borrar la fila = deseleccionar»).
--
-- RLS: la política del entrenador de esta tabla seguía uniendo con
-- `athletes`, así que el plan de un GRUPO (athlete_id null, 20261013200100)
-- no podía tener casillas. Se cambia a `fn_mesocycle_managed_by_coach`, que
-- desde 20261013200100 sabe que un plan puede ser de un grupo (y es SECURITY
-- DEFINER: sin la recursión de RLS que arregló 20260810144314). La del atleta
-- (solo lectura de lo suyo) no cambia.
--
-- SIN APLICAR, EL CÓDIGO FUNCIONA: `casillas-queries.ts` lee sin las columnas
-- nuevas (42703) y, al guardar, escribe solo «entra/no entra» y la nota y
-- dice «falta aplicar un cambio» para el tipo, la zona y «sin carga». En el
-- plan del grupo, sin la política nueva, no se guarda ninguna casilla y se
-- dice lo mismo; los bloques (fechas, objetivo, horas) sí se guardan.
--
-- REQUIERE 20261013200100_plan_del_grupo (aplicada): `fn_mesocycle_managed_by_coach`
-- con la rama del grupo.
--
-- Reversible:
--   drop policy if exists mesocycle_discipline_intent_coach_owner on public.mesocycle_discipline_intent;
--   create policy "mesocycle_discipline_intent_coach_owner" on public.mesocycle_discipline_intent
--     for all to authenticated
--     using (exists (select 1 from public.mesocycles ms join public.periodizations p on p.id = ms.periodization_id
--                    join public.athletes a on a.id = p.athlete_id
--                    where ms.id = mesocycle_discipline_intent.mesocycle_id and a.coach_id = (select auth.uid())))
--     with check (exists (select 1 from public.mesocycles ms join public.periodizations p on p.id = ms.periodization_id
--                    join public.athletes a on a.id = p.athlete_id
--                    where ms.id = mesocycle_discipline_intent.mesocycle_id and a.coach_id = (select auth.uid())));
--   alter table public.mesocycle_discipline_intent
--     drop constraint if exists mdi_casilla_check,
--     drop column if exists phase_code, drop column if exists focus_zone, drop column if exists load_mode;
-- =============================================================================

alter table public.mesocycle_discipline_intent
  add column if not exists phase_code text null,
  add column if not exists focus_zone text null,
  add column if not exists load_mode  text null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'mdi_casilla_check') then
    alter table public.mesocycle_discipline_intent
      add constraint mdi_casilla_check check (
        (
          discipline_code = 'gimnasio'
          and (phase_code is null or phase_code in ('aa','mxs','conversion','mantenimiento'))
          and focus_zone is null
          and load_mode is null
        )
        or (
          discipline_code in ('natacion','ciclismo','carrera')
          and (phase_code is null or phase_code in ('base','especifico','pico','descarga','transicion','mantenimiento'))
          and (focus_zone is null or focus_zone in ('Z1','Z2','Z3','Z4','Z5','Z6','Z7','Z8'))
          and (load_mode is null or load_mode in ('normal','sin_carga'))
        )
      );
  end if;
end $$;

comment on column public.mesocycle_discipline_intent.phase_code is
  'Tipo de bloque de ESTE deporte en ESTE bloque (mapa de temporada, 14-oct-2026): training_phases.code para natacion/ciclismo/carrera; fase de fuerza (aa|mxs|conversion|mantenimiento) para gimnasio. NULL = sin decidir (la casilla puede ir en blanco).';
comment on column public.mesocycle_discipline_intent.focus_zone is
  'Zona de foco de este deporte en el bloque (Z1..Z8). Solo resistencia. NULL = sin zona de foco.';
comment on column public.mesocycle_discipline_intent.load_mode is
  'sin_carga = «sin cargar, solo rodajes»; normal = lo que pida la fase. Solo resistencia. NULL = sin decir (como normal).';

-- La política del entrenador aprende que el plan puede ser de un grupo.
drop policy if exists "mesocycle_discipline_intent_coach_owner" on public.mesocycle_discipline_intent;
create policy "mesocycle_discipline_intent_coach_owner"
  on public.mesocycle_discipline_intent
  for all
  to authenticated
  using (public.fn_mesocycle_managed_by_coach(mesocycle_id))
  with check (public.fn_mesocycle_managed_by_coach(mesocycle_id));
