# El calentamiento en varias partes — nota de diseño

**Fecha:** 2026-08-24 · **Estado:** SOLO DISEÑO. Cero cambios en `lib/`, `components/`,
`app/`. Cero escrituras en la base. El lienzo se entrega aparte, como artefacto.

**El encargo, en sus palabras:**

> *«Hay que ver qué le pasa al selector de calentamiento para no poder añadir un
> calentamiento de calentamiento 10 min Z1, luego técnica por ejemplo, y luego
> activaciones —como natación, por ejemplo— que pueda tener varias cosas, y que
> luego esto sea compatible con los relojes.»*

Y no era la primera vez: *«hablábamos de que fueran bloques completos llenos de
series; lo que veo ahora no me gusta nada y no es nada complejo»*.

---

## 1. El diagnóstico, y no es el que parecía

**Su modelo ya sabe encadenar. Lo que llega a los bloques, no.**

Una pieza de calentamiento es un conjunto ordenado de series
(`session_segments.position`), y cada serie puede llevar papel (`swim_role`). Eso
existe, está sembrado y **se usa**: 51 de las 99 piezas del catálogo tienen dos
partes o más, y alguna llega a cinco.

Lo que no existe es **el camino desde el bloque**. La ficha del bloque ofrece un
`<Select>` de valor único (`block-warmup-cooldown-picker.tsx:539`,
`useState<string | null>`) sobre una columna que también es única
(`workout_blocks.default_warmup_session_id`). Se elige **una pieza terminada**, y
punto.

Resultado medido: **350 de los 432 bloques con calentamiento (el 81%) reciben una
pieza de UNA sola parte**, y el máximo colgado en toda la base son dos. El
catálogo tiene piezas de cinco que no cuelgan de ningún sitio.

### 1.1 La partición se hizo para recombinar, y nunca se recombinó

Esto no es una omisión: es una promesa a medio cumplir, y está escrita en el repo.
La migración `20260805154637_split_warmup_into_preparation_and_activation.sql`
partió el calentamiento en `preparation` y `activation` con este argumento literal:

> *«Meterlos en un único `warmup` obligaba a multiplicar el catálogo (zona ×
> tamaño × nivel). Separados, se SUMA: 3 preparaciones + 3 activaciones por
> disciplina en vez de 45 piezas monolíticas **que además no recombinan**.»*

Se partieron **para poder sumarse**. Y el bloque tiene un solo hueco donde
colgarlas, así que nunca se sumó ninguna. Los tres tramos que su histórico
describe —preparación → activación → principal— caben en el catálogo y no caben en
la pantalla.

### 1.2 Lo que él vio, comprobado fila a fila

Su ejemplo era `Activación carrera · 6x30" PROG /1'30"` con el aviso de «no tiene
ninguna medida guardada». Comprobado (`scripts/eval/_cal-pieza-del-encargo.ts`):

```
Activación carrera · 6x30" PROG /1'30"
   piece_kind=activation   series=1
   [1] "6x30\" PROG /1'30\""   m=null   s=null   rol=null
   SIN MEDIDA: true    cuelga de 0 bloques
```

Las dos cosas que esto prueba, y las dos importan:

1. **El aviso es correcto y llega tarde.** Esa pieza no cuelga de ningún bloque
   guardado: lo que vio es el estado del desplegable **después de elegirla**. La
   lista le ofreció las 13 piezas sin medida **sin distinguirlas de las demás**, y
   solo dijo el problema cuando ya la había puesto. Un botón que ya se sabe que no
   puede funcionar.
2. **Y lo de fondo: eligió una activación y la app la convirtió en el
   calentamiento entero.** No estaba equivocándose. Estaba buscando una de varias
   partes en el único sitio donde solo cabe una.

> [!IMPORTANT]
> **Corrige una cifra que llevaba meses mal.** El comentario de
> `block-warmup-cooldown-picker.tsx:222` dice «son 20 de sus 190 calentamientos».
> Hoy son **13 de 99**, y **ninguna de las 13 cuelga de un bloque**: el aviso sale
> en **0 de los 432** bloques guardados. Existe, se alcanza desde el desplegable,
> y no está persistido en ninguna parte.

---

## 2. El estado, medido

Medido el 2026-08-24 sobre las filas reales con service role, paginado con
`.range()` y contrastado contra `count: exact` por dos vías independientes.
Script: `scripts/eval/_cal-estado-medido.ts`.

```
npx dotenvx run -f .env.local --quiet -- \
  npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_cal-estado-medido.ts
```

| Qué | Cuánto |
|---|---|
| `workout_blocks` totales | 502 |
| con calentamiento colgado | **432 (86,1%)** |
| sin calentamiento | 70 — **todos de natación** |
| piezas distintas colgadas de esos 432 | **6** |
| catálogo de calentamiento (`piece_kind` warmup/preparation/activation) | **99** |
| **piezas que no cuelgan de ningún bloque** | **93 de 99** |
| bloques que reciben una pieza de UNA parte | **350 de 432 (81%)** |
| máximo de partes en algo colgado | **2** |
| piezas del catálogo con 2 partes o más | **51 de 99 (51,5%)**, hasta 5 |
| la pieza más reutilizada | **339 bloques (78,5%)** — rampa de 15', una parte |
| piezas sin medida | **13 de 99 (13,1%)** — carrera 9, bici 3, nado 1; todas de una parte; **0 colgadas** |

### 2.1 Los papeles: dos de siete, y el que él nombró está a cero

Sobre los **233 segmentos** reales:

| Papel | Filas | % |
|---|---|---|
| Preparación (`warmup`) | 109 | 46,8% |
| **Sin papel** (`NULL`) | **99** | **42,5%** |
| Activación (`preset`) | 25 | 10,7% |
| **Técnica (`drill`)** | **0** | **0%** |
| Principal, Brazos, Patada | 0 | 0% |

**La palabra que usó en el encargo —«luego técnica por ejemplo»— es un papel que
existe en el CHECK de la base, tiene etiqueta en su idioma
(`SWIM_ROLE_LABELS.drill = "Técnica"`) y no se ha usado ni una sola vez.** Y 99
series no tienen papel puesto, así que probablemente varias ya lo son.

Esto reencuadra el encargo: no hay que inventar el vocabulario de partes —
**hay que hacerlo alcanzable y luego rellenarlo**.

### 2.2 Lo que el código sabe hacer y ninguna pantalla alcanza

El patrón de la casa, otra vez. Barrido completo de los `lib/**/warmup-*`,
`piece-*` y `lib/ai/*/warmup-*`:

| Capacidad | Dónde | Estado |
|---|---|---|
| **Cuántas partes le tocan a un calentamiento** — ley calibrada sobre 74 calentamientos suyos: `clamp(round(m/675), 2, 5)`, con un techo que es el máximo OBSERVADO, no un límite de seguridad | `lib/ai/swim/warmup-series.ts:125` | **Solo sale como frase de prompt** para el modelo. Ninguna pantalla puede preguntarla |
| **Editar las N partes**: añadir, quitar, reordenar, poner papel, avisar del orden, totalizar | `components/library/piece-series-editor.tsx` | **EXISTE Y FUNCIONA** — en `/library/piezas/[sessionId]`, no en el bloque |
| **Elegir corta / media / larga** con motivo | `warmup-proposal-for-block.ts:223,234` | La action **corta los dos parámetros** (`warmup-proposal-actions.ts:33-43`): siempre sale la media. El diálogo pinta las tres y no persiste nada |
| **Por qué se cae una parte** — `tamano`, `zona_sin_activacion`, `exceso_de_activaciones` | `warmup-cooldown-resolver.ts:140` | Nombrados en código, **ninguna pantalla los dice** |
| **Emparejar partes 1→N** al escalar (la primitiva multi-parte más fina del repo) | `warmup-variants.ts:1022` | Solo tests |
| **Frecuencia medida de activación por zona** (Z3 13%, Z4 75%, Z5 55%, Z6 60%, Z8 67%) | `warmup-doctrine.ts:73` | Huérfano |
| **Repeticiones de activación por nivel** (N1-3: 0-2, N4-7: 2-4, N8-10: 4-6) | `warmup-doctrine.ts:563` | Huérfano |
| **Zonas que menciona su notación** — la entrada natural para las 99 series sin papel | `warmup-picker.ts:232` | Solo tests y scripts |
| **Puente al planificador semanal** (las tres variantes como payload) | `warmup-variants.ts:668` | Solo tests |

**El titular: el editor de partes que él pide ya está construido y probado. Está
en otra pantalla, y desde el bloque nunca se llega a él.**

---

## 3. El diseño

Siete maquetas en el lienzo: el estado medido · lo que se ve hoy · **componer
varias partes** · añadir una parte · los estados honestos · el camino al reloj ·
el escalado por nivel.

### 3.1 La decisión de fondo: NO se toca el esquema

Se podría añadir `default_activation_session_id` al bloque. **No hay que hacerlo**,
por dos razones:

- Encasilla el calentamiento en exactamente dos actos, y su regla manda sobre eso:
  *«los calentamientos NO tienen estructura fija; si lo quieres hacer como dices tú
  se volvería muy monótono»*. Dos columnas es una estructura fija con otro nombre.
- **No hace falta.** La composición ya cabe donde debe: **dentro de la pieza**, en
  sus `session_segments` con su `swim_role`. Un bloque → una pieza → N partes.

Así que esto es **cero migración**. Lo que falta es el camino, no el modelo.

### 3.2 Componer, en el sitio donde se decide

La zona de calentamiento de la ficha del bloque deja de ser
`[desplegable] [Escribir]` y pasa a ser **la lista de partes**, con el editor que
ya existe traído a donde se toma la decisión:

```
🔥 CALENTAMIENTO POR DEFECTO

┌ 4 partes                                    1.600 m ┐
│ ████████ ████ ████████████ ████████                 │  ← reparto real
│ 1.300 ─────────●────────── 2.100   en tu banda      │  ← banda, con procedencia
└─────────────────────────────────────────────────────┘

1  [Preparación ▾]        400 m   [↑][↓][🗑]
   8x50/10"
2  [Técnica ▾]            200 m   [↑][↓][🗑]
   2x100/15"
3  [Ponle papel ▾]        600 m   [↑][↓][🗑]
   3x200/20"
4  [Activación ▾]         400 m   [↑][↓][🗑]
   1x400/15"

[+ Añadir parte]   A este tamaño te tocan 3 partes; llevas 4.
```

Cuatro decisiones, y ninguna es mía:

- **Reordenar con botones, no arrastrando.** El editor que ya existe rechazó el
  arrastre a propósito (*«con 2-5 series el arrastre no aporta nada y sí quita
  accesibilidad»*). Se respeta en vez de darle la vuelta en silencio.
- **El papel se ve siempre, incluso cuando falta.** `Ponle papel` es un estado, no
  un hueco: son el 42,5% de las series de hoy.
- **«A este tamaño le tocan 2 o 3 partes».** Es `seriesDeCalentamiento`, dicha por
  fin en pantalla en vez de susurrada a un modelo. Para 1.600 m la cuenta da
  `round(1600/675) = 2`, y la ley devuelve además un techo de 3 **a propósito**:
  en su banda el reparto está genuinamente repartido (13 calentamientos de 2
  series, 11 de 3 y 6 de 4), y *«dar un número exacto sería precisión falsa»*. Es
  un dato, no un veto: lleva cuatro y se queda con cuatro.
- **El total se ve mientras encadena**, con su reparto real por parte y su posición
  en la banda. Las cuotas se calculan sobre estas cuatro partes concretas, no se
  copian de otra composición — ése fue justo el defecto que cazó la revisión del
  panel anterior.

### 3.3 Añadir una parte: la despensa por fin se alcanza

Tres caminos, en una hoja: **de tu despensa · escribirla · pedírsela al agente**.

La despensa es la novedad: sus series sueltas, **agrupadas por papel** y en el
orden de su doctrina (preparación → técnica → activación al final). Elegir una la
**copia**; la del catálogo no se toca.

Y la hoja dice la verdad sobre sí misma:

- El grupo **Técnica sale vacío**, porque lo está: *«no tienes ninguna serie
  marcada como técnica; el papel existe y no se ha usado nunca. De tus 233 series,
  99 no tienen papel puesto — puede que varias sean esto»*, con un botón para ir a
  ponérselo. Un estante vacío que explica su vacío es más útil que uno relleno.
- Las **13 sin medida salen marcadas desde la lista**, no después de elegirlas, y
  en vez de un botón de añadir que dejaría el total en falso ofrecen **«Ponle el
  tamaño»**. Ahí muere el defecto que él vio.

### 3.4 Los cuatro estados honestos

- **Falta una medida** → *«este total no es el total»*. Ver §4.
- **El orden no es el tuyo** → la regla de `checkSeriesOrder`, medida sobre sus 82
  calentamientos. Avisa, nunca bloquea. **Con el denominador arreglado:** su
  mensaje actual dice «lo cumple el 95% de los calentamientos (37 de 39)» sin
  decir que los 39 son solo *los que llevan activación*, no los 82. La pantalla lo
  nombra, y el texto del código debería corregirse con ella.
- **Una parte no se va a servir** → tachada y con el motivo (`Z1 no lleva
  activación`), no borrada. Los tres motivos ya nombrados en el código, dichos.
- **Esta pieza no es tuya** → la compartida cuelga de 339 bloques; se duplica, no
  se edita. No se pinta un formulario que la base va a rechazar.

---

## 4. Un hueco que hoy no se ve y que este cambio abre

Las dos reglas de la medida **no casan**:

| Dónde | Qué hace |
|---|---|
| `block-warmup-cooldown-picker.tsx:226-229` | avisa solo si **todas** las partes están sin medir (`every(amount == null)`) |
| `blocks/[blockId]/page.tsx` (`scaleWarmupRows`) | se rinde en cuanto **una** falta (`any(amount == null \|\| !(amount > 0))`) |

Una pieza con **media medida** no dispara aviso **y** no escala: el panel sirve el
total de lo medido como si fuera el total.

**Medido: hoy no pasa.** Los cuatro cubos dan «todas sin medir: 0 · parcial: 0 ·
alguna a cero: 0 · sanas: 6». Y no por muestreo, sino por dos razones estructurales: no
existe ni una fila con `volume_meters = 0` ni con `duration_seconds = 0` en toda
`session_segments`, y **las 13 sin medida son todas de una sola parte** — con una
parte, o está medida o no, y las dos reglas coinciden.

**Es exactamente encadenar varias partes lo que abre el hueco.** Por eso el diseño
lo cierra antes: el total dice *«600 m + 1 sin medir»* y nombra la parte que falta.

> Hay un **tercer aborto** del escalado en la misma función (`page.tsx:477`): si
> cualquier parte trae un `workout` embebido con `structure`, se rinde aunque esté
> bien medida. Hoy solo 1 de las 233 filas tiene `workout_id` y no está en ninguna
> pieza colgada. Latente, no vivo — pero ver §6.

---

## 5. El camino al reloj

La vía real es intervals.icu (su mini-lenguaje) más `.zwo`, que empuja a Garmin,
COROS, Wahoo, Suunto y Zwift. **Ninguno de los tres formatos tiene papeles.**

**Qué se pierde al aplanar:**

- **Los papeles.** Ni el mini-lenguaje de intervals.icu ni el `.zwo` tienen campo
  para ellos. El apunte del sector recogió cuatro valores de intensidad en FIT
  (`active · rest · warmup · cooldown`); los perfiles actuales añaden alguno más
  (`recovery`, `interval`, `other`), pero **ninguno es «técnica» ni «activación»**.
  Acotado a los dos formatos por los que publicamos: no es una afirmación sobre
  todo el mercado.
- **Dónde empieza la parte de verdad.** En `.zwo` la etiqueta `<Warmup>` es
  **posicional y solo para rampas** (`zwo.ts:302`: solo si es el primer paso y
  sube). Un calentamiento de técnica no es una rampa, así que sale como
  `IntervalsT` o `SteadyState`, indistinguible del principal.
- **Las repeticiones anidadas.** El mini-lenguaje **no las admite**: un
  `2X 6x25` hay que desdoblarlo duplicando.

**Qué se salva:**

- **Su texto entero, siempre.** *«La descripción viaja SIEMPRE, haya `.zwo` o
  no»* — el fichero lleva la forma, el texto lleva su voz. Son las dos mitades.
- **La estructura por distancia**, que es lo que esta vía hace y TrainingPeaks no.
- **Los papeles, si van escritos en el texto** (`Técnica: 2x100/15"`): el atleta
  los lee en el reloj aunque el formato no los entienda.

**Dónde se dice:** en el propio panel, mientras compone — *«el reloj verá 1
calentamiento + 3 series»*, con enlace a la comparación. **No un cartel al
exportar**: para entonces la decisión ya está tomada.

---

## 6. Qué pasa con el escalado por nivel

**Encadenar partes no lo rompe. Es lo que le da con qué trabajar.**

La traba del encargo apunta a `blocks/[blockId]/page.tsx:444-473`, y hay que
separar dos cosas que parecen una:

- **Dar ESTRUCTURA PARSEADA al calentamiento sí lo rompe.** Si un segmento
  referencia un `workout` con su `structure`, el resolutor **se rinde entero**
  (`if (w) return null`). Ésa es la línea que dibujó la importación de
  TrainingPeaks al decidir «texto solo, de momento», y **este diseño no la cruza**.
- **Añadir PARTES no lo rompe**, porque el ajuste ya está escrito para N partes
  desde el 2026-08-12: `resolveScaledWarmupSegments` aplica el ratio **una vez al
  total** y lo reparte en proporción — *«que es como el entrenador escribe de
  verdad sus calentamientos grandes: añadir series, nunca alargar una»*.

**La regla del diseño, en una línea: cada parte es su texto más su medida. Nunca
un árbol parseado.** Encadenar añade FILAS, no ÁRBOLES.

Y hay un argumento más fuerte que «no lo rompe». El ajuste tiene **dos mecánicas**
—bajar la dosis y quitar partes enteras— y ya sabe cuáles no puede tocar
(`warmup-cooldown-resolver.ts:370`):

- **la primera parte no se quita nunca** — no falta en ninguno de sus 82;
- **la activación tampoco** — la gobierna la regla de zona, no el tamaño;
- **lo de en medio es lo que cede**. La técnica es el amortiguador.

**Con una sola parte solo puede encoger. Con varias puede además quitar** — que es
su mecanismo. Hoy el 81% de los bloques recibe una pieza de una parte, así que la
mitad del motor de escalado no tiene sobre qué actuar. **Componer no es un riesgo
para el escalado: es lo que lo pone en marcha.**

La rampa de los diez peldaños es exacta —factor `0,8 + ((n-1)/9)·0,3` sobre el
objetivo de 1.600, recortado a 1.300-2.100— y **qué parte cae en cada peldaño lo
decide `escalarANivel`, que no he simulado**; el lienzo lo dice donde lo dice.

---

## 7. Qué te estoy pidiendo decidir

En orden de peso. Ninguna la he decidido yo.

1. **Las 99 series sin papel.** ¿Hacemos una pasada para ponérselo, o se van
   poniendo según se usen? Sin papel, la despensa por papeles nace medio vacía y
   el amortiguador del escalado (la técnica) no existe.
2. **La parte de volumen.** En la matriz medida de tus calentamientos hay un tramo
   de volumen (`3x200/20"`) que **no encaja limpio en ninguno de los siete
   papeles**. En el lienzo sale como «Sin papel» a propósito, para no inventarlo.
   ¿Es Brazos? ¿Patada? ¿Falta un papel?
3. **El eje puede ser el equivocado: minutos, no metros.** Está escrito en el
   propio código: toda la literatura dosifica en tiempo, y tu banda está en metros.
   Con este factor un N1 lento calienta ~30' y un N10 rápido ~22': **el
   principiante calienta más tiempo que el avanzado**. La función que convierte ya
   existe. En este diseño enseño los minutos **al lado** de los metros cuando
   consta el ritmo. ¿Los quieres ahí, o cambiamos la banda a tiempo? Lo segundo es
   cambiar tu doctrina y no se hace desde una pantalla.
4. **Corta / media / larga.** El diálogo las pinta y la action las tira: siempre
   sale la media. ¿Abro el parámetro para que puedas elegir con motivo, o lo
   dejamos siempre en la media?
5. **Las 13 sin medida.** Aquí salen marcadas y con «Ponle el tamaño». ¿Te vale, o
   prefieres que no aparezcan en la lista hasta tener medida?
6. **Los 339 bloques con la misma rampa de 15' de una parte.** No se puede tirar
   sin sustituirla. ¿Compongo preparación + activación de tus propias mitades y la
   reparto?
7. **Estático o pulsable.** He entregado maquetas fijas. Si quieres tocar los
   papeles y ver moverse el total y la banda, se hace, pero es otro encargo.
   *(Esta pregunta ya te la hizo el diseño del panel del 20-ago y quedó sin
   contestar.)*

---

## 8. Qué no he podido verificar

- **No he podido MIRAR la pantalla renderizada.** El panel de navegador de esta
  sesión no compone imagen (`Viewport 0x0`; la captura devuelve *«the Browser pane
  is not displayed, so the page is not compositing frames»*). Lo que sí hice: leer
  el DOM en vivo del bloque autenticado, de donde salen literales las dos series y
  el nombre de la pieza. **Así que el texto y la estructura están verificados
  contra la app real; el color y la densidad tipográfica NO.**
- **Las ALTURAS sí están medidas, no estimadas.** Al no poder capturar, se montó
  cada maqueta como página suelta y se midió con un navegador headless
  (`scratchpad/cal/medir.mjs`, Chromium a 1400×1000). **Cinco de las siete se
  salían de su marco**, dos de ellas por más de 200 px: `Reloj` declaraba 840 y
  mide 1.102, `Avisos` declaraba 980 y mide 1.178. Si el lienzo recorta al marco,
  se habría perdido la última tarjeta de cada una. Marcos reajustados a la altura
  real con un 6% de holgura, y vueltos a medir: las siete caben, con entre 53 y
  78 px de sobra. **Lección: la altura de un marco es medible sin ver la pantalla,
  y estimarla a ojo fallaba en más del 20%.**
- **No he simulado `escalarANivel`.** Los diez objetivos de la rampa son exactos
  (fórmula leída y calculada); **cuál de las dos mecánicas elige en cada peldaño y
  qué parte concreta cae, no**.
- **Las cuotas del reparto (25 · 12,5 · 37,5 · 25 %)** son de esta composición de
  ejemplo. No valen para otra, y la maqueta no las presenta como si valieran.
- **No he visto** cómo se comporta el panel a 1280 px ni estrecho. Las maquetas
  van a ~470 px de columna, que es el ancho real de la zona en la ficha.
- **`getWarmupOrCooldownTemplates` (`lib/library/queries.ts:324`) no pagina.** Con
  233 segmentos hoy no duele; pasadas las 1.000 filas empezaría a esconder piezas
  en silencio. La despensa de este diseño lee de ahí.

---

## 9. De dónde sale cada número del lienzo

| Dato en pantalla | De dónde |
|---|---|
| 502 bloques · 432 con calentamiento · 70 sin | `_cal-estado-medido.ts`, paginado + `count: exact` |
| 51 de 99 con 2+ partes · 350 de 432 con una · 93 sin colgar · 339 la rampa | íd. |
| 13 sin medida, 0 colgadas | íd. |
| 109 / 99 / 25 / 0 por papel sobre 233 segmentos | íd. |
| `Activación carrera · 6x30" PROG /1'30"` sin medida, 0 bloques | `_cal-pieza-del-encargo.ts` |
| Bloque 260: 450 m, `2X 6x25/10" PN tabla` 300 m + `6x25/5" prog 1-3` 150 m | DOM en vivo, sesión iniciada |
| Banda 1.300 / 1.600 / 2.100 | `SWIM_WARMUP_SCALING.bandaAbsoluta`, su decisión del 16-08 |
| Factor 0,80 → 1,10 y los diez objetivos | `factorNivelCalentamiento`, `warmup-doctrine.ts:487` |
| 675 m por parte, de 2 a 5 partes, n=74 | `warmup-series.ts:95-125` |
| La activación va la última: **37 de los 39 que llevan activación** (95%), sobre un corpus de 82 | `piece-series-order.ts` |
| Como mucho 2 activaciones | `MAX_SERIES_ACTIVACION` |
| Z1-Z2 no llevan activación | `ZONA_MINIMA_CON_ACTIVACION = 2`, doctrina del 10-08 |
| Qué se puede quitar y qué no al escalar | `warmup-cooldown-resolver.ts:365-380`, literal |
| Los 4 valores de FIT · `<Warmup>` posicional · sin anidamiento | `_sector-natacion-como-generan.md` · `zwo.ts:302` · `icu-workout-text.ts` |
| Composición 400+200+600+400 = 1.600 y sus cuotas | matriz medida de `_diseno-panel-calentamientos.md` §1.4 |

Las medidas visuales (color, tipografía, radios, alturas) salen de
`app/globals.css` y `components/ui/*`: Geist y Geist Mono, radio 10 px, botón de
32 px (`sm` 28, `xs` 24), `--card` `oklch(0.25 0 0)`, `--border`
`oklch(1 0 0 / 18%)`, natación `#22D3EE` y Z6 `#FB923C` en oscuro.

---

## 10. Lo que NO propongo tocar

- **Nada de la base.** Cero migraciones: la composición cabe en
  `session_segments` + `swim_role` tal como están.
- **La columna única del bloque.** Un bloque → una pieza sigue siendo lo correcto;
  lo que cambia es que esa pieza se pueda **componer** desde aquí.
- **El aviso de «no tiene ninguna medida guardada».** Dice la verdad y dice la
  consecuencia. Se conserva literal y se le añade el caso parcial.
- **`/library/reparto`.** Va de muchos bloques → muchas piezas y funciona.
- **El editor de piezas.** Este diseño lo **trae**, no lo duplica ni lo sustituye.

---

## 11. Lo que corrigió la revisión de las maquetas

Se pasó una revisión aparte sobre las siete. **Cazó siete defectos y seis eran del
tipo que este documento denuncia**, lo cual es el dato interesante: el defecto
aparece incluso cuando lo estás vigilando.

| Dónde | Qué decía | Qué pasaba |
|---|---|---|
| Rampa de peldaños | diez barras y el pie «números exactos de la fórmula, no dibujados a ojo» | Los números eran exactos y **las barras no**: el eje arrancaba en ~700 m e inflaba la diferencia N1→N10 un 34%. **Se quitaron las barras**: entre N1 y N10 solo hay un 35% y cualquier dibujo miente. Quedan los diez números |
| Rampa, N1 | `1.300` presentado como los otros nueve | 0,80 × 1.600 = **1.280**; el 1.300 es el suelo de la banda. Nueve salen de la fórmula y uno del recorte. Ahora va marcado, y se explica por qué su salto es de 33 m y no de 53 |
| Aviso de orden | «lo cumple el 95% (37 de 39)» en una tarjeta que declara 82 | Los 39 son **los que llevan activación**, no el corpus. Denominador nombrado |
| Componer | «te tocan 3 partes» | La ley da `round(1.600/675) = 2`, techo 3. Corregido a «2 o 3», con el reparto real detrás |
| Añadir parte | «Son 13 de tus 99» en un diálogo que lista series | «99» significaba dos cosas (piezas del catálogo y series sin papel) y «82» otras dos (bloques y calentamientos). Cada número lleva ahora su sustantivo |
| Falta una medida | ejemplo con `8x50 técnica c/1'10"` | **Se autodesmentía**: esa notación es medible (400 m). El caso legítimo es el de tiempo, y se usa el real: `6x30" PROG /1'30"` |
| Camino al reloj | cuatro filas exportadas sin descanso | Las cuatro partes llevan descanso y **desaparecía en la propia maqueta**. Ahora se exporta con sus pasos sin objetivo, que es como cruzan |

Más: «los siete papeles» nombrando seis (el séptimo, Suave, es de la vuelta a la
calma); cuatro tarjetas diciendo «este bloque» de tres bloques distintos, ahora
rotuladas por disciplina y zona; diez frases en tercera persona en una app que
tutea; tres nombres para la despensa; un `text-overflow: ellipsis` inerte por
llevar `display:flex` en el mismo elemento; una anotación encima de un artboard; y
la jerga de máquina que se había colado en pantalla (rutas de script, `count:
exact`, los códigos de los tres motivos, «byte a byte», el número interno del
bloque).

Y una segunda vuelta cerró cuatro más: la celda de N1 rotulada **«tope»** cuando
1.300 es el **suelo** de la banda (el tope, 2.100, no lo roza ni N10 con sus
1.760); un «y y»; el 82 usado sin sustantivo en un sitio donde en el mismo lienzo
significa bloques en una maqueta y calentamientos en otras tres; y el pie del
camino al reloj diciendo *«cada una con su papel»* justo encima de una lista donde
la tercera lleva el chip «Sin papel».

Sobre el **`natacion` sin tilde** de la primera maqueta: **no se corrige, y es a
propósito.** Ese nombre está copiado literal de la app —lo escribe la plantilla que
sembró las piezas—, así que acentuarlo sería falsear lo que hoy se ve. Se deja, con
una línea que dice de dónde sale; y es un argumento más para que la ficha enseñe
las partes en vez del nombre.

**Un falso positivo**, anotado para que no se re-abra: la revisión avisó de que
`canvas.json` apunta a `*.dc.html` cuando los ficheros son `*.body.html`. No lo
es — los `.body.html` son las fuentes y el montador genera los `.dc.html` que el
lienzo consume; el comprobador los lista los siete.
