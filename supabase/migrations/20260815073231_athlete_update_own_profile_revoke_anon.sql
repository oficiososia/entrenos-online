-- Quitarle a `anon` el permiso de ejecutar `athlete_update_own_profile`.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- ESTE FICHERO SE RECONSTRUYÓ A POSTERIORI (2026-08-16)
-- ─────────────────────────────────────────────────────────────────────────────
-- La migración estaba APLICADA en producción (`20260815073231` en el historial
-- de Supabase) pero no existía fichero en ningún repo: se aplicó por API y
-- nadie la escribió. O sea, un cambio de permisos vivo en producción sin
-- ningún registro en el control de versiones.
--
-- El contenido de abajo NO es una suposición: se derivó del estado real de la
-- base de datos, comprobando que
-- `athlete_update_own_profile(integer[],numeric,numeric,numeric,boolean,jsonb,numeric)`
-- hoy es ejecutable por `authenticated, postgres, service_role` y NO por
-- `anon`. Es idempotente, así que re-aplicarla no cambia nada.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- POR QUÉ HACE FALTA UN REVOKE EXPLÍCITO Y POR NOMBRE
-- ─────────────────────────────────────────────────────────────────────────────
-- Supabase concede EXECUTE sobre las funciones nuevas a `anon` y
-- `authenticated` por defecto. Un `revoke ... from public` NO se lo quita a
-- `anon`: `public` es el pseudo-rol del que heredan todos, pero el grant a
-- `anon` es SUYO y sobrevive. Hay que nombrarlo.
--
-- Y aquí importa de verdad: esta función es `security definer` y escribe en
-- `athletes`. Dejarla abierta a `anon` sería dejar que cualquiera sin sesión
-- modificase el perfil de un atleta.
--
-- La contrapartida sana: `authenticated` SÍ la conserva, que es como el atleta
-- con sesión guarda sus horas y sus días desde `/mi-semana`.

revoke execute on function public.athlete_update_own_profile(
  integer[], numeric, numeric, numeric, boolean, jsonb, numeric
) from anon;
