-- athletes.current_ctl — último CTL (Chronic Training Load) conocido del atleta.
--
-- Contexto
-- --------
-- Los pipelines IA (macro/meso/micro en lib/orchestrator/) y el resolver de
-- periodización (resolveMacroInputFromDb) seleccionan `athletes.current_ctl`,
-- pero la columna nunca se creó. En runtime el SELECT con join fallaba y el
-- error se reportaba al coach como "Periodization not found" (el primer query
-- del resolver devolvía error → se trataba como periodización inexistente).
--
-- Detectado al probar el wizard "Plan IA — fases" en producción (2026-06-13):
-- el botón Generar macrociclo devolvía 404 aunque la periodización existía.
--
-- Semántica
-- ---------
-- current_ctl = último CTL conocido, derivado del PMC (Performance Management
-- Chart). NULL = sin dato; los pipelines calibran de forma conservadora (?? 0).
-- Se poblará cuando se persista el cálculo del PMC por atleta.

ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS current_ctl real;

COMMENT ON COLUMN public.athletes.current_ctl IS
  'Último CTL (Chronic Training Load) conocido, derivado del PMC. NULL = sin dato; los pipelines IA calibran conservador.';
