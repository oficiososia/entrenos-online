# QA masivo de Nexo por personas — 9 nov 2026

App del atleta (`entrenos-atleta`) en **local** (`npm run dev`, localhost:3000), **solo lectura**: cada contexto de Playwright aborta toda petición no-GET (los POST abortados son las server actions que la UI intentó). Sin IA, sin contraseñas escritas por mí, sin crear cuentas, sin commits. Scripts en `scripts/testing-masivo/personas/` (`lib.mjs`, `p1-barrido`, `p2-largas`, `p3-inventario`, `p4-flujos`, `p5-personas`); capturas en `docs/qa/capturas/per-*.png`. No repito lo ya cerrado en `QA-nexo-2026-11-08.md` ni `QA-nexo-movil-2-2026-11-08.md` (algunos de aquellos ya están arreglados: «Retirar» la propuesta de zonas existe, «Tiempo en zonas» ahora explica por qué está vacío).

**[V]** verificado en pantalla/medido; **[S]** leído en código o deducido; **[E]** emulación (no dispositivo real).

## 0. Honestidad sobre lo que se pudo y no se pudo hacer

- **Sesiones**: la sesión de Carla (`atleta-prueba.json`) **murió tres veces** mientras trabajaba (rotación de refresh-token con otra sesión que usaba el mismo fichero a la vez: Supabase revoca la familia entera si se reutiliza un refresh). Volver a loguear con `playwright --project=setup` me lo denegó el sistema (modifica un recurso compartido) y no lo forcé. Con Carla hice el barrido de 17 rutas (base 390, iPhone SE 320, «María» 200 %, daltonismo deuteranopía) y las capturas largas. **Para flujos, teclado, tutorial y hojas usé `gonzalo.json`** (otra cuenta, que sigue viva; es un atleta real → solo lectura y no copio nada personal aquí). Su plan va cambiando de un día a otro, así que los pasos son los de la UI, no los datos.
- **No completado**: protanopía y `forced-colors` (el barrido de «María» con alto contraste no llegó a correr) → Ana solo con deuteranopía; la hoja de **lesión** (Gonzalo no tiene lesión y Carla ya no tenía sesión) → Juan se juzga por captura/inventario de Carla y por código, no en vivo; «Descargar app» no sale en la cuenta de Gonzalo; lector de pantalla real (NVDA/VoiceOver): solo árbol aria + orden de foco con Tab.
- **Dev-only**: el indicador de Next «Cache disabled» (abajo a la izquierda) **tapa las pestañas Calendario y Grupo** e interceptó mis clics (hubo que forzarlos). En producción no existe; no lo cuento como fallo de la app. Los milisegundos medidos (2–9 s por pantalla, 30 s con dos procesos a la vez) son del servidor de desarrollo y **no sirven**; por eso la tabla de flujos da toques y pantallas, y una estimación humana en segundos (≈2 s por toque + lectura).

## 1. Hallazgos que valen para todas las personas

Medidos en 17 rutas a 390 y 320 de ancho: **cero scroll horizontal**, cero errores de página, todas las rutas 200.

| ID | Sev | Qué | Evidencia |
|---|---|---|---|
| X-01 | **P1** [V] | **Tamaños de letra fijos en px: no escalan con el texto del sistema.** Con `html{font-size:200%}` (lo que hace el «texto grande» de un móvil en el navegador) la pantalla Hoy casi no cambia: 35 elementos de texto siguen en 11 px o menos (antes 33). María no gana nada con ampliar. | `per-maria-hoy.png`, `p1-maria.json` |
| X-02 | **P1** [V] | **Letra minúscula en lo que se mira siempre**: etiquetas de la barra de pestañas 11 px, números del selector de días 11 px, «KM» de los rankings 9 px, N/E/S/O de la brújula del tiempo 8,5 px, leyenda del gráfico de carga ≈7 px, «Muy mal…Muy bien» 11 px. | `per-base-hoy.png`, `per-largo-grupo.png`, `per-largo-actividades.png` |
| X-03 | **P1** [V] | **Jerga sin una sola explicación**: CTL, ATL, TSB, TSS, FTP, CSS, «Z1–Z8», «1RM», «Trabajo acumulado». `git grep` de «glosario» / «¿qué es?» en `app/` y `components/`: **cero resultados**. «Tu forma: CTL 4 · ATL 1 · TSB +3» aparece en Hoy y Calendario como tres números sueltos con flechas, sin una frase de lectura. El tutorial (10 pasos) menciona «TSS» y «tu forma» sin definirlos. | `per-largo-hoy.png`, `per-largo-calendario.png`, `components/bienvenida/recorrido.ts` |
| X-04 | P2 [V] | **Hoy es demasiado larga (2.261 px ≈ 2,7 pantallas)** y repite el tiempo **tres veces**: píldora de cabecera, tarjeta «El tiempo» (con gráfico) y «Próximos días»; el tiempo completo ya tiene su pantalla (/tiempo). Además repite el grupo y la semana. Lo que el atleta busca (hoy / marcar / semana) cabe en la primera pantalla; el resto es scroll sin jerarquía. | `per-largo-hoy.png` |
| X-05 | P2 [V] | **El botón central «N» (Hoy) flota sobre el contenido** y en 320×568 **tapa el botón principal «Hecho según el plan»** hasta que haces scroll. | `per-se-hoy.png` |
| X-06 | P2 [V] | **Contraste**: el verde de «éxito» `#22c55e` sobre fondo crema da **2,21:1** (axe, serio) en las cifras de Actividades. El resto de rutas sin fallos de contraste. | `p1-base.json` |
| X-07 | P2 [V] | **axe** (390 px, 17 rutas): `landmark-unique` en el Día (una `<article>/<section>` por sesión sin nombre); `scrollable-region-focusable` en el carrusel de rankings del Grupo (no se puede desplazar con teclado); `/privacidad` sin `<main>` y 16 bloques fuera de landmarks. Ninguna violación crítica. | `p1-base.json`, `p1-se.json` |
| X-08 | P3 [V] | `h2` «Esta semana9–15 nov» (el lector lo lee junto: falta separación). Selector de días de Disponibilidad: botones 39×44 (<44). Chips de la semana en Hoy 42×102. | `p5` aria Hoy |
| X-09 | P2 [V] | **Cada sesión del Día lleva su formulario completo** (RPE 0–10 + Sensaciones + Dolor 0–10 + Nota + Guardar + «Hecho según el plan» + Saltar + Enviar al reloj). Con 4 sesiones = **7.565 px** y 4× «Hecho según el plan» idénticos. Sin nombre de sesión en cada botón, un lector de pantalla oye «Hecho según el plan» cinco veces. | `per-largo-calendario_dia_fecha.png` |
| X-10 | P2 [V] | **Dos formularios de «cómo me fue» que no coinciden**: la hoja rápida de Hoy tiene RPE + Sensaciones + Nota; el Día tiene además **Dolor**. El RPE de la hoja son números 0–10 sin una sola palabra de referencia («¿qué es un 7?»; las etiquetas «0 · Sin esfuerzo … 5 · Algo duro» solo están en aria). | `per-hoja-comofue.png` |
| X-11 | P3 [V] | «Ciclismo · Series **4 m**» (¿4 metros? ¿4 minutos?) junto a «Natación **3700 m**»; «Ciclismo · RODILLO · …» cortado con puntos suspensivos. | `per-largo-calendario.png` |

## 2. Personas

Nota 0–10 de experiencia; fricciones y gustos en orden de gravedad.

### 2.1 María, 52 años, poca soltura con el móvil, texto grande y alto contraste — **5/10**
Día típico: abre → ve «Hola» y la sesión → entiende la semana → mira el tiempo → mira al grupo → escribe al entrenador → carga.
Fricciones:
1. La app **ignora el texto grande** (X-01): ampliar el sistema no amplía casi nada.
2. Letra de 11 px en pestañas y números de la semana (X-02).
3. **Cinco pestañas con nombres que no dicen lo que hay**: «Grupo» contiene también el chat con su entrenador (conmutador «Grupo | Entrenador»); «Analítica» no contiene la carga. Para escribirle a su entrenador tiene que adivinar que está en «Grupo».
4. Jerga (TSS, CTL…) sin explicar: se salta esa parte de Hoy y Calendario.
5. Hoy larguísima y con el botón «N» flotando sobre el contenido; riesgo de dudar entre «Hecho según el plan», «Añadir cómo fue», «Saltar», «Enviar al reloj», «Mandar al reloj».
Le gusta: (1) el botón enorme «Hecho según el plan» y la tarjeta de hoy con cifras grandes; (2) el tiempo («Seco de 16 a 21») en palabras; (3) tuteo cálido y sin tecnicismos en lo principal.
Quitaría: la tercera repetición del tiempo y la tarjeta «Tu forma» de Hoy. Añadiría: un modo «Letra grande» propio en Ajustes y etiquetas de pestaña de 14 px+.

### 2.2 Pablo, 28, ironman, compara con TrainingPeaks/Garmin/Strava — **6/10**
Fricciones:
1. **La carga está escondida y es pobre**: el gráfico CTL/ATL/TSB vive en «Actividades», no en «Analítica»; ejes y leyenda ≈7 px; sin zoom, sin rango (6 semanas/6 meses), sin tooltip por día; sin PMC por disciplina, sin rampa. TrainingPeaks y intervals.icu lo hacen mejor. `per-largo-actividades.png`.
2. **Detalle de actividad sin gráfica ni mapa** («TrainingPeaks solo envía el resumen») frente a Strava/Garmin. Ya conocido; sigue siendo la mayor desventaja.
3. «Analítica» es casi vacía (totales por disciplina + tiempo en zonas con aviso): sin mejores marcas, ni curva de potencia, ni tendencia de FTP, aunque el tutorial promete «tus mejores marcas».
4. Hoy muestra «Tu forma» con 3 números sin contexto (¿4 es bueno? ¿ventana de 42 días?). Para el escéptico falta «cómo se calcula».
5. El gráfico de carga y «TSS 0 / ≥71» no aclaran si el TSS es el de TrainingPeaks o el propio de Nexo.
Le gusta: (1) **tiempo + entreno juntos con «mejor de 17 a 18»** y ajuste de ritmo por calor (nadie lo hace); (2) zonas por disciplina con su ritmo/vatios y umbrales editables que el entrenador revisa; (3) métricas de carga gratis, sin muro de pago (TrainingPeaks las cobra).
Quitaría: «Volver a emparejar» (sin explicación) del encabezado de Actividades. Añadiría: PMC con rangos, «mejores marcas», comparar semana a semana.

### 2.3 Lucía, 19, nadadora, iPhone SE (320×568 y 375×667) — **6,5/10**
Fricciones:
1. **El botón «N» central tapa «Hecho según el plan»** a 568 px de alto (X-05) y la franja de días queda cortada en el domingo (se desliza, pero no hay pista visual). `per-se-hoy.png`.
2. Hoy muestra por defecto lo que toca ese día, y el lunes de la cuenta de prueba junta carrera, fuerza, bici y **dos nataciones**: para quien solo nada, todo lo demás es ruido (no hay «solo mi deporte»).
3. El texto de la sesión de nado es denso («4 × 150 /70″ + 25 zona…», «Pull 2100 m / Palas 2100 m») sin cabecera de «qué es cada línea».
4. «Z1…Z8» de natación con «CSS» sin explicar (en Zonas hay nombres: «Aeróbico extensivo», «Umbral aeróbico»: bien) pero en las sesiones solo aparece «Z1-Z2».
5. 11–9 px en una pantalla de 320 px se vuelve ilegible.
Le gusta: (1) las zonas de nado con su ritmo por 100 m; (2) previsión por horas (viento, cuándo llueve) para el agua libre; (3) la ficha de grupo y aplausos con insignias de nado.
Quitaría: tarjeta «Dónde entrenar → pista de atletismo» para una nadadora (debería sugerir piscina). Añadiría: filtro de deporte.

### 2.4 Juan, 41, lesionado de rodilla — **6/10** [S parcial: la hoja de lesión no se abrió en vivo]
Fricciones:
1. **No hay un «Tengo una molestia» siempre a mano.** Hoy solo muestra «Tu lesión» si ya hay una registrada. Avisar de una molestia nueva = o el campo «Dolor» (0–10) del Día (que la hoja rápida de Hoy no tiene, X-10), o escribir al entrenador por Grupo → Entrenador (3 pasos).
2. «Tu lesión · Rodilla derecha · Carrera: nada por encima de Z2» usa «Z2» sin explicar; si no sabe qué es Z2, no sabe qué hacer.
3. Las adaptaciones (qué cambió del plan por la lesión) están en el módulo; no se ve en el Calendario qué sesión viene adaptada por la lesión (se vio en Carla una sesión «Ciclismo · RODILLO»… cortada).
Le gusta: (1) que la lesión sea un estado visible del plan y no una nota perdida; (2) que se proponga bici/rodillo en vez de parar; (3) la voz del entrenador humano detrás.
Añadiría: botón «Me duele» con zona + intensidad + «desde cuándo» que avise al entrenador, y marca en Calendario de «adaptada por tu rodilla».

### 2.5 Ana, daltónica (deuteranopía) y reduced-motion — **7/10** [E]
Fricciones:
1. **Carrera (verde) y ciclismo (naranja) se vuelven olivas casi idénticas**: los puntos del selector de días de Hoy/Calendario y la barra vertical de cada sesión solo se distinguen por color (el nombre sí está escrito en la lista, así que el daño es de escaneo, no de bloqueo). `per-ana-deuteranopia-calendario.png`.
2. Los aros de estado (dashed ámbar/gris) vs el rojo «No realizado»: hay palabra («No realizado»), bien; pero el «cumplido» verde sin icono en algunas vistas depende del tono.
3. El verde de éxito con 2,21:1 de contraste (X-06).
4. Gráfico de carga: tres líneas (CTL/ATL/TSB) y áreas verde/rojo sin patrón ni etiquetas directas.
Le gusta: (1) que los estados llevan texto («Pendiente», «Hecho», «No realizado»); (2) selector de RPE/sensaciones con icono + palabra; (3) dashes vs sólido en los aros: señal de forma además de color.
Reduced-motion: con `prefers-reduced-motion: reduce` no hubo errores y la pantalla no se rompió; no medí cada animación (cifras animadas, ViewTransition) una a una [S: el CSS las neutraliza según `AGENTS`/`docs` de Nexo, sin verificar].
Añadiría: icono por disciplina junto al color (ya hay en Analítica: copiarlo a Calendario/Hoy).

### 2.6 Marcos, baja visión/ciego con lector, solo teclado — **6/10** [V con Tab + aria; sin lector real]
Medido con 70 pulsaciones de Tab por pantalla:
- **Hoy**: 1.º foco «Avisos»; «Hecho según el plan» a la **10.ª** pulsación; la barra de pestañas a la **16.ª**. Árbol aria muy bueno: `navigation «Días de la semana»`, `region «Esta semana»`, `tablist «Medida de la semana»`, `link «Lun 9, hoy, 2:34 h de entreno»`, botones con nombre.
- **Día**: primer foco «Calendario» (volver); luego el grupo de RPE cuenta como **una sola parada** (radios con flechas: correcto); **«Guardar» a la 5.ª**. Pero cada sesión repite «Guardar / Hecho según el plan / Saltar / Enviar al reloj» **sin el nombre de la sesión** (X-09); 6 de 70 paradas sin anillo de foco visible.
- **Ajustes**: bien ordenado (Disponibilidad → … → Cerrar sesión) pero **9 paradas sin anillo de foco** (portales de dev de Next no cuentan; el resto sí) y la barra de pestañas a la 13.ª.
- **Grupo**: **49 tabulaciones para llegar a la barra de pestañas** (un «Comentarios (0)» y un «Aplaudir» por cada entrada del feed + 15 insignias); sin enlace «Saltar al contenido» ni «Saltar a la barra» en ninguna pantalla.
Fricciones: (1) sin skip-link; (2) feed del grupo = trampa de tabulación; (3) botones de sesión sin nombre contextual; (4) carrusel de rankings no enfocable; (5) foco no siempre visible.
Le gusta: (1) etiquetas aria ricas («El tiempo: Ahora 18 grados…»); (2) radios con semántica correcta; (3) estados de la semana con `list «Cumplimiento de la semana»`.
Añadiría: skip-links, nombres con la sesión en cada botón («Hecho según el plan: Carrera»), y que los anillos de foco sean siempre visibles.

### 2.7 El recién llegado (cuenta sin tutorial visto) — **6,5/10**
Con el navegador sin `localStorage` sale el tutorial: **10 pasos con foco recortado** sobre la pantalla real, botón «Siguiente», «Atrás» y «Saltar» arriba. Está muy bien hecho y se entiende solo. `per-nuevo-01-primera.png`, `per-nuevo-paso-3.png`.
Fricciones:
1. **10 pasos antes de usar nada**; los que más sirven (entreno de hoy, tu semana) están en el 1.º y 3.º; el resto podría ser contextual.
2. **El tutorial dice «TSS», «tu forma», «tus zonas» sin definirlos** (X-03) y no hay glosario: el recién llegado termina el recorrido sabiendo dónde están las cosas pero no qué significan.
3. «Mándalo a tu reloj» y «Conecta tu reloj» (2 pasos) aparecen aunque no tenga reloj ni intervals.icu: el reloj pasa por intervals.icu (jerga de otra marca sin presentación: «Llega a tu calendario de intervals.icu y, de ahí, a tu reloj»).
4. «Activar avisos» sale desactivado en este entorno (ya anotado como M-01).
5. Primera pantalla de Hoy: tres botones de acción con peso parecido tras el principal.
Le gusta: (1) recorrido sobre pantallas reales y no capturas; (2) «Saltar» siempre disponible; (3) la fila «Ver el tutorial» para repetirlo en Ajustes.

### 2.8 El entrenador-atleta escéptico («¿por qué me fío de estos números?») — **5,5/10**
Fricciones:
1. **Ningún número dice de dónde sale**: CTL/ATL/TSB, TSS, «mejor de 17 a 18», «Hoy puedes ir algo más lento por la temperatura», «Meta del grupo 85 %». Las fuentes solo constan en el tiempo («Datos: Open-Meteo.com · CC BY 4.0»).
2. La carga con **TrainingPeaks como fuente de resumen** (sin series): el escéptico pregunta si el TSS es de TP o recalculado; la app no lo dice.
3. Zonas fijadas por el entrenador, pero el atleta puede proponer FTP/ritmo: bien, y ahora hay «Retirar»; falta el histórico de cambios.
4. «Hecho según el plan» marca como hecho sin dato real (distancia/duración del plan, no del reloj) y suma a la carga: el escéptico lo ve como número inventado.
5. Insignias/metas con cifras (p. ej. «Meta del grupo: 85 % de lo planificado») sin fórmula.
Le gusta: (1) fuentes y licencia visibles en el tiempo; (2) datos en tabla con unidades claras; (3) RGPD: descargar y borrar dentro de la app.
Añadiría: un «?» por cada métrica con fórmula, fuente y última actualización; y una etiqueta «según plan / según reloj» en lo hecho.

## 3. Complejidad de flujos (toques = pulsaciones, pantallas = vistas nuevas, scroll = pantallas desplazadas; medido con Playwright, contexto móvil 390)

Segundos humanos estimados = toques × 2 s + lectura/duda; son estimaciones. Ordenado de **más a menos complicado**.

| # | Tarea | Toques | Pantallas | Scroll | ~Segundos | Dónde dudaría | Veredicto | Propuesta concreta |
|---|---|---|---|---|---|---|---|---|
| 1 | **Avisar de una molestia nueva** | 3–4 (Día: Ver la sesión → bajar a «Dolor» → número → Guardar) o 3 + escribir (Grupo → Entrenador → mensaje) | 2–3 | 1–2 | 30–60 | Nada dice «molestia»; «Dolor 0–10» solo está en el Día, no en la hoja de Hoy; «Tu lesión» solo existe si ya hay una | **Complicado** | Un botón «Me duele algo» en Hoy (junto a «Añadir cómo fue») → hoja de 3 campos (zona, intensidad, desde cuándo) que crea la lesión y avisa al entrenador. Retirar «Dolor» duplicado del Día o ponerlo también en la hoja |
| 2 | **Ver mi carga** (CTL/ATL) | 1 + 2 scroll (Hoy → «Ver la carga» al final) o Analítica → *no está* → Actividades (3–4) | 2–3 | 2 | 15–40 | El tutorial promete «tu carga» en Analítica y allí no hay; el gráfico está dentro de «Actividades», que dice «0 actividades esta semana» | **Complicado** | Mover el gráfico de carga a «Analítica» (con rango y una frase de lectura) y dejar en Actividades solo la lista. «Tu forma» de Hoy enlaza ahí |
| 3 | **Hablar con mi entrenador** | 2 + 1 (pestaña Grupo → conmutador «Entrenador» → tocar mensaje) | 2 | 0 | 10–20 | «Grupo» ≠ «Entrenador»; busca una pestaña de chat; el tutorial lo llama «Habla con tu entrenador» en otro sitio | **Mejorable** | Icono de mensaje en la cabecera de Hoy (junto a la campana) con contador de no leídos; o renombrar la pestaña «Grupo y entrenador» |
| 4 | **Cambiar mi disponibilidad** | 3 (Ajustes → Disponibilidad → día → Guardar) | 3 | 2 | 25–40 | Hay 5 tarjetas (días, horas, gimnasio, piscina, material, peso) y «Guardar» al final; letras L M **X** J V S D | **Mejorable** | Dividir en «Días y horas» (lo que más cambia) y «Equipo» (una vez); «Guardar» fijo abajo; mostrar «miércoles» al pulsar |
| 5 | **Apuntar una carrera** | 3 + formulario (Ajustes → Objetivos → Añadir objetivo → campos) | 3 | 1 | 30–60 | Sin «Objetivos» en pestañas; el atajo «Sin carrera apuntada · Añadir» está al final de Hoy (3 pantallas abajo) | **Mejorable** | Subir «Añadir carrera» a la mitad de Hoy (si no hay) y que Ajustes → Objetivos abra el formulario directo |
| 6 | **Conectar el reloj** | 2 + asistente (Ajustes → Integraciones → pasos) | 3+ | 0 | 60–180 | El reloj pasa por intervals.icu (otra marca, otra cuenta); el asistente tiene varios pasos | **Mejorable** | Presentar «Garmin/Coros/Suunto» y esconder intervals.icu detrás; mostrar «paso 2 de 4». Ya hay panel «Conecta tu reloj» en Hoy: dejarlo como único acceso |
| 7 | **Instalar la app** | 1 + scroll 3 («Descargar app» al final de Hoy, solo en dispositivos instalables; no salió en una de las dos cuentas) [S] | 1–2 | 3 | 15–30 | Se esconde al final de una pantalla de 2,7 alturas; en iPhone depende del menú «Compartir» | **Mejorable** | Fila «Instalar Nexo» arriba en Ajustes con instrucciones por sistema; aviso suave al 3.er uso |
| 8 | **Activar avisos** | 2 (Ajustes → Avisos) | 2 | 1 | 10 | Botón deshabilitado con «Aún no están disponibles» (ver M-01) | **Mejorable** (bloqueado hasta poner la VAPID) | Si no está configurado en producción, ocultar la fila; si lo está, pedir permiso tras la primera sesión hecha |
| 9 | **Marcar cómo me fue** | 4 (Añadir cómo fue → RPE → sensación → Guardar) | 1 hoja | 0 | 10–15 | ¿Qué es un 7? ¿hay dolor? | **Mejorable** | Etiquetas de 0/5/10 visibles; añadir «Dolor» como chip opcional; que Guardar sea el único botón principal |
| 10 | **Mandar el entreno al reloj** | 1 («Enviar «X» al reloj») o 2 («Mandar al reloj» → elegir) | 1 hoja | 0 | 4–8 | Dos botones casi iguales en la misma pantalla | **Simple** (duplicado) | Dejar uno: «Mandar al reloj» con hoy/semana |
| 11 | **Borrar mi cuenta** | 2 + escribir confirmación + botón (Ajustes → Borrar) | 3 | 1 | 30–60 | — (fricción a propósito) | **Simple** | Correcto; añadir «Descargar mis datos primero» en esa pantalla |
| 12 | **Entender mis zonas** | 2 (Ajustes → Zonas y umbrales) | 2 | 0 | 10 | «Zonas» no es pestaña; términos FTP, CSS | **Simple** | Desde «Tu lesión» o la sesión («Z2»), tocar «Z2» abre la tabla de zonas |
| 13 | **Descargar mis datos** | 2 (Ajustes → Descargar mis datos; enlace GET) | 2 | 1 | 5 | — | **Simple** | — |
| 14 | **Ver mi grupo** | 1 | 1 | 0 | 3 (5.800 px después) | Pantalla enorme: tablón + metas + rankings + feed + 15 insignias | **Simple de llegar, abruma al estar** | Dividir en pestañas internas Hoy · Ranking · Insignias; recortar el feed a 5 |
| 15 | **Ver mi semana** | 1 (pestaña Calendario) o 0 (tira de días en Hoy) | 1 | 0 | 3 | — | **Simple** | — |
| 16 | **Ver el tiempo con hora recomendada** | 1 (píldora de Hoy) | 1 | 0 | 3 | — | **Simple (lo mejor de la app)** | Quitar sus dos repeticiones en Hoy |
| 17 | **Marcar «Hecho según el plan»** | 1 | 0 | 0 | 2 | Sin deshacer visible tras marcar (aparece «Reabrir» después) | **Simple** | Toast con «Deshacer» 5 s |
| 18 | **Ver mi entreno de hoy** | 0 | 1 | 0 | 0–2 | — | **Simple** | — |

Tiempos en dev (no representativos): Hoy tarda 2–9 s en pintar; cada navegación 1,3–1,6 s en caliente.

## 4. «No se ve bien» (lista con captura)

1. **Hoy dura 2,7 pantallas y repite el tiempo tres veces** — `per-largo-hoy.png`.
2. **Botón central «N» sobre el contenido; tapa «Hecho según el plan» en 320×568** — `per-se-hoy.png`, `per-base-hoy.png`.
3. **Texto de 7–11 px** (pestañas, selector de días, «KM», brújula, leyenda del gráfico) y **fuentes en px que no escalan con el texto del sistema** — `per-maria-hoy.png`, `per-largo-actividades.png`, `per-largo-grupo.png`.
4. **Jerga sin glosario: «Tu forma CTL/ATL/TSB», TSS, FTP, CSS** — `per-largo-hoy.png`, `per-largo-calendario.png`, `per-largo-zonas.png`.
5. **Día: formulario completo × cada sesión (7.565 px) y «Hecho según el plan» repetido** — `per-largo-calendario_dia_fecha.png`.
6. **Grupo: 5.800 px; tarjeta del tablón con contenido anidado recortado; 15 insignias grises al final** — `per-largo-grupo.png`, `per-base-grupo.png`.
7. **Carga escondida en «Actividades» («0 actividades esta semana» + «Volver a emparejar» sin explicar) y «Analítica» casi vacía** — `per-largo-actividades.png`, `per-largo-analitica.png`.
8. **«Ciclismo · Series 4 m» ambiguo y títulos cortados («RODILLO · …»)** — `per-largo-calendario.png`.
9. **Con deuteranopía carrera y ciclismo se confunden en puntos y barras** — `per-ana-deuteranopia-calendario.png`.
10. **La hoja rápida «¿Cómo te ha ido?» sin referencias de RPE ni Dolor, distinta de la del Día** — `per-hoja-comofue.png`.
11. **Disponibilidad: 5 tarjetas, «Guardar» al final, letras de día de 39 px** — `per-largo-ajustes_disponibilidad.png`.
12. **Contraste del verde de éxito 2,21:1** — `p1-base.json` (Actividades).
13. **Sin skip-links; 49 tabulaciones hasta la barra en Grupo** — `p5-personas` (log).
14. Pantalla del tiempo y la de Zonas están bien resueltas — `per-largo-tiempo_fecha.png`, `per-largo-zonas.png` (referencia de lo bueno).

## 5. Contra la competencia

| Aspecto | Nexo | Strava | TrainingPeaks | Garmin Connect | intervals.icu | Runna |
|---|---|---|---|---|---|---|
| Tiempo **dentro** del entreno, con hora recomendada y ajuste de ritmo | **Sí, único** | No | No | Widget aparte | No | Parcial |
| Carga/forma (CTL/ATL/TSB) | **Gratis**, pero escondida y sin explicar | De pago | De pago | Parcial | Gratis, más completa | No |
| Zonas editables por entrenador | **Sí**, con revisión | No | Sí | Sí | Sí | No |
| Entrenador humano: chat con voz/foto + lesión visible | **Sí** | No | Sí (básico) | No | Parcial | Automático |
| Grupo cerrado con aplausos/insignias | Sí | **Muy superior** | No | Conexiones | No | No |
| Gráficas/mapa de la actividad | **No** | Sí | Sí | Sí | Sí | Sí |
| RGPD en la app (exportar/borrar) | **Sí** | Parcial | Parcial | Parcial | Parcial | Parcial |
| Explica sus números (glosario/fórmulas) | **No** | Parcial | Sí (help) | Sí | Sí (foros) | Parcial |
| Accesibilidad (texto grande, foco) | Mejorable | Buena | Media | Buena | Media | Buena |

**Ventajas diferenciales ya conocidas que conviene conservar y subir de peso**: (a) **tiempo + entreno en un solo sitio** y (b) **métricas de carga gratuitas**; a ellas se suma la voz del entrenador humano y el RGPD resuelto. La paradoja: lo mejor (tiempo) está repetido 3 veces en Hoy y lo más valioso para el atleta serio (carga) está escondido y sin explicar.

## 6. Las 10 mejoras de más valor

1. **Glosario + «?» en cada métrica** (CTL/ATL/TSB/TSS/FTP/CSS/Z1–Z8/RPE): una frase de lectura y la fórmula/fuente. Resuelve al recién llegado, a María y al escéptico de una vez (X-03).
2. **Acortar Hoy**: una sola vez el tiempo (la píldora → /tiempo), «Tu forma» y «Grupo» a una línea; que la sesión + acciones quepan en la primera pantalla.
3. **Letra rem y mínimo 12–14 px**; pestañas, selector de días, «KM», leyenda del gráfico; respetar el texto grande del sistema (X-01/X-02).
4. **«Me duele algo»** a mano (y «Dolor» también en la hoja de Hoy) con aviso al entrenador.
5. **Mover la carga a Analítica** con rango (6 sem/6 mes), tooltip y frase de lectura; en Actividades dejar solo la lista.
6. **Día: una sesión desplegada a la vez** (acordeón) y botones con el nombre de la sesión (accesibilidad + 7.565 px → ~2.000).
7. **Chat con el entrenador a un toque** (icono con contador en Hoy) en lugar de «Grupo → Entrenador».
8. **Accesibilidad de teclado/lector**: skip-link, feed del grupo sin 49 paradas (agrupar), carrusel enfocable, `main` en /privacidad, anillo de foco siempre visible.
9. **No depender solo del color**: icono por disciplina en Calendario/Hoy y en puntos del selector; subir el verde de éxito a ≥4,5:1.
10. **«Etiqueta según plan / según reloj»** en lo hecho y duplicados fuera (Enviar vs. Mandar al reloj); dividir Grupo en secciones y recortar el feed.

## 7. Qué no se probó (aparte de la sección 0)
Producción (VAPID, rendimiento real), push real, lector de pantalla real, forced-colors/alto contraste, protanopía, hoja de lesión en vivo, «Descargar app» en cuenta de Gonzalo, crear/aplaudir/comentar en el grupo, enviar al reloj, guardar RPE/dolor/disponibilidad (escrituras abortadas a propósito), Safari/WebKit real. Escrituras abortadas en total: POST a `/` (server actions) y a `__nextjs_original-stack-frames` (dev). Nada en BD cambió por mi mano; si el plan de Gonzalo cambia entre capturas es por su propio uso real.
