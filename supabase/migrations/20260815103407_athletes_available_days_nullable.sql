-- ============================================================================
-- athletes.available_days: ANULABLE y SIN DEFAULT
-- ============================================================================
--
-- EL PROBLEMA DE MODELADO. La columna era `NOT NULL DEFAULT '{1,2,3,4,5,6,7}'`,
-- asi que el estado «el atleta todavia no me ha dicho que dias entrena» era
-- IRREPRESENTABLE: se guardaba como «entreno los siete dias». El motor no puede
-- distinguir un caso del otro, y la suposicion no es inocente — infla las dos
-- cosas que cuelgan del numero de dias:
--
--   · el tope de sesiones de la semana  (`capSessionsByDays`: dias x 2 = 14)
--   · el techo de sesiones DURAS        (`hardCap`, foto-fill.ts)
--
-- Con esto, un atleta sin ficha rellenada recibia el plan de alguien que entrena
-- todos los dias, y el motor lo hacia EN SILENCIO. Para las horas ya existia el
-- aviso `horas_asumidas` (plan-warnings.ts) precisamente porque
-- `weekly_hours_target` SI es anulable. Esta migracion le da a los dias la misma
-- capacidad de decir «no lo se», y el aviso hermano es `dias_asumidos`.
--
-- ----------------------------------------------------------------------------
-- POR QUE TAMBIEN SE QUITA EL DEFAULT
-- ----------------------------------------------------------------------------
-- Quitar solo el NOT NULL no arregla nada: las filas NUEVAS seguirian naciendo
-- con `{1..7}` y el estado «no declarado» seguiria sin poder existir en la
-- practica. El DROP DEFAULT es la mitad que hace util a la otra.
--
-- Los formularios que SI recogen los dias (`app/(app)/athletes/actions.ts`,
-- alta y edicion) siguen mandando su array explicito, asi que un alta hecha por
-- la UI del coach no cambia de comportamiento. Lo que cambia es el alta por
-- codigo/API que NO especificaba dias: antes obtenia los 7 callando, ahora
-- obtiene NULL y el motor lo dice.
--
-- ----------------------------------------------------------------------------
-- EL CHECK YA TOLERA NULL — VERIFICADO, NO SUPUESTO
-- ----------------------------------------------------------------------------
-- `athletes_available_days_valid` es:
--   CHECK (available_days <@ ARRAY[1,2,3,4,5,6,7]
--          AND array_length(available_days,1) >= 1
--          AND array_length(available_days,1) <= 7)
--
-- Evaluada con NULL (medido en vivo el 2026-08-15 con un SELECT, sin escribir):
--   NULL <@ ARRAY[...]            -> NULL
--   array_length(NULL,1) >= 1     -> NULL
--   array_length(NULL,1) <= 7     -> NULL
--   NULL AND NULL AND NULL        -> NULL
-- Un CHECK de Postgres RECHAZA solo cuando la expresion da FALSE; con NULL
-- ACEPTA. Por eso la constraint se deja intacta: sigue validando exactamente
-- igual los arrays que SI existen, y no estorba al NULL.
--
-- ----------------------------------------------------------------------------
-- NO SE RETRO-RELLENA NADA. A PROPOSITO.
-- ----------------------------------------------------------------------------
-- Las filas existentes con `{1,2,3,4,5,6,7}` se quedan como estan. NO se pueden
-- distinguir dos casos que se ven igual: el atleta que de verdad entrena los
-- siete dias, y el que heredo el default sin que nadie se lo preguntara.
-- Convertirlos a NULL en bloque seria inventarse el dato del atleta — el mismo
-- error, en la direccion contraria. Esto vale HACIA DELANTE; los atletas de hoy
-- se corrigen cuando alguien rellene su ficha.
-- ============================================================================

alter table public.athletes alter column available_days drop not null;
alter table public.athletes alter column available_days drop default;

comment on column public.athletes.available_days is
  'Dias entrenables ISO (1=lunes .. 7=domingo). NULL = el atleta NO los ha '
  'declarado: el motor asume los 7 para poder planificar y lo AVISA '
  '(`dias_asumidos`, lib/periodization/plan-warnings.ts). No confundir con '
  '{1,..,7}, que significa "entreno los siete dias" de forma deliberada. '
  'Anulable desde 20260815140000; las filas anteriores a esa fecha pueden '
  'llevar el default historico sin que nadie se lo preguntara al atleta.';
