# ¿Debe la dureza mirar los bloques? Las 31 excepciones y los 264 empates

> **Encargo:** *«MIDE Y PROPÓN. NO CAMBIES LA DUREZA.»* — sacar una a una las
> parejas del caso limpio que contradicen su regla, entender los empates, y
> medir qué pasaría si la dureza mirara el eje de bloques.
>
> **Fecha:** 2026-08-28 · **Solo lectura.** No se ha escrito una fila en
> producción, no se ha tocado `lib/workouts/hardness.ts` ni ningún fichero de
> `lib/`. Todo sale de scripts `scripts/eval/_bloques-*.ts` reejecutables.

> [!IMPORTANT]
> **Aquí «bloque» significa lo que cuenta `bloquesDeEntreno`**: en cuántos
> trozos iguales queda partido UN entreno (`Bx(…)R=…`). No es su «bloque»
> —que es la `familia` del código— ni la fila de `workout_blocks` —que es UN
> nivel—. Es la tercera acepción, la que él usa en *«un entreno por bloques»*.
> Ver `docs/biblioteca/VOCABULARIO.md`.

---

## La respuesta en una línea

**No.** Meter los bloques en la dureza empeora sus escaleras con todas las
formas probadas, hunde la natación y rompe su propia ley de nado Z6. Y los 264
empates —que parecían el premio gordo— **no son un hueco donde su regla espere
a ser escuchada: cuando se les pregunta a SUS PROPIOS PELDAÑOS quién es más
duro, contestan lo contrario que su regla en 2 de cada 3.**

Lo que sí sale de la medición es otra cosa, y no la pedía el encargo: **el eje
que ordena esos empates ya está calculado, ya está exportado y ya lo usa la
rejilla — es `shapeContinuity`, y la dureza no lo mira.** Acierta el orden del
entrenador en el 81,3% de los empates (la regla de los bloques, en el 31,8%) y
es la única familia del barrido que SUBE ρ — en las tres disciplinas.

| | ρ eje A (327 escaleras) | Δ | acierto en los empates | escaleras nado·Z6 con escalón |
|---|---|---|---|---|
| **hoy** | **0,6407** | — | *no opina* | 8 de 38 |
| bloques, `A(w=0,2)` | 0,5623 | **−0,0784** | 31,8% | **1 de 38** |
| bloques, desempate mínimo `C(ε=0,01)` | 0,6270 | −0,0137 | 31,8% | 8 de 38 |
| **reparto, `E(w=0,5)`** | **0,6808** | **+0,0402** | **81,3%** | **14 de 38** |

---

## 0. Escepticismo previo (lo que se comprobó antes de medir nada)

- **Lo persistido está al día.** 3.416 entrenos, 3.406 medibles. Recalculando
  `measureHardness(structure, { cellZone })` fila a fila: **0 de 3.406** con
  `hardness` distinta de la de la base (>1e-6), 0 con `continuity` distinta, 0
  con `recovery_amount` distinto. El commit `695c6d8` dejó el catálogo
  sincronizado. Todas las cifras de aquí valen leídas de la base o recalculadas.
- **Todo paginado con `.range()`** de 1.000 en 1.000: PostgREST corta ahí y no
  avisa.
- **Las cifras del encargo se han movido un poco** (por ese mismo commit).
  Hoy, remedido:

  | | encargo | **hoy** |
  |---|---|---|
  | todas las parejas | 2.197 (1.323 · 396 · 478) → 77,0% | 2.197 (**1.329 · 393 · 475**) → **77,2%** |
  | el caso limpio | 645 (360 · 31 · 254) → 92,1% | **659** (**364 · 31 · 264**) → **92,2%** |
  | base ρ | 0,6350 · 328 escaleras | **0,6407 · 327 escaleras** |

  **Las 31 contradicciones son exactamente las mismas 31.** Los empates son
  264, no 254. Y el ρ de referencia de hoy es **0,6407**, no 0,6350: lo
  confirman los dos scripts que ya existían —`_dureza-tres-varas.ts`
  (0,6407 sobre 326/327) y `_dureza-una-sola-vara.ts` (0,6407)—. El 0,6350 es
  anterior a la resincronización. **Lo que importa aquí son las Δ, y todas
  están medidas contra el 0,6407 de hoy.**

### El hecho que gobierna todo lo que viene después

`measureHardness` deja `densityReliable = false` cuando el entreno mezcla
unidades (trabajo en metros, salida `c/1’` en segundos). En ese caso —lo dice
su propio código— **la dureza se apoya SOLO en la continuidad**:

- **1.526 de 3.406 filas (44,8%)** tienen la densidad no fiable.
- Por disciplina: **natación 683/768 (88,9%)** · carrera 781/1.898 (41,1%) ·
  ciclismo 62/740 (8,4%).
- En las 1.526, **`hardness` ≡ `continuity`** — comprobado: 1.526 de 1.526.

Esto convierte el filtro del caso limpio en una trampa: **exigir «misma
continuidad» a dos entrenos cuya dureza ES la continuidad es exigir que
empaten.** Vuelve en el §2.

---

## 1. Las 31 excepciones, clasificadas

### Primero: no son 31 hechos

| | parejas | textos distintos | escaleras | familias | coordenadas |
|---|---|---|---|---|---|
| contradicen | **31** | **17** | 22 | 9 | 6 |
| empatan | 264 | 170 | 37 | 14 | 9 |
| confirman | 364 | 269 | 88 | 41 | 10 |

Las 31 son **17 comparaciones**, y las dos más repetidas se llevan 12: la misma
pareja de textos replicada en ciclismo·Z8·genérico N1–N4 (8 parejas) y en
ciclismo·Z6·habilidad N3–N6 (4). El catálogo copia la escalera de nivel en
nivel, y el contador la cuenta una vez por nivel.

### El patrón, y es uno solo

**En 29 de las 31, el de MÁS bloques DESCANSA MENOS.** Δdescanso entre −60 s y
−700 s, y por tanto Δdensidad entre +0,004 y +0,167. **La dureza no está
ignorando los bloques: está viendo un descanso más corto y diciendo que eso
cuesta más.** Su regla supone «lo demás igual» y aquí lo demás no lo es — el
filtro iguala el volumen y la continuidad, pero **no iguala el descanso total**.

### Las tres clases

**Clase A — comparadas con dos varas distintas (2 parejas · 2 textos · toda
natación).** Una tiene densidad fiable y la otra no, así que una se mide con
densidad+continuidad y la otra solo con continuidad. Son las dos únicas con
Δdensidad NEGATIVA.

```
bl124 natación·Z6·habilidad N10 — 1.800 m
  v7 #620  B=3  d=0,600  c=0,167  r=1.200  fiable SÍ   h=0,2967
      «3x(300Z6 r=100Z1 + 200Z6 r=100Z1 + 100Z6)R=200Z1»
  v8 #628  B=2  d=0,692  c=0,167  r=800    fiable NO   h=0,1667  ← h = c
      «2x(2x300 Z6 r=100Z1 + 6x50 Z6C/1’) R=200 Z1»
```

No es un matiz suyo. Es el artefacto de `densityReliable`: al #628 se le apaga
la densidad porque lleva una salida `C/1’`, y al #620 no porque su descanso está
escrito en metros. **Dos peldaños de la MISMA escalera medidos con varas
distintas.** Se arregla midiendo la natación con ritmo, no tocando los bloques.

**Clase B — el «B=1» es falso (8 parejas · 6 textos · todo ciclismo·Z6).** El
peldaño «de menos bloques» es literalmente `2x(…)R’=10’PZ1` — dos bloques
escritos por él— y `bloquesDeEntreno` devuelve **1**:

```
bl151 ciclismo·Z6·activar N7 — 960 s
  v5 #1084 B=2  «2x(8x1’ cuesta 5-7% PZ6 r’= 45" PZ2) r’=10’PZ1»
  v1 #1058 B=1  «2x(4x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=3’))R’=10’PZ1»
                 ↑ dos bloques a la vista, contados como uno
```

**Con el B bien contado estas 8 parejas ni siquiera entrarían en la
comparación** (B=2 contra B=2). No son excepciones a su regla: son un fallo del
eje. Ver §5.

**Clase C — excepciones de verdad (21 parejas · 9 textos).** Y aquí SU PROPIO
ORDEN es el árbitro: dentro de una escalera, el `variation_index` mayor es el
peldaño más duro.

| | textos | parejas | dónde | qué dice su orden |
|---|---|---|---|---|
| **C1** | **6** | **18** | ciclismo Z8/Z6 · carrera Z6 | **le da la razón a ÉL** — la medida falla de verdad |
| **C2** | **3** | **3** | carrera Z5 mantenimiento | le da la razón a la MEDIDA — su regla no aplica ahí |

(Las dos parejas de la clase A también caen del lado de él; van contadas ahí y
no aquí, para no sumarlas dos veces. 2 + 8 + 18 + 3 = 31.)

*C1, el caso de cabecera* (4 parejas, ciclismo·Z6·habilidad N3–N6):

```
  v1  #787  B=3  d=0,308  r=1.620   h=0,2090   «3x(2x2’ … r’=2’) r’=5’PZ1»
  v2  #792  B=2  d=0,273  r=1.920   h=0,1985   «2x(3x2’ … r’=2’) r’=10’PZ1»
```
Él pone el de TRES bloques ANTES (más blando) y la medida lo pone después.
Mismo volumen, misma continuidad, mismos 2’ de descanso entre repeticiones: lo
único que cambia es **3 bloques con 5’ entre ellos contra 2 bloques con 10’**.
Él dice que trocear en tres ablanda; la medida dice que quitar 300 s de
descanso endurece. **Aquí sí hay un choque limpio entre su regla y la vara** —
y son 8 textos de 17, no 31 de 31.

*C2, el contraejemplo* (3 parejas, carrera·Z5·mantenimiento N1/N4/N5):

```
  v9 #1832 B=4  «4x(2’Z5 r=1’ +30"Z5)R=3’»       ← él lo pone el NOVENO
  v6 #1802 B=2  «2x(2x2’Z5 r=2’Z1 + 1’ Z5 r=1’) r=4’Z1»
```
Cuatro bloques y él lo coloca de los últimos. La regla enunciada diría lo
contrario. La medida acierta.

### Veredicto de la parte 1

**No son 31 contradicciones: son 6 comparaciones donde la vara y él discrepan
de verdad** (18 parejas, ciclismo y carrera), **2 donde se comparan dos varas
distintas** (natación), **6 donde el eje de bloques cuenta mal** (8 parejas), y
**3 donde su propio orden le da la razón a la medida.** Y en las 6 de verdad el desacuerdo
es siempre el mismo trueque: *él trocea y afloja el descanso a la vez; la vara
solo ve el descanso.* Ninguna de ellas pide un eje nuevo — piden que el
descanso entre bloques pese distinto que el descanso entre repeticiones, que es
una pregunta de doctrina y **es suya, no mía**.

---

## 2. Los 264 empates — y aquí el encargo se da la vuelta

### 2.1 Los empates están garantizados por el filtro

- **259 de 264 (98,1%)** son parejas con la densidad **NO fiable en las dos**.
- **259 de 264 son de natación** (4 ciclismo, 1 carrera).
- En esas 259 la dureza **es** la continuidad, y el caso limpio exige que la
  continuidad sea igual. **El empate no es que la vara calle: es que el filtro
  le tapó el único ojo que le quedaba.**

Las 264 salen de **37 escaleras**, y cinco de ellas (bl105–bl108, bl114) ponen
20 parejas cada una: son el mismo bloque de natación·Z6 replicado por niveles.

### 2.2 La dirección: sus peldaños dicen lo contrario que su frase

Su `variation_index` es el orden que dio ÉL: el peldaño posterior es el más
duro. Preguntándole a él quién es más duro en cada empate:

| juez | «el de MENOS bloques es más duro» (= su regla) |
|---|---|
| las 264 parejas | **84 / 264 = 31,8%** |
| deduplicado por texto (170) | 60 / 170 = **35,3%** |
| solo peldaños CONSECUTIVOS (65) | 28 / 65 = **43,1%** |
| **una escalera = un voto** (37) | **17 a favor · 20 en contra** |

Los cuatro jueces están por debajo del 50%. Y para calibrar: en las **364**
parejas que la dureza YA resuelve a favor de su regla, su orden coincide el
**84,1%** (86,4% mirando solo peldaños consecutivos). **El contraste es el
resultado**: donde la dureza opina, coincide con él 8 de cada 10; donde empata,
la regla de los bloques acierta 3 de cada 10.

**Deshacer los 264 empates «a favor de su regla» sería equivocarse unas 180
veces contra su propio orden.**

### 2.3 Lo que SÍ los ordena

| criterio | acierta su orden | consecutivos |
|---|---|---|
| **`shapeContinuity` = 1 / piezas efectivas** | **81,3% (196/241)** | **71,7% (43/60)** |
| nº de piezas | 78,4% (185/236) | — |
| B — la regla AL REVÉS (más bloques = más duro) | 68,2% (180/264) | — |
| 1/B — su regla | 31,8% (84/264) | 43,1% (28/65) |
| densidad medida aunque no sea fiable | 33,0% (70/212) | 43,2% (19/44) |
| −descanso contado | 33,0% (70/212) | — |

**`shapeContinuity` no es un invento mío: lo calcula `hardness.ts`, lo exporta,
y es la COORDENADA DE FILA de la matriz de una celda.** Y el propio docblock de
`continuity` avisa de por qué hace falta:

> *«Es un MÁXIMO: solo mira el trozo mayor y no ve cómo está repartido el
> resto. […] Ver `effectivePieces` para la discusión y para la medida que sí ve
> el reparto.»*

Los empates son exactamente eso: dos entrenos con **el mismo trozo mayor** y
**distinto reparto del resto**.

```
bl105 natación·Z6 N1 — 600 m · los dos h = 0,1667 (= continuidad = 100/600)
  B=3 #46  6 piezas de 100        «3x(2x100Z6 C/2’15)R=100Z1»
  B=1 #11  3 de 100 + 6 de 50     «3x100Z6 C/2’15 r=100Z1 + 6x50Z6 C/1’30»
```
El de tres bloques está hecho de piezas más grandes. Él lo pone después. La
regla de los bloques diría que es más blando; el reparto dice que es más duro,
y él está de acuerdo con el reparto.

**Su frase no es falsa: está incompleta.** «Un entreno por bloques es menos duro
que uno completo» es cierta a igualdad de todo lo demás — pero en SUS escaleras
el troceo en bloques viene casi siempre acompañado de piezas más grandes, y el
tamaño de la pieza manda.

---

## 3. Las formas, medidas

Cuatro familias que miran los bloques, más un control y la familia del reparto.
`d` = densidad, `c` = continuidad, `B` = `bloquesDeEntreno`, `sc` =
`shapeContinuity`. Pesos de hoy: 0,3·d + 0,7·c (la densidad cae si no es fiable).

| clave | forma |
|---|---|
| **A(w)** | `1/B` como TERCER EJE, siempre: `(d·0,3 + c·0,7 + (1/B)·w) / (0,3+0,7+w)` |
| **B(w)** | `1/B` **solo** cuando la densidad no es fiable (rellena el hueco) |
| **C(ε)** | desempate mínimo: `(1−ε)·dureza + ε/B` |
| **D(λ)** | *control sin bloques*: usar la densidad no fiable con peso `λ·0,3` |
| **E(w)** | *el reparto* como tercer eje: `(d·0,3 + c·0,7 + sc·w) / (0,3+0,7+w)` |
| **G(w)** | el reparto como tercer eje **solo** cuando la densidad no es fiable |
| **F** | sustituir `c` por `sc` con los mismos pesos |

### 3.1 Los empates y las contradicciones

| forma | empates que deshace (de 264) | a favor de su regla | en contra | **acierta SU ORDEN** | de las 31 arregla | ρ eje A | Δρ |
|---|---|---|---|---|---|---|---|
| **hoy** | 0 | — | — | — | — | **0,6407** | — |
| C(ε=0,01) | 264 | 264 | 0 | 31,8% | 4 | 0,6270 | −0,0137 |
| C(ε=0,05) | 264 | 264 | 0 | 31,8% | 16 | 0,6233 | −0,0174 |
| A(w=0,1) | 264 | 264 | 0 | 31,8% | 28 | 0,5911 | −0,0496 |
| A(w=0,2) | 264 | 264 | 0 | 31,8% | 30 | 0,5623 | −0,0784 |
| A(w=0,5) | 264 | 264 | 0 | 31,8% | 30 | 0,5316 | −0,1091 |
| A(w=1) | 264 | 264 | 0 | 31,8% | 31 | 0,5297 | −0,1109 |
| B(w=0,2) | 259 | 259 | 0 | 31,3% | 1 | 0,5833 | −0,0574 |
| B(w=1) | 259 | 259 | 0 | 31,3% | 2 | 0,5550 | −0,0857 |
| D(λ=0,5) *control* | 212 | 125 | 87 | 33,0% | 0 | 0,6284 | −0,0123 |
| D(λ=1) *control* | 212 | 125 | 87 | 33,0% | 2 | 0,6220 | −0,0187 |
| **E(w=0,1)** | 241 | 100 | 141 | **81,3%** | 4 | **0,6621** | **+0,0214** |
| **E(w=0,5)** | 241 | 100 | 141 | **81,3%** | 6 | **0,6808** | **+0,0402** |
| **E(w=1)** | 241 | 100 | 141 | **81,3%** | 8 | **0,6845** | **+0,0438** |
| **G(w=0,7)** | 239 | 99 | 140 | **81,6%** | 0 | **0,6647** | **+0,0240** |
| F (sustituir) | 241 | 100 | 141 | 81,3% | 7 | 0,6602 | +0,0195 |

**Léase la fila A(w=0,2):** deshace los 264 empates, los 264 «a favor de su
regla»… y se equivoca contra su propio orden en 180 de ellos, mientras hunde ρ
de 0,6407 a 0,5623.

**Léase la fila E(w=0,5):** deshace 241, y 141 de ellos **EN CONTRA** de la
regla enunciada — pero acertando el orden del entrenador el 81,3% de las veces,
y subiendo ρ a 0,6808. **Es la tensión central de este informe: obedecer su
frase y obedecer sus peldaños llevan a sitios opuestos.**

### 3.2 Escalera a escalera

En **219 de las 327** escaleras del eje A el número de bloques varía entre
peldaños; en las otras 108 ninguna forma puede cambiar nada.

| forma | ρ en las 219 | escaleras que MEJORAN | que EMPEORAN | peor caída |
|---|---|---|---|---|
| hoy | 0,6519 | — | — | — |
| C(ε=0,01) | 0,6316 | 69 | 59 | −0,79 |
| A(w=0,2) | 0,5351 | 48 | **145** | −0,79 |
| A(w=1) | 0,4864 | 42 | **151** | −1,18 |
| B(w=0,2) | 0,5662 | 34 | 87 | −0,79 |
| **E(w=0,5)** | **0,7064** | **157** | 33 | −0,12 |
| **E(w=1)** | 0,7098 | 159 | 34 | −0,22 |
| **G(w=0,7)** | 0,6877 | 85 | 24 | −0,12 |

Las formas con bloques no solo bajan la media: **rompen 3 escaleras por cada
una que arreglan, y la peor cae 1,18 puntos de ρ** (de casi perfecta a
invertida). El reparto va al revés: 5 arregladas por cada rota y la peor cae
0,12.

### 3.3 Por disciplina (¿lo trae una sola?)

| disciplina | escaleras (≥8) | hoy | A(0,2) | E(0,5) | E(1) | G(0,7) |
|---|---|---|---|---|---|---|
| natación | 68 | 0,5504 | **0,3231** | 0,6263 | 0,6295 | 0,6296 |
| ciclismo | 73 | 0,2795 | 0,3014 | 0,3330 | 0,3459 | 0,2795 |
| carrera | 186 | 0,8135 | 0,7507 | 0,8354 | 0,8357 | 0,8267 |
| **TODAS** | 327 | **0,6407** | **0,5623** | **0,6808** | **0,6845** | **0,6647** |

**El eje de bloques destroza la natación** (−0,23) — la única disciplina donde
prometía arreglar algo, porque es donde la densidad está apagada. **El reparto
mejora las tres.** No lo trae una sola.

---

## 4. Qué se rompería

Sobre las **475 escaleras** del catálogo (bloques con ≥2 peldaños medibles):

| forma | escaleras con `hardness_span` distinto | Δspan mediano | veredicto de salud que cambia | mecánica que cambia | escaleras que reordenan por dureza | peldaños que se mueven |
|---|---|---|---|---|---|---|
| C(ε=0,01) | 333 | 0,0042 | **1** | 0 | 87 | 326 |
| A(w=0,2) | 333 | 0,0758 | **53** | 0 | 190 | 1.130 |
| A(w=1) | 333 | 0,2231 | **135** | 0 | 193 | 1.246 |
| B(w=0,2) | 168 | 0,0981 | 36 | 0 | 119 | 798 |
| **E(w=0,5)** | 211 | 0,0138 | **25** | 0 | 179 | 649 |
| **E(w=1)** | 211 | 0,0207 | 34 | 0 | 192 | 791 |
| **G(w=0,7)** | **36** | 0,0185 | **1** | 0 | 95 | 357 |

Y consumidor a consumidor:

- **`hardness_span`** (`workout_blocks`, lo pinta la rejilla y lo lee
  `select-rung-by-hardness`): se mueve en 36–333 escaleras según la forma. Es
  el daño principal de cualquier cambio, y **exige un backfill del catálogo
  entero**: `hardness` está persistida en 3.406 filas.
- **`progression_mechanic`: CERO cambios, y no por suerte.** Sale de
  `classifyProgressionMechanic(densidades, continuidades)` — ninguna de estas
  formas toca la densidad ni la continuidad, solo cómo se combinan.
- **Veredictos de `lib/salud/`**: `classifyLadderHealth` cambia en 1 escalera
  con `C(ε=0,01)` o `G(0,7)`, en 25 con `E(0,5)` y en **135 con `A(w=1)`** (los
  umbrales `planaMax = 0,02` y `sanaMin = 0,20` son sensibles al span).
  La comprobación `dureza-maxima-siendo-series` se queda en **18 con todas las
  formas** (una dureza de 1,000 exige un solo trozo continuo, y entonces
  `1/B = 1` y `sc = 1` también).
- **`select-rung-by-hardness`**: ordena los peldaños por `hardness` y calcula
  `cellSpan`. Reordena entre 87 y 193 escaleras. **Es donde el plan cambia de
  entreno.**
- **La rejilla (`lib/library/matriz-celda.ts`): 0 casillas se mueven.** Lee
  `density`, `continuity`, `shapeContinuity`, `unit` y `recoverySeconds` de
  `measureHardness`, pero **no lee `hardness`** — lo dice su propio comentario
  (línea 1108) y lo confirma el grep. El eje de bloques que ya está en
  producción es el de la rejilla, y vive fuera de la dureza.
- **`lib/library/nado-z6-ladder-law.ts`** — su ley del escalón de nado Z6 (el
  peor de los peldaños 1–3 por debajo del mejor de los 4–10), sobre las 38
  escaleras de nado·Z6 con ≥8 peldaños:

  | forma | con escalón | sin escalón |
  |---|---|---|
  | hoy | 8 | 30 |
  | **A(w=0,2)** | **1** | **37** |
  | E(0,5) / E(1) / G(0,7) | **14** | 24 |

  **El eje de bloques deja su propia ley en pie 1 vez de 38.**
- Consumidores que también leen `hardness` y no se han medido uno a uno:
  `lib/ai/rung-generator.ts` (dureza objetivo + el texto de reintento, que hoy
  dice literalmente *«menos trozos y/o menos descanso»* — con un tercer eje esa
  frase queda incompleta), `lib/library/ladder-bars.ts` (las barras que se
  pintan), `lib/ai/alternative-tools.ts`, `lib/ai/library-context.ts`,
  `lib/ai/sessions-helper.ts` (`brick_hardness`).

---

## 5. Un defecto del propio eje de bloques (y ya está en producción)

**127 entrenos suyos escriben `Nx(…) R=…` y `bloquesDeEntreno` devuelve 1.**
127 de 127, el 100% de los que tienen esa forma.

La causa no es el eje: es **dónde cuelga el parser la recuperación final**. Con
la misma notación:

```
#1303  «2x(10x1’ cuesta 5-7% PZ6 r’= 45" PZ2) r’=10’PZ1»
   repeat x2 → [ repeat x10 → …,  rest 600s ]      la R va DENTRO   → B = 2
#1265  «2x(5x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=3’))R’=10’PZ1»
   repeat x2 → [ repeat x5 → … ]
   rest 600s                                        la R va FUERA    → B = 1
```

`bloquesDelNivel` mira el nivel más externo que tenga recuperación entre
bloques; cuando el `rest` queda arriba, ese nivel es el raíz y `veces = 1`. La
regla es correcta — **la entrada no lo es**.

Muestras: `3x(50 c/45"+ 25/Z8)/400Z1` (#221, #284) · `4x(50 c/45"+ 25/Z8)/500Z1`
(#350, #426) · `2x(350 r=100Z1 + 250 r=100Z1 + 200)R=200Z1 (95%RZ6)` (#372) ·
`2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=5’) en llano` (#649).

**Esto afecta HOY a la rejilla**, que ya usa `bloquesDeEntreno` como cuarto eje
(`matriz-celda.ts:1165`), y afectaría por partida doble a cualquier dureza que
lo mirara. **Es un arreglo de datos, no de doctrina** — pero toca el parser, y
ahí hay otro agente trabajando: **queda solo reportado, no tocado.**

---

## 6. Recomendación

### 6.1 NO meter los bloques en la dureza. Con estos números, no.

1. **Todas las formas bajan ρ.** La menos dañina (`C(ε=0,01)`, un desempate
   simbólico) cuesta −0,0137 y solo endereza 4 de las 31. La que de verdad
   impone su regla (`A(w≥0,2)`) cuesta **−0,08 a −0,11** y rompe 145–151
   escaleras.
2. **La dirección de los empates está en contra.** Su propio orden respalda la
   regla en el 31,8% de los 264 (43,1% con el juez estrecho; 17 escaleras a
   favor y 20 en contra). Deshacerlos «a favor» es equivocarse ~180 veces.
3. **Hunde la natación**, que era justamente donde prometía servir:
   0,5504 → 0,3231.
4. **Rompe su propia ley de nado Z6**: de 8 escaleras con escalón a 1.
5. **Y el eje no está listo**: 127 entrenos con el B mal contado (§5), 6 de
   ellos dentro de las 31 excepciones que la propuesta pretendía arreglar.

### 6.2 Lo que sí dicen los números, y es una PREGUNTA para el entrenador

**El eje que ordena los empates ya existe y la dureza no lo mira.** Añadir
`shapeContinuity` como tercer eje (`E(w)`, `G(w)`) es la única familia del
barrido que sube ρ, y lo hace en las tres disciplinas.

**Pero no se puede aplicar sin preguntarle**, porque hay una contradicción
honesta que solo él puede resolver:

> **`E(w)` acierta el 81,3% de sus empates deshaciéndolos, en 141 de 241,
> EN CONTRA de su frase.** Dice que el entreno partido en más bloques es MÁS
> duro cuando sus piezas son más grandes — y sus propios peldaños le dan la
> razón.

La pregunta a trasladarle, en sus palabras y sin jerga:

> *«Cuando dices que un entreno por bloques es menos duro que uno completo,
> ¿lo comparas con el mismo entreno seguido —las mismas piezas, sin cortar— o
> con cualquier otro del mismo volumen? Porque en tu catálogo, cuando partes en
> bloques sueles usar piezas más grandes, y ahí tus propios peldaños dicen que
> el partido es el más duro. Ejemplo: en natación·Z6·N1, tu `3x(2x100 C/2’15)
> R=100` (seis cienes en tres bloques) lo pones DESPUÉS de `3x100 C/2’15 r=100
> + 6x50 C/1’30` (que va de una tirada). ¿Cuál de los dos te parece más duro?»*

Y una segunda, para las 6 excepciones reales del §1:

> *«`3x(2x2’ r’=2’) r’=5’` contra `2x(3x2’ r’=2’) r’=10’`: el mismo trabajo, el
> mismo descanso entre repeticiones, y solo cambia si son tres bloques con 5’
> entre ellos o dos con 10’. Tú pusiste el de tres primero. ¿Un minuto de
> descanso entre bloques descansa MÁS que un minuto entre repeticiones?»*

**Si dijera que sí**, la respuesta no es un eje de bloques: es **ponderar el
descanso entre bloques dentro de la densidad**, que ya está separado y contado
(`recuperacionEntreBloques`, `matriz-celda.ts`). Eso es medible con el mismo
arnés y **no toca ni la definición de la dureza ni sus dos ejes.**

### 6.3 Los dos arreglos que no son de doctrina

1. **Los 127 con el B amputado** (§5). Es la entrada, no la regla. Afecta ya a
   la rejilla en producción. Requiere tocar el parser → **coordinar con el otro
   agente**.
2. **La densidad de natación.** `measureHardness` ya acepta
   `swimPaceSecondsPer100` y la rejilla ya sabe sacar el ritmo de la celda
   (`ritmoDeZonaParaCelda`), pero **ningún camino de persistencia lo pasa**:
   `computeWorkoutHardnessPatch` ni siquiera tiene el parámetro. Por eso el
   88,9% de sus nados se mide con un solo eje. **Esto explica los empates mucho
   mejor que los bloques** — y su propio docblock avisa de que activarlo es
   todo-o-nada («o todo el catálogo se mide con ritmo o ninguno»). Es la
   decisión con más recorrido que sale de esta medición, y también es suya.

### 6.4 Si hubiera que mover algo hoy, la opción más barata

`G(w=0,7)` — el reparto **solo** donde la densidad no es fiable:
ρ 0,6407 → **0,6647**, mejora las tres disciplinas, **36 escaleras cambian de
span** (contra 211 de `E`), **1 veredicto de salud cambia**, la mecánica no se
mueve, la rejilla no se mueve, y la ley de nado Z6 pasa de 8 a 14 escaleras con
escalón. **Aun así no lo aplicaría sin su respuesta a §6.2**: cambiar la dureza
cambia qué entreno sale en el plan, y eso es doctrina.

---

## 7. Lo que NO está medido

- **`variation_index` como orden de dureza es una aproximación.** Sus escaleras
  frenan al final (el 82% acaba con descarga), así que comparar el peldaño 2 con
  el 10 puede engañar. Por eso todas las cifras de dirección se dan también
  **solo con peldaños consecutivos**, y el resultado no cambia de signo (31,8% →
  43,1%).
- **Los pesos 0,3/0,7 no se han recalibrado.** Añadir un tercer eje debería
  llevar un barrido conjunto de los tres pesos; aquí el tercero se añade
  renormalizando y los dos viejos mantienen su proporción. **Un barrido 3D
  podría dar más que el +0,044 de `E(w=1)`.**
- **El eje B (cruzando niveles) sigue roto y ninguna forma lo arregla**: hoy
  −0,5567, con las formas entre −0,55 y −0,65. Es esperable —`hardness` está
  definida a volumen constante— y está explicado en `_dureza-eco-o-tss.md`.
- **1.526 filas (44,8%) llevan la densidad no fiable persistida como hecho**, y
  el 90% del nado con ella. Cualquier comparación entre un entreno fiable y uno
  no fiable **compara dos varas distintas** (es la clase A del §1). Está dicho
  en cada cifra donde importa.
- No se ha medido cuánto cambiaría el **plan real** de las 38 semanas: solo
  cuántas escaleras reordenan.

---

## Cómo reproducir

```bash
npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/_bloques-excepciones.ts
npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/_bloques-en-la-dureza.ts
npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/_bloques-robustez.ts
npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/_bloques-controles.ts
npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/_bloques-sonda-forma.ts
```

| script | qué mide |
|---|---|
| `_bloques-datos.ts` | carga común paginada + las 7 familias de formas |
| `_bloques-excepciones.ts` | sincronía BD↔recálculo · el caso limpio · las 31 con su texto · anatomía de los empates |
| `_bloques-en-la-dureza.ts` | el barrido completo · escalera a escalera · qué se rompe |
| `_bloques-robustez.ts` | deduplicación · su orden como árbitro · qué criterio ordena los empates |
| `_bloques-controles.ts` | estabilidad del eje (los 127) · por disciplina · consumidores concretos |
| `_bloques-sonda-forma.ts` | los árboles de `structure` de los casos citados |

Ninguno escribe. Ninguno importa nada de `lib/` que no sea de solo lectura.
