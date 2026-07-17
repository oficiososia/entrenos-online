-- Migración: flag is_test en athletes para ocultar del roster real los
-- atletas sembrados por la batería de eval.
-- ─────────────────────────────────────────────────────────────────────────────
-- Contexto: docs/specs/review-interactiva-entrenador.md F1 — la batería de
-- eval (scripts/eval/build-plans.ts, COACH = "9388b85d-83e4-49c9-8627-af64c789cb37"
-- = el entrenador REAL en producción, "coach de test1 (ownership)") crea
-- atletas de escenario bajo esa cuenta real para poder generar/comprobar
-- planes end-to-end. Sin distinción, esos atletas ensucian /dashboard y
-- /periodization ("de 14 atletas activos, 13 son de la batería"). Este flag
-- permite ocultarlos por defecto sin borrarlos (reversible, no toca RLS).
--
-- Criterio de marcado (backfill de abajo): last_name coincide con los
-- marcadores literales que usa/usó el harness --
--   scripts/eval/build-plans.ts   → siempre inserta `last_name: "(batería)"`
--   BATTERY_MARKERS (mismo fichero) → ["(verificación)", "(batería)"]
--     (el segundo marcador es un resto de una iteración anterior del harness;
--     se incluye por si quedan filas antiguas con ese last_name).
-- Se usa ILIKE '%bater%' / '%verificaci%' -- SUBSTRING sin tilde -- en vez de
-- una comparación exacta IN (...), para que el criterio sea robusto a
-- mayúsculas/paréntesis/variantes de acentuación (p.ej. "Batería", "bateria",
-- "(batería) it17"): "bater" y "verificaci" no llevan tilde, así que el
-- patrón no depende de cómo se haya normalizado el acento al insertar la fila.
-- Ningún atleta real debería tener ese substring en el apellido.
--
-- Deliberadamente NO se filtra además por coach_id: el criterio de nombre ya
-- es específico de datos sintéticos y así el flag sigue siendo correcto aunque
-- el harness cambie de cuenta de coach en el futuro. Tampoco se marca por id:
-- los ids se generan en cada corrida de la batería (cleanupPreviousBatteries
-- los borra y build-plans.ts los vuelve a crear), así que no existe una lista
-- estática de ids que esta migración pueda referenciar de forma fiable — el
-- patrón de last_name es el ÚNICO ancla estable entre corridas.

alter table public.athletes
  add column if not exists is_test boolean not null default false;

comment on column public.athletes.is_test is
  'True para atletas sintéticos sembrados por harnesses de eval (scripts/eval/build-plans.ts) u otro dato de prueba. El roster del dashboard los oculta por defecto (toggle "Mostrar atletas de prueba"). Es solo un flag de visibilidad — no debe usarse para lógica de negocio real (zonas, volumen, etc.).';

-- Backfill: marca como is_test los atletas ya sembrados por baterías previas.
-- `is_test = false` en el where es redundante justo tras el ADD COLUMN
-- (default false para todas las filas existentes) pero hace el UPDATE
-- idempotente si esta migración se re-ejecutase por error.
update public.athletes
set is_test = true
where is_test = false
  and (last_name ilike '%bater%' or last_name ilike '%verificaci%');
