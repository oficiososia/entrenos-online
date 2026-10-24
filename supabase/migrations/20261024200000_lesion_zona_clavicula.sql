-- ---------------------------------------------------------------------------
-- Lesiones: la CLAVÍCULA entra en el vocabulario de zonas del cuerpo.
--
-- Petición del entrenador (24-oct): «para lesiones hay que añadir la
-- clavícula, que no la tenemos y es muy común» (triatlón: fractura por caída
-- de bici). Un único CHECK en BD guarda el vocabulario cerrado de
-- `athlete_injuries.body_zone`; ampliarlo exige soltarlo y volver a crearlo
-- (en la misma transacción, sin ventana sin restricción). ADITIVO: ninguna fila
-- existente cambia ni deja de cumplir el CHECK nuevo.
-- Espejo en código: BODY_ZONES (lib/athletes/injuries.ts), ZONAS_LESION
-- (lib/altas/cuestionario.ts) y los dos para-el-atleta.ts / app del atleta.
-- ---------------------------------------------------------------------------

alter table public.athlete_injuries drop constraint if exists athlete_injuries_body_zone_check;
alter table public.athlete_injuries add constraint athlete_injuries_body_zone_check
  check (body_zone in (
    'rodilla','tobillo','pie_fascia','gemelo_soleo','isquios',
    'cuadriceps','aductor','cadera','espalda_lumbar','cuello',
    'hombro','clavicula','codo','muneca','costillas','otra'));

comment on column public.athlete_injuries.body_zone is
  'Zona corporal, vocabulario cerrado v2: rodilla|tobillo|pie_fascia|gemelo_soleo|isquios|cuadriceps|aductor|cadera|espalda_lumbar|cuello|hombro|clavicula|codo|muneca|costillas|otra. Cerrado para poder agrupar el historico por zona.';

-- Revertir (solo si no hay filas con 'clavicula'):
-- alter table public.athlete_injuries drop constraint athlete_injuries_body_zone_check;
-- alter table public.athlete_injuries add constraint athlete_injuries_body_zone_check check (body_zone in ('rodilla','tobillo','pie_fascia','gemelo_soleo','isquios','cuadriceps','aductor','cadera','espalda_lumbar','cuello','hombro','codo','muneca','costillas','otra'));
