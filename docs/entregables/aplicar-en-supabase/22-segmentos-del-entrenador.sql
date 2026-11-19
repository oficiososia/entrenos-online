-- =============================================================================
-- EL ATLETA VE LOS SEGMENTOS DE SU ENTRENADOR (19-nov-2026, «Segmentos», paso 3a).
-- Diseño: `docs/specs/mis-rutas/MIS-SEGMENTOS.md` (decisión D2 del dueño y §9.8).
--
-- QUÉ ES. Desde la 20261119100000 un entrenador puede tener segmentos suyos
-- (`segmentos.coach_id`) y la traída ya mide en ellos a todos sus atletas: cada
-- paso es una fila de `segmento_pasos` con el `athlete_id` de quien lo hizo, y
-- el atleta ya ve los suyos. Lo que NO veía era la fila del segmento (su
-- nombre, su forma), así que en Nexo esos tiempos no tenían dónde salir.
--
-- QUÉ CREA
--   1. `public.fn_mis_entrenadores_ids()`: los entrenadores del usuario que ha
--      entrado (el `coach_id` de sus fichas de atleta), en un array, UNA vez
--      por consulta (el patrón de `fn_mis_atletas_ids`).
--   2. UNA policy de LECTURA más en `public.segmentos`,
--      `segmentos_athlete_select_del_entrenador`: el atleta lee los segmentos
--      cuyo dueño es SU entrenador.
--
-- QUÉ NO CAMBIA
--   · El atleta sigue sin poder crear, cambiar ni borrar un segmento de su
--     entrenador (las policies de escritura piden `coach_id is null`).
--   · `segmento_pasos` no se toca: cada atleta ve SOLO sus pasos. Nadie ve los
--     tiempos de otro atleta; no hay clasificación.
--   · Ninguna policy nombra grupos: nadie del grupo ve nada por serlo.
--
-- LO QUE EL ATLETA PUEDE LEER DE ESA FILA: el nombre que le puso el entrenador,
-- la forma del trozo de terreno y sus medidas. Por eso la app del entrenador
-- guarda sus segmentos SIN `origen_ref` (la actividad de la que se cortó es de
-- OTRO atleta): en la fila no queda nada que diga de quién salió.
--
-- SOLO CREA: una función y una policy. Ni un borrado de objetos ni de filas, ni
-- cambios en nada que exista (vale por el MCP de Supabase). Se puede pegar dos
-- veces.
--
-- NECESITA: la tabla `segmentos` (20261119100000, ya aplicada) y `athletes`.
--
-- ORDEN DE DESPLIEGUE: da igual. Sin ella, Nexo no enseña los segmentos del
-- entrenador (lee cero filas, no es un error) y todo lo demás sigue igual.
--
-- PRUEBA: `lib/segmentos/migracion-segmentos-del-entrenador.test.ts` la ejecuta
-- de verdad sobre Postgres en memoria (PGlite), encima de la 20261119100000.
--
-- CÓMO REVERTIR (a mano, en el editor de SQL; aquí no se escribe la orden):
-- quitar la policy `segmentos_athlete_select_del_entrenador` de
-- `public.segmentos` y la función `public.fn_mis_entrenadores_ids`.
-- =============================================================================

begin;

-- Los entrenadores del usuario que ha entrado. DEFINER y solo lee: así la
-- policy no depende de lo que la RLS de `athletes` deje ver.
create or replace function public.fn_mis_entrenadores_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(distinct a.coach_id), '{}'::uuid[])
    from athletes a
   where a.user_id = (select auth.uid())
     and a.coach_id is not null;
$$;

revoke all on function public.fn_mis_entrenadores_ids() from public, anon;
grant execute on function public.fn_mis_entrenadores_ids() to authenticated, service_role;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'segmentos'
                  and policyname = 'segmentos_athlete_select_del_entrenador') then
    create policy segmentos_athlete_select_del_entrenador on public.segmentos
      for select to authenticated
      using (coach_id = any ((select public.fn_mis_entrenadores_ids())::uuid[]));
  end if;
end;
$$;

commit;
