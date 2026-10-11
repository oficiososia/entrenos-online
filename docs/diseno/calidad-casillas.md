# Por qué las casillas no son las suyas

> [!IMPORTANT]
> **Repasado el 2026-08-24. Este documento NO se retira** — lo cita código de producción
> (`lib/ai/cell-matrix-generator.ts:892` apunta a la tabla de §2 y
> `lib/library/anclas-de-celda.ts:10` a §0). Pero **su plan por fases ya no dice lo que
> está pendiente**, y leerlo como tal lleva a rehacer lo hecho:
>
> | Fase | Qué dice aquí | Qué pasó de verdad |
> |---|---|---|
> | **0.1 · 0.2** descanso de nado en tiempo | por hacer | **HECHO** — `902e374` + `3d89daa`; el 93,8% del nado ya va en tiempo |
> | **0.3** colapsar duplicados | «quita el 52,1%» | **la cifra murió**: `902e374` los dejó en 6. La frase sobre `casillasRepetidas` sin llamante en el camino de lectura **sigue siendo literal y cierta** |
> | **0.4** ordenar por continuidad real | por hacer | **sigue abierto** |
> | **1** volver la fila a continuidad | «no lo cambio sin que él lo confirme» | **lo confirmó, EN CONTRA** (`0be5f74`; y `902e374`: «el eje de fila NO se toca»). No está pendiente: está **decidida y descartada** |
> | **2** la forma compuesta | por hacer | **HECHA** — la tabla pieza→salida ya la lee el camino que él mira (`8c6eccf`), la plantilla de series y sus `R=` salen de `anclas-de-celda.ts` (`4a953ef` + `e512d6e`), y la forma se soltó (`4a953ef`). Solo el punto 3 se resolvió al revés de como está escrito: **con modelo**, no con aritmética sin coste |
> | **3.1 · 3.3** caja de volúmenes · rechazar con memoria | por hacer | **HECHAS** — `4a953ef` y `e512d6e`, con su migración aún sin aplicar |
> | **3.2** pintar la columna nueva con `esNueva` | por hacer | **sigue abierto**: `esNueva` no tiene ni un consumidor en la interfaz |
>
> Caducaron también, por los mismos commits, las cifras de §1 y §2 sobre lo que hace hoy
> la rejilla: los «4.636 de 4.681» en metros, los «11.160» duplicados, «su casilla es una
> serie, no una secuencia», el modelo `gpt-5-mini` y la tabla de costes de §7.
>
> **Lo que NO caduca, y es por lo que este documento sigue aquí:** todo lo medido sobre
> SUS peldaños — la recuperación en tiempo por disciplina, su gramática del ciclo, la
> tabla pieza→salida con el 96,1% de cuota, la plantilla `3x( pieza larga + pieza corta )`
> y la tau de Kendall. Eso es lo que sostienen los dos ficheros de producción que lo citan.
>
> **Aviso de vocabulario:** donde este documento dice «bloques encadenados» (§2, §5 y la
> pregunta de §8) se refiere a lo que él llama **series enganchadas**. Su «bloque» es la
> `familia`, no eso. La pregunta de §8 está escrita con su palabra al revés.

**Investigación, 2026-08-21.** Ningún cambio en el motor. Todo lo que sigue está
medido sobre los **3.416 peldaños** del catálogo (paginado con `.range()`, no con
`.limit()`) y sobre su corpus crudo de TrainingPeaks (703 entrenos con
descripción, `C:\Users\migue\Desktop\historico-tp`). Los scripts son de solo
lectura y están en `scripts/eval/_calidad-*.ts`.

Antes de nada, la comprobación que valida todo lo demás: **las cuatro casillas
que pegó salen literalmente de la rejilla de hoy**, reconstruida fuera de la
aplicación. `24x25Z6 r≈45 m` es la fila 3 columna 1; `1x50Z6 + 22x25Z6 r≈43 m`
la fila 2 columna 1; `8x50Z6 + 10x25Z6 r≈106 m` la fila 1 columna 2;
`12x75Z6 r≈129 m` la fila 8 columna 5. No estamos mirando otra cosa.

---

## 0. ¿Qué agente de IA estamos usando? — Ninguno en lo que él está mirando

Hay **dos caminos** y solo uno pasa por un modelo.

**El que él ve** — abrir la celda y que aparezca la rejilla:

```
CellMatrixPanel → proponerMatrizCelda (app/(app)/library/cell-matrix-actions.ts)
                → construirMatrizCelda (lib/library/matriz-celda.ts)
                → validShapes / mejorCompuesta (lib/workouts/cell-matrix.ts)
```

Verificado: los cuatro ficheros tienen **cero** apariciones de `generateText`,
`generateObject`, `streamText`, `modelFor(` y `recordAiUsage`. Lo único que
importan de `lib/ai/` son dos funciones puras (`continuousCapFor`,
`zonePaceSecondsPer100`) y una constante. **Las casillas que le molestan son
aritmética: enumerar `repeticiones × pieza` que sumen el volumen, más las
compuestas `a×p + b×q`.**

**El otro** — el botón «crecer la rejilla», enchufado hoy mismo (commit
`4cd5bb9`, 2026-08-21):

```
CrecerRejillaDialog → cell-matrix-write-actions.ts → lib/ai/cell-matrix-generator.ts
```

Ése **sí** llama a un modelo: `gpt-5-mini` (`lib/ai/model-config.ts:122`, tarea
`workout_ladder`), registra el coste en `ai_usage` y verifica lo que devuelve. 28
llamadas registradas en toda su vida.

**Pero ese modelo no puede arreglar esto tal como está**, y ésta es la parte
importante: su propio prompt le prohíbe tocar la forma —
*«NO CAMBIES LA FORMA. Ni las repeticiones, ni los metros por repetición, ni la
zona»*. La forma se la sigue dando `validShapes`. **El modelo solo escribe el
recupero.** Enchufarlo a la vista no cambiaría ni una de las cuatro casillas que
él pegó.

---

## 1. El descanso: tiene razón, y el error es más concreto de lo que parece

### Lo que él escribe, contado

Contado sobre el texto crudo, quitando **primero** las salidas para que un `C/1'45`
no se cuele como si fuera una recuperación en tiempo (ése es exactamente el error
que ya dio un «76%» falso esta semana), y tecleando los **dos** apóstrofos: en el
catálogo el tipográfico `’` aparece **957** veces y el recto `'` solo **20**.

| población | salidas `c/` (tiempo) | recup. en DISTANCIA | recup. en TIEMPO | **en tiempo** |
|---|---:|---:|---:|---:|
| carrera (1.898) | 0 | 8 | 2.836 | **99,7%** |
| ciclismo (750) | 0 | 0 | 231 | **100%** |
| natación (768) | 804 | 471 | 328 | **70,6%** |
| natación Z6 (388) | 458 | 367 | 170 | **63,1%** |
| su corpus crudo de TP, Swim (229) | 74 | 19 | 509 | **96,8%** |
| su corpus crudo de TP, Run + Bike (375) | 0 | 0 | 198 | **100%** |

**«Deberían ser por tiempo la mayoría» queda confirmado en las tres disciplinas.**

### Pero salida y recuperación no son lo mismo, y ahí está el fallo real

Separadas por el parser (que ya las distingue: `send_off_s` contra `rest`):

| población | dentro de la serie | entre bloques | salidas `c/` |
|---|---|---|---|
| carrera | 100% tiempo | 100% tiempo | ninguna |
| ciclismo | 94,3% tiempo | 84,7% tiempo | ninguna |
| natación | 51,4% tiempo | **96,9% distancia** | 820, en 501 entrenos (65,2%) |
| natación Z6 | 33,7% tiempo | **100% distancia** (63 de 63) | 468, en 255 entrenos (65,7%) |

Su gramática de natación es nítida y la rejilla la ignora entera:

- **dentro de la serie** manda el CICLO, y lo escribe en TIEMPO: `C/30"`, `C/1'`, `C/1'45`;
- **entre bloques** pone una recuperación nadada, y ésa sí va en METROS: `R=200Z1`.

En la celda del caso lo cumplen **los diez peldaños, sin una excepción**.

Y lo que hace la rejilla hoy: en natación, **4.636 de 4.681 casillas** escriben el
descanso **en metros** con la marca `r≈`. Es decir, coge lo que él escribe como
ciclo en tiempo, lo convierte a metros, y lo pinta con la notación que él reserva
para otra cosa.

### El número exacto, con su propio peldaño

Celda del caso, ritmo de Z6 para N10 = **56,1 s/100 m**. Peldaño #3:

```
3x(6x50Z6 C/1’) R=200Z1
```

| | |
|---|---|
| recuperación total que mide el motor | **1.625 m** |
| de la salida `C/1'` | 1.025 m |
| de las tres `R=200Z1` | **600 m** |
| `descansoRelativo` = 1.625 / 900 | 1,806 |
| lo que pinta la casilla sobre una pieza de 25 | **`r≈45 m`** → equivale a `C/39"` |
| solo con la parte de la salida | 28 m → **`C/30"`** |

**`C/30"` es literalmente lo que él escribe para los 25 en esa celda.** El motor
tiene el número bueno dentro y lo estropea al sumarle la recuperación de bloque y
repartirla entre todas las repeticiones. Pasa igual en #2 (28 m → `C/30"`) y en
#6, #7 y #8 (26 m → `C/29"` contra su `C/30"`). En #9 y #10 la `R=` ya es más de
la mitad del total (900 m de 1.765 y de 1.684).

**Dos defectos, no uno:** (a) la unidad y la notación están cambiadas, y (b) se
mezclan dos descansos de periodicidad distinta —uno por repetición y otro por
bloque— y se reimprime la suma como si fuera todo por repetición.

---

## 2. La estructura: sus entrenos son compuestos y los nuestros son planos

Medido con la misma vara en los dos lados.

| | sus peldaños de natación Z6 (388) | las casillas de la rejilla (21.419) |
|---|---|---|
| bloques encadenados | media **1,38** — 76% uno, 9% dos, **14% tres** | **siempre 1** |
| piezas distintas | media **1,88** — 31% una, **50% dos, 19% tres** | media 1,43 — 56,8% uniformes, 43,2% compuestas (**tope: 2**) |
| salidas distintas | media **1,16** — 26% una, **29% dos, 11% tres** | **0** |
| recuperaciones distintas | media 1,35 | 1 número |

En la celda del caso la diferencia es aún mayor: **8 de 10** peldaños con dos o
tres piezas, **3 de 10** con tres bloques encadenados, y **dos salidas distintas
de media**. Sus formas reales:

```
#1  6x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 6x50Z5 C/1’     3 bloques · 2 piezas · 2 salidas
#4  3x100z6 C/1’45 R=200Z1 + 6x50Z6 C/1’ R=150Z1 + 12X25Z6 C/30"  3 bloques · 3 piezas · 3 salidas
#7  3x(100Z6 C/1’45 + 2x50Z6 C/1’ + 4x25Z6 C/30")R=200Z1          1 repeat · 3 piezas · 3 salidas
```

La rejilla no tiene forma de expresar ninguno de los tres. Su casilla es **una
serie**, no una secuencia.

### «Todo son series de 25»

Matizado: en toda la natación, la rejilla reparte 21,5% de trozos de 25 m, 29,5%
de 50, 21,5% de 100 y 15,0% de 75. **No es literalmente todo 25.** Pero él está
mirando las filas de arriba, que son las de menos densidad, y ahí sí: de las 12
casillas de la primera columna de su celda, **7 llevan trozos de 25**. La
aritmética no tiene otra manera de bajar la continuidad que multiplicar trozos
pequeños.

Y de paso: **27,4% de las casillas (5.875) usan una pieza que él no escribe en esa
celda**, y le pasa a **263 de las 472 celdas (55,7%)**. El `12x75Z6` que pegó es
justo eso — en su celda escribe 25, 50 y 100.

---

## 3. El orden de las filas: tiene razón, y hay tres cosas rotas a la vez

### (a) La densidad no reproduce su orden mejor que la continuidad sola

Tau de Kendall entre el orden en que él escribe su escalera (`variation_index`) y
cada candidato de eje, sobre **325 celdas** con al menos 4 peldaños ubicados:

| eje | tau media | celdas donde sube | donde baja |
|---|---:|---:|---:|
| **continuidad sola** | **0,581** | 260 | 33 |
| densidad (lo de hoy) | 0,567 | 277 | 38 |
| volumen | 0,307 | 178 | 64 |
| descanso relativo | −0,429 | 29 | 209 |

Meter el descanso en la coordenada de fila —la revisión del 2026-08-19— **no
mejoró la correspondencia con sus escaleras: la empeoró un poco.** Y el
descanso relativo sale con tau **−0,43**: sus escaleras suben recortando el
descanso, que es información buena, pero como coordenada de fila va en contra.

### (b) Lo que se ve no está ordenado

La fila se ordena por su densidad NOMINAL, pero lo que se pinta es una FORMA, y a
esa forma solo se le exige caer dentro de la banda de ±15% de la fila. Resultado,
sobre **18.984 pares de casillas vecinas** en una columna:

- **25,1%** tienen la **misma continuidad** — a la vista son indistinguibles;
- **12,8%** están **invertidos**: la de arriba es MENOS fraccionada que la de abajo;
- 6,9% invertidos también por la densidad real de la casilla.

**Casi cuatro de cada diez pares consecutivos no se leen como una progresión.**

Su ejemplo, exacto: la fila 2 (`1x50Z6 + 22x25Z6`, continuidad nominal 0,0463)
va encima de la fila 3 (`24x25Z6`, 0,0556). Pero las casillas de verdad miden
0,0451 y 0,0417 — **la de arriba es menos fraccionada que la de abajo**. Tiene
razón y el motivo no es el que parecía: no es que el descanso (43 contra 45)
desempate mal, es que la casilla que ocupa la fila no tiene la continuidad de la
fila.

### (c) La mitad de las casillas son duplicados

De las 21.419 casillas, **11.160 (52,1%) son un duplicado literal** de otra de su
misma columna. **62,8% de las columnas** tienen al menos una repetida.

De los 11.300 pares duplicados:

- **65,6%** son dos filas con la **misma continuidad** que solo se diferencian en
  el descanso — hijas directas del eje de densidad (**1.500 de las 4.057 filas,
  el 37,0%, comparten continuidad con otra de su celda**);
- 34,4% son continuidades distintas a las que la banda de ±15% asigna la misma
  forma.

En su celda esto se ve a simple vista: las filas 1, 4 y 5 son las tres
`6x50Z6 + 12x25Z6`; las filas 6 y 7 las dos `9x50Z6 + 6x25Z6`; las 10 y 11 las
dos `8x75Z6`. Cambia el `r≈` y nada más.

---

## 4. Lo que pide antes de generar

**Elegir los volúmenes.** El parámetro existe: `dosisExtra`
(`lib/library/matriz-celda.ts:469`), expuesto en la server action como
`dosis_extra` y admite **hasta cuatro**. Lo que no existe es la manera de
escribirlo: la pantalla **nunca lo rellena**. Él solo pulsa una flecha
arriba/abajo y el volumen lo calcula el motor (`dosisDeColumnaNueva` →
`dosisVecina`, con el escalón del nivel y el criterio de «la dosis que conserva
más filas de la de al lado»). **Falta la caja de texto, no el motor.**

**Ver antes de escribir.** Ya está, y bien: tres pasos —`planDeCrecimiento`
(cuenta qué se va a pedir, sin gastar un token), `proponerCrecimiento` (llama al
modelo y verifica, sin tocar el catálogo) y `escribirCrecimiento` (el único que
escribe). Lo que falta es dónde se ve: hoy es **una lista dentro de un diálogo**,
no la columna pintada en la rejilla. La marca `esNueva` existe en el motor y **no
tiene ni un consumidor en la interfaz**.

**Rechazar una casilla: no existe.** Lo único parecido es desmarcar una casilla
en el diálogo, y eso vive en estado de React: al cerrar se pierde (el panel
remonta el diálogo con una `key` nueva). Lo que el código llama `rechazadas` es
el veredicto del verificador —volumen, continuidad, piso de descanso—, no su
opinión. **No hay columna en la base, ni memoria entre sesiones.** Si vuelve a
pulsar, le puede salir lo mismo.

---

## 5. ¿Esto lo arregla la aritmética o hace falta el modelo?

**La mayor parte la arregla la aritmética.** Y hay una medida que lo decide.

### La salida SÍ es aritmética

Dentro de una misma celda, ¿la misma pieza lleva siempre la misma salida?
Medido sobre 128 grupos (celda × pieza) con al menos dos apariciones:

- **81,3% llevan una sola salida**;
- la salida más usada tiene una cuota media del **96,1%**.

Es decir: `C/30"` para los 25, `C/1'` para los 50 y `C/1'45` para los 100 **no
hay que inventárselo — está escrito en sus propios peldaños de esa celda**. Es
una tabla, no un juicio. (Agregado por zona sí varía, y es lo esperado: el ciclo
depende del nivel, y por eso la tabla es por celda y no por zona.)

### Lo que no sale de contar

Cuántos bloques encadenar, en qué orden y con qué `R=` entre ellos. Eso es
gramática suya, no un múltiplo. Pero tampoco hace falta un modelo para empezar:
en la celda del caso, **8 de 10 peldaños siguen la misma plantilla** —
`3x( pieza larga + pieza corta ) R=200Z1`, con las piezas descendiendo. La
plantilla está en el catálogo; hay que leerla, no generarla.

**El modelo hace falta para el resto**: las celdas sin plantilla suya, y la
variedad dentro de la plantilla. Y para eso hay que **soltarle la forma**, que es
justo lo que su prompt le prohíbe hoy.

---

## 6. El diseño, por fases

### Fase 0 — hablar su idioma. Aritmética pura, coste cero

1. **Escribir el descanso de natación como salida en tiempo.** `C/40"` en vez de
   `r≈45 m`. El ritmo de la zona ya viaja por la tubería (`ritmoZona`); solo hay
   que dividir en vez de multiplicar. En carrera y ciclismo no se toca nada: ahí
   la unidad de la celda ya son segundos y coincide con el 99,7% / 100% de lo que
   él escribe.
2. **Separar la recuperación de bloque de la salida.** Hoy `descansoRelativo` es
   `recuperación total / volumen` y mete las dos en el mismo saco.
   `measureHardness` ya emite los dos tramos por separado. Medido: al quitar la
   `R=` sale exactamente su `C/30"`.
3. **Colapsar los duplicados.** `casillasRepetidas` **ya está escrita, es pura, y
   no la llama nadie en el camino de lectura** (vive en
   `lib/ai/cell-matrix-generator.ts` con su `firmaDeForma`). Enchufarla quita el
   52,1%.
4. **Ordenar la columna por la continuidad real de la casilla**, no por la
   densidad nominal de la fila. Quita el 12,8% de inversiones visibles.

Con esto solo, las cuatro casillas que él pegó cambian: dejan de decir metros,
dejan de repetirse y se ordenan.

### Fase 1 — el eje de fila. Aritmética + **una decisión suya**

Volver la fila a **continuidad** y sacar el descanso de la coordenada, pasándolo
a lo que la casilla ESCRIBE. Lo respaldan tres medidas: tau 0,581 contra 0,567,
el 37,0% de filas que hoy comparten continuidad, y el 65,6% de duplicados que
nacen de ahí. **No lo cambio sin que él lo confirme: es doctrina, no ingeniería.**

### Fase 2 — la forma compuesta. Aritmética primero, modelo después

1. **Tabla pieza → salida por celda**, leída de sus peldaños (96,1% de cuota).
   Donde la celda no la tenga, derivarla del ritmo de la zona.
2. **Plantilla de bloques por celda**, leída también de sus peldaños: cuántos
   bloques, en qué orden de pieza, y qué `R=` entre ellos.
3. Con eso, generar `3x(100Z6 C/1'45 + 8x25Z6 C/30")R=200Z1` es aritmética
   restringida por su gramática: reparte el volumen entre bloques, cada bloque
   coge su pieza y su salida de la tabla. Sin modelo y sin coste.
4. **El modelo entra donde no hay plantilla**, y con la forma SOLTADA: hoy el
   prompt de las compuestas ya dice *«la forma propuesta es una propuesta, no una
   orden»* — es el camino de `generateCompositionRecoveries`, no el de
   `generateCellMatrix`. El volumen y la fila siguen siendo innegociables; la
   forma, no.

### Fase 3 — lo que pide antes de generar

1. **Caja de volúmenes** en la cabecera de la rejilla. `dosis_extra` ya acepta
   cuatro; falta el input y pasarlo.
2. **Pintar la columna nueva en la rejilla** antes de escribirla, en vez de
   listarla en un diálogo. `esNueva` ya existe.
3. **Rechazar una casilla con memoria.** Es lo único que necesita base de datos
   nueva: una tabla que guarde `(block_id, firma de forma)` — `firmaDeForma` ya
   existe. Y hay que decidir con él si el veto es de esa casilla o de esa forma en
   toda la celda.

---

## 7. Qué costaría si entra el modelo

Precios del proyecto (`lib/ai/pricing.ts`, en USD por millón de tokens):
`gpt-5-mini` **$0,25 entrada / $2,00 salida**.

Coste **real ya registrado** en `ai_usage` para `task = workout_ladder`, no
estimado: 1.581 tokens de entrada + 2.886 de salida = **$0,00617 por llamada**.

Con 472 celdas y 2 llamadas por celda (uniformes + compuestas), 944 llamadas:

| escenario | por celda | catálogo entero |
|---|---:|---:|
| `gpt-5-mini`, como está hoy | $0,0123 ≈ **1,1 c€** | $5,82 ≈ **5,4 €** |
| `gpt-5-mini` componiendo (salida ~2×) | $0,020 ≈ 1,8 c€ | ~$9,4 ≈ **8,7 €** |
| `gpt-5.6-terra` (el de 26 de los 28 eventos registrados) | $0,029 ≈ 2,6 c€ | $13,5 ≈ **12,4 €** |

**El coste no es el argumento.** Pasar el catálogo entero por el modelo cuesta
menos de lo que vale una hora de nadie. El argumento es que **hoy el modelo no
puede arreglarlo** porque le hemos atado la forma, y que la mitad larga del
problema (la unidad, los duplicados, el orden) es aritmética y no cuesta nada.

Una advertencia de coste, aparte: `computeCost` **devuelve 0 si el modelo no está
en la tabla de precios**. El generador tiene un `opts.modelId` que salta el
registro central; con un modelo fuera de tabla, el gasto se registraría a cero sin
avisar. Ya ha pasado dos veces en esta casa.

---

## 8. Lo que hay que preguntarle a él

Separado a propósito de lo que se decide midiendo.

1. **La fila.** ¿Continuidad sola —y el descanso pasa a ser lo que la casilla
   escribe— o densidad? Medido: la continuidad reproduce sus escaleras mejor
   (0,581 contra 0,567) y evita el 65,6% de los duplicados. Pero la fila es
   doctrina suya.
2. **Cómo quiere leer el descanso en natación.** ¿`C/40"` (salida), `r=15"`
   (recuperación en tiempo), o los dos según el sitio? Medido: en su catálogo la
   salida va en tiempo y la `R=` entre bloques en metros, sin excepción en Z6.
3. **La `R=…Z1` entre bloques**, ¿cuenta dentro del volumen de la casilla o va
   aparte? Hoy se reparte entre todas las repeticiones y por eso el número sale
   inflado.
4. **Cuántos bloques quiere por casilla.** ¿Es propiedad de la fila, de la zona, o
   lo elige él? Medido: en Z6 escribe uno el 76%, dos el 9% y tres el 14%.
5. **Las piezas fuera de vocabulario** (el `12x75`): 27,4% de las casillas.
   ¿Se vetan, o se siguen marcando como variación? Hoy la doctrina escrita en el
   código dice marcar y no vetar — que salga de él.
6. **Rechazar una casilla**: ¿el veto es de esa casilla, o de esa forma en toda la
   celda? ¿Y sobrevive a cerrar la pantalla?
7. **Qué volúmenes quiere poder pedir a mano**, y si quiere pedir varios de golpe
   (el motor ya admite cuatro).

---

## Anexo — los scripts

Todos de solo lectura, todos paginados, ninguno escribe en la base.

| script | qué mide |
|---|---|
| `scripts/eval/_calidad-descansos.ts` (archivo 2026-10-11-scripts-versionados) | salida contra recuperación, tiempo contra distancia, por disciplina y zona |
| `scripts/eval/_calidad-notacion-cruda.ts` (archivo 2026-10-11-scripts-versionados) | lo mismo sobre el texto crudo, quitando las salidas antes de contar; y su corpus de TrainingPeaks |
| `scripts/eval/_calidad-descanso-donde.ts` (archivo 2026-10-11-scripts-versionados) | dónde va cada descanso (dentro de la serie / entre bloques) y coste registrado |
| `scripts/eval/_calidad-casillas-medir.ts` (archivo 2026-10-11-scripts-versionados) | bloques, piezas y salidas de sus peldaños contra las de la rejilla; vuelca la celda del caso |
| `scripts/eval/_calidad-orden-filas.ts` (archivo 2026-10-11-scripts-versionados) | tau de Kendall de sus escaleras contra cada candidato de eje |
| `scripts/eval/_calidad-orden-visible.ts` (archivo 2026-10-11-scripts-versionados) | inversiones entre casillas vecinas de una columna |
| `scripts/eval/_calidad-duplicados.ts` (archivo 2026-10-11-scripts-versionados) | causa de las casillas repetidas y piezas fuera de vocabulario |
| `scripts/eval/_calidad-salida-por-pieza.ts` (archivo 2026-10-11-scripts-versionados) | ¿la salida es función de la pieza? |
| `scripts/eval/_calidad-probe-caso.ts` (archivo 2026-10-11-scripts-versionados) | la celda del caso peldaño a peldaño: de dónde sale cada `r≈` |
