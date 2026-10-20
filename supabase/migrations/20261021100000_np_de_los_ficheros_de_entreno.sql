-- =============================================================================
-- Importador de TrainingPeaks · la POTENCIA NORMALIZADA de los ficheros (SIN APLICAR)
-- =============================================================================
--
-- ⚠ SIN APLICAR. La aplica el dueño en el editor SQL de Supabase. Va DESPUÉS de
--   20261015150000 (`trainingpeaks_mmp`, ya en producción).
--
--   Sin ella, el código nuevo:
--     · el importador guarda la MMP como siempre y la NP no (reintenta el
--       INSERT sin la columna: nunca deja de guardar la potencia por esto);
--     · el recálculo de TSS no encuentra NP y sigue con la potencia media.
--
-- QUÉ
--   `trainingpeaks_mmp.np_watts`: la potencia normalizada (Coggan: media móvil
--   de 30 s, a la cuarta, raíz cuarta) de la sesión, calculada EN EL NAVEGADOR
--   de la misma serie de vatios del .FIT que su MMP
--   (`lib/strava/potencia-normalizada.ts`, `lib/importacion-tp/fichero-de-entreno.ts`).
--
-- POR QUÉ
--   El TSS de bici es horas × (NP/FTP)² × 100. El CSV de «Export Data» de
--   TrainingPeaks NO trae NP (solo `PowerAverage`), así que las salidas que
--   solo existen en TrainingPeaks iban con la MEDIA: medido el 20-oct-2026 en
--   un atleta importado, VI mediano ≈ 1,1 → un −20 % de TSS de bici solo por
--   eso. La NP sale del .FIT, que ya se lee para la MMP.
--
-- POR QUÉ AQUÍ Y NO EN `trainingpeaks_activities`
--   Lo mismo que la MMP (ver 20261015150000): es del FICHERO, lleva su sello y
--   deshacer la importación que lo guardó se la lleva. `lib/actividades/`
--   (ESPEJO en las dos apps) no cambia: el recálculo de TSS la lee aparte
--   (`lib/strava/metrics-backfill.ts`), por el id `tp-…` de la sesión.
--
-- EL ÚNICO UPDATE: COMPLETAR LA NP QUE FALTA
--   Las MMP guardadas antes de esta migración no tienen NP. Volver a dar el ZIP
--   de ficheros al importador la COMPLETA (solo donde `np_watts` es null: lo
--   guardado no se pisa). Para eso, y solo para eso, el entrenador puede
--   actualizar la columna `np_watts` (la política `trainingpeaks_mmp_coach_all`
--   ya cubre sus atletas y exige que el sello sea suyo). Nada más se edita.
--
-- CÓMO REVERTIR
--   alter table public.trainingpeaks_mmp drop column if exists np_watts;
--   (el TSS de esas salidas vuelve a la potencia media al recalcular.)
--
-- IDEMPOTENTE: `add column if not exists`, `drop constraint if exists`.
-- =============================================================================

begin;

alter table public.trainingpeaks_mmp
  add column if not exists np_watts integer;

alter table public.trainingpeaks_mmp
  drop constraint if exists trainingpeaks_mmp_np_razonable;
alter table public.trainingpeaks_mmp
  add constraint trainingpeaks_mmp_np_razonable
    check (np_watts is null or (np_watts > 0 and np_watts < 2000));

comment on column public.trainingpeaks_mmp.np_watts is
  'Potencia normalizada (W) de la sesión, de la serie de vatios de su .FIT (lib/strava/potencia-normalizada.ts). La usa el TSS de bici de las salidas que solo existen en TrainingPeaks (su CSV no trae NP). Null = fichero guardado antes de 20261021100000.';

grant update (np_watts) on table public.trainingpeaks_mmp to authenticated;

commit;
