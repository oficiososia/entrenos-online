# Un entreno nuevo, y una progresión nueva

> [!IMPORTANT]
> **Repasado el 2026-08-24.** Dos cosas antes de leerlo:
>
> **1. El «113 entrenos con dureza máxima» del mensaje de commit que trajo este documento
> (`9674cf7`) NO SALE DE AQUÍ.** Lo que este documento mide, y sostiene, es **11 peldaños**
> del catálogo (el 0,4%), todos de bici, definidos como `pieces = 1` con un `NxM` escrito
> al principio. El 113 no aparece en ninguna línea de este fichero. Dos remediciones
> posteriores del mismo fenómeno dieron **18** (`_diseno-salud.md`) y **210** (`1a57e3e`),
> cada una con su propia definición. **Son cuatro cifras que miden cosas distintas: no las
> mezcles, y no uses el 113, que es el único sin respaldo.**
>
> **2. De su plan de siete fases, una está invalidada y otra se resolvió por otro camino:**
>
> - **Fase 5 · INVALIDADA** — se apoyaba entera en `lib/ai/segment-workout-text.ts`, que se
>   borró el mismo 2026-08-21 en `2c2f72e` por no tener ni un llamante en toda su historia.
> - **Fase 2 · su efecto visible, cubierto por otra vía** — la pestaña «Progresiones»
>   (`20526e5`) ya distingue escalera de plana-por-diseño y de plana-por-carencia, que es
>   justo la ley L5 («lo plano se lee hoy como avería»). El detector
>   `lib/workouts/progresion.ts` sigue sin existir.
> - **Fases 0, 1, 3, 4 y 6 · siguen pendientes**, tal como están escritas.
>
> **Y un aviso de deriva:** `1a57e3e` cambió la dureza de 63 filas del catálogo, así que las
> cifras de dureza de aquí ya no son las de hoy; y su total de 3.419 peldaños tampoco cuadra
> ya. Lo que NO caduca es la doctrina: las tres cifras que este documento corrige, la
> definición de progresión, las nueve leyes y las ocho preguntas que solo puede contestar él.

**Qué es esto.** Las tres preguntas que dejaste abiertas —dónde cae un entreno
que el sistema no conoce, cómo sabe que seis entrenos son una progresión, y qué
puede decir sobre si esa progresión se sostiene— medidas contra tus dos años de
entrenos antes de proponer nada. Al final, un diseño por fases y la lista de lo
que hay que preguntarte.

Todo lo de aquí es **solo lectura**: no se ha tocado código de producción, no se
ha escrito en la base y no se ha llamado a ningún modelo. Las medidas están en
`scripts/eval/_prog-*.ts` y se pueden volver a correr.

---

## 0. Sobre qué población he medido, y las cifras que corrijo

Dos corpus, y no son intercambiables:

| Corpus | Qué es | Tamaño |
|---|---|---|
| **El catálogo** (Supabase) | Tus entrenos ya limpiados, partidos y colocados en celdas | 502 celdas-nivel · 3.419 peldaños · 475 celdas con peldaños numerados |
| **Tu histórico crudo** (`historico-tp/y2425`, `y2526`) | Lo que de verdad escribiste en TrainingPeaks, sin tocar | 1.112 filas → **604** con descripción y de nado/bici/carrera |

La diferencia entre los dos **es la respuesta a media pregunta 1**. El catálogo
parsea casi perfecto porque ya está limpio. Tu texto crudo, no. Y lo que tú vas
a pegar es texto crudo.

Del CSV se caen 508 filas: 407 sin descripción (las que anotaste solo con
título) y 101 de fuerza, brick, custom o día libre. No es pérdida del sistema:
es que ahí no habías escrito nada que leer.

**Tres cifras que corrijo, con la lente que las produjo:**

1. **«El número de series crece con el tamaño, r = +0,57».** No lo reproduzco.
   Midiendo sobre las 3.064 filas tuyas del catálogo con `pieces`,
   `longest_bout` y `zone_amount` medidos:
   - nº de piezas **contra tamaño de la pieza**: r = **−0,29** (y **−0,63** de
     media dentro de una misma celda-nivel, que es donde de verdad se comparan)
   - nº de piezas **contra volumen total en zona**: r = **−0,01**
   - tamaño de la pieza **contra volumen total**: r = **+0,72** (bici +0,99)

   La regularidad tuya que sí sale de los datos es la contraria y es más útil:
   **cuando el entreno crece, crece la PIEZA, no el número de piezas.** Un
   detector que espere «más volumen ⇒ más series» se equivocará al revés.

2. **«Lo único que cambia es el descanso: los diez `10x2'Z4` de carrera Z4».**
   Confirmado, y está ahí entero. Es `carrera|Z4|desarrollo_activar|N1`, v1 a
   v10: `10x2’Z4 r=2’Z1` → `r=1’50"` → `1’40"` → … → `r=30"Z1`. **El volumen en
   zona es 1.200 s en los diez peldaños, exacto.** Lo que se mueve es el
   descanso, de 1.200 s a 300 s, y la dureza sube de 0,220 a 0,310. En todo el
   catálogo esas transiciones son 152 de 2.648 (5,7%), concentradas en
   `ciclismo|Z6` (92 de 270, el 34,1%) y `carrera|Z4` (60 de 360, el 16,7%). En
   las otras doce combinaciones de disciplina y zona: cero.

3. **«El salto de +10% es por sesión, no semanal».** Se sostiene, pero hay que
   decir **entre qué dos cosas**, porque el número cambia de sitio:
   - **Entre NIVELES de una columna** (v1 de N contra v1 de N+1): mediana
     **+7,6%**; el 64,1% de los saltos suben y, de los que suben, el **58,9%
     cae entre +5% y +15%**; solo el 0,5% va hacia atrás.
   - **Dentro de un nivel** (peldaño a peldaño): mediana **0,0%**; el **42,8%**
     tiene el volumen exactamente igual y el **17,4%** de las transiciones
     **baja** en dureza.

   Son dos leyes distintas y hay que no mezclarlas. Subir de nivel es subir
   volumen. Avanzar dentro del nivel muchas veces **no** es subir volumen.

---

## 1. Censo: qué hay construido, y quién lo llama de verdad

Excluyendo `.claude/worktrees/` (es una copia entera del repo y falsea cualquier
recuento de llamantes) y `node_modules`.

| Pieza | Dónde vive | Quién la llama | Veredicto |
|---|---|---|---|
| `parseWorkoutDescription` | `lib/workouts/parser.ts:2766` | 8 ficheros de UI + 30 de `lib/` | **Enchufada** |
| `construirMatrizCelda` | `lib/library/matriz-celda.ts:868` | `app/(app)/library/cell-matrix-actions.ts` → `components/library/cell-matrix-panel.tsx` | **Enchufada** |
| `ubicarPeldanos` | `lib/library/matriz-celda.ts:1611` | Subrutina de `construirMatrizCelda` (`:1339`) | **Viva**, sin llamante propio |
| `measureHardness` | `lib/workouts/hardness.ts:719` | 9 módulos de `lib/` | **Enchufada** (indirecta) |
| `computeLadderMechanic` | `lib/workouts/hardness-metrics.ts:162` | `block-hardness-sync.ts` → escribe `progression_mechanic` | **Enchufada** (indirecta) |
| `readShape` | `lib/workouts/ladder-grammar.ts:196` | `grid-autofill.ts` → la pantalla de importar | **Enchufada** (indirecta) |
| `buildGrid` + `import-trainingpeaks.ts` | `lib/workouts/` | `import-tp-actions.ts` → `import-tp-grid.tsx` → `new-piece-form.tsx` | **Enchufada** |
| **`locateRung`** | `lib/workouts/ladder-grammar.ts:327` | Solo su test y dos scripts | **Huérfana** |
| **`checkLadderLaw`** + todo `nado-z6-ladder-law.ts` | `lib/library/` | Solo un test y `scripts/seed-columna-nado-z6-mantenimiento.ts` | **Huérfano** |
| **`detectSemanticDrift`** + `semantics-drift.ts` | `lib/periodization/` | Solo su test y `scripts/detector-drift-semantica.ts` | **Huérfano** |
| **`lib/ai/segment-workout-text.ts`** (15 exports, 525 líneas) | `lib/ai/` | Su test y 3 scripts `tmp-` | **Huérfano** |
| `canInheritZone` | `lib/workouts/hardness.ts:422` | Privada, un solo llamante interno | No es censable |
| `cell-matrix-write-actions.ts` + `crecer-rejilla.ts` + `insertar-peldanos.ts` | Sin commitear | Cero llamantes | **En vuelo** (hay otra sesión trabajando ahí ahora mismo) |

**Columnas `progression_*`:**

- `progression_rules`, `progression_proposal_source`, `progression_rules_accepted_at`
  — la interfaz las **lee y las escribe**. Pero solo **1 celda de 502** tiene
  reglas, y es la única aceptada.
- `progression_mechanic` — la interfaz la **lee** (`catalog-sheet.tsx`); la
  escribe únicamente `syncBlockLadderMechanic`. **335 celdas (66,7%)** la tienen.
- `progression_semantics` — la interfaz la **lee** y no la escribe **nadie**
  desde la aplicación. **329 celdas (65,5%)** la tienen, y las 329 con
  `origen: "agente"`. **Ni una escrita por ti.**

**La lectura del censo, en una frase:** las tres piezas que hacen falta para
contestar tus tres preguntas —situar (`locateRung`), comprobar la ley
(`checkLadderLaw`), y detectar que lo declarado no cuadra con lo medido
(`detectSemanticDrift`)— **están escritas, tienen test, y ninguna se ejecuta
desde la aplicación**. No hay que construirlas. Hay que enchufarlas.

---

## 2. Pregunta 1 — ¿Dónde cae un entreno que el sistema no conoce?

### 2.1 La cadena entera, de lo que tecleas a una casilla

```
   texto que pegas
        │
        ├─► parseTrainingPeaksPaste ── parte el pegado en entrenos y elige,
        │      (import-trainingpeaks)   dentro de cada uno, la SERIE PRINCIPAL
        │                               (descarta calentamiento, técnica, soltar)
        │
        ├─► parseWorkoutDescription ── el texto → árbol de pasos (structure)
        │      (parser.ts)              y un estado: parsed / partial / unparsed
        │
        ├─► measureHardness ────────── volumen en zona, piezas, tramo más largo,
        │      (hardness.ts)            descanso, densidad, continuidad, dureza
        │
        ├─► measureLevelVolume ─────── el otro eje: cuánto trabajo, para comparar
        │      (level-volume.ts)        ENTRE niveles
        │
        ├─► readShape ──────────────── el «andamio»: el esqueleto del texto y
        │      (ladder-grammar)         qué números se pueden mover
        │
        ├─► locateRung ─────────────── entre qué dos peldaños conocidos cae
        │      (ladder-grammar)         [HOY NO SE LLAMA DESDE LA APLICACIÓN]
        │
        └─► construirMatrizCelda ───── la rejilla de la celda, y ubicarPeldanos
               (matriz-celda)           le busca casilla
```

### 2.2 Dónde se rompe, con cifras

**Rotura 1 — el parser no lee tu texto crudo.** Medido sobre los 604 entrenos
del histórico, por la vía real (`parseTrainingPeaksPaste` comiéndose el CSV de
«Export Data» tal cual):

| | leído entero | a medias | no se entiende |
|---|---|---|---|
| **y2425** (330 entrenos) | 33,9% | 47,3% | 18,8% |
| **y2526** (274 entrenos) | 29,2% | 46,7% | 24,1% |
| natación | **~10%** | ~72% | ~18% |
| carrera | ~43% | ~34% | ~22% |
| ciclismo | ~35-59% | ~20-34% | ~21-31% |

Dos de cada tres entrenos tuyos **no se leen enteros**. En natación, nueve de
cada diez. Ejemplos reales que se atragantan:

- `3X(4'-3'-2'Z4 /2' suave).` — la pirámide, que es tu forma más característica
- `2x 4'/3'/2'/1' * todo con 1' de recuperacion`
- `10x300 variando material en Z1` — la prosa dentro de la serie
- `9x200/20" variados 4x100/15" mejor media -transicion a carrera- 200Z1 400...`

**Rotura 2 — y la peor: cuando no lee, MIENTE en vez de callarse.** De los 412
textos que el parser no lee enteros, **275 (66,7%) devuelven igualmente una
dureza «medible»**, y **89 de ellos con dureza ≥ 0,90**, que es prácticamente el
máximo. Ejemplos literales:

```
dureza=1,000  piezas=1  zona=3000   ← «10x300 variando material en Z1»
dureza=1,000  piezas=1  zona=600    ← «10' de movilidad de cadera al terminar el rodaje»
dureza=1,000  piezas=1  zona=60     ← «2x 4'/3'/2'/1' * todo con 1' de recuperacion»
```

El mecanismo: `measureHardness` recibe un árbol de pasos y **no sabe si el
parser leyó todo o solo un trozo**. Si le dices la zona de la celda (que es lo
que hacen todos los caminos de guardado), el trozo suelto hereda la zona, sale
como una pieza continua, y **continuidad = 1 ⇒ dureza = 1**. Un entreno roto
sale como el entreno más duro posible.

Esto ya está **persistido**: 11 peldaños del catálogo tienen `pieces = 1` con un
`NxM` escrito al principio, todos de bici, todos con dureza 0,96-1,00
(`6x8’ PZ4, subiendo puerto`, `10x2’ progresivo PZ5 a PZ6…`). Son pocos (0,4%
del catálogo, porque el catálogo está limpio) pero envenenan su escalera: en
`ciclismo|Z5|N10` los peldaños v6 y v7 salen con dureza 0,961 entre un v5 de
0,250 y un v8 de 0,167.

**Rotura 3 — una sola palabra funde el pegado.** `parseTrainingPeaksPaste`, con
texto suelto (no CSV), decide si son N entrenos o uno de N partes buscando
palabras accesorias. La lista incluye `calentamiento`, `técnica`, `drills`,
`soltar`, `estiramientos`. Medido:

```
seis líneas limpias .......................... 6 entrenos
la MISMA lista con «calentamiento» en UNA ..... 1 entreno
la MISMA lista con «técnica» en UNA ........... 1 entreno
separando con una línea en blanco ............. 6 entrenos
```

Cuando pegues tus seis, si uno solo menciona el calentamiento o la técnica, los
seis se convierten en uno. La pantalla lo dice en una nota, pero no lo impide.

**Rotura 4 — «forma distinta» es una diferencia de notación, no de entreno.**
`readShape` compara el texto literal. Comprobado:

```
tuyo en el catálogo:  «10x2’Z4 r=2’Z1»       → «#»x«T»Z4 r=«T»Z1
lo que pegas:         «8x2' Z4 /1'»          → «#»x«T» Z4 /«T»       ← distinta
lo mismo en tu notación: «8x2’Z4 r=1’Z1»     → «#»x«T»Z4 r=«T»Z1     ← igual
```

`locateRung` sobre esos seis entrenos de carrera Z4 dio **«forma distinta a la
de los peldaños conocidos» en los seis**, y no lo eran: era el `/1'` frente al
`r=1’Z1` y un espacio antes del `Z4`. Además `sameShapeAsLadder` exige que
**todos** los peldaños de la escalera compartan forma con el candidato: basta un
peldaño raro en la columna para que nada coincida nunca.

### 2.3 La pregunta de verdad: ¿a qué CELDA pertenece?

La coordenada es **disciplina × zona × objetivo × nivel**. Una a una:

**DISCIPLINA — se sabe, pero no del texto.** Del CSV sale de `WorkoutType`
(`sportToDiscipline`). De un pegado suelto **no sale de ninguna parte**: la
pantalla te la pide antes de dejarte pegar. Es correcto: `4x200/20"` es nado o
carrera según quién lo escriba.
→ **Se deduce si pegas el CSV. Se pregunta si pegas texto.**

**ZONA — se deduce, y bien.** Sobre los 3.419 peldaños del catálogo:

- **86,7%** traen la zona escrita en el texto (carrera 98%, natación 78%, bici 67%)
- La regla **«la zona más alta escrita en el entreno»** acierta la zona de la
  celda **98,5%** de las veces (2.922 de 2.965) → **85,5% del total**
- La regla «la zona con más volumen» acierta menos: 95,8%
- Quedan 43 fallos. Los ocho primeros que he mirado son todos el mismo caso
  tuyo: series escritas `Z6` con la coletilla `(95% RZ6)`, que van a la celda
  `Z5`. No he clasificado los 43

→ **Se deduce con «la zona más alta escrita». Se pregunta solo cuando el texto
no trae ninguna (13,3%), o cuando el texto lleva un `%R` de otra zona.**

**OBJETIVO — no se deduce. Punto.**

- Hay 5 objetivos (`desarrollo_activar`, `desarrollo_habilidad`,
  `desarrollo_progresion`, `desarrollo_generico`, `mantenimiento`)
- **20 de las 24** combinaciones (disciplina, zona) tienen **más de uno**.
  `carrera|Z4` tiene los cuatro, con 10 celdas cada uno
- El mejor atajo posible («el objetivo mayoritario de esa disciplina y zona»)
  acierta el **43,0%**
- Solo el **1,9%** de los peldaños contiene alguna palabra del objetivo en el
  texto, y de ésos acierta el **0,0%**

→ **Hay que preguntarlo. Siempre. No hay dato que lo sostenga.**

**NIVEL — se estima, con error de un nivel, y solo si ya sabes la celda.**
Prueba real: por cada columna del catálogo con 3 niveles o más, quito un nivel,
le doy a `locateRung` los demás como escalera, y le pido que sitúe el que quité.
450 pruebas sobre 47 columnas:

| | |
|---|---|
| nivel exacto (redondeando) | **36,4%** |
| a un nivel o menos | **84,7%** |
| no estimable | 2,2% |
| error absoluto | mediana 1,00 · p95 2,33 |

Igual en las tres disciplinas (36,0% - 36,7%). Y ojo: el 36% de exactitud está
topado por construcción, porque tus propias columnas repiten anclas (N1 y N2 de
`carrera|Z4|activar` son el mismo texto).

→ **Se puede proponer un nivel con «±1» escrito al lado. No se puede afirmar.**

### 2.4 La rejilla sí sabe colocar — pero no sabe si la celda es la correcta

`construirMatrizCelda` + `ubicarPeldanos`, medidos sobre las 475 celdas:

- Con todos los peldaños dentro: **3.263 de 3.386 ubicados (96,4%)** — coincide
  con la cifra que se venía citando. Los 123 que no caben: 88 `sin_fila`, 27
  `volumen_fuera`, 6 `sin_medida`, 2 `otra_forma`. Solo 3 celdas no producen
  rejilla.
- **La prueba que importa** —construir la rejilla con los primeros peldaños y
  meter los demás como si acabaran de llegar de fuera:

| rejilla hecha con | peldaños nuevos colocados |
|---|---|
| 1 peldaño | 2.803 / 2.914 = **96,2%** |
| 3 peldaños | 2.148 / 2.248 = **95,6%** |
| 5 peldaños | 1.541 / 1.598 = **96,4%** |

La rejilla **coloca lo que no ha visto igual de bien que lo que ya tenía**. Esa
pieza funciona.

- **Pero no vigila la puerta.** Metí en cada rejilla un entreno de **otra zona**
  de la misma disciplina, 325 pruebas: la rejilla **aceptó 69 (21,2%)** como una
  casilla más. Los 256 que rechazó lo hicieron todos por `sin_medida` —es decir,
  porque el intruso llevaba una etiqueta de zona incompatible, no porque nadie
  juzgara nada. Un texto sin zona escrita hereda la de la celda y entra sin
  ruido.

→ **La rejilla es un colocador excelente y no es un detector de celda.** No hay
que pedirle que lo sea; hay que poner el detector delante.

---

## 3. Pregunta 2 — ¿Qué hace que seis entrenos sean una progresión?

### 3.1 Lo que dicen tus datos antes de definir nada

Sobre los 235 pares consecutivos del mismo carril (misma disciplina, misma zona,
a 21 días o menos) de tu histórico crudo:

| Señal | Medida |
|---|---|
| Hueco entre dos entrenos del mismo carril | mediana **7 días** (p25=4, p75=7) |
| Texto repetido tal cual | 7,7% |
| Misma forma, solo se mueven números | **39,1%** |
| La forma cambia | **60,9%** |
| Volumen exactamente igual | 23,5% |
| Volumen que **baja** | **33,2%** |
| Salto de volumen | p25 −18,2% · mediana **0,0%** · p75 +25,0% |

Rachas de forma estable en el mismo carril: 58 en total, de tamaño 2 (37 veces),
3 (14), 4 (3), 5 (3), 7 (1). **Una sola racha de 6 o más en dos temporadas.**

Y en el catálogo, entre peldaños consecutivos de una misma celda: la forma se
conserva el **36,1%** de las veces medida con `shapeKey` (el que unifica `60"` y
`1'`) y el **29,0%** medida con el esqueleto literal. De las que conservan la
forma: 65,7% mueve solo el trabajo, **15,9% mueve solo el descanso**, 16,5%
mueve los dos.

### 3.2 Lo que estos números descartan

- **«Es progresión si el volumen sube».** No. La mediana del salto es 0,0% y
  un tercio de tus pares baja. Y la escalera `10x2’Z4` entera tiene el volumen
  clavado en 1.200 s durante diez peldaños.
- **«Es progresión si la dureza sube».** No. Dentro de un nivel, el 43,8% de
  las transiciones son planas y el 17,4% van hacia atrás.
- **«Es progresión si comparten forma».** No basta: seis de la misma forma
  pueden ser seis repeticiones de la misma sesión, y el 60,9% de tus pares
  reales **cambia de forma**.

### 3.3 La definición que sí aguanta la medida

Una progresión es **una secuencia ordenada de peldaños en un mismo carril donde
al menos una palanca se mueve en una dirección consistente**. Las tres partes,
comprobables:

1. **Mismo carril** — misma disciplina y misma zona dominante. Es lo único que
   se puede verificar sin preguntarte: la zona sale del texto el 86,7% de las
   veces. (No exijo mismo objetivo ni mismo nivel: no se saben.)

2. **Un orden** — o el que tú das al pegarlos, o la fecha. En tu histórico el
   hueco típico es de 7 días, así que un hueco de más de 21 días rompe la
   secuencia. Este parámetro es tuyo.

3. **Al menos una palanca con dirección consistente.** Las palancas ya están
   nombradas en `readShape`: `series`, `nReps`, `repSize`, `continuo`,
   `descanso`, `salida`. Más las tres medidas: volumen en zona, densidad,
   continuidad. La regla: **≥2 transiciones y al menos una palanca que se mueva
   siempre en el mismo sentido**, aunque las demás no se muevan o vayan y
   vengan.

   Esta formulación se traga los `10x2’Z4`: el volumen no se mueve, `nReps` no
   se mueve, `repSize` no se mueve, y `descanso` baja monótonamente de 1.200 a
   300. Una palanca consistente basta.

4. Lo que **no** es progresión, y hay que decirlo así: seis textos idénticos
   (repetición), y seis con todas las palancas yendo y viniendo (rotación de
   formas, que es una cosa tuya legítima — `progression_semantics` ya tiene el
   valor `direccion: "rotacion"` para eso, y 64 celdas lo llevan).

### 3.4 Lo que ya existe para esto, y por qué hoy no vale

`computeLadderMechanic` clasifica una escalera en `densidad` / `consolidacion` /
`mixta` / `plana` mirando el recorrido de densidad contra el de continuidad. Es
la pieza correcta y ya está enchufada (escribe `progression_mechanic` en 335
celdas). **Pero sobre lo que se pega no sirve todavía**, por dos motivos
medidos:

- Come el resultado del parser sin saber si está roto. Corrido sobre los seis
  entrenos de prueba de carrera Z4, la pirámide `2x 4'/3'/2'/1'` entró con
  dureza **1,000** —un trozo suelto de 60 s— y arrastró toda la clasificación.
- Su `hardnessSpan` es «el último menos el primero». Si tu progresión termina
  con una descarga, el span sale ~0 y parece que no progresa. El propio código
  lo advierte en su comentario, citando `doctrina-escalera.md §2.6` («el 82% de
  las escaleras reales terminan con freno»); **ese 82% no lo reproduzco sobre el
  catálogo** — midiendo las 302 escaleras con 3 peldaños tuyos o más, el último
  peldaño **baja en dureza el 15,2%** de las veces y **se queda plano el 41,4%**.
  Sumadas, el 56,6% de tus escaleras **no suben en el último paso**, que es lo
  que de verdad rompe el span. El 82% viene de otra población (tu histórico de
  calendario, no el catálogo) y conviene no mezclarlas. Nadie lo compensa aguas
  arriba en ningún caso.

---

## 4. Pregunta 3 — Si la progresión se sostiene

### 4.1 La línea que no se cruza

**El juez eres tú.** El sistema no dice «esta progresión es buena». Ni «regular»,
ni una puntuación, ni un semáforo verde. Eso es tuyo y quitártelo lo empeora.

Lo que sí puede decir, y es distinto:

> **«Esto es lo que veo. Esto no cuadra con lo que tú sueles hacer. Y esto no lo sé.»**

Y una regla que va con ella: **una progresión distinta a las tuyas no es mala**.
Los números lo respaldan — el 60,9% de tus pares consecutivos cambia de forma;
si el sistema tratara «distinto» como «malo» te contradiría dos de cada tres
veces. Cuando algo se separa de tu repertorio, el sistema dice **«esto es
nuevo»**, no «esto está mal».

### 4.2 Lo que SÍ debe comprobar: la LEY

Cosas medibles, sacadas de tus dos años, que no requieren opinión. Cada una con
el dato que la sostiene y el sitio donde ya vive:

| # | Ley | Medido en tu corpus | Dónde vive hoy |
|---|---|---|---|
| L1 | **No se puede juzgar lo que no se ha leído.** Si el parser no lee un peldaño entero, ese peldaño sale de la cuenta y se dice | 68,2% del histórico no se lee entero; el 66,7% de ésos devuelve una dureza falsa | Nada lo comprueba |
| L2 | **Tope de tramo continuo por zona.** Nado Z6 jamás pasa de 100 m | `NADO_Z6_MAX_BOUT_M`, medido sobre 20 bloques | `checkLadderLaw` — **huérfano** |
| L3 | **Tope de repeticiones.** Menos de 30 en cualquier serie | `MAX_REPS = 30` | `checkLadderLaw` — **huérfano** |
| L4 | **Salto entre niveles.** Subir de nivel sube volumen ~+10% y no va hacia atrás | mediana +7,6%; 58,9% de los que suben caen en +5..+15%; 0,5% hacia atrás | `LADDER_DOCTRINE.volumeStepRatio = 1,20`; no se comprueba contra nada |
| L5 | **Salto dentro del nivel.** Aquí el volumen NO tiene que subir | 42,8% volumen idéntico; 17,4% dureza hacia atrás | Nada lo dice; y por eso lo plano se lee hoy como avería |
| L6 | **Suelo de descanso por zona.** Un descanso por debajo del piso de la zona no es ese entreno | `zoneRestFloorSeconds`, `checkSendOffRestFloor` (ya usados por `grid-autofill`) | Enchufado solo en el autocompletado |
| L7 | **Una palanca por peldaño, no cuatro.** Cuando conservas el esqueleto, mueves 1 número el 49,2% de las veces y 2 el 38,5%; 4 o más, el 0,8% | 762 transiciones de esqueleto estable | Nada lo comprueba |
| L8 | **Lo declarado tiene que cuadrar con lo medido.** Si la celda dice «rotación» y la medida dice «densidad», hay que declararlo | **54 celdas de 329 (16,4%) están en drift ahora mismo**; 36 más (10,9%) llevan flags que los números no sostienen | `detectSemanticDrift` — **huérfano** |
| L9 | **Compara con la familia hermana.** Doctrina tuya | El **92,0%** de las celdas tiene al menos una hermana (misma disciplina y zona, otro objetivo); 47 de 55 columnas tienen los 10 niveles | `find-similar-blocks.ts` existe; nadie lo usa para juzgar una progresión |

De las nueve, **cinco ya están escritas y probadas y no las llama nadie**. L2 y
L3 viven en `nado-z6-ladder-law.ts`, que es una ley **de una sola columna** (nado
Z6 mantenimiento) — el molde está bien, lo que falta es la tabla de topes por
zona, y esa tabla es tuya.

### 4.3 Lo que NO debe comprobar

- Si la progresión «tiene sentido fisiológico»
- Si el salto de volumen es «adecuado para este atleta»
- Si la variación es «suficiente»
- Si la forma nueva «es coherente con tu estilo»
- Cualquier puntuación agregada de 0 a 10

Todo eso son juicios. Van a la pantalla como pregunta, no como veredicto.

### 4.4 La forma exacta de la salida

Tres apartados, siempre los tres, aunque alguno esté vacío:

```
LO QUE VEO
  Seis peldaños, carrera, zona Z4, del 1 de agosto al 5 de septiembre.
  Leídos enteros: 5 de 6.
  Lo que se mueve: la pieza (2' → 6' → 8' → 10' → 2'), monótona en 3 de 4 pasos.
  Lo que no se mueve: el descanso relativo (0,67 → 0,83).
  Volumen en zona: 960 → 1.440 → 1.440 → 1.800 → 480 s.

LO QUE NO CUADRA CON LO QUE TÚ SUELES HACER
  · El paso 4→5 sube la pieza un 25% y el descanso solo un 0%. En tus 762
    transiciones de esqueleto estable, mover una sola palanca es lo normal
    (49,2%) — aquí no hay problema. [ejemplo de aviso que NO se emite]
  · El sexto peldaño baja a 480 s, poco más de un cuarto del quinto. Cabe: el
    17,4% de tus transiciones va hacia atrás. Si es descarga, dilo y deja de
    contarlo.

LO QUE NO SÉ
  · «2x 4'/3'/2'/1' * todo con 1' de recuperacion» no lo he leído entero.
    NO lo he medido y NO cuenta para nada de lo de arriba.
  · Objetivo de la celda: no está en el texto. Elígelo.
  · Nivel: entre N3 y N5 por volumen. Estimación ±1.
```

---

## 5. El diseño, por fases

Ordenadas por lo que aprovecha lo ya construido. Cada fase dice qué necesita
esquema nuevo (hay deriva de migraciones: **ninguna fase escribe migraciones
aquí**) y qué necesita llamadas al modelo.

### Fase 0 — Tapar la mentira silenciosa

**Sin esquema. Sin modelo. Es lo primero porque todo lo demás se apoya en ella.**

`measureHardness` no puede seguir devolviendo una dureza de aspecto normal a
partir de un parse roto. Dos cambios pequeños:

1. Que la medida viaje con el estado del parseo. O `measureHardness` recibe
   `parseStatus`, o —mejor, porque no toca `hardness.ts`— se añade una función
   fina que hace parse+medida juntos y devuelve `medible: false` cuando el
   parser no dijo `parsed`. `nado-z6-ladder-law.ts` ya hace exactamente eso en
   `measureLadder`: lanza si `parsed.status !== "parsed"`. Ese criterio es el que
   hay que generalizar.
2. Un aviso duro cuando `pieces === 1` y el texto empieza por `NxM` con N ≥ 2:
   son 11 peldaños del catálogo hoy y serán muchos más al pegar.

**Riesgo:** cambiar quién es «medible» **mueve números ya persistidos**. Hay que
hacerlo con `scripts/verify-hardness-metrics.ts` delante y ver qué se mueve
antes de escribir nada.

**Verificable:** de los 275 textos que hoy mienten, ninguno debe volver a salir
con dureza.

### Fase 1 — La pantalla de pegar seis entrenos

**Sin esquema. Sin modelo.** Aprovecha `import-tp-grid.tsx`, que ya existe y ya
está enchufado en `/library/new`. Cuatro arreglos, todos medidos arriba:

1. **La zona, con la regla buena.** Hoy coge la del primer entreno que traiga
   alguna (`ws.find((w) => w.zone)`). Cambiar a **«la zona más alta escrita»**
   sobre el conjunto: 98,5% de acierto frente al 95,8% de la dominante. Y
   enseñarla como propuesta editable, no como hecho.
2. **El objetivo, preguntado sin disimulo.** Ya lo es (un `Select`). Lo que
   falta es decir por qué: «esto no está en el texto, tienes que elegirlo».
3. **El nivel, propuesto por `locateRung` en vez de por `spreadLevels`.** Hoy
   reparte seis entrenos por los diez niveles (1, 3, 5, 6, 8, 10) — que es lo
   correcto si son seis anclas de una familia, y **lo contrario de lo correcto
   si son seis semanas de la misma progresión**. `locateRung` acierta el nivel
   exacto el 36,4% y cae a ±1 el 84,7%; con eso se propone «N4 (±1)» por cada
   uno, no un reparto ciego. **Esto enchufa `locateRung`, que hoy es huérfana.**
4. **Blindar el troceado.** Que la pantalla enseñe cuántos entrenos ha leído
   **antes** de nada, y que un pegado de N líneas que se lee como 1 entreno pare
   y pregunte. Es una línea con la palabra «técnica» lo que hoy funde los seis.

**Pregunta abierta para ti, y es la gorda:** cuando pegues seis entrenos de una
progresión, ¿son **seis niveles** de una familia, **seis variaciones** de un
mismo nivel, o **seis semanas** que no son ninguna de las dos cosas? Hoy la
cuadrícula solo tiene los dos primeros ejes.

### Fase 2 — El detector de progresión

**Sin esquema. Sin modelo.** Un módulo puro nuevo, `lib/workouts/progresion.ts`:

```
detectarProgresion(peldaños medidos y ordenados) → {
   esProgresion: boolean
   carril: { disciplina, zona }        ← medido
   palancasConsistentes: Lever[]       ← readShape + monotonía
   palancasQueVanYVienen: Lever[]
   saltos: { volumen[], dureza[], densidad[], continuidad[] }
   noLeidos: número[]                  ← los que salen de la cuenta (L1)
   lectura: "progresion" | "repeticion" | "rotacion" | "sueltos"
}
```

Se apoya entero en piezas existentes: `readShape` para las palancas,
`measureHardness` para las medidas, `computeLadderMechanic` para la mecánica.
Lo único nuevo es la monotonía por palanca, que es diez líneas.

**Verificable contra tus datos:** debe leer los diez `10x2’Z4` como progresión
por `descanso`; debe leer los 18 pares de texto idéntico como repetición; debe
leer las 64 celdas con `direccion: "rotacion"` como rotación.

### Fase 3 — El comprobador de la ley

**Sin esquema. Sin modelo.** Generalizar `checkLadderLaw` de «nado Z6» a
cualquier celda: mismo molde, misma salida (lista de infracciones, vacía = legal),
con los topes por zona en una tabla de doctrina en un solo sitio y con
procedencia — igual que `LADDER_DOCTRINE` y `GRID_DOCTRINE`.

Y enchufar `detectSemanticDrift`, que hoy solo corre desde un CLI: **54 celdas
del catálogo están en drift ahora mismo y nadie lo ve en pantalla.**

**Lo que devuelve son avisos con el dato al lado, nunca un veredicto.** Cada
aviso lleva: qué ley, qué número lo dispara, y cuántos casos tuyos sostienen esa
ley. Y todos son descartables por ti de uno en uno.

### Fase 4 — La comparación con la familia hermana

**Sin esquema. Sin modelo.** Doctrina tuya, y el 92,0% de las celdas tiene con
quién compararse. `find-similar-blocks.ts` ya sabe encontrarla. Lo que falta es
la comparación: puestos uno al lado del otro, ¿qué palanca mueve tu progresión
nueva que la hermana no mueve, y al revés?

Es la pieza que convierte «esto es distinto» en algo útil sin convertirlo en
«esto está mal».

### Fase 5 — El modelo, y solo aquí

**Con modelo. Y con red.** El único hueco donde una llamada al modelo gana algo
real es el que ya tiene la pieza escrita: **`lib/ai/segment-workout-text.ts`**,
525 líneas, con test, **cero llamantes**. Hace exactamente lo que hace falta:

- Parte el texto en tramos con ayuda del modelo
- Vuelve a pasar cada tramo por **el mismo parser determinista**
- **Solo acepta el resultado si la cobertura no empeora** (`isAtLeastAsGood`)
- Conserva tu prosa literal

Eso ataca la rotura 1 justo donde duele: la natación, con 10% de lectura
completa. Con la red de `isAtLeastAsGood`, el modelo no puede empeorar nada — a
lo sumo no ayuda.

**Dónde NO va el modelo:** en decidir la celda, en juzgar la progresión, en
poner una nota. Ahí no aporta y sí quita.

### Fase 6 — Persistir la progresión como objeto

**Aquí sí hace falta esquema nuevo, y por eso va la última.** Hoy una progresión
no existe como cosa: existen `workout_blocks` (celdas-nivel) y `workouts`
(peldaños). Una progresión de seis semanas que cruza niveles no tiene dónde
guardarse.

`progression_semantics` es el candidato natural —ya tiene `direccion`,
`volumenZona`, `esqueleto` (lo que no cambia), `perilla` (lo que sí, en tus
palabras), `linealidad`, `confianza`, `origen` y `flags`— pero está en
`workout_blocks`, es decir por celda-nivel, no por progresión. Y las 329 que
existen son **todas de origen `agente`**: ni una escrita por ti.

**No propongo migración.** Propongo que antes de tocar el esquema decidas qué es
una progresión en el modelo (fase 1, la pregunta gorda). Sin esa respuesta,
cualquier tabla nueva será la tabla equivocada.

---

## 6. Lo que hay que preguntarte

Separado en dos, como pediste.

### 6.1 Decisiones que solo puedes tomar tú

1. **¿Qué eje es una progresión de seis semanas?** ¿Seis niveles de una familia,
   seis variaciones de un nivel, o algo que hoy no tiene sitio? Todo el diseño
   cuelga de esto.
2. **El objetivo de la celda.** No hay dato que lo dé (43% de acierto con el
   mejor atajo, 0% desde el texto). ¿Prefieres elegirlo siempre a mano, o que el
   sistema proponga «el mismo objetivo que la última vez que pegaste algo en
   esta zona» y tú corrijas?
3. **Los topes por zona para la ley.** Nado Z6 tiene 100 m de tramo continuo y
   30 repeticiones, medidos. Faltan las otras 23 combinaciones. Son doctrina
   tuya y no se pueden inferir sin inventar.
4. **El hueco que rompe una secuencia.** He usado 21 días porque tu hueco típico
   es de 7. ¿Es el número correcto?
5. **Qué hacer con la descarga final.** El 56,6% de tus escaleras del catálogo
   no suben en el último paso (15,2% baja, 41,4% se queda plana). ¿El último
   peldaño de una progresión que baja es parte de la progresión, o es otra cosa
   que no debe contar para el recorrido?
6. **Las 329 semánticas escritas por el agente.** Ninguna es tuya. ¿Se revisan,
   se tiran, o se dejan marcadas como propuesta hasta que las mires?
7. **Los 54 casos de drift.** Están medidos y esperando. ¿Los quieres en
   pantalla, en un informe, o no los quieres?
8. **Qué es una alerta y qué es una nota.** ¿Prefieres que un peldaño no leído
   pare el proceso, o que siga adelante marcado y tú decidas?

### 6.2 Lo que ya se decide midiendo, y no hace falta preguntarte

- La **disciplina**, si pegas el CSV de TrainingPeaks (`WorkoutType`).
- La **zona**, con la regla «la más alta escrita»: 98,5% de acierto sobre los
  entrenos que la traen, 85,5% del total.
- El **nivel** como propuesta con margen: ±1 nivel el 84,7% de las veces.
- La **casilla** dentro de la celda: 96% de colocación, también con entrenos que
  la rejilla no ha visto.
- La **mecánica** de la escalera (densidad / consolidación / mixta / plana) y su
  recorrido de dureza.
- **Qué palancas se mueven** y en qué sentido.
- **Qué peldaños no se han leído** — y por tanto no se miden ni se cuentan.
- **Qué ley se incumple**, de las que tienen un número tuyo detrás.

---

## 7. El orden que propongo

| | Fase | Esquema | Modelo | Qué desbloquea |
|---|---|---|---|---|
| 1º | **0** — Tapar la mentira silenciosa | no | no | Que ninguna cifra de las siguientes fases sea falsa |
| 2º | **1** — La pantalla de pegar | no | no | El caso real de las seis. Enchufa `locateRung` |
| 3º | **2** — Detector de progresión | no | no | La pregunta 2, entera |
| 4º | **3** — Comprobador de ley + drift | no | no | La pregunta 3. Enchufa `checkLadderLaw` y `detectSemanticDrift` |
| 5º | **4** — Familia hermana | no | no | «Distinto» deja de sonar a «malo» |
| 6º | **5** — Segmentación asistida | no | **sí** | Sube el 10% de lectura en natación, con red |
| 7º | **6** — Persistir la progresión | **sí** | no | Después de que contestes la pregunta 1 de §6.1 |

Cinco de las siete fases no necesitan ni esquema ni modelo. Cuatro de ellas
consisten sobre todo en **enchufar código que ya está escrito, medido y con
test**: `locateRung`, `checkLadderLaw`, `detectSemanticDrift` y
`segment-workout-text`.

---

## Apéndice — Cómo reproducir cada cifra

```
npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json <script>
```

| Script | Qué mide |
|---|---|
| `scripts/eval/_prog-coordenada.ts` | Zona leída del texto contra la de la celda |
| `scripts/eval/_prog-zona-regla.ts` | Las tres reglas candidatas de zona |
| `scripts/eval/_prog-ley.ts` | Escalón, forma y vocabulario dentro del nivel |
| `scripts/eval/_prog-vivo.ts` | Los seis entrenos de prueba por el motor real |
| `scripts/eval/_prog-nuevo-medir.ts` | Objetivo, nivel, parseo del crudo, progresión |
| `scripts/eval/_prog-nuevo-medir2.ts` | La mentira silenciosa, vía de pegado, solo-descanso |
| `scripts/eval/_prog-nuevo-medir3.ts` | CSV real, trampa del calentamiento, correlaciones |
| `scripts/eval/_prog-nuevo-medir4.ts` | Aplanamiento, ley escrita, drift, escalón entre niveles |
| `scripts/eval/_prog-nuevo-medir5.ts` | Cobertura de la rejilla, peldaños nuevos, intrusos |
| `scripts/eval/_prog-shapecheck.ts` | La forma es literal: `/1'` no es `r=1’Z1` |
| `scripts/eval/_prog-freno.ts` | Cuántas escaleras no suben en el último paso |

Todos paginan con `.range()` — PostgREST corta en 1.000 filas y `.limit()` no lo
levanta.
