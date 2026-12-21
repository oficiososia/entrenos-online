-- =============================================================================
-- intervals.icu · ¿puede quien publica quitar eventos del calendario? (SIN APLICAR)
-- =============================================================================
--
-- QUÉ
--   `icu_puede_quitar_sobrantes(p_athlete_id)`: true solo si quien llama es EL
--   entrenador de esa ficha (`athletes.coach_id`) y ninguna otra ficha con
--   OTRO entrenador apunta al mismo calendario de intervals.icu
--   (`intervals_icu_athlete_id`, recortado y sin distinguir mayúsculas).
--
-- POR QUÉ
--   Al publicar una semana se quitan los eventos `eo-<id>` cuya asignación ya
--   no está en el plan (publish-icu-actions.ts, `quitarLosQueSobran`). La
--   existencia se mira con la RLS del entrenador: la asignación de OTRO
--   entrenador que publica en el mismo calendario no se ve y parecía borrada.
--   Con un solo entrenador en ese calendario, todo `eo-<id>` es suyo (él o el
--   propio atleta desde Nexo, con sus planes). Un responsable de club o el
--   super admin que publica por otro tampoco quita nada: no son suyos.
--   El RLS no deja ver las fichas de otros entrenadores, por eso es SECURITY
--   DEFINER; solo dice sí o no, y solo de una ficha que quien llama gestiona.
--
-- SIN ELLA
--   El código pregunta por la función; si no existe (PGRST202/42883), no quita
--   nada (lo conservador). Publicar sigue igual.
--
-- IDEMPOTENTE: `create or replace`.
-- Revertir: REVERTIR_NO_APLICADA_icu_puede_quitar_sobrantes.sql
-- =============================================================================

create or replace function public.icu_puede_quitar_sobrantes(p_athlete_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (
    select 1
      from athletes a
     where a.id = p_athlete_id
       and a.coach_id = (select auth.uid())
       and nullif(btrim(a.intervals_icu_athlete_id), '') is not null
       and not exists (
         select 1
           from athletes o
          where o.id <> a.id
            and lower(btrim(o.intervals_icu_athlete_id)) = lower(btrim(a.intervals_icu_athlete_id))
            and o.coach_id is distinct from a.coach_id
       )
  );
$$;

revoke all on function public.icu_puede_quitar_sobrantes(uuid) from public, anon;
grant execute on function public.icu_puede_quitar_sobrantes(uuid) to authenticated;
