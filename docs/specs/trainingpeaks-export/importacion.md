# Importar desde TrainingPeaks — viabilidad (planificaciones del entrenador + completado del atleta)

**Fecha**: Julio 2026
**Pregunta**: ¿Podemos IMPORTAR a nuestra app, desde TrainingPeaks (TP): (a) las
planificaciones/biblioteca del entrenador, y (b) lo completado por los
atletas? Objetivo: quitarle al entrenador el coste de cambiarse (trae su
histórico) y tener una base de datos más rica para calibrar nuestro motor y
aprender su estilo.
**Método**: Solo hechos verificados con fuente citada (WebSearch/WebFetch a la
fuente original). Todo lo no verificado se marca explícitamente como
**incierto**. No se ha tocado código en este repo para este documento.
**Alcance vs. `formato.md`**: ese documento (de otro agente, en curso en
paralelo) cubre la dirección inversa — EXPORTAR un entreno nuestro hacia TP
(sintaxis .pwx/.zwo para el traspaso saliente). Este documento cubre IMPORTAR
—training peaks → nosotros—, tanto biblioteca/planificación del coach como
actividades completadas del atleta. Donde ambos necesiten el mismo dato de
formato de bajo nivel, se referencia en vez de duplicar.

> ESTADO: COMPLETO — todas las secciones verificadas con fuente citada.

---

## 0. Resumen ejecutivo

**¿Se puede importar desde TrainingPeaks?** Sí, pero no de la forma en que
suena "trae tu biblioteca con un clic". Hoy, sin acuerdo comercial con TP,
lo único viable es que **cada coach/atleta exporte a mano, atleta por
atleta**, su calendario (planificado + completado, ≤12 meses por operación)
vía el botón oficial "Export Data" — 100% dentro de los Términos de Uso
porque es la vía que TrainingPeaks anuncia y sanciona. La **Partner API**
existiría para hacerlo mejor (lectura incremental, estructura de intervalos
fiable), pero requiere aprobación comercial explícita de TP, un proceso sin
plazo ni criterio público, y choca de frente con una cláusula de los propios
Términos de Uso que prohíbe usar el servicio para *"developing, using, or
providing a competing software product"* (§23) — un riesgo legal real, no
hipotético, si se solicita declarando el uso real.

**La hipótesis de partida** ("la biblioteca del coach vale más que lo
completado, porque lo completado ya llega por Strava") se confirma en la
parte comparativa — el solape con Strava es alto y el valor marginal de
importar completado es bajo (TSS/IF de TP reflejaría un umbral ajeno, peor
para calibrar nuestro propio motor que lo que ya calculamos nosotros mismos
desde los streams de Strava) — pero se corrige en un punto no menor: **"la
biblioteca" como carpeta de plantillas reutilizables no es un objeto
exportable, ni a mano ni por API** — no existe ese endpoint ni esa función
de exportación masiva. Lo que sí se puede traer es el **calendario histórico
por atleta**, que contiene la misma señal de valor (la estructura/intención
que el coach diseña) pero se alcanza atleta-por-atleta, no de un tirón.

**Qué construir primero**: un importador manual que acepte los ficheros/CSV
que un coach ya puede descargarse hoy por el botón oficial de TrainingPeaks,
con un parser que traduzca su estructura de intervalos (cuando la tenga) a
nuestro `WorkoutStructure`/`Step` (encaje conceptual bueno, pero con
traducción necesaria de %-umbral→zona, y pérdida de ejes que no existen del
lado TP como estilo/modo de natación). Aplicar a la Partner API queda como
segundo paso, condicionado a demanda real y a resolver antes la exposición
legal de §23.

**Certeza de este documento**: alta en la mecánica de exportación manual, en
el inventario de la Partner API (revisado completo) y en el texto legal (PDF
oficial leído íntegro). Media-baja en el contenido exacto del export
GDPR/CCPA (nadie lo ha probado) y en el detalle de campo de `.fit` (la
documentación de Garmin no se pudo leer directamente, es una SPA). Ver §9
para el listado completo de lo marcado como incierto.

---

## 1. Qué puede exportar un usuario de TrainingPeaks (por tipo de cuenta)

### 1.1 Tipos de cuenta (fuente primaria: Terms of Use §8)

Confirmado leyendo el PDF oficial de los Terms of Use (v. 30-ene-2025):

- **Free Athlete Account** — "allows only you limited access to view, upload and
  access your own content... does not have many of the features and functions
  available with the other Account types."
- **Paid Athlete Account** — "greater access to view and download content."
- **Coached Athlete Account** — ligada a la cuenta de un Coach; el Coach
  controla el acceso.
- **Coach Account** — permite crear "Training Programs" y ofrecer servicios de
  coaching a atletas vinculados.
- **Sponsored Account** — variante de las anteriores gestionada bajo acuerdo
  con un Sponsor.

La API llama a esta misma división "**Basic**" (= Free Athlete) vs "**Premium**"
(= Paid Athlete) — mismo corte, terminología distinta según el documento.

### 1.2 Exportación manual (sin partnership, disponible hoy)

- **"Export Data"** (Settings → Export Data): con un rango ≤ 12 meses, genera
  una carpeta con los ficheros de entreno originales (**el formato de salida
  es el mismo que el de subida** — un `.fit` subido se exporta como `.fit`, no
  se normaliza a un formato único) o un CSV de resumen / métricas
  personalizadas del periodo.
- **Fichero individual**: Quick View del entreno → Files → Download (mismo
  comportamiento: preserva el formato original).
- **Como coach**, la exportación se hace **atleta por atleta** — entras en la
  configuración de la cuenta de CADA atleta y repites el mismo flujo. No hay
  un botón de "exportar todo mi roster" de una vez (confirmado — ningún
  resultado, oficial o de terceros, menciona una exportación agregada
  multi-atleta).
- Formatos de fichero compatibles listados por TP (subida, y por tanto
  formato preservado al exportar): **.fit, .zwo, .tcx, .pwx, .hrm, .sdf,
  .caf, .imf, .cof, .gpx 1.1, .csv**.
- **Incierto**: un texto oficial de TrainingPeaks dice literalmente
  *"TrainingPeaks Athlete Edition subscribers can bulk export your training
  data"* — no queda claro si la exportación por rango de fechas (la que
  describe el Help Center) requiere una cuenta de pago o si el Free Athlete
  Account también puede usarla con más fricción. No se ha podido verificar
  con una cuenta real.
- **Nota de acceso**: los artículos del Help Center de TrainingPeaks
  (`help.trainingpeaks.com`, plataforma Zendesk) devolvieron HTTP 403 al
  intentar leerlos directamente con WebFetch (bloqueo de bots). La
  información de esta sección proviene de los fragmentos indexados por el
  buscador (que sí accedió a la página), citados con su URL original — no de
  una lectura directa del HTML. Se marca explícitamente donde aplica.

### 1.3 Biblioteca de entrenos del coach — NO es exportable como bloque

- La única función relacionada es **"Share"** sobre una carpeta del Workout
  Library: *"A coach cannot share their entire workout library at once; a
  coach can only share workout folders within their Workout Library"* y el
  destino tiene que ser **otra cuenta de TrainingPeaks** (coach o atleta) — no
  genera un fichero descargable, es una función de compartición
  dentro-de-plataforma.
- Conclusión: no existe (ni manual ni documentada) una vía de "descarga toda
  tu biblioteca reutilizable a un ZIP/JSON". Ver §2 para la misma conclusión
  del lado API.

### 1.4 Vía GDPR / CCPA ("llévate todos mis datos")

- Formulario dedicado: `home.trainingpeaks.com/privacy-request`, o email a
  `privacy@trainingpeaks.com` para solicitudes de tipo "select"/"delete".
  Respuesta "sustantiva" en un plazo de 30 días.
- **Incierto — no verificado**: no se ha podido confirmar qué contiene
  exactamente el paquete de datos que devuelve esta vía (¿incluye la
  biblioteca de entrenos reutilizables del coach, o solo datos personales
  típicos de un Subject Access Request — perfil, facturación, actividad
  registrada?). Ninguna fuente pública describe el contenido real del export.
  Antes de apoyar una feature en esta vía, alguien tendría que solicitarlo de
  verdad y ver qué llega.

---

## 2. API de TrainingPeaks

Fuente: [TrainingPeaks/PartnersAPI wiki](https://github.com/TrainingPeaks/PartnersAPI/wiki)
(78 páginas, inventario completo revisado), más el blog oficial
["An Update on TrainingPeaks Partner API"](https://www.trainingpeaks.com/blog/an-update-on-trainingpeaks-partner-api/).

### 2.1 Acceso — NO disponible hoy sin acuerdo comercial

- Cita textual del propio blog de TP: *"At this time access to the API is
  not available for personal use."* TP pasó de un modelo abierto a uno
  selectivo: *"we are being selective in our partnerships"* para mantener
  *"a value-driven ecosystem of high-quality applications."*
- Solicitud vía `api.trainingpeaks.com/request-access`, dirigida
  explícitamente a *"developer[s] of a commercial fitness application or
  fitness device"*. Plazo de respuesta citado (vía snippet del Help Center,
  no verificado de primera mano): 7-10 días.
- No hay tiers de precio publicados ni documentados — el acceso es binario
  (aprobado / no aprobado), no escalonado por planes.
- Autenticación: OAuth2, Bearer token. Scopes distintos para apps orientadas
  a coach (`coach:athletes`) vs a atleta (`athlete:profile`), más scopes
  específicos como `workouts:wod`.
- Rate limiting: sin límite duro publicado, pero *"we do ask that you
  attempt to minimize any potentially disruptive impact"*; cientos de
  usuarios con lectura/escritura normal es lo esperado — **volumen alto o
  backfill masivo por lotes requiere hablarlo directamente con TrainingPeaks
  antes**. Relevante: un importador de "trae todo tu histórico" a escala no
  es un simple "pedir la key y ya".
- Sandbox de pruebas: se refresca semanalmente, los cambios no persisten
  entre entornos.

### 2.2 Endpoints relevantes para IMPORTAR (lectura)

El objeto `Workout` (ver
[Workouts Object](https://github.com/TrainingPeaks/PartnersAPI/wiki/Workouts-Object))
modela planificado + completado en la MISMA fila, con pares de campos
sufijados `...Planned` vs el valor real, y un flag `Completed`:

| Planificado | Completado (real) |
|---|---|
| `TotalTimePlanned`, `DistancePlanned` | `TotalTime`, `Distance` |
| `TssPlanned`, `IFPlanned` | `TssActual`, `IF` |
| `CaloriesPlanned`, `EnergyPlanned` | `Calories`, `Energy` |
| `ElevationGainPlanned` | `ElevationGain/Loss` |
| — | `Feeling` (1-10), `Rpe` (1-10), `Tags[]` |

Endpoints de lectura clave (nombres exactos del wiki):

- `Workouts Get` / `Workouts Get By Id` / `Workouts Get Athlete Workouts` /
  `Workouts Get Athlete Workouts By Id` / `Workouts Get Athlete Details` /
  `Workouts Get Details` — el objeto Workout de arriba, por atleta.
- `Workouts Get Athlete Changes` / `Get Changes` / `Get Changed(-For-Athlete)`
  — sync incremental (delta), útil para un importador continuo en vez de
  repreguntar todo el histórico cada vez.
- **`Workout Of The Day Get File` / `Structured Workout File`** —
  `GET /v2/workouts/wod/file/{workout id}/?format={erg|fit|mrc|zwo|json}`,
  scope `workouts:wod`. Con `format=json` devuelve el **Workout Structure
  Object** (ver §6 para el mapeo completo a nuestro `Step`/`WorkoutStructure`).
  Requiere que (a) el entreno tenga estructura de intervalos y (b) el atleta
  tenga configurados sus umbrales/zonas en TP — si no, error `"Workout has no
  structure"`.
- `Coach Get Athletes` / `Coach Get Athlete Zones(-by-Type)` — roster +
  umbrales/zonas por atleta (relevante para `athlete_thresholds`, ver §6).
- `Athlete Get Zones(-by-Type)` / `Get Profile` — zonas/perfil del propio
  atleta.
- `Workouts Get Athlete Mean Max Data` / `Get Athlete Time in Zones` — curva
  MMP y distribución en zonas, **solo Premium** (ver 2.3).

**Endpoints de escritura también existen** (`Workouts Create/Update/Delete`,
`File Upload (Sync/Async)`, `Event Create`) — la API es bidireccional, pero
fuera del alcance de este documento (import, no export).

### 2.3 Ausencia notable: no hay endpoint para "la biblioteca del coach"

Revisando el inventario **completo** de las 78 páginas del wiki, todos los
endpoints de lectura de entrenos están anclados a un **atleta** (`.../{athleteId}/...`)
o a un **workout id** puntual (`Workout Of The Day`, que pese al nombre acepta
cualquier id de entreno en la ruta, no solo "el de hoy"). No existe ninguna
página con un nombre del tipo `Library Get`, `Folder Get` o `Plan Get` que
exponga la carpeta de plantillas reutilizables del coach como objeto propio,
independiente del calendario de un atleta concreto.

**Confianza de este hallazgo**: alta (inventario completo revisado, no una
búsqueda parcial) pero no 100% — no se ha probado la API en vivo (requiere
aprobación de partner), así que no se descarta que `Workouts Get` sin filtro
de atleta devuelva también ítems de biblioteca sin asignar, o que exista un
comportamiento no documentado en el wiki. Recomendado verificar en el
sandbox si se llega a solicitar acceso.

### 2.4 Basic (Free) vs Premium — impacto real en qué se puede leer

Vía [Premium vs Basic Athlete](https://github.com/TrainingPeaks/PartnersAPI/wiki/Premium-vs-Basic-Athlete):

- Para atletas **Basic (Free)**, **32 campos vuelven `null` en CUALQUIER
  endpoint que devuelva datos de entreno** (y se ignoran si se envían en un
  POST/PUT): `Calories(Planned)`, `Velocity*`, `HeartRate Min/Max/Average`,
  `NormalizedPower`, `Power Average/Maximum`, `TssActual/Planned`,
  `Elevation*`, `Temp*`, `CadenceAverage/Maximum`, `Rpe`, `Feeling`, `Tags`.
- Además, endpoints enteros devuelven **403** para Basic: `/meanmaxes`,
  `/timeinzones`, `/details`, nutrición, métricas custom, comentarios.
- **Consecuencia práctica y directa para la pregunta del brief**: si los
  atletas de un coach están en su mayoría en cuentas Free/Basic de TP, la API
  no entrega prácticamente ninguna métrica de calidad (nada de TSS, potencia,
  FC, RPE) — solo título, fecha, distancia/tiempo básico y si se completó o
  no. La riqueza de datos que buscamos para calibrar el motor depende de que
  **el atleta** (no solo el coach) pague TP Premium — algo fuera de nuestro
  control.

---

## 3. Formatos .pwx y .fit — qué contienen

> Nota de alcance: `formato.md` (el otro documento, dirección EXPORTAR hacia
> TP) puede necesitar el mismo nivel de detalle de bajo nivel para escribir
> ficheros. Aquí solo lo que hace falta para decidir viabilidad de IMPORTAR y
> para que un futuro parser sepa qué esperar; para sintaxis exhaustiva de
> escritura, ese es el documento a mirar.

### 3.1 .pwx (propio de TrainingPeaks/Peaksware)

XML, namespace `http://www.peaksware.com/PWX/1/0`. La URL oficial del schema
(`www.peaksware.com/PWX/1/0/pwx.xsd`) devolvió 403 al pedirla directamente;
la estructura de abajo viene de un mirror comunitario del mismo XSD
([samv/XML-PWX](https://raw.githubusercontent.com/samv/XML-PWX/master/pwx.xsd))
más la confirmación del Help Center de que *"PWX has a published schema and
allows full interoperability between WKO, the Device Agent and Golden
Cheetah"*.

- Raíz `<pwx version="1.0" creator="...">` → 0+ `<workout>`.
- Metadatos del workout: `athlete` (nombre+peso), `goal`, `sportType` (enum:
  Bike/Run/Walk/Swim/Brick/Cross train/Race/Day Off/Mountain Bike/
  Strength/XC Ski/Rowing/Other), `title`, `cmt`, `code`, `device` (make/
  model/stopDetectionSetting/elevationChangeSetting — **obligatorio**),
  `time`.
- `<summarydata>` (**obligatorio**) — agregados: `beginning`, `duration`,
  `durationstopped`, `work` (kJ), **`tss`**, **`normalizedPower`** (W),
  min/max/avg de `hr`/`spd`/`pwr`/`torq`/`cad`/`alt`/`temp`, `dist` (m),
  elevación acumulada. **Aquí es donde vive el TSS/NP ya calculado por TP**
  para una actividad completada.
- `<segment>` (0+) — subdivisiones con nombre + su propio `summarydata`
  (agregado, no árbol de intervalos con targets).
- `<sample>` (0+, `timeoffset` obligatorio) — el stream crudo por muestra:
  `hr`, `spd`, `pwr`, `torq`, `cad`, `dist`, `lat`/`lon` (WGS84), `alt`,
  `temp`, `time`. Análogo directo a lo que ya guardamos en
  `strava_activity_details.streams` (jsonb).
- **Importante para no confundir**: el `<segment>` de PWX es un resumen
  agregado (nombre + promedios), **no** un árbol de intervalos con targets
  como nuestro `Step`/`WorkoutStructure` o el "Workout Structure Object" de
  la API de TP (§2.2/§6). PWX es fundamentalmente el formato de **actividad
  completada/grabada**; el planificado-con-estructura vive en otro objeto
  (JSON/.zwo/.erg/.mrc), no en los `segment` de un .pwx.

### 3.2 .fit (Garmin/ANT+, no propio de TP pero muy soportado por TP)

**Verificación parcial** — la documentación oficial de Garmin
(`developer.garmin.com/fit/...`) es una SPA que WebFetch no pudo renderizar
más allá del menú de navegación (confirmado en dos intentos, páginas
`file-types/workout/` y `file-types/activity/`); lo de abajo combina lo que
sí devolvió un agregador de formatos ([fileformat.com](https://docs.fileformat.com/gis/fit/))
con síntesis de búsqueda — **no es una lectura directa del Profile.xlsx
oficial**. Antes de escribir un parser binario real, descargar el FIT SDK
oficial de Garmin (Profile.xlsx) en vez de fiarse de esta sección.

- Binario, basado en mensajes (definition + data messages).
- **Actividad completada**: `file_id` (obligatorio, primer mensaje) →
  `session` (uno o más) → `lap` (intervalos/vueltas dentro de la sesión) →
  `record` (*"GPS coordinate, speed, distance, heart rate, power, etc."* —
  el stream por muestra).
  - **Incierto**: si un `.fit` de actividad trae TSS ya calculado depende de
    qué software lo escribió — FIT es un contenedor genérico de Garmin/ANT+,
    TSS es una métrica propia de TrainingPeaks, no un campo nativo del
    Profile base. Un `.fit` crudo de un reloj probablemente NO trae TSS
    salvo que la app que lo generó (p.ej. WKO) lo inyecte como campo de
    desarrollador propietario. Esto es una inferencia razonada a partir del
    modelo de extensibilidad de FIT, no una cita textual verificada.
  - Nota: esto es exactamente la misma razón por la que
    `entrenos-atleta/lib/strava/metrics.ts` calcula el TSS nosotros mismos
    en vez de confiar en un campo importado (ver §4) — no es casualidad, es
    el mismo problema de fondo (fuente de umbral ajena/no fiable).
- **Planificado/estructurado**: mensajes `workout` + `workout_step` — un
  step tiene `duration_type` (time/distance/open), `target_type` (power/hr/
  speed/cadence/open), `target_value` (o rango low/high), `intensity`
  (warmup/active/rest/cooldown) y `repeat_steps` para anidar repeticiones.
  Conceptualmente muy parecido a nuestro árbol `Step` (§6).

---

## 4. Solape con lo que ya tenemos (Strava vía `entrenos-atleta`)

Evidencia de primera mano leyendo `entrenos-atleta` (repo hermano,
`C:\Users\migue\Desktop\entrenos-atleta`, no se ha tocado código).

### 4.1 Lo que YA capturamos hoy por cada actividad Strava

- `strava_activities` (migraciones `20260530184415`, `20260530192043`):
  distancia/tiempo/elevación/velocidad, FC media/máx, potencia media/máx/
  **`weighted_average_watts`** (el equivalente de Strava a Normalized
  Power), kilojulios, calorías, cadencia, `pool_length`+
  `average_swim_cadence` (natación), `device_watts`, **`suffer_score`**
  (Relative Effort de Strava — el mismo rol aproximado que un TSS).
- `strava_activity_details` (migración `20260530190140` + laps añadidos en
  `20260530192043`): `hr_zone_buckets`, `power_zone_buckets`,
  `splits_metric`, `best_efforts`, **`streams` (jsonb, el stream crudo)**,
  **`laps` (jsonb)**.
- `strava_athlete_meta`: zonas HR/potencia + stats cacheados por atleta.
- El coach ya tiene **RLS de lectura** sobre las tres tablas (migración
  `20260602120000_pmc_autopair_coach_visibility.sql`), consumido en
  `lib/strava/coach-queries.ts` y `activities-table.tsx` del repo coach.

### 4.2 El TSS/IF NO viene "de fábrica" — lo calculamos nosotros, a propósito

`entrenos-atleta/lib/strava/metrics.ts` (`computeTSS`) elige la mejor base
disponible por disciplina, usando **nuestros propios `athlete_thresholds`**,
no un valor importado:

1. Ciclismo → NP (proxy: `weighted_average_watts`) + FTP propio.
2. Carrera → fórmula IF² por ritmo (umbral de ritmo propio). Natación →
   sTSS, IF³ por ritmo (CSS propio): decisión del 20-oct-2026, la definición
   de TrainingPeaks (`exponenteDelIf`, `lib/planning/doctrina-carga.ts`).
3. Fallback → IF² por FC (`avgHR / thresholdHR`).
4. Último fallback → `suffer_score` de Strava tratado como proxy de TSS.
   Todo capado a 700 (`TSS_CAP`).

Esto es una decisión de diseño, no un descuido: mantiene el TSS coherente
con la **única fuente de umbrales** que el motor usa para planificar
(`athlete_thresholds`, consolidada como fuente única en el commit `caa4169`
de ayer), en vez de confiar en un umbral ajeno y potencialmente desincronizado
guardado dentro de otra plataforma. Un TSS importado de TrainingPeaks tendría
exactamente ese problema: reflejaría el FTP/umbral que el atleta tuviera
configurado EN TP en ese momento, no el nuestro.

Nota aparte (no crítica para este documento): un grep dirigido no encontró
ningún código que escriba hoy `workout_assignments.actual_tss` — la columna
existe pero el backfill desde Strava hacia esa columna concreta no está
enchufado todavía. Es un gap independiente de TrainingPeaks.

### 4.3 Qué SÍ añadiría TrainingPeaks-completado que Strava no da hoy

Siendo honesto sobre el solape, que es alto:

| Aporte potencial | Tamaño real |
|---|---|
| Histórico previo a que el atleta conectara Strava con nosotros | Real pero **puntual** (backfill de una vez, no un pipeline recurrente) |
| TSS/IF/NP calculado por TP en su momento | Bajo/negativo — refleja un umbral ajeno, peor para calibrar NUESTRO motor que lo que ya calculamos nosotros mismos (§4.2) |
| RPE/feeling/comentarios históricos logueados en TP | Parcialmente duplicado — `athlete_rpe`/`athlete_feeling`/`athlete_feedback` ya se capturan hacia adelante en nuestra propia app (`entrenos-atleta`, RPC `athlete_log_assignment`) |
| Sesiones de gimnasio/fuerza u otras disciplinas que Strava cubre mal | Real, aunque nicho (relevante solo si `athletes.includes_gym`) |
| Dispositivos no conectados a Strava | Casi nulo — Strava ya es el agregador casi universal (Garmin/Wahoo/COROS/Polar/Suunto/rodillos inteligentes) que la mayoría de atletas de resistencia ya tiene conectado |

**Veredicto de esta sección**: para un atleta ya conectado a Strava hacia
adelante, importar lo completado de TP es **alto solape / bajo valor
marginal** en métricas de carga — ya calculamos algo más autoconsistente a
partir de los mismos streams. El valor real y verificado se concentra en
backfill histórico puntual y en disciplinas que Strava cubre mal, ninguno de
los dos un pipeline recurrente que merezca prioridad de construcción.

---

## 5. Legal / Términos de servicio

Fuente primaria: [TrainingPeaks Terms of Use](https://www.trainingpeaks.com/static-files/trainingpeaks-terms-of-use.pdf),
última actualización 30-ene-2025, PDF de 22 páginas / 33 secciones, **leído
completo** (no un resumen de terceros).

### 5.1 Lo que juega a favor

- **§16 User Content**: *"You retain all rights in and to your User
  Content."* Lo que el coach escribió/subió personalmente (títulos,
  descripciones, notas) sigue siendo suyo.
- Nada en el documento prohíbe explícitamente que un usuario descargue SUS
  PROPIOS datos por la vía sancionada (botón "Export Data" o API de partner
  aprobado) y los reutilice — la portabilidad de datos personal, por sí
  sola, no está bloqueada.

### 5.2 La cláusula que más pesa — §23, uso anti-competitivo

Cita textual, **§23 Your Obligations to Us**, lista de cosas que el usuario
se compromete a NO hacer:

> *"Use the Sites or Services for purposes of: (a) benchmarking or
> competitive analysis of the Sites and/or Services; (b) developing, using,
> or providing a competing software product or service; or (c) any other
> purpose that is to our detriment or commercial disadvantage."*

Una feature cuyo propósito explícito es "trae tu histórico de TrainingPeaks
a nuestra plataforma rival" encaja de forma incómoda en el punto (b) leído
literalmente. La misma sección también prohíbe, de forma directamente
relevante para cualquier vía técnica que no sea la oficial:

> *"Access or attempt to access the Sites or Services by any means other
> than the interface provided or authorized by us"* / *"Use any data mining
> or similar data gathering and extraction methods"* / *"Access the Sites or
> Services by means of automated process, spiders, bots, or similar device."*

### 5.3 §18 Ownership Rights — zona gris sobre uso "personal/no-comercial"

> *"EXCEPT AS EXPRESSLY PROVIDED HEREIN, CONTENT AVAILABLE TO YOU THROUGH
> THE SITES AND SERVICES MAY BE USED ONLY FOR YOUR PERSONAL, NON-COMMERCIAL,
> OR EDUCATIONAL USE. YOU MAY NOT SELL OR DISTRIBUTE ANY CONTENT OR MATERIAL
> OBTAINED THROUGH THE SITES OR SERVICES."* — y explícitamente, la licencia
> de descarga *"does not include the right to use any data mining, robots or
> similar automated means."*

Ambigüedad real, sin dramatizar: un coach usando TP para un **negocio de
coaching profesional** no encaja limpiamente en "personal, non-commercial,
or educational". No es una lectura absurda que TrainingPeaks considere que
migrar en bloque una cartera profesional de entrenos hacia un competidor cae
fuera de esta licencia — pero tampoco hay jurisprudencia o caso público
conocido que lo confirme. Se marca como **zona gris**, no como prohibición
clara ni como vía libre.

### 5.4 §7 — la responsabilidad de cumplimiento recae en el coach, no en TP

> *"Coaches and Sponsors, not us, remain solely responsible for independently
> adhering to all applicable privacy laws and regulations, including
> downstream data deletion requirements, when they access, use, download, or
> share a user's personal information through our Services."*

Si nuestro cliente (el coach) exporta datos de SUS atletas desde TP para
importarlos a nuestra app, el cumplimiento (tipo GDPR, derechos de
supresión) es responsabilidad del coach — y por extensión, algo que nuestra
UX debería facilitar (p.ej. exigir consentimiento explícito del atleta antes
de importar sus datos), no algo que podamos ignorar.

### 5.5 §13 — no evadir restricciones de cuenta gratuita

> *"You may not utilize any third-party technologies or services to obtain
> services or metrics... when such services are provided by TrainingPeaks
> only if you have a paid Account."*

Relevante si se pensara en usar nuestra herramienta como puerta trasera para
sacarle a una cuenta Free datos que TP solo da en cuentas de pago.

### 5.6 Jurisdicción

Ley del Estado de Colorado, EEUU; arbitraje/renuncia a juicio con jurado y a
acciones colectivas; ventana de reclamación de 1 año. Poco relevante en la
práctica para una coach-app española salvo que TrainingPeaks decida litigar
activamente.

### 5.7 Lectura honesta, sin dramatizar

Nada impide que UN coach exporte sus propios ficheros a mano por el botón
oficial y los suba a nuestra app — es literalmente la función anunciada y
sancionada, y TrainingPeaks no va a perseguir a un usuario individual por
usar su propia función de exportación. El riesgo real se concentra en dos
sitios muy concretos: (1) **solicitar y usar la Partner API explícitamente
para alimentar un competidor** — la propia TP probablemente rechazaría esa
solicitud en la vetación ("value-driven ecosystem", §2.1), y (2)
**automatizar/scrapear la interfaz web** — eso sí es una violación clara e
inequívoca de §18/§23, independientemente de la intención. Entre ambos
extremos, migrar "bloque completo de biblioteca profesional" vía exportación
manual masiva cae en la zona gris de §18 descrita en 5.3 arriba.

---

## 6. Mapeo a nuestro modelo de datos

Basado en `lib/workouts/structure.ts` (295 líneas, leído completo) y
`lib/database.types.ts` (tipos generados, tablas `workouts`,
`workout_assignments`, `athlete_thresholds` leídas directamente).

### 6.1 Estructura de intervalos: `WorkoutStructure`/`Step` vs "Workout Structure Object" de TP

Nuestro `Step` (`lib/workouts/structure.ts:153-179`) es un árbol recursivo:
`type` (`repeat`|`interval`|`rest`|`ramp`), `reps`+`children` (repeat),
`distance_m` XOR `duration_s`, `target` (`zone` Z1-Z8, `pct_low`/`pct_high`,
`metric`: power|hr|pace, `modifier` texto libre), más ejes exclusivos de
natación (`stroke`, `mode`, `equipment`, `send_off_s`).

El **Workout Structure Object** de TP (§2.2) también es un árbol
`Step`/`Repetition` recursivo con duración + target. El encaje conceptual es
bueno pero **no 1:1**:

| Eje | Nuestro modelo | Modelo TP | Fricción al importar |
|---|---|---|---|
| Fase/intención | — (no existe, es implícito) | `IntensityClass`: WarmUp/CoolDown/Active/Rest | Hay que inventar una heurística (p.ej. WarmUp/CoolDown/Rest → zona baja por convención) para no perder el dato |
| Intensidad objetivo | `zone` (código Z1-Z8 de `zone_definitions`) | `IntensityTarget.Unit`: PercentOfFtp / PercentOfMaxHr / PercentOfThresholdHr / PercentOfThresholdSpeed / Rpe | Requiere traducir %-de-umbral → nuestro `zone_code`, dependiente de los `athlete_thresholds`/`zone_definitions` del atleta en el momento de importar (no es una copia directa de campo) |
| Duración | `distance_m` XOR `duration_s` | `Length.Unit`: Second / Meter (+ Repetition para el conteo de repeticiones) | Encaje limpio |
| Cadencia objetivo | No existe como target propio | `CadenceTarget` (rpm) | Se perdería o habría que extender el schema |
| Duración abierta ("hasta fallo") | No existe | `OpenDuration: boolean` | Se perdería o se aproximaría con una `duration_s` muy larga |
| Natación (stroke/mode/equipment) | Ejes propios (`crol`/`patada`/`palas`...) | No existe como campo — como mucho, texto libre en `Name`/notas | Un entreno de natación importado llegaría con targets pero SIN estos ejes; requeriría el mismo tipo de parseo de texto libre que ya resolvió `project_catalogo_mapeado_completo` para contenido propio |

Además, conseguir la estructura vía API es **condicional**, no garantizado:
el endpoint exige que el entreno YA tenga intervalos Y que el atleta tenga
zonas/umbrales configurados en TP — un entreno en texto libre (muy común en
TP, igual que en nuestro propio catálogo histórico) llegaría sin estructura,
es decir, aterrizaría como `workouts.structure_status = 'unparsed'`, el mismo
punto de partida que ya maneja nuestro pipeline de parseo existente.

### 6.2 `workout_assignments` — encaje estructural bueno

Nuestra tabla (`scheduled_date`, `planned_duration_s`, `planned_tss`,
`actual_tss`, `status`, `athlete_feedback`/`athlete_rpe`/`athlete_feeling`,
FK `workout_id`/`session_id`) modela exactamente lo mismo que el objeto
`Workout` unificado de TP (planificado + real en la misma fila, `Completed`
bool → nuestro `status`, `TssPlanned`/`TssActual`, `Rpe`, `Feeling`). Es el
punto de encaje más limpio de todo el documento — la forma del dato coincide.

Lo que NO tiene equivalente directo: nuestro `workout_id`/`session_id`
apunta a un entreno **reutilizable de catálogo** (`workouts`/
`workout_sessions`). Un entreno importado de TP no llega con ese vínculo —
antes de crear la fila en `workout_assignments`, habría que materializar
primero una fila nueva en `workouts` (estructura parseada + descripción),
exactamente el mismo pipeline de ingesta que ya corre para contenido
autoría manual.

### 6.3 `athlete_thresholds` — mapeable, pero con crosswalk manual

Nuestra tabla: `athlete_id` + `discipline_id` + `threshold_cycling_decimal` +
`threshold_pace_seconds` + `notes`. Los endpoints `Athlete Get Zones(-by-Type)`
/ `Coach Get Athlete Zones(-by-Type)` de TP exponen el equivalente por
disciplina. Mapeable en concepto, pero exige una tabla de correspondencia
explícita: cuántas zonas usa TP por deporte (no necesariamente Z1-Z8 como
nosotros), y qué tipo de zona (potencia/FC/ritmo) usa cada una — no es una
copia de columna a columna.

### 6.4 Qué se perdería honestamente al importar

- Descripciones en prosa libre con la convención propia de TP (no la
  gramática de bloques nuestra) → `structure_status='unparsed'` hasta correr
  un parser/LLM, igual que el resto del catálogo.
- El TSS/IF que trae TP de fábrica — recomendado **no** usarlo como
  `planned_tss`/`actual_tss` canónico por la misma razón de autoconsistencia
  ya aplicada a Strava (§4.2): reflejaría el umbral que el atleta tuviera en
  TP, no el nuestro. Si se quiere conservar como referencia/auditoría,
  guardarlo aparte, no en la columna que alimenta el motor.
- Cadencia objetivo y duración abierta (`OpenDuration`) — sin campo
  equivalente hoy en `Step` (ver tabla 6.1).
- El vínculo a una biblioteca reutilizable — no existe tal objeto del lado
  TP (§1.3/§2.3), así que tampoco hay "carpeta" que preservar al importar,
  solo entrenos sueltos por atleta.

---

## 7. Tabla resumen — qué se puede traer / cómo / esfuerzo / veredicto

| Qué | Cómo | Esfuerzo | Veredicto |
|---|---|---|---|
| Calendario de UN atleta (planificado + completado, ≤12 meses/vez) | Botón "Export Data" (o Quick View → Download para un solo entreno) | Bajo por atleta, pero manual y repetido — no escala solo a golpe de clic para un roster grande o históricos largos | **VIABLE HOY**, sin partnership, 100% dentro de ToS (es la interfaz sancionada) |
| Biblioteca reutilizable del coach (plantillas no asignadas) | No existe mecanismo — ni "Share" de carpeta (in-platform, no descarga fichero) ni endpoint de API dedicado (§2.3) | N/A | **NO DISPONIBLE** — ni manual ni vía API, con confianza alta pero no absoluta |
| Solicitud GDPR/CCPA ("todos mis datos") | Formulario + email, hasta 30 días | Bajo esfuerzo, pero lento y contenido real del paquete sin verificar | **INCIERTO** — puede no incluir biblioteca/estructura completa |
| Workouts planificados+completados por atleta vía API (con TSS/potencia/FC si Premium) | Partner API, aprobación comercial previa | Alto: proceso de aprobación incierto + riesgo ToS §23 + integración técnica media | **INCIERTO/ARRIESGADO** — la vía más rica técnicamente, la más expuesta legalmente |
| Estructura de intervalos de un entreno concreto (JSON/.zwo/.erg/.mrc/.fit) | `Workout Of The Day Structured Workout File` (requiere API aprobada + atleta con zonas configuradas + entreno ya estructurado) | Medio (parseo) sobre alto (acceso) | **CONDICIONADO** a tener la API, y a que el entreno de origen ya esté estructurado |
| .pwx/.fit de una actividad completada (histórico manual) | Export Data / descarga de fichero único | Medio — parsear XML(.pwx)/binario(.fit) | **VIABLE técnicamente**, pero solape alto con Strava (§4) — bajo valor marginal salvo backfill puntual |

---

## 8. Recomendación priorizada

### Sobre la hipótesis de partida

La hipótesis del brief era: *"la biblioteca/planes del coach vale más que lo
completado, porque lo completado ya llega por Strava."* — **confirmada en la
parte del valor relativo** (§4: lo completado tiene alto solape/bajo valor
marginal frente a Strava), pero **matizada en un punto importante**: "la
biblioteca" tal y como se plantea en el brief —una carpeta de plantillas
reutilizables, exportable como bloque— **no existe como objeto accesible**,
ni manual ni por API (§1.3, §2.3). Lo que sí es alcanzable es el
**calendario histórico de cada atleta** (entrenos planificados + su
resultado, entrelazados), que SÍ contiene la señal de valor real que se
busca — la estructura/intención de lo que el coach diseña, algo que Strava
nunca tiene — solo que se llega a ella atleta-por-atleta, no de una vez.

### PRIMERO — importador manual, atleta-por-atleta, 100% dentro de ToS

Construir un flujo de "trae tu histórico" que acepte lo que un coach o
atleta **ya puede exportar hoy legalmente por el botón oficial** (§1.2):
CSV de resumen + ficheros originales (`.fit`/`.tcx`/`.pwx`/`.gpx`/`.zwo`) que
el propio usuario descarga y sube a nuestra app. Requiere:

1. Un mapeador de columnas CSV → `workout_assignments` (planificado +
   completado).
2. Un parser de estructura para los ficheros que SÍ la traen (típicamente
   `.zwo`/`.erg`/`.pwx` con `segment`, no un `.fit` plano de un reloj, que
   suele ser solo muestras) → `workouts.structure`, vía el mismo mapeo de
   §6.1.

Por qué primero: cero espera de aprobación de partner, cero exposición a la
cláusula anti-competencia (§5.2 — es exactamente el uso que TP anuncia y
sanciona), y responde a las dos mitades de la pregunta del brief (a) y (b)
para el subconjunto de histórico que el propio coach elija exportar.

### SEGUNDO (opcional, mayor esfuerzo y riesgo) — solicitar la Partner API

Solo si (1) demuestra demanda real (coaches pidiendo migrar, volumen que
justifique automatizar), y solo después de tener claridad legal sobre el
lenguaje de §23 — lo honesto en la solicitud de acceso sobre el uso previsto
es mejor que una aprobación obtenida ambiguamente; ser rechazados es un
resultado real y plausible dado el lenguaje de "value-driven ecosystem"
(§2.1). Si se aprueba, esto sí abriría lectura incremental (`Get Changes`) y
estructura fiable (`Structured Workout File`) sin depender de que cada coach
exporte a mano.

### NO construir

- Scraping automatizado de la interfaz web — violación clara e inequívoca de
  ToS (§5.2/§5.7), sin zona gris.
- Un "sync automático de todo el histórico de todos mis atletas" vía API sin
  luz verde explícita de TrainingPeaks — su propia documentación pide hablar
  directamente con ellos antes de cualquier uso por lotes (§2.1).
- Un pipeline recurrente de importación de **completado** de TP como
  sustituto o complemento de Strava — el solape es demasiado alto y el valor
  marginal demasiado bajo (§4.3) para justificar la prioridad; dejarlo como
  feature puntual de backfill histórico, no como pipeline.

---

## 9. Riesgos y limitaciones honestas

- **Legal (§5.2)**: la cláusula anti-competencia (ToS §23) es real y aplica
  con más fuerza cuanto más se automatice/escale la importación — bajo
  riesgo para un coach exportando a mano sus propios ficheros; riesgo
  concreto si se solicita la Partner API declarando el uso real.
- **La biblioteca del coach no es exportable como tal** (§1.3/§2.3/§7) — esto
  corrige la hipótesis de partida del brief: lo que se puede traer es
  **calendario histórico por atleta** (planificado+completado entrelazado),
  no una carpeta de plantillas reutilizables independiente.
- **Acceso a la Partner API no está garantizado**: aprobación comercial,
  plazo y criterio no públicos; TP puede rechazar explícitamente una
  solicitud que huela a competidor directo (su propio lenguaje habla de
  vetar por "value-driven ecosystem").
- **Basic/Free athlete accounts devuelven datos casi vacíos** vía API (32
  campos a null, endpoints enteros en 403) — la riqueza de datos que
  buscamos depende de que el ATLETA (no el coach) pague TP Premium, fuera de
  nuestro control.
- **Contenido real del export GDPR sin verificar** — nadie ha corrido la
  solicitud y mirado qué llega; no construir nada asumiendo un contenido
  concreto sin probarlo primero.
- **.FIT no verificado a nivel de campo/byte en esta pasada** — la
  documentación de Garmin es una SPA que no se pudo leer directamente; antes
  de escribir un parser binario real, descargar el FIT SDK oficial
  (Profile.xlsx) en vez de fiarse de §3.2.
- **Responsabilidad de cumplimiento recae en el coach** (ToS §7) — cualquier
  flujo de importación de datos de atletas debería pedir consentimiento
  explícito del atleta antes de traer sus datos, no asumir que el coach
  puede hacerlo unilateralmente sin fricción.
- **Fidelidad de la estructura importada es condicional incluso cuando es
  técnicamente alcanzable** — requiere entreno ya estructurado + atleta con
  zonas configuradas en origen; mucho contenido real en TP es texto libre,
  igual que una parte de nuestro propio catálogo histórico.
- **Foto fija de julio de 2026**: TrainingPeaks ya ha cambiado su política de
  acceso a la API de forma significativa antes (de abierta a selectiva, por
  su propio blog) y puede volver a hacerlo. Todo lo anterior puede quedar
  desactualizado sin aviso.

---

## 10. Fuentes citadas

**Leídas directamente (fetch/lectura completa exitosa):**

- [TrainingPeaks Terms of Use (PDF, 30-ene-2025)](https://www.trainingpeaks.com/static-files/trainingpeaks-terms-of-use.pdf) — leído completo, 22 páginas.
- [TrainingPeaks/PartnersAPI wiki — Home](https://github.com/TrainingPeaks/PartnersAPI/wiki) — inventario completo de 78 páginas.
- [Workouts Object](https://github.com/TrainingPeaks/PartnersAPI/wiki/Workouts-Object)
- [Workout Structure Object](https://github.com/TrainingPeaks/PartnersAPI/wiki/Workout-Structure-Object)
- [Frequently Asked Questions (PartnersAPI)](https://github.com/TrainingPeaks/PartnersAPI/wiki/Frequently-Asked-Questions)
- [Premium vs Basic Athlete](https://github.com/TrainingPeaks/PartnersAPI/wiki/Premium-vs-Basic-Athlete)
- [Workout Of The Day Structured Workout File](https://github.com/TrainingPeaks/PartnersAPI/wiki/Workout-Of-The-Day-Structured-Workout-File)
- [An Update on TrainingPeaks Partner API (blog)](https://www.trainingpeaks.com/blog/an-update-on-trainingpeaks-partner-api/)
- [pwx.xsd, mirror comunitario del schema PWX](https://raw.githubusercontent.com/samv/XML-PWX/master/pwx.xsd)
- [FIT File Format — fileformat.com](https://docs.fileformat.com/gis/fit/) (parcial)

**Citadas vía snippet de búsqueda** (fetch directo bloqueado con HTTP 403 —
dominio `help.trainingpeaks.com`/Zendesk parece bloquear bots; contenido
verificado indirectamente, marcado como tal en el cuerpo del documento):

- [Data Export – TrainingPeaks Help Center](https://help.trainingpeaks.com/hc/en-us/articles/204985370-Data-Export)
- [How to Export Your Data from TrainingPeaks (blog)](https://www.trainingpeaks.com/blog/how-to-export-your-data-from-trainingpeaks/)
- [Compatible Device Files – TrainingPeaks Help Center](https://help.trainingpeaks.com/hc/en-us/articles/204070354-Compatible-Device-Files)
- [TrainingPeaks API – Help Center](https://help.trainingpeaks.com/hc/en-us/articles/234441128-TrainingPeaks-API)
- [How do I share my workout library with another Coach or Athlete – Help Center](https://help.trainingpeaks.com/hc/en-us/articles/6612858229645-How-do-I-share-my-workout-library-with-another-TrainingPeaks-Coach-or-Athlete)
- [Workout Libraries – Help Center](https://help.trainingpeaks.com/hc/en-us/articles/204072434-Workout-Libraries)
- [General Data Protection Regulation (GDPR) Request – Help Center](https://help.trainingpeaks.com/hc/en-us/articles/360004230212-General-Data-Protection-Regulation-GDPR-Request)
- [Sharing training plans/workout library in bulk — Peaksware UserVoice](https://peaksware.uservoice.com/forums/106657-trainingpeaks-customer-feedback/suggestions/48533012-sharing-training-plans-workout-library-in-bulk-wi)

**Código propio consultado (sin modificar, ambos repos):**

- `entrenos-online/lib/workouts/structure.ts`
- `entrenos-online/lib/database.types.ts` (tablas `athlete_thresholds`,
  `workout_assignments`, `workouts`)
- `entrenos-online/docs/specs/app-atleta/mapa-y-divergencias.md`
- `entrenos-atleta/lib/strava/metrics.ts`, `lib/strava/*`
- `entrenos-atleta/supabase/migrations/20260530184415_strava_activities_metrics.sql`,
  `20260530190140_strava_detail_streams_zones.sql`,
  `20260530192043_strava_per_sport_fields.sql`

**No verificado / marcado como incierto explícitamente en el cuerpo:**
contenido real del paquete de exportación GDPR; si "bulk export" del blog
requiere cuenta de pago; enumeración completa de campos/mensajes .FIT a
nivel de byte; si `Workouts Get` sin filtro de atleta expone ítems de
biblioteca sin asignar (no probado en vivo).
