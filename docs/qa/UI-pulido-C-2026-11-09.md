# UI pulido, grupo C: Ajustes y subpantallas + pantallas públicas (9-nov-2026)

Auditoría visual, solo lectura, de la app del atleta Nexo (`C:\Users\migue\Desktop\entrenos-atleta`) contra el dev en `localhost:3000`.
Sesión `tests/.auth/atleta-prueba.json` (válida; no se tocó `gonzalo.json`). Toda petición no-GET abortada (nada se guardó, borró ni envió). Una sola pestaña, en serie.
Anchos: 390x844 y 320x568 en las 20 pantallas, y 768x1024 en todas (sin desbordes horizontales de página en ninguno de los tres anchos; los hallazgos a 768 se anotan donde cuentan).
Criterio: `docs/marca/GUIA-ESTILO-UI.md` (ya existe en el repo del atleta: 5 radios con nombre, regla concéntrica, `--control-alto` 48, `--control-chip` 40, `<CampoDeBusqueda>`, `<DesplazableHorizontal>`, iconos 16/20/24).
Las pruebas de "Ver el tutorial", el formulario de objetivo, la hoja de «Qué compartes» y las pestañas se hicieron abriendo, nunca confirmando.

Capturas en `docs/qa/capturas/`: `uiC-<pantalla>-m.png` (390, a página completa con el scroll interno cosido; las de las pantallas públicas son de 844 de alto), `-s` (320), `-t` (768) y `uiC-i-*` (estados abiertos).

## Resumen

**32 hallazgos** (C-01 a C-32; C-33 es una nota de causa raíz): 9 altos, 13 medios, 10 bajos. Los IDs C-03 y C-05 se repiten en las secciones transversales a propósito (son la misma causa).

La causa raíz más repetida: **`<Button>` base lleva `rounded-lg` (8 px) y 44/48 de alto** (`components/ui/button.tsx` líneas 100-102, `baseClasses` y `formaDe`), y `<Input>`/`<Select>` llevan `rounded-md` (6 px) (`components/ui/input.tsx` línea 26). Ni el 8 ni el 6 están en la escala de la guía (999 / 20 / 26 / 10 / 6 `pequeno`). Resultado: en la misma pantalla conviven píldoras de 54 (principal), rectángulos de 8 (secundarios, «Buscar», «Cargar más», «Añadir mi ubicación», «Salir», «Ver pasos») y campos de 6. Medido en 12 de las 20 pantallas.

Los 5 más visibles:
1. C-01: rankings de Grupo cortados por el borde (segunda tarjeta, 82 px visibles) sin flecha ni degradado.
2. C-02: «Dónde entrenar»: campo 48 + «Buscar» 44 de oro rectangular r8 (nota en 320: placeholder cortado).
3. C-03: tres formas de CTA en oro (píldora 54, rectángulo r8 44, píldora 44) y secundarios en r8 junto a píldoras de 54 (`Salir` 48 vs `Reintentar` 54).
4. C-04: dos familias de chips (rectángulos r8 de 44 en días/material/prioridad; píldoras en pestañas y filtros) y siete días partidos 4+3 con hueco.
5. C-05: campos r6 pegados a botones píldora en el mismo formulario (login, recuperar, alta, borrar cuenta, mejora).

---

## Mapa de radios y alturas medidos (390x844)

| Elemento | Medido | Escala guía | Dónde |
|---|---|---|---|
| Principal oro | 54 de alto, r999 | `grande`: bien | Entrar, Seguir, Guardar, Añadir objetivo, Enviar, Crear mi cuenta |
| Secundario `outline` `lg` | 48 de alto, r8 | debería ser `grande` 54 r999 | Salir (sin-vincular) |
| «Buscar» oro (Dónde entrenar) | 81x44, r8 | no cuadra | al-aire-libre |
| «Buscar cerca de mí» oro | ancho completo, r8 | no cuadra | buscador-instalaciones |
| «Buscar rutas desde aquí» | 358x44, r8, gris | no cuadra | buscador-rutas |
| «Cargar más» | 111x44, r8 | no cuadra | Grupo, feed |
| «Añadir mi ubicación» | 191x44, r8 | no cuadra | Tiempo |
| «Ver pasos», «Ya la tengo» | 93x44 / 96x44, r8 | no cuadra | Integraciones |
| «Activar avisos» | 172x48, r8 | no cuadra | Ajustes |
| «Borrar mi cuenta» | 324x48, r8 | no cuadra | Borrar cuenta |
| «Ahora no» / «Guardar» (hoja) | 173x44, r8 | no cuadra | Grupo, qué compartes |
| Campos de texto, select, textarea | 48 (textarea 136), r6 | `--radio-control` 10 o `--radio-interior` | todos |
| Chips de día/material/prioridad | 44, r8 | píldora 40 (`--control-chip`) | Disponibilidad, Objetivos |
| Pestañas Natación/Ciclismo, Fallo/Idea, Gimnasios | 44 (40 en filtros), r999 | bien | |
| `.parte` («Tu parte») | r18 | tarjeta 26 − 16 − 1 = 9 | metas-del-mes.module.css:117 |
| Hoja `.foco` del tutorial | r14 | fuera de escala | bienvenida/tutorial.module.css:51 |
| Z1-Z8 | r4 | dato, permitido | |

---

## Ajustes (`/ajustes`)

Capturas: `uiC-ajustes-m.png`, `uiC-ajustes-s.png`, `uiC-ajustes-t.png`.

**C-06 (medio). El chip ámbar «Falta…» salta de sitio según el texto.**
En «Zonas y umbrales» el chip «Falta pulso de umbral» cae debajo del título (fila de 90 px), en «Objetivos» («Falta tu carrera») queda a la derecha del título (fila de 65), y en «Disponibilidad» no hay. A 320 las dos tarjetas se ven distintas. El código lo dice (`lista-de-ajustes.tsx` línea 115: `flex-wrap justify-between`): depende del ancho del chip.
Arreglo: decidir un sitio único. Propuesta: el chip siempre en la línea del detalle (debajo del título, al principio), nunca a la derecha, para que el chevron y el título no cambien de alineación entre filas.

**C-07 (bajo). Iconos de fila a 18 px.** `lista-de-ajustes.tsx` línea 113 usa `size-[18px]` y el chevron `size-4` (16). La guía permite 16/20/24, nunca 18. Arreglo: icono de fila 20, chevron 16 (o 20 si se quiere el mismo trazo que el icono; hoy son 18 y 16 con el mismo color).

**C-08 (medio). «Activar avisos»**: 172x48, r8, rectángulo gris deshabilitado dentro de una tarjeta de vidrio (r26) cuyo resto de botones son píldoras. Además la tarjeta «Avisos de entrenos y mensajes» no lleva icono ni la fila de 52 px de las demás (título suelto a 16 de relleno, no a 63 del texto de las filas): rompe la columna de iconos. Arreglo: botón en `grande` (píldora) o `outline` con el radio de la guía; y convertir el bloque en una `FilaDeAjustes` con icono de campana o dejarlo como tarjeta de acción con su propio estilo.

**C-09 (bajo). «Descargar mis datos» y «Cerrar sesión» sin chevron**, «Borrar mi cuenta» con chevron: correcto como patrón (acción vs. navegación), pero «Descargar mis datos» es la única fila de acción que parece de navegación (icono 18, mismo peso, sin pista de que descarga). Arreglo: icono de descarga a la derecha en lugar de nada (mismo hueco del chevron). La fila «Descargar app» no salió en el navegador de pruebas (no instalable): no verificada.

Ficheros: ver tabla.

## Disponibilidad (`/ajustes/disponibilidad`)

Capturas: `uiC-disponibilidad-m.png` (2069 px de largo), `-s`, `-t`.

**C-10 (alto). Los siete días del atleta se parten 4 + 3 con hueco.** Cada bloque (días, gimnasio, piscina) pone L M X J / V S D con la última casilla de la segunda fila vacía: hay tres rejillas iguales en la pantalla. Chips de 75x44 a 390 y 58x44 a 320.
Arreglo: una sola fila de siete en ≥360 (7 x 40 + 6 x 4 = 304, cabe en los 324 útiles; diana de 44 con `::after`), y a 320 la rejilla de 4+3 pero con las dos filas centradas, o `DesplazableHorizontal`. Un componente `SelectorDeDias` compartido por los tres bloques.

**C-11 (alto). Dos familias de chips de elección en la misma app.** Disponibilidad (días, material, vaso), Objetivos (A/B/C prioridad) y la «Sí hago fuerza»: rectángulos r8 de 44 con borde ink. Zonas (Natación/Ciclismo/Carrera), Mejora (Fallo/Idea) y Dónde entrenar (Gimnasios/Piscinas/Pistas, 40): píldora r999. La guía (§1, §3) dice: chips = píldora de 40 (`--control-chip`), diana 44.
Arreglo: pasar los chips r8 a `--radio-pildora` y 40 de alto con la diana en `::after`. Ver `casilla.tsx` (`forma="cuadrada"` hoy es `h-11 w-full`).

**C-05 (alto, transversal). Campos de 96x48 con r6** (horas, peso, semana floja/dura) frente a los botones píldora de 54 del «Guardar». Dentro de una tarjeta de vidrio (r26, relleno 16 + borde 1) la regla da 26 − 17 = 9, no 6. Ver C-05 en «Transversales».

**C-12 (bajo). Icono de color solo en algunas tarjetas.** «Piscina» (azul) y «Material» (naranja) llevan el icono tintado; «Qué días», «Cuántas horas», «Gimnasio», «Tu peso» van en gris. No es un error de alineación (el texto arranca a 63 en las seis; medido), sino de sistema: o todos tintados por disciplina o todos grises.

## Zonas y umbrales (`/zonas`)

Capturas: `uiC-zonas-m.png`, `uiC-i-zonas-ciclismo-s.png`, `uiC-i-zonas-carrera-s.png`.

**C-13 (medio). Jerarquía de títulos de sección distinta entre pantallas hermanas.** «Tus zonas» y «Tus umbrales» son h2 de 16/800; «La ruta» (Dónde entrenar) es h2 de 20/800. Los eyebrows uppercase (12/800, `-0.18px`, color `#3a4250`) son idénticos en Ajustes, Mejora, Grupo e Integraciones, pero en Zonas «LOS FIJA TU ENTRENADOR» y «TU PULSO» van a otro tamaño y con más tracking (no medido; a ojo en las capturas).
Arreglo: un único `TituloDeSeccion` (16/800) y un único `Eyebrow` (12/800). El `.seccion` de `ajustes.module.css` ya existe: usarlo.

**C-14 (bajo). Un «Guardar» con icono y otro sin él.** Zonas: «Guardar» con disquete 16; Disponibilidad: «Guardar» sin icono. Mejora «Enviar» con avión 16; el resto de principales (Entrar, Seguir, Añadir objetivo, Crear mi cuenta) sin icono, y «Reintentar» del error con `RotateCcw` 16. Dos reglas posibles; propuesta: el principal en píldora no lleva icono (la guía los fija en 20 en botones y no hay ninguno de 20 aquí). Los de 16 son los que infringen la guía.

Sin problemas de desplazamiento: la tabla de zonas cabe a 320 (Ciclismo, Carrera y Natación; sin scroll lateral), aunque «Aeróbico extensivo» parte en dos líneas.

## Objetivos y alta de carrera (`/objetivos`)

Capturas: `uiC-objetivos-m.png`, `uiC-i-objetivos-form-m.png`.

**C-15 (medio). Estado vacío sin pantalla.** «Ninguna carrera apuntada.» es una tarjeta de 26 con una sola línea (altura 60) y debajo la píldora «Añadir objetivo», y 600 px de nada. La pantalla no lleva descripción bajo el título (Disponibilidad, Zonas e Integraciones sí). Arreglo: descripción de una línea y, en vacío, la tarjeta pasa a ser el estado vacío (texto + icono) con la píldora dentro.

**C-16 (medio). Formulario abierto: fecha nativa y prioridad en chips r8** que parten en 3 filas a 390 («C Test / preparación» queda cortado por el borde de la tarjeta en la captura). Mismo remedio que C-11. La fecha nativa (`dd/mm/aaaa` + calendario) tiene 48 y r6: comparte C-05.

## Tu grupo (`/grupo`)

Capturas: `uiC-grupo-m.png` (5791 px), `-s`, `uiC-i-grupo-ajustes-m.png`, `uiC-i-grupo-ajustes-s.png`, `uiC-i-grupo-entrenador-m.png`.

**C-01 (alto). Rankings de la semana: carrusel cortado sin pista.** `grupo.module.css` línea 349 (`.carrusel`): rejilla de columnas de `min(80%, 280px)`, `overflow-x: auto`, scrollbar oculto, `scroll-snap-type: x mandatory`. Medido: `scrollWidth` 1480 con `clientWidth` 390 (a 320: 1232 / 320). La segunda tarjeta, «Racha», asoma entre x 308 y 390 (82 px) cortada, y no hay flecha ni degradado. En ≥640 con ratón fino pasa a rejilla, pero en iPad táctil sigue siendo carrusel (a 768 las cuatro caben, así que ahí no se nota).
Arreglo: sustituir el `<ul class="carrusel">` de `components/grupo-social/rankings.tsx` por `<DesplazableHorizontal etiqueta="Rankings" anteriores="Ver rankings anteriores" siguientes="Ver más rankings" clasePista={styles.rankingsPista}>`. La guía ya lo lista como pendiente de la fase 2.

**C-17 (medio). «Cargar más» es un rectángulo r8 de 44** entre píldoras de reacción (r999) y los chips «En marcha». Arreglo: `outline` en píldora (`--radio-pildora`), 44 de alto.

**C-18 (medio). Hoja «Qué compartes con…»:** interruptores en verde `--color-success` (verde de sistema) en una app de ink y latón; pareja «Ahora no» / «Guardar» en rectángulos r8 de 44 (de ahí el tercer tipo de oro: ver C-03). Arreglo: carril `on` en tinta (`--color-fg`) o latón; botones de la hoja en `grande`/`outline` en píldora.

**C-19 (bajo). Radios sueltos:** `.parte` («Tu parte»: 358-… r18, relleno 10/14) en `metas-del-mes.module.css:117`: 26 − 16 − 1 = 9. `.dep`/`.verMeses` foco con `border-radius: 12` (línea 249, fuera de escala). Las tarjetas de insignia miden r18 (probable 26 − 8 concéntrico: verificar y, si lo es, dejarlas con `.concentrica`).

**C-20 (bajo). Rejilla de insignias de alturas irregulares:** 182, 197, 198, 214 en la misma fila (por títulos de 1 a 3 líneas). El icono queda a distinta altura. Arreglo: `grid-auto-rows: 1fr` y título en 2 líneas con `-webkit-line-clamp` 3.

**C-21 (bajo, copy). «0 de 1 bricks»**: el plural no cuadra (sale «Tu primer brick, 0 de 1 bricks»).

## Dónde entrenar (`/donde-entrenar`)

Capturas: `uiC-dondeentrenar-m.png`, `uiC-dondeentrenar-s.png`, `uiC-i-dondeentrenar-interior-m.png`.

**C-02 (alto). Campo + botón sin casar, con placeholder cortado a 320.** `al-aire-libre.tsx` líneas 84-97: `<Input>` (48, r6) y `<Button variant="oro">` (44, r8, con sombra de oro) en `flex gap-2`; arriba alineados, el botón queda 4 px más bajo. A 320 el campo mide 165 y el placeholder «Ej.: 6x1000 en llano» se corta («…llan»). La guía manda a esta pareja a `<CampoDeBusqueda textoBoton="Buscar">`, que ya existe y está sin usar aquí.
Arreglo: `<CampoDeBusqueda forma="interior" textoBoton="Buscar" placeholder="Ej.: 6x1000" ...>`; el texto largo del ejemplo, en el `<label>` o en una línea de ayuda (`Tu sesión de hoy`).

**C-22 (alto). «Buscar cerca de mí» (Interior) y «Buscar rutas desde aquí» (Aire libre) son oro/gris r8.** El primero es una barra de oro de ancho completo con icono y r8; el segundo, una barra gris con icono r8. Junto a las píldoras de oro de otras pantallas, son botones de otra marca. Arreglo: `<Button variant="oro" size="grande">` el primero; `variant="outline" size="grande"` el segundo.

**C-23 (bajo). «La ruta» (20/800) vs. h2 de las demás (16/800), sin descripción bajo el título, y los chips de Interior parten en 2 filas con «Pistas» huérfano.** 3 chips de 40 → caben en una fila a 390 si se reduce el icono/relleno, o `DesplazableHorizontal`.

## Tus sitios para el tiempo (`/ajustes/tiempo`)

Capturas: `uiC-tiempo-m.png`, `-s`, `uiC-i-tiempo-gestor-m.png`.

El campo de búsqueda **ya es la cápsula nueva** (306x38 dentro de 48, botón 38 redondo, halo en foco): bien, concéntrico. Lo de «Añadir un municipio» está resuelto aquí.

**C-24 (medio). «Añadir mi ubicación» (191x44, r8, blanco)** debajo de la cápsula (r999, 48): dos formas en dos líneas. Y las filas del sitio: botones de estrella y de quitar a 44x44 con `r6`, dentro de una fila r26. Arreglo: botón `outline` píldora de 40 (`--control-chip`); botones de la fila a `--radio-interior`.

**C-25 (bajo). El título parte en 2 líneas** («Tus sitios / para el tiempo») a 390 y deja la descripción en blanco; el contador «1 de 5» (gris pequeño, sin peso) queda suelto. Arreglo: título «Mis sitios» o descripción de una línea; contador como `Badge`.

## Integraciones / reloj (`/integraciones`)

Capturas: `uiC-integraciones-m.png`, `-s`, `uiC-i-integraciones-paso2-m.png`.

**C-26 (medio). Indicador de pasos: cuatro círculos de 44 sin etiqueta**, el activo en ink y los otros tres en crema sobre cielo crema (contraste muy bajo, casi invisibles a 320). No dicen qué paso es cada uno. Arreglo: píldora de progreso («Paso 1 de 4») o círculos con borde y la etiqueta del paso; contraste de 3:1 como mínimo.

**C-27 (medio). «Ver pasos» y «Ya la tengo» en r8 de 44** junto a una píldora de oro de 54 en la misma tarjeta («Crear mi cuenta»). «Ya la tengo» es un enlace de texto sin forma (diana de 96x44): se lee como texto suelto. Arreglo: `Ver pasos` `outline` píldora 40; «Ya la tengo» con subrayado de enlace.

## Descargar app, avisos, datos, borrar cuenta, tutorial

**C-28 (alto). Borrar cuenta (`uiC-borrar-m.png`, `uiC-i-borrar-escrito` no capturada).** Dentro de la misma tarjeta: campo 324x48 r6 y botón «Borrar mi cuenta» 324x48 r8. La guía: "campo y botón comparten familia"; aquí ni el radio ni la altura de la acción de mayor riesgo casan con la píldora de 54 de los demás principales. Deshabilitado, el botón es gris sobre una tarjeta casi gris: no transmite peligro. Arreglo: píldora `grande` en el token de peligro, deshabilitada con el contorno visible, y el campo a `--radio-interior`. El enlace «Descargar mis datos antes» (subrayado 16/600) está bien, pero a 4 px del relleno.

**C-29 (bajo). Tutorial (`uiC-i-tutorial-m.png`, `uiC-i-tutorial-s.png`).** Hoja de 1 de 10 con barra de progreso, «Saltar» (texto 52x44, sin forma) y «Siguiente →» (122x44, píldora, flecha 16): es el único oro de 44 con píldora; el resto de principales son 54. El `.foco` (recuadro de resalte) usa r14 (`tutorial.module.css:51`), fuera de escala. Arreglo: «Siguiente» en `grande` con anchura propia (`sm:w-auto`) o aceptar 44 como `--control-chip` para acciones en hoja y usarlo también para «Guardar»/«Ahora no» de la hoja del grupo (C-18).

## Mandar una mejora (`/ajustes/mejora`) y la lista de enviadas

Capturas: `uiC-mejora-m.png`, `uiC-i-mejora-idea-m.png`.

**C-30 (medio). Selector Fallo/Idea sin borde**: contenedor blanco sobre tarjeta blanca (bordes casi invisibles: el contenedor se reconoce solo por la píldora oscura). Textarea r6 (136), select r6 (48), «Enviar» píldora 54 con avión 16 (ver C-14). «0/1000» en gris muy claro bajo el textarea. La lista «Las que has mandado» estaba vacía en la sesión de prueba («Aún no has mandado ninguna.»): **la lista con datos no se pudo ver**; por código (`mis-mejoras.tsx`) son filas `px-4 py-3` con fecha, `Badge` y texto en `CLASE_LISTA`; no hay nada que objetar sin verla, pero el `truncate` de la pantalla (`min-w-0 truncate`) puede cortar el nombre de pantalla sin tooltip.
Arreglo: contenedor del selector con el borde `--color-border-subtle` o fondo `--color-surface-2`.

## Pantallas públicas

Capturas: `uiC-login-m.png`, `uiC-recuperar-m.png`, `uiC-alta-m.png`, `uiC-altacod-m.png`, `uiC-ponerpass-m.png`, `uiC-sinvincular-m.png`, `uiC-cuentaborrada-m.png`, `uiC-n404-m.png`, `uiC-privacidad-m.png` (11 215 px a 390, 13 671 a 320), `uiC-terminos-m.png` y sus `-s`/`-t`. La pantalla de error global (`app/global-error.tsx`) y `(app)/error.tsx` no se pudieron provocar sin romper la app: leídas en código (comparten `MarcoDeEntrada`; «Reintentar» con `RotateCcw` 16, `variant="oro" size="lg"`).

**C-03 (alto). Tres formas de principal en oro y secundarios sin hermana.** En sin-vincular, «Reintentar» (`EnlaceDeEntrada`, 316x54, r999) está sobre «Salir» (`<Button variant="outline" size="lg">`, 316x48, r8): distintas en alto, radio y peso (`app/sin-vincular/page.tsx` línea 26). La misma pareja existe en el error global, pero ahí usa `EnlaceDeEntrada variante="outline"` (píldora): bien. Es el único sitio público con la otra forma.
Arreglo: `<Button variant="outline" size="grande">` (la guía §6 lo pide para el secundario de al lado).

**C-31 (medio). El marco de entrada centra en vertical y el logo y el título saltan de pantalla en pantalla.** Posición del logo Nexo: medida en login (y 211) y sin-vincular (y 246); el resto, a ojo sobre las capturas (alta ~190, cuenta-borrada ~205, 404 ~211, enlace caducado ~197). Al pasar de «Inicia sesión» a «He olvidado mi contraseña» o de «Alta» a «Este enlace no vale» todo el bloque se mueve hasta 55 px. Con la tarjeta anclada arriba (padding superior fijo) no se mueve el logo. Arreglo: `marco-de-entrada.module.css` (línea 10-24: `flex: 1` con contenido centrado) con `justify-content: flex-start` y un `padding-top` fijo (p. ej. `clamp(96px, 22svh, 180px)`); el sol (`cielo.module.css .sol`) se sale por la derecha de forma intencionada (clip por el cielo).

**C-05 (alto, ver abajo). Campos r6 con botón píldora de 54 en login, recuperar, alta.** Medido: campo 316x48 r6 y botón 316x54 r999, a 20 px de distancia, dentro de una tarjeta r26. El borde del campo es de 1 px y casi invisible sobre el vidrio.

**C-32 (alto). `/privacidad` y `/terminos` están fuera del sistema:** página blanca de texto (sin cielo, sin logo, sin «‹ volver», sin tarjeta), `<Prose>` a 16 px con interlineado largo, subtítulos en negrita, bloques con barra izquierda gris de 4 px (r4) y listas sin jerarquía. A 390 la política mide 11 215 px sin índice ni enlaces a sus apartados; a 320, 13 671. Para una pantalla que el atleta debe poder consultar (RGPD arts. 15-20) es la menos cuidada de la app. Arreglo: marco de la app (`Cielo alto="corto"` + título grande + volver), contenido en una tarjeta `vidrio` con texto a `--fs-4` y un índice plegable de apartados; barra izquierda en `--color-border`.

## Transversales (resumen para el arreglo)

**C-05 (alto). Campos r6.** `<Input>`, `<Select>`, textarea y la fecha nativa miden r6 en todas las pantallas (login, recuperar, alta, poner-contraseña, disponibilidad, zonas, objetivos, borrar, mejora, dónde entrenar). La guía: control suelto = `--radio-control` (10); dentro de una tarjeta `.concentrica` = `--radio-interior`. La app tiene dos de las tres ya definidas y ninguna en uso aquí.
Arreglo único: en `input.tsx` y `select.tsx` quitar `rounded-md` y poner `rounded-[var(--radio-interior,var(--radio-control))]`; en las tarjetas de vidrio que contienen campos, la clase `.concentrica` con `--relleno: 16px`.

**C-03 (alto) / C-33 (nota). Botón base 8 px.** `button.tsx` `baseClasses`/`formaDe`: `rounded-lg` (8) para `sm`, `md` y `lg`. Un solo cambio, a `--radio-control` en estos tamaños (y píldora en los que van sueltos en medio de una tarjeta), arregla C-08, C-17, C-22, C-24, C-27, C-28, C-18 a la vez. La guía ya define el nivel; no está aplicado a `Button`.

**Fuera de alcance / no verificado:** la hoja de «Descargar app» (fila oculta fuera de una PWA instalable), «Descargar mis datos» (descarga: no se pulsó), la lista de mejoras con datos, el 404 dentro de la app autenticada y la pantalla de error real. La insignia «Dev» (`Cache disabled`, `Compiling…`) de Next en la esquina es del servidor de desarrollo y no se cuenta.

---

## Ficheros a tocar

Todas las rutas relativas a `C:\Users\migue\Desktop\entrenos-atleta`.

| ID | Fichero | Cambio |
|---|---|---|
| C-03, C-08, C-17, C-18, C-22, C-24, C-27, C-28 | `components/ui/button.tsx` (`baseClasses` y `formaDe`, líneas ~100-102) | `rounded-lg` pasa a `--radio-control` (rectángulo) o píldora para botones sueltos; altura única 40/48 |
| C-05, C-16, C-28, C-30 | `components/ui/input.tsx` (línea 26), `components/ui/select.tsx` | `rounded-md` pasa a `--radio-interior` / `--radio-control` |
| C-05 | `app/(auth)/login/page.tsx`, `app/(auth)/recuperar/page.tsx`, `app/alta/page.tsx`, `app/poner-contrasena/page.tsx` | tarjeta `vidrio concentrica` con `--relleno` |
| C-02 | `app/(app)/donde-entrenar/al-aire-libre.tsx` (líneas 84-97) | `<CampoDeBusqueda textoBoton="Buscar">` |
| C-22 | `app/(app)/donde-entrenar/buscador-instalaciones.tsx` (Button ~línea 208), `app/(app)/donde-entrenar/buscador-rutas.tsx` (~línea 203) | `size="grande"` |
| C-23 | `app/(app)/donde-entrenar/page.tsx` | h2 a 16/800; `DesplazableHorizontal` en los chips de Interior |
| C-01 | `components/grupo-social/rankings.tsx`, `components/grupo-social/grupo.module.css` (`.carrusel`, líneas 349-385) | `DesplazableHorizontal` |
| C-17 | `components/grupo-social/feed.tsx` (línea 125), `components/grupo-social/grupo.module.css` (`.cargarMas`) | píldora |
| C-18 | `components/grupo-social/ajustes-del-grupo.tsx`, `components/grupo-social/grupo.module.css` (`.carril`, línea ~762) | carril en tinta/latón; botones de hoja `grande`/`outline` |
| C-19 | `components/grupo-social/metas-del-mes.module.css` (líneas 117, 249) | `var(--radio-interior)` |
| C-20 | `components/grupo-social/hojas-del-grupo.tsx` o la rejilla de `components/insignias/insignias.module.css` | filas de la misma altura |
| C-21 | `components/insignias/catalogo.ts` | plural «1 brick» |
| C-10, C-11 | `components/ui/casilla.tsx`, `app/(app)/ajustes/disponibilidad/formulario.tsx` | chips píldora 40, siete días en una fila (un `SelectorDeDias`) |
| C-16 | `app/(app)/objetivos/event-form.tsx`, `app/(app)/objetivos/nuevo-objetivo.tsx`, `app/(app)/objetivos/page.tsx`, `app/(app)/objetivos/objetivos.module.css` | chips de prioridad, estado vacío con descripción |
| C-06, C-07, C-09 | `components/cuenta/lista-de-ajustes.tsx` (líneas 113-121), `components/cuenta/ajustes.module.css` | chip bajo el detalle, iconos 20, chevron 16 |
| C-08 | `components/notifications/notification-opt-in.tsx` (líneas 27-60) | fila con icono o botón `grande` |
| C-13 | `app/(app)/zonas/page.tsx`, `app/(app)/zonas/physiology-form.tsx`, `components/cuenta/ajustes.module.css` (`.seccion`) | título y eyebrow únicos |
| C-14 | `app/(app)/zonas/physiology-form.tsx`, `components/sugerencias/formulario-de-mejora.tsx` (línea 124), `app/global-error.tsx`, `app/(app)/error.tsx` | quitar iconos de 16 de los principales |
| C-24 | `components/meteo/selector-de-sitios.tsx`, `app/(app)/ajustes/tiempo/gestor.tsx`, `components/meteo/vista-del-tiempo.module.css` | «Añadir mi ubicación» `outline` píldora; botones de fila a `--radio-interior` |
| C-25 | `app/(app)/ajustes/tiempo/page.tsx` | título y contador |
| C-26, C-27 | `components/integraciones/asistente.tsx` (línea 274), `components/integraciones/asistente.module.css`, `app/(app)/integraciones/page.tsx` | indicador de pasos con etiqueta y contraste, botones |
| C-28 | `components/cuenta/borrar-cuenta.tsx` (líneas 23-44), `app/(app)/ajustes/borrar-cuenta/page.tsx` | píldora de peligro `grande`, campo interior |
| C-29 | `components/bienvenida/tutorial.tsx`, `components/bienvenida/tutorial.module.css` (línea 51) | `Siguiente` `grande`; `.foco` r14 a escala |
| C-30 | `components/sugerencias/formulario-de-mejora.tsx`, `components/sugerencias/mis-mejoras.tsx` | borde del selector, `title` en la pantalla truncada |
| C-31 | `components/entrada/marco-de-entrada.module.css` (líneas 10-24), `components/entrada/marco-de-entrada.tsx` | anclar arriba con `padding-top` fijo |
| C-03 | `app/sin-vincular/page.tsx` (línea 26) | `size="grande"` en «Salir» |
| C-32 | `app/privacidad/page.tsx`, `app/terminos/page.tsx`, `components/legal/seccion.tsx` | marco de la app, tarjeta, índice |
