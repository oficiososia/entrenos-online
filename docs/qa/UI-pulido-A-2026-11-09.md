# UI pulido, grupo A (Hoy, Calendario, Día, sesión por dentro, hojas) — 9-nov-2026

Auditoría visual de solo lectura de `entrenos-atleta` contra el dev `localhost:3000`, con la sesión `atleta-prueba.json` (cuenta de prueba "Carla"; no se tocó `gonzalo.json`). Toda petición no-GET abortada, una sola pestaña, en serie. No se editó código ni se hizo commit ni se gastó OpenAI.

Medido en 390×844 (capturas a 390×2800–3200 por tramos), 320×568 y 768. Radios, alturas y gutters son `getComputedStyle` / `getBoundingClientRect` (px CSS). Las capturas están en `docs/qa/capturas/uiA-*.png`.

Criterio y vocabulario de las propuestas: `docs/marca/GUIA-ESTILO-UI.md` del repo del atleta (ya existe; cinco radios `--radio-pildora/-hoja/-tarjeta/-control(10)/-pequeno(6)`, regla `.concentrica` / `--radio-interior`, `--control-alto` 48, `--control-chip` 40, `--touch` 44, `<DesplazableHorizontal>`, `<CampoDeBusqueda>`). Casi todo lo que sigue es "aplicar esa guía a las pantallas del grupo A".

Límites de la auditoría: no se abrió la pantalla `/coach?me-duele=1` (es del grupo del coach); el botón «Me duele algo» de Hoy abrió en el arnés la misma hoja de feedback que «Añadir cómo fue» (puede ser un efecto de mi clic con la hoja anterior aún cerrándose; no lo doy por defecto). No hay estado vacío de Hoy en la cuenta de prueba (siempre tiene sesión), ni estado de carga capturado: los esqueletos (`hoy-skeleton.tsx`, `loading.tsx`) solo se revisaron por código a nivel de existencia.

---

## Hoy

### A-01 Tres estilos de cabecera de sección en la misma pantalla
Capturas: `uiA-hoy390-0.png`, `uiA-hoy390-1.png`.
- «El tiempo»: frase en minúscula, ~18 px, sin versalitas, a x≈18.
- «ESTA SEMANA», «TU GRUPO», «TU FORMA»: versalitas con `letter-spacing: 0.08em` (`hoy.module.css:225` y `:276`), dentro de la tarjeta.
- «PRÓXIMOS DÍAS»: versalitas pero fuera de tarjeta, a x=16.
El mismo recurso (rótulo de sección) tiene tres jerarquías. En Calendario/Día las versalitas llevan 0.04em (`mes.module.css:60`, `semanas.module.css:287`) y en el Día se ven apretadas (casi 0): «LA SESIÓN, PASO A PASO», «¿CÓMO TE HA IDO?».
Arreglo: un único estilo `rotulo-seccion` (versalitas, un solo tracking, un solo tamaño) en `globals.css`, y «El tiempo» pasa a él. Un tracking para todo el sistema.

### A-02 La tarjeta «El tiempo» tiene radio 10 junto a tarjetas de 26
Captura: `uiA-hoy390-0.png`, `uiA-hoy390-1.png`.
`div` de 358×73 y de 358×183 con `border-radius: 10px` y borde blanco, entre la tarjeta del día (26) y los accesos (26). Dentro, las celdas de día miden 47×131 con radio 6 y hueco de 7 a 13 al borde. Las celdas van en gris frío `#e8e8e8` sobre una paleta crema cálida.
Arreglo: la tarjeta es una `.vidrio` (`--radio-tarjeta`, 26) con `.concentrica`; las celdas llevan `--radio-interior` (con el relleno de 16 sale 9; con relleno 8 sale 17). El gris pasa a un token cálido de superficie.

### A-03 Rejilla de accesos con alturas dispares y huérfano
Capturas: `uiA-hoy390-0.png` (accesos), `uiA-hoy320-0.png`.
- 390: «Tu lesión» 358×73 a todo el ancho; «Me duele algo» y «Mandar al reloj» 175×56; «Dónde entrenar» 175×66 (el subtítulo «Una pista de atletismo» pasa a dos líneas) y solo, con medio ancho vacío.
- 320: 288×66 y tres de 140×83 (títulos en dos líneas, «Me duele / algo»).
Mismos 26 px de radio y mismos iconos, alturas 56/66/73/83.
Arreglo: `grid-auto-rows: 1fr` y subtítulos cortos (una línea), o una columna a 320; la tercera tarjeta ocupa el ancho completo si queda sola (`grid-column: 1 / -1`).

### A-04 Botones del héroe: alturas y cápsulas desiguales, y terciarios sin cuerpo
Capturas: `uiA-hoy390-0.png`, `uiA-hoy768-0.png`.
- «Hecho según el plan» 54 de alto, 18 px/800, píldora oro con sombra.
- «Ver la sesión» 48 de alto, 16 px/700, píldora blanca sobre crema (casi invisible, borde blanco al 85 % sobre fondo crema).
- «Añadir cómo fue» y «Saltar»: 44 de alto, 13 px/700, sin forma; solo «Saltar» lleva icono.
- A 768 los dos botones principales se quedan en ~400 y ~205 px de ancho, cada uno distinto.
Arreglo: secundario `outline size="grande"` de la misma altura que el principal (guía §6); a ≥640 los dos a ancho igual (`flex: 1`) o ancho natural idéntico. Terciarios: los dos con icono o ninguno, mismo tamaño de icono (20).

### A-05 Gutter y alineaciones sueltas
Capturas: `uiA-hoy390-0.png` (final), `uiA-hoy390-1.png`.
Tarjetas en x=16. «El tiempo» en x≈18 y «Sin carrera apuntada · Añadir» en x≈20 (línea suelta al final de la pantalla), con el texto de dentro de las tarjetas a x=35. Tres sangrías distintas para el mismo margen.
Arreglo: todo texto suelto en x=16 (`padding-inline: 0`), o dentro de tarjeta con el relleno de 19.

### A-06 Gráfica semanal: barras de 4 px dentro de botones de 8 px
Captura: `uiA-hoy390-1.png`. Cada columna es un `a` de 42×102 con radio 8; la barra (25 de ancho) lleva radio 4 y hueco de 8. 4 no está en la escala (el mínimo concéntrico es 6, y 4 solo vale para zonas). El hueco de las barras sin sesión («X», «V») deja agujeros sin marca; a 768 las 7 columnas se abren a ~145 px y la gráfica queda mucho más vacía que ancha.
Arreglo: columna `--radio-control` o sin radio y barra `--radio-pequeno` (6); en ≥640 limitar el ancho de la gráfica.

### A-07 «Tu forma»: la tercera columna trae su divisor a la derecha
Captura: `uiA-hoy390-1.png` (la tarjeta de «Tu forma», justo debajo de «Próximos días»; también `uiA-s390-ayuda.png`). Tres columnas CTL/ATL/TSB con `border-right`; la última también lo pinta y queda una raya suelta junto al borde de la tarjeta.
Arreglo: `:last-child { border: 0 }` o `gap` + divisores entre columnas (`border-left` desde la 2.ª).

### A-08 Pastillas de día: radio 16 fuera de escala y diana por debajo de 44 a 320
Capturas: `uiA-hoy320-0.png`, `uiA-hoy390-0.png`. 390: 46×68 con radio 16. 320: 36×68 (por debajo de los 44 del suelo táctil, aunque son 7 en una fila y no caben a 44). Calendario Semana: 47×68, también radio 16 (`tira-de-dias.module.css:36` y `:117`).
Arreglo: o píldora (999) o `--radio-control` (10); no 16. A 320 que la tira sea `<DesplazableHorizontal>` con 44 de diana, o aceptar la fila de 7 y subir la diana con `::after` (guía §3, `--control-chip`).

### A-09 Medida de la semana: segmentado «Tiempo / Distancia / TSS» más estrecho que el cuerpo
Capturas: `uiA-hoy390-1.png`, `uiA-hoy768-0.png`. Cápsula de 320×52 con 3 botones de 103×44 y la pastilla activa en tinta; a 768 la cápsula se estira ~1020 px y la pastilla activa queda a la izquierda con dos botones enormes y lejos. Es el mismo componente que el de Calendario (Semana/Mes, 52 con 44 dentro), así que la coherencia es buena; lo que falla es solo el ancho en ≥640.
Arreglo: `max-width` del segmentado (p. ej. 28rem) o `width: fit-content` en tablet.

---

## Hojas (sheets)

### A-10 La hoja «Cómo te ha ido» tiene cinco radios y dos familias de botón
Captura: `uiA-s390-sheet-comofue.png`. Medido dentro del diálogo (390×688, radio 20 arriba):
- casillas RPE y Dolor 55×44, radio **12** (`escala-de-diez.module.css:43`);
- emoticonos 66×60, radio **14** (`feedback-sheet.module.css:91`);
- textarea 354×72, radio **8** (`feedback-sheet.module.css:140`, `--radius-lg`);
- «Cancelar» 112×50 y «Guardar» 233×50, radio **8**; «Cerrar» de la hoja del reloj, 48, radio 8;
- lista de la hoja del reloj, radio **10**.
Fuera de la escala: 8, 12 y 14. El principal oro es un rectángulo de 8 con 50 de alto, el de Hoy es píldora de 54. Es el caso que la guía §6 prohíbe.
Arreglo: casillas y emoticonos `--radio-control` (10) o `--radio-pequeno` si son tan bajas; textarea `--radio-control`; botones de pie `size="grande"` en píldora los dos (Guardar y Cancelar con la misma altura, 54 o `--control-alto`).

### A-11 Escala 0–10: filas 6 + 5 con huérfano a la izquierda
Capturas: `uiA-s390-sheet-comofue.png`, `uiA-dia-0.png`. Casillas de 55 de ancho en 6 columnas: la fila 2 acaba en «10» y queda un hueco a la derecha, tanto en RPE como en Dolor. Emoticonos de 66×60 en 5 columnas, bloque de altura distinta (60 frente a 44 de las casillas); el rótulo «Toca un número del 0 al 10» solo sale bajo RPE, no bajo Dolor.
Arreglo: filas 6+5 centradas (`justify-content: center`) o 11 casillas en una cinta (`<DesplazableHorizontal>` con flechas) ; misma pista de ayuda en las dos escalas o en ninguna.

### A-12 Títulos de hoja con jerarquías distintas
Capturas: `uiA-s390-sheet-comofue.png`, `uiA-s390-sheet-reloj.png`, `uiA-s390-ayuda.png`. «Carrera» (cómo te ha ido): ~18 px 600 con subtítulo gris pequeño. «Mandar a mi reloj»: ~22 px 600 con descripción. «Tu forma»: ~22 px 700 con descripción mayor. Tres pesos y tamaños para el título de una hoja; en la del reloj los títulos de las opciones («El entreno de hoy») van en peso normal 18 px, y en la de «Tu forma» el cuerpo es 18 px, más grande que el cuerpo de la propia pantalla (16).
(No medí los `font-size` con `getComputedStyle` en las hojas; se ve a ojo en las capturas. Verificar al aplicar.)
Arreglo: un único `Sheet.Titulo` y `Sheet.Descripcion` con tamaño y peso fijos en `sheet.module.css`.

### A-13 Hoja «Mandar a mi reloj»: «Cerrar» queda a ~120 px de la lista
Captura: `uiA-s390-sheet-reloj.png`. La lista termina a y=721 y «Cerrar» (354×48, texto gris sin borde ni forma) está a y=766; con el hueco vacío de ~100 px entre ellos. No casa con «Cancelar» de la hoja de feedback (botón outline de 50). La lista usa radio 10 y filas de 70 con separador, bien; el icono de enviar a la derecha (avioncito) es de 20, el de la izquierda calendario de 20, correcto.
Arreglo: botón de cierre idéntico al secundario del resto de hojas (`outline` `grande`) y espacio entre bloques con la escala de `gap` del sistema.

### A-14 Hoja «?» del glosario: sin cierre visible y en un tono distinto
Captura: `uiA-s390-ayuda.png`. Es una hoja de 390×199 sin botón de cierre; el botón «?» que la abre es un círculo de 20 (borde 1) dentro de una diana de 44, correcto. En el cuerpo, la nota final «CTL, ATL y TSB de tus entrenos…» está en gris pequeño, sin separación respecto al texto principal (distinto margen que el resto de hojas).
Arreglo: mismo pie que el resto de hojas (cierre estándar o ninguno en todas) y mismo ritmo vertical.

---

## Calendario

### A-15 Dos gutters en la misma pantalla (12 y 16)
Capturas: `uiA-cal-semana-0.png`, `uiA-cal-mes-0.png`, `uiA-cal320-0.png`. Cabecera («Tu semana», flechas) y segmentado a x=16, pero la cápsula del segmentado (nav de 366×52), la tira de días, la lista de la semana (`ol.vidrio` 366×1292) y la tarjeta del mes miden 366 y empiezan en x=12. En Hoy todo está en x=16 / 358. El comentario de `calendario.module.css:25-40` justifica el 12 por una línea base de píxel exacto («12px 12px 8px»), pero hoy el título y el contenido ya no se alinean (4 px de desfase).
Arreglo: `<Page>` manda el relleno (16 a móvil) en todo; la línea base se actualiza. Un solo gutter en toda la app.

### A-16 Mes: la rejilla recorta la última fila y las filas no miden igual
Captura: `uiA-cal-mes-0.png`. Tarjeta de 366×422 radio 26 con `overflow: hidden`; la celda «30» (fila 6) sale con la esquina inferior izquierda recortada por el radio y el texto «+» pegado al borde. Filas de 61 px en las dos primeras y 66 en las siguientes (las que llevan puntos de varias disciplinas más «+»), así que la rejilla "respira" de forma irregular.
Arreglo: `grid-auto-rows` fija (66) y relleno inferior = `--radio-tarjeta` − ~10 para la última fila, o `.concentrica` con el radio interior en las celdas de las esquinas.

### A-17 Semana: texto truncado con «…» aunque hay sitio para partir
Captura: `uiA-cal-semana-0.png`. «Ciclismo · RODILLO ·…» (jueves 12): el título se corta con elipsis al lado de la etiqueta «No realizado» (108×24, píldora) mientras la fila de debajo («1:40») tiene todo el ancho libre.
Arreglo: partir línea con `text-wrap: balance` y que la etiqueta pase debajo del título cuando no cabe (guía §6, «no se corta nada que lleve datos»).

### A-18 «Enviar al reloj los…» es un rectángulo de 8 suelto en tarjeta de píldoras
Captura: `uiA-cal-semana-1.png`. Botón de 208×44 con radio 8 y la etiqueta cortada («los…»), cuando los demás botones del sistema son píldoras o `--radio-control` (10). Radio 8 (`--radius-lg`) no existe en la escala nueva.
Arreglo: `outline` `size="grande"` (píldora) o `--radio-control` (10) y texto en dos líneas si hace falta.

### A-19 Semana: tira de días y segmentado con radios y alturas distintos
Capturas: `uiA-cal-semana-0.png`, `uiA-cal320-0.png`. Segmentado 52 (pastilla 44) en píldora; tira de días de 68 con radio 16 (A-08); flechas de periodo 44 en círculo. Tres formas distintas de "elegir periodo" en 160 px de alto.
Arreglo: cápsula y días en la misma familia: días en `--control-chip` (40) con píldora, o segmentado con la altura del campo estándar (`--control-alto`).

---

## Día (acordeón) y sesión por dentro

### A-20 El «Fuerza» se despliega en vacío
Captura: `uiA-d390-sesion-dentro.png`. Pulsar «Ver la sesión» en «Fuerza» (45 min, sin pasos) cambia el texto a «Plegar la sesión» y no aparece nada. No hay estado vacío ni mensaje.
Arreglo: o se oculta el acordeón cuando no hay pasos, o se muestra «Sin pasos detallados en este entreno».

### A-21 Perfil de la sesión: barras con alturas y huecos arbitrarios
Capturas: `uiA-dia-1.png`. Ciclismo · Series: bloques de 80 px de alto en verde/amarillo/naranja saturados (distintos de los colores de disciplina de la app), con radio 6 en cada bloque y marcas grises de 2 px entre ellos. Natación 3700 m: una sola barra gris azulada de ~22 px de alto con ~60 px de aire por encima. Mismo componente, dos alturas (80 / 22) y tonos que no son de la paleta Amanecer. «Ciclismo · Series» muestra «4 m» de distancia (dato dudoso, no de diseño).
Arreglo: una altura única de perfil (p. ej. 48) con el hueco inferior fijo; colores de zona desde un token de zona; radio de bloque `--radio-pequeno` en los extremos y 2 en los internos.

### A-22 Pie de acciones del día: un outline rectangular junto a un enlace subrayado
Captura: `uiA-dia-1.png` (primera fila bajo «Hecho según el plan»). «Saltar» es un botón outline de ~44 alto, borde crema y radio 8; «Enviar al reloj» es un enlace de texto subrayado con icono. Dos estilos de acción en la misma fila con alturas distintas.
Arreglo: los dos `outline` `grande` en una fila de dos columnas o los dos terciarios (sin borde y sin subrayado).

### A-23 El «Guardar» del Día es oro rectangular pequeño; el placeholder se corta
Capturas: `uiA-dia-0.png`, `uiA-d390-sesion-dentro.png`. «Guardar» 80×42 aprox., radio 8, a la derecha, bajo «Hecho según el plan» (píldora oro de 54 a todo el ancho). El placeholder de la nota se corta («…si tuviste que cambiar / algo…» con la última línea medio visible) porque el textarea mide 72 con 3 líneas de placeholder a 320–390. En la hoja de 390 cabe porque es más ancha.
Arreglo: textarea con `min-height` de 3 líneas o placeholder más corto; «Guardar» en píldora `grande`.

### A-24 Sombras de las tarjetas del Día
Capturas: `uiA-dia-0.png`, `uiA-dia-1.png`. La tarjeta héroe lleva la sombra de vidrio completa y las de «Fuerza / Ciclismo / Natación» una más débil; en las tarjetas con barra de perfil la sombra se lee más gruesa que en las otras.
Arreglo: solo `--sombra-vidrio` en reposo en todas las tarjetas (guía §6).

---

## 768 (vistazo)

### A-25 Hoy en tablet: bloques a ancho de línea completa
Captura: `uiA-hoy768-0.png`, `-1`, `-2`. Los accesos pasan a tres columnas iguales (bien), pero «El tiempo» y la medida de la semana se estiran a 1080 px con gráficas y texto muy separados (A-06, A-09). Los botones del héroe quedan desiguales (A-04).
Arreglo: tope de ancho de contenido para tarjetas de datos o dos columnas (la tarjeta del día a la izquierda y la semana a la derecha) a partir de 768.

---

## Ficheros a tocar

Rutas relativas a `C:\Users\migue\Desktop\entrenos-atleta`. Los números de línea son del estado actual del árbol (hay cambios sin commit de otro agente en `globals.css` y `components/meteo/`).

| Hallazgo | Ficheros |
|---|---|
| A-01 rótulos de sección | `app/globals.css` (nueva clase rótulo), `components/hoy/hoy.module.css:225,276`, `components/hoy/cabeza-de-seccion.tsx`, `components/calendario/mes.module.css:60`, `components/calendario/semanas.module.css:287`, `components/agenda/acordeon-del-dia.tsx` |
| A-02 «El tiempo» en radio 10 | `components/hoy/hoy.module.css` (la tarjeta del tiempo, ~línea 829 y las celdas ~939; confirmar el selector), `components/meteo/vista-del-tiempo.module.css`, `components/meteo/tira-de-horas.tsx` |
| A-03 accesos de Hoy | `components/hoy/accesos.tsx`, `components/hoy/hoy.module.css`, `components/hoy/hoy-screen.tsx` (textos de «Dónde entrenar», `components/hoy/banner-donde-entrenar.tsx`) |
| A-04 botones del héroe | `components/hoy/hoy-screen.tsx`, `components/hoy/hoy.module.css`, `components/ui/button.tsx`, `components/agenda/assignment-action-form.tsx` |
| A-05 gutter de textos sueltos | `components/hoy/hoy.module.css`, `components/hoy/hoy-screen.tsx` (línea «Sin carrera apuntada»), `components/hoy/cabeza-de-seccion.tsx` |
| A-06 / A-09 semana en Hoy | `components/hoy/panel-semana.tsx`, `components/hoy/anillo-de-la-semana.tsx`, `components/hoy/hoy.module.css`, `components/ui/selector-segmentado.tsx` |
| A-07 «Tu forma» | `components/hoy/perfil-de-zonas-vista.tsx` o el panel de CTL/ATL/TSB en `components/hoy/panel.tsx`, `components/hoy/hoy.module.css` |
| A-08 / A-19 pastillas de día | `components/calendario/tira-de-dias.module.css:36,117`, `components/calendario/tira-de-dias.tsx`, `components/hoy/cabecera-de-hoy.tsx`, `components/hoy/hoy.module.css` |
| A-10 radios de la hoja de feedback | `components/hoy/feedback-sheet.module.css:91,140,173,190,205`, `components/ui/escala-de-diez.module.css:43`, `components/hoy/feedback-sheet.tsx` |
| A-11 escala 0–10 | `components/ui/escala-de-diez.tsx`, `components/ui/escala-de-diez.module.css`, `components/hoy/feedback-sheet.tsx`, `components/hoy/icono-de-sensacion.tsx` |
| A-12 / A-13 / A-14 hojas | `components/ui/sheet.tsx`, `components/ui/sheet.module.css`, `components/hoy/mandar-a-mi-reloj-hoy.tsx`, `components/ayuda/ayuda-de-termino.tsx` |
| A-15 gutter de Calendario | `components/calendario/calendario.module.css` (bloque `@media (max-width: 639.98px)` y comentario de 25–40), `components/calendario/semanas.module.css`, `components/calendario/mes.module.css`, `components/layout/layouts.module.css:69,79` |
| A-16 rejilla del mes | `components/calendario/mes.module.css:50`, `components/calendario/mes.tsx` |
| A-17 truncado en semana | `components/calendario/semanas.module.css`, `components/calendario/vista-semana.tsx`, `components/calendario/calendario.module.css:224,246` (`padding: 0 18px`, radio 8) |
| A-18 «Enviar al reloj los…» | `components/calendario/vista-semana.tsx`, `components/calendario/calendario.module.css:222,244`, `components/hoy/mandar-a-mi-reloj.ts` |
| A-20 / A-21 perfil y acordeón vacío | `components/agenda/acordeon-del-dia.tsx`, `components/entreno-por-bloques.tsx`, `components/entreno-por-bloques.module.css:99`, `components/strength-list.tsx` |
| A-22 / A-23 acciones y Guardar del Día | `components/agenda/acordeon-del-dia.tsx`, `components/agenda/estado-de-la-sesion.tsx`, `components/agenda/estado-de-la-sesion.module.css`, `components/agenda/assignment-action-form.tsx`, `components/agenda/sin-datos-del-reloj.tsx`, `components/hoy/feedback-sheet.module.css:140` (placeholder) |
| A-24 sombras | `app/globals.css` (`--sombra-vidrio`), `components/assignment-card.module.css`, `components/assignment-card.tsx` |
| A-25 tablet | `components/layout/layouts.module.css`, `components/hoy/hoy.module.css`, `components/hoy/hoy-screen.tsx` |

## Capturas

`uiA-hoy390-0/1.png`, `uiA-hoy320-0/1/2.png`, `uiA-hoy768-0/1/2.png`, `uiA-s390-sheet-comofue/reloj/meduele.png`, `uiA-s390-ayuda.png`, `uiA-s390-hoy-top.png`, `uiA-cal-semana-0/1.png`, `uiA-cal-mes-0/1.png`, `uiA-cal320-0/1.png`, `uiA-dia-0/1/2.png`, `uiA-d390-sesion-dentro.png`. Algunos tramos finales (`uiA-hoy320-3`, `uiA-cal320-2/3`, `uiA-hoy768-2`) son solo fondo vacío del tramo de scroll.
