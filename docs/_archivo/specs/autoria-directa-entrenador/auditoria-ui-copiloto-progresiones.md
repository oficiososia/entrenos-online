# Auditoría UI — copiloto de la biblioteca y progresiones del catálogo

> Fecha: 2026-08-04. Encargo literal del entrenador: *"la interfaz del copiloto
> hay que mejorar, en realidad creo que toda la UI, porque en las progresiones
> tampoco se ve bien nada"*. Alcance: **diagnóstico, no arreglo** — no se ha
> tocado código de producción. Método: recorrido en vivo con sesión de coach
> autenticada (dev server local, React hidratando) + medición instrumentada
> (`getComputedStyle` / `getBoundingClientRect` / rasterizado a sRGB) + lectura
> línea a línea de los componentes. Mediciones crudas en
> `…/scratchpad/mediciones-ui-2026-08-04.json` (ver anexo §5).
>
> Construye sobre `auditoria-plantillas-ui.md` (2026-08-01, funcional/arquitectura)
> y sobre la auditoría QA de julio (5 P0 cerrados). **No solapa con ninguna de las
> dos**: aquella pregunta era "¿funciona?", esta es "¿se ve y se lee?".

> **Estado (2026-08-04, mismo día):** los tres hallazgos de nivel bug están
> **arreglados y verificados en vivo** (documento 1398 px = viewport exacto,
> scroll interno activo, sticky en x=265 con scroll a media tabla, popover
> entero en viewport con tope 85svh):
>
> - **P1-A** — con una precisión sobre la receta: el `min-w-0` que faltaba NO va
>   en el contenedor del catálogo (ítems de flex **columna**, donde el mínimo
>   automático no aplica en horizontal) sino en el ítem del **app shell**
>   (`components/layout/app-shell.tsx`), único eslabón de flex **fila** de la
>   cadena — verificado midiendo la cadena completa de ancestros en vivo.
> - **Popover de peldaños** — `max-h-[min(85svh,var(--available-height))]` +
>   `overflow-y-auto` en el `PopoverContent` de catalog-sheet.
> - **Contraste 1,15:1** — `text-accent → text-accent-foreground` en los 2
>   sitios medidos del chat + 3 más con el mismo combo sobre superficie clara
>   (new-piece-form, library-templates-grid, user-menu). Las iniciales del
>   sidebar NO se tocaron: sobre fondo oscuro ese texto claro sí funciona.
>
> El resto (§2–§4: escalera como forma, reparto del copiloto, chips, rampa
> tipográfica, ámbar semántico) queda pendiente de decisión del entrenador.

---

## 1. Veredicto en 5 líneas

1. **El problema no es de gusto, es estructural, y en las progresiones es un bug
   de layout, no una decisión de diseño**: en los dos modos que muestran
   escaleras el contenedor de scroll no scrollea (falta `min-w-0`), la página se
   desborda 3.904 px y con ella se van fuera de pantalla la barra de modos, el
   contador de cobertura **y la columna sticky de "Zona / Objetivo"** — el coach
   scrollea a N7 y ya no sabe qué fila está mirando.
2. **Una escalera de 10 peldaños no se dibuja como una escalera en ningún sitio**:
   en compacta es una línea de mono 10px truncada, en completa son 10 líneas de
   mono 10px truncadas a ~17 caracteres. Cero codificación visual de dureza.
3. **La única pieza que sí responde "¿progresa de fácil a duro?" —`ladder-curve.tsx`,
   que está muy bien hecha— nunca se ve**: vive en un popover de 982 px de alto que
   se sale 252 px por arriba del viewport en un portátil normal, y la corta por la mitad.
4. **El copiloto es un problema de reparto, no de estilo**: de 600 px de panel,
   261 px (43 %) son conversación; 145 px son chips que no se colapsan nunca. Y
   las 4 tarjetas ricas no comparten primitiva (5 shells distintos) — por eso
   "parecen parches".
5. **Sí falta sistema, y hay prueba interna**: `/usage` —mismo repo, misma config
   de Tailwind— tiene **0 %** de su texto a ≤11 px y una rampa 12/14/16/24/30; el
   catálogo tiene **75,6 %** a ≤11 px y un hueco de 14 → 24 sin nada en medio. No
   es que aquí no se sepa diseñar: es que no hay escala ni primitivos compartidos.

---

## 2. Hallazgos por superficie

Prioridad: **P1** = rompe el trabajo o hace ilegible algo que importa · **P2** = pulido.
Ninguno de los hallazgos es decorativo; cada arreglo va con su porqué funcional.

### 2.1 Progresiones (escaleras) — la superficie más rota

#### P1-A · El contenedor de scroll no scrollea (raíz de casi todo lo demás)

**Qué pasa.** El contenedor de la hoja es
`relative flex-1 overflow-auto rounded-md border min-h-0 …` y es un *flex item*
dentro de un padre `flex-direction: column`. En ese eje su `min-width` resuelve a
`auto`, así que **no puede encoger por debajo del ancho intrínseco de la tabla** y
`overflow-auto` nunca llega a activarse. Medido:

| | `Sin progresiones` | `Progresión compacta` |
|---|---|---|
| `table-layout` | `fixed` | `auto` |
| ancho de la tabla | 1.135 px | **5.039 px** |
| `scroller.clientW` / `scrollW` | — | 5.039 / 5.039 → **no scrollea** |
| desbordamiento del documento | **0 px** | **3.904 px** |
| barra de modos (x) | 903 → visible | **4.807 → fuera de pantalla** |

**Por qué importa (funcional).** Tres consecuencias encadenadas, todas del mismo bug:

1. La barra de modos y el contador **"142 / 400 celdas"** quedan a 4.807 px. El
   coach que no scrollee 3,3 pantallas a la derecha **no sabe que existen los tres
   modos** — que es, muy probablemente, por qué dice que "no se ve nada".
2. La columna sticky **"Zona / Objetivo"** (`sticky; left:0; z-40`) deja de
   pegarse: `sticky` se ancla al scroller más cercano, y como el contenedor no
   scrollea, el scroller real es el documento. Medido a `scrollX = 2500`: la
   celda de etiquetas está en **x = −2.235, invisible**. Trabajar en N5–N10 es
   trabajar a ciegas sobre qué zona y qué objetivo es cada fila.
3. Toda la orientación de página (título, tabs de disciplina) se va con ella.

**Arreglo.** Una clase: añadir **`min-w-0`** al contenedor — el gemelo horizontal
del `min-h-0` que ya está puesto (quien lo escribió ya conocía este patrón; solo
faltó el eje X).
**Fichero:** `components/library/catalog-sheet.tsx` (contenedor de la hoja, el
`div` con `relative flex-1 overflow-auto rounded-md border min-h-0`).
Verificar después: `document.scrollWidth === innerWidth` en los tres modos, y que
la columna de etiquetas sigue visible a `scrollX` alto.

#### P1-B · Una escalera de 10 peldaños no se dibuja como una escalera

**Qué pasa.** Medido sobre una celda real con 10 peldaños (`Z5 · habilidad · N7`):

- **Compacta** → una sola línea `font-mono text-[10px] truncate` con
  `primero → último` (`ladderArcLine`). Los 8 peldaños intermedios no existen.
- **Completa** → 10 líneas `font-mono text-[10px]`, cada una `truncate` a
  ~104 px útiles ≈ **17 caracteres**. La celda mide 412 × 172 px: se
  desperdician ~400 px de ancho *mientras se trunca el texto*.
- **Codificación visual de dureza: ninguna.** Ni barra, ni rampa de color, ni
  tamaño, ni indentación. Para saber si progresa hay que leer y comparar
  mentalmente `4x50` vs `8x50` vs `9x300` en 10 cadenas casi idénticas.
- Confirmado en vivo: **322 SVG en la página, los 322 son iconos lucide. Cero
  gráficos de datos.** `ladder-curve.tsx` no se renderiza en la rejilla.

**Por qué importa.** La pregunta que el coach le hace a esta pantalla es "¿esta
escalera sube?". Hoy la pantalla no la contesta en ningún modo; obliga a abrir
celda por celda.

**Arreglo (dos pasos, ambos reutilizan lo que ya existe).**
1. **Compacta**: sustituir la línea truncada por un *micro-sparkline* de dureza
   (~80×24, sin ejes ni etiquetas) derivado de los mismos datos que ya alimenta
   `LadderCurve`. Un vistazo = "sube / plana / dientes de sierra". El texto
   `primero → último` pasa al `title`.
2. **Completa**: anteponer a cada peldaño una barra de dureza de 2–3 px
   proporcional. Se lee la forma de la escalera sin leer la notación; la notación
   queda para cuando hace falta.

**Ficheros:** `components/library/ladder-preview.tsx` (los dos modos),
`components/library/ladder-curve.tsx` (extraer una variante `sparkline`),
`components/library/catalog-sheet.tsx` (paso de props).

#### P1-C · El popover de peldaños se sale de la pantalla y corta justo la curva

**Qué pasa.** Medido con el popover abierto en una celda de 10 peldaños:

| viewport | alto del popover | posición `y` | se sale por arriba | estado de la curva |
|---|---|---|---|---|
| 1440 × 900 (portátil normal) | **982 px** | −252 | **252 px** | **cortada por la mitad** (`y=−106`, `bottom=76`) |
| 1398 × 1316 (monitor alto) | **1.150 px** | −419 | **419 px** | **completamente fuera** (`bottom < 0`) |

El `PopoverContent` tiene `overflow: visible` y **no scrollea**. El único scroll
interno es el de la lista de peldaños (`max-h-[48vh]`), que no ayuda: lo que se
sale es la mitad de arriba del panel, justo donde está la curva.

**Por qué importa.** `ladder-curve.tsx` es, con diferencia, **la mejor pieza
visual del repo**: eje Y de dureza en escala absoluta 0–1 (no autoescalada, así
que dos celdas son comparables entre sí), línea de referencia del ideal
primero→último, 4 formas de marca que no dependen del color (medido fiable /
densidad no fiable / no medido / outlier), y huecos reales en la polilínea. Es
exactamente el instrumento que contesta la pregunta del coach — **y es el que
nunca se ve**. Debajo va una leyenda con el diagnóstico real
(`recorrido .10 · salto 7→8 = .27 · se sale el peldaño 7`) a 10 px.

**Arreglo.** `max-h-[85vh] overflow-y-auto` en el `PopoverContent` + `collisionPadding`,
y **anclar la curva + su leyenda como cabecera fija** del popover (que scrollee
la lista de peldaños, no el gráfico). Subir la leyenda a `text-xs`.
**Fichero:** `components/library/catalog-sheet.tsx` (`PeldanosEditor`, el
`PopoverContent` con `w-96 / w-[34rem]`).

#### P1-D · La rejilla no comunica dónde hay trabajo hecho y dónde huecos

**Qué pasa.** 350 celdas, **208 vacías (59 %)**. Y:

- El color de fondo ya significa **zona** (Z1 gris, Z2 azul, Z3 cian, Z5 ámbar),
  así que el color no puede significar cobertura. Es el conflicto que el propio
  `ladder-health-tokens.ts` documenta en su cabecera — y tiene razón.
- Dentro de una banda de zona **no hay separadores entre las 5 filas de
  objetivo**, así que cinco filas vacías se funden en un bloque de color liso.
  Visto en pantalla: la banda Z3 es un rectángulo cian con unos "+" flotando.
- El único indicador real de cobertura —`142 / 400 celdas` y los `20 / 50` por
  zona— está en `text-muted-foreground/50` a 10 px: **1,96:1 de contraste**, el
  elemento **menos legible de toda la página**. El dato que responde justo a la
  pregunta del coach es el que peor se ve.

**Arreglo.**
1. Contador a `text-xs` + `text-muted-foreground` (4,6:1) — deja de ser decorativo.
2. Una barra de progreso de 2 px bajo el badge de cada zona (`20 / 50` → barra al 40 %).
3. Separador de 1 px (`border-b border-border/40`) entre filas de objetivo dentro
   de cada banda de zona.
**Fichero:** `components/library/catalog-sheet.tsx` (cabecera de zona y filas).

#### P2-E · El ámbar significa cinco cosas a la vez, y "sin progresión" está siempre encendido

`sin progresión` aparece en **73 celdas** a la vez. Un aviso permanente no es un
aviso: es fondo. Y el ámbar carga hoy **cinco significados sin relación** en la
misma pantalla: objetivo *mantenimiento*, *sin progresión*, *nivel fijado*,
*escalera floja* y *semana de descarga*, con cuatro tonos distintos como
primer plano (`amber-600/700/800/900`).

> Nota honesta: el ámbar **no falla contraste** (`amber-700` sobre `amber-100` =
> 4,52:1; sobre `amber-500/10` = 4,62:1). El problema es semántico, no de legibilidad.

**Arreglo.** Reservar el ámbar para **un solo** significado (escalera que no
progresa). "1 peldaño" es el caso normal, no una anomalía → estado neutro, no
ámbar. "Fijado" pasa a un icono de candado sin color. *Mantenimiento* usa el
color de objetivo, no ámbar.
**Ficheros:** `components/library/ladder-preview.tsx` (`NoLadderBadge`),
`components/library/catalog-sheet.tsx` (badge "fijado", label `mantenimiento`,
`LockToggleBanner`), `components/library/ladder-health-tokens.ts`.

#### P2-F · `role="grid"` sin filas: contrato ARIA roto

Medido en vivo: el elemento tiene `role="grid"` pero **0 hijos con `role="row"`**
y **0 `gridcell` / `columnheader`**. Un lector de pantalla anuncia una rejilla
vacía; la navegación por filas/columnas que el rol promete no existe. (Es también
por lo que el árbol de accesibilidad devolvía una lista plana de botones.)
**Arreglo.** O se completa el contrato (`row` / `columnheader` / `gridcell` +
`aria-rowindex`/`aria-colindex`), o se quita el `role="grid"` y se deja tabla
semántica. Dado que ya hay navegación por flechas implementada, completar el rol
es lo coherente.
**Fichero:** `components/library/catalog-sheet.tsx`.

#### P2-G · La celda vacía ignora el modo de escalera

El botón de celda vacía está fijado a `h-12` y no reacciona a `ladderMode`. En
modo completo, una fila con 3 celdas llenas (172 px) y 7 vacías deja **siete "+"
flotando en bandas de 172 px**. Medido: alturas de celda de 48 a 172 px conviviendo
en la misma rejilla.
**Arreglo.** Que la celda vacía herede la altura de fila y centre el "+" con un
`min-h` compartido.
**Fichero:** `components/library/catalog-sheet.tsx` (rama de celda vacía).

---

### 2.2 El copiloto de la biblioteca

#### P1-H · Solo el 43 % del panel es conversación

Reparto medido de los 600 px:

| franja | px |
|---|---|
| cabecera de arrastre | 40 |
| selector de hilo + badge de contexto | 44 |
| **chips (3 acciones rápidas + sugerencias)** | **145** |
| composer + línea de ayuda | ~108 |
| **viewport real de mensajes** | **261 (43,5 %)** |

Los 145 px de chips **se renderizan sin condición** — no se colapsan tras el
primer turno, así que se pierden durante toda la conversación
(`library-copilot-panel.tsx`, bloque de `quickActions` + `suggestions`).

**Arreglo.** Colapsar acciones rápidas y sugerencias en cuanto hay ≥1 mensaje
(o moverlas a un "+" en el composer). Recupera ~145 px = **+55 % de área de
conversación** sin tocar el tamaño del panel.
**Fichero:** `components/library/library-copilot-panel.tsx`.

#### P1-I · Panel de tamaño fijo y no redimensionable

`POPUP_WIDTH = 380` / `POPUP_HEIGHT = 600` son constantes de módulo aplicadas por
`style` inline; **no hay `min`/`max`, ni handle de resize, ni estado de tamaño**.
Se persiste la posición y el abierto/cerrado en `localStorage`, pero **no el
tamaño** (porque no hay tamaño que persistir). Una tarjeta de sesión de natación
con 6 segmentos no cabe en 380 px sin scroll.
**Arreglo.** Handle de resize en la esquina + persistir `{w,h}` en la misma clave
de `localStorage` que ya guarda la posición. Es la pieza que más rápido convierte
el copiloto en herramienta de trabajo.
**Fichero:** `components/library/floating-copilot.tsx`.

#### P1-J · Contraste roto: texto prácticamente invisible (1,15:1)

`text-accent` usado **como primer plano sobre `bg-accent/10`**. En claro,
`--accent` es un lavanda casi blanco, así que es blanco sobre blanco. Verificado
rasterizando a sRGB (los colores del tema son `lab()`, no `rgb()` — un parser
ingenuo da números falsos):

| | ratio |
|---|---|
| `text-accent` sobre `bg-accent/10` sobre `bg-card` | **1,15:1** |
| con `text-accent-foreground` (el arreglo) | **17,64:1** |

Dos sitios: la píldora **"Foco:"** (`swim-session-card.tsx:642`) y el badge
**"Sesión completa · N min"** (`proposal-card.tsx:426`). Ambos a 10–11 px.
**Arreglo.** `text-accent` → `text-accent-foreground` en los dos sitios.

> Es el **único** fallo de contraste grave que he encontrado. El resto del sistema
> pasa AA: en toda la biblioteca solo fallan 4 patrones (§2.1 P1-D y el contador),
> y el ámbar pasa. **No hay que rehacer la paleta.**

#### P1-K · Las 4 tarjetas ricas no comparten primitiva — por eso parecen parches

`swim-warmups-card`, `swim-session-card`, `proposal-card` y `proposal-batch-card`
hand-rollean su shell: **5 cadenas distintas**, tres copiadas literalmente
carácter a carácter y una que diverge en silencio (`proposal-batch-card`: `gap-3`,
sin padding exterior, sin borde de acento). **Ninguna usa `components/ui/card.tsx`** —
que además habla otro idioma (`rounded-xl` + `ring-1 ring-foreground/10` frente a
`rounded-lg` + `border border-border`). Resultado: la superficie de chat y el
resto de la app no comparten concepto de tarjeta, y cambiar el aspecto exige
editar 4–5 literales.

Además, `proposal-batch-card` anida `<ProposalCard compact>` por fila → tarjeta
dentro de tarjeta, cada una con su borde y su franja de acento.

**Arreglo.** Extraer `<ChatCard>` en `components/chat/` (shell + acento por
disciplina + franja de acciones) y que las cuatro la consuman.
**Ficheros:** los cuatro citados.

#### P2-L · Usuario y asistente se distinguen solo por color y lado

Misma `rounded-lg`, mismo `px-3 py-2`, mismo `text-sm`, mismo `max-w`, y **avatar
idéntico** a ambos lados (mismo círculo de 28 px, mismo borde, mismo fondo, mismo
color de icono). El único canal real es el color de fondo.
**Arreglo.** Quitar el avatar del usuario (redundante: ya está alineado a la
derecha) y estrechar su burbuja. Deja el avatar como marca de "esto lo dijo el
agente", que es lo que aporta información.
**Fichero:** `components/chat/chat-message.tsx`.

#### P2-M · Las citas RAG no anclan a ninguna frase

Se renderizan como lista "Fuentes" **debajo** de la burbuja, sin marcador inline,
sin numeración que enlace con el texto. Se sabe *que* hay fuentes, no *qué
afirmación* sostiene cada una — que es justo lo que un entrenador necesita para
fiarse o no de una prescripción.
**Arreglo.** Numerar `[1] [2]` inline en la prosa y en la lista, con scroll/resalte
al pulsar. La infraestructura de citas persistidas ya existe; falta el anclaje visual.
**Fichero:** `components/chat/chat-message.tsx` (`CitationsList`).

#### P2-N · Tres idiomas de sugerencia apilados en el estado vacío

Visto en pantalla: **3 píldoras `outline`** (acciones rápidas) + **1 píldora**
(sugerencia del catálogo) + **4 tarjetas con icono** (estado vacío) = **8 acciones
propuestas en 3 formatos visuales distintos**, antes de escribir nada, en 380 px
de ancho.
**Arreglo.** Un solo formato y máximo 4 opciones. Las acciones rápidas
(dependientes del contexto) son las que más valen; las tarjetas genéricas sobran
en cuanto hay contexto de `?about=`.
**Ficheros:** `components/library/library-copilot-panel.tsx`,
`components/library/library-chat-empty-state.tsx`.

#### P2-O · El título del hilo es el prompt crudo truncado

En pantalla: `Genera ahora mismo (no …`. Un imperativo largo cortado a 10 rem no
sirve para reconocer un hilo en una lista.
**Arreglo.** Resumen corto (3–5 palabras) al cerrar el primer turno.
**Fichero:** `components/library/library-copilot-panel.tsx` (`threadLabel`) y el
punto donde se persiste el título del hilo.

#### El chip de contexto `?about=` — respuesta directa: **sí se entiende, y está bien**

Etiqueta `Hablando de este entreno`, badge de coordenada (`Z4 · Umbral · N8 ·
peldaño 3/10`), dureza, 3 líneas del texto real en mono, 3 atajos y una X para
salir. Enseña **lo mismo que recibe el agente**, que es la decisión correcta. Va
en "no tocar" (§4).

---

## 3. Las 3 decisiones transversales (mayor retorno)

### Decisión 1 — Una escala tipográfica única, y prohibir los valores arbitrarios

**La prueba de que falta sistema está dentro del propio repo:**

| | `/usage` | `/library` (catálogo) |
|---|---|---|
| tamaños distintos | 5 | 5 |
| rampa | 12 / 14 / **16** / 24 / **30** | 10 / 11 / 12 / 14 / 24 |
| % de texto a ≤11 px | **0 %** | **75,6 %** (486 de 643 nodos) |
| paso intermedio | sí | **no** (hueco 14 → 24) |

Misma app, misma config de Tailwind, dos mundos. Y en el chat: **8 tamaños en 109
declaraciones**, con `text-[11.5px]` y `text-[12.5px]` inventados, y
`text-[12px]` conviviendo con `text-xs` (**son el mismo tamaño**). El popover de
peldaños apila **9 tamaños en un panel de 544 px** (7, 8, 9, 10, 11, 12, 12.8, 13, 14).

**Decisión concreta:**
- Definir la rampa en `app/globals.css` (`--text-micro 11 / xs 12 / sm 14 / base 16
  / lg 20 / xl 24 / 2xl 30`) y **subir el suelo de datos densos de 10 → 12 px**.
- **Prohibir `text-[Npx]` por lint** (regla ESLint sobre `className`), que es lo
  que hoy deja entrar 11.5 y 12.5.
- El objetivo no es "letra más grande": es **recuperar jerarquía**. Cuando el
  75 % del texto está en la misma franja de 10–11 px, nada destaca — y eso es
  literalmente "no se ve nada".

### Decisión 2 — Dos primitivos: `<CatalogCell>` y `<ChatCard>`

Hoy cada superficie reinventa su shell: 5 shells de tarjeta en el chat; en el
popover de peldaños conviven **4 implementaciones de botón** (`Button` de shadcn,
`<button>` a mano, un `<Link>` disfrazado de botón y un `<span>` chip) y **5
tamaños de icono** (`size-4`, `-3.5`, `-3`, `-2.5`) para la misma iconografía.
Los botones de solo icono usan `size="sm"` en vez de `size="icon-sm"`, así que
salen píldoras achatadas en lugar de cuadrados.

**Decisión concreta:** extraer `<ChatCard>` (shell + acento de disciplina + franja
de acciones) y `<CatalogCell>` (volumen + preview + meta), y que el popover use
**solo** `Button` con sus variantes. Efecto secundario importante: la franja de
acciones del popover hoy pone **"Guardar peldaños" (primario), un icono anónimo
que regenera TODO con IA, y una papelera** con el mismo peso visual — y la
papelera confirma mientras la regeneración destructiva **no**. Un primitivo con
jerarquía de acciones obliga a resolver eso.

### Decisión 3 — Separar color de dominio de color de estado, y crear el token `warning`

Hoy el fondo de celda significa **zona** (dominio) y el ámbar significa **cinco
estados** distintos. Se pisan. Además **no existe token `--warning`**: hay
`destructive`, no hay `warning`, y por eso todos los avisos cayeron en
`amber-*` crudo, con dos tonos distintos en modo oscuro para el mismo estado
(`dark:text-amber-400` en unas tarjetas, `dark:text-amber-300` en otras).

**Decisión concreta:**
- Crear `--warning` / `--warning-foreground` en `globals.css` y migrar los 8+ sitios
  de ámbar crudo.
- **El fondo se queda para la zona.** Los estados de escalera (progresa / progresa
  poco / plana / vacía / fijado) pasan a un canal propio: un indicador de 3 px en
  el borde izquierdo de la celda, o un punto — visible sin competir con la zona, y
  con forma además de color (que es lo que `ladder-curve.tsx` ya hace bien).

---

## 4. Qué NO tocar (lo que ya funciona)

- **`components/library/ladder-curve.tsx`.** Es la mejor pieza visual del repo:
  100 % tokens (cero color crudo), escala absoluta 0–1 **no autoescalada** (así dos
  celdas son comparables), línea de referencia del ideal, 4 formas de marca que no
  dependen del color, huecos reales en la polilínea. **El problema no es la curva:
  es que está enterrada.** Reubicarla, no rediseñarla.
- **El modo `Sin progresiones`.** Con `table-fixed` al 9 % los 10 niveles caben en
  1440 px sin scroll horizontal, con la columna de etiquetas y el contador
  visibles. Es la vista de cobertura que sí funciona — debería ser el modo por defecto.
- **El chip de contexto `?about=` del copiloto** (§2.2). Enseña exactamente lo que
  recibe el agente. Bien resuelto.
- **`/usage`.** Es el ejemplo a seguir, no a cambiar: rampa 12/14/16/24/30, KPIs
  grandes, secciones con aire, verde semántico bien usado. Sirve de referencia
  para la Decisión 1.
- **La barra de atajos de teclado del catálogo** (`Enter` guarda y baja, flechas,
  `Shift+click` rango, `Ctrl+D` rellenar, `Ctrl+C/V`, `Supr`). Es densidad útil
  para trabajar rápido y está bien ubicada. No simplificar.
- **El modelo de datos y los guardarraíles** (`is_manual_override`,
  `isEngineSeededAssignment`, deriva Foto↔Calendario). Fuera del alcance de esta
  auditoría y ya validados en `auditoria-plantillas-ui.md`.

---

## 5. Anexo — qué vi en pantalla y qué solo en código

### 5.1 Condiciones reales del recorrido

**A diferencia de la auditoría del 1 de agosto, esta vez la página SÍ hidrató y SÍ
se pudo interactuar.** El pane del navegador compositó frames (capturas reales) y
los clics cambiaron estado de verdad: cambié los tres modos de escalera, abrí el
popover de peldaños, abrí el copiloto y navegué entre rutas. Sesión de coach ya
autenticada (`miguelbenito2003`), datos reales de BD (350 celdas, 142 con contenido).

**Limitación encontrada, y cómo se sorteó:** `computer{action:"zoom"}` no soporta
recorte de región en este pane (devuelve la captura completa), así que el detalle
fino **no** se juzgó "a ojo" sobre una imagen reescalada — se **midió**
instrumentando la página (`getComputedStyle`, `getBoundingClientRect`, y
rasterizado de color a sRGB vía canvas). Es más fiable que el zoom: por ejemplo,
mi primera pasada de contraste dio números absurdos (ratios de 1,00) porque el
tema usa `lab()` y no `rgb()`; al rasterizar, los 599 "fallos" iniciales se
quedaron en **45 nodos / 4 patrones** reales. Los números de este informe son los
corregidos.

**Lo que NO se pudo hacer:** guardar las capturas como ficheros. Intenté un script
de Playwright (el repo lo tiene instalado y con `storageState` pre-grabado para su
suite E2E), pero el sandbox bloqueó la ejecución. **No introduje credenciales en
ningún momento** (Playwright sin sesión choca contra `/login`; esa única captura
sí quedó guardada, ver §5.3). La evidencia visual vive en la sesión de auditoría;
la evidencia **numérica**, que es la que sostiene cada hallazgo, está volcada en
`mediciones-ui-2026-08-04.json`.

### 5.2 Reparto por hallazgo

| Hallazgo | Visto en pantalla | Medido en vivo | Solo en código |
|---|---|---|---|
| P1-A scroll roto / sticky perdido | ✅ (3 modos, scroll a la derecha) | ✅ anchos, `scrollWidth`, `x` del sticky | — |
| P1-B escalera sin forma | ✅ (compacta y completa) | ✅ geometría de celda, 322 SVG lucide / 0 de datos | contrato de `ladderArcLine` |
| P1-C popover desbordado | ✅ (curva cortada, 1440×900) | ✅ alto, `y`, `bottom` de la curva en 2 viewports | — |
| P1-D cobertura ilegible | ✅ (bandas vacías, contador) | ✅ 208/350 vacías, contraste 1,96:1 | — |
| P2-E ámbar sobrecargado | ✅ (73 chips) | ✅ ratios de ámbar (pasa AA) | los 5 significados, por grep |
| P2-F ARIA roto | — | ✅ `rows: 0`, `gridcell: 0` | — |
| P2-G celda vacía | ✅ | ✅ alturas 48↔172 | rama de render |
| P1-H reparto del panel | ✅ | ✅ 40/44/145/261 px | condición de los chips |
| P1-I panel fijo | ✅ (380×600) | ✅ bounding box | constantes y `localStorage` |
| P1-J contraste 1,15:1 | — | ✅ rasterizado sRGB | los 2 sitios exactos |
| P1-K tarjetas sin primitiva | ⚠️ parcial (no forcé una respuesta con tarjetas) | — | ✅ 5 shells comparados literal |
| P2-L burbujas / P2-M citas | ⚠️ parcial (hilo vacío) | — | ✅ clases exactas |
| P2-N 3 idiomas de sugerencia | ✅ | ✅ conteo | — |
| P2-O título del hilo | ✅ | — | — |
| Comparativa `/usage` | ✅ | ✅ 0 % ≤11 px vs 75,6 % | — |

**Lo más honesto que puedo decir sobre lo no visto:** no llegué a provocar una
respuesta real del copiloto con tarjetas de natación ni con citas RAG (habría
gastado crédito de IA y modificado datos). Los hallazgos P1-K, P2-L y P2-M están
sostenidos en lectura de código con clases citadas literalmente, no en pantalla.
Merecen una confirmación visual de 2 minutos antes de tocarlos.

### 5.3 Artefactos

- `…/scratchpad/mediciones-ui-2026-08-04.json` — todas las mediciones crudas
  (escala tipográfica por página, contrastes, geometría de rejilla y celda,
  reparto del copiloto, bug de scroll).
- `…/scratchpad/shots.mjs` — script de captura (no ejecutable en este sandbox;
  queda listo por si se quiere correr con permisos).
- `…/scratchpad/shots/00-login-wall.png` — única captura persistida en fichero
  (Playwright sin sesión).

> Ruta base del scratchpad:
> `C:\Users\migue\AppData\Local\Temp\claude\C--Users-migue-Desktop-entrenos-online\5ac91473-0f57-47b4-bd7d-fd1415160cca\scratchpad\`

---

## 6. Orden sugerido de ataque

Por relación arreglo/impacto, no por gravedad nominal:

1. **P1-A** (`min-w-0`, una clase) — devuelve barra de modos, contador y columna
   sticky. Es el que más "no se ve nada" cura por línea tocada.
2. **P1-C** (`max-h` + scroll en el popover) — hace visible `ladder-curve`, que ya
   está construida y es buena.
3. **P1-J** (`text-accent` → `text-accent-foreground`, 2 sitios) — 5 minutos.
4. **P1-H** (colapsar chips) — +55 % de conversación sin tocar el tamaño.
5. **Decisión 1** (rampa tipográfica + lint) — es la que quita el "parece hecho con
   IA" de forma transversal, pero es la de mayor superficie: hacerla después de
   que 1–4 hayan devuelto la orientación.
6. **P1-B** (sparkline en celda) — el cambio de mayor valor de producto, y el que
   conviene diseñar con el entrenador delante.
