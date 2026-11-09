# QA de la app del ENTRENADOR — 2026-11-09

Probado como un entrenador nuevo, SOLO LECTURA, con la cuenta de PRUEBA
(`entrenador.prueba@entrenos.test`, sesión `tests/.auth/coach-prueba.json`, aislada por RLS).
La cuenta real no se usó. Sin IA ni commits.

## Cómo se probó (y sus límites)

- Dev en `localhost:3005` contra la BD de PRODUCCIÓN compartida (cuenta de prueba, datos aislados por RLS).
- **Todas las peticiones no-GET abortadas** (server actions de Next incluidas). Solo se hizo `GET`. Se abortaron 150+ POST en los barridos; nada se escribió.
- Arnés: `devtest-crawl` y `devtest-responsive` tal cual (los dos pasan; los hallazgos están abajo). `devtest-interact` NO se corrió: guarda datos al probar. En su lugar hice un sondeo propio de botones muertos, sin escrituras (clic en ~140 botones).
- Barrido propio de 30 rutas en 390 · 768 · 1024x768 · 1366x1024 · 1024x1366 (táctil). Capturas `docs/qa/capturas/ent-*.png`.
- Los atletas de la cuenta son 4 «de prueba», ocultos por defecto; se vieron con `?testAthletes=1`.

**Artefacto de mi bloqueo** (no son fallos de la app): los avisos «No he podido leer sus lesiones», «No he podido calcular las sugerencias», «No hemos podido calcular lo que va a pasar», «Reloj: no se pudo leer intervals.icu» y los `Failed to fetch` de consola salen porque esas lecturas se hacen con server actions, que yo aborté. No se cuentan como hallazgos. Las capturas full-page en iPad vertical de la ficha del atleta salen con el contenido cortado a la izquierda: es un artefacto de la captura. La captura con viewport real (`ent-atleta-temporada-1024x1366-vista.png`) está bien.

**NO se pudo probar:**
- Contestar un mensaje: la bandeja dice «No tienes atletas activos con los que conversar» porque los atletas son de prueba y están ocultos, y Mensajes no tiene el interruptor. Solo se vio la pantalla vacía.
- `/metodologias` y `/knowledge`: la cuenta de prueba no tiene permiso (pantalla «Esta sección es solo para entrenadores»).
- Cualquier guardado (crear plan, duplicar, publicar, ajustar metas, excluir atleta). Los flujos se recorrieron hasta justo antes de guardar.
- Pestañas «Integraciones» y «En reserva» de Ajustes (solo texto cargado). Copiloto y generadores (sin IA).
- Tiempos en segundos: el dev compila bajo demanda (6-40 s por ruta), así que no sirven. Los segundos de la tabla de flujos son estimados.

---

## Complejidad de flujos (de más a menos complicado)

Toques = clics/taps hasta justo antes de guardar. Estimación a ritmo de uso normal.

| # | Tarea típica | Toques | Pantallas | Seg. (est.) | Dónde duda un entrenador nuevo | Veredicto | Propuesta para acortar |
|---|---|---|---|---|---|---|---|
| 1 | **Preparar una sesión de la biblioteca** (Biblioteca → Sesiones → Nuevo → sesión) | 12 o más (nombre, disciplina, nivel, 3 bloques, cada uno con «Arrastrar entreno» o «Escribir notación», luego «Guardar y asignar») | 3-4 (Catálogo, Sesiones, Nuevo, Nueva sesión) | 120-240 | La página de alta abre en «Importar de TrainingPeaks» con ZIP/CSV y un código `10N.TOP-Z6.D.A`. Los bloques se llaman `warmup/main/cooldown` (inglés). La lista de «Entrenos disponibles» empieza por Z7 N1. Arrastrar en iPad es dudoso. Hay dos sitios para crear (`/library/new` y `/sessions/new`). | **Complicado** | Abrir «Nuevo entrenamiento» en la pestaña de crear y dejar «Importar» como segunda. Traducir los tres tipos de bloque. Ordenar la lista por la disciplina y el nivel del atleta, no por Z7. Un camino único «Nueva sesión» con 3 bloques ya rellenos por sugerencia. |
| 2 | **Ajustar una semana** (Duplicar semana en la ficha del atleta, o cambiar una sesión) | 4-5 (Atletas → atleta → Temporada → «Duplicar semana» → origen → 2 interruptores → Duplicar) | 3 + un diálogo | 40-90 | «Duplicar semana» vs «Copiar semana» (dos botones casi iguales, uno encima del otro). El diálogo pone «Desde la semana: Semana del 16 nov» dentro de «semana del 9 nov»: no se sabe si es origen o destino. «Reemplazar» y «Progresar» sin explicación. La columna de la semana mezcla 5 botones, CTL/ATL/TSB, TSS y 5 filas de cifras con `≥`, `≈` y `/`. | **Mejorable** | Un solo botón «Repetir esta semana en…» con el destino claro («Copiar a: semana del …»). Fundir Copiar y Duplicar. Mover `.zwo`, CSV y «Al reloj» a un menú «Exportar». |
| 3 | **Crear y asignar un plan a un atleta** | 5-6 (Atletas → atleta → Temporada → «Añadir» en un día → disciplina → entreno). Desde la tabla Temporada del equipo: Atletas → Temporada → «Planificar» = 3 + el día | 4 (Lista, Ficha/Resumen, Temporada, hoja «Nueva sesión») | 45-90 | No existe «Nuevo plan»: la temporada ya está puesta («Del grupo»), y no se dice. La ficha abre en «Resumen» (formulario de datos), no en Temporada, que es lo que quería. La hoja «Nueva sesión» tiene DOS buscadores seguidos («2 h bici series Z4» y «Buscar en tu biblioteca»), 4 botones de disciplina y «Catálogo a su nivel». | **Mejorable** | Desde «Planificar» (tabla del equipo) abrir la ficha ya en Temporada. Un solo buscador en la hoja. Rótulo claro «Esta semana viene del grupo: toca un día para cambiarlo». |
| 4 | **Ver la Comunidad del grupo y fijar o excluir en las metas del mes** | 4 + desplazamiento (Atletas → grupo → «Comunidad» → bajar ~900 px (390 px de ancho) → «Modo» o «Sacar del mes»; «A mano» = escribir + Enter) | 3 | 30-60 en escritorio; 60-90 en móvil | «Modo» (Auto, Descarga, Sin meta) cambia y guarda al instante, sin confirmar. «A mano» solo guarda con la tecla Enter, sin botón ni pista. «Descarga» no se explica. Cada celda de atleta trae tres cifras (`0,8 h 0,8 h · ref 16,1 h`). En móvil, «Modo», «A mano» y «Sacar del mes» quedan fuera de pantalla. | **Mejorable** (Simple en iPad y escritorio) | Botón «Guardar» visible junto a «A mano», o guardado al salir del campo con aviso. Texto de ayuda corto bajo «Modo». En móvil, tarjetas por meta en vez de tabla ancha. «Sacar del mes» a la izquierda del nombre. |
| 5 | **Revisar la carga de un atleta** | 3 (Atletas → atleta → «Carga»); 2 si se entra por Inicio, la fila del atleta con TSB/CTL | 3 | 20-40 | Tres pestañas parecidas: PMC, Carga, Actividades. En móvil «PMC/Carga/Actividades» quedan fuera de la barra de pestañas, sin pista de scroll. Mensajes como «Sin CTL de partida» y «Solo 3 días con carga en 91». Texto <11 px en Carga/Actividades. | **Mejorable** | Una sola pestaña «Carga» con tres secciones, o un resumen en la ficha. En móvil, pestañas con degradado de borde o con scroll visible. |
| 6 | **Contestar un mensaje** | Estimado 3 (Mensajes → conversación → escribir/Enviar) | 2 | 20-30 | **No probado.** Con los atletas ocultos, la pantalla dice «No tienes atletas activos con los que conversar», que contradice el listado de atletas. | **Sin evaluar** | Que Mensajes respete el interruptor «Mostrar atletas de prueba» o lo explique. |

---

## Hallazgos (ID · severidad · pasos · captura)

Severidad: **Alta** = rompe o engaña · **Media** = estorba o confunde · **Baja** = pulido.

### Funcional / técnico

**ENT-01 · Alta · Desborde horizontal de `/library` en móvil (390).** La hoja del catálogo mide 680 px en un viewport de 390: toda la página hace scroll lateral.
Pasos: abrir `/library` a 390 px. Lo cazó `devtest-responsive` (`<span>.text-muted-foreground` con right=939/840) y mi barrido lo confirma (`docW 680/390`). Desde 768 px no ocurre.
Captura: `ent-biblioteca-m390.png`

**ENT-02 · Alta (intermitente) · El Inicio falla con un 500 de Supabase.** `countUpcomingAssignments` (consulta `head:true` sobre `workout_assignments`) devolvió HTTP 500 sin cuerpo en un barrido a 1024x1366. Salieron los dos avisos «No se pudo leer tu resumen… Reintentar» y «…de la biblioteca…», con botón «Reintentar»: el error se muestra bien, no se traga. Posible timeout con carga alta (yo hacía varios barridos a la vez), pero la consulta no da mensaje ni código. Vigilar.
Pasos: `/dashboard?testAthletes=1` a 1024x1366 (ocurrió en una pasada; en el resto, no).
Captura: `ent-dashboard-ipadP.png`

**ENT-03 · Media · Error de consola en todas las rutas.** `devtest-crawl`: 13 hallazgos en 14 rutas, todos el mismo: «Route "/x": Next.js encountered uncached data during prerendering or a navigation. `fetch(...)` o `connection()` fuera de `<Suspense>`» (origen `lib/auth.ts:46`, `supabase.auth.getUser()`). Es el aviso de Cache Components (la app lo tiene activado): cada ruta queda «bloqueante». Sale también el globo rojo «1 Issue / 4 Issues» de Next. En las rutas dinámicas (`/athletes/[id]/…`, `/library/celda/…`) salen además avisos «server caches disabled». Ningún `pageerror` ni 4xx/5xx propios.
Pasos: `npx playwright test devtest-crawl` con `E2E_BASE_URL=http://localhost:3005`. Informe en `.qa-shots/devtest-report.json`.
Captura: `ent-metas-mes-1366.png` (se ve el globo rojo).

**ENT-04 · Media · Calendario del mes cortado a 1024 de ancho (iPad vertical).** En `/athletes/[id]/temporada` la columna del domingo se corta por la derecha («Aña», «Carrera», «Del gr»). No hay scroll visible ni pista. A 1366 cabe. En 1024x768 el ancho es el mismo; no lo comprobé a ojo.
Captura: `ent-atleta-temporada-1024x1366-vista.png`

**ENT-05 · Media · Tablas de `/dashboard` en iPad vertical cortadas.** La columna «Sin leer» se corta; el chip «Sin sync reciente» se vuelve una píldora de dos líneas.
Captura: `ent-dashboard-ipadP.png`

**ENT-06 · Media · Información solo en tooltip.** «Última actividad recibida hace 18 días (aviso a partir de 7)» solo sale al pasar el ratón por «Sin sync reciente». En iPad no hay hover, así que el dato no se ve (no comprobé si el toque lo abre).
Captura: `ent-dashboard-1366.png`

**ENT-07 · Media · Cifras que no cuadran.** En la ficha de Ana, semana del 16 nov: «24 sesiones», Total ≥21:21 h, mientras el mapa dice «13,4 h». Inicio: «81 sesiones planificadas en los próximos 7 días» para 4 atletas. Puede ser dato de prueba, pero un entrenador desconfiaría de las dos cifras.
Captura: `ent-atleta-temporada-1366.png`

**ENT-08 · Baja · Texto crudo en Actividades.** Bajo cada deporte aparece el código interno: «Natación `natacion`», «Carrera `carrera`», «Bici `ciclismo`». Las fechas van en ISO (2026-10-22), mientras el resto de la app escribe «22 oct».
Pasos: `/athletes/[id]/actividades`.
Captura: `ent-atleta-actividades-m390.png`

### Metas del mes y Comunidad

**ENT-09 · Media · «A mano» guarda con Enter, sin botón ni pista; «Modo» guarda al instante.** Un campo con placeholder «auto» y sin unidad. Cambiar «Modo» a «Sin meta» o «Descarga» persiste en cuanto cambia (sin confirmar). «Sacar del mes» también es inmediato (con «Devolver» para deshacerlo, bien). Código: `components/grupos/comunidad/metas-del-mes.tsx` (`onKeyDown` Enter, `onChange`).
Captura: `ent-metas-mes-1366.png`

**ENT-10 · Media · Metas del mes en móvil: lo accionable queda fuera de pantalla.** A 390 px las columnas «Modo» y «A mano» y los botones «Sacar del mes» están más allá del borde (tablas de 423-757 px en un contenedor de 326), sin pista de scroll lateral.
Captura: `ent-grupo-comunidad-m390.png` (a la altura de «Metas del mes»)

**ENT-11 · Baja · Rankings sin sentido con datos vacíos.** «Constancia 1º 0 %» para las dos, y «Mejora 1º −100 %».
Captura: `ent-grupo-comunidad-m390.png`

**ENT-12 · Media · Metas: unidades mezcladas y cifra que parece contradecir.** «Total del grupo: 1,7 h hecho», pero Natación 0 km, Bici 0 h, Carrera 0 km. El feed tiene sesiones de natación de 50 min sin distancia, que cuentan en horas pero no en km. Natación y Carrera van en km, Bici en horas. En la tabla por atleta cada celda lleva tres números (`0,8 h  0,8 h · ref 16,1 h`) y no se sabe cuál es «contado», cuál «real» y qué es «ref».
Captura: `ent-metas-mes-1366.png`

**ENT-13 · Baja · `<select>` nativo en las metas.** «Modo» es un `<select>` del navegador, distinto de los selectores del resto de la app.
Captura: `ent-metas-mes-1366.png`

### Biblioteca y sesiones

**ENT-14 · Media · «Nuevo entrenamiento» abre en «Importar de TrainingPeaks».** Un entrenador que quiere crear ve ZIP, CSV y el código `10N.TOP-Z6.D.A` («nivel 10, peldaño 10, Z6, “Activar y recuperar”»), y «Traer una celda entera / Autocompletar desde 2 o 3».
Pasos: Biblioteca → Nuevo → entrenamiento (`/library/new`).
Captura: `ent-biblioteca-new-1366.png`

**ENT-15 · Media · `/sessions/new`: etiquetas en inglés y orden raro.** Los tres tipos de bloque se llaman `warmup`, `main`, `cooldown`. La lista «Entrenos disponibles» empieza por Z7 N1 (lo más duro y lo más fácil a la vez). Dos formas de añadir («Arrastrar entreno» y «Escribir notación»); arrastrar en iPad sin comprobar.
Captura: `ent-sessions-new-1366.png`

**ENT-16 · Baja · Catálogo: jerga y placeholder confuso.** «5/40 coordenadas · 50/400 niveles», 35 casillas «Vacía», el buscador de natación con el placeholder «2 h bici series Z4». La tabla de 5 columnas en móvil se corta a la derecha.
Captura: `ent-biblioteca-m390.png`, `ent-biblioteca-ipadP.png`

### Agentes y ajustes

**ENT-17 · Media · `/agentes` con jerga de desarrollador.** Nombres de herramienta en snake_case (`abrir_escribir_entreno`, `create_library_piece`, `search_knowledge`), «Alcance del conocimiento RAG», «router de biblioteca», «`/chat`». Las pestañas «Metodologías» y «Conocimiento» llevan a «No tienes permiso» (en esta cuenta). «Agentes IA» no está en el menú lateral; se llega por URL.
Captura: `ent-agentes-m390.png`

**ENT-18 · Baja · Consumo IA: formatos incoherentes y jerga.** Tokens «5156» junto a «207.625»; fechas «2/11/2026 22:15» y «11 oct»; «Hipotético · Claude Sonnet 4.7», «Δ», «Embeddings RAG». Tabla de 769 px que se sale en móvil (dentro de su contenedor).
Captura: `ent-usage-ipadL.png`

### Atletas y navegación

**ENT-19 · Baja · Estado vacío contradictorio.** Con los atletas de prueba ocultos, Inicio dice «Empieza creando tu primer atleta» y «Sin atletas activos», pero Atletas muestra un grupo con «4 atletas». «0 atletas activos · 0 total» frente a «Grupo de prueba · 4 atletas». El interruptor no se conserva al cambiar de pantalla (`?testAthletes=1` solo vive en la URL) y Mensajes ni lo tiene.
Captura: `ent-dashboard-m390.png`, `ent-atletas-m390.png`

**ENT-20 · Baja · Ficha del atleta en móvil.** Las pestañas «PMC / Carga / Actividades» quedan fuera de la barra (no hay pista de scroll). Avatar sobre el nombre, con espacio vacío.
Captura: `ent-atleta-m390.png`

**ENT-21 · Baja · Accesibilidad básica.** Sin imágenes sin `alt`, sin botones sin nombre y 1 `h1` por pantalla (bien); la 404 no tiene `h1`. Pero: el `<input type=file>` de «Subir foto» sin etiqueta; el logo se lee «exo» (la N es un icono sin texto); el campo de «Subida» («4 %») sin etiqueta visible; el campo de «Nueva sesión». El enlace «Ir al contenido» está bien.
Captura: `ent-404-m390.png`

**ENT-22 · Media · Densidad en Temporada.** La ficha del atleta tiene 702 elementos interactivos y 567 menores de 32 px (cada tarjeta de día con 4 iconos sin texto: ✓, ⊘, copiar, papelera). La tabla del mapa mide 1874 px en un ancho de 390. Texto <11 px: 14 elementos (móvil), 22 a 1024; en Carga y Actividades 37-51.
Captura: `ent-atleta-temporada-1366-vista.png`, `ent-atleta-temporada-m390.png`

**ENT-23 · Baja · Jerga sin explicar.** «Subida» (Suave 2 % / La tuya 4 % / Rápida 6,5 %), tipos de semana C / I / D, «TSS obj.», «CTL de», «Próximo A», «Ref.: — · 15 h», «Resueltas · 2», «Por verificar · 0», «Impacto» / «Carga». Se entiende por el contexto de un coach de triatlón, no para uno nuevo.
Captura: `ent-grupo-temporada-m390.png`

### No eran fallos (comprobado)

- Botones muertos: de ~140 clics en Atletas, Grupo (2 pestañas), Ajustes, Inicio y la ficha, 0 muertos reales. Los 4 marcados («Temporada», «Foto», «Perfil», «Sin sync reciente») son falsos positivos: pestaña ya activa, selector de archivos, tooltip y navegación más lenta que mi espera.
- Enlaces rotos: ninguno (los `href` de menú, pestañas y listas resuelven). 0 `href="#"`.
- Hidratación: sin avisos de hydration mismatch ni `pageerror`.
- iPad sin hover: los controles que aparecen al pasar el ratón llevan `pointer-coarse:opacity-100` (comprobado en el código de `block-ladder-view.tsx` y `methodology-rules-client.tsx`).
- Desborde del documento: solo `/library` a 390 px (ENT-01).
- Errores tragados: los fallos de lectura se muestran con aviso y «Reintentar» (Inicio, Duplicar semana, Hoja de sesión). No vi «falló» disfrazado de «no hay datos» fuera de mi bloqueo.

---

## «No se ve bien» (lista con captura)

| Qué | Dónde | Captura |
|---|---|---|
| Hoja del catálogo desborda el móvil (680 px en 390) | `/library` | `ent-biblioteca-m390.png` |
| Domingo cortado en el calendario del mes (1024 px) | Temporada del atleta | `ent-atleta-temporada-1024x1366-vista.png` |
| Metas del mes: Modo, A mano y «Sacar del mes» fuera de pantalla | Comunidad, 390 px | `ent-grupo-comunidad-m390.png` |
| Tabla de estado del catálogo cortada a la derecha en Inicio | `/dashboard`, 390 px | `ent-dashboard-m390.png` |
| Tabla de Inicio cortada («Sin leer») y chip de dos líneas | `/dashboard`, 1024x1366 | `ent-dashboard-ipadP.png` |
| Pestañas de la ficha cortadas (PMC/Carga/Actividades) y avatar sobre el nombre | Ficha del atleta, 390 px | `ent-atleta-m390.png` |
| Mapa de temporada ilegible: 4 filas vacías, tabla de 1874 px, «Subida» con un campo «4 %» sin etiqueta | Temporada, 390 px | `ent-atleta-temporada-m390.png`, `ent-grupo-temporada-m390.png` |
| Tarjeta de día con 4 iconos minúsculos y columna de la semana con cinco botones y cifras `≥ ≈ /` | Temporada, 1366 | `ent-atleta-semana-2-1366.png` |
| Diálogo «Duplicar semana» ambiguo («Desde la semana…») | Temporada, 1366 | `ent-atleta-duplicar-semana-1366.png` |
| Hoja «Nueva sesión» con dos buscadores seguidos que compiten | Temporada, 1366 | `ent-atleta-anadir-hoja-1366.png` |
| «Nuevo entrenamiento» abre en Importar de TrainingPeaks | `/library/new` | `ent-biblioteca-new-1366.png` |
| Nueva sesión con `warmup/main/cooldown` en inglés | `/sessions/new` | `ent-sessions-new-1366.png` |
| Carga: tabla de volúmenes con texto diminuto y columnas cortadas | Carga, 390 px | `ent-atleta-carga-m390.png` |
| Actividades: slugs crudos y fechas ISO | Actividades | `ent-atleta-actividades-m390.png` |
| Metas del mes: tres cifras por celda; Rankings «−100 %» | Comunidad | `ent-metas-mes-1366.png`, `ent-grupo-comunidad-m390.png` |
| Agentes IA con nombres de herramienta en snake_case | `/agentes` | `ent-agentes-m390.png` |

---

## Lo que está bien

- Ninguna pantalla se queda en blanco: los errores de lectura salen con «Reintentar».
- El orden de lectura y los títulos son coherentes (un `h1` por pantalla, «Ir al contenido»).
- La tabla de Temporada del equipo (`/athletes?vista=temporada`) es clara: una fila por atleta, «Planificar» a mano, C/I/D con horas.
- El botón «Sacar del mes» tiene su «Devolver» y es silencioso para el atleta, como pide la spec.
- La pantalla 404 conserva el menú.
- La tarjeta «Metas del mes» se ve limpia en escritorio e iPad: tabla por meta arriba y por atleta debajo.

## Archivos

- Informe: `docs/qa/QA-entrenador-2026-11-09.md`
- Capturas: `docs/qa/capturas/ent-*.png` (sin commit, como pidió el encargo)
- Informes del arnés: `.qa-shots/devtest-report.json` y `.qa-shots/devtest-responsive.json`
