-- ============================================================================
-- APLICADA 2026-08-27 (version 20260827154525), CON UN CAMBIO EN UNA GUARDA.
--
-- Al primer intento abortó: `ABORTA: se esperaban 7 filas con el separador, hay 9`.
-- Las dos de mas eran `[PRUEBA rutas]` (ids 3680 y 3682, block_id=1,
-- structure_status='manual'), fixtures del trabajo de rutas del 15-ago que no
-- existian cuando esto se genero el 13-ago. Las SIETE comprobaciones
-- individuales pasaron: el aborto fue solo en el recuento global.
--
-- Al aplicarla se acoto esa cuenta a los 7 ids del catalogo, que es lo que la
-- guarda queria decir. Todo lo demas se mantuvo intacto. Las filas de prueba se
-- retiraron despues, en 20260827164244_retirar_experimento_prueba_rutas.sql, y
-- desde entonces la cuenta global vuelve a dar 7: la guarda original valdria
-- hoy tal cual.
-- ============================================================================

-- ============================================================================
-- ESTADO: **APLICADA** — lo dice la cabecera de arriba y lo confirma la base el
-- 2026-08-29: las 7 filas con el separador `·` están las 7 en
-- `structure_status = 'parsed'`. Aquí decía «NO APLICADA … a propósito», en
-- contradicción con las primeras líneas de este mismo fichero, y remitía a
-- `PROPUESTA_NO_APLICADA_level_volume_entre_niveles.sql`, que hoy es
-- `20260827153137_level_volume_entre_niveles.sql` y también está aplicada.
-- Lee el fichero entero igualmente antes de reusarlo en otro entorno.
-- ============================================================================
--
-- Generada el 2026-08-13 por scripts/tmp-generar-migracion-separador-medio.ts
-- (re-ejecutable sin cambios: lee BD + parser y reescribe estos dos ficheros).
--
-- Re-parsea las 7 filas del catálogo cuya descripción lleva el separador `·`.
-- Son las 7 que produjo scripts/eval/seed-z4-swim-decomposed.ts (archivo 2026-10-11-scripts-versionados) uniendo los
-- tramos del main con .join(" · ") (línea 600) y marcándolas a mano con
-- structure_status: "parsed" (línea 628, literal fijo: ese script NUNCA llama
-- al parser) y source: "coach" (línea 629, otro literal fijo).
--
-- ## POR QUÉ, MEDIDO — y por qué HOY ES UN NO-OP
--
-- Con el parser VIEJO el `·` no era separador: la región entera caía a
-- notas y las 7 filas medían 4.350 m de los 10.950 que guardan. La estructura
-- GUARDADA estaba entera; la que producía el parser, no. Es decir: el dato
-- estaba bien y la MINA era guardar — cualquier ruta que re-parsee al guardar
-- (upsertCellCore y compañía) habría machacado 6.600 m sin decir nada.
--
-- Con el parser ARREGLADO (lib/workouts/parser.ts, separador de bloque) la
-- estructura re-parseada es CANÓNICAMENTE IDÉNTICA a la guardada en las 7
-- filas — verificado con scripts/tmp-diff-7-filas-reparse.ts (mismos metros,
-- mismas reps, mismas hojas, mismo JSON con las claves ordenadas). Y
-- structure_status='parsed' pasa a ser VERDAD sin tocar la fila.
--
-- ⇒ Aplicada sobre la BD de hoy, esta migración cambia CERO bytes.
--    Existe por dos razones, las dos reales:
--    1. Si algún entorno YA re-parseó estas filas con el parser viejo, su
--       structure está truncada (150 m donde hay 1.550) y esto la restaura.
--    2. Es el camino auditado y reversible para el cambio de datos, en vez de
--       tocar filas suyas a mano.
--
-- ## LO QUE ESTA MIGRACIÓN NO TOCA
--
-- `source`. Las 7 dicen 'coach' porque el script semilla lo escribió así, pero
-- el contenido sale de docs/specs/eje2-contenido/lote-z4-natacion.json (lote
-- generado, con su veredicto en veredicto-lote-z4.md). En este catálogo
-- source=NULL es "del entrenador" (3.064 filas) y sólo 37 dicen 'coach'.
-- Corregirlo a 'llm_variation' es lo que ya se hizo con las piezas sintéticas
-- (20260811214917) y con la familia Z3 (20260812120000) — pero es una decisión
-- de PROCEDENCIA sobre filas suyas, y la toma él, no esta migración.
--
-- Reversible: scripts/tmp-rollback-reparse-swim-separador-medio.sql (snapshot del estado real tomado al generar esto).

do $$
declare
  v_count int;
begin
  -- Guarda 1: siguen siendo exactamente estas 7 filas, con ESTE texto.
  select count(*) into v_count from public.workouts
   where id = 3562 and block_id = 606 and description = '2x100Z4 r=15" · R=100Z1 · 2x200Z4 r=20" · R=100Z1 · 300Z4';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 3562 no está o su descripción cambió';
  end if;
  select count(*) into v_count from public.workouts
   where id = 3564 and block_id = 608 and description = '6x100Z4 r=10" · R=100Z1 · 3x200Z4 r=20" · R=100Z1 · 3x50Z4 r=10"';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 3564 no está o su descripción cambió';
  end if;
  select count(*) into v_count from public.workouts
   where id = 3567 and block_id = 610 and description = '2x200Z4 r=15" · R=100Z1 · 2x300Z4 r=20" · R=100Z1 · 2x400Z4 r=25"';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 3567 no está o su descripción cambió';
  end if;
  select count(*) into v_count from public.workouts
   where id = 3573 and block_id = 616 and description = '6x50Z4 r=10" · R=100Z1 · 6x100Z4 r=15"';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 3573 no está o su descripción cambió';
  end if;
  select count(*) into v_count from public.workouts
   where id = 3575 and block_id = 618 and description = '3x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 3575 no está o su descripción cambió';
  end if;
  select count(*) into v_count from public.workouts
   where id = 3577 and block_id = 620 and description = '5x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 3577 no está o su descripción cambió';
  end if;
  select count(*) into v_count from public.workouts
   where id = 3578 and block_id = 620 and description = '9x100Z4 r=15" · R=100Z1 · 18x50Z4 r=8"';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 3578 no está o su descripción cambió';
  end if;

  -- Guarda 2: ninguna otra fila del catálogo lleva el separador.
  select count(*) into v_count from public.workouts where description like '%' || chr(183) || '%';
  if v_count <> 7 then
    raise exception 'ABORTA: se esperaban 7 filas con el separador, hay %', v_count;
  end if;

  -- El re-parseo. Los valores salen de correr el parser ARREGLADO sobre la
  -- descripción de cada fila (scripts/tmp-generar-migracion-separador-medio.ts).

  -- #3562: 2x100Z4 r=15" · R=100Z1 · 2x200Z4 r=20" · R=100Z1 · 300Z4
  --   guardado hoy: 1100 m · re-parseado: 1100 m (IGUAL)
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":100,"target":{"zone":"Z4"}},{"type":"rest","duration_s":15}]},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z4"}},{"type":"rest","duration_s":20}]},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}},{"type":"interval","distance_m":300,"target":{"zone":"Z4"}}]}'::jsonb,
    structure_status = 'parsed'
  where id = 3562;

  -- #3564: 6x100Z4 r=10" · R=100Z1 · 3x200Z4 r=20" · R=100Z1 · 3x50Z4 r=10"
  --   guardado hoy: 1550 m · re-parseado: 1550 m (IGUAL)
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":100,"target":{"zone":"Z4"}},{"type":"rest","duration_s":10}]},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}},{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z4"}},{"type":"rest","duration_s":20}]},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}},{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":50,"target":{"zone":"Z4"}},{"type":"rest","duration_s":10}]}]}'::jsonb,
    structure_status = 'parsed'
  where id = 3564;

  -- #3567: 2x200Z4 r=15" · R=100Z1 · 2x300Z4 r=20" · R=100Z1 · 2x400Z4 r=25"
  --   guardado hoy: 2000 m · re-parseado: 2000 m (IGUAL)
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z4"}},{"type":"rest","duration_s":15}]},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":300,"target":{"zone":"Z4"}},{"type":"rest","duration_s":20}]},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":400,"target":{"zone":"Z4"}},{"type":"rest","duration_s":25}]}]}'::jsonb,
    structure_status = 'parsed'
  where id = 3567;

  -- #3573: 6x50Z4 r=10" · R=100Z1 · 6x100Z4 r=15"
  --   guardado hoy: 1000 m · re-parseado: 1000 m (IGUAL)
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":50,"target":{"zone":"Z4"}},{"type":"rest","duration_s":10}]},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}},{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":100,"target":{"zone":"Z4"}},{"type":"rest","duration_s":15}]}]}'::jsonb,
    structure_status = 'parsed'
  where id = 3573;

  -- #3575: 3x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"
  --   guardado hoy: 1500 m · re-parseado: 1500 m (IGUAL)
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z4"}},{"type":"rest","duration_s":15}]},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z4"}},{"type":"rest","duration_s":15}]}]}'::jsonb,
    structure_status = 'parsed'
  where id = 3575;

  -- #3577: 5x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"
  --   guardado hoy: 1900 m · re-parseado: 1900 m (IGUAL)
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":5,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z4"}},{"type":"rest","duration_s":15}]},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z4"}},{"type":"rest","duration_s":15}]}]}'::jsonb,
    structure_status = 'parsed'
  where id = 3577;

  -- #3578: 9x100Z4 r=15" · R=100Z1 · 18x50Z4 r=8"
  --   guardado hoy: 1900 m · re-parseado: 1900 m (IGUAL)
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":9,"children":[{"type":"interval","distance_m":100,"target":{"zone":"Z4"}},{"type":"rest","duration_s":15}]},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}},{"type":"repeat","reps":18,"children":[{"type":"interval","distance_m":50,"target":{"zone":"Z4"}},{"type":"rest","duration_s":8}]}]}'::jsonb,
    structure_status = 'parsed'
  where id = 3578;

  -- Guarda 3: las 7 quedan 'parsed'.
  select count(*) into v_count from public.workouts
   where id in (3562, 3564, 3567, 3573, 3575, 3577, 3578) and structure_status = 'parsed';
  if v_count <> 7 then
    raise exception 'ABORTA: quedaron % filas parsed de 7', v_count;
  end if;
end $$;
