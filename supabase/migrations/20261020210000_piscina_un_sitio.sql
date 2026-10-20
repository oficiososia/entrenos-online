-- =============================================================================
-- LA PISCINA DEL ATLETA, EN UN SOLO SITIO: la columna `athletes.pool_length_m`
-- =============================================================================
--
-- QUÉ. El largo de la piscina de un atleta vivía en DOS sitios:
--   (a) la columna `athletes.pool_length_m` (25 | 50; migración
--       20261017230000_piscina_natacion), que editan los chips de la tarjeta de
--       Técnica de natación y que USAN los motores (Swim Pro, «Pide un entreno»);
--   (b) la clave `pool_length_m` (25 | 33 | 50) dentro del JSON
--       `athletes.equipment_profile`, que editaba el Select de la tarjeta
--       «Material» y solo leía el prompt del copiloto.
-- Esta migración deja SOLO la columna:
--   1. copia a la columna lo que haya en el JSON cuando la columna está a NULL y
--      el JSON vale 25 o 50 (si la columna ya tiene valor, MANDA la columna);
--   2. quita la clave del JSON, y si el JSON se queda en `{}` lo pone a NULL
--      (como hace `saveAthleteEquipmentProfile`: «no declarado» ≠ «vacío»).
--
-- EL 33 NO CABE. La columna solo admite 25 o 50 (CHECK). Un atleta con 33 en el
-- JSON y la columna a NULL se deja TAL CUAL (el 33 se queda en el JSON, sin
-- migrar) y la migración lo avisa con un NOTICE con el número de casos: es una
-- decisión del entrenador qué piscina de 25/50 le corresponde.
--
-- POR QUÉ. «UN concepto, UN sitio»: dos fuentes para el mismo dato acaban
-- diciendo cosas distintas (el copiloto leía una y los motores la otra).
--
-- SIN APLICARLA. El código nuevo ya no lee ni escribe la clave del JSON: el
-- valor viejo queda inerte en `equipment_profile` (nada lo consulta) y, por
-- tanto, un atleta cuyo largo SOLO estaba en el JSON no tendrá piscina en la
-- columna hasta que se aplique (o el entrenador la ponga en la tarjeta de
-- Técnica). No rompe nada. Requiere la columna `pool_length_m` (20261017230000).
--
-- IDEMPOTENTE: segunda pasada = cero filas tocadas. SIN `drop`.
--
-- VUELTA ATRÁS (el JSON se reconstruye desde la columna; lo no migrado, el 33,
-- no se toca nunca, así que no se pierde):
--   update public.athletes
--      set equipment_profile = coalesce(equipment_profile, '{}'::jsonb)
--                              || jsonb_build_object('pool_length_m', pool_length_m)
--    where pool_length_m is not null;
-- =============================================================================

-- 1. JSON → columna (solo donde la columna está vacía y el JSON dice 25 o 50).
update public.athletes
   set pool_length_m = (equipment_profile ->> 'pool_length_m')::smallint
 where pool_length_m is null
   and jsonb_typeof(equipment_profile) = 'object'
   and equipment_profile ->> 'pool_length_m' in ('25', '50');

-- 2. Quitar la clave del JSON, salvo el 33 sin hueco en la columna (se deja).
update public.athletes
   set equipment_profile = nullif(equipment_profile - 'pool_length_m', '{}'::jsonb)
 where jsonb_typeof(equipment_profile) = 'object'
   and equipment_profile ? 'pool_length_m'
   and not (pool_length_m is null and equipment_profile ->> 'pool_length_m' = '33');

-- 3. Avisar de lo que NO se ha podido migrar.
do $$
declare
  n int;
begin
  select count(*) into n
    from public.athletes
   where jsonb_typeof(equipment_profile) = 'object'
     and equipment_profile ? 'pool_length_m';
  if n > 0 then
    raise notice 'piscina_un_sitio: % atleta(s) conservan pool_length_m = 33 en equipment_profile (la columna solo admite 25 o 50): decide el entrenador.', n;
  end if;
end
$$;
