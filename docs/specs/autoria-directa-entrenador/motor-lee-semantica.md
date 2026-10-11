# El motor lee la semántica del catálogo

> **Estado**: implementado y verificado en vivo contra BD el 2026-08-06.
> Ayer se sembró `workout_blocks.progression_semantics` en las 322 celdas con
> ≥8 peldaños ([`semantica-catalogo-completo.md`](../../_archivo/specs/autoria-directa-entrenador/semantica-catalogo-completo.md)),
> y el motor no la usaba: elegía peldaño por RAMPA DE DUREZA en todas, incluidas
> las 57 que son ROTACIÓN. Esto lo cierra.
> Contrato del jsonb: [`semantica-progresiones-piloto.md`](semantica-progresiones-piloto.md) §1.
> Doctrina de la escalera: [`doctrina-escalera.md`](doctrina-escalera.md).

---

## 1. Qué estaba roto, medido

`selectRungByHardness` (D4.3) arregló un fallo real y lo arregló bien. El
problema era que se aplicaba a las 322 celdas **por igual**, y el catálogo dice
que no todas son lo mismo. Tres síntomas, los tres medidos en BD, no supuestos:

### 1.1 En una rotación, la rampa gasta media celda y se atasca

Block **114** (nado Z6 · desarrollo_activar · N10). Sus 10 peldaños medidos:

```
v1 0,033 · v2..v10 0,067      ← nueve formas distintas que miden LO MISMO
```

La rampa hace con eso lo único que puede: como todo empata a 0,067, su desempate
("el contiguo hacia arriba") la convierte en un paseo por índice, y en la
descarga la garantía dura de §2.6/R5 —"si existe algún peldaño permitido
estrictamente MENOS duro, se entrega ese"— solo encuentra el v1 y **desploma la
celda al v1**. Simulado sobre 12 semanas (4 carga + 1 descarga ×2):

```
peldaños :  1  1  2  3  1  2  3  4  5  1  2  3      distintos: 5 de 10
```

Cinco formas de diez, siempre las mismas, y un arranque clavado (`1 1`). El
repertorio del coach existe y el motor no lo usa. Que la dureza suba y baje ahí
**no es un dato roto**: es la definición de la celda ("rota la forma del mismo
veneno: una semana 50s a tope, otra 100s con 25s, otra la escalera 100-50-25; el
volumen no se mueve" — su propia perilla, sembrada en BD).

### 1.2 En una celda de volumen creciente, la rampa va del revés

La medida de dureza está **normalizada a volumen-en-zona constante**
(`lib/workouts/hardness.ts` mide lo que cuesta un peldaño *a volumen fijo*). En
una celda cuyo eje real ES el volumen, esa medida es ciega por construcción — y
a veces está perfectamente invertida. El caso extremo del catálogo, block **286**
(bici Z8 · N10): `corr(vi, dureza) = −0,981` contra `corr(vi, volumen) = +0,985`.

| peldaño | sesión | s en zona | dureza |
|---|---|---:|---:|
| v1 | `5x10" al 100% R'=2'` | 50 | 0,163 |
| v5 | `9x10" al 100% R'=2'` | 90 | 0,101 |
| v10 | `2x(9x10" al 100% r=2')R=5'Z1` | 180 | 0,057 |

Persiguiendo dureza alta, la rampa **empieza el plan en el peldaño 10** (la
sesión más grande de la escalera, 180 s de Z8 en la semana 1) y a partir de ahí
va **bajando volumen** semana tras semana:

```
peldaños : 10  7  6  4  6  4  3  3  3  4  3  3      volumen en zona: 180 → 70
```

Eso no es una escalera: es una escalera al revés, y el atleta la recibe entera.

### 1.3 El motor no dejaba constancia

`AssignResult.hardnessLadder` contaba `byHardness` / `byIndex`, así que en los
logs no había forma de distinguir "el motor rampó una rampa" de "el motor rampó
una rotación". El fallo era invisible desde fuera.

---

## 2. La política, por dirección y por volumen

Cuatro políticas en `lib/periodization/select-rung-by-semantics.ts`. **El orden
de precedencia importa** y es este:

| # | Condición | Política | Qué hace |
|---|---|---|---|
| 0 | sin semántica · ilegible · `confianza: 'baja'` | `fallback` | `selectRungByHardness` tal cual |
| 1 | `volumen_zona: 'creciente'` | `creciente` | paso por ÍNDICE dentro de la ventana de fase |
| 2 | `direccion: 'rotacion'` (+ constante) | `rotacion` | variedad: LRU + ventana + semilla |
| 3 | `direccion: 'hacia_continuo'` (+ constante) | `rampa` | la rampa de siempre, byte a byte |

`selectRungByHardness` **no se ha tocado**: sus 31 tests pasan sin editar una
línea. El módulo nuevo lo envuelve y lo llama para las políticas 0 y 3.

### 2.1 Rotación — variedad, no escalada

- **No se escala dureza.** El resultado sale con `targetHardness: null` y
  `step: null`. No es que no se sepa: es que esa pregunta no aplica a esta celda.
- **Se elige por menos-usado-recientemente (LRU)** sobre el LEDGER de lo que esa
  familia ya entregó en el plan. Primero las formas nunca usadas, luego las de
  uso más antiguo.
- **Ventana de anti-repetición = el repertorio menos uno.** Sin número mágico:
  una forma no vuelve hasta que han salido todas las demás. Configurable
  (`rotationWindowRungs`) por si el coach quiere ciclos más cortos. Es la idea
  del anti-duplicado semanal de `assign-catalog-workouts.ts`, subida a escala de
  plan.
- **Desempate determinista por semilla**: entre formas empatadas en LRU se entra
  por `seed % n`, con la MISMA semilla por ordinal de sesión que ya usa el
  resolutor (`weekIndex + sessionIdx*37`). Dos celdas de la misma semana entran
  por formas distintas y regenerar el plan da exactamente lo mismo.
- **El `occurrence` no se usa aquí**: el ledger se escribe por ENTREGA (no por
  semana), así que la segunda sesión de la misma familia esa semana ya ve la
  primera y coge otra forma.

### 2.2 El criterio exacto de la DESCARGA en rotación

Esto no estaba en la doctrina: `doctrina-escalera.md` no menciona la rotación en
ningún punto, y su única regla de descarga (§2 ley 6 / R5) habla de *cómo termina
una escalera*, no de qué hacer en una celda que no escala. Así que es una
decisión de este incremento, y va documentada aquí y en el docblock del módulo.

**Rotar no exime de descargar.** Dos mecanismos, y el segundo es el que muerde:

**(a) Puerta blanda.** El pool se recorta a la mitad más suave por RANGO de
dureza medida (`deloadSoftFraction`, 0,5), **empates incluidos**. Los empates se
incluyen a propósito: en una meseta (block 114, nueve formas a 0,067) recortar
por rango partiría el empate por número de peldaño, que es exactamente el
criterio arbitrario que este módulo existe para no usar. Si el recorte no quita
nada, **no quita nada — y se dice**:

```
descarga: la celda es una MESETA (10/10 formas miden ≤ 0,067), no hay mitad
blanda que recortar — la descarga la lleva el volumen de la semana
```

Es honesto y es cierto: en una celda de volumen constante donde nueve formas
cuestan lo mismo, la descarga real la hacen `target_tss` del microciclo y el
número de sesiones de la rejilla, no cambiar de forma. Fingir lo contrario sería
teatro.

**(b) Garantía estricta** — el análogo directo de §2.6/R5. Si el peldaño anterior
está medido y en el pool hay alguno **estrictamente más blando**, la elección se
restringe a esos, y la rotación sigue actuando dentro de ese subconjunto. Aquí sí
baja la carga de verdad. Si no hay nada más blando, se declara `rotacion-suelo`
en vez de fingir.

**Qué NO se aplica, y por qué.** El techo de fase de la rampa (`ceilingByPhase`)
queda **desactivado** en rotación (`rotationPhaseCeiling: false`, configurable).
En una rampa "los últimos peldaños" son los duros y en base no se tocan; en una
rotación el peldaño más duro no es un arma de pico, es **una forma más entre
iguales**, y su dureza medida es en buena parte artefacto — esas celdas están
marcadas `za_falsos_parser` / `h_falsos_parser` en el propio catálogo,
precisamente por eso. Amputar el 40 % del repertorio en base destruiría lo único
que una rotación aporta y forzaría repeticiones. La disciplina de carga de la
fase, en estas celdas, la lleva el volumen aguas arriba.

### 2.3 Qué se decidió en las 73 celdas `creciente`

**El índice manda sobre la dureza, mande lo que mande `direccion`.** Justificación:

1. La medida de dureza está normalizada a volumen constante ⇒ es **ciega** en una
   celda cuyo eje es el volumen. Medido: nado Z6 · progresión da `lin h` 0,11 con
   `lin v` 0,97; carrera Z6/Z7 dan −0,37…0,43 con 0,95–0,99; bici Z8 N9/N10 llega
   a −0,98 con +0,99.
2. La correlación volumen↔índice es **0,89–0,99** en estas celdas: el peldaño n+1
   tiene más volumen en zona que el n **por construcción del material**. El
   índice es la única elección monótona en volumen que se puede hacer sin cargar
   el `structure` de cada peldaño en runtime (705 kB de JSON).
3. La descarga baja un índice = baja volumen = baja carga. Correcto por
   construcción, sin necesidad de una garantía aparte.

Se aplica **también a las 10 celdas `rotacion · creciente`** (bici Z7 ·
Mantenimiento, 225–234): ahí el índice lleva las dos cosas a la vez — cicla la
mini-rampa 40″→45″→50″ tres veces Y suma repeticiones en la tercera vuelta.
Rotar por variedad rompería el crecimiento; el índice lo respeta.

**Coste asumido, dicho claro**: esto CAMBIA el peldaño entregado en las 73 celdas
crecientes, 63 de las cuales son `hacia_continuo` y hasta hoy iban por la rampa.
No es una regresión encubierta: es el punto 3 del encargo, y el bloque 286 de
arriba muestra qué se estaba entregando hasta ahora.

Sobre el techo de fase: la política `creciente` **sí** aplica `ceilingByPhase` y
la reserva del peldaño top a pico, traducidos al eje índice. En una celda
creciente el último peldaño es el de más volumen en zona, así que dejarlo entrar
en base es el mismo error que la rampa ya evitaba. Es estrictamente mejor que el
`mode:"index"` de emergencia, que no tenía techo ninguno.

---

## 3. Trazabilidad

`AssignResult.hardnessLadder` gana dos campos (aditivo, nadie más los leía):

```ts
byPolicy: { rampa, rotacion, creciente, fallback }   // cuántas elecciones de cada una
rotationRepeats: number                              // rotaciones que tuvieron que repetir forma
```

`rotationRepeats` es la señal honesta de "esta celda no tiene repertorio para un
ciclo completo": se marca cuando la ventana se agota **o** cuando sale la misma
forma que la entrega anterior. Las elecciones por rotación no cuentan como
`byHardness` ni como `byIndex` — no son una escalera.

---

## 4. Verificación

### 4.1 Estático y unitario

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | limpio en los ficheros de este cambio |
| `npx eslint` sobre los 8 ficheros tocados | 0 errores, 0 warnings |
| `npx vitest run` (suite COMPLETA) | **5.146 tests / 259 ficheros, todos verdes** |
| `select-rung-by-hardness.test.ts` (los 31 de la rampa) | pasan **sin editar una línea** |

**58 tests nuevos**: 14 del parser del jsonb (`progression-semantics.test.ts`),
35 de la política (`select-rung-by-semantics.test.ts`) y 9 end-to-end a través
del bucle real de asignación (`assign-catalog-workouts.test.ts` §f). Cubren:
rotación que no escala dureza y no repite en la ventana; descarga en rotación que
baja carga (con relieve y sobre meseta); celda `hacia_continuo` idéntica campo a
campo a `selectRungByHardness` en 6 escenarios; fallback sin semántica, con
confianza baja y con jsonb ilegible; determinismo con la misma semilla y
determinismo de ALCANCE (regenerar media periodización da lo mismo que
regenerarla entera).

Las curvas de los fixtures no son inventadas: son las medidas en BD de los
blocks 114, 144 y 18.

### 4.2 Prueba en vivo contra BD real

`scripts/eval/_probe-semantica-motor.ts` (archivo 2026-10-11-scripts-versionados) — **dry-run estricto**: solo SELECT
sobre `workouts` / `workout_blocks`, no se crea plan ni se escribe una sola
`workout_assignment`. Simula 12 semanas (4 carga + 1 descarga ×2 + 2, fase
`build`) con las MISMAS funciones puras que usa `assignCatalogWorkouts`.

```
npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
  scripts/eval/_probe-semantica-motor.ts (archivo 2026-10-11-scripts-versionados)
```

**Resultado: TODAS LAS CELDAS PASAN.**

#### Rotación — salen formas DISTINTAS

```
block 114 · nado Z6 · desarrollo_activar · N10   (rotacion · constante · alta)
  ANTES :  1  1  2  3  1  2  3  4  5  1  2  3     distintos:  5/10
  AHORA :  1  3  5  7  1 10  4  9  8  1  2  6     distintos: 10/10

block 144 · nado Z6 · mantenimiento · N10        (rotacion · constante · alta)
  ANTES :  2  3  1  4  1  4  5  6  7  1  4  5     distintos:  7/10
  AHORA :  1  3  5  7  2  4  9  8  6  1 10  3     distintos: 10/10
```

Las diez formas del 114 que ahora sí se entregan son diez sesiones realmente
distintas del mismo veneno, no diez etiquetas:

```
 v1  3x(10x50Z6 C/1') R=200Z1
 v2  3x(2x100Z6 C/1'45 + 4x50z6 C/1' + 4x25Z6 C/30")R=200Z1
 v3  5x100Z6 C/1'45 r=200Z1 + 10x50Z6 C/1' r=200Z1 + 20x25Z6 C/…
 v4  2x(3x100Z6 C/1'45 + 4x50Z6 C/1' + 10x25Z6 C/30")300Z1
 v5  3x(2x(1x100Z6 C/1'45 + 3x50Z6 C/1'))200Z1
 v6  3x(3x100Z6 C/1'45 + 8x25Z6 C/30")R=200Z1
 v7  3x(2x100Z6 C/1'45 + 6x50 Z6 C/1')R=200Z1
 v8  3x(4x100Z6 C/1'45" + 4x25 C/30") R=200Z1
 v9  2x(5x100z6 C/1'45" r=100Z1 + 5x50Z6 C/1')R=200Z1
v10  3x(5x100Z6 C/1'45)R=200Z1
```

**Descarga verificada** (semanas 5 y 10, índices 4 y 9): en el 114 ambas caen al
v1 (0,033) desde 0,067 — es el único estrictamente más blando de la meseta, y es
correcto: `3x(10x50)` ES la forma fácil de esa celda. En el 144, con relieve real,
las dos descargas dan formas **distintas** (v2 h=0,056 desde v7 h=0,111; luego v1
h=0,083 desde v6 h=0,111): baja Y varía.

#### Rampa — sigue saliendo escalera, idéntica a antes

```
block 18 · carrera Z3 · mantenimiento · N8       (hacia_continuo · constante)
  ANTES :  1  5  7  7  6  7  8  8  8  7  8  8
  AHORA :  1  5  7  7  6  7  8  8  8  7  8  8     ← idénticas

block  8 · carrera Z3 · desarrollo_activar · N8  (hacia_continuo · constante)
  ANTES :  1  6  7  8  7  8  8  8  8  7  8  8
  AHORA :  1  6  7  8  7  8  8  8  8  7  8  8     ← idénticas
```

Y es una escalera de verdad, con su freno en la descarga:

```
 s1        v1  h=0,056  18x500Z3 r=20"Z1
 s2        v5  h=0,111  9x1000Z3 r=40"Z1
 s3        v7  h=0,200  5x1800Z3 r=1'10"Z1
 s4        v7  h=0,200  5x1800Z3 r=1'10"Z1
 s5 (REC)  v6  h=0,167  6x1500Z3 r=1'Z1
```

#### Creciente — el volumen deja de ir al revés

```
block 286 · bici Z8 · N10        (hacia_continuo · creciente; lh −0,98 / lv +0,99)
  ANTES : 10  7  6  4  6  4  3  3  3  4  3  3     volumen en zona 180 → 70 s
  AHORA :  1  2  3  4  3  4  5  6  7  6  7  8     volumen en zona  50 → 140 s

block 533 · carrera Z4 · progresión a máximo volumen · N1
  ANTES :  1  3  4  4  3  4  8  8  8  4  8  8     distintos: 4/10
  AHORA :  1  2  3  4  3  4  5  6  7  6  7  8     distintos: 8/10
```

---

## 5. Ficheros

| Fichero | Qué |
|---|---|
| `lib/periodization/progression-semantics.ts` | el contrato del jsonb, leído con desconfianza (ante la duda, `null`) |
| `lib/periodization/select-rung-by-semantics.ts` | la bifurcación + la política de rotación + la de creciente |
| `lib/periodization/select-rung-by-hardness.ts` | **sin tocar** |
| `lib/periodization/assign-catalog-workouts.ts` | carga la columna (cascada de 3 selects), ledger de rotación, telemetría |
| `lib/periodization/resolve-catalog-workout.ts` | `CatalogBlockRow.progressionSemantics` |
| `scripts/eval/_probe-semantica-motor.ts` (archivo 2026-10-11-scripts-versionados) | la prueba en vivo (dry-run) |

La carga del catálogo baja de escalón **uno a uno** (`CATALOG_SELECTS`:
semántica → dureza → base). Con dos escalones, un despliegue sin la migración de
`progression_semantics` habría tirado también `hardness`/`hardness_span` —el
42703 de PostgREST dice "falta una columna", no cuál— y la escalera habría caído
al índice: una regresión silenciosa de D4.3 causada por una columna sin relación.

---

## 6. Lo que queda abierto

1. **La deriva dentro de la rotación (Q2 del piloto, sigue sin respuesta).** En
   habilidad Z6 la pieza larga crece 200→300 del peldaño 1 al 10, y la re-lectura
   post-parser lo **confirmó** en 7 celdas más (`deriva_pieza_larga`). Hoy la
   política de rotación trata las 10 formas como intercambiables y el LRU las
   recorre en orden de variedad, no de deriva. Si el coach dice que esa corriente
   de fondo es doctrina, la rotación tendría que preferir peldaños bajos al
   principio del plan y altos al final — un sesgo suave sobre el LRU, no un
   cambio de política.
2. **`lib/database.types.ts` está obsoleto**: no tiene `progression_semantics`,
   así que cualquier consulta con el cliente tipado de Supabase no compila. El
   probe lo esquiva tipando a mano sus dos filas. No afecta a producción
   (`assignCatalogWorkouts` habla por `SupabaseLike`), pero ya ha mordido a dos
   scripts.
