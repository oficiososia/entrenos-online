-- APLICADA 2026-08-27 (versión 20260827154224). Comprobado contra la base el
-- 2026-08-29, corriendo las guardas de esta misma migración: **23 filas ya
-- tienen el valor NUEVO (acentuado) y 0 conservan el viejo**, y esas 23 llevan
-- `updated_at` del 2026-08-27. Son exactamente los 23 ejercicios que tocan los
-- 28 UPDATE de abajo. En la base pone «Sentadilla búlgara», con tilde.
--
-- La cabecera decía «PROPUESTA — NO APLICADA. Escrita el 2026-08-26 y sin
-- correr», y esa mentira LLEGABA A LA PANTALLA del entrenador: el aviso de
-- Biblioteca > Gimnasio (`components/library/gym-catalog-view.tsx`) le manda
-- aplicar `PROPUESTA_NO_APLICADA_20260826120000_gimnasio_ortografia.sql`, un
-- fichero que ya no existe con ese nombre y cuyo contenido está aplicado.
--
-- QUÉ HACE: pone las tildes que faltan en 28 textos del catálogo de
-- gimnasio (11 nombres y 17 avisos de ejecución), sobre 23 de los
-- 39 ejercicios. «Sentadilla bulgara» → «Sentadilla búlgara»,
-- «corrige asimetrias» → «corrige asimetrías». Ni una palabra cambia: solo
-- tildes y eñes.
--
-- POR QUÉ: esos textos van a la pantalla del entrenador y a la ficha del
-- atleta tal cual. El código ya está corregido (lib/strength/catalog.ts), así
-- que mientras esto no se aplique la base y el código divergen — y la
-- pantalla de Biblioteca > Gimnasio lo dice en su cabecera, contado.
--
-- SE PUEDE DESHACER: sí. El bloque de VUELTA ATRÁS del final devuelve cada
-- texto a su valor de hoy, con la misma guarda.
--
-- IDEMPOTENTE: cada UPDATE lleva `and <campo> = <literal viejo>`. Correrla dos
-- veces no hace nada la segunda, y si el entrenador ya editó ese texto a mano
-- la migración NO lo pisa: la guarda no casa y la fila se queda como está.
--
-- SOBRE LA RESIEMBRA: 20260807065810 hace
-- `on conflict (code) do update set name, note, regimen`. Como esta migración
-- lleva marca de tiempo POSTERIOR, un replay completo aplica primero el seed y
-- después esta, y el resultado es el correcto. Reaplicar SOLO el seed sí
-- revierte las tildes.
--
-- CÓMO SE REGENERA: npx tsx --tsconfig scripts/eval/tsconfig.json \
--   scripts/eval/_gym-migracion-ortografia.ts (archivo 2026-10-11-scripts-versionados)

begin;

update public.strength_exercises set note = 'El movimiento principal del plan. Profundidad hasta paralelo o algo más, sin perder la curva lumbar.', updated_at = now()
  where code = 'sentadilla_trasera' and note = 'El movimiento principal del plan. Profundidad hasta paralelo o algo mas, sin perder la curva lumbar.';
update public.strength_exercises set note = 'Enseña el patrón antes de cargarlo. Solo adaptación anatómica.', updated_at = now()
  where code = 'sentadilla_goblet' and note = 'Ensena el patron antes de cargarlo. Solo adaptacion anatomica.';
update public.strength_exercises set name = 'Sentadilla búlgara', updated_at = now()
  where code = 'sentadilla_bulgara' and name = 'Sentadilla bulgara';
update public.strength_exercises set note = 'Unilateral: corrige asimetrías que la sentadilla bilateral esconde.', updated_at = now()
  where code = 'sentadilla_bulgara' and note = 'Unilateral: corrige asimetrias que la sentadilla bilateral esconde.';
update public.strength_exercises set name = 'Step-up al cajón', updated_at = now()
  where code = 'step_up_cajon' and name = 'Step-up al cajon';
update public.strength_exercises set note = 'Fuera de conversión: la carga excéntrica no se convierte a potencia sin coste de fatiga.', updated_at = now()
  where code = 'peso_muerto' and note = 'Fuera de conversion: la carga excentrica no se convierte a potencia sin coste de fatiga.';
update public.strength_exercises set note = 'Recorrido corto, tensión en isquios. El más rentable de la cadena posterior para el corredor.', updated_at = now()
  where code = 'peso_muerto_rumano' and note = 'Recorrido corto, tension en isquios. El mas rentable de la cadena posterior para el corredor.';
update public.strength_exercises set note = 'Extensión de cadera con poca carga lumbar: entra bien en semanas de mucho volumen aeróbico.', updated_at = now()
  where code = 'hip_thrust' and note = 'Extension de cadera con poca carga lumbar: entra bien en semanas de mucho volumen aerobico.';
update public.strength_exercises set name = 'Puente de glúteo', updated_at = now()
  where code = 'puente_gluteo' and name = 'Puente de gluteo';
update public.strength_exercises set name = 'Curl femoral nórdico', updated_at = now()
  where code = 'curl_femoral_nordico' and name = 'Curl femoral nordico';
update public.strength_exercises set note = 'Excéntrico puro de isquios. Muy exigente: empezar con recorrido asistido.', updated_at = now()
  where code = 'curl_femoral_nordico' and note = 'Excentrico puro de isquios. Muy exigente: empezar con recorrido asistido.';
update public.strength_exercises set name = 'Elevación de talones de pie', updated_at = now()
  where code = 'elevacion_talones_pie' and name = 'Elevacion de talones de pie';
update public.strength_exercises set name = 'Elevación de talones sentado', updated_at = now()
  where code = 'elevacion_talones_sentado' and name = 'Elevacion de talones sentado';
update public.strength_exercises set note = 'Con rodilla flexionada entra el sóleo, que es el que sostiene la zancada de fondo.', updated_at = now()
  where code = 'elevacion_talones_sentado' and note = 'Con rodilla flexionada entra el soleo, que es el que sostiene la zancada de fondo.';
update public.strength_exercises set name = 'Elevación de talones a una pierna', updated_at = now()
  where code = 'elevacion_talones_una_pierna' and name = 'Elevacion de talones a una pierna';
update public.strength_exercises set name = 'Salto al cajón', updated_at = now()
  where code = 'salto_cajon' and name = 'Salto al cajon';
update public.strength_exercises set note = 'Subir saltando y BAJAR andando: la caída es la que acumula daño excéntrico.', updated_at = now()
  where code = 'salto_cajon' and note = 'Subir saltando y BAJAR andando: la caida es la que acumula dano excentrico.';
update public.strength_exercises set note = 'Sin material. Máxima intención en cada salto; si baja la altura, se corta la serie.', updated_at = now()
  where code = 'cmj' and note = 'Sin material. Maxima intencion en cada salto; si baja la altura, se corta la serie.';
update public.strength_exercises set note = 'Solo con base pliométrica previa. Contacto con el suelo lo más corto posible.', updated_at = now()
  where code = 'drop_jump' and note = 'Solo con base pliometrica previa. Contacto con el suelo lo mas corto posible.';
update public.strength_exercises set note = 'La entrada más barata a la pliometría: rigidez de tobillo con carga baja.', updated_at = now()
  where code = 'salto_comba' and note = 'La entrada mas barata a la pliometria: rigidez de tobillo con carga baja.';
update public.strength_exercises set note = 'En fuerza máxima y mantenimiento se LASTRA; ahí el %1RM se calcula sobre peso corporal + lastre.', updated_at = now()
  where code = 'dominada' and note = 'En fuerza maxima y mantenimiento se LASTRA; ahi el %1RM se calcula sobre peso corporal + lastre.';
update public.strength_exercises set name = 'Jalón al pecho', updated_at = now()
  where code = 'jalon_pecho' and name = 'Jalon al pecho';
update public.strength_exercises set note = 'Antiextensión. Glúteo apretado; si la lumbar cede, se corta la serie.', updated_at = now()
  where code = 'plancha_frontal' and note = 'Antiextension. Gluteo apretado; si la lumbar cede, se corta la serie.';
update public.strength_exercises set note = 'Antiflexión lateral. La que sostiene la pelvis en la zancada.', updated_at = now()
  where code = 'plancha_lateral' and note = 'Antiflexion lateral. La que sostiene la pelvis en la zancada.';
update public.strength_exercises set note = 'Antirrotación. Con goma si no hay polea.', updated_at = now()
  where code = 'pallof_press' and note = 'Antirrotacion. Con goma si no hay polea.';
update public.strength_exercises set name = 'Tirón con gomas (nado)', updated_at = now()
  where code = 'tiron_gomas_nado' and name = 'Tiron con gomas (nado)';
update public.strength_exercises set name = 'Rotación externa de hombro', updated_at = now()
  where code = 'rotacion_externa_hombro' and name = 'Rotacion externa de hombro';
update public.strength_exercises set note = 'Preventivo de manguito rotador. Carga mínima, control máximo.', updated_at = now()
  where code = 'rotacion_externa_hombro' and note = 'Preventivo de manguito rotador. Carga minima, control maximo.';

-- Comprobación: cuántas filas quedan con el texto viejo. Debe dar 0.
-- select count(*) from public.strength_exercises where
--   (code = 'sentadilla_trasera' and note = 'El movimiento principal del plan. Profundidad hasta paralelo o algo mas, sin perder la curva lumbar.')
--   or (code = 'sentadilla_goblet' and note = 'Ensena el patron antes de cargarlo. Solo adaptacion anatomica.')
--   or (code = 'sentadilla_bulgara' and name = 'Sentadilla bulgara')
--   or (code = 'sentadilla_bulgara' and note = 'Unilateral: corrige asimetrias que la sentadilla bilateral esconde.')
--   or (code = 'step_up_cajon' and name = 'Step-up al cajon')
--   or (code = 'peso_muerto' and note = 'Fuera de conversion: la carga excentrica no se convierte a potencia sin coste de fatiga.')
--   or (code = 'peso_muerto_rumano' and note = 'Recorrido corto, tension en isquios. El mas rentable de la cadena posterior para el corredor.')
--   or (code = 'hip_thrust' and note = 'Extension de cadera con poca carga lumbar: entra bien en semanas de mucho volumen aerobico.')
--   or (code = 'puente_gluteo' and name = 'Puente de gluteo')
--   or (code = 'curl_femoral_nordico' and name = 'Curl femoral nordico')
--   or (code = 'curl_femoral_nordico' and note = 'Excentrico puro de isquios. Muy exigente: empezar con recorrido asistido.')
--   or (code = 'elevacion_talones_pie' and name = 'Elevacion de talones de pie')
--   or (code = 'elevacion_talones_sentado' and name = 'Elevacion de talones sentado')
--   or (code = 'elevacion_talones_sentado' and note = 'Con rodilla flexionada entra el soleo, que es el que sostiene la zancada de fondo.')
--   or (code = 'elevacion_talones_una_pierna' and name = 'Elevacion de talones a una pierna')
--   or (code = 'salto_cajon' and name = 'Salto al cajon')
--   or (code = 'salto_cajon' and note = 'Subir saltando y BAJAR andando: la caida es la que acumula dano excentrico.')
--   or (code = 'cmj' and note = 'Sin material. Maxima intencion en cada salto; si baja la altura, se corta la serie.')
--   or (code = 'drop_jump' and note = 'Solo con base pliometrica previa. Contacto con el suelo lo mas corto posible.')
--   or (code = 'salto_comba' and note = 'La entrada mas barata a la pliometria: rigidez de tobillo con carga baja.')
--   or (code = 'dominada' and note = 'En fuerza maxima y mantenimiento se LASTRA; ahi el %1RM se calcula sobre peso corporal + lastre.')
--   or (code = 'jalon_pecho' and name = 'Jalon al pecho')
--   or (code = 'plancha_frontal' and note = 'Antiextension. Gluteo apretado; si la lumbar cede, se corta la serie.')
--   or (code = 'plancha_lateral' and note = 'Antiflexion lateral. La que sostiene la pelvis en la zancada.')
--   or (code = 'pallof_press' and note = 'Antirrotacion. Con goma si no hay polea.')
--   or (code = 'tiron_gomas_nado' and name = 'Tiron con gomas (nado)')
--   or (code = 'rotacion_externa_hombro' and name = 'Rotacion externa de hombro')
--   or (code = 'rotacion_externa_hombro' and note = 'Preventivo de manguito rotador. Carga minima, control maximo.');

commit;

-- ─────────────────────────────────────────────────────────────────────────
-- VUELTA ATRÁS — descomentar y correr para dejarlo como estaba.
-- ─────────────────────────────────────────────────────────────────────────
-- begin;
-- update public.strength_exercises set note = 'El movimiento principal del plan. Profundidad hasta paralelo o algo mas, sin perder la curva lumbar.', updated_at = now()
--   where code = 'sentadilla_trasera' and note = 'El movimiento principal del plan. Profundidad hasta paralelo o algo más, sin perder la curva lumbar.';
-- update public.strength_exercises set note = 'Ensena el patron antes de cargarlo. Solo adaptacion anatomica.', updated_at = now()
--   where code = 'sentadilla_goblet' and note = 'Enseña el patrón antes de cargarlo. Solo adaptación anatómica.';
-- update public.strength_exercises set name = 'Sentadilla bulgara', updated_at = now()
--   where code = 'sentadilla_bulgara' and name = 'Sentadilla búlgara';
-- update public.strength_exercises set note = 'Unilateral: corrige asimetrias que la sentadilla bilateral esconde.', updated_at = now()
--   where code = 'sentadilla_bulgara' and note = 'Unilateral: corrige asimetrías que la sentadilla bilateral esconde.';
-- update public.strength_exercises set name = 'Step-up al cajon', updated_at = now()
--   where code = 'step_up_cajon' and name = 'Step-up al cajón';
-- update public.strength_exercises set note = 'Fuera de conversion: la carga excentrica no se convierte a potencia sin coste de fatiga.', updated_at = now()
--   where code = 'peso_muerto' and note = 'Fuera de conversión: la carga excéntrica no se convierte a potencia sin coste de fatiga.';
-- update public.strength_exercises set note = 'Recorrido corto, tension en isquios. El mas rentable de la cadena posterior para el corredor.', updated_at = now()
--   where code = 'peso_muerto_rumano' and note = 'Recorrido corto, tensión en isquios. El más rentable de la cadena posterior para el corredor.';
-- update public.strength_exercises set note = 'Extension de cadera con poca carga lumbar: entra bien en semanas de mucho volumen aerobico.', updated_at = now()
--   where code = 'hip_thrust' and note = 'Extensión de cadera con poca carga lumbar: entra bien en semanas de mucho volumen aeróbico.';
-- update public.strength_exercises set name = 'Puente de gluteo', updated_at = now()
--   where code = 'puente_gluteo' and name = 'Puente de glúteo';
-- update public.strength_exercises set name = 'Curl femoral nordico', updated_at = now()
--   where code = 'curl_femoral_nordico' and name = 'Curl femoral nórdico';
-- update public.strength_exercises set note = 'Excentrico puro de isquios. Muy exigente: empezar con recorrido asistido.', updated_at = now()
--   where code = 'curl_femoral_nordico' and note = 'Excéntrico puro de isquios. Muy exigente: empezar con recorrido asistido.';
-- update public.strength_exercises set name = 'Elevacion de talones de pie', updated_at = now()
--   where code = 'elevacion_talones_pie' and name = 'Elevación de talones de pie';
-- update public.strength_exercises set name = 'Elevacion de talones sentado', updated_at = now()
--   where code = 'elevacion_talones_sentado' and name = 'Elevación de talones sentado';
-- update public.strength_exercises set note = 'Con rodilla flexionada entra el soleo, que es el que sostiene la zancada de fondo.', updated_at = now()
--   where code = 'elevacion_talones_sentado' and note = 'Con rodilla flexionada entra el sóleo, que es el que sostiene la zancada de fondo.';
-- update public.strength_exercises set name = 'Elevacion de talones a una pierna', updated_at = now()
--   where code = 'elevacion_talones_una_pierna' and name = 'Elevación de talones a una pierna';
-- update public.strength_exercises set name = 'Salto al cajon', updated_at = now()
--   where code = 'salto_cajon' and name = 'Salto al cajón';
-- update public.strength_exercises set note = 'Subir saltando y BAJAR andando: la caida es la que acumula dano excentrico.', updated_at = now()
--   where code = 'salto_cajon' and note = 'Subir saltando y BAJAR andando: la caída es la que acumula daño excéntrico.';
-- update public.strength_exercises set note = 'Sin material. Maxima intencion en cada salto; si baja la altura, se corta la serie.', updated_at = now()
--   where code = 'cmj' and note = 'Sin material. Máxima intención en cada salto; si baja la altura, se corta la serie.';
-- update public.strength_exercises set note = 'Solo con base pliometrica previa. Contacto con el suelo lo mas corto posible.', updated_at = now()
--   where code = 'drop_jump' and note = 'Solo con base pliométrica previa. Contacto con el suelo lo más corto posible.';
-- update public.strength_exercises set note = 'La entrada mas barata a la pliometria: rigidez de tobillo con carga baja.', updated_at = now()
--   where code = 'salto_comba' and note = 'La entrada más barata a la pliometría: rigidez de tobillo con carga baja.';
-- update public.strength_exercises set note = 'En fuerza maxima y mantenimiento se LASTRA; ahi el %1RM se calcula sobre peso corporal + lastre.', updated_at = now()
--   where code = 'dominada' and note = 'En fuerza máxima y mantenimiento se LASTRA; ahí el %1RM se calcula sobre peso corporal + lastre.';
-- update public.strength_exercises set name = 'Jalon al pecho', updated_at = now()
--   where code = 'jalon_pecho' and name = 'Jalón al pecho';
-- update public.strength_exercises set note = 'Antiextension. Gluteo apretado; si la lumbar cede, se corta la serie.', updated_at = now()
--   where code = 'plancha_frontal' and note = 'Antiextensión. Glúteo apretado; si la lumbar cede, se corta la serie.';
-- update public.strength_exercises set note = 'Antiflexion lateral. La que sostiene la pelvis en la zancada.', updated_at = now()
--   where code = 'plancha_lateral' and note = 'Antiflexión lateral. La que sostiene la pelvis en la zancada.';
-- update public.strength_exercises set note = 'Antirrotacion. Con goma si no hay polea.', updated_at = now()
--   where code = 'pallof_press' and note = 'Antirrotación. Con goma si no hay polea.';
-- update public.strength_exercises set name = 'Tiron con gomas (nado)', updated_at = now()
--   where code = 'tiron_gomas_nado' and name = 'Tirón con gomas (nado)';
-- update public.strength_exercises set name = 'Rotacion externa de hombro', updated_at = now()
--   where code = 'rotacion_externa_hombro' and name = 'Rotación externa de hombro';
-- update public.strength_exercises set note = 'Preventivo de manguito rotador. Carga minima, control maximo.', updated_at = now()
--   where code = 'rotacion_externa_hombro' and note = 'Preventivo de manguito rotador. Carga mínima, control máximo.';
-- commit;
