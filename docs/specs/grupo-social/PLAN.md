# El grupo, sección social (estilo clubes de Strava)

Encargo del 1-nov-2026. Que el atleta se entere de lo que hace su grupo, con
insignias, rankings, aplausos, comentarios y un tablón del entrenador, **con
consentimiento previo**, y que motive a todos (no solo a los de arriba).

## Sus decisiones (encuesta del 1-nov)

| Pregunta | Respuesta |
|---|---|
| Dónde vive en Nexo | La pestaña **Coach** pasa a ser la sección social **«Grupo»**; el chat con el entrenador queda dentro como segunda vista |
| Comparar | **Varios rankings**, pensados para que motiven al resto |
| Interacción | Aplausos con aviso · Tablón del entrenador · Aviso al ganar insignia · Comentarios |
| Insignias | Constancia con su plan **+ hitos de actividad** |

## Restricciones que no se negocian

- **Strava, fuera.** Su API Policy (vigente 1-jun-2026) §2.3: los datos de un
  usuario de Strava solo se le enseñan a ese usuario. Ya no guardamos nada de
  Strava (retirado el 24-oct), e intervals.icu no entrega por API las
  actividades que le llegan de Strava. Aun así, el feed **excluye toda fila
  con `source = 'STRAVA'`** por si acaso.
- **Datos propios primero.** El feed y las insignias se apoyan en el plan
  (`workout_assignments`: planificado / hecho) y en la carga que calculamos
  nosotros. Las actividades de intervals.icu entran solo para los hitos.
- **Consentimiento explícito (RGPD art. 9 por si hay inferencia de salud).**
  Apagado por defecto, separado del alta, granular y revocable igual de fácil.
  Versión guardada.
- **Lo que NUNCA se comparte:** pulso, potencia, ritmo, mapa/GPS, hora exacta
  (como mucho «mañana» / «tarde» / «noche»), RPE, sensaciones, notas al
  entrenador, lesiones, peso.
- **Menores de 16 fuera** del feed y de los rankings (por `athletes.birthdate`;
  si no consta, cuenta como adulto: las altas son de adultos).
- **Sin service_role** en runtime: todo lo que cruza atletas es RPC
  `SECURITY DEFINER`; el cron, RPC con secreto (patrón de
  `/api/cron/intervals` + `ICU_TRAIDA_DB_SECRET`).
- **Gratis:** Web Push propio (VAPID ya puesto), cron de Vercel, Supabase.

## Lo que ve el atleta (Nexo)

La pestaña de la barra se llama **Grupo** (icono nuevo). Arriba, un selector
de dos vistas: **Grupo** (por defecto) · **Entrenador** (el chat de hoy, que
sigue en `/coach` para que los avisos ya enviados no se rompan). Sin grupo,
la pestaña abre directamente el chat.

Primera visita: hoja de consentimiento con tres interruptores (apagados):
1. Compartir mis entrenos hechos con mi grupo.
2. Compartir mis insignias.
3. Aparecer en los rankings.

Sin consentir puede **ver** el tablón del entrenador y la meta común, pero no
el feed de los demás (reciprocidad: quien no comparte, no ve).

`/grupo`, de arriba abajo:
1. **Tablón del entrenador**: lo último fijado arriba (texto y foto).
2. **Meta común de la semana**: «el grupo lleva el 78 % de lo planificado,
   meta 85 %». Barra cooperativa.
3. **Rankings de la semana** (se reinician el lunes), en carrusel de tarjetas.
   Cada tarjeta enseña el **podio (3)** y **tu puesto**, nunca la cola:
   - **Constancia**: % de SU plan hecho.
   - **Racha**: semanas seguidas cumplidas.
   - **Mejora**: horas de esta semana contra su media de las 4 anteriores.
   - **El que más anima**: aplausos y comentarios dados.
   - **Horas**: volumen de la semana (el único absoluto; va el último).
   Varios rankings = varios ganadores distintos: ese es el diseño que motiva.
4. **Feed**: entrenos hechos de los compañeros que comparten. Nombre, título
   de la sesión, deporte, duración, distancia, día y franja. 👏 + 💬.
   Mezclado con insignias ganadas («Ana: 8 semanas seguidas»).
5. **Mis insignias**: vitrina con las ganadas y las próximas.

## Lo que ve el entrenador (app del entrenador)

En la ficha del grupo, pestaña nueva **«Comunidad»**:
- Componer en el **tablón** (texto + foto); a todos los miembros les llega
  aviso push. Fijar / borrar.
- El feed tal como lo ve el grupo, con **moderación** (borrar comentarios).
- Rankings, meta común y quién ha consentido (sin forzar a nadie).

## Insignias

Pura, en `lib/grupo-social/insignias.ts` (espejo en Nexo, como
`lib/actividades/`), con tests. Semana = lunes-domingo, Europe/Madrid.
«Semana cumplida» = ≥ 80 % de lo planificado hecho, con al menos 2 sesiones
planificadas. Una semana sin plan, o con lesión activa, **no rompe** la racha
(ni cuenta) de las INSIGNIAS (privadas). En el RANKING de racha la lesión no se
mira (si no rompiera, el ranking delataría quién estuvo lesionado): cuenta
semanas con plan cumplidas seguidas, las cerradas y la actual solo si ya está
cumplida. El periodo de una racha (y del agua) es la semana en que EMPEZÓ.

| Clave | Cuándo | Datos |
|---|---|---|
| `semana_cumplida` | ≥ 80 % de la semana | plan |
| `racha_4/8/12/26` | semanas cumplidas seguidas | plan |
| `mes_constante` | ≥ 85 % del mes | plan |
| `vuelta` | 2 semanas cumplidas tras ≥ 2 semanas por debajo del 30 % o lesión | plan + lesiones |
| `agua_constante` | ≥ 3 nados hechos por semana, 4 semanas seguidas | plan |
| `meta_del_grupo` | el grupo llega a la meta común; la reciben los que cumplieron | plan |
| `primera_distancia` | primera vez ≥ 1…10 km nado (en una sola sesión), 10/21,1/42,2 km carrera, 100/150/200 km bici (8-nov-2026: 160 → 150 y 200 nuevo; nado de 1 a 10) | actividades (no Strava) |
| `mes_record` | el mes con más horas de su historia (≥ 3 meses de histórico) | plan + actividades |

Los umbrales (80 %, 85 %, 30 %, distancias) son **parámetros configurables**,
no constantes enterradas.

## Avisos push

| Qué | A quién | Desde |
|---|---|---|
| Tablón nuevo | todos los miembros del grupo | app del entrenador (`lib/push/`) |
| Aplauso | dueño del entreno; agrupado: como mucho 1 cada 3 h («Luis y 2 más te aplauden») | Nexo |
| Comentario | dueño del entreno (y quien comentó antes, no); cada comentario avisa una vez, y como mucho 1 por autor y dueño cada 10 min | Nexo (los de un atleta) · app del entrenador (los suyos) |
| Insignia ganada | el propio atleta | cron diario del entrenador |

Los destinos (endpoints) de un aplauso o comentario entre atletas los pide el
SERVIDOR de Nexo con el secreto `grupo_cron` y el user_id del autor
(`grupo_push_destinos_item`); con el JWT de un atleta y sin secreto, 42501.
El título del aviso (`titulo_item`) lo lee la base.

Nexo necesita emisor propio: `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` en el
Vercel de Nexo (los mismos valores que el entrenador; los pone el dueño).

## Base de datos (una migración, en este repo)

- `grupo_social_ajustes` (athlete_id PK, comparte_entrenos, comparte_insignias,
  en_rankings, consentido_en, consentimiento_version).
- `grupo_aplausos` (item_tipo, item_id, autor_athlete_id, creado_en; único por
  autor e item).
- `grupo_comentarios` (id, item_tipo, item_id, autor_user_id, cuerpo ≤ 500,
  creado_en, borrado_en).
- `grupo_tablon` (id, group_id, coach_id, cuerpo, adjunto, fijado, creado_en).
- `grupo_insignias` (athlete_id, clave, periodo, ganada_en, detalle jsonb;
  único por athlete+clave+periodo).
- `grupo_avisos_enviados` (para agrupar aplausos).
- RPCs: ajustes propios (leer/guardar), `grupo_feed`, `grupo_rankings_semana`,
  `grupo_meta_semana`, aplaudir/quitar, comentar/borrar, tablón (leer;
  publicar/borrar solo entrenador), destinos push del grupo (filtrados por
  pertenencia y consentimiento), y las del cron con secreto
  (`grupo_estadisticas_para_insignias`, `grupo_otorgar_insignias`).
- Todas filtran por `fn_mis_grupos()` / `fn_grupo_del_entrenador()` y por el
  consentimiento; ninguna devuelve las columnas prohibidas de arriba.

## Tandas

1. **BD + lógica pura** (este repo): migración, `lib/grupo-social/`
   (insignias, rankings, meta, franja horaria) con tests. Aplicar migración y
   regenerar tipos en los dos repos.
2. En paralelo:
   - **Nexo**: pestaña Grupo, consentimiento, feed, rankings, insignias,
     aplausos, comentarios, emisor push, privacidad (sección nueva + versión).
   - **Entrenador**: pestaña Comunidad, tablón con foto y push, moderación,
     cron de insignias con push.
3. **Verificación en pantalla** (Nexo a 390 px, entrenador a 1366×1024) con
   dos atletas de prueba del mismo grupo, y un validador que intente tumbarlo
   (fugas de datos entre grupos, menores, Strava, columnas prohibidas).
