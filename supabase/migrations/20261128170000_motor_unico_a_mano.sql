-- =============================================================================
-- 20261128170000 · PREPARAR CARRERA — EL MOTOR ÚNICO, LA PARTE QUE SE PEGA A
-- MANO (28-nov-2026; MOTOR-UNICO.md §4.8, fase 3: la guía y el externo).
--
-- SIN APLICAR. LA PEGA EL DUEÑO en el SQL Editor (el MCP de Supabase rechaza
-- `drop` y `delete`, también dentro de funciones). Idempotente: se puede pegar
-- dos veces. VA DESPUÉS DE 20261128160000_motor_unico.sql (30) y de la 25.
-- Copia idéntica: docs/entregables/aplicar-en-supabase/30b-motor-unico-a-mano.sql.
-- Probada en PGlite: lib/preparacion-carrera/migracion-motor-unico.test.ts.
--
-- QUÉ HACE
--   1. QUITA el CHECK viejo `informes_carrera_un_dueno` (exactamente un atleta
--      o una petición). Es lo único que impide crear la GUÍA genérica (sin
--      dueño) y el EXTERNO con etiqueta (D4). El CHECK que lo sustituye,
--      `informes_carrera_destino`, YA lo puso la 30 sin `drop`: toda fila que
--      admitía el viejo cumple el nuevo, así que pudieron convivir; pero el
--      viejo prohíbe justo las filas nuevas y un CHECK solo se quita con
--      `drop constraint`. Por eso esto va a mano. Hoy hay 0 filas: no rompe nada.
--      Los índices únicos de guía y externo también entraron ya en la 30.
--   2. `preparar_carrera_purgar` (mismos parámetros y secreto `rgpd_purga`):
--      los expedientes SIN petición (atleta, externo y GUÍA) se borran 30 días
--      después de su carrera, y los que no tienen fecha, a los 12 meses de
--      crearse. Con ellos se van sus versiones, enmiendas y entregas (cascada).
--      El resultado gana `informes_externos` e `informes_guias`;
--      `informes_atletas` sigue siendo el de antes.
--
-- SIN ELLA: el motor funciona para los atletas de Nexo; lanzar una guía o un
-- externo da «informe_carrera_lanzar: falta_a_mano», y la purga sigue con la
-- versión de la 25 (no borra guías ni externos).
--
-- CÓMO REVERTIR: volver a poner el CHECK viejo (solo si no hay guías ni
-- externos: si los hay, no entra) y volver a pegar la purga de la 25.
-- =============================================================================

begin;

-- ── 1. El destino: fuera el CHECK viejo (el nuevo ya está) ──────────────────

alter table public.informes_carrera drop constraint if exists informes_carrera_un_dueno;

-- Por si la 30 no se hubiera pegado entera: el nuevo, si falta.
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'informes_carrera_destino' and conrelid = 'public.informes_carrera'::regclass) then
    alter table public.informes_carrera add constraint informes_carrera_destino check (
      (tipo = 'guia' and num_nonnulls(athlete_id, peticion_id) = 0 and etiqueta is null)
      or (tipo = 'personal' and num_nonnulls(athlete_id, peticion_id, etiqueta) = 1));
  end if;
end $$;

-- ── 2. La purga cubre la guía y el externo ──────────────────────────────────

create or replace function public.preparar_carrera_purgar(
  p_secret text,
  p_sin_confirmar_antes_de timestamptz,
  p_carrera_antes_de date,
  p_pedida_antes_de timestamptz,
  p_comercial_antes_de timestamptz,
  p_contadores_antes_de timestamptz,
  p_envios_antes_de timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sin_confirmar integer;
  v_peticiones integer;
  v_informes_atletas integer;
  v_informes_externos integer;
  v_informes_guias integer;
  v_comerciales integer;
  v_contadores integer;
  v_envios integer;
begin
  perform private.assert_webhook_secret('rgpd_purga', p_secret);
  -- Cortes en su rango (un fallo del reloj o del código no borra de más).
  if p_sin_confirmar_antes_de is null or p_sin_confirmar_antes_de > now() - interval '24 hours'
     or p_carrera_antes_de is null or p_carrera_antes_de > current_date - 7
     or p_pedida_antes_de is null or p_pedida_antes_de > now() - interval '300 days'
     or p_comercial_antes_de is null or p_comercial_antes_de > now() - interval '300 days'
     or p_contadores_antes_de is null or p_contadores_antes_de > now() - interval '24 hours'
     or p_envios_antes_de is null or p_envios_antes_de > now() - interval '365 days' then
    raise exception 'preparar_carrera_purgar: corte fuera de rango' using errcode = '22023';
  end if;

  delete from public.peticiones_informe pi
   where pi.confirmado_at is null and pi.created_at < p_sin_confirmar_antes_de;
  get diagnostics v_sin_confirmar = row_count;

  delete from public.peticiones_informe pi
   where pi.fecha_carrera < p_carrera_antes_de or pi.created_at < p_pedida_antes_de;
  get diagnostics v_peticiones = row_count;

  -- Los expedientes sin petición: atleta, externo y guía (los de una petición
  -- se van con ella, arriba). Sin fecha de carrera, a los 12 meses.
  with borrados as (
    delete from public.informes_carrera i
     where i.peticion_id is null
       and (i.fecha_carrera < p_carrera_antes_de
            or (i.fecha_carrera is null and i.created_at < p_pedida_antes_de))
    returning i.athlete_id, i.tipo
  )
  select count(*) filter (where b.athlete_id is not null),
         count(*) filter (where b.athlete_id is null and b.tipo = 'personal'),
         count(*) filter (where b.tipo = 'guia')
    into v_informes_atletas, v_informes_externos, v_informes_guias
    from borrados b;

  delete from public.destinatarios_comerciales d where d.consentido_en < p_comercial_antes_de;
  get diagnostics v_comerciales = row_count;

  delete from private.informes_peticiones p where p.ventana < p_contadores_antes_de;
  get diagnostics v_contadores = row_count;

  delete from private.preparar_envios e where e.enviado_at < p_envios_antes_de;
  get diagnostics v_envios = row_count;

  return jsonb_build_object(
    'sin_confirmar', v_sin_confirmar, 'peticiones', v_peticiones, 'informes_atletas', v_informes_atletas,
    'informes_externos', v_informes_externos, 'informes_guias', v_informes_guias,
    'comerciales', v_comerciales, 'contadores', v_contadores, 'envios', v_envios);
end $$;

comment on function public.preparar_carrera_purgar(text, timestamptz, date, timestamptz, timestamptz, timestamptz, timestamptz) is
  'Cron RGPD (secreto rgpd_purga): los plazos de «Preparar carrera» (lib/rgpd/plazos.ts). Peticiones sin confirmar, peticiones y expedientes (atleta, externo y guía, con sus versiones, enmiendas y entregas) pasada la carrera o los 12 meses, lista comercial a los 12 meses, contadores y registro de envíos. La prueba de las casillas queda bloqueada.';

revoke all on function public.preparar_carrera_purgar(text, timestamptz, date, timestamptz, timestamptz, timestamptz, timestamptz) from public, authenticated;
grant execute on function public.preparar_carrera_purgar(text, timestamptz, date, timestamptz, timestamptz, timestamptz, timestamptz) to anon, service_role;

commit;
