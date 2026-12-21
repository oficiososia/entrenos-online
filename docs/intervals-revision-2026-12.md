# Revisión de la integración con intervals.icu (20-dic-2026)

Rama `claude/intervals-revision` (desde `origin/main` 1d40b2ef). Sin push. Base Nexo (`nlxoxzvtykvjuzbwkubs`) leída solo en lectura por `supabase-nexo`; no se ha aplicado nada.

## 0. Resumen

- **Lo que más pierde hoy no es el traductor, es lo de antes y lo de después.** Antes: 1 de cada 4 sesiones reales no llega con pasos porque el parser no lee la frase (`Rodaje 50' Z2`, `Bici 1h30 Z2 en llano`, `Nado continuo 2.000 m Z2`). Después: 2 de los 4 atletas conectados tienen apagado el permiso de entrenos de Garmin en intervals.icu (`garmin_training = false`), así que a su reloj no llega nada aunque el evento esté bien.
- **Fallos del traductor arreglados en esta rama, con tests:** rampas sin objetivo, descanso doble antes del `R=`, `PROG 1-4` perdido, rangos de zona (`Z3-Z4`) sin objetivo y pulso mandado como ritmo.
- **Las condiciones nuevas de la API de intervals.icu (en vigor el 31-dic-2026) prohíben la clave personal compartida en apps de varios usuarios.** Nexo la usa en el cron del reloj, en la traída y en el emparejado. Ver §3 y P0-4.
- **Riesgo de duplicados por credencial cruzada:** «Enviar ahora» manda con el token OAuth del atleta y el cron con la clave del entrenador. Ver §2, P1-3.
- **Recomendación:** seguir con intervals.icu ahora (es gratis, ya funciona y llega a Garmin, COROS, Wahoo, Suunto y Huawei) y abrir Garmin directo (Training API) como segundo canal cuando haya entidad que lo pida. Detalle en §5.

## 1. Estado actual

### Código (entrenos-online)

| Pieza | Dónde | Qué hace |
|---|---|---|
| Traductor | `lib/publish/icu-workout-text.ts` | Árbol de `Step` → texto del «workout builder» de intervals.icu (`- 500 mtr 98-102% Pace`, `Nx`, `intensity=rest`, etiqueta antes de la magnitud, comentario `//`). Aplana las repeticiones anidadas (su formato no las admite): el bucle exterior queda `Nx` y lo de dentro se despliega. |
| Evento | `lib/publish/icu-payload.ts` | Asignación → evento `WORKOUT` con `external_id = eo-<id>`, su notación arriba y los pasos debajo del separador; `POST /api/v1/athlete/{id}/events/bulk?upsert=true`. |
| Envío con sesión | `app/(app)/temporada/reloj-actions.ts` → `lib/publish/envio-continuo.ts` | Al abrir la Temporada compone el horizonte, lo deja en la cola y, con «Enviar ahora», lo manda (hasta 60). |
| Envío continuo | `app/api/cron/reloj/route.ts` (05:30 UTC) | Manda lo que quedó en la cola `reloj_preparados`, con la clave del entrenador. **La migración `20261220170000_reloj_envio_continuo.sql` no está aplicada** (`to_regclass('public.reloj_preparados')` = null), así que hoy el cron contesta `sinMigracion` y no manda nada. Falta además `RELOJ_CRON_DB_SECRET` en Vercel y registrar su sha256 en `private.webhook_secrets`. |
| Atleta | `lib/publish/mandar-a-mi-reloj.ts` + `app/api/atleta/publicar` | «Enviar al reloj» desde la app del atleta, por fechas (máx. 14 días), mismo compositor, lee antes para no duplicar. |
| Traída | `lib/intervals/traida-automatica.ts`, `app/api/cron/intervals`, webhook | Trae actividades; descarta las que vienen de Strava (`esDeStrava`). |
| Emparejado | `lib/intervals/emparejado-automatico.ts` | Escribe el id de intervals.icu en la ficha por correo o nombre único (lo de Alejandro). Siempre con la clave del entrenador. |
| Rutas | entrenos-atleta `app/(app)/rutas/actions.ts` | Guarda GPX en Nexo. **No se manda al reloj** (intervals.icu no empuja rutas/courses). |

OAuth del atleta (entrenos-atleta `lib/intervals-icu/auth.ts`): `CALENDAR:WRITE, ACTIVITY:READ, SETTINGS:READ`.

### Datos (lectura, 20-dic)

- 16 atletas; **4 con intervals.icu** (id en ficha y token OAuth los 4). 271 actividades traídas, la última hoy.
- Plataformas de esos 4 (`intervals_icu_connections.platforms`): los 4 con `garmin_health`; **solo 2 con `garmin_training`**. Los otros 2 reciben salud/actividades pero ningún entreno planificado en el reloj. Ninguno tiene COROS, Wahoo, Suunto ni Huawei.
- La columna `scope` está vacía en las 4 conexiones: no se puede comprobar desde la base que se concedió `CALENDAR:WRITE`.
- Asignaciones de los últimos 90 días y futuras: 890; **848 son Libres** (texto suelto), 19 de bici con estructura (las 19 con rampa), 23 de natación. Es decir: casi todo lo que sale pasa por el parser en modo estricto (`medirNotacionEntera`): o lo lee entero o va sin pasos.
- **Muestra de 36 textos distintos que cubren 364 asignaciones:** 271 salen con pasos y **93 (26 %) solo con texto**.
- No hay ningún brick guardado todavía (`session_segments.brick_grupo` vacío).
- **No hay registro de envíos ni de fallos en la base.** Los fallos solo quedan en `console.error` de Vercel, y el conector de Vercel de esta sesión está en otra cuenta (no ve el proyecto): **no he podido leer los logs**. Para medir fallos hace falta o bien el acceso a Vercel de la cuenta de Nexo, o bien una tabla de envíos (ver P2-2).

## 2. Calidad del envío: qué se traduce mal o se pierde

Prioridad: **P0** = no llega al reloj; **P1** = llega mal; **P2** = llega pobre o sin visibilidad.

| # | Caso real o de prueba | Qué llegaba al reloj | Arreglo | Estado |
|---|---|---|---|---|
| P0-1 | `Rodaje 50' Z2`, `Bici 1h30 Z2 en llano`, `Tirada larga 1h15 Z2`, `Nado continuo 2.000 m Z2`, `carrera Z2 suave`, `Rodillo 1h: 3x10' Z3 r5'`, `400 suave + 10x100 Z3 r20" + 200 suave`, `Rodaje 40' Z1-Z2 + 6 rectas` (93 asignaciones de la muestra) | Ningún paso: intervals.icu lo sube a Garmin como un único paso «abierto» (según su desarrollador en el foro), sin duración, zona ni descansos. | En el **parser** (`lib/workouts/parser.ts`), no en el traductor: leer «prosa + duración + zona» (`1h30`, `2.000 m`, zona separada por espacio, `r5'`, `+ 6 rectas`). Sin inventar: si hay una duración y una zona, un paso; si no, sigue sin pasos. | **Hecho en parte** (d07b46aa): segunda lectura de prosa en `lib/workouts/prosa.ts` (cabecera con «:», palabras delante, `1h30`→`90'`, `r5'`→`r=5'`) y `2.000 m` = 2000 m en todas las lecturas. Se leen enteros `Rodaje 50' Z2`, `Bici 1h30 Z2 en llano`, `Tirada larga 1h15 Z2`, `Nado continuo 2.000 m Z2`, `3x10' Z3 r5'`. Siguen sin pasos, a propósito: `carrera Z2 suave` (no dice cuánto), `+ 6 rectas` (no dice cuánto miden) y una cabecera con el total (`Rodillo 1h: 3x10' Z3 r5'`, `Nado 2.500 m: 10x100 Z3 r20"`), que mandaría al reloj solo el trabajo como si fuera toda la sesión. Falta volver a medir el % sobre la muestra. |
| P0-2 | 2 de 4 atletas con `garmin_training = false` | Nada en el reloj, aunque el evento esté bien en intervals.icu. | Que el atleta active en intervals.icu → Settings → Garmin «Upload planned workouts» (y en Garmin Connect el permiso de entrenos). Nexo ya lee las plataformas: mostrar el aviso al entrenador y al atleta en «Enviar al reloj». | **Hecho** (6280fd58 en entrenos-online; a52f02c en entrenos-atleta, rama `claude/intervals-revision`): la ficha del atleta y el aviso al publicar nombran la casilla «Upload planned workouts» y el permiso de Garmin Connect; la tarjeta «Entrenos en tu reloj» del atleta dice «Falta activar Garmin» con las mismas instrucciones. El asistente de Integraciones y «Mandar a mi reloj» ya lo decían. |
| P0-3 | Cron del envío continuo | Nada: migración 170000 sin aplicar y sin `RELOJ_CRON_DB_SECRET`. | Aplicar la migración, poner la variable y registrar el sha256 (pasos en la cabecera de la migración). | **Pendiente del dueño.** |
| P0-4 | Cron del reloj, traída y emparejado con `INTERVALS_ICU_API_KEY` | Desde el 3-dic cada atleta tiene que activar el acceso por clave en su cuenta, y desde el 31-dic sus condiciones exigen OAuth para apps de varios usuarios. | Pasar todo lo que escribe y lee por atleta al token OAuth del atleta (los 4 conectados ya lo tienen). La clave del entrenador solo para el listado de sus atletas, y eso también por OAuth del entrenador si se puede. Resuelve también P1-3. | **Hecho en código** (6945c722): traída, webhook y cron del reloj van con el token de cada atleta (RPC `icu_traida_token` / `reloj_cron_token`, migración `20261222100000_icu_token_sin_sesion.sql` **sin aplicar**); sin token, ese atleta no se toca (`sin_token`) en vez de usar la clave. El interactivo ya no cae a la clave del entrenador. El emparejado (listado `GET /athletes` del entrenador) sigue con la clave a propósito: es una lectura de la cuenta del entrenador, no de un atleta. Hay que aplicar 170000 y luego 20261222100000 antes del 31-dic. |
| P0-5 | Natación a Garmin sin longitud de piscina | Según su foro, Garmin rechaza el nado planificado sin longitud de piscina. Nexo no la manda. | Probar en una cuenta real la línea de longitud de piscina (sintaxis por confirmar) y mandarla con la piscina del atleta (25 m por defecto). | **Hecho en parte** (3406aa9e): cada nado lleva «Piscina 25 m» o «Piscina 50 m» (la de `athletes.pool_length_m`, 25 por defecto), debajo del separador para no tocar lo que se copia. El OpenAPI de intervals.icu no tiene campo de piscina en `Event`/`EventEx`, así que va como texto. **Falta comprobar con un Garmin real** si así lo acepta; si no, el sitio para el campo es `marcarPiscina` en `icu-payload.ts`. |
| P1-1 | `4x2' progresivo PZ5 a PZ6 r=2'` (bici; las 19 sesiones estructuradas de bici) | `- 2m // progresivo PZ5 a PZ6`: paso **sin objetivo**, que su exportador puede dejar fuera. | `- 2m ramp 102-129% // progresivo PZ5 a PZ6`. Rampa que baja: del techo al suelo. Carrera y natación con `Pace`. | **Arreglado** |
| P1-2 | `2x(3x100Z8 r=2')R=5'Z1` (carrera, 7 asignaciones reales); `4x(5x200Z4 r=30")R=2'` | El `r=2'` de la última repetición y el `R=5'` seguidos: 7' de pie en vez de 5'. | Si a una serie interior le sigue un descanso, su último descanso se quita. | **Arreglado** |
| P1-3 | «Enviar ahora» con token OAuth del atleta y cron con la clave del entrenador | Su upsert por `external_id` está ligado al cliente que creó el evento (lo dice ya `bulkEventsPath`): el cron puede **duplicar** lo que mandó «Enviar ahora» (o al revés). | Una sola credencial por atleta para escribir: la del atleta si la hay, también en el cron. El cron necesitaría leer el token (RPC con secreto, como la traída) o guardar en la cola con qué credencial se mandó. Coordinar con la sesión `errores-pro` (B9), que toca `envio-continuo.ts`. | **Pendiente** (no toco `envio-continuo.ts`; ver §6). |
| P1-4 | `2x2'Z6/2' suaves`, `4x4'Z3/2' suaves` | `- 2m 111-116% Pace // suaves`: el «suaves» del descanso se pega al intervalo de Z6. | Parser: el texto tras `/2'` es del descanso. | **Pendiente** (parser). |
| P1-5 | Objetivo en pulso (`target.metric = "hr"`) | Se mandaba como `% Pace` o `%` de FTP: otra métrica. | `Z2 HR` (zona de pulso del atleta en intervals.icu). Ojo: sus zonas de pulso son las suyas (7 por defecto), no las 8 de Cejuela. | **Arreglado** (hoy el parser casi no lo produce: 0 casos en la base). |
| P1-6 | Rango de zonas `Z3-Z4` (o `Z1-Z2`) | Sin objetivo: la tabla no encontraba la clave. | Del suelo de la primera al techo de la última (`78-102%`). | **Arreglado** (preventivo: el parser hoy no lo emite en los datos). |
| P1-7 | Bici sin potenciómetro | `%` de FTP: el reloj no tiene con qué medirlo. | Preferencia por atleta «bici por pulso» → `Zn HR`. | **Pendiente** (decisión del entrenador). |
| P1-8 | Atleta sin umbral de ritmo, CSS o FTP en intervals.icu | El `% Pace` / `%` no se puede resolver a un ritmo y el objetivo queda vacío o raro. | Comprobarlo con `SETTINGS:READ` (ya pedido) y avisar; o escribir los umbrales de Nexo en sus `sport-settings` (pide otro permiso). | **Pendiente.** |
| P2-1 | `8x25/10" Prog 1-4` (natación; decenas de asignaciones de la muestra) | `8x - 25 mtr`: la progresión se perdía entera. | `- prog 25 mtr // 1-4`: `prog` delante, que es lo que el reloj enseña. | **Arreglado** |
| P2-2 | Fallos de envío | No se guardan: solo `console.error`. | Tabla `reloj_envios` (fecha, plan, códigos, estado HTTP) o reutilizar `reloj_preparados.enviado_en` + un `ultimo_error`. | **Pendiente.** |
| P2-3 | Texto libre: `4x22' faciles.`, `6x10" ALL OUT`, `4x40" Progresivos`, `VML`, `OND SUB` | Va en el comentario `//`, que **no se ve en el reloj**. | Pasar al hueco de etiqueta (delante) los modificadores sin cifras. No lo hago ya porque con P1-4 sin arreglar enseñaría «suaves» en un Z6. | **Pendiente** (después de P1-4). |
| P2-4 | Natación `C/1'45` (salida cada) | Va como comentario: intervals.icu no tiene «send-off». | Sin arreglo posible por esta vía. | Límite conocido. |
| P2-5 | Descanso sin zona (`r=1'`) → `- 1m intensity=rest` sin objetivo | En Garmin llega como descanso abierto (bien). Según su foro, en **Huawei** se cae el paso. | Dejarlo así: un objetivo de ritmo en un descanso hace pitar al Garmin. Si algún atleta usa Huawei, añadir `Z1` solo para él. | Decidido: no tocar. |
| P2-6 | Bricks multideporte | Hoy no hay ninguno. Cuando los haya: intervals.icu no tiene entreno multideporte para el reloj; un evento `Other` sin pasos no llega. | Publicar un evento por tramo el mismo día con `tramosParaExportar` (ya existe en `lib/library/transiciones/multitransicion.ts`, hoy solo lo usa la ventana de la biblioteca), con `external_id = eo-<id>-t1`, `-t2`… | **Hecho (21-dic).** `eventosDeAsignacion` (`lib/publish/icu-payload.ts`) parte la sesión en un evento por tramo con `tramosParaExportar`, vía `lib/publish/brick-en-tramos.ts`: brick = ≥2 disciplinas y algún `brick_grupo`. Tipo Ride/Run/Swim, su texto arriba y sus pasos (lector estricto) debajo, `eo-<id>-t1`, `-t2`…; una sesión normal sigue con `eo-<id>`. Las columnas se leen aparte (`bricks-de-las-sesiones-queries.ts`; sin migración, nada cambia). Pasa por `eventosDeLaSemana`, así que vale para el envío continuo, «Enviar ahora», «Al reloj» y «Mandar a mi reloj». Estados por sesión: el peor de sus tramos (`estadosPorAsignacion`). Al publicar la semana se quitan los `-tN` (o el `eo-<id>`) que sobran (`sobrantes-en-icu.ts`), solo si quien publica es su entrenador y único en ese calendario (migración 20261223120000, sin aplicar). «N sesiones publicadas» cuenta sesiones, no tramos (`sesionesDeLosEventos`). |

Los tests de lo arreglado están en `lib/publish/icu-workout-text.revision-2026-12.test.ts` (11 casos, varios pasando la notación real por el parser).

## 3. Políticas de intervals.icu (consultadas el 20-dic-2026)

| Tema | Qué dicen | Fuente |
|---|---|---|
| Límites | Clave personal: 5.000 peticiones/día y 2.500 por 15 min. App OAuth: 100 por usuario y día (contando hasta 500 usuarios, mínimo 5.000). 10 por segundo por IP. Al pasarse: 429 con `Retry-After`. Nexo ya lee `Retry-After` (`lib/publish/icu-client.ts`, `lib/intervals/http.ts`) y con 4 atletas está muy lejos. | Foro «API access to Intervals.icu», post 1, actualizado oct-2026: forum.intervals.icu/t/api-access-to-intervals-icu/609/1 |
| Condiciones nuevas | En vigor el **31-dic-2026**. 3.1: las apps de terceros con varios usuarios **deben usar OAuth**, no claves personales compartidas. 9.1–9.2: respetar 429, reintentar con espera progresiva, no rotar credenciales para esquivar límites. | intervals.icu/api-terms (vigentes desde 31-dic-2026) |
| OAuth | Registro en intervals.icu/oauth/apply (queda «Pending» hasta aprobarse). Permisos `CALENDAR`, `ACTIVITY`, `SETTINGS`… con `:READ`/`:WRITE`. **Sin refresh token**: una nueva autorización sustituye al token. Caducidad no documentada. | Foro «Intervals.icu OAuth support», 30-ene-2021 y posts posteriores: forum.intervals.icu/t/intervals-icu-oauth-support/2759 |
| Acceso del entrenador | 12-nov-2026: una app puede leer los atletas que su usuario entrena si **cada atleta lo activa** en Settings → Apps. 3-dic-2026: lo mismo con clave API. | forum.intervals.icu/t/intervals-icu-oauth-support/2759/68 y forum.intervals.icu/t/api-access-to-intervals-icu/609/911 |
| `external_id` | El `upsert` solo empareja eventos «created by the same OAuth application». Confirma P1-3: clave del entrenador y token del atleta no se reconocen entre sí. | OpenAPI intervals.icu/api/v1/docs (sin fecha); David, 29-mar-2024: forum.intervals.icu/t/uploading-planned-workouts-to-intervals-icu/63624 |
| Uso comercial | Permitido y gratis (4.1, 4.2, 12.1: sin tarifa publicada, avisarán antes si la ponen). Prohibido revender o hacer de proxy (10.2). Logo sí, sin dar a entender respaldo (11.1). Pueden suspender el acceso (16). Notificar incidentes en ~24 h (8.3). | intervals.icu/api-terms |
| Precio | Gratis; Supporter 4 $/mes (equipos y organizaciones de entrenamiento, MCP). Sin plan de entrenador; hay petición abierta del 6-dic-2026. Si hace falta Supporter para entrenar por API: no verificado. | intervals.icu/pricing; forum.intervals.icu/t/supporter-coach-tier-subscription/134098 |
| Garmin | Sube la próxima semana de planificados y los actualiza. Usa dos apps de Garmin (actividades y entrenos): una puede fallar sin la otra, que es lo que se ve en los 2 atletas con `garmin_training = false`. 9-oct-2026: «likely that we will have to block access to Garmin data via the API soon» por los términos nuevos de Garmin. | forum.intervals.icu/t/upload-planned-workouts-to-garmin-connect/1521 (19-ago-2020); forum.intervals.icu/t/garmin-planned-workout-sync/130704 (17-jul-2026); post 1 del hilo de la API |
| Otros relojes | COROS: sube planificados (fallo abierto de resubida tras sincronizar). Suunto: SuuntoPlus Guides, la semana siguiente. Huawei: solo carrera, solo el próximo entreno automático, descansos con objetivo de ritmo. Zwift: sí. Wahoo: sí (detalles no verificados). Multideporte a reloj: ninguna fuente. | Anuncios del foro (nov-dic 2026); intervals.icu/integrations/huawei (sin fecha); forum.intervals.icu/t/upload-workouts-to-suunto-watches/9560 (29-mar-2022) |
| Sintaxis | `ramp 60-80%` y `ramp 60-80% Pace` válidos (confirma el arreglo P1-1); `Z2 HR` y `Z2-Z3 HR` válidos (confirma P1-5); `intensity=rest`; texto antes de la duración = aviso; sin repeticiones anidadas; `m` minutos, `mtr` metros. Recomiendan mandar el texto en `description`, como hace Nexo, mejor que `workout_doc`. | Guía de la comunidad, 3-mar-2026: forum.intervals.icu/t/workout-builder-syntax-quick-guide/123701; forum.intervals.icu/t/workout-builder/1163/1 (16-jun-2020); hilo del 8-sep-2026 /132326 |
| Strava | Su acuerdo (en vigor 1-jun-2026): los datos de un usuario solo se le muestran a él. intervals.icu: «cannot supply Strava activities via the API» (17-oct-2025) y sus condiciones excluyen los datos de Strava de la API pública (Anexo 1.5, nov-2026). Junio-2026: Strava ya no admite apps que pasan sus datos por intermediarios. Nexo ya descarta lo de Strava (`esDeStrava`); al atleta con solo Strava (1 de los 4 lo tiene) hay que pedirle que conecte el reloj directamente a intervals.icu. | strava.com/legal/api; support.strava.com/…/15401608 (18-sep-2026); forum.intervals.icu/t/…/113828 (17-oct-2025); forum.intervals.icu/t/strava-api-update-new-terms-subs-required-for-api-access/130240 (1-jun-2026) |

Lo no verificado: la caducidad de los tokens OAuth, si hace falta Supporter, la sintaxis exacta de la longitud de piscina y si los términos nuevos de Garmin cortarán también el envío de entrenos (no solo la lectura).

## 4. Alternativas para llegar al reloj

| Plataforma | ¿Empuja entrenos al reloj? | Requisitos | Coste | Límites | Esfuerzo para Nexo |
|---|---|---|---|---|---|
| **intervals.icu (hoy)** | Sí: Garmin, COROS, Suunto, Wahoo, Zwift, Huawei (solo carrera). Natación por distancia sí. | App OAuth aprobada (ya está) | Gratis | Ver §3 | Hecho; queda P0-4 |
| **Garmin Training API** | Sí, al calendario de Garmin Connect y de ahí al reloj | Nivel «Starter» (reabierto oct-2026): solicitud, web pública y política de privacidad; la app sale «no verificada» hasta revisión; si pide empresa no está verificado | Gratis hoy (pueden cobrar con 30 días de aviso) | Usuarios limitados en Starter; límites no públicos | **Medio**: mapear `EntrenoUnificado` al JSON de Garmin (ya diseñado en `docs/specs/apis-integracion/garmin/`); el riesgo es la aprobación. Natación por API: no verificado en la documentación oficial |
| Wahoo Cloud API | Sí: bici y carrera; **sin natación** | Wahoo API Agreement; sandbox → producción | No publicado | Un solo tipo de objetivo por entreno, sin rampas | Medio-bajo, pero sirve poco a triatletas |
| COROS Partner API | Sí: carrera, bici, natación, fuerza | **Empresa registrada** y base de usuarios; api@coros.com | No publicado | 1.000/min; no se borra lo empujado | Alto (no cumplimos requisitos) |
| COROS MCP (2026) | Sí: carrera, trail y bici; sin natación | Self-service, OAuth por usuario | Gratis | Un usuario; uso multiusuario o comercial sin aclarar | Medio, experimental |
| Suunto | Sí, por SuuntoPlus Guides | Organización, partner program, ~2 semanas | No publicado | — | Medio-alto, y ningún atleta lo usa |
| Polar AccessLink | **No** (solo vía TrainingPeaks) | — | — | — | No viable |
| TrainingPeaks API | Indirecto, a casi todas las marcas | Partner comercial «selectivo»; ahora es de Garmin (22-jul-2026) | No publicado + cuentas TP | Natación solo piscina | Alto |
| Strava | **No** empuja entrenos | — | — | — | No aplica |
| Terra (agregador) | Sí, multimarca | Contrato | ≥99 $/mes + plan base (~499 $/mes, no verificado) | Los de cada marca | Técnico bajo, coste alto para 16 atletas |

Fuentes principales: developer.garmin.com/gc-developer-program/overview y /enterprise/training-api (sin fecha, ©2026); the5krunner 14-sep, 14-oct y 22-oct-2026 (pausa, términos nuevos y reapertura de Garmin); bicycleretailer 22-jul-2026 (Garmin compra TrainingPeaks); apis.io Wahoo Plans API (sin fecha); support.coros.com artículos 17085887816340 y 53181766856724 (2026; leídos solo en fragmentos del buscador); github.com/coroslab/coros-mcp (2026); apizone.suunto.com/faq (sin fecha); polar.com/accesslink-api (changelog hasta 20-nov-2026); trainingpeaks.com/blog/an-update-on-trainingpeaks-partner-api (12-sep-2026); developers.strava.com/docs/reference (sin fecha); docs.tryterra.co (2026). Garmin y COROS 2026 se apoyan en prensa y fragmentos: confirmar en las webs oficiales antes de decidir.

## 5. Recomendación

1. **Ahora (antes del 31-dic): quedarse con intervals.icu y pasarlo todo a OAuth del atleta** (P0-4 y P1-3, una sola tarea). Los 4 atletas conectados ya tienen token; la clave del entrenador queda solo para descubrir atletas, si sus condiciones lo permiten.
2. **Esta semana:** avisar a los 2 atletas con `garmin_training = false` (P0-2) y aplicar la migración 170000 con su secreto (P0-3), después de 1.
3. **Enero:** cobertura del parser para la prosa del entrenador (P0-1, el 26 % de sesiones sin pasos), luego P1-4 y P2-3. Verificar en una cuenta real la natación en Garmin (P0-5) y las rampas.
4. **Segundo canal: Garmin directo (Training API).** Pedir el nivel Starter en cuanto haya web pública con política de privacidad: todos los atletas conectados usan Garmin, y Garmin podría cortar a intervals.icu con sus términos nuevos. No COROS ni Suunto ni Wahoo por ahora: ningún atleta los usa y piden empresa o no llevan natación.
5. **Bricks:** un evento por tramo (P2-6). **Hecho el 21-dic**, con el borrado de los tramos que sobran (tras aplicar la 20261223120000).

### Lo que hace falta del dueño (no lo he creado)

- **Acceso a los logs de Vercel de la cuenta de Nexo**, para contar envíos fallidos (el conector de esta sesión está en otra cuenta).
- **`RELOJ_CRON_DB_SECRET`** en Vercel y su sha256 en `private.webhook_secrets`, al aplicar la migración 170000.
- **Una cuenta de intervals.icu de prueba conectada a un Garmin**, para verificar en vivo rampas, `Z2 HR`, longitud de piscina y descansos.
- Más adelante, **cuenta de desarrollador de Garmin (Connect Developer Program, nivel Starter)**, para la Training API; pide web pública y política de privacidad.

## 6. Coordinación con otras sesiones

- La sesión `errores-pro` (rama `claude/errores-pro-184786`, B9) toca `lib/publish/envio-continuo.ts` y su test. Esta rama **no** toca ese fichero: solo `lib/publish/icu-workout-text.ts`, su test nuevo y este documento. P1-3 y P0-4 sí tocan el envío continuo: hacerlos después de fusionar B9, o en esa misma rama.

## 7. Segunda ronda (20-dic-2026): qué ha cambiado y qué tiene que hacer cada uno

- **Registrar una app OAuth en intervals.icu: no hace falta.** La de Nexo ya existe y está aprobada: los 4 atletas conectados tienen token.
- **Cada atleta**: autoriza desde su app de Nexo, en Integraciones → Conectar intervals.icu (permisos `CALENDAR:WRITE`, `ACTIVITY:READ`, `SETTINGS:READ`). Si tiene Garmin, además en intervals.icu → Ajustes → Garmin tiene que marcar «Upload planned workouts» y aceptar el permiso de entrenos en Garmin Connect. Un atleta sin token deja de recibir y de traer a partir de esta rama: es lo que exige la cláusula 3.1.
- **Entrenador**: solo si quiere el emparejado por listado, tiene que activar en su intervals.icu el acceso de su clave («Who can access you»).
- **Dueño**: aplicar `20261220170000_reloj_envio_continuo.sql` y después `20261222100000_icu_token_sin_sesion.sql`, y poner `RELOJ_CRON_DB_SECRET` (y su sha256 con el nombre `reloj_cron`) antes del 31-dic. `INTERVALS_ICU_API_KEY` pasa a ser opcional en el cron del reloj.
- **Bricks partidos por deporte**: siguen pendientes (después, como se pidió).

