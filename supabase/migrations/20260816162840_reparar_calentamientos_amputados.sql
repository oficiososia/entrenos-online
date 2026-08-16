-- Reparación de los DOS calentamientos amputados por el troceado histórico —
-- autorizada por el entrenador 2026-08-16 ("dale todo continuo sin parar hasta
-- cerrar esto"). APLICADA vía MCP como 20260816162840; este fichero es el
-- registro en el repo del SQL exacto.
--
-- Punto de partida: el agente de calentamientos (`entenderCalentamiento`)
-- detectó con su `notaDeFrontera` dos segmentos cuyo texto se quedó en la
-- CABECERA de la serie — `NxD/descanso"` sin el cuerpo que la sigue. Un barrido
-- por regex (`^\d+x\d+/\d+["″']?\s*$`) confirmó que son los ÚNICOS dos casos
-- del catálogo. Ambos se cotejaron contra la fuente cruda
-- (`../historico-tp/extraccion/y2526/calentamientos.json`, campo
-- `literal_sesion_completa`) y se restauran VERBATIM — ni una letra más de las
-- que él escribió.
--
-- Efecto que se corrige (verificado con `comprobarCalentamiento` antes y
-- después): la cabecera muda no declara zona, así que la escalera entera
-- aparecía SIN aproximación ante un principal Z2+ — un aviso rojo FALSO. Con el
-- texto restaurado, el tramo «100 prog Z3» vuelve a leer como aproximación y el
-- aviso desaparece; y el `8x50 25 Z8` recupera además su papel real de
-- activación (`swim_role` 'preset'), que el troceado había degradado a
-- preparación muda.
--
-- Solo dos UPDATE, cada uno con guarda sobre el texto amputado exacto: si
-- alguien lo hubiera tocado entre medias, la fila no se toca. Rollback: volver
-- a poner el texto de la guarda (y 'warmup' en el segundo), aunque eso
-- REABRIRÍA la amputación — está aquí solo como constancia.

update public.session_segments
   set custom_description = '2x400/10" 100Z1 - 100 prog Z3'
 where id = '44ef96fb-aaea-4146-b7f4-5f51d9cca5c6'
   and custom_description = '2x400/10"';

update public.session_segments
   set custom_description = '8x50/10" 25 Z8 - 25Z1',
       swim_role = 'preset'
 where id = '06c013f9-c683-4870-8695-266e9e78a887'
   and custom_description = '8x50/10"';
