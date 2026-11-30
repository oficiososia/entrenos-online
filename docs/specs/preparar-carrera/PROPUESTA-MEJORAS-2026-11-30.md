# Preparar carrera / Competiciones: propuesta de mejoras de producto (30-nov-2026)

Revisor: PM de deporte de resistencia + entrenador exigente + corredor popular. **Solo lectura**:
sin código, sin BD y sin IA. No busca errores (eso lo hizo `JUICIO-CALIDAD-2026-11-29.md`): busca qué
haría el producto **más deseable**. Material: el PDF y las capturas de `entrenos-atleta/.qa-shots/competiciones/`
(`motor-pintado-pdf-hojas`, `carla-nexo-prod-*`, `formulario-publico-*`, `peso-*`, `guia-*`, `juicio-fix-*`),
las specs (MOTOR-UNICO, NUTRICION-TOMAS, MAPA-RECORRIDO, RITMO-POR-DESNIVEL, GUIA-CARRERA, FEDERACIONES)
y los límites de `docs/legal/preparar-carrera/VALIDACION-*.md`.

**Límites que se respetan en todo el documento:** sin dieta diaria; el peso no sale del navegador; sodio
y bebida sin cifra personal; todo lo personal pasa por el visto bueno del entrenador; las marcas son dato
de etiqueta y nunca se juzgan; no hay IA de pago sin control; menores fuera de lo comercial y del chat con IA;
los correos de entrega no llevan promoción (LSSI). Tampoco se compra nada sin preguntar al dueño.

Leyenda. **Esfuerzo:** S ≤ 2 días · M ≤ 1–2 semanas · L > 2 semanas. **Legal:** OK = dentro de lo ya
validado · VAL = hay que validarlo contra la norma (método del dueño). **Coste:** 0 = gratis · € = de pago.

---

## 1. Benchmark: qué ofrecen los mejores

| Jugador | Qué da para el día de la carrera | Lo que tiene y nosotros no | Lo que no tiene (y nosotros sí) |
|---|---|---|---|
| **Maurten Fuel Planner** (web) | Plan de tomas antes, durante y después con sus productos. Usa ritmo, duración, fisiología y **perfil del recorrido**. Modo edición. Gratis y **sin pedir correo**. Se asocia con carreras (Göteborgsvarvet: plan con el perfil del recorrido y ajuste arrastrando) | Resultado **al instante y sin registro**; el atleta **edita** su plan; alianzas con la organización | Solo una marca. No sabe **qué da cada avituallamiento** ni dónde. Sin logística, ritmo, entrenador ni actualización a D-7 |
| **Precision Fuel & Hydration Planner** | Hidratos, líquido y sodio en unos 2 minutos, con una guía paso a paso. En el lanzamiento con la PTO (2022) usaba la previsión del tiempo y los productos de la carrera. Venden test de sudor; videollamada gratis | **Sodio y líquido personales**, test de sudor y una consulta humana como gancho | Una marca. No hay plan de ritmo, día D ni logística. No sale del recorrido ni lo valida un entrenador |
| **Garmin** (PacePro + vista de la carrera) | **Pace band por desnivel en el reloj**, por tramos, si hay curso. En el reloj: cuenta atrás, objetivo y previsión unos 14 días antes | **Está en la muñeca.** La cuenta atrás y la previsión viven en el reloj | Sin un curso no hay tramos: todo sale plano. Sin tomas, avituallamientos ni logística |
| **COROS** | Predicción de marca (EvoLab), **avisos de comer y beber** cada X min y avisos cada 5 km | **Avisos de tomas en el reloj** | Los avisos van por intervalo fijo y no saben dónde está el puesto. Nadie los revisa |
| **Runna / Strava** | Ritmo objetivo sacado del entreno; guías de ritmo; Strava predice la marca con sus datos (para suscriptores) | El **objetivo sale del entreno real**, sin preguntarlo | Sin plan de tomas, logística ni recorrido detallado |
| **Guías oficiales** (Berlín, Londres MyWay, Valencia) | Oleadas, horarios, acceso, consigna, cortes, transporte. App con **seguimiento en directo**; Berlín da un **código para los que siguen** al corredor | **Seguimiento en directo y vista para el que anima** | Nada personal: ni su hora, ni sus tomas, ni su ritmo |
| **TrainingPeaks / Hexis** | Planes de autor con pautas de tomas; Fueling Insights; Hexis da comida diaria y tomas de carrera, enlazado con TP y Garmin | Enlace con el plan de entreno; Hexis, **dieta diaria** (para nosotros, prohibida) | No hay un documento de carrera que junte todo |

**Lo que es solo nuestro.** Es el único sitio que **cruza** cuatro cosas en un documento: los **hechos de la carrera**
(oleadas, puestos con lo que dan, cortes, logística), el **ritmo por desnivel** que suma justo el objetivo, las
**tomas con productos reales de varias marcas**, alineadas con los puestos, y la **firma del entrenador**
(trazas, versiones y una D-7 con la previsión). Encima hay un chat que solo contesta con el informe aprobado. Nadie
más junta la marca neutral y el entrenador humano: los planificadores son de una marca y los relojes no saben
nada de la carrera.

**Lo que nos falta frente a ellos:** (1) **la muñeca y el reloj**; (2) **inmediatez** (Maurten y PF&H dan valor
en 2 minutos y sin correo; nosotros pedimos un muro legal y luego hay que esperar al entrenador); (3) **la gente que
anima**; (4) **el después** (nadie lo cierra bien, y es una oportunidad).

## 2. Lo que se ve hoy (base de las propuestas)

| Observación | Evidencia |
|---|---|
| El PDF ya trae oleada, la hora de SU salida, «Tus pasos» en tiempo y en hora del día, calentamiento, plan B en prosa y tomas junto a los puestos. Es denso y serio. Ya es «lo imprimo» | `motor-pintado-pdf-hojas.png` |
| **Nexo es un documento largo, no una herramienta del día D**: abre con el recuadro legal y en la tabla de tomas, a 375 px, las cabeceras se parten («HIDR.», «CA-FEÍNA») | `carla-nexo-prod-1-portada`, `-3-tomas` |
| **El formulario público abre con un muro de protección de datos**, que ocupa la primera pantalla y media, antes de cualquier valor. Pide 12 decisiones | `formulario-publico-2-completo.png` |
| No hay **chuleta**, ni exportar al reloj, ni calendario, ni página para el que anima, ni nada después de la carrera (`git grep` de chuleta, pulsera, ics, wallet y compartir: 0 en `lib/preparacion-carrera`) | código |
| La calculadora de peso en el navegador ya existe y es el patrón legal que se puede repetir: **calcular en el dispositivo** | `peso-2…5`, VALIDACION-PESO §7 |

---

## 3. Mejoras por área

### 3a. La experiencia del ATLETA (el día D y los días previos)

| # | Mejora | Impacto | Esf. | Depende de | Legal | Coste |
|---|---|---|---|---|---|---|
| A1 | **Chuleta de muñeca y de dorsal** (PDF de 3 × 20 cm y 1/4 de A4): pasos por tramo de desnivel, km de cada toma y de cada puesto, la hora de la oleada y el corte. Es lo que la gente lleva de verdad | Muy alto: es el «wow» que se imprime y se fotografía | S | `cifras.plan.tomas`, `estrategia-de-ritmo.ts` (ya están) | OK | 0 |
| A2 | **Fondo de pantalla para el móvil** (PNG con la proporción del teléfono): lo mismo que la chuleta, para la pantalla de bloqueo. Sale en el navegador, en Nexo o en el enlace | Alto y viral: se ve en cada foto del cajón | S | A1 | OK | 0 |
| A3 | **Modo día D en Nexo y en el enlace, sin conexión.** Una pantalla que cambia con la hora: la víspera, lista de material y despertador; por la mañana, «ahora toca» con cuenta atrás («cierran la consigna en 25 min»); en carrera, la chuleta; en meta, el punto de encuentro. Caché fuera de línea, porque **la red se cae en una salida de 30 000 personas** | Muy alto: pasa de documento a herramienta | M | PWA / service worker de Nexo, `dia-d.ts` | OK | 0 |
| A4 | **Avisos del calendario D-28…D-0** (push en Nexo + un `.ics` para cualquiera): empezar a practicar las tomas, afinamiento, carga D-2, comida previa, despertador. Son avisos del servicio, no comerciales | Alto: el informe se usa durante 4 semanas, no una noche | S | push de Nexo (ya en producción); calendario de `plan.ts` | OK (LSSI: servicio) | 0 |
| A5 | **Exportar al reloj**: un entreno «carrera» con el ritmo objetivo por tramo de desnivel y avisos de toma en el km del puesto. Por el puente intervals.icu, o un `.FIT` de entreno que se descarga. Junta el PacePro de Garmin y los avisos de COROS, pero sabiendo dónde están los puestos | Muy alto: cierra el mayor hueco frente a los relojes | M | puente intervals.icu (último tramo roto, memoria 21-ago); validar el FIT en Garmin y COROS | VAL (condiciones de la API de Garmin e intervals.icu) | 0 |
| A6 | **El recorrido en 3D** (sobrevuelo con los km, los puestos y SU hora en cada hito), con MapLibre y el relieve que ya usa «Mis rutas». En el enlace y en el chat | Alto: es lo que se enseña a la familia | M | MapLibre 3D de Mis rutas, trazado reconstruido | OK (créditos de OSM y del relieve) | 0 |
| A7 | **Nexo móvil con el sistema visual del A4**: las cifras primero y la tabla de tomas en tarjetas por toma (km · hora · producto · g · mg), no en 5 columnas. El recuadro legal, plegado tras la primera lectura | Alto: hoy el móvil desmerece al PDF | S–M | pintor espejo del informe | OK (el aviso sigue antes de la primera lectura) | 0 |
| A8 | **«Si pierdes una toma»**: la alternativa con lo que da la carrera en el siguiente puesto («si se te cae el gel del km 21, en el 23 dan X: cuenta como Y g»), solo si el atleta lo probó | Medio-alto: es el miedo n.º 1 del popular | S | `productos_ref` de los avituallamientos | OK (dato de etiqueta, sin juicio) | 0 |
| A9 | **Tabla de calor por franja de WBGT** con la previsión de D-7: qué ropa, qué ritmo y qué beber en cada banda, con la doctrina citada (las reglas populares exageran 2–6×) | Alto el año que hace calor | S–M | brief de calor ya escrito; R10 | OK (pauta general) | 0* |

\* Open-Meteo con uso comercial pide clave de pago (VALIDACION-SALUD-CONSUMO §6.1; riesgo aceptado hoy).

### 3b. El FLUJO del entrenador (rapidez, revisar en lote, plantillas, su marca)

| # | Mejora | Impacto | Esf. | Depende de | Legal | Coste |
|---|---|---|---|---|---|---|
| C1 | **Lote por carrera**: «Valencia 2026 · 12 atletas». Las secciones comunes (carrera, logística, recorrido, alrededores) se revisan **una vez**; luego, una **tabla comparada** (atleta · oleada · ritmo · g/h · nº de tomas · cafeína · avisos) y «aprobar las que no tienen avisos». Es el caso real de un club | Muy alto: de 12 revisiones a 1 + 12 filas | M | motor único (enmiendas por sección), `SECCIONES` | OK (cada informe sigue con su aprobación) | 0 |
| C2 | **La hoja de aprobar con las 5 cifras que firma** (ritmo, g/h, tomas, cafeína total, hora de SU salida) y los avisos en ámbar con «lo he visto» (juicio #9, si no está ya cerrado) | Alto: es la confianza de que firma bien | S | — | OK (refuerza «el entrenador valida») | 0 |
| C3 | **Biblioteca de textos del entrenador**: piezas por sección con marcadores (`{{ritmo}}`, `{{oleada}}`) que pasan el validador D3. Escribe su nota de calentamiento una vez y la reutiliza en todos | Alto: su **voz** sin escribir 12 veces | M | `marcadoresDe`, `validarTextoEditado` | OK | 0 |
| C4 | **Parámetros por entrenador** (fase 5 ya prevista): su suelo de g/h, su tope de cafeína y su factor de bajada, por defecto | Medio-alto | S–M | tabla `preparar_parametros_entrenador` | OK | 0 |
| C5 | **Su marca**: logo o monograma, color de acento, foto, firma y contacto profesional en la portada, en el pie del PDF, en la guía y en el enlace. «Presentado por Borja Langarica» con cara | Alto: es su producto, no el nuestro | M | `profiles` (campos de marca), `guia-carrera.tsx` | OK | 0 |
| C6 | **Resumen de la D-7**: una pantalla con «4 informes cambian: 3 por calor, 1 por un horario» y aprobar por motivo | Medio-alto la semana de una carrera grande | S | `cambioMaterial` | OK | 0 |
| C7 | **Tiempo de respuesta en la bandeja** (horas desde que se pide; ámbar a las 36 h) y una promesa de plazo en el formulario público | Medio: protege la conversión de los leads | S | fase 4 | OK | 0 |
| C8 | **Ficha de carreras del atleta**: lo planificado frente a lo hecho en cada carrera del año (ver D3), con el g/h que toleró como punto de partida del siguiente informe | Alto a medio plazo | M | D3 | VAL (¿«tolerancia» es dato de salud? Hoy los tramos no lo son) | 0 |

### 3c. El EMBUDO (guía → formulario → informe → Nexo/entrenador)

| # | Mejora | Impacto | Esf. | Depende de | Legal | Coste |
|---|---|---|---|---|---|---|
| F1 | **QR y enlace corto en la portada y en el cierre de la guía**, más «Pásala a tu grupo» con el texto de WhatsApp ya escrito. Recuento en el servidor por origen (`?g=valencia26`), sin cookies | Muy alto: la guía viaja por los grupos de los clubes y hoy no deja rastro ni camino | S | — | OK (sin cookies; un recuento agregado) | 0 |
| F2 | **Información por capas en el formulario**: una primera capa de 3 líneas (quién, para qué, tus derechos y el enlace), y la casilla al final. Hoy la primera pantalla es el muro legal | Muy alto en conversión | S | `docs/legal/preparar-carrera/TEXTOS.md` | VAL (la AEPD acepta la información por capas; hay que comprobar que la 1.ª capa cubre lo mínimo del art. 13) | 0 |
| F3 | **Formulario en 2 pasos y valor al instante.** Paso 1: carrera, objetivo y marca → **en el navegador**, sin guardar nada: su oleada, su reloj del día D y sus pasos por desnivel (no son datos de salud). Paso 2: hidratos, productos y cafeína → «tu plan de tomas, revisado por Borja, en 48 h» | Muy alto: da lo que dan Maurten y PF&H (inmediatez) sin saltarse la validación del entrenador | M | motor puro portable al cliente (como la calculadora de peso) | OK (lo inmediato no es salud ni nutrición; lo personal sigue con aprobación) | 0 |
| F4 | **Informe de muestra** (Carla, anonimizada) a un toque, antes de pedir nada: «esto es lo que recibes» | Alto en confianza | S | — | OK (datos ficticios, rotulado «ejemplo») | 0 |
| F5 | **«Recibe esta guía actualizada a D-7 con la previsión»**: alta voluntaria en la guía. Es una petición de servicio, no comercial | Alto: es el primer correo que se gana, y llega justo antes de la carrera | S–M | Resend y fase 4 | VAL (finalidad «enviar la guía actualizada» separada de la comercial; ≥ 14 años) | 0 (tramo gratuito) |
| F6 | **Página para el que anima** (enlace que comparte el atleta): dónde verle (puntos con metro), **a qué hora pasa** por cada uno según su plan, el punto de encuentro y el enlace al seguimiento oficial. Sin nutrición ni salud. Pie: «Guía de Borja · ¿corres tú? pide la tuya» | Muy alto en viralidad: cada corredor tiene 2–4 personas que le siguen | M | `estrategia-de-ritmo`, logística, puntos de encuentro (ya en `mapa2`) | VAL (nombre + horas estimadas: dato personal; solo si lo activa el atleta, caduca a D+2) | 0 |
| F7 | **Tarjeta para compartir después de la carrera**: «Plan 4:00 · hecho 3:58 · 7 de 7 tomas», con el sistema visual de la portada. La elige el atleta | Alto en viralidad, sobre todo entre clubes | S–M | D3 | OK si la publica él; sin la marca de los productos en la tarjeta | 0 |
| F8 | **Guías como páginas web por carrera** (SEO: «avituallamientos maratón Valencia 2026») | Muy alto en captación orgánica | M | decisión del dueño (hoy solo PDF), alojamiento | VAL + **€**: Vercel Hobby no admite uso comercial (VALIDACION-SALUD-CONSUMO §6.2); Pro, unos 20 $/mes por miembro | € |
| F9 | **Paquete para clubes**: la guía de la carrera del club con «Presentada por Borja × Club X» y el QR de F1. Se lanza desde C1 | Medio-alto: entra por los clubes, no por cada persona | S | C5, F1 | OK | 0 |

### 3d. CONTENIDO que diferencia (lo que no hace nadie)

| # | Mejora | Por qué nadie lo hace | Impacto | Esf. | Depende de | Legal | Coste |
|---|---|---|---|---|---|---|---|
| D1 | **«Ensayo general» en su plan de entreno**: el informe propone al entrenador 2–3 sesiones (D-35, D-21) a ritmo de carrera, con los mismos productos, a la hora de la salida y tras el mismo desayuno. Entran en su calendario | Los planificadores son de una marca y no planifican el entreno; las apps de entreno no conocen la carrera. **Solo una plataforma de entrenador puede cerrar este círculo** | Muy alto: «nada nuevo el día D» deja de ser un consejo y pasa a ser un plan | M | planificación de entrenos-online, `plan.ts` (D-28…) | OK (sesiones de entreno con los hidratos en tramos; no es dieta) | 0 |
| D2 | **Viento y sombra por tramo**: con el rumbo del trazado y el viento por horas, la chuleta marca «km 28–34 contra el viento: ve en grupo». En triatlón, en la bici | Garmin no conoce el viento; las guías oficiales no conocen tu hora | Alto | M | viento por horas (ya está), trazado | OK | 0* |
| D3 | **Debrief después de la carrera**: el atleta sube su `.FIT` o GPX **en el navegador** (o llega del puente), y se comparan sus pasos con los planificados por tramo. Tres preguntas: ¿tomas hechas?, ¿estómago?, ¿calor? Al entrenador le llega un resumen y el próximo informe parte de ahí | Nadie cierra el bucle plan → real → siguiente plan | Muy alto: retención y paso a atleta de pago | M–L | puente al reloj o subida local; **no Strava** (licencia §5.3) | VAL (el «estómago» roza la salud: preguntar en tramos y sin texto libre, como el chat) | 0 |
| D4 | **Cajón y salida**: cuánto se pierde de media en los primeros km según la oleada y qué hacer («los 2 primeros km a +10–15 s; no recuperes antes del 5») | Ninguna guía lo traduce a TU oleada | Medio-alto | S | oleadas (ya están) | OK (si hay literatura; si no, criterio del entrenador marcado como tal) | 0 |
| D5 | **Triatlón personal completo**: tomas por botella o bento en la bici con el mapa de los puestos, T1/T2 con su lista y el neopreno según la previsión del agua. Hoy no hay ningún informe personal de triatlón evaluado | El planificador de PF&H es de hidratación y los relojes no conocen la carrera | Alto (Borja entrena triatletas) | M | motor (ya contempla el % FTP), verificarlo con un caso real | OK | 0 |
| D6 | **Carta del entrenador a D-1** (la nota de C3, enviada en push a las 20:00 de la víspera, con su cara) | Ninguna app tiene a un humano que firme | Alto en lo emocional; casi gratis | S | C3, A4 | OK | 0 |

---

## 4. Ganancias rápidas frente a apuestas

| Ganancias rápidas (S, gratis, legal OK o VAL sencilla) | Apuestas (M–L o con dependencia o decisión) |
|---|---|
| A1 chuleta · A2 fondo de pantalla · A4 avisos D-28…D-0 · A8 si pierdes una toma · C2 hoja de aprobar · C6 resumen de la D-7 · F1 QR + WhatsApp · F2 capas · F4 informe de muestra · D4 cajón · D6 carta de D-1 | A3 modo día D sin conexión · A5 al reloj · A6 3D · C1 lote por carrera · C3 biblioteca de textos · F3 dos pasos con valor al instante · F6 página para el que anima · D1 ensayo general · D3 debrief · F8 web SEO (€) |

**Requisitos de confianza antes de empujar el embudo** (no son mejoras, pero frenan la conversión): el
contacto del responsable en @gmail (juicio §5); Vercel Hobby si el entrenador cobra (€); la clave comercial de
Open-Meteo (€); el pie con «miguelbenito2003». Sin esto, el embudo crece sobre una base que un lead
desconfiado ve enseguida.

---

## 5. TOP-10 priorizado

Criterio: **impacto en el uso real del día D × en conversión** ÷ esfuerzo, con prioridad para lo gratis y lo que
ya es legal. Primero lo que convierte el informe en una herramienta; luego lo que hace correr la voz y lo que
ahorra tiempo al entrenador.

| # | Mejora | Esf. | Legal | Coste | Por qué en este puesto |
|---|---|---|---|---|---|
| 1 | **A1+A2 Chuleta de muñeca y fondo de pantalla** | S | OK | 0 | Todo el dato ya existe; es lo que de verdad se lleva encima y se fotografía. Es el «wow» más barato |
| 2 | **F2+F4 Formulario por capas + informe de muestra** | S | VAL | 0 | La primera pantalla de hoy es un muro legal: ese abandono pasa antes de cualquier otra mejora del embudo |
| 3 | **F1 QR + «pásala a tu grupo» en la guía** | S | OK | 0 | La guía es el imán y hoy no deja camino ni medida. Sin esto, el embudo no se puede medir |
| 4 | **A3+A4 Modo día D sin conexión + avisos D-28…D-0** | M | OK | 0 | De PDF a herramienta que se usa 4 semanas; la red cae en la salida. Usa el push que ya funciona |
| 5 | **C1+C2 Lote por carrera con tabla comparada y hoja de 5 cifras** | M | OK | 0 | El caso real (un club a Valencia) multiplica por 12 el tiempo de revisión; es lo que hace escalar al entrenador sin perder la firma |
| 6 | **F3 Dos pasos con valor al instante** | M | OK | 0 | Iguala la inmediatez de Maurten y PF&H sin tocar la validación: lo inmediato no es nutrición |
| 7 | **D1 Ensayo general en su plan de entreno** | M | OK | 0 | Lo que **nadie más puede hacer**: el foso competitivo de ser una plataforma de entrenador |
| 8 | **F6 Página para el que anima** | M | VAL | 0 | Bucle viral natural (2–4 personas por corredor) y sin salud; es lo único que hace la organización y nosotros podemos hacer mejor con SU hora |
| 9 | **A5 Exportar al reloj (ritmo por tramo + tomas en el puesto)** | M | VAL | 0 | Cierra el hueco más grande frente a Garmin y COROS; va después porque el puente aún está roto |
| 10 | **C3+C5 Su voz y su marca (biblioteca de textos + kit de marca)** | M | OK | 0 | Hace que el producto sea **de Borja**: quita el tono de plantilla («suena a IA», juicio §3) y prepara las guías para los clubes (F9) |

Siguen de cerca: D3 debrief (la mejor palanca de retención, pero L y con VAL), A7 Nexo móvil, D2 viento por tramo.

## 6. Tres cosas que NO haría

| No haría | Por qué |
|---|---|
| **Enlaces de afiliado o «producto recomendado» de un patrocinador** (tienda, cupones, alianza tipo Maurten–Göteborgsvarvet con una marca) | Rompe la neutralidad de marca, que es justo lo que nos diferencia de todos los planificadores. Convierte los correos de servicio en comerciales (LSSI) y vuelve a la raya de «juzgar marcas delante del atleta» (VALIDACION-SALUD-CONSUMO §3) |
| **Sodio y líquido personales con test de sudor o pesándose antes y después, o menús de carga día a día** (lo que hacen PF&H y Hexis) | El peso es dato de salud y el dueño ya cerró «sodio y bebida, no» (VALIDACION-PESO §7). Los menús diarios cruzan la raya del dietista-nutricionista. Ganaríamos una cifra y perderíamos la base legal entera |
| **Una app nativa propia con seguimiento en directo, o importar de Strava** | El seguimiento lo dan gratis las organizaciones (Berlín, Londres, Valencia): basta enlazarlo desde F6. Una app nativa va contra «todo sin app» y cuesta tiendas y batería. La licencia de Strava prohíbe usar sus datos con IA (riesgo ya registrado). Para el debrief, el `.FIT` en el navegador o el puente propio |

---

## Fuentes (consultadas el 30-nov-2026)

- Maurten Fuel Planner: https://www.maurten.com/education/fuel-planner · alianza con Göteborgsvarvet: https://www.goteborgsvarvet.se/en/news/skapa-din-personliga-energiplan-for-goteborgsvarvet
- Precision Fuel & Hydration: https://www.precisionhydration.com/endurance-fueling/ · lanzamiento con la PTO (2022): https://protriathletes.org/media-releases/precision-fuel-hydration-launch-fuel-and-hydration-planner/
- Garmin PacePro: https://www.garmin.ae/garmin-technologies/pacepro-feature/ · Race Calendar y Primary Race (manual): https://www8.garmin.com/manuals/webhelp/GUID-607F08F6-33FC-40BF-9727-84E54043D82D/EN-US/GUID-8186A9FE-DFC1-4DC3-89B2-221883A60B6A.html
- COROS, funciones para el día de la carrera: https://coros.com/stories/coros-coaches/c/5-features-to-know-for-your-next-road-race · EvoLab: https://coros.com/evolab
- Runna, el día de la carrera: https://support.runna.com/en/articles/6170116-top-tips-for-race-day · Strava Performance Predictions: https://www.engadget.com/apps/strava-can-predict-your-race-finish-times-120007844.html
- BMW Berlin-Marathon, el día de la carrera: https://www.bmw-berlin-marathon.com/en/your-race/race-day-for-runners
- TCS London Marathon, guía MyWay 2026: https://www.londonmarathonevents.co.uk/sites/default/files/2026-04/2026_TCSLM_MyWay_Event_Guide%203%20%281%29.pdf
- App del Maratón Valencia: https://www.valenciaciudaddelrunning.com/en/marathon/download-app/
- TrainingPeaks Fueling Insights: https://www.trainingpeaks.com/coach-blog/introducing-fueling-insights/ · Hexis: https://roadmancycling.com/recommends/nutrition-hydration/hexis-athlete-app

## Apuntado por el dueño (30-nov): «mi hotel»

Si la persona deja el hotel donde se aloja en la ciudad de la carrera, calcular:
- los supermercados más cercanos al hotel (y su horario la víspera y el día);
- la distancia del hotel a la salida;
- el tiempo andando hasta la salida;
- el tiempo trotando hasta la salida a su ritmo de calentamiento (sale de su ritmo de carrera y de la regla CA), para que el trayecto cuente como calentamiento.

Notas para el diseño (sin hacer aún):
- La dirección del hotel es un dato de localización: mismo criterio que el peso (VALIDACION-PESO.md) → mejor calculado en el dispositivo, sin guardarlo; si hay que geocodificar, por nuestro servidor sin registrar la dirección, nunca a un tercero desde el navegador con datos de la persona.
- Rutas a pie: sobre las calles de OSM que ya usamos (overpass-por-lotes.ts, reconstruir-trazado.ts), sin servidor de rutas externo.
- Encaja en «Llegar a la salida» de la logística y en el calentamiento del día D.
