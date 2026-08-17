-- Migration: periodizations.preferences_text
--
-- WHY: en el alta conversacional (`conversational-periodization.tsx`) el
-- coach escribe DOS textareas distintas — "Preferencias y restricciones"
-- (draft.preferences_text, que alimenta LITERALMENTE el prompt del copiloto
-- que diseña el plan, ver lib/ai/periodization-draft-prompt.ts:confirmedLines)
-- y "Notas" (draft.notes, memoria del coach que la IA nunca lee) — pero al
-- crear el plan ambas se CONCATENABAN en `periodizations.notes`
-- (createFromDraft, antes de esta migracion) y la distincion se perdia para
-- siempre: no habia forma de saber, releyendo el plan, qué parte eran
-- instrucciones que gobernaron al motor y qué parte era memoria libre del
-- coach.
--
-- Esta columna separa las dos: `preferences_text` guarda SOLO lo que se pasó
-- (o se pasará) a la IA; `notes` sigue siendo la libreta del coach.
--
-- Aditiva y reversible: nullable, sin default que reescriba filas existentes
-- (las periodizaciones ya creadas simplemente no tienen preferencias
-- separadas — su texto histórico sigue íntegro en `notes`, tal y como se
-- concatenó en su momento; no se migra retroactivamente).

alter table public.periodizations
  add column if not exists preferences_text text;

comment on column public.periodizations.preferences_text is
  'Preferencias/restricciones que SÍ alimentan el prompt del copiloto que diseña el plan (lib/ai/periodization-draft-prompt.ts). Distinto de `notes` (memoria libre del coach, la IA no la lee). Nullable: las periodizaciones creadas antes de esta columna no la tienen (su texto quedó concatenado en `notes`).';
