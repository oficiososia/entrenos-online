-- =============================================================================
-- 20261201100000 · PREPARAR CARRERA — EL CORREO LO ENVÍA EL ENTRENADOR (1-dic-2026)
--
-- EL FALLO: «Marcar como enviado por correo» («Para enviar tú») fallaba en la
-- base para TODOS. La app apuntaba la entrega con canal `correo` y resultado
-- `ok`, y `informe_entregar` (la 41) la rechazaba: una GUÍA (y un externo) solo
-- admitía `pdf` (`canal_no_disponible`), un atleta solo `nexo` o `pdf`, y un
-- «ok» por correo que declara el entrenador (con sesión) exige la prueba del
-- envío de la 32 (`sin_prueba_de_envio`), que no existe porque el correo no
-- sale del servidor.
--
-- LA DECISIÓN DEL DUEÑO (29-nov): por ahora el entrenador manda él los correos
-- desde su buzón y le van saliendo en Competiciones como «por enviar» hasta que
-- los marca. Lo que apunta tiene que decir LA VERDAD: no es un «ok» con prueba,
-- es «lo envió el entrenador, sin prueba de envío».
--
-- QUÉ CAMBIA
--   1. Un resultado NUEVO en `informes_carrera_entregas.resultado`:
--      `enviado_por_entrenador` (el CHECK `informes_carrera_entregas_resultado_check`,
--      con su nombre de siempre, admite los cuatro de antes y este).
--   2. `informe_entregar` (igual que la 41 salvo lo marcado «(44)»):
--      · `enviado_por_entrenador` solo con canal `correo` y con la sesión del
--        entrenador (el cron, con secreto, no puede declararlo:
--        `resultado_no_valido`);
--      · vale para la GUÍA, el EXTERNO y el ATLETA (el entrenador tiene a quién
--        mandarlo). NO para la petición pública: su correo no lo ve el
--        entrenador (CHECKLIST C-06), así que no puede haberlo mandado él
--        (`canal_no_disponible`);
--      · pasa la versión a la fila (sale de «por enviar» a «Entregados»), como
--        un «ok»; NO pone `notificado_at` ni apunta la prueba en
--        `private.preparar_envios` (no hay prueba: lo dice el resultado);
--      · el «ok» por correo sin prueba sigue rechazado como en la 32.
--
-- LLEVA `drop constraint` (un CHECK solo se ensancha quitándolo y poniéndolo):
-- el MCP de Supabase lo rechaza; LA PEGA EL DUEÑO en el SQL Editor. Se puede
-- pegar dos veces. VA DESPUÉS DE LA 41 (20261130100000). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/44-correo-lo-envia-el-entrenador.sql.
-- Probada en PGlite: lib/preparacion-carrera/migracion-correo-del-entrenador.test.ts.
-- Con el código nuevo y la base vieja, «Marcar como enviado por correo» sigue
-- fallando con su motivo (no apunta nada a medias).
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden): volver a
-- pegar `informe_entregar` de la 41 y poner el CHECK de antes (solo si no hay
-- filas con `enviado_por_entrenador`; las entregas solo se añaden).
-- =============================================================================

begin;

-- ── 1. El resultado nuevo ───────────────────────────────────────────────────

alter table public.informes_carrera_entregas
  drop constraint if exists informes_carrera_entregas_resultado_check;
alter table public.informes_carrera_entregas
  add constraint informes_carrera_entregas_resultado_check
  check (resultado in ('ok', 'sin_suscripcion', 'sin_proveedor', 'fallo', 'enviado_por_entrenador'));

comment on column public.informes_carrera_entregas.resultado is
  'ok = llegó (por correo, con la prueba en private.preparar_envios); sin_suscripcion / sin_proveedor / fallo = el aviso; enviado_por_entrenador = el entrenador dice que lo mandó él desde su buzón, SIN prueba de envío (44, solo por correo).';

-- ── 2. Entregar: el correo que manda el entrenador ──────────────────────────
-- Igual que en la 41, salvo lo marcado «(44)».
create or replace function public.informe_entregar(
  p_secreto text,
  p_informe_id uuid,
  p_n integer,
  p_canal text,
  p_resultado text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_por uuid := private.informe_quien(p_secreto, p_informe_id, 'informe_entregar');
  v_i public.informes_carrera%rowtype;
  v public.informes_carrera_versiones%rowtype;
  v_canal_ok boolean;
  v_id uuid;
begin
  if coalesce(p_canal, '') not in ('nexo', 'correo', 'pdf') then
    raise exception 'informe_entregar: canal_no_valido' using errcode = '22023';
  end if;
  if coalesce(p_resultado, '') not in ('ok', 'sin_suscripcion', 'sin_proveedor', 'fallo', 'enviado_por_entrenador') then
    raise exception 'informe_entregar: resultado_no_valido' using errcode = '22023';
  end if;
  -- (44) «Lo envió el entrenador» solo lo dice el entrenador (sesión) y solo del correo.
  if p_resultado = 'enviado_por_entrenador' and (v_por is null or p_canal <> 'correo') then
    raise exception 'informe_entregar: resultado_no_valido' using errcode = '22023';
  end if;
  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  select * into v from public.informes_carrera_versiones x where x.informe_id = p_informe_id and x.n = p_n for update;
  -- La aprobada sin entregar, o la entregada que está en la fila (otro canal de la misma versión).
  if not found or not (v.estado = 'aprobada' or (v.estado = 'entregada' and v_i.estado = 'listo' and v_i.version = p_n)) then
    raise exception 'informe_entregar: no_aprobada' using errcode = '55000';
  end if;
  v_canal_ok := case
       -- (44) El correo que manda el entrenador desde su buzón: la guía, el externo y
       -- el atleta. La petición pública no: su correo no lo ve él (CHECKLIST C-06).
       when p_resultado = 'enviado_por_entrenador' then v_i.peticion_id is null
       when v_i.tipo = 'guia' or v_i.etiqueta is not null then p_canal = 'pdf'
       when v_i.athlete_id is not null then p_canal in ('nexo', 'pdf')
       -- (41) La petición pública: en su enlace personal (`nexo`) o en PDF; por
       -- correo, solo si dejó un correo de verdad.
       when v_i.peticion_id is not null then p_canal in ('nexo', 'pdf')
         or (p_canal = 'correo' and exists (select 1 from public.peticiones_informe pi
                                             where pi.id = v_i.peticion_id and not private.preparar_sin_correo(pi.email)))
       else false end;
  if not v_canal_ok then
    raise exception 'informe_entregar: canal_no_disponible' using errcode = '22023';
  end if;
  -- (32) Un «ok» por correo que declara el ENTRENADOR (sesión) necesita la
  -- prueba del envío que apuntó quien lo mandó en la última hora.
  if v_por is not null and p_canal = 'correo' and p_resultado = 'ok'
     and not exists (select 1 from private.preparar_envios e
                      where e.peticion_id = v_i.peticion_id and e.tipo in ('informe', 'actualizacion_d7')
                        and e.enviado_at > now() - interval '1 hour') then
    raise exception 'informe_entregar: sin_prueba_de_envio' using errcode = '55000';
  end if;

  insert into public.informes_carrera_entregas (informe_id, version_n, canal, por, resultado)
  values (p_informe_id, p_n, p_canal, v_por, p_resultado)
  returning id into v_id;

  -- Pasa a la fila (la persona lo ve): por Nexo siempre (en la app o en su
  -- enlace personal); por correo o PDF, con ok; (44) y con el correo que dice
  -- el entrenador que mandó.
  if p_canal = 'nexo' or p_resultado in ('ok', 'enviado_por_entrenador') then
    perform private.informe_copiar_a_la_fila(p_informe_id, p_n);
  end if;
  if p_resultado = 'ok' then
    if p_canal in ('nexo', 'correo') then
      update public.informes_carrera i set notificado_at = now() where i.id = p_informe_id;
    end if;
    if p_canal = 'correo' and v_por is null then
      insert into private.preparar_envios (coach_id, email_huella, tipo, peticion_id)
      select pi.coach_id, private.preparar_huella(pi.email),
             case when v.motivo = 'd7' then 'actualizacion_d7' else 'informe' end, pi.id
        from public.peticiones_informe pi where pi.id = v_i.peticion_id;
    end if;
  end if;
  return v_id;
end $$;

revoke all on function public.informe_entregar(text, uuid, integer, text, text) from public;
grant execute on function public.informe_entregar(text, uuid, integer, text, text) to anon, authenticated, service_role;

commit;
