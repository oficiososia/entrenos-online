-- Id del atleta en intervals.icu — para publicarle la semana en su calendario
-- (y que su reloj Garmin/COROS/Wahoo/Suunto la reciba).
--
-- Por qué SOLO el id y ningún secreto: con la clave de API del ENTRENADOR se
-- escribe en el calendario de cualquier atleta que le haya aceptado como coach
-- en intervals.icu. No hace falta credencial del atleta, así que no la pedimos
-- ni la guardamos. El id es un número público de su perfil (/settings), no un
-- dato sensible.
--
-- `text` y no `bigint` a propósito: es un identificador ajeno; no hacemos
-- aritmética con él y no queremos que un cambio de formato suyo rompa la
-- columna.

alter table public.athletes
  add column if not exists intervals_icu_athlete_id text;

comment on column public.athletes.intervals_icu_athlete_id is
  'Id del atleta en intervals.icu (perfil > /settings). Vacío = no publicamos su calendario allí. No es un secreto: la credencial que escribe es la clave de API del entrenador.';
