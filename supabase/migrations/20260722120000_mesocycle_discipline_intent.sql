-- FASE 2a — INTENCIÓN POR DISCIPLINA (docs/specs/intencion-mesociclo/fase2-disciplinas-y-fuerza.md §3.1)
--
-- El paso "Objetivos de los bloques" (/periodization/[id]/objetivos) tenía, por
-- mesociclo, UN escalar de cada cosa: modo (coach_block_mode), limitador
-- (coach_limiter_discipline) y una frase (coach_block_objective,
-- 20260720130000). Fase 2 baja un nivel: el coach elige QUÉ DISCIPLINAS
-- participan en ese bloque (1, 2, 3 o las 4) y, por cada una, escribe su
-- intención y su énfasis de calidad.
--
-- POR QUÉ UNA TABLA Y NO COLUMNAS (§3.1): la relación es 1:N (hasta 4) y la
-- EXISTENCIA de la fila es el dato — "esta disciplina participa en este
-- bloque". Un `jsonb` no admite CHECK ni FK; cuatro cuartetos de columnas
-- (natacion_intent, natacion_emphasis, …) serían 16 columnas y ningún CHECK
-- de dominio. De ahí la PK compuesta (mesocycle_id, discipline_code): a lo
-- sumo una fila por disciplina y bloque, y el borrado de la fila = "esta
-- disciplina ya no participa".
--
-- LA FUERZA ES UNA DISCIPLINA MÁS AQUÍ, Y SOLO AQUÍ (§3.3): 'gimnasio' entra en
-- el CHECK junto a las tres de resistencia. Deliberadamente NO entra en la
-- rejilla de zonas (microcycle_zone_targets / microcycle_zone_distribution) ni
-- en ENDURANCE_DISCIPLINES: una sesión de fuerza no tiene zona aeróbica, su
-- dosis es series x reps x %1RM. Esta tabla es la capa de INTENCIÓN, no la de
-- reparto.
--
-- discipline_code es TEXT con CHECK cerrado (no FK a public.disciplines.id):
-- mismo criterio que coach_limiter_discipline
-- (20260714130000_mesocycle_block_mode.sql), que también guarda el código como
-- texto. El código viaja igual en la server action, en la UI y en la BD, sin
-- resolver ids.
--
-- quality_emphasis (-2..+2) y quality_band (mid|high) son la parte que en Fase
-- 2c moverá `disciplineQualityFreq` / `disciplineZoneBias` de foto-fill.ts. En
-- Fase 2a se PERSISTEN y se muestran; el motor de reparto sigue intacto
-- (P1/P6/P8/P13 sin tocar).
create table public.mesocycle_discipline_intent (
  mesocycle_id     uuid     not null references public.mesocycles(id) on delete cascade,
  discipline_code  text     not null,
  intent_text      text     null,
  quality_emphasis smallint not null default 0,
  quality_band     text     null,
  updated_at       timestamptz not null default now(),
  primary key (mesocycle_id, discipline_code),
  constraint mdi_discipline_check check (discipline_code in ('natacion','ciclismo','carrera','gimnasio')),
  constraint mdi_intent_len_check check (intent_text is null or char_length(intent_text) <= 500),
  constraint mdi_emphasis_check   check (quality_emphasis between -2 and 2),
  constraint mdi_band_check       check (quality_band is null or quality_band in ('mid','high'))
);

comment on table public.mesocycle_discipline_intent is
  'Intención del coach POR DISCIPLINA dentro de un mesociclo (Fase 2a, docs/specs/intencion-mesociclo/fase2-disciplinas-y-fuerza.md §3.1). La EXISTENCIA de la fila significa "esta disciplina participa en este bloque"; borrarla = deseleccionar el chip en /periodization/[id]/objetivos. Convive con mesocycles.coach_block_objective (frase del bloque entero, un nivel por encima) sin sustituirla. La escribe la server action saveBlockIntents, que persiste TODOS los bloques y hace UN SOLO recompute + UN SOLO fill de la foto al final.';

comment on column public.mesocycle_discipline_intent.discipline_code is
  'natacion | ciclismo | carrera | gimnasio. La fuerza (gimnasio) es disciplina de primera clase EN LA CAPA DE INTENCIÓN; NO entra en la rejilla de zonas (microcycle_zone_targets/_distribution) ni en ENDURANCE_DISCIPLINES — su dosis es series x reps x %1RM, no zona aeróbica.';

comment on column public.mesocycle_discipline_intent.intent_text is
  'Frase libre del coach para ESTA disciplina en ESTE bloque (<=500 chars, calza con el maxLength del Textarea y con el z.string().max(500) de saveBlockIntents). NULL = disciplina seleccionada sin frase.';

comment on column public.mesocycle_discipline_intent.quality_emphasis is
  'Énfasis de calidad -2..+2 (0 = doctrina por defecto). En Fase 2a se persiste y se muestra; en Fase 2c multiplicará disciplineQualityFreq (foto-fill.ts) con las magnitudes heurísticas de §2.4 (-2 -> 0.35 … +2 -> 1.70).';

comment on column public.mesocycle_discipline_intent.quality_band is
  'mid | high | NULL (sin especificar). Reutiliza qualityFactorForZone (block-modes.ts) en Fase 2c. AVISO de §8.1: con 1-2 sesiones de calidad en build/peak la pasada de cobertura de allocateSessionsByZone deja este eje casi mudo — la UI no debe prometer más de lo que mueve.';

alter table public.mesocycle_discipline_intent enable row level security;

-- RLS calcada de microcycle_zone_targets (20260603150000_training_methodologies.sql):
-- el coach es dueño vía mesocycles -> periodizations -> athletes.coach_id; el
-- atleta solo lee vía athletes.user_id. La única diferencia es que aquí la
-- cadena arranca un nivel más arriba (mesocycle, no microcycle).
create policy "mesocycle_discipline_intent_coach_owner"
  on public.mesocycle_discipline_intent
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.mesocycles ms
      join public.periodizations p on p.id = ms.periodization_id
      join public.athletes a on a.id = p.athlete_id
      where ms.id = mesocycle_discipline_intent.mesocycle_id
        and a.coach_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.mesocycles ms
      join public.periodizations p on p.id = ms.periodization_id
      join public.athletes a on a.id = p.athlete_id
      where ms.id = mesocycle_discipline_intent.mesocycle_id
        and a.coach_id = auth.uid()
    )
  );

create policy "mesocycle_discipline_intent_athlete_read"
  on public.mesocycle_discipline_intent
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.mesocycles ms
      join public.periodizations p on p.id = ms.periodization_id
      join public.athletes a on a.id = p.athlete_id
      where ms.id = mesocycle_discipline_intent.mesocycle_id
        and a.user_id = auth.uid()
    )
  );

-- La lectura de la pantalla filtra por los mesociclos del plan
-- (fetchBlockDisciplineIntents hace `.in("mesocycle_id", ids)`), y la PK ya
-- indexa (mesocycle_id, discipline_code) por su prefijo izquierdo: no hace
-- falta índice adicional.
