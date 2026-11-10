# UI pulido, grupo B (Grupo, Coach, Analítica, Actividades) — 9-nov-2026

Auditoría solo lectura de `entrenos-atleta`, contra `http://localhost:3000` con la sesión `tests/.auth/atleta-prueba.json`, peticiones no-GET abortadas, una pestaña en serie. Anchos 390×844 (referencia), 320×568 y 768×1024. Medido con `getBoundingClientRect` / `getComputedStyle`. Regla de referencia: `docs/marca/GUIA-ESTILO-UI.md` (escala de radios 999/26/20/10/6, regla concéntrica, `--control-alto` 48, `--control-chip` 40, iconos 16/20/24, `<DesplazableHorizontal>`, `<CampoDeBusqueda>`).

Capturas en `docs/qa/capturas/uiB-*.png` (`-m-` 390, `-s-` 320, `-t-` 768; la cifra final es el paso de scroll).

## Límites de la auditoría (qué NO se pudo ver en vivo)

- El atleta de prueba no tiene potencia, curvas ni zonas: **no se ven «Marcas» (picos), «Modelo de potencia», «Tiempo en zonas» con gráfica ni «Potencia de carrera»**. Se auditan solo por código (apartado final).
- Sus 13 actividades son todas `tp-…` (resumen de TrainingPeaks): la **ficha no tiene gráficas ni mapa** («Sin gráfica ni mapa»). Las gráficas de la ficha (`streams-chart`, `zone-bars`, mapa) están auditadas por código.
- Comentarios del grupo: la hoja carga por acción de servidor (POST abortado), así que salió vacía. El estado vacío/carga de esa hoja no se pudo juzgar.
- Las insignias «Mis insignias» están vacías en este atleta (solo «Próximas»).
- Las pastillas «Cache disabled» / «1 Issue» de las capturas son del indicador de desarrollo de Next, no de la app.

---

## GRUPO (`/grupo`)

### B-01 — Rankings en carrusel: cortado sin indicar que hay más (ALTO)
Captura: `uiB-grupo-m-1.png`, `uiB-grupo-m-2.png`, `uiB-grupo-s-*.png`.
- `ul.carrusel`: `client=390 / scroll=1480` (3,8 pantallas) a 390; `320 / 1232` a 320. Tarjetas de `min(80%, 280px)`; la 2.ª asoma 62 px con «Semanas se…» cortado y la 3.ª ni se ve. Barra oculta (`scrollbar-width: none`), sin flecha, sin fundido, sin puntos.
- A 768 con puntero fino pasa a rejilla (`grupo.module.css:385`), pero un **iPad táctil** (la regla pide `hover:hover` + `pointer:fine`) cae en el carrusel mudo.
- Arreglo: envolver la lista en `<DesplazableHorizontal etiqueta="Rankings" anteriores="Ver rankings anteriores" siguientes="Ver rankings siguientes" clasePista={styles.carrusel}>` (la guía §5 ya lo lista para Grupo). El `scroll-snap` y el margen negativo pasan a la pieza.

### B-02 — Radios fuera de escala y no concéntricos dentro de la tarjeta (ALTO)
Captura: `uiB-grupo-m-0.png`, `uiB-grupo-m-1.png`, `uiB-grupo-ajustes.png`.
Tarjeta `.vidrio` 26 con relleno 16 → interior correcto = 26−16−1 = **9** (`--radio-interior`). Medido:

| Elemento | Radio medido | Debería | Origen |
|---|---|---|---|
| Foto del tablón `.fotoBoton` 324×320 y `.fotoHueco` | 18 | 9 (concéntrica) | `grupo.module.css:199,217` `calc(var(--radius-tarjeta) - 8px)` |
| «Tu parte» `.parte` 324×52 | 18 (parece cápsula a medias) | 9, o píldora entera | `metas-del-mes.module.css:117` |
| Pieza de insignia `.pieza` 158×182–214 | 18 | `--radio-pequeno`/9 | `grupo.module.css:812` |
| Campo de la hoja `.campo` | 24 | `--radio-control` 10 | `grupo.module.css:666` |
| Aviso menor `.avisoMenor` | 8 (`--radius-lg`) | 10 | `grupo.module.css:784` |
| Caja de interruptores `.interruptores` (en hoja con gutter 18) | 26 | concéntrica a la hoja (20) | `grupo.module.css:704` |

18, 24 y 8 no están en la escala. Arreglo: poner `concentrica` en la tarjeta del tablón y de metas con `--relleno`, y los tres hijos con `border-radius: var(--radio-interior)`; `.campo` → `var(--radio-control)`.

### B-03 — Botones rectangulares de 8 px junto a píldoras (MEDIO)
Captura: `uiB-grupo-m-6.png` («Cargar más»), `uiB-grupo-ajustes.png`, `uiB-actividades-m-0.png`.
- «Cargar más» 111×44 radio 8 (`feed.tsx:124`, `variant="outline"`), en medio de una tarjeta llena de píldoras (chips 999, aplausos 999).
- Hoja «Qué compartes»: «Ahora no» y «Guardar» 173×44 radio 8; el oro es un **rectángulo de 8**, justo lo que prohíbe la guía §6 (principal oro = píldora `grande`).
- Actividades: «Volver a emparejar» 151×44 radio 8 (`repair-button.tsx:49`, `size="sm"`).
- Causa única: `components/ui/button.tsx:117` aplica `rounded-lg` (8) a todo lo que no sea `grande`. Arreglo: hoja y «Cargar más» → `size="grande"` (píldora, 48; el secundario `outline grande`); el de 8 desaparece de la escala o pasa a `--radio-control` (10).

### B-04 — Botones de aplauso/comentario: emoji como icono, anchos desiguales, sombra dorada (MEDIO)
Captura: `uiB-grupo-m-2.png`, `uiB-grupo-m-3.png`.
- Iconos = emoji 👏 💬 (no Lucide): tamaños, tono y peso distintos al resto de iconos (16/20/24). El 💬 sale lila apagado.
- Anchos 53 / 64 / 67 px según haya cifra: la fila de pastillas no alinea (todas 44 de alto, bien).
- La pastilla activa 👏 lleva halo dorado grande; fuera del vidrio no debería haber más sombra en reposo que `--sombra-vidrio` (guía §6).
- Las de la propia actividad («Tú») salen con el 👏 al ~50 % de opacidad y el 💬 normal: dos estados «deshabilitado» distintos en la misma fila.
- Arreglo: `Icon` de Lucide a 20 (`HandHeart`/`MessageCircle`) y ancho mínimo común (`min-width: 56px` o cifra siempre reservada); sin halo; un solo estilo `:disabled`. Fichero: `boton-de-aplauso.module.css` y `boton-de-aplauso.tsx`, `comentarios.tsx`.

### B-05 — Alineación izquierda de las secciones sueltas (BAJO)
Captura: `uiB-grupo-m-1.png`.
- «RANKINGS DE LA SEMANA» empieza en x=20; las tarjetas de debajo en x=16 y los rótulos dentro de tarjeta en x=33. Tres márgenes distintos en 100 px de alto.
- Arreglo: el `h2` de sección suelta con el mismo gutter que la tarjeta (16) o dentro de la pieza `DesplazableHorizontal` con cabecera.

### B-06 — Tarjeta «Metas de noviembre»: dos acciones secundarias de lenguaje distinto y símbolos de texto (MEDIO)
Captura: `uiB-grupo-m-1.png`, `uiB-grupo-s-2.png`.
- «Ver los últimos meses» es un enlace subrayado de 13/800, radio 0, 44 alto; «En marcha» son chips 999 con borde; las filas Natación/Bici/Carrera usan «›» como **glifo de texto 16/700**, no icono. Tres lenguajes de «pulsable» en una tarjeta.
- Filas de deporte: 55 de alto, chip «En marcha» a la derecha repetido ×4 (ruido; si todo está «En marcha» el chip no informa).
- A 320, «Es la meta» baja a línea propia bajo «85 %» (`meta-comun.tsx`): correcto, pero el hueco entre «85 % de lo planificado» y «Es la meta» pasa de alineado-derecha a alineado-izquierda y salta la jerarquía.
- Arreglo: «Ver los últimos meses» → fila completa con `ChevronRight` 20 (como la fila de deporte); «›» → `ChevronRight` 16; quitar el chip cuando el estado sea el neutro.

### B-07 — Hojas: gutter 18 frente a 16 de la página; guiones sin significado (BAJO)
Captura: `uiB-grupo-hoja-historial.png`, `uiB-grupo-ajustes.png`, `uiB-grupo-insignia.png`.
- Contenido de las hojas empieza en x=18; tarjetas de la página en 16, rótulos en 33. La hoja de historial usa filas sin tarjeta; la de ajustes mete una tarjeta de 26 con borde (otro nivel).
- Historial: «–» a la derecha de Octubre…Junio sin leyenda (¿sin meta? ¿no cumplida?). Octubre muestra «Tu parte: 13,5 h» pero un guion como estado: contradictorio.
- Arreglo: `--relleno-hoja: 16px` común en `sheet.module.css`; sustituir «–» por «Sin meta» en `--color-fg-muted`.

### B-08 — Tablón con foto: ampliada y borrosa en tablet (BAJO)
Captura: `uiB-grupo-t-0.png`.
- A 768 la foto (`max-height: 320px`, `grupo.module.css:208`) rellena 672 px de ancho y se ve pixelada. Es dato de prueba (una captura), pero conviene `max-width` (p. ej. 480) y centrar, o `aspect-ratio` fijo.

### B-09 — El selector Grupo / Entrenador cambia de ancho entre sus dos pantallas a 768 (MEDIO)
Capturas: `uiB-grupo-t-0.png`, `uiB-coach-t-0.png`.
- `nav.vidrio-pastilla`: Grupo `x=24 w=720`; Entrenador `x=48 w=672` (a 390 y 320 coinciden: 358/16). Al pulsar la pestaña, el control salta 24 px por cada lado.
- Arreglo: que la columna del chat use el mismo `max-width`/gutter que `grupo.module.css:19` (`720px`) para la cabecera. Ficheros: `components/grupo-social/selector-de-vista.tsx`, `components/grupo-social/cabecera.tsx`, `coach-chat.module.css` (cabecera).

---

## COACH / CHAT (`/coach`)

### B-10 — A 320 el chat casi no deja ver mensajes, y el placeholder se corta (ALTO)
Captura: `uiB-coach-s-0.png`.
- 320×568: `div.desliza` mide **284 px** de 568 (50 %). Cabecera con avatar 56 + título en 2 líneas + subtítulo ≈ 190 px; composer + 99 px reservados bajo él para barra y botón saliente.
- «Escribe un mensaje» sale **cortado: «Escribe un mensaj»** (input 246→~190 px). Texto con datos/guía cortado: la guía §6 lo prohíbe, y menos un placeholder.
- A 390 el hueco muerto bajo el composer es de ≈ 99 px (composer termina en y=686; barra empieza en 785) y el último mensaje pasa **por detrás** del composer con máscara dura.
- Teclado: no hay `visualViewport` ni `interactive-widget` en el código (solo `100dvh` en `coach-chat.module.css:602,622`); con teclado en móvil el compositor depende del comportamiento del navegador. No verificable en Chromium headless.
- Arreglo: placeholder corto («Mensaje») o `text-overflow` + `size` de fuente fluido; cabecera compacta bajo 360×640 (avatar 40, una línea, sin subtítulo); reservar bajo el composer solo `var(--saliente)`; añadir `interactive-widget=resizes-content` al viewport. Ficheros: `components/coach-chat/coach-chat-view.tsx`, `composer.tsx`, `coach-chat.module.css`.

### B-11 — Radios del chat fuera de escala (MEDIO)
Captura: `uiB-coach-m-0.png`, `uiB-coach-m-1.png`.
- Burbujas `22 22 6 22` y `22 22 22 6` (`coach-chat.module.css:263,270`); foto dentro `.fotoHueco` 18 (concéntrica con 22 y 4 de relleno, bien, pero 22 y 18 no están en la escala); `.pendienteFoto` 12 (`:468`), `.avisos` 18 (`:710`), `.skelBurbuja` 22 (`:886`), `:570` 18.
- Arreglo: burbuja = `--radio-hoja` (20) con cola `--radio-pequeno` (6); foto = `var(--radio-interior)`; avisos y pendiente = `--radio-control` (10). Un solo nivel (`--radio-burbuja: 20px`) si no se quiere reutilizar el de hoja.

### B-12 — Icono de reproducir 18 (BAJO)
- `audioBoton` 44×44 con icono 18. Escala: 16/20/24. Pasa a 20 (`coach-chat.module.css`, `adjunto-mensaje.tsx`).

### B-13 — Estados de error de adjuntos sin salida (MEDIO)
Captura: `uiB-coach-m-1.png`.
- «No se pudo cargar» (audio, dentro de burbuja oscura con tira gris) y «No se pudo cargar la foto» (hueco de 173 px de alto, sin icono, sin reintentar): el hueco de la foto ocupa lo mismo que la foto, y el audio mantiene el botón ▶ activo-aspecto. Arreglo: un `lectura-fallida` compartido (`components/ui/lectura-fallida.tsx`) con icono 20 + «Reintentar», altura mínima 56.

### B-14 — Campos y botones del composer: bien, anotar para el sistema
- Cámara 48×48 (vidrio 999), input 246×48 (vidrio 999), micro 48×48 (oro 999): alturas coherentes con `--control-alto`. Es la referencia buena para `<CampoDeBusqueda>`; no tocar. Foco y sombra del campo coinciden con la guía.

---

## ANALÍTICA (`/analitica`)

### B-15 — Tabla de totales y selector se recortan a 320 sin aviso (ALTO)
Captura: `uiB-analitica-s-0.png`.
- `div.aparecer.overflow-x-auto`: `client=254 / scroll=283` → **29 px ocultos**: la cabecera dice «Sesi» y la columna Sesiones (y el total «7») queda fuera, sin flecha ni fundido (`totals-by-discipline.tsx:94`).
- El selector «4 semanas» sale **«4 sema…»** (`selector-segmentado.tsx:58,120` `truncate`; fuente `min(--fs-4-5, 4.2vw)`). Etiqueta con datos cortada.
- Arreglo: tabla dentro de `<DesplazableHorizontal>` (guía §5 lo prevé) o columna Sesiones pasa a segunda línea bajo 360; etiqueta «4 sem.» / `Mes` para que quepa; ninguna etiqueta del selector con elipsis.

### B-16 — Controles de la tarjeta de zonas: píldora + campos de 6 (MEDIO)
Captura: `uiB-analitica-m-0.png`.
- Dentro de una misma tarjeta: selector de periodo en píldora (52 de pista, 44 de segmento, 999) y debajo dos `<select>` de **48 × 158 radio 6** (`input.tsx:26` `rounded-md`, `zones-aggregate-controls.tsx:113`). 6 no es el `--radio-control` (10) ni píldora; un solo grupo, dos familias.
- Arreglo: selects a `--radio-control` o `forma="pildora"` (según §2: dentro de un mismo grupo, la misma familia); altura 48 ya está bien.

### B-17 — Botón «?» desalineado 6 px del rótulo (MEDIO, también en Actividades)
Capturas: `uiB-analitica-m-0.png`, `uiB-actividades-m-0.png`.
- Centro del círculo «?» 6 px por debajo del centro del rótulo («TIEMPO EN ZONAS» y «CARGA»): `ayuda-de-termino.tsx:26` `-my-3 size-11` dentro de `div.flex.items-center.gap-1`. El círculo visible es de ~20 px; el tap de 44 se resuelve con `-my-3`, pero el rótulo lleva `line-height` mayor y descuadra.
- Arreglo: que el rótulo y el botón compartan una caja `inline-flex items-center` con `line-height: 1` en el rótulo; o dar al círculo `translate-y: -6px`. Ficheros: `components/ayuda/ayuda-de-termino.tsx`, `components/hoy/cabeza-de-seccion.tsx`, `app/(app)/analitica/page.tsx` (llamadas).

### B-18 — Jerarquía de la tabla de totales (BAJO)
- «Distancia» en 14/600, «Tiempo» y «Sesiones» en 14/400: sin motivo; icono 18 en las filas (no 16/20). Fila «Total» sin distancia (hueco). Arreglo: peso uniforme (400, cifra clave 600 solo en el total), iconos 20, o «—» en el hueco.

### B-19 — Estado vacío de «Tiempo en zonas»: tres párrafos de texto (MEDIO)
Captura: `uiB-analitica-m-0.png`.
- «Tus actividades de estas fechas no traen…» + párrafo largo (TrainingPeaks, reloj, «Todo») + enlace, 14 px sin icono; no usa `components/ui/empty-state.tsx`. El dueño pide tablas, cero textos explicativos (memoria `feedback_tablas_sin_texto_ia`). Arreglo: `EmptyState` de una línea («Sin zonas en este periodo») + un enlace «Conectar mi reloj».

---

## ACTIVIDADES (`/actividades`)

### B-20 — Gráfica de carga: etiquetas, escala y leyenda incompletas (ALTO)
Captura: `uiB-actividades-m-0.png`, `uiB-actividades-s-0.png`.
- Eje X en `MM-DD` crudo (`pmc-chart.tsx:697` `p.date.slice(5)`): «08-12 09-17 10-23 11-28 01-08» — formato no español, el año no se ve (11-28 → 01-08). A 320 se **solapan: «08-1209-17»**.
- Eje Y fijo 0–100 (`pmc-chart.tsx:152` mínimo 100): con CTL 4,3 / ATL 1,3 las líneas quedan aplastadas en el 4 % inferior del área. (Dato de prueba, pero el mínimo fijo es el problema.)
- Franja lila con barra superior de 4 px (previsión) **no está en la leyenda** (CTL, ATL, TSS, TSB). «hoy» y «TSB 0» flotan sobre el área.
- Leyenda y lectura (`CTL 4.3 ATL 1.3 TSB +2.9`) con puntos decimales en inglés frente a coma en el resto de la app («3,6 km»).
- Arreglo: etiquetas «12 ago» con `Intl` es-ES y solo mes bajo 360; eje Y con `max(maxLoad × 1.2, 25)`; añadir «Previsión» a la leyenda; decimales con coma.

### B-21 — Filtros por disciplina: envuelven en dos filas, anchos irregulares (ALTO, pedido del dueño)
Captura: `uiB-actividades-m-0.png`.
- Chips `a.vidrio-pastilla` 44 de alto, anchos 91 / 119 / 125 / 128; a 390 **«Natación» cae sola a una segunda fila**. A 320, peor. Es envoltura, no carrusel: no hay forma de ver «más», y la guía §5 lo lista para Actividades.
- Arreglo: una sola fila en `<DesplazableHorizontal etiqueta="Disciplina" anteriores="Ver disciplinas anteriores" siguientes="Ver disciplinas siguientes">` con altura `--control-chip` 40 (hoy 44, sin `::after`). Ficheros: `app/(app)/actividades/page.tsx` (bloque de filtros), `components/actividades/actividades.module.css`.

### B-22 — Cabecera: escala de títulos y «Volver a emparejar» (MEDIO)
Capturas: `uiB-actividades-m-0.png`, `uiB-actividades-s-0.png`.
- «Actividades» 32/900 frente a «Tu grupo» y «Tu progreso» 40/900: tres pantallas hermanas, dos tamaños de H1.
- «Volver a emparejar» (botón `sm` radio 8, estilo enlace subrayado) a 390 va a la derecha del título; a 320 baja bajo el título y queda **sangrado x=28 frente a x=16** del título.
- «Esta semana, 0 actividades.» flota sobre el cielo sin tarjeta ni rótulo, ≈ 60 px bajo el título, en 14/600 negrita; «ACTIVIDADES RECIENTES» (12/800) a x=16 fuera de tarjeta mientras los demás rótulos (Carga, etc.) viven dentro de la tarjeta a x=33.
- Arreglo: un token `--fs-titulo-pantalla` único (40 o 32 en las tres); enlace de reparar como `variant="link"` en una fila con la línea de estado; los rótulos de lista, siempre fuera de tarjeta con el mismo gutter.

### B-23 — Ficha de actividad: dos titulares compitiendo, tres rellenos y etiquetas invertidas (MEDIO)
Captura: `uiB-ficha-m-0.png`.
- H1 «Jueves 22 de octubre» 32/900 encima y, dentro del héroe, «Bici 1h30 Z2 en llano» 28/800: dos titulares casi iguales.
- Inset izquierdo distinto en las tres tarjetas: héroe 19, «LO QUE TOCABA» 17, etiquetas de métrica 15 (texto en x=35 / 33 / 31).
- Etiqueta debajo de la cifra en el héroe («42,8 km» / «Distancia») y **encima** en «Lo que tocaba» y «Pulso y cadencia» («Tiempo del plan» / «1 h 30 min»).
- Unidades: «42,8km» pegado pero «1 h 25 min» con aire distinto entre cifra y unidad (cifra 32/900, unidad 16/700 en el héroe; 20/700 y 13/500 en las tarjetas): tres escalas de cifra clave para el mismo dato.
- «Actividades» (volver) y «Ver la sesión ›» son enlaces `radio 6` 44 de alto, con estilos distintos (icono 20 chevron izquierdo vs chevron 16 + subrayado).
- «Sin gráfica ni mapa: TrainingPeaks solo envía el resumen» queda como línea suelta sin caja.
- Arreglo: usar `<CifraClave>` (`components/ui/cifra-clave.tsx`) en las tres tarjetas con un solo orden (etiqueta arriba), relleno común `relleno-tarjeta`, y bajar el H1 a rótulo de 13/800 («Jueves 22 de octubre» como subtítulo) para que mande el nombre de la sesión; el vacío a `EmptyState`.

### B-24 — Tarjeta de actividad: bien medida (sin hallazgo)
- 358×150, radio 26, tres métricas con divisores, 20/700 + 13/500, procedencia 13/400: consistente con el sistema. Banda de color de disciplina inset ~9 px: es patrón propio de esta tarjeta; si se quiere sistema, declarar `--riel-disciplina` en la guía.

---

## Transversales (aplican a las 4 pantallas)

### B-25 — Iconos 14 y 18 (BAJO)
- 14: icono de pin en «Fijado» (Grupo); 18: reproducir (Coach), icono de deporte en la tabla de totales (Analítica) y el de disciplina de la ficha (`pantalla.module.css`). Escala: 16 chips, 20 filas/botones, 24 barra. Cambiar a 16 en «Fijado» y 20 en las demás.

### B-26 — Radios dispersos en módulos
- Aparte de lo anterior: `analitica.module.css:97` `.disco` 12; `mapa-del-recorrido.module.css:20,84` `--radius-xl`(10) y `--radius-lg`(8); `pantalla.module.css:66` `.volver` `--radius-md`(6), `:123` `.ficha::before` 5. Pasar a `--radio-control`/`--radio-pequeno`/`--radio-interior`.

---

## Qué está bien (no tocar)
- Composer del chat: tres elementos de 48, familia 999, sombra y foco de la guía.
- Selector Grupo/Entrenador a 390 y 320 (358 / 16): pista 52, segmento 44.
- Tarjetas `.vidrio` 26 en las cuatro pantallas; hoja con radio superior 20.
- Chips «En marcha» (999, borde), tarjetas de actividad.
- Objetivos táctiles: nada por debajo de 44.

## Código sin ver en vivo (auditado solo leyendo)
- `components/analitica/picos-del-atleta.tsx` y `grafica-de-picos.tsx`: lista de marcas con `.disco` radio 12 (B-26) y iconos `size-5` bien; tarjeta `mb-4 lg:max-w-md` con selector de periodo: comprobar que el selector «7/30/90/Todo» usa `SelectorSegmentado` de 3–4 segmentos y no trunca a 320 (mismo riesgo que B-15).
- `components/actividades/streams-chart.tsx`, `mmp-curve-chart.tsx`, `power-duration-curve.tsx`, `zone-bars.tsx`, `zones-aggregate-chart.tsx`: comparten `graficas.module.css` y `use-letra-de-grafica`; falta confirmar leyendas y etiquetas de eje en español con atleta con streams.

---

## Ficheros a tocar

| Hallazgo | Fichero (ruta exacta, `entrenos-atleta/`) |
|---|---|
| B-01, B-05, B-02 | `components/grupo-social/rankings.tsx`, `components/grupo-social/grupo.module.css` (l. 199, 217, 356–390, 666, 704, 784, 812) |
| B-02, B-06 | `components/grupo-social/metas-del-mes.tsx`, `components/grupo-social/metas-del-mes.module.css` (l. 117) |
| B-03 | `components/ui/button.tsx` (l. 95–117), `components/grupo-social/feed.tsx` (l. 124), `components/grupo-social/ajustes-del-grupo.tsx`, `components/actividades/repair-button.tsx` |
| B-04 | `components/grupo-social/boton-de-aplauso.tsx`, `components/grupo-social/boton-de-aplauso.module.css`, `components/grupo-social/comentarios.tsx` |
| B-07 | `components/ui/sheet.module.css`, `components/grupo-social/hojas-del-grupo.tsx`, `components/grupo-social/metas-del-mes.tsx` |
| B-08 | `components/grupo-social/foto-del-tablon.tsx`, `components/grupo-social/grupo.module.css` (l. 208) |
| B-09 | `components/grupo-social/selector-de-vista.tsx`, `components/grupo-social/cabecera.tsx`, `components/coach-chat/coach-chat.module.css`, `components/coach-chat/coach-chat-view.tsx` |
| B-10 | `components/coach-chat/composer.tsx`, `components/coach-chat/coach-chat.module.css` (l. 602, 622), `app/layout.tsx` (viewport) |
| B-11, B-12 | `components/coach-chat/coach-chat.module.css` (l. 263, 270, 468, 570, 710, 886), `components/coach-chat/adjunto-mensaje.tsx` |
| B-13 | `components/coach-chat/adjunto-mensaje.tsx`, `components/ui/lectura-fallida.tsx` |
| B-15, B-18 | `components/actividades/totals-by-discipline.tsx` (l. 94), `components/ui/selector-segmentado.tsx` (l. 56–58, 120, 161), `app/(app)/analitica/page.tsx` |
| B-16 | `components/ui/input.tsx` (l. 26), `components/actividades/zones-aggregate-controls.tsx` (l. 95–122), `components/ui/select.tsx` |
| B-17 | `components/ayuda/ayuda-de-termino.tsx` (l. 26), `components/hoy/cabeza-de-seccion.tsx`, `app/(app)/analitica/page.tsx` |
| B-19 | `app/(app)/analitica/page.tsx` (bloque `notice`/`neverSynced`), `components/ui/empty-state.tsx` |
| B-20 | `components/actividades/pmc-chart.tsx` (l. 152, 245–250, 680, 697), `components/actividades/pmc-y-prevision.tsx` |
| B-21 | `app/(app)/actividades/page.tsx`, `components/actividades/actividades.module.css`, `components/ui/desplazable-horizontal.tsx` (uso) |
| B-22 | `app/(app)/actividades/page.tsx`, `components/actividades/actividades.module.css`, `components/analitica/titulo.tsx`, `components/grupo-social/cabecera.tsx`, `app/globals.css` (token de título) |
| B-23 | `app/(app)/actividades/[id]/page.tsx`, `components/actividades/pantalla.module.css` (l. 66, 123), `components/ui/cifra-clave.tsx` |
| B-25, B-26 | `components/grupo-social/grupo.module.css`, `components/coach-chat/coach-chat.module.css`, `components/analitica/analitica.module.css` (l. 97), `components/actividades/mapa-del-recorrido.module.css` (l. 20, 84), `components/actividades/pantalla.module.css` |
