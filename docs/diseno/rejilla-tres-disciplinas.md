# La rejilla de una celda en LAS TRES DISCIPLINAS — medición del 2026-08-17

> [!IMPORTANT]
> **Repasado el 2026-08-24: de sus siete defectos, dos están cerrados y cinco siguen vivos.**
>
> - **#2 el piso de descanso sobre salidas era incomprobable por construcción** — cerrado:
>   `902e374` sacó el ritmo de la zona a `lib/library/ritmo-de-celda.ts` y ya se le puede
>   pasar.
> - **#5 columnas gemelas en 20 bloques** — cerrado por `4cd5bb9` (13 celdas → 0).
> - **Siguen vivos:** #1 (`verifyCell` rechaza texto válido por `status=partial` — las 15
>   casillas de bici·Z4), #3 (techo de nivel estático), #4 (filas que no son filas), #6
>   (procedencia falsa «rama de PUERTO») y #7 (una familia que cambia de unidad entre
>   niveles). Y sigue **sin decidir** la tensión que el propio documento declara entre
>   `WARMUP_VOLUME_SHARE_CEILING` y el `targetRatio`.
>
> Su tabla de doctrina —las bandas por disciplina, que la banda es suya y el nivel no la
> rompe, y que las 1.337 casillas con piezas que él no escribe son **variación y no
> defecto**— no caduca.

**Pregunta del entrenador:** *«si has hecho pruebas con la creación de entrenamientos y calentamientos
para hacer el grid, y cómo se hacen los niveles; hay que evaluar la calidad de lo que se propone: si son
correctas las modificaciones de volumen y de fraccionamiento, y luego si se adaptan bien a cada nivel».*

---

## 0. Con qué se ha medido, y qué se ha gastado

Todo por la **ruta viva**: se llama a `proponerMatrizCelda`
(`app/(app)/library/cell-matrix-actions.ts`) — la server action que usa la pantalla — con un único shim
(`scripts/eval/shims/auth.ts`) que sustituye la sesión por el usuario del entrenador. La coordenada, la
visibilidad, el techo de nivel, el ritmo de zona y toda la aritmética son el código de producción sin tocar.
Los arneses anteriores (`scripts/eval/rejilla-celda-2d.ts` (archivo 2026-10-11-scripts-versionados)) escribían `minPiece`, `maxPiece` y el tamaño de
piscina **a mano**; aquí no se elige ni un parámetro.

| Arnés | Qué hace | Coste |
|---|---|---|
| `scripts/eval/_rejilla-3d-medir.ts` (archivo 2026-10-11-scripts-versionados) | Barre **472 celdas** de las tres disciplinas por la ruta viva | 0 |
| `scripts/eval/_rejilla-3d-vivo.ts` (archivo 2026-10-11-scripts-versionados) | Genera **5 rejillas EN VIVO** con el LLM (2 bici, 2 carrera, 1 nado de control) | $0,0714 |
| `scripts/eval/_rejilla-3d-niveles.ts` (archivo 2026-10-11-scripts-versionados) | Cruza el eje de nivel con `zone_volume_*` (48 familias) | 0 |
| `scripts/eval/_rejilla-3d-anclas-probe.ts` (archivo 2026-10-11-scripts-versionados) | Mide la continuidad de cada peldaño suyo, uno a uno | 0 |
| `scripts/eval/_rejilla-3d-parser-probe.ts` (archivo 2026-10-11-scripts-versionados) | Aísla el fallo de parseo de bici·Z4 | 0 |
| `scripts/eval/_rejilla-3d-calentamiento-nivel.ts` (archivo 2026-10-11-scripts-versionados) | El factor de nivel del calentamiento, N1..N10 | 0 |

**Coste real leído de `ai_usage`** (`metadata->>'run_id' = 'rejilla3d-msxe71la'`), 5 llamadas
`workout_ladder` a `openai/gpt-5.6-terra`:

| Caso | prompt tok | completion tok | $ |
|---|---|---|---|
| BICI-Z4-PUERTO-N10 | 1.781 | 1.232 | 0,0183 |
| BICI-Z6-CUESTA-N5 | 2.140 | 1.154 | 0,0181 |
| CARRERA-Z3-N5 | 2.004 | 1.025 | 0,0163 |
| CARRERA-Z4-N5 | 1.521 | 269 | 0,0063 |
| NADO-Z6-N5-CONTROL | 1.941 | 712 | 0,0124 |
| **TOTAL** | | | **$0,0714** |

Presupuesto autorizado: $1,50. Gastado: **4,8%**.

> **Corrección de una premisa del encargo.** No existe ni una fila con `task = 'poblar_calentamientos'` en
> `ai_usage`. Las únicas tareas registradas el 2026-08-16 son `workout_modify` (9) y `workout_parse` (7).
> Las 21 llamadas `workout_ladder` del 14-15 de agosto sí existen ($0,3008) y son **todas de natación**.

### El reparto de trabajo, que hay que tener claro para leer lo que sigue

La rejilla **no la escribe el LLM**. La FORMA de cada casilla (cuántas repeticiones de cuántos metros o
segundos) es aritmética pura y determinista en `lib/workouts/cell-matrix.ts`; los parámetros salen MEDIDOS de
los propios peldaños del entrenador en `lib/library/matriz-celda.ts`. **Al modelo solo se le pide el
recupero.** Por eso los defectos de volumen y de forma que se encuentren abajo son del CÓDIGO, no del modelo,
y al revés.

---

## 1. EJE 1 — ¿se puebla la rejilla en las tres disciplinas?

**Sí, y sin caídas.** Barrido de las 472 celdas del catálogo que tienen peldaños:

| | natación | ciclismo | carrera |
|---|---|---|---|
| celdas con peldaños | 136 | 113 | 226 |
| **medibles** | **133 (97,8%)** | **113 (100%)** | **226 (100%)** |
| unidad | m = 133 | **s = 112 · m = 1** | **s = 144 · m = 82** |
| filas por matriz (media) | 2,90 | 3,55 | 4,82 |
| casillas con forma | 619 | 676 | 2.066 |
| huecos declarados | 339 (35,4%) | 188 (21,8%) | 703 (25,4%) |

Las 3 no medibles de natación son las mismas 3 (peldaños 327, 400, 566, todos `4x50/15" + 6x200/100Z1…`,
sin volumen medible en Z5). **Ninguna disciplina se cae.**

### 1.1 La unidad: la premisa del encargo es falsa a medias

El encargo decía «bici/carrera se miden en SEGUNDOS, no metros». Medido:

- **Ciclismo sí**: 112 de 113 en segundos. La excepción es el bloque 83
  (`Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6`), que va en metros porque el texto los lleva.
- **Carrera NO**: **144 en segundos y 82 en metros**, y la mezcla ocurre **dentro de la misma zona**:

  | zona | en segundos | en metros |
  |---|---|---|
  | Z3 | 2 | 18 |
  | Z4 | 30 | 10 |
  | Z5 | 20 | 20 |
  | Z6 | 20 | 20 |
  | Z7 | 20 | 10 |
  | Z8 | 12 | 4 |

  La unidad la decide `measureHardness(...).unit` sobre el texto de la semilla, y la elige bien en los 226
  casos. El problema no es que se equivoque: es que **la unidad cambia entre niveles de la misma familia** —
  ver §3.3.

### 1.2 La cifra que de verdad contesta la pregunta

«Se puebla» no es lo mismo que «hay rejilla». Una matriz de 1 fila o de 1 columna no es una rejilla: es una
lista. Contando celdas con **≥2 filas Y ≥2 columnas**:

| | rejilla de verdad | de |
|---|---|---|
| natación | **67** | 133 (50,4%) |
| ciclismo | **45** | 113 (39,8%) |
| carrera | **167** | 226 (73,9%) |
| **TOTAL** | **279** | **472 (59,1%)** |

Desglosado, el eje que falla:

| eje colapsado a 1 | natación | ciclismo | carrera |
|---|---|---|---|
| una sola COLUMNA (no hay eje de volumen) | 54/133 (40,6%) | 54/113 (47,8%) | 51/226 (22,6%) |
| una sola FILA (no hay eje de continuidad) | 53/133 (39,8%) | 48/113 (42,5%) | 37/226 (16,4%) |

**Carrera es la disciplina donde la rejilla funciona; ciclismo es donde menos.** Las causas de cada colapso
están en §2.3 (filas) y §3.2 (columnas).

### 1.3 ¿Son ciertos los avisos que emite? Sí, los 4.179

Se reverificó cada aviso contra el objeto que describe: los de `hueco:` contra la casilla que dicen vacía, y
los de `techo de nivel:` contra el flag `topeDeNivel` de la última columna.

| | natación | ciclismo | carrera |
|---|---|---|---|
| avisos emitidos | 1.046 | 820 | 2.313 |
| de hueco **falsos** | **0** | **0** | **0** |
| de techo **falsos** | **0** | **0** | **0** |

El sistema no miente sobre lo que hace. Cuando algo no lo puede comprobar, lo dice (ver §2.4).

---

## 2. EJE 2 — calidad de las modificaciones de VOLUMEN y de FRACCIONAMIENTO

### 2.1 VOLUMEN: exacto. Cero excepciones en 3.361 casillas

Remedido desde cero (no se confía en el `volumeDeviation` que la casilla se auto-declara: se recalcula
`reps × piece` contra el volumen nominal de su columna):

| | natación | ciclismo | carrera |
|---|---|---|---|
| casillas medidas | 619 | 676 | 2.066 |
| **fuera de la banda ±3%** | **0** | **0** | **0** |
| desvío máximo observado | 2,94% | 2,94% | 2,99% |
| casillas cuyo `volume` no coincide con `reps×piece` | 0 | 0 | 0 |

La banda de ±3% (`VOLUME_TOLERANCE`, la que él cerró en `cierre-columna-z3-activar.md`) se respeta al 100% y
nunca se roza por arriba. **Esto es innegociable y está bien.**

#### El escalón entre columnas: se pide +10% y a veces no se puede

105 columnas de 472 celdas dan un incremento real que se aleja más de 3 puntos porcentuales del pedido
(natación 46, ciclismo 26, carrera 33). **Las 105 llevan su aviso** (`STEP_TOLERANCE` ejecuta). El caso
extremo y su mecánica, con nombre y apellidos:

> **bloque 504 · natación/Z2/desarrollo_generico/N10.** Semilla: `4000m continuo Z2`.
> Vocabulario de la celda: una sola pieza, 4.000 m → el grano (MCD) sale **4000**.
> Eje de volumen: `4000 → 4000 (+0,0%) → 4000 (+0,0%)`.
> **La rejilla enseña tres columnas y las tres son la misma casilla `1x4000`.**
> El sistema lo declara («se pidió +10,0% y el eje da +0,0%», «solo 1 forma válida»), pero la pantalla
> muestra una matriz de 3 columnas que tiene 1.

20 celdas del catálogo tienen la misma forma repetida dentro de su matriz (natación 17, ciclismo 16,
carrera 9 casillas gemelas). Es el defecto que el docblock de `cell-matrix.ts` declara haber erradicado
(«dos peldaños IDÉNTICOS para rellenar hasta el número de filas») — y no ha vuelto por las filas, que están
limpias: ha vuelto por las **columnas**, cuando el grano es tan grueso que el eje de volumen no se puede mover.

### 2.2 FRACCIONAMIENTO: la monotonía es perfecta

| | natación | ciclismo | carrera |
|---|---|---|---|
| **inversiones de continuidad bajando por una columna** | **0** | **0** | **0** |
| formas repetidas **dentro de una columna** | **0** | **0** | **0** |

Bajando por cualquier columna de cualquiera de las 472 matrices, la continuidad **siempre** crece: de
fragmentado a continuo, sin saltarse el orden y sin repetir forma. Ninguna fila repite la forma de la de
arriba. **Esto también está bien, y es el resultado de haberlo sacado del LLM y metido en la aritmética.**

### 2.3 El defecto real del eje de filas: una fila que no es una fila

`assignShapesToTargets` coloca cada forma en la fila **más cercana**, aunque ninguna esté cerca. Resultado
medido con `sameContinuity` (la misma vara del producto, ±15% relativo):

| | natación | ciclismo | carrera |
|---|---|---|---|
| filas con alguna casilla **fuera de la banda de su propia etiqueta** | 50 | 14 | 54 |
| dispersión máxima de continuidad **dentro de una fila** | 45,0% | 46,2% | **63,0%** |

103 bloques de 472 tienen al menos una fila así. Y esto **sí llega al producto**: en la tirada en vivo de
natación, la única casilla rechazada fue exactamente ésta —

```
❌ fila 1, col 3 — `22x50Z6 C/1'15"`: continuidad 0.045 fuera de su fila ≈0.056 (±15% relativo)
                                     — la forma 22x50 ya venía fuera de la fila
```

El propio mensaje reparte bien la culpa: **la forma ya venía mal del esqueleto**, el modelo obedeció.
Una fila etiquetada 0,056 que contiene un `22x50` de 0,045 le está diciendo al entrenador que esas dos
casillas son «lo mismo a más dosis», y no lo son.

### 2.4 Notación EJECUTABLE: aquí hay dos agujeros, y uno es estructural

#### (a) El piso de descanso **no existe** en bici ni en carrera

```ts
// lib/workouts/piso-descanso.ts:51-54
export function pisoDescansoDeCelda(discipline: DisciplineCode, zone: string): number | null {
  if (discipline !== "natacion") return null;
  return zoneRestFloorSeconds(zone);
}
```

En las **dos disciplinas que este encargo venía a medir**, la comprobación de «descanso por debajo del piso»
es un `return` temprano. No es un fallo escondido —el fichero lo documenta y argumenta que inventar un piso
para bici sería peor—, pero significa que **de las 4 rejillas de bici y carrera generadas en vivo, ninguna
tuvo el descanso comprobado.** Se dice, no se aprueba.

#### (b) En natación, donde el piso SÍ existe, tampoco se comprobó — y esto sí es un fallo

Las 9 casillas de la rejilla de nado se escribieron con **salida** (`C/1'15"`), que es tiempo de ciclo y no
descanso. Para despejar el descanso real hace falta el ritmo de la zona. Las 10 salieron con:

> ⓘ *hay salidas (c/) y no hay ritmo de Z6 para este nivel: el piso de descanso NO se ha podido comprobar
> sobre ellas. Sin comprobar no es "bien" — es sin comprobar.*

**El dato no falta.** Comprobado en la base: `level_thresholds.z4_pace_seconds` para natación N5 = **95 s/100 m**
y `zone_definitions` tiene Z6 (`pct_low` 1,120 / `pct_high` 1,200). `zonePaceSecondsPer100` devolvería un
número.

Lo que falta es el **cableado**. `generateCellMatrix` llama a `verifyCell` con seis argumentos:

```ts
// lib/ai/cell-matrix-generator.ts:898-905
...verifyCell(
  text, shape, params.discipline_code, params.zone_code,
  row.targetContinuity, params.referencias,        // ← falta el 7º: ritmoZonaSegPor100
),
```

y `CellMatrixParams` (mismo fichero, líneas 141-155) **no tiene campo para el ritmo**, así que no hay forma de
pasárselo. La server action SÍ lo calcula (`ritmoDeZonaParaCelda`) y se lo pasa a `construirMatrizCelda`, pero
ese camino solo mira la SEMILLA del entrenador. **Por construcción, el piso de descanso sobre salidas es
incomprobable en el generador** — y el prompt del sistema autoriza expresamente escribir toda la matriz con
`c/`, que es justo lo que el modelo hizo en las 9 casillas.

#### (c) Un tope continuo que produce casillas no ejecutables — decisión suya, no mía

En **ciclismo·Z6** (`CONTINUOUS_CAP.ciclismo.Z6 = { s: 1200 }`, `lib/ai/rung-generator.ts:281`) el techo de
tramo continuo son **20 minutos**. El entrenador escribe como mucho 90 s en esa celda. La rejilla, obediente,
propuso la fila 1,000 entera:

| fila | 720 s | 790 s | 830 s |
|---|---|---|---|
| 0.500 | `2x6'Z6 r=12'` | `2x6'30"Z6 r=13'` | `2x6'50"Z6 r=13'40"` |
| 1.000 | `1x12'Z6` | `1x13'10"Z6` | `1x13'50"Z6` |

`verifyCell` dio las 24 casillas por buenas: el volumen cuadra, la continuidad cuadra, no hay piso que mirar.
Un tramo continuo de 13 minutos en Z6 no es una variación de forma — es otra cosa. **No lo marco como fallo
del sistema porque el número es doctrina y la calibra él**, pero el parámetro es el que abre esa fila y
conviene decidirlo. (Comparación: el mismo Z6 en natación tiene el tope en 100 m, y ahí la fila más continua
que salió fue `9x100` — sensata.)

#### (d) Procedencia falsa en el tope de pieza

En la misma celda de bici·Z6 la procedencia dice:

> *«tope de tramo continuo de ciclismo/Z6 en la doctrina (doctrina §2.1), **rama de PUERTO** — sus peldaños
> llevan contexto de cuesta»*

Pero `CONTINUOUS_CAP.ciclismo.Z6` **no tiene entrada `sClimb`** (solo `Z4` la tiene: `{ s: 120, sClimb: 3600 }`),
así que `continuousCapFor` devolvió el valor de llano. `matriz-celda.ts:682-683` añade el texto
«rama de PUERTO» siempre que `enPuerto` es true, mire o no la doctrina esa rama. En un repositorio donde la
procedencia es lo que permite al entrenador contradecir el número, una procedencia que miente es peor que
ninguna.

### 2.5 El fallo gordo: **15 de 15 casillas de ciclismo·Z4 rechazadas por el parser**

Tirada en vivo, bloque 21 (`ciclismo/Z4/desarrollo_activar/N10`, la celda de puerto):

| fila | 2880 s | 3180 s | 3540 s |
|---|---|---|---|
| 0.200 | `6x8’ PZ4 r=3’, subiendo puerto` ❌ | `6x9’ PZ4 r=3’, subiendo puerto` ❌ | `5x12’ PZ4 r=4’, subiendo puerto` ❌ |
| 0.250 | `4x12’ PZ4 r=4’, subiendo puerto` ❌ | `4x13’ PZ4 r=4’, subiendo puerto` ❌ | `4x15’ PZ4 r=4’, subiendo puerto` ❌ |
| 0.333 | `3x16’ PZ4 r=5’, subiendo puerto` ❌ | `3x18’ PZ4 r=5’, subiendo puerto` ❌ | `3x20’ PZ4 r=5’, subiendo puerto` ❌ |
| 0.500 | `2x24’ PZ4 r=6’, subiendo puerto` ❌ | `2x26’ PZ4 r=6’, subiendo puerto` ❌ | `2x29’ PZ4 r=7’, subiendo puerto` ❌ |
| 1.000 | `1x48’ PZ4, subiendo puerto` ❌ | `1x53’ PZ4, subiendo puerto` ❌ | `1x59’ PZ4, subiendo puerto` ❌ |

Las 15 con `no parsea (status=partial)`. **Y las 15 tienen la forma y el volumen correctos**: el modelo
convirtió bien los segundos del esqueleto a los minutos de la notación del entrenador (`6x480 s` → `6x8'`,
`1x3540 s` → `1x59'`) e imitó su estilo al pie de la letra.

`_rejilla-3d-parser-probe.ts` aísla el disparador:

| texto | status | estructura | medida |
|---|---|---|---|
| `6x8’ PZ4` | **parsed** | OK | 2880 s |
| `6x8’ PZ4 r=3’` | **parsed** | OK | 2880 s · continuidad 0,167 |
| `6x8’ PZ4, subiendo puerto` | **partial** | OK | 2880 s |
| `6x8’ PZ4 r=3’, subiendo puerto` | **partial** | OK | 2880 s · continuidad 0,167 |
| `6x8’ PZ4 r=3’ subiendo puerto` (sin coma) | **partial** | OK | 2880 s |

**El disparador es el contexto de cuesta, no el recupero, y no es la coma.** Y el texto que lo lleva es
**el del propio entrenador**: sus diez peldaños del bloque 21 se llaman `6x8’ PZ4, subiendo puerto`.

Lo que hace esto grave: la estructura **sí** es válida (`isValidStructure` = OK) y `measureHardness` **sí** la
mide bien. Pero `verifyCell` rechaza por el `status`:

```ts
// lib/ai/cell-matrix-generator.ts:330-338
const parsed = parseWorkoutDescription(text, discipline);
if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) {
  return { violaciones: [`no parsea (status=${parsed.status})`], ... };
}
```

Es **exactamente el falso positivo que `matriz-celda.ts:296-303` documenta y evita** en la construcción
(«manda la GUARDADA, y solo se reparsea el texto si no hay ninguna válida», con el ejemplo del bloque 106).
La misma avería sigue viva en el verificador de aguas abajo — y ahí no hay estructura guardada a la que
recurrir, porque la casilla acaba de nacer. Medido: **10 de 10 peldaños del bloque 21 devuelven `partial`**
al reparsearlos, y 1 de 10 en el bloque 149.

Y el contexto de cuesta no es decorativo: es lo que decide si el tope continuo de bici·Z4 son **120 s (llano)
o 3.600 s (puerto)**. La celda no se puede escribir sin él y no se puede verificar con él.

### 2.6 Un problema de MEDIDA que hay que declarar: `6x8'` sin recupero se lee como continuo

`_rejilla-3d-anclas-probe.ts` sobre el bloque 21, midiendo con `anclasDeContinuidad` (la función del
producto, sobre la estructura GUARDADA):

```
#   texto                          cont.  piezas  vol
1   6x8’ PZ4, subiendo puerto      1.000    1     2880s
2   4x12’ PZ4, subiendo puerto     1.000    1     2880s
3   3x17’ PZ4, subiendo puerto     1.000    1     3060s
...
10  60’ PZ4, subiendo puerto       1.000    1     3600s
→ 10 peldaños medibles colapsan en 1 fila distinta (grupos: 1.000×10)
```

Como ninguno de sus peldaños escribe el recupero explícito, la estructura guarda **una sola pieza** y la
continuidad sale 1,000 en los diez. Consecuencia: **su `6x8'` y su `60'` están declarados como la misma fila.**

Esto contamina una métrica que se lee como buena: `ContencionDeLaCelda.conFila` dijo **«10 de 10»**, que suena
a contención perfecta, cuando lo que hay es un colapso total del eje. Hay que leer las dos cifras juntas.
Medido en las cinco celdas de la tirada:

| celda | peldaños | filas DISTINTAS que producen |
|---|---|---|
| carrera·Z3·activar·N5 (bloque 5) | 10 | **8** ✅ |
| natación·Z6·activar·N5 (bloque 109) | 10 | 4 |
| ciclismo·Z6·activar·N5 (bloque 149) | 10 | 3 |
| **carrera·Z4·activar·N5 (bloque 27)** | 10 | **1** |
| **ciclismo·Z4·activar·N10 (bloque 21)** | 10 | **1** |

### 2.7 El caso que enseña un límite del MODELO de dos ejes, no un bug

**carrera·Z4·activar·N5 (bloque 27).** Su escalera de diez peldaños es:

```
10x3’Z4 r=2’Z1 · r=1’50" · r=1’40" · r=1’30" · r=1’20" · r=1’10" · r=1’ · r=50" · r=40" · r=30"
```

Diez peldaños, **la misma forma**, y lo que progresa es el **descanso**. La matriz tiene dos ejes —
continuidad y volumen — y su escalera avanza por un **tercero: la densidad**. Resultado: 1 ancla, un techo que
ya estaba por debajo de la base, y una rejilla de **2 casillas**:

| fila | 1800 s | 1980 s |
|---|---|---|
| 0.083 | — | `11x3’Z4 r=1’ Z1` |
| 0.100 | `10x3’Z4 r=1’ Z1` | — |

Esto no es un fallo de código: las dos casillas cuadran, los avisos son ciertos y el sistema declara que solo
hay una forma válida. Es que **la celda que él tiene ahí no cabe en el modelo que se ha construido**. Y no es
rara: 138 de 472 celdas (29,2%) colapsan a una sola fila.

### 2.8 Lo que NO es un defecto — la variedad, que sale sola

| casillas con pieza que él **no escribe** en esa celda | natación | ciclismo | carrera |
|---|---|---|---|
| | 123 | 341 | 873 |

Son 1.337 casillas (39,8% del total) con distancias o duraciones nuevas: `24x600`, `3x4300`, `5x2900` en la
celda de carrera·Z3 donde él escribe 400/500/700/1000/1300… **Esto es el objetivo declarado del catálogo, no
un defecto.** El sistema las marca (`✎`) como novedad y las deja pasar, que es lo correcto: quien juzga si una
forma pertenece a la familia es el entrenador leyendo. Ninguna de las cifras de defecto de este informe las
cuenta.

Lo mismo con el recupero: en carrera·Z3 el modelo escribió `r=15"` para `26x500` y `r=1'30"` para `2x6500` —
recupero atado a la pieza, criterio coherente por fila y entre columnas. **19 de 19 casillas cuadraron.** Es su
mejor tirada y es la celda donde su escalera trae ocho formas distintas.

---

## 3. EJE 3 — ¿se adapta bien a cada nivel?

### 3.1 El mecanismo real, leído del código

Los diez niveles **no se calculan con una fórmula de nivel**. Se **propagan**: se coge la estructura de UNA
semilla (el bloque ancla de la familia) y se multiplica por **un único factor escalar** sacado de
`workout_families.scaling_rule`.

```
propagateFamily (lib/library/propagate-family.ts:702-869)
  ├─ ¿family.scaling_rule?  NO → ABORTA sin escribir nada (:644-658)
  └─ SÍ → por cada nivel L: resolveWithRule(estructura_semilla, L, week=1, rule)
            computed = (medida_semilla × factor[L]) / series      (block-resolver.ts:204-219)
            → cuantiza (25 m / minuto / medio minuto / 5 s)
            → workouts.structure, source='machine_generated'
            → workout_blocks.target_volume_meters / target_duration_seconds
               ⚠ NO toca zone_volume_meters / zone_volume_seconds
```

Cuatro tablas de factores (`lib/library/default-scaling-rule.ts:139-175`), y **solo dos están medidas**:

| tabla | valores N1→N10 | procedencia |
|---|---|---|
| `LEVEL_FACTORS_AEROBIC` | 0,50 … 1,00 | **heurística NO validada** |
| `LEVEL_FACTORS_THRESHOLD` | 0,45 … 1,00 | **heurística NO validada** |
| `LEVEL_FACTORS_QUALITY` | 0,364 … 1,00 | medida, n=50 grupos / 5 familias (Z4-Z5) |
| `LEVEL_FACTORS_HIGHZONE` | 0,40 0,40 0,50 0,50 0,60 0,60 0,80 0,80 1,00 1,00 | medida, n=148 / 16 familias / 3 disciplinas (Z6-Z8) |

Y **el nivel solo toca el volumen**. Comprobado uno a uno: `minPiece` (vocabulario de la celda), `maxPiece`
(zona × disciplina × puerto), `maxReps` (constante global 29), el grano (MCD del vocabulario) y el piso de
descanso (disciplina × zona) **no dependen del nivel en ningún sitio**. La tasa tampoco:
`STEP_RATIO_BY_LEVEL = uniformStepRatios(0.1)` — los diez niveles suben al mismo +10%. La tabla medida por
nivel de su catálogo (`STEP_RATIO_BY_LEVEL_CATALOGO_COACH`, de +12,3% a +16,7%) existe y **no está en uso**.

Lo único que el nivel de verdad cambia es **el TECHO**. Y ahí está el problema.

### 3.2 El techo sale de un dato que nadie mantiene — y por eso mata el eje de volumen

`techoDeNivelSiguiente` (`cell-matrix-actions.ts:180-245`) lee `zone_volume_meters` / `zone_volume_seconds`
**de la celda de N+1**. Esas dos columnas se poblaron en una migración estática
(`supabase/migrations/20260620160000_zone_volume_backfill.sql`, ~300 tuplas escritas a mano) y **no las
escribe nada en tiempo de ejecución**: la propagación actualiza `target_volume_meters` /
`target_duration_seconds`, no éstas.

Medido sobre 348 comparaciones (volumen MEDIDO del peldaño con `measureHardness` contra el DECLARADO):

- **96 divergen más del 3% (27,6%)**, con un **desvío medio del 16,5%**.
- **57 celdas tienen el techo por debajo o igual de su propio volumen base** → el eje no genera ni una columna.
- **159 de 472 celdas (33,7%) se quedan con UNA sola columna.**
- El eje se detiene en el techo en 219 celdas (nado 68, bici 58, carrera 93).

La familia de natación·Z4·desarrollo_habilidad lo enseña entero — **9 de sus 10 niveles tienen rejilla de una
sola columna**:

| N | bloque | MEDIDO | DECLARADO | desvío | techo leído | col. | ¿parado? |
|---|---|---|---|---|---|---|---|
| 1 | 614 | 475 | 475 | +0,0% | 600 | 1 | ⛔ |
| 2 | 615 | 600 | 600 | +0,0% | 800 | 1 | ⛔ |
| 3 | 616 | 900 | 800 | **+12,5%** | 975 | 2 | ⛔ |
| 4 | 617 | 975 | 975 | +0,0% | 1150 | 1 | ⛔ |
| 5 | 618 | **1400** | 1150 | **+21,7%** | **1350** | 1 | ⛔ |
| 6 | 619 | 1350 | 1350 | +0,0% | 1550 | 1 | ⛔ |
| 7 | 620 | **1800** | 1550 | **+16,1%** | **1650** | 1 | ⛔ |
| 8 | 621 | 1650 | 1650 | +0,0% | 1750 | 1 | ⛔ |
| 9 | 622 | 1750 | 1750 | +0,0% | 1900 | 1 | ⛔ |
| 10 | 623 | 1900 | 1900 | +0,0% | — | 3 | |

El mecanismo, en la fila N5: su peldaño **mide** 1400 m, la columna **declara** 1150, y el techo de N5 son los
**1350** que declara N6. **1350 < 1400**: el techo cae por debajo de la base y la columna se detiene en el
sitio. Y la escalera de niveles resulta **no monótona** medida sobre la estructura: N5 (1400) > N6 (1350),
N7 (1800) > N8 (1650).

Lo mismo en ciclismo·Z6·activar, donde **4 de 10 niveles** quedan en una columna:

| N | bloque | MEDIDO | DECLARADO | desvío | techo | col. |
|---|---|---|---|---|---|---|
| 3 | 147 | 720 | 600 | **+20,0%** | 600 | **1** ⛔ |
| 4 | 148 | 720 | 600 | **+20,0%** | 720 | **1** ⛔ |
| 6 | 150 | 720 | 840 | **−14,3%** | 960 | 3 |
| 9 | 153 | 960 | 1080 | **−11,1%** | 1200 | 3 |

`techoDeNivelSiguiente` distingue con cuidado «no hay techo» de «no se pudo comprobar», pero **no puede
distinguir «techo válido» de «techo caducado»**, que es el 27,6% de los casos.

### 3.3 El salto N1→N5→N10, familia a familia

48 familias con ≥2 niveles medibles, 44 completas de 10.

- **44 de 48 monótonas** en el volumen medido. Las 4 que no:
  - `natacion|Z4|desarrollo_habilidad` (×4,00 global) y `natacion|Z4|desarrollo_progresion` (×4,00) — los
    dientes de sierra de §3.2, causados por la deriva medido-vs-declarado.
  - `carrera|Z3|desarrollo_activar` y `carrera|Z3|mantenimiento` — **falso positivo mío, pero destapa un
    defecto real**: mi agregación asumió una unidad por familia. En realidad **la familia cambia de unidad en
    N10**: N1..N9 van en metros (`23x900Z3`, `21000Z3`) y **N10 va en tiempo** (`20x(1'Z3+3'Z1)`, `80'Z3`).
    El «×0,17» son 1200 **segundos** comparados con 20700 **metros**. La consecuencia real sí importa:
    `techoDeNivelSiguiente` pide la columna de metros a un N10 que solo tiene la de segundos, la encuentra
    `null`, y **N9 se queda sin techo**.

- La familia sana, para contraste — `carrera|Z3|desarrollo_activar`, N1→N9:

  | N | MEDIDO | DECLARADO | desvío | salto vs N−1 |
  |---|---|---|---|---|
  | 1 | 6900 | 7000 | −1,4% | — |
  | 2 | 8100 | 8000 | +1,3% | +17,4% |
  | 3 | 9000 | 9000 | 0,0% | +11,1% |
  | 4 | 11000 | 11000 | 0,0% | +22,2% |
  | 5 | 13000 | 13000 | 0,0% | +18,2% |
  | 6 | 15000 | 15000 | 0,0% | +15,4% |
  | 7 | 16800 | 17000 | −1,2% | +12,0% |
  | 8 | 19200 | 19000 | +1,1% | +14,3% |
  | 9 | 20700 | 21000 | −1,4% | +7,8% |

  Salto medio entre niveles **+14,8%**, coherente con el +14,3% que su catálogo da de mediana
  (`STEP_RATIO_BY_LEVEL_CATALOGO_COACH`). N1→N5 ×1,88 · N5→N9 ×1,59 · N1→N9 **×3,00**. Aquí el techo frena
  exactamente donde dice:

  > *techo de nivel: el eje se detiene en 14300 porque el techo de N5 es 15000 (workout_blocks 6,
  > `zone_volume_meters`). El escalón más corto de la banda (15100) ya lo cruzaría, así que esa columna no se
  > genera.*

  Correcto y comprobado: `topeDeNivel` = true, ninguna columna de más. **El techo funciona cuando el dato del
  que sale es correcto.**

### 3.4 Los calentamientos por nivel: esta parte sí funciona limpia

`factorNivelCalentamiento(n) = 0,8 + ((n−1)/9)·0,3` (`lib/library/warmup-doctrine.ts:306-310`). Multiplica el
**objetivo de la banda** — el volumen TOTAL del calentamiento, no cada pieza — y se acota a la propia banda
(`warmup-proposal-for-block.ts:286-290`). Medido N1..N10:

| banda | N1 → N10 servido | recorrido nominal | recorrido **real** | niveles recortados | valores distintos |
|---|---|---|---|---|---|
| natación 1300-1600-2100 m | **1300 → 1760** | +37,5% | **+35,4%** | 1/10 (N1) | 10/10 |
| bici/carrera Z1-Z2, 0-450-600 s | 360 → 495 | +37,5% | +37,5% | 0/10 | 10/10 |
| bici/carrera Z3-Z8, 600-750-900 s | 600 → 825 | +37,5% | +37,5% | 0/10 | 10/10 |

**Diez niveles, diez valores distintos, en las tres disciplinas.** El único recorte es natación N1
(1600×0,8 = 1280 cae por debajo del suelo de 1300 y se sube a 1300), y es el comportamiento pedido: la banda
es suya y el nivel no la rompe.

Dos cosas que conviene saber, ninguna es un fallo:

1. **La «banda por zona» de bici/carrera tiene dos bandas, no ocho.** Z1-Z2 comparten `0-450-600` y
   **Z3, Z4, Z5, Z6, Z7 y Z8 comparten exactamente `600-750-900`**. La zona solo separa «rodaje» de «todo lo
   demás».
2. `WARMUP_VOLUME_SHARE_CEILING = 0,25` se mide sobre el total de sesión mientras `targetRatio = 0,40` se mide
   sobre el principal (≈28,6% del total). El propio fichero declara la tensión y dice que la decide él. Sigue
   sin decidir.

---

## 4. Resumen: innegociable / variación / no medido

### INNEGOCIABLE — bien

| | evidencia |
|---|---|
| Volumen exacto por columna | 0 de 3.361 casillas fuera de ±3%, en las tres disciplinas |
| Fraccionamiento monótono | 0 inversiones de continuidad en 472 matrices |
| Sin formas repetidas en una columna | 0 en las tres |
| Avisos veraces | 0 falsos de 4.179 |
| Escalón de volumen declarado cuando no se cumple | las 105 columnas desviadas llevan su aviso |

### INNEGOCIABLE — roto, con traza

| # | qué | dónde | tamaño |
|---|---|---|---|
| 1 | **`verifyCell` rechaza texto cuya estructura es válida y medible**, por `status=partial`. Disparado por el contexto de cuesta, que es notación del propio entrenador | `lib/ai/cell-matrix-generator.ts:330-338`; `_rejilla-3d-parser-probe.ts` | **15 de 15 casillas** de bici·Z4·N10; 10 de 10 peldaños suyos del bloque 21 |
| 2 | **El piso de descanso sobre SALIDAS es incomprobable por construcción**: `generateCellMatrix` no puede pasar el ritmo a `verifyCell`, y `CellMatrixParams` no tiene campo. El dato existe en la base (N5 = 95 s/100 m) | `lib/ai/cell-matrix-generator.ts:141-155` y `:898-905` | 9 de 9 casillas de nado, todas escritas con `c/` |
| 3 | **El techo de nivel sale de una columna estática que nadie recalcula** y en el 27,6% de los casos contradice la estructura real (media 16,5%). Cuando queda por debajo de la base, el eje de volumen muere | `cell-matrix-actions.ts:180-245` + `20260620160000_zone_volume_backfill.sql` | 57 celdas con techo ≤ base · **159 de 472 (33,7%) con una sola columna** |
| 4 | **Filas que no son filas**: casillas fuera de la banda ±15% de la etiqueta de su propia fila | `cell-matrix.ts:348-386` (`assignShapesToTargets`) | 118 filas en 103 bloques · dispersión hasta 63% |
| 5 | **Columnas gemelas**: cuando el grano es grueso el eje da +0,0% y la rejilla enseña N columnas que son una | `cell-matrix.ts:942-997` | 20 bloques · p.ej. 504 con `1x4000` tres veces |
| 6 | **Procedencia falsa**: dice «rama de PUERTO» aunque la doctrina no tenga esa rama para la zona | `matriz-celda.ts:682-683` | toda celda en cuesta cuya zona no sea bici·Z4 |
| 7 | **Una familia cambia de unidad entre niveles** (carrera·Z3: metros en N1-N9, tiempo en N10) y el techo de N9 se pierde | datos, bloques 9 y 10 | 2 familias detectadas |

### VARIACIÓN — no es defecto, y no se ha contado como tal

- 1.337 casillas (39,8%) usan piezas que él no escribe en esa celda. **Es el objetivo del catálogo.** Salen
  marcadas como novedad.
- El recupero que pone el modelo cuando puede escribirlo: proporcional a la pieza, coherente por fila y entre
  columnas. 19/19 en carrera·Z3, 24/24 en bici·Z6, 2/2 en carrera·Z4.
- Que la rejilla proponga formas más continuas que las suyas cuando la doctrina lo permite (es el arreglo del
  2026-08-16 y funciona).

### NO SE HA PODIDO MEDIR — se dice, no se aprueba

- **El descanso de bici y carrera.** `pisoDescansoDeCelda` devuelve `null` fuera de natación. De las 4
  rejillas de bici/carrera generadas, **ninguna** tuvo el descanso comprobado. No hay número de doctrina para
  esas disciplinas, así que no se puede juzgar si `2x6'Z6 r=12'` es ejecutable.
- **Si un tramo continuo de 13' en ciclismo·Z6 se puede sostener.** El tope de 1.200 s es doctrina y no me
  toca recalibrarlo; lo que sí digo es que es el parámetro que abre esa fila.
- **Si las formas nuevas pertenecen a la familia.** Eso lo juzga él leyendo. Aquí solo se cuentan.
- **Los factores de nivel Z1-Z3** (`LEVEL_FACTORS_AEROBIC`, `LEVEL_FACTORS_THRESHOLD`): el propio código los
  marca como heurística no validada, y no hay con qué contrastarlos.

---

## 5. Cómo reproducirlo

```bash
# el barrido de las 472 celdas (gratis)
JSON=scripts/eval/_rejilla-3d-datos.json \
  npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json (archivo 2026-10-11-scripts-versionados) scripts/eval/_rejilla-3d-medir.ts (archivo 2026-10-11-scripts-versionados)

# el eje de nivel (gratis, necesita el JSON anterior)
npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json (archivo 2026-10-11-scripts-versionados) scripts/eval/_rejilla-3d-niveles.ts (archivo 2026-10-11-scripts-versionados)

# las anclas de una celda, una a una (gratis)
BLOQUES=21,149,5,27,109 \
  npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json (archivo 2026-10-11-scripts-versionados) scripts/eval/_rejilla-3d-anclas-probe.ts (archivo 2026-10-11-scripts-versionados)

# el fallo del parser, aislado (gratis)
npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json (archivo 2026-10-11-scripts-versionados) scripts/eval/_rejilla-3d-parser-probe.ts (archivo 2026-10-11-scripts-versionados)

# el calentamiento por nivel (gratis)
npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json (archivo 2026-10-11-scripts-versionados) scripts/eval/_rejilla-3d-calentamiento-nivel.ts (archivo 2026-10-11-scripts-versionados)

# la generación en vivo (~$0,07 · escribe scripts/eval/_rejilla-3d-vivo.md (archivo 2026-10-11-scripts-versionados))
npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json (archivo 2026-10-11-scripts-versionados) scripts/eval/_rejilla-3d-vivo.ts (archivo 2026-10-11-scripts-versionados)

# el coste
# select metadata->>'caso', cost_usd from ai_usage where metadata->>'run_id' = '…'
```

Ninguno escribe en el catálogo. El dump de las cinco rejillas generadas, con sus parámetros, sus ejes y todos
sus avisos, está en **`scripts/eval/_rejilla-3d-vivo.md` (archivo 2026-10-11-scripts-versionados)**.
