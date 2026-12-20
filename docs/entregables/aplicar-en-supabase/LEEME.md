# Qué pegar en el editor SQL de Supabase (proyecto nlxoxzvtykvjuzbwkubs)

Pega UNO A UNO, en este orden, y comprueba que cada uno acaba sin error antes de pasar al siguiente.

1. `1-validador2.sql` — privacidad: las insignias dejan de leer lesiones y cifras del grupo.
   Comprobado el 8-nov: NO está aplicada (la función private.grupo_estadisticas aún lee lesiones).
   La migración vive en la rama `claude/grupo-validador2` (commit 05395f8f), no en la rama actual.
2. `2-desnivel-y-hitos.sql` — claves `desnivel`, récords de desnivel, y convierte el 160 km en 150 km
   (contiene un `drop constraint` y un `delete` de duplicados, es normal).
3. `3-logros.sql` — claves de logros (gran fondo, brick, triatleta…). Redefine otra vez grupo_estadisticas.

4. `4-trainingpeaks.sql` — `private.grupo_estadisticas` lee TAMBIÉN las actividades de TrainingPeaks
   (`trainingpeaks_activities`, el histórico de quien viene de allí) y no cuenta dos veces la misma sesión
   si está en las dos tablas (regla de `emparejarTp`: mismo día + misma familia + duración a 10 % o 180 s).
   Sin él, los récords y logros de esos atletas salen a cero («Aún sin 1 km» con nados de 2 km).
   Va DESPUÉS de la 3 (parte de la función viva de esa migración). Copia idéntica: `supabase/migrations/20261108142000_grupo_estadisticas_con_trainingpeaks.sql`.

7. `7-metas-trainingpeaks.sql` — las metas mensuales del grupo (`private.grupo_mes_atleta`) cuentan TAMBIÉN las actividades de
   TrainingPeaks, sin duplicar la misma sesión (regla de `emparejarTp`) ni una sesión ya hecha del plan. Sin él, un atleta con
   1,7 h de natación del histórico de TP sale con 0 km en la meta de natación. Solo redefine esa función (idéntica firma);
   se puede pegar sola. Las referencias de un mes ya abierto están congeladas y no cambian. Copia idéntica:
   `supabase/migrations/20261108150000_metas_con_trainingpeaks.sql`. Probada en PGlite (`lib/grupo-social/migracion-metas-con-trainingpeaks.test.ts`).

8. `8-rendimiento.sql` — arregla los `canceling statement due to statement timeout` (57014) de Nexo (/analitica, /calendario, /actividades):
   las policies de `trainingpeaks_activities`, `trainingpeaks_mmp` e `intervals_activity_details` llamaban a funciones POR FILA; ahora
   el predicado se evalúa una vez por consulta (1.000 filas de TP: 389 ms -> ~10 ms). Mismas filas visibles. Parte en SELECT +
   INSERT/UPDATE/DELETE las policies `ALL` del entrenador y borra un índice redundante. Se puede pegar sola; lleva su REVERTIR al final.
   Copia idéntica: `supabase/migrations/20261108160000_rendimiento_timeouts.sql`.

9. `9-picos.sql` — precalcula y GUARDA las marcas/picos de /analitica de Nexo (tabla `athlete_picos` + 3 funciones). Hoy cada visita lee todo el
   histórico con streams (~2.100 bloques de disco, ~17 MB, ~920 ms para el atleta más pesado): es lo que gasta el Disk IO Budget del plan FREE.
   Con ella la visita normal lee UNA fila pequeña (clave de invalidación: ~220 bloques) y solo se recalcula cuando entra una actividad nueva
   o cambia el día. Incluye también `activity_sparklines` (las miniaturas del feed de Actividades: 30 streams completos por visita, ~690 bloques
   -> una lectura de 30 filas pequeñas). RLS: el atleta lee la suya, el entrenador las de sus atletas; nadie escribe por la tabla (solo por funciones que comprueban el
   dueño). Se puede pegar sola (redefine, idénticas, las `fn_mis_atletas_*` de la 8); la app funciona igual sin ella (calcula como antes), pero
   hasta aplicarla no ahorra nada. Lleva su REVERTIR al final. Copia idéntica: `supabase/migrations/20261108170000_picos_persistidos.sql`.
   Probada en PGlite (`lib/actividades/picos-persistidos.migracion.test.ts`). Después de aplicarla, desplegar Nexo (`entrenos-atleta`).
   Guía de qué mirar en el panel: `docs/qa/GUIA-presupuesto-disco-supabase.md`.

10. `10-sugerencias.sql` — TEMPORAL: «Mandar una mejora» de Nexo (tabla `nexo_sugerencias`: fallos e ideas de los atletas, máx. 10 por
   atleta y día, RLS atleta = las suyas / entrenador = las de sus atletas, se borran con su cuenta). Se puede pegar sola (usa las
   `fn_mis_atletas_*` de la 8, ya en producción). Sin ella, la pantalla de Nexo dice que no se ha podido enviar y /sugerencias del
   entrenador sale vacía con aviso. Copia idéntica: `supabase/migrations/20261109100000_nexo_sugerencias.sql`; probada en PGlite
   (`lib/sugerencias/migracion-sugerencias.test.ts`). Para QUITARLA: `10-sugerencias-QUITAR.sql` (borra las sugerencias) después de
   retirar el código de los dos repos (`QUITAR-SUGERENCIAS.md`).

11. `11-metas-insignias-avisos-historial.sql` — metas mensuales del grupo, FASE 2: claves de insignia `meta_mes_*` («Meta del mes») y
   `record_grupo_*` («Récord del grupo») en el CHECK de `grupo_insignias`; «Mes récord» con LA medición de las metas
   (`private.grupo_estadisticas` saca los meses de `private.grupo_mes_atleta`: Total + `por_deporte`; parte de la versión VIVA, la de la 4,
   comprobada el 9-nov por md5); `grupo_metas_hitos` (cron), avisos de meta sin repetir (motivos `meta_mes`/`record_grupo` en
   `grupo_avisos_enviados` + `grupo_metas_avisos_marcar`) y `grupo_metas_historial` (la hoja de detalle de Nexo). Contiene dos
   `drop constraint` (los CHECK que se amplían), es normal. Va DESPUÉS de la 7 (ya aplicada). Copia idéntica:
   `supabase/migrations/20261109110000_metas_insignias_avisos_historial.sql`; probada en PGlite sobre toda la cadena
   (`lib/grupo-social/migracion-metas-fase2.test.ts`). Después: desplegar `entrenos-online` (el cron que otorga y avisa) y Nexo.
   Sin ella, el cron sigue otorgando lo de siempre (las metas se saltan) y Nexo no enseña la hoja con meses anteriores.
   `11b-metas-zonas-APAGADA.sql` — OPCIONAL, no cambia nada visible: deja preparadas las metas por zonas (columnas `zonas_min`,
   permiso propio `aporta_zonas` apagado y `private.grupo_mes_zonas`) tras el parámetro `metas_zonas_activas = 0`. Pégala solo cuando
   se decida construir la fase de zonas (ver DISENO §11). Copia idéntica: `supabase/migrations/20261109120000_metas_zonas_preparada_apagada.sql`.

12. `12-avisos-metas.sql` — metas mensuales del grupo: los dos avisos push que faltaban. «Empujón» (últimos 5 días del mes, meta por
   detrás pero alcanzable, uno por atleta y mes, nunca a excluidos, de descarga o sin compartir) y cierre del mes (días 1-7, aparte
   del aviso de insignias, sin cifras de nadie). Parámetros nuevos `metas_aviso_empujon` / `metas_aviso_cierre` (1 = encendido; para
   apagar uno: `update private.grupo_social_parametros set valor = 0 where clave = 'metas_aviso_empujon';`) y `metas_empujon_*`;
   motivos `empujon_mes`/`cierre_mes` en `grupo_avisos_enviados` (un `drop constraint` y un `drop index` que se recrean ampliados, es
   normal); `grupo_metas_avisos_marcar` acepta los cuatro motivos; nuevas `grupo_metas_avisos_estado` y `grupo_metas_avisos_parametros`
   (solo el cron, con el secreto). Va DESPUÉS de la 11 (el 9-nov ya estaba viva en producción: `grupo_metas_avisos_marcar` y el CHECK
   coinciden). Copia idéntica: `supabase/migrations/20261109130000_metas_avisos_empujon_cierre.sql`; probada en PGlite sobre toda la
   cadena (`lib/grupo-social/migracion-metas-fase2.test.ts`). Sin ella el cron sigue igual (sin empujón ni cierre). Ningún aviso sale
   mientras falten las claves VAPID en el Vercel del entrenador (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`).

13. `13-consentimientos.sql` — RGPD (auditoría 10-nov, R-01/R-03/R-08): los consentimientos del atleta en UN sitio, la tabla
   `consentimientos` (términos, salud e «IA con mis datos de salud», con versión, texto literal, fecha, origen y retirada; nunca se
   reescribe una fila) y la vista `consentimientos_vigentes`. RLS: el atleta lee y AÑADE los suyos (dar o retirar), el entrenador
   solo lee los de sus atletas. Migra el «sí» de salud de las altas de antes; `enviar_alta` de 5 argumentos (la nueva Nexo) y la de 4
   (la desplegada) escriben aquí. Al borrar una ficha su prueba queda BLOQUEADA 3 años (invisible) y la quita
   `consentimientos_purgar` (secreto `rgpd_purga`). Va después de todo lo del alta (ya en producción); se puede pegar sola. Copia
   idéntica: `supabase/migrations/20261110100000_consentimientos.sql`; probada en PGlite (`lib/consentimientos/migracion-consentimientos.test.ts`).
   Sin ella: Nexo no pide nada al entrar y la IA del entrenador NO ve la salud de nadie. Después: desplegar las dos apps.

14. `14-derechos.sql` — RGPD (auditoría 10-nov, R-05/R-06): al borrar un atleta se BORRAN los mensajes del copiloto que leyeron sus datos
   (su id en herramientas, citas o texto) y su nombre completo se cambia por «[atleta borrado]» en el resto (mensajes, títulos, voz,
   propuestas); redefine `private.rgpd_borrar_atleta_interno` (lo demás del borrado, igual). Y `rgpd_mis_datos_privados`: «Descargar mis
   datos» de Nexo lee las tablas que el atleta no ve con su sesión (lesiones, ajustes por lesión, avisos del grupo recibidos…), solo lo
   suyo y por páginas. No toca la prueba del consentimiento (la conserva la 13), pero da al cron (`anon` + secreto) el permiso para
   `consentimientos_purgar`, que la 13 no daba: sin él la prueba no se purgaría nunca a los 3 años. Va DESPUÉS de la 13. Copia idéntica: `supabase/migrations/20261110110000_derechos_copiloto_y_descarga.sql`;
   probada en PGlite junto a la 13 (`lib/rgpd/migracion-derechos.test.ts`). Sin ella: el borrado sigue como hoy y la descarga marca esas
   secciones como «aún no activada». Después: desplegar Nexo.

15. `15-grupo-chat.sql` — EL CHAT DEL GRUPO (spec `docs/specs/grupo-chat/DISENO.md`, decisiones del 11-nov): tablas
   `grupo_chat_mensajes`, `grupo_chat_lecturas`, `grupo_citas` (horario fijo y quedadas) y `grupo_citas_excepciones`; columnas
   `athlete_group_members.chat_silenciado_*` y `grupo_social_ajustes.chat_avisos`; RLS rápida con `fn_mis_grupos_ids` /
   `fn_mis_grupos_gestionados_ids`; RPC `grupo_chat_*`, `grupo_citas_*`, `grupo_push_destinos_chat` y la purga `grupo_chat_purgar`
   (secreto `rgpd_purga`); la tabla entra en Realtime. FUNDE EL TABLÓN: cada entrada pasa a mensaje fijado del entrenador y se
   QUITAN `grupo_tablon`, `grupo_tablon_*` y `grupo_push_destinos_grupo` (los `drop` son a propósito). Va DESPUÉS de la 14 (y de
   la 12, por el CHECK de motivos que amplía). Copia idéntica: `supabase/migrations/20261111100000_grupo_chat.sql`; probada en
   PGlite (`lib/grupo-chat/migracion-grupo-chat.test.ts`). Después: desplegar LAS DOS apps (sin ella el chat sale como «aún no
   activado» y el tablón deja de verse; desplegar sin pegarla deja el tablón oculto hasta pegarla) y añadir el cron
   `/api/cron/grupo-vispera` (va en `vercel.json`).

16. `16-lesiones.sql` — LA RECUPERACIÓN DE UNA LESIÓN (decisión del 12-nov, `docs/specs/lesiones/REVISION.md` §3.1): columnas
   `athlete_injuries.recuperacion_pedida_en` y `recuperacion_rechazada_en`; RPC `fn_me_he_recuperado` («Me he recuperado» /
   «Deshacer» del atleta, solo en su lesión abierta, con `fn_mis_atletas_ids`); un trigger que deja poner la petición solo al atleta y
   el «Aún no» solo a su entrenador; y `fn_mis_lesiones()` devuelve las dos fechas (se recrea: el `drop function` es a propósito).
   No cierra nada ni toca el plan. Aditiva; va después de todo lo de lesiones (ya en producción). Copia idéntica:
   `supabase/migrations/20261112100000_lesiones_recuperacion.sql`; probada en PGlite (`lib/athletes/lesiones/migracion-recuperacion.test.ts`).
   Sin ella: Nexo no enseña «Me he recuperado» y el entrenador no ve peticiones; lo demás sigue igual. Después: desplegar las dos apps.

17. `17-metas-rendimiento.sql` — METAS DEL MES: lectura ~10× más barata y SIN escrituras. `private.grupo_metas_calculo` con CTE
   materializadas y una sola medición (en producción ejecutaba `grupo_mes_atleta` 19 veces: ~55.000 búferes y 350 ms por lectura
   → ~6.000); `grupo_metas_mes` y `grupo_metas_detalle` pasan a STABLE y ya no abren el mes (si no está abierto, calculan la foto
   de ahora sin escribir); `private.grupo_metas_foto` / `grupo_metas_refs_foto` (LA foto, que usa también `grupo_metas_abrir`);
   `grupo_metas_hitos` y `grupo_metas_historial` redefinidas (mismo resultado), y NUEVA `grupo_metas_abrir_mes(secreto)`, que el cron
   diario `/api/cron/grupo` llama para abrir el mes en curso. Mismos resultados que antes. Va DESPUÉS de la 11 y la 12 (y de la 7).
   Copia idéntica: `supabase/migrations/20261115100000_metas_rendimiento.sql`; probada en PGlite (`lib/grupo-social/migracion-metas-rendimiento.test.ts`,
   antes = después, y los casos de las tres pruebas de metas anteriores). Después: desplegar la app del entrenador (el cron la llama;
   desplegado sin ella, solo registra un error y sigue; pegada sin desplegar, el mes lo siguen abriendo `grupo_metas_hitos` y
   `grupo_metas_avisos_estado` del cron, y hasta entonces las lecturas enseñan la foto de ahora). Nexo no cambia de llamadas.

18. `18-insignias-dificultad.sql` — LA ESCALERA DE LAS INSIGNIAS (15-nov, `docs/specs/grupo-social/insignias/DIFICULTAD.md`): amplía
   el CHECK de `grupo_insignias.clave` con `racha_16` y `racha_52` (rachas 4 · 8 · 16 · 26 · 52; `racha_12` se queda para las ya
   ganadas). Nada más: ni funciones ni datos; no quita ni reescribe ninguna insignia ganada. Va después de la 11 (parte de su CHECK
   de 33 claves); es independiente de la 17. Copia idéntica: `supabase/migrations/20261115120000_insignias_dificultad.sql`; probada
   en PGlite (`lib/grupo-social/migracion-insignias-dificultad.test.ts`). Después: desplegar LAS DOS apps (umbrales nuevos en
   `parametros.ts`, espejo). Sin ella, el cron no puede guardar `racha_16`/`racha_52` (esa pasada registra el error); lo demás sigue.

19. `19-mis-rutas.sql` — «MIS RUTAS» DE NEXO (18-nov, `docs/specs/mis-rutas/DISENO.md`): tabla NUEVA `athlete_routes` (las rutas
   guardadas del atleta: GPX o pueblos de paso, forma simplificada, como mucho 50) con RLS de solo el propio atleta (el patrón de
   `athlete_weather_places`) y dos triggers (el tope y `updated_at`). SOLO CREA, sin un `drop`: vale por el MCP. Independiente de
   todo lo demás. Copia idéntica: `supabase/migrations/20261118100000_mis_rutas.sql`; probada en PGlite
   (`lib/athletes/migracion-mis-rutas.test.ts`). Sin ella, Nexo enseña «Aún no se pueden guardar rutas» y no se rompe.

20. `20-actividad-trazas.sql` — LA TRAZA RESUMIDA DE CADA ACTIVIDAD CON GPS (18-nov, «Mis rutas» fase 2, etapa F0,
   `docs/specs/mis-rutas/FASE2-MAPA-3D.md` §9): tabla NUEVA `actividad_trazas` (una fila por actividad con recorrido: polilínea +
   canales acumulados por vértice + caja indexada; ~8,5 KB por hora de salida) con RLS del patrón rápido (el atleta, las suyas; su
   entrenador, las de sus atletas; nunca el grupo) y la RPC `icu_traida_traza` para la traída sin sesión (secreto `icu_traida`, ya
   registrado). SOLO CREA, sin un `drop`: vale por el MCP; vuelve a declarar idénticas `fn_mis_atletas_ids` y
   `fn_mis_atletas_gestionados_ids`. Necesita las tablas `intervals_activities` y `trainingpeaks_activities` (ya están).
   Independiente de la 19. Copia idéntica: `supabase/migrations/20261118110000_actividad_trazas.sql`; probada en PGlite
   (`lib/actividades/migracion-actividad-trazas.test.ts`). Sin ella, las apps traen actividades igual y no guardan traza; el mapa
   de Nexo (`/rutas/mapa`) pinta solo las trazas de TrainingPeaks. DESPUÉS de aplicarla y de desplegar las dos apps, UNA vez, las
   actividades ya guardadas: `npm run trazas:rellenar` (en seco: enseña cuántas y cuánto ocupan) y luego
   `npm run trazas:rellenar -- --apply --backup=trazas-copia.json` (deshacer: `-- --deshacer=trazas-copia.json`).

21. `21-segmentos.sql` — SEGMENTOS Y SUS PASOS (18-nov, «Mis segmentos» de Nexo, paso 1, `docs/specs/mis-rutas/MIS-SEGMENTOS.md` §9):
   tablas NUEVAS `segmentos` (un trozo de terreno con UN dueño —el atleta o el entrenador—, su forma como la de `athlete_routes`,
   como mucho 100 por atleta y 300 por entrenador) y `segmento_pasos` (cada vez que un atleta lo recorre; clave foránea a
   `actividad_trazas`), con RLS del patrón rápido (el atleta, los suyos; su entrenador los VE y no los cambia; nunca el grupo),
   cuatro triggers (tope, `updated_at`, versión —cambiar la forma o la tolerancia borra los pasos— y coherencia del paso) y cuatro
   funciones: `segmento_pasos_reemplazar` (con sesión) y, para la traída sin sesión (secreto `icu_traida`, ya registrado),
   `icu_traida_segmentos`, `icu_traida_trazas_recientes` e `icu_traida_pasos`. SOLO CREA, sin un `drop`: vale por el MCP. VA DESPUÉS
   DE LA 20 (clave foránea a `actividad_trazas` y sus dos funciones `fn_mis_atletas_*`). Copia idéntica:
   `supabase/migrations/20261119100000_mis_segmentos.sql`; probada en PGlite (`lib/segmentos/migracion-mis-segmentos.test.ts`).
   Sin ella, Nexo dice «Aún no se pueden guardar segmentos» y la traída no mide nada (no es un error). Después: desplegar LAS DOS apps
   (Nexo, las pantallas; la del entrenador, el cron que mide lo que llega).

22. `22-segmentos-del-entrenador.sql` — EL ATLETA VE LOS SEGMENTOS DE SU ENTRENADOR (19-nov, «Segmentos» paso 3a,
   `docs/specs/mis-rutas/MIS-SEGMENTOS.md` §9.8, decisión D2): UNA función (`fn_mis_entrenadores_ids`, el patrón de
   `fn_mis_atletas_ids`) y UNA policy de LECTURA más en `segmentos` (`segmentos_athlete_select_del_entrenador`). No cambia quién
   escribe ni toca `segmento_pasos`: cada atleta sigue viendo SOLO sus pasos. SOLO CREA, sin un `drop` ni un `delete`: vale por el
   MCP. VA DESPUÉS DE LA 21. Copia idéntica: `supabase/migrations/20261119110000_segmentos_del_entrenador.sql`; probada en PGlite
   (`lib/segmentos/migracion-segmentos-del-entrenador.test.ts`). Sin ella, Nexo no enseña los segmentos del entrenador (lee cero
   filas, no es un error); la app del entrenador no la necesita. Da igual el orden con el despliegue.

23. `23-trazas-de-la-importacion.sql` — EL SELLO DE LA IMPORTACIÓN EN LAS TRAZAS (19-nov, reimportar los .FIT de TrainingPeaks,
   `docs/specs/mis-rutas/REIMPORTAR-FIT-TP.md` §6, paso R1): UNA columna (`actividad_trazas.importacion_id uuid` NULL, con clave
   foránea a `tp_importaciones` en cascada) y UN índice parcial. Con ella la importación de `/athletes/importar` guarda el recorrido
   (la traza resumida, `tp-<uuid>`) de cada salida de bici y carrera al aire libre y «Deshacer» lo borra por ese sello (con sus pasos
   por segmentos, en cascada). Vacía en las trazas de intervals.icu: ninguna fila existente cambia. SOLO AÑADE, sin un `drop` ni un
   `delete`: vale por el MCP. VA DESPUÉS DE LA 20. Copia idéntica:
   `supabase/migrations/20261119120000_actividad_trazas_importacion.sql`; probada en PGlite
   (`lib/importacion-tp/migracion-trazas-importacion.test.ts`). Sin ella, la importación sigue como antes y NO guarda recorridos (lo
   dice en la tarjeta de cada atleta y en el resultado). APLICAR ANTES de volver a soltar los ZIP.

24. `24-preparar-carrera.sql` — «PREPARAR CARRERA», la capa de datos (27-nov, `docs/specs/preparar-carrera/DISENO.md`; legal en
   `docs/legal/preparar-carrera/`): el CATÁLOGO COMÚN `carreras_catalogo` (lo lee cualquiera, también sin sesión; lo escriben el
   entrenador y el importador) y `carreras.catalogo_id` (opcional: la carrera del calendario apunta a su ficha); la PETICIÓN pública
   sin cuenta `peticiones_informe` (sin confirmar hasta el enlace del correo, 72 h; tramo de edad; respuestas en tramos, sin salud);
   la lista comercial aparte `destinatarios_comerciales` (LSSI 21) con su lista de exclusión y el registro de envíos (en `private`);
   los informes `informes_carrera` (atleta o petición; lo de la IA aparte y sin identidad; versión y D-7); tres columnas en
   `consentimientos` (`peticion_id`, `destinatario_id`, `confirmado_en`) y sus disparadores de bloqueo; el límite de peticiones en la
   base y el INTERRUPTOR del formulario, APAGADO (`formulario_publico_activo = 0`); y las RPC. SOLO CREA, sin un `drop` ni un
   `delete`: vale por el MCP. Copia idéntica: `supabase/migrations/20261127100000_preparar_carrera.sql`; probada en PGlite con la 25
   (`lib/preparacion-carrera/migracion-preparar-carrera.test.ts`). DESPUÉS (OBLIGATORIO, aún sin hacer en producción): registrar el secreto
   `select private.set_webhook_secret('preparar_carrera', '<secreto de 24+>');` (el mismo valor que `PREPARAR_CARRERA_DB_SECRET`
   del servidor que llame) y, cuando se quiera, cargar el catálogo: `npm run catalogo-carreras:importar` (en seco) y luego
   `-- --apply`. Sin ella, nada cambia: el código nuevo dice «sin activar».

25. `25-preparar-carrera-a-mano.sql` — LA PARTE QUE PEGA EL DUEÑO de «Preparar carrera» (el MCP la rechaza): AMPLÍA los CHECK de
   `consentimientos` (tipos `informe_carrera` y `comunicaciones_entrenador`, origen `formulario_publico`, «de alguien» con petición
   o lista; los cuatro `drop constraint` son a propósito; no cambia ninguna fila) y crea las funciones que BORRAN: la purga del cron
   RGPD `preparar_carrera_purgar` (secreto `rgpd_purga`, ya registrado) y las tres del enlace del correo (`peticion_informe_borrar`,
   `peticion_informe_baja_comercial`, `destinatario_comercial_baja`). VA DESPUÉS DE LA 24. Copia idéntica:
   `supabase/migrations/20261127110000_preparar_carrera_a_mano.sql`. Sin ella, el formulario no puede guardar (falla entero) y el
   cron RGPD registra «sin activar» para «Preparar carrera». Después: desplegar la app del entrenador (el cron) y Nexo («Mis datos»).
   El formulario sigue APAGADO hasta el visto bueno legal (`docs/legal/preparar-carrera/CHECKLIST.md`).

26. `26-entorno-y-logistica.sql` — ENTORNO Y LOGÍSTICA (28-nov, «Preparar carrera», `docs/specs/preparar-carrera/DISENO-chatbot-y-entorno.md`):
   la columna `carreras_catalogo.logistica` (salida y meta con sus coordenadas, dorsal, feria, consigna, cajones, transporte) y la tabla
   `carreras_entorno` con hoteles, supermercados, atracciones, farmacias, urgencias, estaciones, aparcamientos, fuentes y parques de
   alrededor de la salida (o de la sede si aún no se sabe dónde es: columna `referencia`), sacados de OpenStreetMap (ODbL: lo que los
   muestre lleva «© OpenStreetMap contributors»). El entorno se lee igual que su carrera del catálogo (sin sesión, lo de las visibles;
   el entrenador, todo); solo lo escribe `service_role`. SOLO CREA, sin un `drop` ni un `delete`: vale por el MCP. VA DESPUÉS DE LA 24.
   Copia idéntica: `supabase/migrations/20261128100000_entorno_y_logistica.sql`; probada en PGlite
   (`lib/preparacion-carrera/migracion-entorno.test.ts`). DESPUÉS, en este orden y primero en seco: `npm run catalogo-carreras:importar`
   (trae `logistica` de los ficheros), `npm run catalogo-carreras:importar -- --coordenadas` (pone salida y meta), y
   `npm run entorno-carreras:importar` (mide desde la salida); cada uno luego con `-- --apply`.

27. `27-chat-carrera.sql` — «PREGÚNTALE A TU CARRERA», el chat de Nexo sobre un informe (28-nov, `DISENO-chatbot-y-entorno.md` §2, §5
   y §7.3): tabla `chat_carrera_mensajes` (preguntas y respuestas con citas, herramientas, modelo y coste; el atleta lee las suyas, el
   entrenador NO —decisión P5— y nadie escribe con sesión), el tope `max_chat_por_atleta_dia` = 20 en `private.informes_parametros`
   (20 preguntas de la persona —sumando todas sus fichas de atleta— en las últimas 24 h, decisión P2) y dos RPC: `chat_carrera_preguntar` (el atleta: suyo y listo, el tope, guarda la
   pregunta y da el historial corto) y `chat_carrera_responder` (el servidor de Nexo, secreto `preparar_carrera`). OJO: ese secreto
   NO está registrado en producción (revisión del 28-nov; la 24 solo dice que hay que registrarlo). ANTES de que funcionen los
   informes y el chat, el dueño ejecuta en el SQL Editor
   `select private.set_webhook_secret('preparar_carrera', '<valor de PREPARAR_CARRERA_DB_SECRET>');` (el mismo valor que
   `PREPARAR_CARRERA_DB_SECRET` en los servidores que llaman; sin él, la base rechaza el secreto y no se guarda ni un informe ni una respuesta). SOLO CREA, sin un `drop` ni un `delete`: vale por el MCP. VA DESPUÉS DE LA 24 (no necesita la 26). Copia idéntica:
   `supabase/migrations/20261128120000_chat_carrera.sql`; probada en PGlite con la 27b (`lib/preparacion-carrera/migracion-chat-carrera.test.ts`).
   Sin ella, Nexo dice «El chat aún no está disponible». Después: desplegar Nexo (necesita `OPENAI_API_KEY` y `PREPARAR_CARRERA_DB_SECRET`).
   `27b-chat-carrera-a-mano.sql` — LA PARTE QUE PEGA EL DUEÑO (el MCP la rechaza: lleva un `delete` en una función): la purga
   `chat_carrera_purgar` del cron RGPD (secreto `rgpd_purga`, ya registrado) borra las conversaciones de más de 30 días
   (`DIAS_CHAT_CARRERA`, `lib/rgpd/plazos.ts`, decisión P1). VA DESPUÉS DE LA 27. Copia idéntica:
   `supabase/migrations/20261128130000_chat_carrera_a_mano.sql`. Sin ella, el cron registra «sin activar» para el chat y las
   conversaciones solo se van con su informe. Después: desplegar la app del entrenador (el cron).

28. `28-seguridad-formulario.sql` — SEGURIDAD DEL FORMULARIO PÚBLICO de «Preparar carrera» (28-nov,
   `docs/specs/preparar-carrera/SEGURIDAD-FORMULARIO.md` S-01, S-03, S-13, S-16): `informe_publico_solicitar` con los contadores
   EN CASCADA (la huella de IP cuenta cada intento; el correo y el GLOBAL solo cuentan peticiones válidas: antes una sola IP
   cerraba el formulario a todos durante el día), «ya_pedida» con el id de la petición (Nexo enseña la misma pantalla y le
   manda su enlace a ese correo), la forma del correo más estricta (`private.preparar_correo_valido`, la misma que
   `correoValido` de `modelo.ts`) y repetir una petición sin confirmar ya NO anula la anterior (columnas `pendientes` y
   `confirmacion_casillas`; `informe_publico_confirmar` confirma la ficha que se pulsa con SUS respuestas y SOLO SUS casillas).
   SOLO CREA Y REEMPLAZA, sin un `drop` ni un `delete`: vale por el MCP. VA DESPUÉS DE LA 24 Y LA 25. Copia idéntica:
   `supabase/migrations/20261128140000_seguridad_formulario.sql`; probada en PGlite encima de la 24 y la 25
   (`lib/preparacion-carrera/migracion-preparar-carrera.test.ts`, «los arreglos de SEGURIDAD-FORMULARIO.md»). Pegarla ANTES de
   encender la página pública. Nexo ya va con ella (hora firmada, BotID, IP por /64): sin ella, «ya pedida» sale como un
   error genérico y no se manda el enlace.

29. `29-chat-por-ficha.sql` — EL CHAT DE LA CARRERA POR FICHA, SIN APP (28-nov, SEGURIDAD-FORMULARIO.md S-19, decisión D6):
   la tabla `chat_ficha_mensajes` (nadie la lee ni la escribe con sesión ni como `anon`; se va con su petición), el
   interruptor `chat_ficha_activo` = 0 (APAGADO) y los topes `max_chat_ficha_por_peticion_dia` = 10,
   `max_chat_ficha_global_dia` = 200 y `max_chat_ficha_gasto_usd_dia` = 2 (en `private.informes_parametros`, a calibrar), y
   tres RPC con el secreto `preparar_carrera`: `chat_ficha_preguntar`, `chat_ficha_responder` y `chat_ficha_historial`. SOLO
   CREA, sin un `drop` ni un `delete`: vale por el MCP. VA DESPUÉS DE LA 24 (no necesita la 27). Copia idéntica:
   `supabase/migrations/20261128150000_chat_por_ficha.sql`; probada en PGlite (`lib/preparacion-carrera/migracion-chat-carrera.test.ts`,
   «el chat por FICHA»). Nexo todavía no tiene la ruta: es la base preparada.

30. `30-motor-unico.sql` — EL MOTOR ÚNICO de «Preparar carrera» (28-nov, `docs/specs/preparar-carrera/MOTOR-UNICO.md` §3-§4,
   decisiones D1, D6, D11, D12): el expediente (`informes_carrera`) gana dueño, tipo (personal o guía), solicitud, rechazo con
   motivo, etiqueta del externo, modo de la D-7 y `entregas_n`; tres tablas nuevas, `informes_carrera_versiones` (borradores e
   historial, contenido inmutable), `informes_carrera_enmiendas` (lo que cambia el entrenador; solo se añade) e
   `informes_carrera_entregas`, que solo lee el entrenador dueño; y las RPC del ciclo (pedir → generar → revisar → aprobar →
   ENTREGAR; la persona solo ve lo entregado). `informe_carrera_pedir` e `informe_carrera_guardar` pasan a dar «retirada»: pegarla
   cuando las dos apps lleven el motor nuevo. SOLO CREA Y REEMPLAZA, sin un `drop` ni un `delete`: vale por el MCP. VA DESPUÉS DE
   LA 24-29. Copia idéntica: `supabase/migrations/20261128160000_motor_unico.sql`; probada en PGlite con la 30b
   (`lib/preparacion-carrera/migracion-motor-unico.test.ts`). La cabecera del fichero tiene las firmas de todas las RPC.
   `30b-motor-unico-a-mano.sql` — LA PARTE QUE PEGA EL DUEÑO (el MCP la rechaza): quita el CHECK viejo `informes_carrera_un_dueno`
   (el `drop constraint` es a propósito: el nuevo, `informes_carrera_destino`, ya lo puso la 30; hoy hay 0 filas) y la purga RGPD
   `preparar_carrera_purgar` borra también las guías y los externos 30 días después de su carrera. VA DESPUÉS DE LA 30. Copia
   idéntica: `supabase/migrations/20261128170000_motor_unico_a_mano.sql`. Sin ella, lanzar una guía o un externo da
   «falta_a_mano»; lo de los atletas de Nexo funciona igual.

31. `31-seguridad-motor-unico.sql` — LO QUE CERRÓ LA BATERÍA DE ATAQUES del 28-nov contra «Preparar carrera» y
   «Competiciones»: (1) el catálogo común ya no lo cambia cualquier entrenador con su sesión (se quita `insert, update` a
   `authenticated`; lo escribe solo el script del dueño con la clave de servicio, y en producción ninguna ficha se ha
   editado con sesión); (2) los enlaces del catálogo (`fuentes`, `cortes.url`, `logistica.*.url`) solo https (hoy están
   todos bien); (3) el atleta ya no enlaza su petición a una ficha OCULTA; (4) el visto bueno previo de la D-7 deja de valer
   si el atleta cambió de entrenador. SOLO CREA, REEMPLAZA Y QUITA PERMISOS, sin `drop` ni `delete`: vale por el MCP. VA
   DESPUÉS DE LA 30. Copia idéntica: `supabase/migrations/20261128180000_seguridad_motor_unico.sql`; probada en PGlite
   (`lib/preparacion-carrera/migracion-ataques.test.ts`: cada arreglo se ataca con y sin ella).

32. `32-seguridad-fase2.sql` — SEGURIDAD, FASE 2 de la batería de ataques (28-nov): (1) el cerrojo de revisión (2 h)
   también en `informe_aprobar`, `informe_version_descartar` e `informe_version_abrir` con sesión: nadie aprueba, descarta
   ni regenera lo que otro entrenador está revisando (el cron de D-7, con secreto, sí rehace); error `tomada_por_otro`;
   (2) `informe_entregar` por correo con `ok` declarado por el ENTRENADOR exige la prueba del envío en
   `private.preparar_envios` de la última hora (error `sin_prueba_de_envio`) y no la duplica; (3) el chat con sesión gana
   un tope GLOBAL de preguntas (`max_chat_global_dia` = 1000) y uno de GASTO de IA (`max_chat_gasto_usd_dia` = 5 $), en las
   últimas 24 h y A CALIBRAR; pasado uno, `tope_global` (Nexo lo enseña con un 429). SOLO CREA Y REEMPLAZA, sin `drop`
   ni `delete`: vale por el MCP. VA DESPUÉS DE LA 27 Y DE LA 30 (mejor, después de la 31). Copia idéntica:
   `supabase/migrations/20261128190000_seguridad_fase2.sql`; probada en PGlite (`migracion-ataques.test.ts`, «G»).

33. `33-d7-contexto.sql` — LA D-7 QUE SALE SOLA y LOS PARÁMETROS DE LAS ENMIENDAS (28-nov, `MOTOR-UNICO.md` §3.3 y §3.5):
   (1) nueva `informe_d7_contexto` (solo con el secreto `preparar_carrera`): le da al cron de D-7 lo que la RLS no le deja
   leer sin sesión, el modo de la D-7, la estructura ENTREGADA y las enmiendas vigentes. Sin ella, toda D-7 se queda «por
   revisar»; con ella, la de un atleta de Nexo con «sale sola si no cambia» y sin cambio material sale sola, con la nota y
   los textos del entrenador (si él tocó alguna enmienda después de aprobar, se queda por revisar). (2) `informe_enmendar`
   (misma firma) guarda también los parámetros que son una banda o una tabla por distancia (bandas de R1, días de R5, % de
   FTP de R9; antes solo números) y apunta bien el «antes» (lo buscaba en minúsculas y salía vacío). SOLO CREA Y REEMPLAZA,
   sin `drop` ni `delete`: vale por el MCP. VA DESPUÉS DE LA 30 (no toca nada de la 31 ni de la 32). Copia idéntica:
   `supabase/migrations/20261128200000_d7_contexto.sql`; probada en PGlite con y sin ella
   (`lib/preparacion-carrera/migracion-d7-contexto.test.ts`). Después: desplegar `entrenos-online` (el cron la usa).

34. `34-ciclo-arreglos.sql` — LOS ARREGLOS DEL CICLO que encontró la revisión del motor único (28-nov, `MOTOR-UNICO.md`
   §3.2-§3.5, D1, D6, D12): (1) la D-7 que sale sola ya no tira una versión APROBADA SIN ENTREGAR ni una PETICIÓN NUEVA
   del atleta (D6) entregando lo de antes: `informe_d7_contexto` gana `pendiente_posterior` y `informe_aprobar_previa`
   se niega con `pendiente_posterior` (se queda por revisar); (2) rechazar una petición nueva (D12) ya no para la D-7 de
   lo ya entregado; (3) `informe_aprobar` (y la previa) solo aceptan la versión con las enmiendas vigentes: mismas
   entradas, cifras y lo de la IA, y cada texto, ocultación y nota sale de la versión o de una enmienda (error
   `final_no_valido (…)`); (4) una versión en error ya no deja el expediente en «Error» para siempre: al abrir la
   siguiente pasa a `sustituida` (el disparador lo permite); (5) el motivo del rechazo ya no toma una fecha
   («12-12-2026») por un teléfono. SOLO CREA Y REEMPLAZA, sin `drop` ni `delete`: vale por el MCP. VA DESPUÉS DE LA 30,
   31, 32 Y 33 (reemplaza funciones de las cuatro: si después se vuelve a pegar una de ellas, hay que volver a pegar
   esta). Copia idéntica: `supabase/migrations/20261128210000_ciclo_arreglos.sql`; probada en PGlite sobre la cadena
   24 → 34, cada arreglo con y sin ella (`lib/preparacion-carrera/migracion-ciclo-arreglos.test.ts`). Después:
   desplegar `entrenos-online` (el cron de D-7 lee `pendiente_posterior`).

35. `35-motor-rol-prueba.sql` — EL MOTOR ADMITE LA CUENTA DE PRUEBA (QA de Competiciones, 29-nov, B1): con el rol `prueba`
   no se podía lanzar, generar, enmendar, aprobar, entregar, rechazar ni leer nada («No tienes acceso a este informe.»),
   porque `informe_carrera_lanzar`, `private.informe_es_del_entrenador` (todas las RPC del entrenador de la 30 a la 34 y la
   RLS de versiones, enmiendas y entregas) y la política `informes_carrera_dueno_select` pedían `fn_is_coach_or_admin()`.
   Pasan a `fn_es_entrenador()` (coach, admin o prueba), como el resto de la app: lo que cada cuenta ve lo sigue aislando
   `coach_id = auth.uid()`, así que la de prueba solo toca SUS atletas y SUS expedientes. Al entrenador real no le cambia
   nada. SOLO CREA Y REEMPLAZA (el `alter policy` no borra nada): vale por el MCP. VA DESPUÉS DE LA 30 → 34. Copia idéntica:
   `supabase/migrations/20261129100000_motor_rol_prueba.sql`; probada en PGlite sobre la cadena 24 → 35
   (`lib/preparacion-carrera/migracion-rol-prueba.test.ts`).

36. `36-productos-nutricion.sql` — LOS PRODUCTOS DE NUTRICIÓN y LAS RESPUESTAS DE LAS TOMAS (29-nov,
   `docs/specs/preparar-carrera/NUTRICION-TOMAS.md` §1): (1) tabla nueva `productos_nutricion`, el catálogo común de geles,
   bebidas, barritas y gominolas con sus cifras POR UNIDAD, su fuente, su fecha, si está verificado y la discrepancia
   entre fuentes; la lee cualquiera (solo lo activo; el entrenador, todo), la escriben el entrenador o el admin y
   `service_role`, y nadie la borra con sesión (se desactiva); (2) `private.productos_elegidos_validos` y
   `private.producto_nombre_libre_valido`: la respuesta `productos` (hasta 6, del catálogo o escritos por la persona, con
   nombre filtrado: sin correo, enlace ni teléfono); (3) `private.informes_respuestas_validas` (REEMPLAZA la de la 24, mismo
   cuerpo) acepta `cafeina_quiere`, `cafeina_probada` y `productos`. Las RPC no cambian. SOLO CREA Y REEMPLAZA, sin `drop`
   ni `delete`: vale por el MCP. VA DESPUÉS DE LA 24 (si se vuelve a pegar la 24, hay que volver a pegar esta). Copia
   idéntica: `supabase/migrations/20261129120000_productos_nutricion.sql`; probada en PGlite sobre la cadena 24 → 35
   (`lib/preparacion-carrera/migracion-productos.test.ts`). Después: `npm run catalogo:productos-nutricion` (en seco) y,
   revisado, `-- --apply` (24 productos y el `productos_ref` de la Maratón de Valencia 2026).

37. `37-chat-lo-ve-el-entrenador.sql` — EL ENTRENADOR LEE EL CHAT DE SU ATLETA y LA MARCA DE LA IA (29-nov, decisión P-2;
   `docs/legal/preparar-carrera/VALIDACION-DATOS.md` §7 y §9): (1) policy nueva `chat_carrera_mensajes_entrenador_select`:
   el entrenador lee el hilo de «Pregúntale a tu carrera» de SUS atletas, pero SOLO los mensajes posteriores a que ESE
   atleta aceptara la política nueva (`terminos-2026-11-29.1` o posterior en `consentimientos`; Nexo se la pide al entrar);
   lo anterior sigue siendo solo del atleta; (2) columna GENERADA `generado_por_ia` (RIA art. 50.2): true en lo que redactó
   Claude y pasó el validador, false en lo de reglas, la de salud y «eso no lo tengo». Las RPC no cambian. SOLO CREA Y
   REEMPLAZA, sin `drop` ni `delete` (el `add column if not exists` solo añade): vale por el MCP. VA DESPUÉS DE LA 27.
   **Pegarla DESPUÉS de desplegar Nexo con la política `privacidad-2026-11-29.1`** (si no, nadie habrá aceptado la versión
   nueva y el entrenador no verá nada, que es lo correcto pero inútil). Copia idéntica:
   `supabase/migrations/20261129130000_chat_lo_ve_el_entrenador.sql`; probada en PGlite
   (`lib/preparacion-carrera/migracion-chat-lo-ve-el-entrenador.test.ts`). Después: desplegar `entrenos-online` (pestaña
   «Chat» del expediente).

38. `38-mapa-base.sql` — EL MAPA DEL RECORRIDO (29-nov, `docs/specs/preparar-carrera/MAPA-RECORRIDO.md`): columna nueva
   `carreras_catalogo.mapa_base` (jsonb, opcional, solo un objeto y como mucho 512 KB), la base del mapa de OpenFreeMap ya
   dibujada de cada carrera. La lee quien lee la fila (la RLS de siempre); nadie con sesión escribe. SOLO AÑADE: vale por el
   MCP. Copia idéntica: `supabase/migrations/20261129140000_carreras_mapa_base.sql`; probada en PGlite
   (`lib/preparacion-carrera/migracion-mapa-base.test.ts`). Sin ella las apps funcionan igual (sin mapa). Después:
   `scripts/catalogo/perfiles-de-desnivel.ts --datos=<carpeta>` (en seco; deja `mapas.json` e `informe.txt`) y, revisado,
   `--apply` (escribe `extra.altimetria.<tramo>.trazado` y `mapa_base`). Cada pasada pide como mucho 3.000 teselas a
   OpenFreeMap (sus condiciones): con más carreras, por tandas con `--claves`.

39. `39-d7-revisar-y-encargo.sql` — LOS ARREGLOS LEGALES DEL MOTOR Y DEL ENTRENADOR (29-nov,
   `docs/legal/preparar-carrera/VALIDACION-DATOS.md` §11 y las decisiones del dueño de `AUDITORIA-2026-11.md`): (1) la D-7,
   `revisar` por defecto (P-1): `informe_aprobar` sin modo pone `revisar` y la columna `d7_modo` se fija en `revisar` (las
   filas que ya tienen modo no se tocan); (2) `private.producto_nombre_libre_valido` rechaza un nombre libre con salud o
   dieta («gluten», «lactosa», «vegan»…; art. 9, la misma lista que `productos.ts`); (3) el ENCARGO DEL TRATAMIENTO (art. 28):
   tabla `encargos_del_entrenador` (versión, texto y fecha; nadie la cambia ni la borra con sesión), RPC `encargo_aceptar` y
   **sin el encargo vigente aceptado `informe_carrera_lanzar` no lanza** (`sin_encargo`); (4) el EXTERNO: tramo de edad
   (`18_o_mas` · `14_a_17`; con menos de 14, no), `p_adulto` que cuadre y la casilla «Esta persona me lo ha pedido y la he
   informado» con su versión, guardados en el expediente (columnas `externo_edad`, `externo_aviso_version`,
   `externo_aviso_at`). SOLO CREA, AÑADE Y REEMPLAZA, sin `drop` ni `delete`: vale por el MCP. VA DESPUÉS DE LA 36. Copia
   idéntica: `supabase/migrations/20261129150000_d7_revisar.sql`; probada en PGlite sobre la cadena 24 → 36
   (`lib/preparacion-carrera/migracion-d7-revisar.test.ts`). **Pegarla con la app del entrenador ya desplegada** (si no, la
   Lanzar vieja no manda el tramo ni la casilla y los externos fallan) y, nada más pegarla, **aceptar el encargo en Ajustes ›
   Cuenta**: hasta entonces no se lanza ningún informe.

40. `40-productos-variantes.sql` — LOS PRODUCTOS POR MARCA → PRODUCTO → SABOR (29-nov, decisión del dueño sobre el
   selector; `docs/specs/preparar-carrera/NUTRICION-TOMAS.md` §1.1 y §4): cuatro columnas nuevas en `productos_nutricion`,
   cada fila sigue siendo UNA variante (sus cifras, su verificación): `producto` (el nombre comercial sin el sabor),
   `sabor` (el de la variante; null si las cifras no cambian con el sabor), `sabores` (los que comparten la fila, hasta 12)
   y `color` (#rrggbb del dibujo, de la tabla de colores del sabor de `lib/preparacion-carrera/productos-variantes.ts`; el
   dibujo es nuestro, ninguna foto de la marca), con sus CHECK (la de los sabores, por
   `private.productos_sabores_validos`) y un índice por marca y producto. `clave`, `nombre`, la RLS, los permisos, las RPC
   y los validadores de las respuestas NO cambian (las respuestas siguen citando una fila por `ref`). SOLO AÑADE Y CREA,
   sin `drop` ni `delete`: vale por el MCP. VA DESPUÉS DE LA 36. Copia idéntica:
   `supabase/migrations/20261129160000_productos_variantes.sql`; probada en PGlite sobre la 36
   (`lib/preparacion-carrera/migracion-productos-variantes.test.ts`). Sin ella las dos apps funcionan igual (leen sin las
   columnas nuevas y el selector va por marca y nombre). Después: `npm run catalogo:productos-nutricion` (en seco: dice
   nuevos / cambian / iguales con el fichero nuevo de 108 variantes) y, revisado, `-- --apply` (sin la 40, `--apply` se para).

41. `41-formulario-sin-correo.sql` — EL FORMULARIO PÚBLICO SIN CORREO (30-nov, decisión del dueño: «directamente en
   pantalla»; legal en `docs/legal/preparar-carrera/VALIDACION-DATOS.md` §12). (1) RPC nueva `informe_publico_pedir`: la
   petición queda EN FIRME al enviarla, con sus casillas, el EXPEDIENTE del entrenador (sale en Competiciones como
   «Solicitado») y la ficha del enlace personal, que Nexo enseña en pantalla; `informe_publico_solicitar` e
   `informe_publico_confirmar` quedan RETIRADAS (responden `retirada`). (2) El correo es opcional: solo con el aviso
   (apagado mientras no haya proveedor) o con «Avisos de Nexo» (18+, APARTE en `destinatarios_comerciales`, SIN VERIFICAR:
   columna nueva `correo_verificado_at`; la petición guarda solo `comercial_id`). (3) LÍMITES más duros si siguen en su valor
   de partida: IP 3/hora y 6/día, global 30/hora y 120/día. (4) `peticion_informe_ver`, `peticion_informe_baja_comercial` e
   `informe_entregar` (la petición se entrega también por `nexo` = en su enlace) reemplazadas. (5) Disparador: al borrarse
   una petición, su alta SIN VERIFICAR en la lista se va con ella. SOLO CREA, AÑADE Y REEMPLAZA, sin `drop`; lleva UN `delete`
   dentro de la función del disparador: si el MCP lo rechaza, pegarla en el SQL Editor. VA DESPUÉS DE LA 40. Copia idéntica:
   `supabase/migrations/20261130100000_formulario_sin_correo.sql`; probada en PGlite sobre la cadena 24 → 40
   (`lib/preparacion-carrera/migracion-formulario-sin-correo.test.ts`). **Pegarla junto con el despliegue de Nexo que llama a
   `informe_publico_pedir`** (el Nexo viejo llamaría a las retiradas). La página sigue APAGADA (`formulario_publico_activo = 0`).

42. `42-generacion-colgada.sql` — LA GENERACIÓN QUE SE QUEDA COLGADA y «NUEVA VERSIÓN» (30-nov; el informe de Carla, v4
   `generando` desde las 17:20 UTC: la IA contestó en 21 s, pero sus `cifras` pasaban del CHECK de 16 KB y la versión no se
   marcaba como fallida; el código ya lo hace). (1) RPC `informe_version_dar_por_fallida(informe, n, minutos)`: el
   entrenador da por perdida SU versión que lleva más de `minutos` (≥ 5; la app usa 10) `generando` → `error`
   («abandonada»), para «Reintentar». (2) RPC `informe_respuestas_nuevas(informe, respuestas)`: «Nueva versión» de lo
   entregado (las respuestas pasan a ser la petición; lo entregado no se toca; con una versión abierta, `hay_borrador`).
   (3) `private.informes_versiones_colgadas(minutos, simular, informe)`: para el dueño, en el SQL Editor; EN SECO por
   defecto. **Para la v4 de Carla**, después de pegarla: primero
   `select * from private.informes_versiones_colgadas(10, true, '0316f32f-55cb-4f2a-8c12-bfa98d4c3145');` (lista) y, visto,
   `select * from private.informes_versiones_colgadas(10, false, '0316f32f-55cb-4f2a-8c12-bfa98d4c3145');` (la marca). Con la
   app nueva desplegada, basta «Reintentar» en su expediente. SOLO CREA Y REEMPLAZA funciones, sin `drop`, `delete` ni
   `alter table`: vale por el MCP. VA DESPUÉS DE LA 39 (no depende de la 40 ni de la 41). Copia idéntica:
   `supabase/migrations/20261130110000_generacion_colgada.sql`; probada en PGlite sobre la cadena 24 → 39
   (`lib/preparacion-carrera/migracion-generacion-colgada.test.ts`). Sin ella, «Reintentar» de una colgada y «Nueva versión»
   dicen «Falta activar el motor en la base» (lo demás funciona; `abrir` la sigue dando por perdida a los 15 minutos).
   El tope de `cifras` (16 KB), que se quedó corto, va APARTE en la 43 (lleva `drop constraint`).

43. `43-cifras-64kb.sql` — EL TOPE DE `cifras` SUBE DE 16 KB A 64 KB (30-nov). Con las tomas por marca·producto·sabor (la
   40) y la previsión hora a hora (`clima.horas`), las `cifras` de un informe personal no caben en 16 KB (la v3 de Carla
   ocupaba 13,5 KB; la v4 pasaba). Se sube y no se encoge: las `cifras` son lo que CONGELA la versión (los productos de
   las tomas con sus cifras, fuente y fecha, para leerla igual aunque cambie el catálogo); quitar lo prescindible daba
   2-3 KB y tocaba los pintores de las dos apps. Cambia el CHECK de `cifras` en `informes_carrera_versiones`
   (`informes_carrera_versiones_cifras_check`) y en `informes_carrera` (`informes_carrera_cifras_check`, porque al
   entregar se copian a la fila): el mismo CHECK con 65536. Nada más. **Lleva `drop constraint`: el MCP la rechaza;
   pegarla en el SQL Editor** (se puede pegar dos veces). VA DESPUÉS DE LA 42 (no depende de ella). Copia idéntica:
   `supabase/migrations/20261130120000_cifras_64kb.sql`; probada en PGlite sobre la cadena 24 → 39 y la 42
   (`lib/preparacion-carrera/migracion-cifras-64kb.test.ts`). **Pegarla ANTES de desplegar el entrenador** con
   `TOPES_DE_LA_VERSION.cifras = 65_536` (`lib/preparacion-carrera/motor/servidor.ts`): con el código nuevo y la base
   vieja, una versión de más de 16 KB se pagaría y la base la rechazaría (falla con su motivo, no se queda colgada).
   Después, la v4 de Carla: «Reintentar» en su expediente.

44. `44-correo-lo-envia-el-entrenador.sql` — «MARCAR COMO ENVIADO POR CORREO» FALLABA PARA TODOS (1-dic). La app
   apuntaba `correo` + `ok` y la base lo rechazaba: la guía y el externo solo admitían `pdf`, el atleta `nexo` o `pdf`, y
   un «ok» por correo del entrenador exige la prueba del envío de la 32 (`sin_prueba_de_envio`), que no existe porque el
   correo lo manda él desde su buzón (decisión del dueño, 29-nov). (1) Resultado NUEVO en
   `informes_carrera_entregas.resultado`: `enviado_por_entrenador` («lo envió el entrenador, sin prueba de envío»; el
   CHECK `informes_carrera_entregas_resultado_check`, con su nombre de siempre). (2) `informe_entregar`: ese resultado
   solo por `correo` y solo con la sesión del entrenador (el cron, no), para la GUÍA, el EXTERNO y el ATLETA (la petición
   pública no: su correo no lo ve él); pasa la versión a la fila (sale de «por enviar» a «Entregados», canal «Correo (lo
   envió el entrenador)») sin `notificado_at` ni prueba en `private.preparar_envios`; el «ok» sin prueba sigue
   rechazado. **Lleva `drop constraint`: el MCP la rechaza; pegarla en el SQL Editor** (se puede pegar dos veces). VA
   DESPUÉS DE LA 41. Copia idéntica: `supabase/migrations/20261201100000_correo_lo_envia_el_entrenador.sql`; probada en
   PGlite sobre la cadena 24 → 43 (`lib/preparacion-carrera/migracion-correo-del-entrenador.test.ts`: sin ella, el fallo
   en los tres casos). Con el código nuevo y la base vieja, el botón sigue fallando con su motivo (no apunta nada).

50. `50-nombre-del-formulario.sql` — EL NOMBRE DEL ENTRENADOR EN SU FORMULARIO PÚBLICO (1-dic). Nexo ponía en la
   portada, en «Responsable», en el texto de las casillas y en el enlace personal el nombre de UNA constante: con la 49
   (un formulario por entrenador) el segundo saldría con el nombre del primero. (1) `formularios_publicos.nombre`
   (2–80, sin saltos; null = su `display_name`); la de Borja, «Borja Langarica Gines». (2)
   `informe_publico_formulario(secreto, slug)` → `{ nombre }` si está encendida (la regla de la 49), si no null. (3)
   `peticion_informe_entrenador(secreto, ficha)` → el nombre del entrenador de esa petición (también apagado). Solo
   añade y crea: vale por el MCP; se puede pegar dos veces. **VA DESPUÉS DE LA 49 y ANTES de desplegar el Nexo
   nuevo**: con el Nexo nuevo y sin ella, la página del formulario da 404 (falla cerrada) y el enlace personal dice
   «tu entrenador». Copia idéntica: `supabase/migrations/20261201230000_nombre_del_formulario.sql`; probada en PGlite
   (`lib/preparacion-carrera/migracion-nombre-del-formulario.test.ts`).

51. `51-nombre-en-la-guia.sql` — EL NOMBRE DEL FORMULARIO TAMBIÉN EN LA GUÍA (2-dic). La guía (en la app y el script
   `--formulario`) firmaba con el `display_name` del perfil aunque el formulario de su QR firme con
   `formularios_publicos.nombre`. `formulario_publico_del_entrenador(coach)` devuelve además `nombre` (el de la tabla, sin
   caer al perfil: esa caída la hace la app). Solo reemplaza la función: vale por el MCP; se puede pegar dos veces. **VA
   DESPUÉS DE LA 50.** Con el código nuevo y sin ella, la guía firma con el perfil (como antes). Copia idéntica:
   `supabase/migrations/20261202090000_nombre_en_la_guia.sql`; probada en PGlite
   (`lib/preparacion-carrera/migracion-nombre-del-formulario.test.ts`, bloque 5).

52. `52-generar-al-recibir.sql` — «GENERAR Y ENTREGAR AL RECIBIR» (2-dic). Un interruptor POR ENTRENADOR,
   apagado por defecto (`formularios_publicos.entregar_al_recibir`), que él cambia en Competiciones
   (`formulario_publico_entregar_al_recibir`). Encendido, una petición pública de un ADULTO que vio el aviso (casilla
   `pc-cond-auto-…`) se genera y se entrega en su enlace sin revisar: `informe_auto_abrir` / `informe_auto_entregar`
   (solo con el secreto `preparar_carrera`), tope diario `max_entregas_automaticas_dia` (10) en
   `private.informes_automaticas`, historial (`informes_carrera_versiones.automatica`,
   `informes_carrera_entregas.motivo = entrega_automatica`), D-7 en `revisar`. Reemplaza
   `formulario_publico_del_entrenador` (la 51), `informe_publico_formulario` (la 50) y `peticion_informe_ver` (la 41)
   con dos campos más cada una. Solo añade, crea y reemplaza: vale por el MCP; se puede pegar dos veces. **VA DESPUÉS
   DE LA 51 y ANTES de desplegar las dos apps** (con el código nuevo y sin ella, el interruptor no sale y nada se
   entrega solo). Copia idéntica: `supabase/migrations/20261202120000_generar_al_recibir.sql`; probada en PGlite
   (`lib/preparacion-carrera/migracion-generar-al-recibir.test.ts` y, de punta a punta con la IA de mentira,
   `lib/preparacion-carrera/motor/al-recibir-de-punta-a-punta.test.tsx`). Legal: `docs/legal/preparar-carrera/VALIDACION-DATOS.md` §14.

55. `55-entrega-con-retraso.sql` — INTERRUPTOR GENERAL, ENTREGA CON RETRASO Y AVISO «YA ESTÁ LISTO» (3-dic). Parámetros
   `entregar_al_recibir_general` (0; **1 = encendido para todos los entrenadores que no hayan apagado el suyo**: su
   apagado manda, los menores siempre esperan) y `retraso_entrega_automatica_min` (120; 0–1440). Lo generado solo se
   valida al momento y se PROGRAMA (`informes_carrera_versiones.entregar_a`, `programada_final`, `programada_hash`); la
   entrega es PEREZOSA y la decide la base (`private.informe_auto_vencer`) cuando miran el enlace personal
   (`peticion_informe_ver`, ahora VOLATILE), la bandeja (`informe_auto_al_dia`) o el barrido (`informe_auto_vencidas`).
   El entrenador la detiene (`informe_auto_detener`). Aviso por correo, cifrado por la app y borrado al enviarlo:
   `private.informes_avisos_listo` + `informe_aviso_listo_guardar` / `_hecho` / `peticion_aviso_listo_quitar`.
   Reemplaza seis funciones de la 52. Con la batería de seguridad del 3-dic lleva además BD-46b (el entrenador puede
   aprobar él una versión automática detenida o tomada: rehace el CHECK `informes_carrera_versiones_automatica`) y
   BD-38b (`informe_publico_pedir` respeta la baja de «Avisos de Nexo»). **Lleva `drop constraint` (el del CHECK):
   el MCP la rechaza; SQL Editor.** Se puede pegar dos veces. **VA DESPUÉS DE LA 52 y ANTES de desplegar las dos apps** (con
   el código nuevo y sin ella, todo sigue como en la 52). Copia idéntica:
   `supabase/migrations/20261203120000_entrega_con_retraso.sql`; probada en PGlite
   (`lib/preparacion-carrera/migracion-entrega-con-retraso.test.ts` y, de punta a punta,
   `lib/preparacion-carrera/motor/al-recibir-con-retraso-de-punta-a-punta.test.tsx`). Encenderlo para todos:
   `update private.informes_parametros set valor = 1 where clave = 'entregar_al_recibir_general';`.
   **`55b-programador-aviso-listo.sql`: SOLO al activar el correo** (pg_cron + pg_net + dos secretos en Vault; pasos
   en su cabecera y en `docs/legal/preparar-carrera/VALIDACION-DATOS.md` §16.4). Legal: VALIDACION-DATOS §16.

56. `56-guias-publicas.sql` — EL ENLACE PÚBLICO DE LA GUÍA (4-dic). Crea el bucket de Storage PÚBLICO `guias` (15 MB,
   solo `text/html` y `application/pdf`), SIN ninguna política: solo escribe el `service_role` (el script
   `scripts/guia-carrera/generar.ts --publicar`/`--despublicar`); leer va por `/storage/v1/object/public/…`. Nexo sirve
   `guia.html` en `/preparar/guia/<dirección>/<carrera>` con su CSP. Sin `drop`: vale el MCP o el SQL Editor; se puede
   pegar dos veces (`on conflict do nothing`). Independiente de las demás; **antes del primer `--publicar`**. Copia
   idéntica: `supabase/migrations/20261204100000_guias_publicas.sql`; probada en PGlite
   (`lib/preparacion-carrera/migracion-guias-publicas.test.ts`).

58. `58-visitas-por-origen.sql` — LAS VISITAS POR ORIGEN (6-dic, campaña de Instagram). Tabla `private.preparar_visitas`
   (SOLO totales por página, dirección, carrera, origen `ig`/`wa`/`dm` y día de Madrid: sin IP, user-agent, cookie ni id)
   y la RPC `public.preparar_contar_visita` (secreto `preparar_carrera`), que llama el proxy de Nexo al abrir la guía o el
   formulario con `?o=`. Sin ella, Nexo no cuenta y la página sale igual. Sin `drop`: vale el MCP o el SQL Editor; se
   puede pegar dos veces. VA DESPUÉS DE LA 49. Copia idéntica: `supabase/migrations/20261206100000_visitas_por_origen.sql`.

59. `59-conocimiento-solo-su-dueno.sql` — EL CONOCIMIENTO DE UN ENTRENADOR SOLO LO CAMBIA ÉL (20-dic; pendiente de
   docs/PENDIENTES.md). Añade `knowledge_documents.coach_id` (null = catálogo global, que es TODO lo que hay hoy y sigue
   igual; por defecto `auth.uid()`, así que lo que cree un entrenador desde /knowledge queda a su nombre) y cambia las
   políticas `knowledge_*_write_coach`: admin todo; coach los globales y los suyos; nadie edita, reindexa ni borra el
   documento de otro. La LECTURA no cambia (todos los coach/admin). Sin `drop` (`alter policy`): vale el MCP o el SQL
   Editor; se puede pegar dos veces; lleva su VUELTA ATRÁS en la cabecera. Independiente de las demás (necesita
   `fn_is_coach_or_admin` y la 20261019180000, ya en producción). Comprobar después:
   `select policyname, qual from pg_policies where tablename in ('knowledge_documents','knowledge_chunks');`.
   Copia idéntica: `supabase/migrations/20261220100000_conocimiento_solo_su_dueno_lo_cambia.sql`; probada en PGlite
   (`lib/knowledge/migracion-conocimiento-dueno.test.ts`). Después: desplegar `entrenos-online` (avisa «es de otro
   entrenador» en vez de un error de RLS) y regenerar `lib/database.types.ts`.

Ya aplicada (no repetir): `20261108130000_metas_mensuales_grupo.sql` (metas mensuales).

Después: desplegar la app del entrenador (`entrenos-online`) — el cron que OTORGA las insignias vive ahí.
Copias idénticas en `supabase/migrations/` (2, 3 y 4); la 1 solo existe en la rama de arriba.
