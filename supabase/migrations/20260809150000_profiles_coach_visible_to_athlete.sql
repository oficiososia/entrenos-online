-- El atleta puede leer la fila de perfil de SU entrenador (y solo la suya).
--
-- SE APLICA A MANO en el SQL Editor del dashboard de Supabase. NO uses
-- `supabase db push`: hay drift entre el repo y la base remota y falla. Este
-- fichero existe para que el repo NO quede desincronizado del dashboard.
--
-- POR QUÉ: la pantalla «Coach» de la app del atleta muestra con quién está
-- hablando. Hoy `profiles` no tiene ninguna policy que deje al atleta leer la
-- fila de su entrenador: la consulta devuelve CERO FILAS **sin error**, que es
-- el modo de fallo más traicionero de RLS (indistinguible de "no hay dato").
-- Por eso el código ya trae el fallback "Tu entrenador" y no revienta; con esta
-- policy aplicada, `fetchCoachName` devuelve el nombre real SIN tocar código.
--
-- ALCANCE MÍNIMO A PROPÓSITO: solo SELECT, y solo de la fila cuyo `id` es el
-- `coach_id` del propio atleta. No abre `profiles` a nadie más.
--
-- IDEMPOTENTE: se puede volver a ejecutar entero sin romper.

drop policy if exists profiles_coach_visible_to_athlete on public.profiles;

create policy profiles_coach_visible_to_athlete
  on public.profiles
  for select
  to authenticated
  using (
    id in (
      select coach_id
      from public.athletes
      where user_id = (select auth.uid())
    )
  );

comment on policy profiles_coach_visible_to_athlete on public.profiles is
  'Lectura del perfil del PROPIO entrenador por parte del atleta (pantalla Coach). '
  'Solo SELECT y solo la fila referenciada por athletes.coach_id del que consulta.';
