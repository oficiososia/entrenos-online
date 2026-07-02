-- Migration: periodizations.is_inverse_active
--
-- Fase 6 (consulta-ia / plan-implementacion.md): la tool `set_inverse` necesita
-- un estado PERSISTIDO de "esta activa la periodizacion inversa para este
-- plan"; hoy solo vivia en un useState() efimero de
-- coach-dials-panel.tsx (Fase 5), que se perdia al recargar la pagina y no
-- reflejaba si el coach habia aceptado o no la propuesta de invert() de
-- shape_foto_distribution. Guardamos el flag junto al plan (1:1, no hace falta
-- tabla aparte) para que el panel lo lea al montar y la tool lo consulte antes
-- de proponer.
--
-- Default OFF (D-E, parametros-y-variables.md). Reponderar, NUNCA reordenar
-- fases: este flag no cambia el orden de mesociclos/microciclos, solo el
-- gradiente Z1-Z2 vs Z5-Z8 via invertIntensityArc (lib/periodization/foto-copilot-helpers.ts),
-- igual que ya hace shape_foto_distribution(operation="invert").

alter table public.periodizations
  add column if not exists is_inverse_active boolean not null default false;

comment on column public.periodizations.is_inverse_active is
  'Periodizacion inversa activa (D-E, default false). Invierte el gradiente Z1-Z2 vs Z5-Z8 del arco de intensidad entre fases (reponderar, nunca reordenar mesociclos). Se activa/desactiva via la tool set_inverse (Modo B + confirmacion explicita); la reponderacion real reusa shape_foto_distribution(operation="invert")/invertIntensityArc.';
