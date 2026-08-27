-- ============================================================================
-- APLICADA 2026-08-27. Retira el experimento «[PRUEBA rutas]» del 2026-08-15.
--
-- CÓMO SALIÓ A LA LUZ. Sus 3 entrenos llevan el separador `·`, y por eso
-- hicieron abortar la guarda de recuento de reparse_swim_separador_medio, que
-- exigía que SOLO 7 filas del catálogo lo llevaran. La guarda hizo su trabajo.
--
-- POR QUÉ EL PLAN ENTERO Y NO SOLO LOS 3 ENTRENOS.
-- `workout_assignments.workout_id` borra con SET NULL, no en cascada: quitar
-- solo los entrenos dejaría 8 días de calendario (15→27 ago) apuntando a nada,
-- y el plan vacío con su nombre. `microcycle_id` sí cascadea, así que borrar la
-- periodización se lleva mesociclo, microciclos y asignaciones de una pieza.
--
-- MEDIDO ANTES DE BORRAR: 1 plan · 1 mesociclo · 3 microciclos · 8
-- asignaciones · 3 entrenos, y CERO asignaciones a esos entrenos fuera de este
-- plan.
--
-- EFECTO COLATERAL, y no es menor: el catálogo vuelve a 3.416 entrenos exactos
-- y 3.064 sin procedencia — las dos cifras que exigía la autocomprobación de
-- workouts_source_backfill, que hasta entonces abortaba. Las filas de prueba
-- eran toda la desviación.
-- ============================================================================
do $$
declare
  v_pz uuid;
  v_asigs int;
  v_fuera int;
  v_entrenos int;
begin
  select id into v_pz from public.periodizations
   where name = '[PRUEBA rutas] dos semanas'
     and athlete_id = 'f9c80290-70b2-4c30-8bfd-158a38746fd5';
  if v_pz is null then
    raise exception 'ABORTA: no está el plan «[PRUEBA rutas] dos semanas» de ese atleta';
  end if;

  -- Nadie más puede estar usando esos 3 entrenos.
  select count(*) into v_fuera
    from public.workout_assignments a
   where a.workout_id in (3680, 3681, 3682)
     and a.microcycle_id not in (
       select mi.id from public.microcycles mi
        join public.mesocycles ms on ms.id = mi.mesocycle_id
       where ms.periodization_id = v_pz);
  if v_fuera <> 0 then
    raise exception 'ABORTA: % asignaciones a esos entrenos viven FUERA de este plan', v_fuera;
  end if;

  -- Y los 3 tienen que ser los de prueba, no otra cosa que haya heredado el id.
  select count(*) into v_entrenos from public.workouts
   where id in (3680, 3681, 3682) and description like '[PRUEBA rutas]%';
  if v_entrenos <> 3 then
    raise exception 'ABORTA: se esperaban 3 entrenos [PRUEBA rutas], hay %', v_entrenos;
  end if;

  select count(*) into v_asigs
    from public.workout_assignments a
    join public.microcycles mi on mi.id = a.microcycle_id
    join public.mesocycles ms on ms.id = mi.mesocycle_id
   where ms.periodization_id = v_pz;
  if v_asigs <> 8 then
    raise exception 'ABORTA: se esperaban 8 asignaciones en el plan, hay %', v_asigs;
  end if;

  delete from public.periodizations where id = v_pz;
  delete from public.workouts where id in (3680, 3681, 3682);

  -- Y que no quede rastro.
  if exists (select 1 from public.workouts where description like '[PRUEBA rutas]%') then
    raise exception 'ABORTA: quedan entrenos [PRUEBA rutas] sin retirar';
  end if;
  if exists (select 1 from public.periodizations where name like '[PRUEBA rutas]%') then
    raise exception 'ABORTA: queda algún plan [PRUEBA rutas] sin retirar';
  end if;
end $$;
