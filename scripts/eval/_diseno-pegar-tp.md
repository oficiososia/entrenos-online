# Pegar de TrainingPeaks, por dentro

> [!NOTE]
> **Corrección del 2026-08-24 — la migración que la cabecera da por pendiente YA SE
> APLICÓ.** Entró en `50a2531` como
> `supabase/migrations/20260824145527_workout_blocks_default_pieces.sql`. Donde abajo se
> lee «escrita y sin aplicar» y «bloqueado por la migración hasta que él la aplique», **ya
> no hay bloqueo**; y la deriva de esquema que este documento denunciaba
> (`default_warmup_session_id`, `default_cooldown_session_id` y
> `override_warmup_session_id` sin migración que las creara) **queda cerrada**.
>
> Y un aviso sobre el propio documento: su frase *«Diseño, no implementación. Nada se ha
> escrito en la base»* **contradice a su propia cabecera**, que dice que se construyó.
> Manda la cabecera: esa frase es del borrador y se quedó.
>
> Siguen siendo verdad la colisión entre estructura y escalado, y las siete preguntas
> abiertas.

> **ESTADO: construido el 2026-08-21.** Este documento era el diseño; sus
> decisiones ya están en el código. Lo que se hizo, en corto:
>
> - `segmenta.mjs` portado a `lib/workouts/segmentar-sesion.ts`, con sus
>   parámetros por disciplina intactos. **604/604 clasificaciones idénticas al
>   original** sobre su corpus entero (`_tp-port-equivalencia.ts`), y 19 tests
>   que lo fijan con casos suyos reales.
> - Los cuatro fallos encadenados, cerrados. La etiqueta de rol se quita antes
>   de parsear reutilizando `ROLE_LABEL_PREFIX` (ahora exportada), no una copia.
> - **Una fila por parte, siempre. Ninguna se apaga sola.** Los avisos cuelgan
>   de la fila, así que ya no pueden esconderse.
> - El calentamiento y la vuelta a la calma se guardan **solo con texto**, por
>   decisión suya, con el porqué escrito en `piezasAccesorias()`.
> - La migración que faltaba, **escrita y sin aplicar**:
>   `supabase/migrations/PROPUESTA_NO_APLICADA_workout_blocks_default_pieces.sql`.
> - Pegar deja de ser la cuarta ficha: es la primera y la de por defecto.
>
> Lo medido después: de sus 604 entrenos, **268 (44,4 %) recuperan al menos una
> parte accesoria** y llegan **1.913 filas a la pantalla donde antes llegaban
> 604**. Detalle en `_tp-deteccion-antes-despues.ts`.
>
> **Lo que NO se construyó:** la tira de resultado de la Opción B (las fichas de
> tipo rellenándose solas), y la escritura de las piezas accesorias en
> `workout_sessions`, que está bloqueada por la migración de arriba hasta que él
> la aplique.


Diseño, no implementación. 2026-08-21.
**Nada se ha escrito en la base de datos.** Las cifras salen de sondas de solo
lectura que se listan al final.

---

## 0. El defecto, reproducido

Pegado en `/library/new` → «Importar de TrainingPeaks» → Natación:

    Calentamiento: 400 libre suave + 4x50 tecnica r=15"
    Principal: 3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1
    Vuelta a la calma: 200 suave

Sale **una fila**: la del calentamiento, marcada «no se entiende». El principal
y la vuelta a la calma desaparecen sin aviso.

Y lo que no se veía desde fuera: **la app calculó el aviso que lo explicaba y lo
escondió.**

---

## 1. Dónde se pierden exactamente las dos partes

No se pierden en el lector. **Se pierden en la pantalla.** Las tres líneas están
en memoria, enteras, cuando la pantalla decide pintar una sola.

Cuatro fallos encadenados.

### Fallo 1 — la etiqueta de rol mata el parseo

`lib/workouts/import-trainingpeaks.ts:169-173`

```ts
const notation = normalizeNotation(raw).trim();
parse = parseWorkoutDescription(notation, disc);
```

`raw` llega con la etiqueta puesta. Nunca se le quita. Medido:

| Línea | Con etiqueta | Sin etiqueta |
|---|---|---|
| `Calentamiento: 400 libre suave + 4x50 tecnica r=15"` | `unparsed` | `partial` |
| `Principal: 3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1` | **`unparsed`** | **`parsed`, Z6** |
| `Vuelta a la calma: 200 suave` | `unparsed` | `parsed` |
| `Main set: 8x100Z3 c/1'45` | `unparsed` | `parsed` |
| `Cool down: 200Z1` | `unparsed` | `parsed` |

Tu serie principal **se lee perfectamente**. Lo único que la vuelve ilegible es
la palabra `Principal:` delante.

**Y el arreglo ya está escrito en la casa, a treinta líneas.**
`lib/ai/swim/paste-parse.ts:195` define esa pieza exacta:

```ts
const ROLE_LABEL_PREFIX = /^[^:\d]{0,40}:\s*/;
```

y la aplica antes de parsear (`paste-parse.ts:596`). El importador de
TrainingPeaks no la importa. **Dos lectores de texto pegado, uno al lado del
otro, y solo uno sabe que tus entrenos llevan etiqueta.**

### Fallo 2 — al no entender nada, elige como principal el calentamiento

`lib/workouts/import-trainingpeaks.ts:197-206`

```ts
const candidates = lines
  .map((l, i) => ({ i, l }))
  .filter(({ l }) => !ACCESSORY_HINTS.test(l.raw) && l.parse.status !== "unparsed");
const pool = candidates.length > 0 ? candidates : lines.map((l, i) => ({ i, l }));
let best = pool[0]?.i ?? 0;
let bestWork = -1;
```

Con el fallo 1, la única línea no accesoria (`Principal:`) está `unparsed`, así
que `candidates` queda **vacío**. Entonces `pool` pasa a ser *todas* las líneas
—incluidas las accesorias que acababa de descartar— y como ningún `workAmount`
supera a `-1`, `best` se queda en `pool[0]`: **el calentamiento**.

La red de seguridad elige justo la línea que el criterio acababa de prohibir.

### Fallo 3 — la pantalla pinta una sola línea de las tres

`components/library/import-tp-grid.tsx:320`

```tsx
<code className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
  {p.workout.notation}
</code>
```

`workout.notation` es **un string**: la línea principal y nada más.
`workout.lines` —que trae las tres, verificado— no se pinta en ningún sitio.

No es un `if` mal puesto: **es la forma del objeto**. Y se cierra en `:125`,
donde lo que viaja a la cuadrícula al pulsar «Autocompletar» es otra vez solo esa
cadena:

```tsx
.map((p) => ({ level: p.level, variation: p.variation, description: p.workout.notation }));
```

El calentamiento y la vuelta a la calma **no pueden salir de esta pantalla
aunque el lector los entendiera**.

### Fallo 4 — el aviso que lo explicaba, calculado y escondido

Éste convierte un error en un engaño.

`import-tp-grid.tsx:114` apaga la fila cuando no se entiende:

```tsx
ws.map((w, i) => ({ workout: w, level: spread[i], variation: 1, include: w.status !== "unparsed" }))
```

y `:374` solo enseña los avisos de las filas **encendidas**:

```tsx
{placements.some((p) => p.workout.warnings.length > 0 && p.include) && (
```

Simulado con su propio código:

    ¿se ven los avisos? NO
    avisos CALCULADOS y OCULTOS:
      · la notación no se pudo leer: se importa el texto, pero no se puede medir ni progresar
      · de 3 líneas se propone como peldaño la 1; el calentamiento y la vuelta a la calma van aparte en el modelo

**El aviso se esconde justo en el caso en que hace falta.** Cuanto peor va la
lectura, menos te cuenta la pantalla.

> **La regla que sale de aquí y gobierna todo lo demás:** un aviso no puede
> colgar de si una fila está marcada. **Cuelga de la fila.**

### Y dos agujeros más en el mismo camino

- **`preview.existing` se calcula, se manda al cliente y no se pinta nunca.**
  `app/(app)/library/import-tp-actions.ts:120-142` lee lo que ya hay en la
  casilla; `import-tp-grid.tsx` no lo menciona. **No ves qué vas a pisar.**
- **`saveApprovedCells` no acepta `confirmarPerdida`**
  (`import-tp-actions.ts:56-73`). Si un peldaño perdiera estructura, el freno
  para **el nivel entero** y no hay forma de confirmar: sale un *toast* de error
  y ya. El freno existe pero aquí no tiene puerta.

---

## 2. Lo que dice tu corpus — y por qué el caso del informe era el fácil

Medido sobre **dos poblaciones**, ambas de solo lectura:

- **A · tu crudo de TrainingPeaks** — `historico-tp/{y2425,y2526}/workouts.csv`,
  solo las 6 columnas de la lista blanca. 1.112 filas → 409 sin descripción →
  **703 medidas**, de las que **604** son nado/bici/carrera.
- **B · el catálogo en Supabase** — `workouts ⋈ workout_blocks ⋈ disciplines`,
  **3.416 filas**, paginado con `.range()` en bucle (4 páginas).

### Escribes sesiones completas. La biblioteca guarda bloques sueltos

| Población A (604) | sesión completa | bloque suelto | los 3 actos |
|---|---:|---:|---:|
| **Total** | **54,8 %** | 45,2 % | 18,2 % |
| natación | **76,0 %** | 24,0 % | 28,4 % |
| carrera | 50,4 % | 49,6 % | 18,9 % |
| ciclismo | 28,6 % | 71,4 % | 1,4 % |

| Población B (3.416) | sesión completa | bloque suelto | los 3 actos |
|---|---:|---:|---:|
| el catálogo | 12,5 % | 87,5 % | **0 de 3.416** |

**Escribes 54,8 % de sesiones completas; la biblioteca guarda 12,5 %, y no hay
ni una sola con los tres actos.** Esa diferencia no la produjo tu forma de
trabajar: la produjo la importación.

### Tu léxico de papel caza el 2 %

Recall de `ACCESSORY_HINTS` (`import-trainingpeaks.ts:158`) contra los papeles
reales de tu corpus:

| | acierta | de | recall |
|---|---:|---:|---:|
| calentamientos | 16 | 722 | **2,2 %** |
| vueltas a la calma | 0 | 183 | **0,0 %** |
| falsos positivos sobre principal | 0 | — | precisión 100 % |

**Tú no escribes «calentamiento» ni «vuelta a la calma».** Marcas el papel por
**posición** y por tu notación (`500 vr`, `200sv`, `100ps`). Etiquetas de rol
explícitas: **3 descripciones en dos años (0,4 %)**.

O sea: el caso del informe —el que trae `Calentamiento:` y `Principal:` escritos—
**es el caso fácil**, el 0,4 %. Y aun así falla. El 99,6 % restante ni siquiera
llega a intentarlo, porque el detector está construido sobre el 2 % del corpus.

### Y el export de TrainingPeaks aplana la descripción a una línea

**0 de 703** descripciones traen un salto de línea real. Ninguna. Y aun así hay
descripciones de 403 caracteres que encadenan seis o siete series.

Eso significa que `splitDescriptionLines`
(`import-trainingpeaks.ts:161-167`) **siempre devuelve 1** por el camino del CSV.
El troceado por líneas —el que decide entre «tres entrenos» y «un entreno de tres
partes»— **no tiene nada que trocear** cuando pegas un CSV. Las partes están
dentro de la línea, no entre líneas.

### El mecanismo bueno existe y está fuera del repo

Hay un segmentador construido contra **este corpus exacto**:

    historico-tp/extraccion/_script/segmenta.mjs

Su estrategia, en su propia cabecera:

> *«Partir la descripción en "islas" y clasificar por posición + firma, ANCLANDO
> A LOS BORDES: preparación y activación se buscan SOLO desde la cabeza, vuelta a
> la calma SOLO desde la cola, y lo que queda en medio ES el bloque principal.»*

Exporta `splitIslands`, `classifySession`, `mergeRuns`, `mainZoneOf`, y lleva sus
parámetros por disciplina (`MAX_PREP_ISLANDS = { natacion: 14, ciclismo: 3,
carrera: 3 }`). Reconoce tu notación (`RE_TECHNIQUE`, `RE_PROG`, `RE_SALIDAS`) y
distingue activación de principal por lo que viene *después*.

**Es lo que el importador debería estar usando.** No hay que inventarlo: hay que
traerlo dentro y que el pegado lo llame en vez de `ACCESSORY_HINTS`.

Con una salvedad honesta: `classifySession` es una heurística, no tu juicio. Los
porcentajes de papel de arriba dependen de ella. **El 0 de 703 saltos de línea y
el 0 de 183 de recall en vuelta a la calma no dependen de nada.**

---

## 3. Las dos representaciones

### Ya existen. No hay que crearlas

Tu decisión —*«hay que hacer dos campos: uno para la descripción y otro para los
bloques»*— **ya está en la base**:

| Columna | Qué guarda | ¿Se pisa al guardar? |
|---|---|---|
| `workouts.description` | Tu texto | **No.** Nunca se regenera desde la estructura |
| `workouts.structure` | El árbol que la máquina leyó | Sí, en cada guardado |
| `workouts.structure_status` | `parsed` · `partial` · `manual` · `unparsed` | Sí |
| `workouts.execution_notes` | La anotación al atleta, aparte de la estructura | Sí |

Y hay **precedente doctrinal escrito por ti mismo**: la migración que creó
`execution_notes` (`supabase/migrations/20260724120000_workouts_execution_notes.sql`)
argumenta exactamente esta separación —«hoy `description` mezcla dos cosas de
naturaleza distinta: estructura y anotación»—. La casa ya decidió que la voz y la
medida son campos distintos. Falta aplicarlo en la puerta de entrada.

Es también la decisión que tomó por otro camino el único artefacto público
parecido al nuestro (`justinjsmith/adk-workout-agent`): guarda
`distanceDisplay: "4x75"` junto a `distance: 400`. **Nunca destruye la voz del
entrenador para estructurarla.**

### Quién manda

**Manda tu texto. La estructura es una lectura.** Con salida explícita
—`structure_status = "manual"`— para lo que el lector no alcanza.

No lo elijo yo: es la recomendación que ya salió de
`_convivencia-bloques-descripciones.md`, y la respaldan tus datos —el 89,4 % del
catálogo ya se comporta así, y hay 90 estructuras hechas a mano porque el texto
no bastaba. **Pido que lo confirmes, no que lo decidas de nuevo.**

### Qué pasa al editar una de las dos

| Editas… | Qué ocurre | Qué NO ocurre |
|---|---|---|
| **el texto** | Se relee **mientras escribes** y la lectura se ve debajo. Lo que apruebas en pantalla es exactamente lo que se escribe | No hay relectura sorpresa al guardar |
| **los bloques** | El entreno queda marcado como divergente y se te enseñan los dos, con dos botones: «Quédate con mi texto» / «Reescribe mi texto desde los bloques» | **Nunca se reescribe tu texto solo** |

Ese *nunca* tiene una dirección concreta que hoy está mal:
`lib/periodization/assignment-structure-edit.ts:169-185` es el único sitio que
guarda el texto re-dibujado encima. Con esta regla, ese sitio queda en falta.

### Cómo evita este diseño la mina del re-parseo

La mina está localizada: `lib/library/catalog-cell-core.ts:102-120` (`parseCell`
→ `parseWorkoutDescription` en la 110), y desde ahí los cuatro caminos de
escritura (`:439`, `:733`, `:938-980`, y `save-block-actions.ts:230`). Lo que se
machaca es `structure`, `structure_status`, `execution_notes`, `source` y las
métricas de dureza —**`description` no**. O sea: **la mina no se come tu
notación, se come la medida.**

Y tiene guardarraíl, con su porqué escrito en el propio fichero
(`catalog-cell-core.ts:202-207`): *siete filas de nado con 10.950 m guardados de
los que el parser solo leía 4.350; abrir y pulsar Guardar habría borrado 6.600
metros sin un aviso*. El freno vive en el camino de escritura, no en el parser,
y eso está bien pensado.

El pegado la esquiva con una regla de una línea:

> **La pantalla manda las dos cosas. El servidor no vuelve a leer.**

Hoy el importador manda `description` y deja que el servidor la relea. El diseño
manda **`{description, structure, structure_status}`** ya resueltos: la fila que
aprobaste es la fila que se escribe. No hay ventana entre lo que viste y lo que
se guardó, porque no hay segunda lectura.

**Aviso honesto:** esto tapa la mina *en el camino del pegado*. No la tapa en los
otros cuatro. Eso sigue abierto y no es de este diseño.

### Un detalle sobre «tu voz intacta»

Lo que llega a `description` no es tu línea: es `normalizeNotation(raw)`. Medido
sobre siete notaciones tuyas reales, seis pasan idénticas y una cambia:

    2x(3x50 c/2' ) R';3' o 200Z1   →   2x(3x50 c/2' ) R':3' o 200Z1

Es una errata tuya del Excel que el normalizador repara a propósito y está
documentada. Pero si el campo promete *literal*, tiene que guardar `raw` y usar
el normalizado **solo como entrada del lector**. `ImportedLine.raw` ya existe
(`import-trainingpeaks.ts:68-78`) y se descarta en `import-tp-grid.tsx:125`.

---

## 4. La sesión completa: «pero es un entrenamiento completo, ¿cómo va eso?»

### La respuesta: tres piezas enlazadas, no una

Y no por elegancia, sino porque **es tu propia doctrina**:

> `lib/ai/library-agent-prompt.ts:59` —
> *«Cada peldaño incluye solo el bloque principal. Nunca calentamiento ni vuelta
> a la calma.»*

La casilla de la cuadrícula es el principal. Por eso el importador tira las otras
dos: **no se equivoca sobre el modelo, se equivoca sobre el silencio.**

Un pegado de tres partes produce:

| Parte | Dónde va | En qué tabla |
|---|---|---|
| **Principal** | La casilla de la cuadrícula (el peldaño) | `workouts` bajo su `workout_blocks` |
| **Calentamiento** | Pieza propia, **enganchada** al bloque | `workout_sessions` (`piece_kind='warmup'`) + `session_segments`, referida por `workout_blocks.default_warmup_session_id` |
| **Vuelta a la calma** | Igual | `piece_kind='cooldown'` → `default_cooldown_session_id` |
| **El pegado entero** | Procedencia de las tres | **hoy no se guarda en ninguna parte** |

El destino ya existe y está cableado: el propio importador lo cita en su
comentario (`import-trainingpeaks.ts:190-211`) —*«viven aparte
(`default_warmup_session_id` / `default_cooldown_session_id`)»*— y **nadie los
escribe ahí**. El diseño solo cierra el cable que el comentario ya prometía.

El último punto no es adorno: `TPImportResult` no conserva el texto pegado, así
que **en cuanto se trocea, la sesión tal y como la escribiste deja de existir**.
Dentro de un mes no hay a qué volver.

### ⚠ Deriva de esquema que hay que saber antes de apoyarse en esto

`workout_blocks.default_warmup_session_id` y `default_cooldown_session_id`
**no las crea ninguna migración de `supabase/migrations/`**. Aparecen solo en
`UPDATE`s posteriores y en `docs/bd/DATABASE_SCHEMA.md:128`. Se añadieron fuera
del repo. Lo mismo con `workout_assignments.override_warmup_session_id`.

Existen en producción, pero un entorno reconstruido desde migraciones **no las
tendría**. Si el pegado va a apoyarse en ellas, esa columna necesita su migración
antes.

### ⚠ La colisión que tienes que resolver tú, y que no es de diseño

Si el calentamiento pasa a tener **estructura** —que es lo que hace falta para
que se mida y llegue al reloj como pasos— se rompe algo que hoy funciona:

> `app/(app)/library/blocks/[blockId]/page.tsx:444-473` — el código que reescribe
> un calentamiento para otro nivel **abandona la sesión entera** si alguno de sus
> segmentos apunta a un entreno con estructura. Solo sabe reescribir texto.

O sea: **hoy el escalado por nivel funciona *porque* los calentamientos no tienen
estructura**, y dejaría de funcionar en cuanto la tengan. Hoy son 232 de 233
segmentos sin estructura, y 20 de tus 190 calentamientos no tienen ni medida:
para el sistema son aire.

Y se ve en el propio caso del informe. Medido con el motor sobre las tres partes:

| Parte | Estado | Distancia | Volumen de trabajo |
|---|---|---:|---|
| calentamiento | `partial` | 600 m | **no medible** |
| serie principal | `parsed` | 1.650 m | 750 m |
| vuelta a la calma | `parsed` | 200 m | **no medible** |

Las dos piezas que hoy se tiran son **exactamente las dos que el motor no sabe
medir**. Se leen —600 m y 200 m de distancia, ahí están— pero `measureLevelVolume`
devuelve «no medible» para las dos, así que en el reparto de horas valen cero.
Tirarlas en silencio y contarlas como cero son el mismo problema visto dos veces.

Coste real en las dos direcciones. Es tuya. Está en las preguntas.

---

## 5. Lo que no se entiende

**Nunca se tira en silencio.** Cinco reglas, en orden de dureza.

### 1. N líneas entran, N filas salen. Siempre

El recuento es el recibo. Si pegas tres líneas y ves tres filas, sabes que no se
ha perdido nada aunque no se entienda ninguna. Si ves una, te están mintiendo.

Esto por sí solo mata los fallos 2, 3 y 4: no hay «línea principal» que elegir
mal, no hay líneas invisibles, y no hay avisos globales que esconder.

### 2. La fila enseña tu texto íntegro y **por qué** se atascó

No un chip que dice «no se entiende» y ya. El lector ya devuelve
`unparsedRemainder` y hoy no se pinta en ninguna parte:

    Principal: 3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1
    no se entiende · se atascó en «Principal:»

Ese renglón, en el caso del informe, habría bastado para verlo en dos segundos.

### 3. La fila nunca se apaga sola

Hoy `include: w.status !== "unparsed"` (`:114`) la apaga. Se invierte: entra
encendida y marcada. Tú decides si la quitas.

### 4. Lo que no se entiende **se guarda igual**, como texto

Para eso está `description`. Se guarda, se ve, y la fila dice en tus palabras qué
se pierde: *no se puede medir ni progresar hasta que se entienda*. Un entreno sin
medir es un problema; un entreno perdido es otro mucho peor.

### 5. Una corrección tuya se puede **proponer** como convención

Del precedente (`_sector-natacion-como-generan.md`): banderas de abreviatura
desconocida con estado, y un bucle que compara tus correcciones contra el parseo.
Aquí eso es: cuando corriges una fila, la pantalla puede preguntar *«¿`TCA`
significa esto siempre?»*.

**Propone. No adopta.** El vocabulario es tuyo.

---

## 6. Cómo se mete dentro: dos formas, y cuál recomiendo

Hoy son cuatro fichas (`components/library/new-piece-form.tsx:100-125`, tablist
en `:171-210`): **Bloque principal · Calentamiento · Vuelta a la calma ·
Importar de TrainingPeaks**.

Las tres primeras contestan *qué pieza estoy escribiendo*. La cuarta contesta *de
dónde viene*. **No son la misma pregunta**, y por eso la cuarta se siente como un
cajón aparte: te obliga a clasificar la pieza antes de pegar, cuando es el pegado
el que declara sus partes.

Y ya hay un patrón en casa al que agarrarse: **`MainBlockEditor` es «notación
primero»** (`components/library/main-block-editor.tsx:3-25`) — un solo campo de
contenido, y la tabla estructurada *genera notación, nunca guarda un modelo
paralelo*. Eso es exactamente la doctrina de los dos campos, ya funcionando en la
ficha de al lado.

### Opción A — «Una caja, y debajo lo que se ha leído»

La caja de texto **es** la pantalla. Debajo, la lectura en vivo: N partes, cada
una con su papel, su notación y su estado. El papel se corrige con un desplegable
por fila. Un botón: **Guardar la sesión**.

- **A favor:** es lo que pediste, literal. Pegar es la única puerta y no hay que
  decidir nada antes de pegar.
- **En contra:** escribir un calentamiento suelto —una línea— también pasa por la
  maquinaria de sesión. Un atajo que hoy tienes se pierde.

### Opción B — «El tipo de pieza deja de ser pregunta y pasa a ser respuesta»

La misma caja arriba, pero las tres fichas de tipo siguen en pantalla **como
resultado**: se rellenan solas según lo que pegas. Una línea sin etiqueta cae en
«Bloque principal» y la puedes mover.

- **A favor:** no pierdes el modelo mental que ya tienes; las fichas no
  desaparecen, cambian de sentido. Y escribir una pieza suelta sigue siendo de un
  clic.
- **En contra:** más cosas en pantalla, y la tira de fichas puede seguir
  leyéndose como un selector de modo.

### Recomiendo **B**

Cumple la directriz —pegar está dentro, siempre, y es lo primero— sin quitarte el
camino corto de escribir una pieza suelta, que es la mitad de lo que haces. Y
porque el cambio que de verdad importa no es cuántas fichas hay: es que **el
pegado declare las partes y la pantalla las enseñe todas**. Eso es igual en A y
en B.

---

## 7. Antes de escribir en la base

El listón es el cartel de `/library/reparto`
(`components/library/reparto-panel.tsx:445-486`), que hoy dice:

> **Poner el calentamiento a 312 bloques**
>
> 180 de natación, 90 de bici, 42 de carrera. Se reparten 7 piezas distintas. 240
> son del catálogo compartido: cambia lo que verás en todos los planes que los
> usen. Para deshacerlo tendrías que ir bloque a bloque.
>
> `[Cancelar]` `[Sí, ponerlo]`

Su doctrina está escrita en la cabecera del fichero (`reparto-panel.tsx:3-16`):
*«GUARDAR ES SIEMPRE UN CLIC SUYO… Cada frase de esta pantalla existe porque
cambia lo que va a hacer; si no, no está escrita.»*

**Hoy el importador no tiene cartel.** Escribe hasta 120 casillas con un botón
que solo dice el número, sin enseñar `preview.existing` —que ya está calculado y
en el cliente— y sin undo.

El cartel del pegado tiene que decir tres cosas, porque escribe en **tres sitios
distintos**:

    Se van a guardar 3 piezas:

      · el bloque principal, en la casilla Z6 · N5 · peldaño 1
      · el calentamiento, como pieza propia, enganchado a ese bloque
      · la vuelta a la calma, igual

    La casilla Z6 · N5 · peldaño 1 está vacía: no se pisa nada.
    Para deshacerlo tendrías que ir casilla por casilla.

Reglas que se leen de ahí:
- **Se dice el número y el sitio.** No «guardar»: «guardar 3 piezas, aquí».
- **Se dice si se pisa algo**, y si se pisa, se enseña qué había — eso es
  `preview.existing`, que ya está ahí sin pintar.
- **Se dice si se puede deshacer**, antes, no después. Hoy no se puede: dilo.
- **Nada viene marcado de antemano** — regla que la pantalla ya tiene escrita en
  su cabecera (`import-tp-grid.tsx:10-13`) y que hay que conservar.
- **El freno de pérdida necesita puerta.** Si el guardado va a perder estructura,
  el cartel lo dice y ofrece confirmar. Hoy falla el nivel entero sin salida.

---

## 8. Vocabulario de máquina que hay que quitar de en medio

En la ficha de al lado —**Calentamiento** y **Vuelta a la calma**—
`components/library/new-piece-form.tsx:670-687` pinta:

> **Tags auto-inferidos**  ·  `aerobico_bajo`  `drill_tecnica`  `intervalos_series`

Los códigos salen crudos de `lib/library/piece-detection.ts:35-59`, sin mapa de
etiquetas. Y el propio rótulo dice «Tags» e «inferidos»: dos palabras de máquina
en una app que en `/library/reparto` escribe *«Para deshacerlo tendrías que ir
bloque a bloque»*.

**El patrón bueno ya está en la ficha de importar**: `import-tp-grid.tsx:275-287`
pinta `o.name` («Habilidad de mantener») y no `o.code`
(`desarrollo_habilidad`), con el comentario que explica la trampa. Los nombres
legibles viven en `lib/library/catalog-scaffold.ts:53-80`.

Si el pegado va a enseñar el papel de cada parte, **el papel se dice en tus
palabras** —«calentamiento», «serie principal», «vuelta a la calma»— nunca
`warmup` / `main` / `cooldown`, que es como se llaman por dentro
(`SwimSegmentRole`).

---

## 9. Parámetros de doctrina — con su procedencia, para que los calibres tú

Tres valores gobiernan cómo se lee un pegado. Hoy son constantes en código, sin
pantalla y sin procedencia visible. **No los toco.** Los pongo donde se vean.

| Parámetro | Qué decide | Dónde vive hoy |
|---|---|---|
| **Léxico de papel** | Qué palabras significan calentamiento / técnica / principal / vuelta a la calma | `lib/workouts/import-trainingpeaks.ts:157-158` (`ACCESSORY_HINTS`) **y** `lib/ai/swim/paste-parse.ts:109-120` (`ROLE_HINTS`) — **son dos listas distintas** |
| **Gramática de etiqueta** | Qué cuenta como «etiqueta de rol». Hoy: hasta 40 caracteres sin dígitos seguidos de `:` | `lib/ai/swim/paste-parse.ts:195` |
| **Intensidad en palabras → zona** | `suave`→Z1, `aeróbico`→Z2, `ritmo`→Z3, `umbral`→Z4, `VO2`→Z5, `sprint`→Z6 | `lib/ai/swim/paste-parse.ts:169-176` |

El tercero es doctrina pura clavada en un fichero. El primero está **duplicado y
divergente**: dos lectores de texto pegado con dos ideas distintas de qué palabra
significa qué. El de natación conoce siete papeles (incluye `preset`, `pull`,
`kick`); el de TrainingPeaks solo distingue «accesorio» de «no accesorio».

**Y hay un cuarto juego de parámetros, el único que está calibrado contra tus dos
años, y vive fuera del repo**: los del segmentador por islas
(`historico-tp/extraccion/_script/segmenta.mjs`) — cuántas islas de cabeza pueden
ser preparación (`natacion: 14`, `ciclismo: 3`, `carrera: 3`), cuántas de
activación, cuántas de cola. Ésos sí saben de qué disciplina hablan. Si el pegado
va a apoyarse en ellos —y creo que debe— tienen que entrar al repo con su
procedencia escrita y una pantalla donde los mires.

---

## 10. Lo que te pregunto

1. **¿Confirmas que manda tu texto** y la estructura es una lectura, con salida
   explícita `manual` cuando el lector no alcance? (Ya salió del estudio de
   convivencia; falta tu sí.)
2. **¿El calentamiento lleva estructura o se queda como prosa medida?**
   Con estructura se mide y llega al reloj como pasos, pero **rompe el escalado
   por nivel** (`blocks/[blockId]/page.tsx:444-473`), que hoy funciona porque no
   la hay. Sin estructura, tus 190 calentamientos siguen valiendo cero en el
   reparto de horas y 20 no tienen ni medida.
3. **¿A o B** para la forma de entrar? (Recomiendo B.)
4. **¿Guardo el pegado entero** como procedencia de las tres piezas? Cuesta una
   columna y es la única forma de volver a lo que escribiste.
5. **¿Traigo `segmenta.mjs` al repo como el detector de papeles del pegado?**
   Es la pregunta más importante de la lista. El léxico de hoy caza el 2 % de
   tus calentamientos y el 0 % de tus vueltas a la calma; el segmentador por
   islas está calibrado contra tus dos años y hoy vive fuera del repo, sin
   tests y sin pantalla. Traerlo significa adoptar sus parámetros por disciplina
   como doctrina tuya y que los revises.
6. **¿Unifico las dos listas de léxico de papel en una**, y si sí, ¿cuál manda?
   La de natación es más rica; la de TrainingPeaks vale para las tres
   disciplinas. (Con el segmentador dentro, las dos pasan a ser una pista
   secundaria, no el mecanismo.)
7. **¿Dónde va «al 95 % del ritmo de Z6»?** No es de este diseño, pero el pegado
   se lo va a comer igual: son 41 descripciones, y hoy el lector lo confunde con
   una zona absoluta y etiqueta Z6 lo que va en una celda de Z5.

---

## Cómo reproducir esto

Sondas de solo lectura. No escriben nada ni llaman a ningún modelo.

```bash
npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_tp-diagnostico.ts
npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_tp-etiqueta.ts
npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_tp-voz.ts
npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_tp-volumen.ts
npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_tp-censo-sesiones.ts
```

| Sonda | Qué contesta |
|---|---|
| `_tp-diagnostico.ts` | El caso del informe paso a paso, y la simulación de lo que pinta la pantalla |
| `_tp-etiqueta.ts` | El efecto de la etiqueta de rol sobre el lector, línea a línea |
| `_tp-voz.ts` | Si la puerta de entrada cambia tu texto antes de guardarlo |
| `_tp-volumen.ts` | El volumen real de las tres partes, medido por el propio motor |
| `_tp-censo-sesiones.ts` | El censo de sesión completa vs bloque suelto, y el recall del léxico de papel |

**Lo que NO pude verificar:** no pude capturar pantalla. El panel de navegador de
esta sesión no compone imagen y React no llega a hidratar en él (`__react*`
ausente en los botones), así que los clics no hacen nada. La reproducción de
arriba es la simulación de la lógica exacta de `import-tp-grid.tsx` sobre la
salida real del lector — coincide renglón por renglón con lo que viste en vivo,
pero no la vi yo en pantalla.
