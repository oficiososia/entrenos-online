# Sacar la biblioteca de TrainingPeaks — caminos investigados

**Fecha**: 24 de agosto de 2026.
**Pregunta**: cómo sacar la Workout Library del entrenador (no el calendario) de TrainingPeaks
a un formato importable. Confirmado antes de investigar: **el export CSV de TP es del
calendario** (`historico-tp/y2425|y2526/workouts.csv`, 1.112 sesiones, sin columna de
carpeta, 37% sin descripción) — esa vía ya está agotada y no se repite aquí.

**Método**: fuentes primarias donde se pudo. El centro de ayuda de TrainingPeaks
(`help.trainingpeaks.com`) está detrás de Zendesk/Cloudflare y **bloqueó todos los intentos
de lectura directa (403)** — lo que viene de ahí es lectura indexada por buscador
(snippet), no lectura directa del artículo, y se marca así explícitamente en cada caso.
Los **Términos de Uso sí se leyeron directos**, en PDF, página a página — ver §4.

---

## 1. Respuesta corta

**No existe ningún camino que sea a la vez barato (≈30 acciones) y limpio (dentro de los
términos).** Los dos caminos baratos que existen — la herramienta comunitaria
`tp2intervals` y automatizar nosotros mismos con Playwright — incumplen los Términos de
Uso de TrainingPeaks de forma explícita y doble (acceso no autorizado/automatizado +
"producto competidor"). El único camino limpio y barato **posible** (WKO5, el cliente
oficial de escritorio) está sin verificar y es dudoso que cubra la Library sin tocar el
calendario de un atleta. El camino limpio que sí funciona seguro es manual, entreno a
entreno, y cuesta lo que cuesta: del orden de 1.500 acciones humanas.

Recomendación, en una frase: **probar WKO5 en vivo con su cuenta real antes que nada** (es
gratis de intentar, es oficial, y si cubre la Library entera resuelve el problema sin
riesgo); si no cubre la Library, **transcripción manual priorizada por carpeta**, no
`tp2intervals`. Detalle y porqué en §7.

---

## 2. No hay export de la Workout Library — confirmado, no una vez sino cuatro

Cuatro fuentes independientes, ninguna afiliada a TrainingPeaks, dicen lo mismo:

1. **Xert** (competidor que documenta cómo migrar datos desde TP para sus propios
   usuarios): su FAQ dice que el export de TP genera `.FIT`/`.TCX` de **datos de
   calendario** ("*you'll only be able to export 1 year of data at a time*") y que el
   acceso de terceros a la API está cerrado **desde diciembre de 2016**. No distingue
   Library de calendario porque, para ellos, esa distinción no existe: solo hay
   calendario.
2. **UserVoice de Peaksware** (foro oficial de sugerencias de TrainingPeaks): la petición
   *"Backup for all Workouts"* está marcada **Completed** desde el 27-abr-2016, con un
   Product Manager de TP respondiendo que ya se puede *"bulk export all of your training
   data... uploaded workout files, workout data, and metrics"* — remitiendo al mismo
   export de calendario. Es decir: cuando a TrainingPeaks se le pidió expresamente un
   backup de la Library, **contestaron con el export de calendario**, como si fueran lo
   mismo. No lo son (nuestro propio CSV no tiene columna de carpeta).
3. **Otra petición sin resolver en el mismo foro**, *"Sharing training plans/workout
   library in bulk with associated coaches"*, sigue abierta pidiendo precisamente lo que
   falta: mover la Library en bloque. Que siga abierta después de años es la prueba más
   directa de que no existe.
4. **El propio flujo de export por entreno** (ver §5) confirma la ausencia de una vía de
   Library: para exportar CUALQUIER entreno hay que sacarlo antes de la Library y meterlo
   en el calendario. Si hubiera un export de Library, ese paso intermedio no haría falta.

**Lo que sí existe, y es distinto — compartir carpetas** (`How do I share my workout
library with another TrainingPeaks Coach or Athlete`, help center, vía snippet): un coach
puede compartir una carpeta completa de su Library con otra cuenta de TrainingPeaks
(coach o atleta). Es una función real, a nivel de carpeta (nuestra granularidad de ~30).
**Pero comparte DENTRO del ecosistema de TrainingPeaks — no produce ningún fichero.** La
cuenta receptora tiene el mismo problema que nosotros: sacarlo de ahí sigue exigiendo el
export por entreno de §5. No resuelve nada por sí sola, pero es la pieza que hace
plausible que WKO5 (que sí es un cliente que se lleva la cuenta entera a un disco) sea la
vía a probar primero.

---

## 3. La API de TrainingPeaks — cerrada a un entrenador individual

Confirmado por el propio blog de TrainingPeaks, *"An Update on TrainingPeaks Partner
API"* (vía snippet, no lectura directa — el dominio es `trainingpeaks.com/blog`, no
Zendesk, pero el fetch directo no se intentó dos veces tras el primer resultado limpio):

> "At this time access to the API is not available for personal use."

> "If you are a developer of a commercial fitness application or fitness device and
> would like access to the TrainingPeaks API please submit information about your
> company..."

Es un programa de partners para **empresas**, revisado caso a caso ("*we are being
selective in our partnerships*"; el mismo post reconoce que a algunos solicitantes se les
ha denegado el acceso). Un entrenador individual, aunque sea el titular de una cuenta
Coach de pago, no encaja en el perfil que piden.

**No verificado**: si a pesar de eso se consiguiera acceso, no pude confirmar si el
Partner API expone endpoints de Library/exercise-library o solo de calendario
(`athletes`, `workouts` de calendario, `metrics`, `routes`). El wiki público
(`github.com/TrainingPeaks/PartnersAPI/wiki`) lista esas categorías pero el contenido
recuperado fue parcial y no permite confirmar ni descartar un endpoint de Library. Dado
que además es una vía cerrada para nosotros por el punto anterior, no se investigó más a
fondo.

---

## 4. Qué prohíben los términos — texto verbatim, leído del PDF, no de un resumen

**Fuente primaria**: `trainingpeaks.com/static-files/trainingpeaks-terms-of-use.pdf`,
*Last Updated July 28, 2026* (siete días después de que Garmin comprara TrainingPeaks,
22-jul-2026 — dato de contexto, sin relación confirmada entre ambas fechas). Se leyó el
PDF completo página a página, no un resumen de buscador.

**Corrección a lo que ya teníamos anotado.** `docs/specs/apis-integracion/panorama.md`
decía *"su §23 prohíbe apps competidoras"*, tomado de una sonda ligera. Es
**aproximadamente cierto pero impreciso**: la sección 23 no se llama "API" ni habla solo
de apps competidoras — se llama **"23. YOUR OBLIGATIONS TO US"**, es una lista general de
conductas prohibidas para CUALQUIER usuario, y cubre bastante más que la competencia. Un
primer intento de leer este mismo PDF con la herramienta de resumen automático
**inventó una numeración de sub-secciones (23.1/23.2/23.3) que no existe en el
documento real** — exactamente el tipo de fallo que esta investigación tenía que evitar.
Lo de abajo es la cita literal, verificada con lectura directa.

### 4.1 Sección 23 — "YOUR OBLIGATIONS TO US" (p. 16-18)

El usuario declara que no va a, ni directa ni indirectamente:

> "Reverse engineer, disassemble, decompile, decode, or adapt the Sites or Services, or
> otherwise attempt to derive or gain access to the source code of the Sites or Services
> in whole or in part;"

> "Access or attempt to access the Sites or Services by any means other than the
> interface provided or authorized by us;"

> "Bypass or breach any security device or feature used for or contained in the Sites or
> Services;"

> "Use the Sites or Services for purposes of: (a) benchmarking or competitive analysis of
> the Sites and/or Services; (b) developing, using, or providing a competing software
> product or service; or (c) any other purpose that is to our detriment or commercial
> disadvantage;"

> "Access the Sites or Services by means of automated process, spiders, bots, or similar
> device;"

> "Use any data mining or similar data gathering and extraction methods in connection
> with the Sites or Services;"

> "Use, or assist others to use, the Sites or Services in any manner that is not
> expressly permitted by these Terms; or"

> "Allowing unauthorized access, whether intentionally or unintentionally, to the Sites
> and/or Services."

Y la consecuencia, en el mismo apartado:

> "The license granted to you under these Terms to access and use the Sites and Services
> shall terminate if you violate any of the restrictions in these Terms."

### 4.2 Sección 13 — "RESTRICTIONS ON THE USE OF THIRD PARTY SERVICES AND TOOLS" (p. 6)

> "You may not utilize any unauthorized third-party technologies or services to obtain
> premium services or metrics without a subscription, including (without limitation),
> using such third-party services to scrape data from your Account."

### 4.3 A quién alcanza esto, en concreto

- **`tp2intervals`** (y cualquier herramienta prima-hermana) se autentica copiando la
  cookie de sesión `Production_tpAuth` y llamando a un endpoint interno
  (`tpapi.trainingpeaks.com`) que no es "the interface provided or authorized" para ese
  fin. Eso es, literalmente, "access... by any means other than the interface provided",
  "automated process... bots", y "data mining or similar data gathering and extraction
  methods" — tres cláusulas distintas, no una lectura forzada.
- **Construirlo nosotros mismos** con Playwright (el repo ya tiene arnés de Playwright
  para devtest, `reference_devtest_arnes_playwright.md`) cae exactamente en la misma
  cláusula de "automated process... bots" — no cambia nada usar nuestro propio script en
  vez de uno ajeno.
- **Usar los datos para poblar el catálogo de `entrenos-online`** activa además la
  cláusula de "competing software product or service": esta app es, en el sentido llano
  del término, un competidor de TrainingPeaks (planes de entreno estructurados,
  modelo entrenador-atleta, con IA). No hace falta que el método de extracción sea
  automatizado para que esta cláusula aplique — basta con el USO posterior de los datos.
- **Leer la Library en pantalla y volver a escribir el entreno a mano** (§7, camino
  recomendado como base) **no** activa ninguna de estas cláusulas: es exactamente el uso
  para el que la Sección 6 da licencia ("*obtaining athletic information, coaching,
  training and tracking*"). El límite no es "sacar el contenido", es "sacarlo sin pasar
  por la interfaz autorizada, en bloque y de forma automatizada".

**No verificado**: existe un "Partner API Agreement" o "Developer Agreement" separado
que rige a quien SÍ consigue acceso de partner — no es este documento (este es el Terms
of Use de consumo general) y no se ha localizado ni leído. Si algún día se persigue la
vía de partner, hace falta ese documento, no este.

---

## 5. Export de un entreno suelto — sí existe, pero uno a uno y con un paso previo

Confirmado por triangulación de varios snippets del centro de ayuda de TrainingPeaks (no
lectura directa — 403 en todos los intentos sobre `help.trainingpeaks.com`) más una
fuente de terceros (FulGaz, que documenta el mismo flujo para sus propios usuarios):

- **Formatos**: `.FIT` siempre; además `.ERG`/`.MRC`/`.ZWO` si el entreno está basado en
  potencia. Un entreno basado en FC, ritmo o RPE **solo** exporta a `.FIT`.
- **El paso que cambia todo**: *"You will not see an export button until the workout is
  applied to the calendar."* — el botón Export vive en el Quick View de un entreno EN EL
  CALENDARIO, no en la vista de carpeta de la Library. Para exportar un entreno de la
  Library hay que: abrirlo → arrastrarlo a una fecha del calendario → abrir su Quick View
  → Export → elegir formato → descargar. **Cada entreno, una vez.**
- **No hay selección múltiple** en ningún paso de ese flujo, en ninguna fuente consultada.

Esta mecánica concreta ("hay que ponerlo en el calendario primero") viene de contenido
indexado por buscador, no de una lectura directa del artículo — el 403 de Zendesk lo
impidió en cuatro intentos distintos, con dos artículos distintos del help center y
también con el equivalente de FulGaz (Zendesk también). Se anota como **verificado por
triangulación de fuentes secundarias, no por lectura primaria directa.**

**Coste**: para ~1.500 entrenos, del orden de 1.500 × 6 pasos. Descartado por la propia
vara del entrenador ("un camino que exija 1.500 acciones a mano no sirve").

---

## 6. El puente de intervals.icu — no existe hacia la Library, solo hacia el reloj

Esto confirma y afina lo que ya estaba en `docs/specs/apis-integracion/panorama.md` y
`dispositivos-y-lectura.md`: intervals.icu es el puente al RELOJ (Garmin, COROS, Wahoo,
Suunto, Zwift), no a TrainingPeaks. Nuevo en esta investigación:

- **intervals.icu no tiene ninguna sincronización nativa/oficial con TrainingPeaks**, ni
  de calendario ni de Library. Confirmado en su propio foro (hilo *"Can You Import TP
  calendar?"*): la única respuesta que se da a quien pregunta es señalar hacia una
  herramienta de terceros.
- **Esa herramienta de terceros es `tp2intervals`** (`github.com/freekode/tp2intervals`,
  discutida en `forum.intervals.icu/t/tp2intervals-copy-trainingpeaks-and-trainerroad-workouts-plans-to-intervals`).
  Es la única vía, oficial o no, que dice cubrir la Library completa:

  > "Copy whole training plan **and workout library** from TrainingPeaks" (cuentas de
  > coach).

  Si la descripción es literal, esto cubriría exactamente nuestra unidad de trabajo: las
  ~30 carpetas, no los ~1.500 entrenos. Es, en alcance, el camino más prometedor de todo
  el informe.
- **Cómo se autentica — y por qué es el problema**: la guía del propio proyecto pide
  copiar la cookie `Production_tpAuth` desde las peticiones del navegador ya logueado en
  TrainingPeaks y pegarla en la configuración de la herramienta. No usa la Partner API en
  ningún momento. Es exactamente el patrón de acceso que la Sección 23 prohíbe (ver §4.3).
- **Disclaimer de la propia herramienta**: una sola línea, *"Only for educational
  purposes"*. Ningún aviso sobre riesgo de cuenta, ningún matiz sobre los términos.
- **Estado del proyecto**: la discusión más activa localizada es de **marzo de 2024**
  (versión 0.5.2, varios usuarios confirmando que "funciona"). No se encontró actividad
  ni confirmación de que siga funcionando en 2026 — TrainingPeaks puede romper el
  endpoint interno que usa en cualquier momento sin aviso, y ya lo ha hecho antes con
  otras integraciones de terceros (el acceso abierto de API se cerró en dic-2016 según
  Xert; Golden Cheetah documentó en su lista de correo la baja de su sincronización con
  TP en un "December 7th" sin que se haya fijado el año exacto). Es un patrón, no un caso
  aislado: TrainingPeaks corta estos puentes con cierta regularidad.
- **Riesgo de mantenimiento**, no solo legal: como con intervals.icu mismo
  (`dispositivos-y-lectura.md` ya lo señala: "lo sostiene esencialmente una persona"),
  `tp2intervals` es un proyecto de un solo desarrollador. Doble punto de fallo.

---

## 7. Otras herramientas

| Herramienta | Qué hace | Dirección | Estado |
|---|---|---|---|
| **WKO5 / WKO+** (escritorio, oficial de TrainingPeaks — listado como "Site" propio en sus mismos Términos de Uso) | Vinculado a la cuenta, sincroniza automáticamente; exporta cada entreno a formato WKO, TP o el fichero original | TP → local | **A probar en vivo.** Ver razonamiento abajo |
| **Compartir Library entre cuentas TP** (oficial, `help.trainingpeaks.com/.../How-do-I-share-my-workout-library`) | Comparte una carpeta entera con otra cuenta de coach o atleta | TP → TP | Real, pero no saca nada a un fichero — no resuelve el problema |
| **TrainerDay / AI Endurance** | Bridges bidireccionales confirmados **para ESCRIBIR planificados en TP** (`panorama.md`, sonda de julio) | Solo confirmada la dirección icu/nuestra app → TP | **No verificado en la dirección que necesitamos** (leer la Library DESDE TP). No se investigó esta vez por no haber indicio de que la cubran; posible vía futura si se agota todo lo demás |
| **Golden Cheetah** | Analítica open-source con sync a TP en el pasado | TP → local | Deprecado, sin fecha exacta confirmada — corrobora que TP cierra estos puentes con el tiempo |

### Por qué WKO5 es el primer experimento, no una recomendación cerrada

Es el único candidato que podría ser barato Y limpio a la vez, porque:

- Es **software oficial de TrainingPeaks** (aparece nombrado junto a `trainingpeaks.com`
  en la portada de sus propios Términos de Uso como uno de los "Sites" cubiertos). Usarlo
  con las credenciales reales del entrenador es exactamente el uso que la Sección 6 del
  ToS autoriza — no hay cláusula de la Sección 23 que toque.
- Su propia documentación dice que sincroniza automáticamente y que **"downloads all new
  workouts and all changes to workouts since its last download"** — si esto incluye la
  Library completa (no solo lo que ha tocado el calendario de un atleta concreto), sería
  el único camino que da acceso masivo sin automatizar nada prohibido.

Pero **dos cosas concretas no están verificadas y son las que deciden si sirve**:

1. **Si cubre carpetas de Library que nunca se han asignado al calendario de ningún
   atleta.** WKO5 es, por diseño, una herramienta de análisis de rendimiento centrada en
   atleta+calendario (TSS, PMC), no un gestor de biblioteca de plantillas. Las carpetas
   tipo `ZONA3 RUN` con ~100 entrenos que nunca se han arrastrado a ningún calendario
   podrían no sincronizar. Esto es justo el dato que el entrenador ya advirtió que
   importa: la carpeta es la coordenada, y si WKO5 no trae las carpetas no sirve aunque
   traiga entrenos sueltos.
2. **Si el export desde WKO5 es también uno a uno.** La documentación describe "Save as"
   sobre cada entreno en el árbol de la izquierda — no se encontró mención de selección
   múltiple ni export en lote. Si es así, WKO5 resuelve el acceso (todo baja localmente
   sin tocar el calendario) pero no necesariamente el volumen de trabajo de sacarlo a
   ficheros individuales — aunque un acceso local a la base de datos de WKO5 podría, en
   teoría, evitar ese paso; no se investigó el formato de esa base de datos porque se
   sale del alcance de "cero escrituras en la base, cero código de producción" de este
   encargo, y tocar el almacenamiento interno de una app de terceros empieza a rozar el
   "reverse engineer" de la Sección 23 si se hace sin más permiso que el de usuario.

Es una prueba de 10-15 minutos con la cuenta real del entrenador (crear/usar un WKO5 de
prueba, vincular, ver si aparecen las carpetas de Library sin tocar ningún calendario) y
determina si merece la pena seguir por aquí o si hay que ir directo a §8.

---

## 8. Comparativa y recomendación

| Camino | Realista | Coste manual | Cumple términos | Verificado |
|---|---|---|---|---|
| **1. WKO5 (probar primero)** | Sí, a probar | Bajo si cubre la Library; si no, no aplica | **Sí** — uso oficial autorizado | No — cobertura de Library y modo de export sin confirmar |
| **2. Transcripción manual, entreno a entreno** | Sí, siempre funciona | Alto (~1.500 lecturas + reescritura), pero repartible por carpeta/prioridad | **Sí** — uso normal de la cuenta | Sí, es el camino que no depende de nada por confirmar |
| **3. Metadatos de carpeta sin abrir cada entreno** | Probable, columnas exactas sin confirmar | Bajo (~30 aperturas de carpeta) | **Sí** | No — no se confirmó qué muestra la vista de lista sin abrir cada entreno; y aunque funcione, **no da la estructura**, solo nombre/carpeta y quizá duración — sirve de censo previo, no de importación |
| **4. `tp2intervals`** | Sí, funciona técnicamente (según su propia documentación, no probado por nosotros) | Bajo (~30 acciones, por carpeta/plan) | **No** — incumple Sección 23 (acceso no autorizado, automatizado, data mining) y Sección 13 (scraping de terceros); y el USO de los datos en nuestro catálogo activa además la cláusula de "competing software" | Alcance de Library confirmado por su propia doc; estado 2026 sin confirmar (última actividad hallada: 2024) |
| **5. Scraping DIY (Playwright)** | Sí, técnicamente | Bajo | **No** — misma cláusula que el nº4, sin ni la ventaja de ser herramienta ya hecha | — |
| **6. API de Partners de TrainingPeaks** | No, para un entrenador individual | — | Sería la vía limpia por diseño, pero no es alcanzable | Cerrada a "personal use" por su propio blog; cobertura de Library del API sin confirmar |
| **7. Compartir Library con otra cuenta TP** | Es real, pero no resuelve el problema (se queda dentro de TP) | Bajo (~30) | Sí | Sí, función documentada — descartada por no producir un fichero |
| **8. TrainerDay / AI Endurance como bridge de lectura** | Sin evaluar en esta pasada | — | Sin evaluar | No — no se investigó esta dirección específica |

### Recomendación

1. **Probar WKO5 en vivo, ya, con la cuenta real** (§7). Es gratis de intentar, oficial, y
   si cubre las carpetas de Library sin necesidad de tocar el calendario de ningún
   atleta, resuelve el problema entero sin ningún riesgo de términos. Es la única prueba
   de esta lista que puede cambiar la recomendación completa, así que es lo primero.
2. **Si WKO5 no cubre la Library** (lo más probable dado su diseño centrado en
   atleta/calendario, pero sin confirmar): **transcripción manual, priorizada por
   carpeta**, no en un solo bloque de 1.500. El propio entrenador puede decidir el orden
   (empezar por las zonas/disciplinas que más usa) y convertirlo en un flujo continuo en
   vez de una migración bloqueante. Es el único camino sin ninguna duda de cumplimiento.
3. **`tp2intervals` queda documentado, no recomendado.** Es real, es el más barato, y
   técnicamente resolvería el problema del volumen (30 carpetas, no 1.500 entrenos) mejor
   que cualquier otra cosa de esta lista. Pero incumple los términos de forma explícita y
   por partida doble, con el riesgo de que TrainingPeaks suspenda la cuenta del
   entrenador (la propia Sección 23 lo dice: la licencia de uso termina si se incumple
   cualquiera de estas restricciones) — y esa cuenta es su herramienta de trabajo con
   TODOS sus atletas actuales, no solo la Library. **La decisión de asumir ese riesgo es
   suya, no nuestra**, y por eso se documenta en vez de omitirse.

---

## 9. Lo que no se pudo verificar — lista explícita

- **La mecánica exacta de "hay que poner el entreno en el calendario antes de poder
  exportarlo"** (§5): viene de contenido indexado por buscador sobre el centro de ayuda
  de TrainingPeaks, no de una lectura directa del artículo. Cuatro intentos de lectura
  directa sobre `help.trainingpeaks.com` (dos artículos) y uno sobre el equivalente de
  FulGaz devolvieron 403 en los cuatro casos.
- **Si el Partner API de TrainingPeaks expone algún endpoint de Library/exercise-library**
  frente a solo calendario — el wiki público se recuperó de forma parcial y no permite
  confirmar ni descartar.
- **Si existe un Partner API Agreement / Developer Agreement separado** del Terms of Use
  general que se leyó — no se localizó ni se leyó; regiría a quien sea aceptado como
  partner, y este informe no cubre ese documento.
- **Si WKO5 sincroniza carpetas de Library que nunca se asignaron al calendario de ningún
  atleta**, y si su export es uno a uno o admite lote — descrito solo por snippets de su
  propio centro de ayuda (Zendesk, mismo bloqueo de lectura directa).
- **El estado en 2026 de `tp2intervals`** — la actividad más reciente localizada en el
  foro de intervals.icu es de marzo de 2024. No se encontró confirmación de que el
  endpoint interno que usa (`tpapi.trainingpeaks.com`) siga respondiendo igual hoy.
- **La dirección de lectura de TrainerDay / AI Endurance** (¿pueden traer la Library
  DESDE TrainingPeaks, no solo escribir en ella?) — no evaluada en esta investigación;
  la sonda previa del repo (`panorama.md`) solo miró la dirección de escritura.
- **Qué columnas muestra exactamente la vista de carpeta de la Library sin abrir cada
  entreno** (§8, camino 3) — no confirmado; si solo da el nombre, su utilidad como censo
  previo es menor de lo que parece.
- **La fecha exacta en que Golden Cheetah perdió su sincronización con TrainingPeaks** —
  la fuente da "December 7th" sin año; se usa solo como corroboración de patrón, no como
  dato con fecha fijada.

---

## 10. Fuentes

**Leídas de forma directa y primaria:**
- Términos de Uso de TrainingPeaks (PDF completo, página a página):
  `https://www.trainingpeaks.com/static-files/trainingpeaks-terms-of-use.pdf`
  ("Last Updated July 28, 2026")

**Vía snippet de buscador (help center bloqueado por 403 en lectura directa):**
- Workout Libraries — `help.trainingpeaks.com/hc/en-us/articles/204072434`
- Data Export — `help.trainingpeaks.com/hc/en-us/articles/204985370`
- Structured Workout sync and Manual Export — `help.trainingpeaks.com/hc/en-us/articles/115000325647`
- Structured Workout Export FAQs — `help.trainingpeaks.com/hc/en-us/articles/115001844087`
- How do I share my workout library with another TrainingPeaks Coach or Athlete —
  `help.trainingpeaks.com/hc/en-us/articles/6612858229645`

**Leídas de forma directa (no Zendesk):**
- An Update on TrainingPeaks Partner API — `trainingpeaks.com/blog/an-update-on-trainingpeaks-partner-api/`
- UserVoice, "Backup for all Workouts" —
  `peaksware.uservoice.com/forums/106657-trainingpeaks-customer-feedback/suggestions/13603572-backup-for-all-workouts`
- Xert, exportar datos de TrainingPeaks — `baronbiosys.com/faq-items/exporting-trainingpeaks-data/`
- tp2intervals (README) — `github.com/freekode/tp2intervals`
- Foro intervals.icu, hilo de tp2intervals —
  `forum.intervals.icu/t/tp2intervals-copy-trainingpeaks-and-trainerroad-workouts-plans-to-intervals/63375`
- Foro intervals.icu, "Bulk Transfer of Workouts from Training Peaks?" —
  `forum.intervals.icu/t/bulk-transfer-of-workouts-from-training-peaks/48611`
- Foro intervals.icu, "Can You Import TP calendar?" —
  `forum.intervals.icu/t/can-you-import-tp-calendar/71128`
- WKO5 — sync y export — `wko5.zendesk.com/hc/en-us/articles/8042790788237`,
  `wko5.com/sync`, `wko5.com/workouts`

**Contexto interno ya existente en el repo (releído, no repetido aquí):**
- `docs/specs/apis-integracion/panorama.md` — marco de dos capas (PLANES/SENSOR) y la
  sonda original de puentes de escritura hacia TP
- `docs/specs/apis-integracion/dispositivos-y-lectura.md` — intervals.icu como puente al
  RELOJ, no a TrainingPeaks; compra de TrainingPeaks por Garmin (22-jul-2026)
- `docs/specs/apis-integracion/conexion-nativa-icu.md` — cómo quedó construida nuestra
  integración con intervals.icu (publicar el plan, no traer su Library — confirmado sin
  relación con esta pregunta)
- `docs/_archivo/investigacion-junio-2026/research/research-trainingpeaks-intervals-2026-06-19.md` —
  modelo de datos de TP vs intervals.icu, formatos de export por entreno suelto
