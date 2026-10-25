-- =============================================================================
-- EL EMPAREJADO AUTOMÁTICO CON intervals.icu (25-oct-2026). ADITIVA: solo crea
-- funciones; no toca tablas ni datos.
--
-- Por qué: el 24-oct el primer atleta real que hizo el alta (Alejandro) añadió
-- al entrenador en intervals.icu y aun así el entrenador tuvo que pegar su id a
-- mano en la ficha. Ahora, cuando un atleta aparece en la lista del entrenador
-- de intervals.icu (`GET /api/v1/athletes`, con su clave), la app lo empareja
-- sola: en el cron diario y cuando el atleta pulsa «Ya lo he hecho» en el paso
-- «Añade a tu entrenador» de su app. La regla de casamiento (correo igual, o
-- nombre completo igual y único) es PURA y vive en `lib/intervals/roster-match.ts`;
-- estas funciones solo leen los candidatos y escriben el id.
--
-- Mismo patrón que `20261024170000_icu_traida_automatica.sql`: SECURITY
-- DEFINER validando el secreto `icu_traida` (`private.assert_webhook_secret`),
-- porque el cron no tiene sesión y el atleta no puede escribir en `athletes`.
-- El secreto solo lo tiene el servidor de la app del entrenador: un atleta NO
-- puede llamar a esto desde su navegador para apuntarse a la cuenta de otro.
--
-- Lo llama `lib/intervals/emparejado-automatico.ts`.
-- =============================================================================

-- Los atletas SIN id de intervals.icu que pueden emparejarse solos, y los ids ya
-- usados por otro (para no dar dos fichas a la misma cuenta). Los de prueba
-- (`is_test`) nunca se emparejan solos: un «Ana Pérez» de prueba no puede
-- quedarse con la cuenta de una Ana Pérez real.
create or replace function public.icu_emparejado_candidatos(p_secret text)
returns table (athlete_id uuid, first_name text, last_name text, email text, icu_athlete_id text)
language plpgsql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  return query
    select a.id, a.first_name::text, a.last_name::text, a.email::text, nullif(trim(a.intervals_icu_athlete_id), '')
      from public.athletes a
     where coalesce(trim(a.intervals_icu_athlete_id), '') <> ''
        or (coalesce(a.is_test, false) = false and coalesce(a.is_active, true) = true);
end;
$function$;

-- Escribe el id SOLO si la ficha sigue sin él y ningún otro atleta lo tiene.
-- Devuelve si lo escribió (false = otro llegó antes o el id ya es de alguien).
create or replace function public.icu_emparejado_enlazar(p_secret text, p_athlete_id uuid, p_icu_athlete_id text)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_id text := trim(coalesce(p_icu_athlete_id, ''));
  v_n integer;
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  if v_id = '' then
    raise exception 'icu_emparejado_enlazar: id vacío' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.athletes o
     where trim(o.intervals_icu_athlete_id) = v_id and o.id <> p_athlete_id
  ) then
    return false;
  end if;
  update public.athletes a
     set intervals_icu_athlete_id = v_id
   where a.id = p_athlete_id
     and coalesce(trim(a.intervals_icu_athlete_id), '') = '';
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$function$;

-- La foto de plataformas recién leída (la misma que guarda `icu_save_platforms`
-- con sesión), para un atleta YA emparejado.
create or replace function public.icu_emparejado_plataformas(p_secret text, p_athlete_id uuid, p_platforms jsonb)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  if not exists (
    select 1 from public.athletes a
     where a.id = p_athlete_id and coalesce(trim(a.intervals_icu_athlete_id), '') <> ''
  ) then
    raise exception 'icu_emparejado_plataformas: atleta sin intervals.icu' using errcode = '22023';
  end if;
  insert into public.intervals_icu_connections(athlete_id, platforms, platforms_checked_at)
  values (p_athlete_id, p_platforms, now())
  on conflict (athlete_id) do update set
    platforms = excluded.platforms,
    platforms_checked_at = excluded.platforms_checked_at,
    updated_at = now();
end;
$function$;

revoke all on function public.icu_emparejado_candidatos(text) from public;
revoke all on function public.icu_emparejado_enlazar(text, uuid, text) from public;
revoke all on function public.icu_emparejado_plataformas(text, uuid, jsonb) from public;
grant execute on function public.icu_emparejado_candidatos(text) to anon, authenticated;
grant execute on function public.icu_emparejado_enlazar(text, uuid, text) to anon, authenticated;
grant execute on function public.icu_emparejado_plataformas(text, uuid, jsonb) to anon, authenticated;
