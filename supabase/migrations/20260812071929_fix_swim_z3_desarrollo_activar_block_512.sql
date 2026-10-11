-- Corrige la SALIDA del bloque 512 (N3, el "ancla" histórica) de la familia
-- natación · Z3 · desarrollo_activar. Es el último nivel de los 10 que
-- quedaba sin corregir: 20260812120000_fix_swim_z3_desarrollo_activar_rest_
-- send_offs.sql ya corrigió los 9 GENERADOS (524-532) pero dejó el 512
-- explícitamente sin tocar porque `source IS NULL` se leía como autoría
-- directa del entrenador y él no había confirmado si esa prescripción era
-- suya tal cual.
--
-- ## La confirmación que faltaba
-- Verificación de solo lectura contra `Biblioteca de entrenamientos.xlsx`
-- (memoria del proyecto entrenos-online, topic_key `catalogo/bloque-512-y-
-- bloques-sin-familia`; diff celda a celda MD5-verificado en
-- `docs/specs/autoria-directa-entrenador/diff-excel-vs-bd.md`): la
-- coordenada natación×Z3×desarrollo_activar NO EXISTE en ninguna de las 6
-- hojas del Excel (0 celdas). Las opciones "es suyo tal cual" y "está mal
-- transcrito" quedan descartadas -- no hay nada contra qué restaurar.
-- Además, la `description` original del bloque (ambos peldaños, workouts
-- #2595 y #2596) era literalmente "crol", sin un solo número:
-- `parseWorkoutDescription()` no puede derivar de ahí la estructura real
-- (8×100 Z3, salida 105 s), y la única vía manual de creación
-- (`upsertCellCore()`, lib/library/catalog-cell-core.ts) SIEMPRE deriva
-- `structure` DEL MISMO texto -- esta fila no se creó por ahí. Veredicto:
-- NO es autoría directa del entrenador.
--
-- ## El bug (mismo patrón que los otros 9, ver cabecera de la migración
-- hermana 20260812120000 y de scripts/fix-swim-z3-rest-based-send-offs.ts (archivo 2026-10-11-scripts-versionados))
-- El bloque 512 fue el ÚNICO dato de la coordenada cuando
-- `backfill-swim-z3-levels.ts` (29 jul) generó los otros 9 niveles: su
-- salida (105 s) coincide EXACTA con `level_thresholds.z4_pace_seconds` de
-- N3 (el ritmo de UMBRAL, Z4), y esa coincidencia se propagó como si fuera
-- intención de diseño. Con esta misma fórmula, el descanso implícito de 512
-- es +0.0 s a ritmo Z4 (exacto) y -12.6 s a ritmo Z3 (negativo -- el mismo
-- patrón que ya tenían los otros 9 antes de corregirse). Entreno
-- inejecutable: "si va a 1:00 descansa solo 5 segundos, pero si las tienes a
-- 1:05 no descansa" (la lectura del propio entrenador que destapó todo esto).
--
-- ## El fix -- MISMA fórmula, mismo script, mismo guardarraíl que los otros 9
-- Números derivados y verificados corriendo scripts/fix-swim-z3-rest-based-
-- send-offs.ts (dry-run, re-auditable -- actualizado en este cambio para
-- calcular también el 512, ver su cabecera "Actualización 2026-08-12"):
--
--   salida = tiempo_estimado_repe(ritmo_Z3_real_N3, 100m) + descanso_objetivo(Z3, 100m)
--
-- redondeado a 5 s. ritmo_Z3_real_N3 = computePaceZone(105, 0.850, 0.940),
-- punto medio = 117.6 s; descanso_objetivo = restSecondsForRep(100,"Z3") =
-- 15 s (ZONE_REST_MULTIPLIER.Z3=1.0 codificado). 117.6+15=132.6 -> redondeado
-- a 135 s = 2'15". Descanso implícito nuevo: +17.4 s a ritmo Z3 (piso
-- investigado Z3 = 10 s vía isRestBelowZoneFloor -- pasa) y +30.0 s a ritmo
-- Z4. Encaja en la escalera ya corregida: N2 (#525) quedó en 2'20", N4
-- (#526) en 2'5" -- N3 en 2'15" cae exactamente entre ambos, y la secuencia
-- completa de las 10 salidas (N1->N10) es estrictamente DECRECIENTE:
-- 2'30" > 2'20" > 2'15" > 2'5" > 2' > 1'55" > 1'45" > 1'40" > 1'35" > 1'30".
--
-- ## Duplicación de peldaños
-- Los 2 peldaños del bloque 512 (vi=1 #2595, vi=2 #2596) son texto IDÉNTICO
-- ("8x100Z3 c/1'45"", misma structure) -- mismo caso que los otros 9. Se
-- colapsan a UNO (se conserva vi=1 #2595, se retira vi=2 #2596): inventar un
-- segundo peldaño realmente distinto seguiría siendo doctrina del
-- entrenador, no de este cambio.
--
-- ## Asignaciones futuras -- comprobado, NINGUNA
-- A diferencia del bloque 530 (que sí tenía 3 workout_assignments y exigió
-- reapuntar antes de borrar), el workout #2596 que se retira aquí NO tiene
-- ninguna fila colgando: comprobado contra las 4 tablas con FK hacia
-- workouts.id (workout_assignments, ai_workout_proposals, session_segments
-- y workouts.parent_workout_id) -- las 4 en cero para #2595 y #2596. Las
-- GUARDIAS de abajo lo vuelven a confirmar en el momento de aplicar, no solo
-- en este análisis previo.
--
-- ## Procedencia
-- El workout #2595 superviviente queda con source='llm_variation' (igual
-- que los otros 9 ya corregidos): dosis y salida derivadas
-- determinísticamente por la misma fórmula, no autoría del coach ni de voz.
--
-- ## Alcance -- SOLO el bloque 512
-- Ningún otro bloque, familia ni plan se toca. Con este cambio la familia
-- natación · Z3 · desarrollo_activar queda CERRADA: los 10 niveles (512,
-- 524-532) corregidos con la misma fórmula, mismo guardarraíl, mismo
-- criterio de colapso de gemelos.
--
-- Reversible: scripts/tmp-rollback-fix-swim-z3-block-512-20260812.sql (archivo 2026-10-11-scripts-versionados)
-- (snapshot completo tomado antes de aplicar esta migración, statements
-- generados con quote_literal contra el estado real en BD).

do $$
declare
  v_count int;
begin
  -- GUARDIA 1 -- confirma que el bloque 512 sigue en el estado EXACTO
  -- esperado: 2 peldaños, los 2 con source NULL. Si algo cambió desde el
  -- análisis, abortar en vez de escribir a ciegas.
  select count(*) into v_count
  from workouts w
  where w.block_id = 512
    and w.variation_index in (1,2)
    and w.source is null;
  if v_count <> 2 then
    raise exception 'Abortado: se esperaban 2 workouts (bloque 512, source NULL), se encontraron %', v_count;
  end if;

  -- GUARDIA 2 -- confirma la descripción VIEJA exacta de cada peldaño (la
  -- salida rota, ritmo de umbral Z4 copiado tal cual).
  if (select description from workouts where id = 2595) <> '8x100Z3 c/1''45"' then
    raise exception 'Abortado: workout 2595 (bloque 512, vi=1) no tiene la descripción vieja esperada.';
  end if;
  if (select description from workouts where id = 2596) <> '8x100Z3 c/1''45"' then
    raise exception 'Abortado: workout 2596 (bloque 512, vi=2) no tiene la descripción vieja esperada.';
  end if;

  -- GUARDIA 3 -- confirma que NO hay ninguna fila colgando de los 2
  -- peldaños (ni asignaciones, ni propuestas IA, ni segmentos de sesión, ni
  -- un workout que los use como parent) antes de borrar #2596.
  select count(*) into v_count from workout_assignments where workout_id in (2595, 2596);
  if v_count <> 0 then
    raise exception 'Abortado: hay % workout_assignments sobre el bloque 512 -- revisar y reapuntar a mano antes de continuar (mismo caso que el bloque 530 en la migración hermana).', v_count;
  end if;
  select count(*) into v_count from ai_workout_proposals where workout_id in (2595, 2596);
  if v_count <> 0 then
    raise exception 'Abortado: hay % ai_workout_proposals sobre el bloque 512.', v_count;
  end if;
  select count(*) into v_count from session_segments where workout_id in (2595, 2596);
  if v_count <> 0 then
    raise exception 'Abortado: hay % session_segments sobre el bloque 512.', v_count;
  end if;
  select count(*) into v_count from workouts where parent_workout_id in (2595, 2596);
  if v_count <> 0 then
    raise exception 'Abortado: hay % workouts con parent_workout_id apuntando al bloque 512.', v_count;
  end if;

  -- PASO 1 -- borrar el peldaño vi=2 (duplicado exacto de vi=1: no hay una
  -- escalera real que fingir inventando un segundo peldaño distinto). Sin
  -- filas que reapuntar (GUARDIA 3 ya lo confirmó): a diferencia del bloque
  -- 530, aquí no hace falta un paso previo de UPDATE.
  delete from workouts where id = 2596;

  -- PASO 2 -- corregir el peldaño vi=1 superviviente: nueva salida (ritmo
  -- Z3 real de N3 + descanso objetivo Z3, redondeado a 5s), MISMA dosis (8
  -- repes intactos), y marca de procedencia (source='llm_variation': no es
  -- autoría del coach, verificado contra el Excel).
  update workouts set
    description = '8x100Z3 c/2''15"',
    structure = '{"steps":[{"reps":8,"type":"repeat","children":[{"type":"interval","target":{"zone":"Z3"},"distance_m":100,"send_off_s":135}]}],"version":1}'::jsonb,
    source = 'llm_variation'
  where id = 2595;

  -- PASO 3 -- nota del bloque explicando la corrección y cerrando la
  -- pregunta de autoría (antes notes era NULL: nunca tuvo el aviso "PARA
  -- REVISIÓN DEL COACH" de los 9 generados, porque se leía como su bloque).
  update workout_blocks set notes =
    'CORREGIDO 2026-08-12 -- este bloque era el "ancla" histórica de la ' ||
    'familia (source NULL, se leía como del entrenador) y quedó sin tocar ' ||
    'en el arreglo anterior de los otros 9 niveles (mismo día, migración ' ||
    '20260812120000) porque esa autoría no estaba confirmada. Verificación ' ||
    'posterior contra Biblioteca de entrenamientos.xlsx (memoria del ' ||
    'proyecto entrenos-online, topic_key catalogo/bloque-512-y-bloques-sin-' ||
    'familia): la coordenada natación×Z3×desarrollo_activar no existe en ' ||
    'ninguna hoja del Excel, y la description original ("crol", sin ' ||
    'números) no pudo producir esta estructura por la única vía manual de ' ||
    'creación -- no es autoría directa del entrenador. Corregido con la ' ||
    'MISMA fórmula que los otros 9: salida = ritmo Z3 real de N3 ' ||
    '(level_thresholds.z4_pace_seconds=105s + banda Z3 de zone_definitions ' ||
    'vía computePaceZone de lib/zones.ts) + descanso objetivo Z3 ' ||
    '(restSecondsForRep(100,"Z3")=15s, lib/ai/swim/session-validity.ts), ' ||
    'redondeado a 5s. Salida vieja 1''45" (descanso implícito -12.6s a ' ||
    'ritmo Z3, inejecutable) -> salida nueva 2''15" (+17.4s a ritmo Z3, ' ||
    'sobre el piso investigado de 10s). Dosis (8 repes) SIN CAMBIOS. El 2º ' ||
    'peldaño (texto idéntico al 1º) se retiró: no había una escalera real ' ||
    'que preservar. Ver scripts/fix-swim-z3-rest-based-send-offs.ts para la ' ||
    'derivación completa.'
  where id = 512;
end $$;
