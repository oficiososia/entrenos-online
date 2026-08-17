-- 1) Sembrar las vueltas a la calma REALES de 2025-26 (mismo criterio: lo que
--    escribio mas de una vez). Van ANTES del borrado para no dejar ni un
--    instante al sistema sin ninguna pieza de cooldown.
do $$
declare
  v_sesion uuid;
  r record;
begin
  for r in
    select * from (values
  ('natacion', 'Vuelta a la calma natacion · 200Z1', '200Z1', null, 200, 16),
  ('natacion', 'Vuelta a la calma natacion · 100Z1', '100Z1', null, 100, 3),
  ('natacion', 'Vuelta a la calma natacion · 400. 50 RECP C3/5 - 50Z1', '400. 50 RECP C3/5 - 50Z1', null, 400, 3),
  ('natacion', 'Vuelta a la calma natacion · 200/20" 75Z1-25ESP', '200/20" 75Z1-25ESP', null, 200, 3),
  ('natacion', 'Vuelta a la calma natacion · 600 AL PA VML resp C3', '600 AL PA VML resp C3', null, 600, 2),
  ('ciclismo', 'Vuelta a la calma ciclismo · 5'' Z1', '5'' Z1', 300, null, 3),
  ('carrera',  'Vuelta a la calma carrera · 5'' suaves', '5'' suaves', 300, null, 13),
  ('carrera',  'Vuelta a la calma carrera · 10'' suaves', '10'' suaves', 600, null, 11),
  ('carrera',  'Vuelta a la calma carrera · 8''Z1', '8''Z1', 480, null, 10)
    ) as t(disc, nombre, literal, dur_s, vol_m, veces)
  loop
    if exists (select 1 from workout_sessions where name = r.nombre) then continue; end if;

    insert into workout_sessions (id, name, discipline_id, kind, piece_kind,
                                  total_duration_estimate_s, notes)
    values (gen_random_uuid(), r.nombre,
            (select id from disciplines where code = r.disc),
            'template', 'cooldown', r.dur_s,
            format('Escrito %s veces en la temporada 2025-26. Literal del entrenador, sin normalizar.', r.veces))
    returning id into v_sesion;

    insert into session_segments (session_id, position, segment_kind,
                                  custom_description, duration_seconds, volume_meters)
    values (v_sesion, 1, 'cooldown', r.literal, r.dur_s, r.vol_m);
  end loop;
end $$;

-- 2) Retirar las 15 genericas inventadas en la siembra de mayo. Verificado
--    antes: 0 usos en asignaciones y 0 como default de bloque. Contradecian su
--    forma de escribir (contaban los progresivos en METROS: `4x80m`, `6x100m`,
--    cuando el las cuenta en segundos).
--
--    Cortafuegos: si alguien las hubiera enlazado entre la comprobacion y
--    ahora, abortar en vez de romper una referencia.
do $$
declare v_usos int;
begin
  select count(*) into v_usos
    from workout_assignments a
    join workout_sessions s
      on s.id in (a.override_warmup_session_id, a.override_cooldown_session_id)
   where s.piece_kind in ('warmup','cooldown')
     and s.name like 'Calentamiento %' or s.name like 'Vuelta a la calma % corto'
     and s.notes is null;
  if v_usos > 0 then
    raise exception 'Las genericas tienen % usos: abortado', v_usos;
  end if;
end $$;

delete from session_segments
 where session_id in (
   select id from workout_sessions
    where piece_kind in ('warmup','cooldown') and notes is null
      and (name like 'Calentamiento %' or name like 'Vuelta a la calma % %')
      and name not like '%·%'
 );

delete from workout_sessions
 where piece_kind in ('warmup','cooldown') and notes is null
   and (name like 'Calentamiento %' or name like 'Vuelta a la calma % %')
   and name not like '%·%';