# La Z7 de descanso corto: el formato que falta, y en qué disciplina falta de verdad

> Revisado 2026-10-11: los scripts de medición que cita como fuente
> (`scripts/eval/_censo-corpus.ts` y la serie `scripts/eval/_z7-mant-*.ts`) nunca se
> versionaron — sus cifras se quedan aquí, pero no se pueden re-ejecutar desde el repo.
> El diseño sigue sin código que lo cite.

> **Qué es esto.** Un **diseño**, no una implementación. Cero código de producción
> escrito, cero escrituras en base de datos. Toda cifra lleva detrás su población
> (`n`) y su fuente. Lo que no se ha podido medir está en
> [§10](#10-lo-que-no-se-ha-podido-medir).
>
> **De dónde viene.** En la literatura el trabajo anaeróbico tiene dos formatos con
> nombre propio (Bangsbo): **producción** —descanso largo— y **mantenimiento**
> —descanso corto—. Se le preguntó al entrenador si la ausencia del segundo era
> deliberada y **respondió: «es un hueco, debería estar»**.
>
> **Dos avisos antes de leer.** (1) El hueco **existe**, medido, pero **sólo en
> bici y carrera**: en natación ya lo hace. (2) El motivo que se dio para quererlo
> —«tolerar la acidez»— **sale al revés al medirlo**: el descanso largo produce más
> estrés metabólico, no menos. El formato tiene un caso a favor, pero **es otro**.
> Ambas cosas en [§1](#1-resumen-ejecutivo).
>
> **EL ENTRENADOR YA HA CONTESTADO.** Las tres preguntas de este documento
> tienen respuesta suya, y dos de ellas cambian el encargo en lo esencial. Está
> todo en la [SEGUNDA VUELTA](#segunda-vuelta--sus-tres-respuestas-y-lo-que-cambian)
> (§11-§15). **Lo de aquí arriba sigue valiendo salvo donde la segunda vuelta
> diga lo contrario** — y en un punto se corrige a sí mismo ([§11.5](#115-la-prueba-que-hay-que-hacer-siempre-cambia-el-régimen-o-es-aritmética)).
>
> Fecha: 2026-08-29 · Vocabulario:
> [`docs/biblioteca/VOCABULARIO.md`](../biblioteca/VOCABULARIO.md)
> (su «celda» = «casilla» del código; su «bloque» = «celda»/familia del código).

---

## 1. Resumen ejecutivo

**El hueco existe y está medido. Pero no es un hueco: son dos, y en la tercera
disciplina no hay hueco ninguno.** Ésa es la corrección de fondo a lo que se
encargó.

| Disciplina | Lo más denso que hace en **Z6** | Lo más denso que hace en **Z7** | ¿Hay hueco? |
|---|---|---|---|
| **Ciclismo** | ratio **0,75** (`4x1’ cuesta 5-7% PZ6 r’=45"`) | ratio **3,60** (`2x50"Z7 R’:3’`) | **Total.** Factor 4,8 |
| **Carrera** | ratio **1,00** (`2x1’Z6 r=1’`) | ratio **1,91** (`3x1’50"Z7 r=3’30`) | **Total.** Factor 1,9 |
| **Natación** | ratio **0,44** (`4x100 C/1’45`) | ratio **0,50–1,00** (`50 c/1’`, N7–N10) | **No.** Ya lo hace |

*(ratio = descanso ÷ trabajo. Cuanto más bajo, más denso. `n` y método en [§3](#3-existe-el-hueco-lo-medido).)*

**Y una segunda corrección, más incómoda: el motivo que se dio para querer el
formato es medible, y sale al revés.** La idea era «descanso corto → tolerar la
acidez». Medido, **el descanso LARGO produce más estrés metabólico, no menos**,
porque con más descanso se va más rápido:

| serie | lactato |
|---|---|
| `4x50 máx` con **2 min** de descanso (producción) | **14,7 ± 3,1 mmol/L** |
| USRPT `20x25` con **35 s** (tolerancia) | 13,6 ± 3,1 mmol/L |
| **la propia carrera de 100 m** | 10,8 ± 3,3 mmol/L |

*(Terzi et al. 2021, n=27 nadadores de nivel nacional.)* Y la misma dirección
aparece en fisiología de la recuperación: a mayor descanso por repetición, **más
daño muscular y más días de recuperación** (Tzatzakis 2020 / Poulios 2025). **Dos
líneas independientes, misma conclusión.**

> **Esto no tumba el encargo, pero le cambia el argumento.** El formato de
> descanso corto no sirve para «sufrir más»: sirve para **otro perfil de
> rendimiento** —esfuerzo máximo largo y resistencia a la fatiga (Iaia ×3)— **y a
> menor coste de recuperación** (24-48 h frente a 72 h). Ése es el caso honesto
> para meterlo. El de la acidez, no.

Nueve hallazgos, en orden de peso:

1. **En bici y carrera el hueco es absoluto: cero piezas de 593.** De las **593
   piezas de zona alta medidas en el catálogo** para ciclismo y carrera, **ninguna
   baja de ratio 1,00**, y el mínimo absoluto es **1,91**
   (`3x1’50"Z7 r=3’30`, casilla 2041). No es que haya pocas: es que no hay. En
   ciclismo Z7 el descanso es literalmente una constante — **`R’:3’` en las 90
   casillas de las 90**.

2. **En natación NO hay hueco: ya lo hace, y lo hace por el eje de nivel.** La
   salida de su nado Z7 se aprieta según sube el nivel: `c/2’` en N1–N2 → `c/1’30`
   en N1–N4 → `c/1’15` en N5–N6 → **`c/1’` en N7–N10** (n=106 piezas con salida).
   Un `50 c/1’` da ratio **0,50–1,00 para cualquier ritmo entre 30" y 40" el 50**
   ([§3.4](#34-sensibilidad-la-conclusión-del-nado-no-depende-del-ritmo-supuesto)).
   Eso ya es formato de mantenimiento. **Lo que falta en natación no es el
   entrenamiento: es el nombre.** Nadie lo ha etiquetado, así que ningún motor
   puede pedirlo.

3. **La palabra «mantenimiento» YA ESTÁ COGIDA, y significa otra cosa.** El
   catálogo tiene un objetivo `mantenimiento` con **290 casillas en Z7**. No es el
   mantenimiento de Bangsbo: es la dosis de sostenimiento en el sentido de
   periodización. La prueba: `ciclismo Z8 mantenimiento` es `5x6" al 100% R’=2’`
   — **ratio 20,0**, lo más parecido a producción que existe. Llamar
   «mantenimiento» a la familia nueva sería el peor error posible
   ([§2](#2-antes-de-nada-mantenimiento-ya-es-una-palabra-ocupada)).

4. **El molde para construirlo es suyo y está en la Z6 de la bici.** Los diez
   peldaños de `ciclismo Z6 mantenimiento` son **exactamente una escalera de
   compresión de descanso**: `r’=1’ → 50" → 40"` a pieza fija, y luego otra vez con
   la pieza mayor. No hay que inventar la gramática: hay que subirla de zona
   ([§4.1](#41-z6-la-escalera-de-compresión-que-ya-tiene-escrita)).

5. **Él ya escribió el formato una vez, a mano, en carrera.** En su notación cruda
   aparece **`6x30"Z8 / 30"andando`** — ratio **1,00** — en 3 sesiones
   (`y2425` filas 319, 330, 344). Es el único caso inequívoco del formato en 543
   sesiones suyas. Existe en su cabeza; no existe como familia.

6. **Su Z7 no vive en lo que prescribió, vive en el catálogo.** En **543 sesiones
   suyas** del histórico el token `Z7` aparece **19 veces, en 18 sesiones (3,3 %)**.
   El catálogo, en cambio, tiene **679 casillas de Z7 en 7 familias**. Cualquier
   lectura de su doctrina de Z7 hay que hacerla en el catálogo.

7. **La familia nueva cabe en el esquema tal como está.** La base impone *una
   familia por coordenada* (disciplina × zona × objetivo). Un **objetivo nuevo**
   crea coordenada nueva y no choca con nada — no hace falta el «varios bloques por
   coordenada» que él pidió y que hoy el SQL prohíbe
   ([§6.1](#61-dónde-encaja-sin-romper-nada)).

8. **En natación la evidencia no respalda el formato: lo desaconseja.** Cero
   ensayos que manipulen la tolerancia en nadadores (Europe PMC: 48 resultados de
   «lactate tolerance» + natación, **cero ensayos**). Y el review de *EJAP* 2025
   sostiene que las series de **producción** desarrollan mejor los marcadores
   anaeróbicos que los protocolos de tolerancia. **Sumado a que ya lo hace, el
   nado queda fuera de la propuesta por dos motivos independientes.**

9. **El motor de compresión ya está construido.** `RestProgression` en
   `lib/library/block-resolver.ts:93-96` es, literalmente, *«progresión de
   DENSIDAD: el descanso se acorta semana a semana mientras el trabajo total se
   mantiene»*, con `factor_per_week` y `min_s`. **Es la transición producción →
   mantenimiento, ya cableada.** Lo que falta no es motor: es la familia y el
   nombre.

---

## 2. Antes de nada: «mantenimiento» ya es una palabra ocupada

> [!NOTE]
> **RESUELTO por él el 2026-08-29.** Descartó crear un objetivo nuevo y descartó
> renombrar sus 290 casillas: *«el descanso corto entra como otra escalera dentro
> de la Z7 que ya tienes»*. **La colisión desaparece** — «mantenimiento» sigue
> siendo suyo y significando lo suyo. Esta sección se conserva porque explica por
> qué su decisión es la correcta, no porque quede nada que decidir.

Esto va primero porque condiciona todo lo demás.

El catálogo tiene un objetivo llamado `mantenimiento`. Reparto en Z7 (n=679
casillas de Z7, `source='coach_imported'`):

| disciplina · objetivo | casillas |
|---|---|
| `natacion · desarrollo_generico` | 100 |
| `natacion · mantenimiento` | 100 |
| `ciclismo · desarrollo_generico` | 90 |
| `ciclismo · mantenimiento` | 90 |
| `carrera · desarrollo_generico` | 99 |
| `carrera · desarrollo_progresion` | 100 |
| `carrera · mantenimiento` | 100 |

**Ese `mantenimiento` no es el de Bangsbo.** Medido sobre las casillas reales:

| casilla | notación | ratio | qué es de verdad |
|---|---|---|---|
| `ciclismo Z8 mantenimiento` N1 | `5x6" al 100% R’=2’` | **20,0** | producción pura |
| `ciclismo Z7 mantenimiento` N5 | `5x40"Z7 R’:3’Z1` | **4,50** | producción |
| `carrera Z7 mantenimiento` N1 | `3x20"Z7 r=1’30` | **4,50** | producción |
| `natacion Z8 mantenimiento` N10 | `8x25 c/1’` | ≈3,6 | producción |

Su `mantenimiento` quiere decir **«la variante de dosis contenida»** — mantener la
cualidad viva dentro de la periodización —, no «descanso corto». De hecho es
**el objetivo con MENOS volumen** de cada coordenada, no el más denso.

> [!WARNING]
> **Si la familia nueva se llama «mantenimiento» se crea la cuarta colisión de
> vocabulario del proyecto**, y de las peores: misma palabra, misma zona, sentido
> opuesto. `VOCABULARIO.md` ya documenta tres. No añadamos otra.

**Nombre propuesto: `tolerancia`.** Razones: (a) es el término del oficio en
natación —*lactate tolerance* frente a *lactate production*—, (b) no colisiona con
ningún objetivo existente, (c) dice lo que el atleta siente. **La palabra final la
elige él**; lo innegociable es que no sea «mantenimiento».

---

## 3. ¿Existe el hueco? Lo medido

### 3.1 Método, y por qué es creíble

- **Dos corpus.** El catálogo (`workouts` con `source='coach_imported'`,
  **n=2.999 casillas**) y su notación cruda
  (`historico-tp/{y2425,y2526}/workouts.csv`, **n=604 sesiones**).
- **La criba del atleta aplicada.** De las 229 sesiones de nado del histórico,
  **61 las escribió el atleta** (registro de club: `GRUPO`, `rt 200`, `aer1/2/3`,
  tiempos registrados). Quedan **543 sesiones suyas**. Se reutiliza
  `scripts/eval/_censo-corpus.ts`, que ya trae la criba.
- **Paginación con `.range()`**, no `.limit()` — PostgREST corta en 1.000 filas.
- **Motor de medida propio** (`scripts/eval/_z7-mant-motor.ts`), deliberadamente
  conservador, **validado antes de usarlo contra 12 casos conocidos de su
  notación**. No toca `lib/workouts/parser.ts` (zona vedada).
- **Clasificador declarado**: ratio = descanso ÷ trabajo.
  `≤1,0` mantenimiento · `1,0–2,5` intermedio · `≥2,5` producción.

### 3.2 El catálogo: 962 piezas de zona alta clasificadas

Piezas en Z7 / Z8 / «al 100%», con trabajo y descanso legibles:

| disciplina · zona · objetivo | manten. | interm. | produc. | % manten. |
|---|---:|---:|---:|---:|
| `carrera Z7 desarrollo_generico` | **0** | 67 | 68 | 0 % |
| `carrera Z7 mantenimiento` | **0** | 8 | 82 | 0 % |
| `carrera Z8 desarrollo_generico` | **0** | 0 | 32 | 0 % |
| `carrera Z8 mantenimiento` | **0** | 0 | 8 | 0 % |
| `ciclismo al 100% desarrollo_generico` | **0** | 0 | 128 | 0 % |
| `ciclismo al 100% mantenimiento` | **0** | 0 | 100 | 0 % |
| `ciclismo Z7 mantenimiento` | **0** | 0 | 90 | 0 % |
| `ciclismo Z8 desarrollo_generico` | **0** | 0 | 10 | 0 % |
| `natacion Z7 desarrollo_generico` | 38 | 89 | 42 | 22 % |
| `natacion Z7 mantenimiento` | 38 | 98 | 30 | 23 % |
| `natacion Z8 desarrollo_generico` | 28 | 0 | 0 | 100 % |

**Bici y carrera: 0 de 593 piezas.** Sin matices. El ratio mínimo de todo ese
conjunto es **1,91**; el suelo del formato de mantenimiento es 1,00.

**El 22–23 % del nado hay que leerlo con cuidado y en parte se cae.** Esas 38+38
piezas son casi todas `4x25/5"`. Leída la frase entera, no son una serie de
mantenimiento: son **una cola de esprints al final de una serie de producción**:

```
2x75 c/4’;4x25/5"                        ← [39] N1 natacion Z7 mantenimiento
2x(2x75 c/5’; 2x25/5")R’:3’ o 200Z1      ← [30] N1 natacion Z7 desarrollo_generico
1x100 c/4’;2x50 c/1:15; 4x25/5"          ← [243] N5 v7
```

Los 75 y 100 van a `c/4’`–`c/5’` (producción franca) y los `25/5"` son un racimo
final de ~90 s. **Mi clasificador leía el descanso de dentro del racimo y lo
llamaba mantenimiento; en contexto es un rematador de producción.** Se corrige
aquí en lugar de dejarlo contar.

**Lo que sí sostiene el nado es otra cosa, y es más fuerte** — [§3.4](#34-sensibilidad-la-conclusión-del-nado-no-depende-del-ritmo-supuesto).

### 3.3 Su notación cruda: 543 sesiones suyas

Primero la cobertura, porque sin ella un «no aparece» no vale nada:

| disciplina | sesiones suyas | mencionan Z7/Z8/100 % | con medida extraída |
|---|---:|---:|---:|
| carrera | 228 | **4** | 1 |
| ciclismo | 147 | **39** | 21 |
| natación | 168 | **8** | 4 |

**Sólo 51 de 543 sesiones (9,4 %) hablan de zona alta.** El histórico no es donde
vive su Z7 — es una temporada de un atleta, y en ella la Z7 apenas aparece.

Barrido incluyendo las formas de descanso que las regex de reloj no ven
(`/ 30"andando`, `+ 45" suave`, `/1’20"Z1`):

| disciplina | mantenimiento | producción |
|---|---:|---:|
| carrera | **3** | 0 |
| ciclismo | 0 | **43** |
| natación | 3 (colas de esprint) | 0 |

Las tres de carrera son la misma sesión repetida tres semanas:

```
20'Z1  4x40" progresivos ——— 6x800/1' Z6  5' Z1  6x30"Z8 / 30"andando. ——— 5'Z1
                                               ↑
                              ratio 1,00 — el formato, en su mano
```

Y las 43 de ciclismo son todas producción, con ratios de 3,0 a 9,0:
`8x(15"Z7 + 45" suave)` (3,0) · `6x20"Z7/1’40suave` (5,0) · `2x20" al 100% /3’ suaves` (9,0).

> **Veredicto de esta sección.** El formato no le es ajeno —lo escribió en
> carrera, a Z8, con recuperación andando— pero **no existe como familia en
> ninguna de las tres disciplinas, y en bici no existe en absoluto.**

### 3.4 Sensibilidad: la conclusión del nado no depende del ritmo supuesto

En natación la salida (`c/T`) incluye el nado, así que el descanso depende del
ritmo. **Para que la conclusión valga, tiene que aguantar todo el rango
plausible.** Aguanta:

| salida | 50 en 30" | 33" | 35" | 38" | 40" |
|---|---:|---:|---:|---:|---:|
| `c/2’` | 3,00 | 2,64 | 2,43 | 2,16 | 2,00 |
| `c/1’30` | 2,00 | 1,73 | 1,57 | 1,37 | 1,25 |
| `c/1’15` | 1,50 | 1,27 | 1,14 | 0,97 | 0,88 |
| **`c/1’`** | **1,00** | **0,82** | **0,71** | **0,58** | **0,50** |

**`50 c/1’` es formato de mantenimiento para cualquier ritmo del rango.** Y vive
en los niveles 7 a 10 (n=40 piezas). El eje de nivel del nado Z7 **es** el eje
producción → mantenimiento:

| salida | n | niveles donde vive |
|---|---:|---|
| `50 c/2’` | 12 | N1–N2 |
| `50 c/1’30` | 32 | N1–N4 |
| `50 c/1’15` | 22 | N5–N6 |
| `50 c/1’` | 40 | **N7–N10** |

---

## 4. Las familias vecinas: su mejor referencia

### 4.1 Z6: la escalera de compresión que ya tiene escrita

Cuánto comprime en Z6 (n=853 piezas medidas):

| disciplina | mín | p10 | mediana | piezas con ratio ≤1,0 |
|---|---:|---:|---:|---|
| natación Z6 | **0,44** | 0,51 | 0,64 | **343 de 443 (77 %)** |
| ciclismo Z6 | **0,75** | 0,75 | 1,00 | **110 de 192 (57 %)** |
| carrera Z6 | **1,00** | 1,00 | 1,45 | **73 de 218 (33 %)** |

**Sabe comprimir. Lo hace todos los días. Simplemente no lo sube a Z7.**

Y los diez peldaños de `ciclismo Z6 mantenimiento` N5 son, literalmente, el
diseño que hace falta:

```
v1   3x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=5’) en llano   ← apertura compuesta
v2   3x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20")r’=3’ en llano    ← el macro se aprieta
v3   2x6x30" PZ6 cuesta 3-4% r’=1’   PZ2 R’=3’ Z1   ratio 2,00  ┐
v4   2x6x30" PZ6 cuesta 3-4% r’=50"  PZ2 R’=3’ Z1   ratio 1,67  │ tramo A: pieza 30"
v5   2x6x30" PZ6 cuesta 3-4% r’=40"  PZ2 R’=3’ Z1   ratio 1,33  ┘
v6   6x1’ cuesta 5-7% PZ6 r’=1’15 PZ2               ratio 1,25  ┐
v7   6x1’ cuesta 5-7% PZ6 r’=1’   PZ2               ratio 1,00  │ tramo B: pieza 1’
v8   6x1’ cuesta 5-7% PZ6 r’=45"  PZ2               ratio 0,75  ┘
v9   4x1’30 cuesta 5-7%PZ6 r’=2’   PZ2              ratio 1,33  ┐ tramo C: pieza 1’30
v10  4x1’30 cuesta 5-7%PZ6 r’=1’30 PZ2              ratio 1,00  ┘
```

**La gramática: dos aperturas compuestas + tres tramos de (pieza fija, descanso que
se comprime), con la pieza creciendo de tramo en tramo.** Es suya. Sólo hay que
cambiarle la zona.

Y su eje de **nivel** en esa misma familia mueve **sólo el número de vueltas**:
N1–N2 `2x(…)` · N3–N5 `3x(…)` · N6–N8 `4x(…)` · N9–N10 `5x(…)`. Todo lo demás,
idéntico.

### 4.2 Su Z7 de producción: la recuperación es una constante

`ciclismo Z7 mantenimiento` N5, los diez peldaños:

```
v1  5x40"Z7 R’:3’Z1     v4  5x40"Z7 R’:3’Z1     v7  7x40"Z7 R’:3’Z1
v2  4x45"Z7 R’:3’Z1     v5  4x45"Z7 R’:3’Z1     v8  6x45"Z7 R’:3’Z1
v3  3x50"Z7 R’:3’Z1     v6  3x50"Z7 R’:3’Z1     v9  5x50"Z7 R’:3’Z1
```

**`R’:3’` en los diez. En los noventa de la columna entera.** Su propia `perilla`
lo dice: *«series secas de Z7 al R 3′ plano; la onda 40″→45″→50″ como esqueleto»*.
El peldaño mueve la pieza y las repeticiones; **el descanso no se toca jamás**.

`carrera Z7 mantenimiento` N5 mueve algo más, pero sus diez peldaños viven entre
3,00 y 4,50 — y la columna entera no baja de **1,91**:

```
v1  3x(3x30"Z7 r=1’30)R=3’Z1  (3,00)      v6  2x(3x40"Z7 r=3’)R=3’Z1   (4,50)
v3  8x30"Z7 r=1’30"           (3,00)      v8  4x1’Z7 r=3’              (3,00)
v5  6x40"Z7 r=2’              (3,00)      v10 3x1’20Z7 r=4’            (3,00)
```

### 4.3 Z8, el vecino por arriba

`carrera Z8 desarrollo_generico` N5 crece hacia la pieza única
(`6x10"Z8 r=2’` → … → `60" Z8`), dirección `hacia_continuo`.
`ciclismo Z8 mantenimiento` crece en repeticiones a descanso fijo
(`5x6" al 100% R’=2’` → `9x6"`, luego `2x(3x10" r=2’)` → `2x(6x10")`).
**Ninguno comprime.** El vecino de arriba no aporta molde; el de abajo sí.

### 4.4 Su dualidad de la Z6, comprobada

Dijo que su Z6 persigue las dos cosas —tiempo arriba y trabajo total— «y lo decide
el peldaño». **Está en la forma, y se ve en los tres peldaños que él mismo
escribió** (`VOCABULARIO.md` §«la progresión avanza en DOS ejes»):

```
3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1     750 m Z6 · salida 45"
3x(150Z6 r=100Z1 + 6x25 Z6 C/30")R=200Z1     900 m    · salida 30"   ← sube por los dos
3x(200Z6 r=100Z1 + 8x50 Z6 C/1' )R=200Z1   1.800 m    · salida 1'    ← cede tiempo, dobla volumen
```

**Sirve de modelo, y con una condición.** La maniobra «cede en un eje para saltar
en el otro» es exactamente lo que una familia de tolerancia necesita, **pero el
eje que se cede no puede ser el descanso**: si el descanso se abre, deja de ser
tolerancia y vuelve a ser producción. En Z7 la dualidad tiene que resolverse
**cediendo pieza o repeticiones, nunca ratio**. Es la diferencia de fondo entre
una familia de Z6 y una de Z7, y es una decisión de doctrina — suya.

---

## 5. La literatura

**Regla de esta sección: ninguna cifra sin fuente.** Lo que no se ha podido
verificar contra la fuente primaria va marcado como tal.

### 5.1 La definición operativa, de la fuente primaria vigente

**Bangsbo J, Kissow J, Hostrup M (2025).** *Speed Endurance Training to Improve
Performance.* Scand J Med Sci Sports 35(7):e70091. DOI 10.1111/sms.70091 —
*open access*. Cita textual:

> «SET is divided into "production training" (SET-P), which focuses on high
> anaerobic, primarily glycolytic, ATP turnover during repeated short intervals
> (**10–40 s**) with relatively long recovery periods, for example, **30-s
> intervals separated by 3 min** of recovery, and "maintenance training" (SET-M)
> with exercise periods lasting **5–120 s** with shorter recovery periods to
> develop fatigue during repeated bouts, for example, **1-min intervals separated
> by 1 min** of recovery.»

La tabla de prescripción, de **Mohr M & Iaia FM (2014)**, *Sports Science
Exchange* 27(126):1-9 — **publicación divulgativa, no revista indexada**:

| | pieza | recuperación | intensidad | repeticiones |
|---|---|---|---|---|
| Velocidad | 2-5 s | >10× | 100 % | 6-24 |
| **Producción** | **10-40 s** | **>5×** | 70-100 % | **4-12** |
| **Mantenimiento** | **20-90 s** | **= el trabajo (1:1)** | **50-100 %** | **4-12** |

Confirmado por un grupo independiente: **Stöggl TL, Strepp T, Wiesinger HP,
Haller N (2024).** Front Physiol 15:1414307. DOI 10.3389/fphys.2024.1414307 —
producción recuperación **4-6×**, mantenimiento **1-3×**.

> [!IMPORTANT]
> **Corrección a la premisa del encargo.** Se dijo que el mantenimiento lleva
> «descanso corto, igual o menor que el trabajo». **El canon publicado es 1× a
> 3×, con suelo en 1:1. Ninguna fuente primaria prescribe por debajo de 1:1.**
> Esto mueve la propuesta: los peldaños que bajan de 1,00 lo hacen **por su
> corpus, no por la literatura**, y van marcados.

Y el techo de honestidad del propio Stöggl 2024:

> «Exact recommendations of interval duration, recovery duration and recovery
> activity during SET cannot be provided at present.»

**No verificado:** *Fitness Training in Football* (Bangsbo, 1994/2007) y
**Hostrup & Bangsbo (2017)** J Physiol 595(9):2897-2913. Los ratios se les
atribuyen en fuentes secundarias, pero no se ha leído el original. **Cadena
secundaria, no primaria.**

### 5.2 ¿Son dos estímulos distintos? Sí en rendimiento, no en mecanismo

**A nivel de rendimiento la disociación está replicada tres veces**, con el mismo
protocolo de 20 s cambiando sólo el descanso:

- **Iaia et al. (2015)**, PLoS ONE 10(9):e0138096, n=13. Producción (1:6) → Yo-Yo
  IR2 **+10,1 %**. Mantenimiento (1:2) → 200 m **26,59 → 26,02 s** (p<0,01) e
  índice de decremento a la baja, **pero el tiempo total de sprints repetidos
  empeoró**. Textual: *«these two training strategies target different
  determinants»*.
- **Iaia et al. (2017)**, PLoS ONE 12(2):e0171462, **n=29 con control**, el diseño
  más limpio. Descanso corto (1:3) → 200 m +2,0 %, Yo-Yo IR2 **+11,4 %**.
  Descanso largo (1:6) → 20 m +2,7 %, sprints repetidos +3,6 %.
- **Vitale et al. (2018)**, Res Sports Med 26(4):436-449. Mismo patrón.

**Patrón:** descanso corto → esfuerzo máximo **largo** y resistencia a la fatiga;
descanso largo → **velocidad pura**.

**Pero a nivel molecular no hay dos mecanismos.** El propio review de 2025 lo dice:

> «The effects of SET are evident regardless of whether the SET has been carried
> out as production or maintenance training.»

Y hay una disociación que conviene conocer antes de vender el formato:
**Jeppesen et al. (2024)**, Med Sci Sports Exerc 56(9):1709-1721, n=24 ciclistas
muy entrenados — **el grupo que mejoró no adaptó las proteínas, y el que las
adaptó no mejoró** (6×30 s: contrarreloj de 4 min **+3,8 %**, cero cambio
molecular; 12×30 s: PFK +20 %, Na⁺-K⁺ α₁ +50 %, **sin mejora de rendimiento**).

### 5.3 El techo de volumen, que es más bajo de lo que parece

**Bangsbo 2025, §7, textual:**

> «the finding that SET with **6 repetitions was as effective as 12 repetitions**
> […] and SET **twice a week was as beneficial as four times** […] suggesting that
> **high SET volume is unnecessary for major performance gains**»

- **Jeppesen 2024**: 12 repeticiones fue **peor** que 6, no igual.
- **Skovgaard et al. (2017)**, J Appl Physiol 122(1):48-59, n=18 corredores:
  duplicar la frecuencia (cada 2 días vs cada 4) **no compró nada** en 10 km.

**Techo citable: 6-10 repeticiones, ~3-5 minutos de trabajo real por sesión.**

### 5.4 Recuperación entre sesiones: el dato contraintuitivo

Dos estudios gemelos, futbolistas, diseño cruzado, n=10 cada uno:

- **Tzatzakis et al. (2020)**, Int J Sports Physiol Perform 15(3):395-408 —
  producción **1:5**: velocidad deprimida **72 h**, CK elevada **72 h**, fuerza
  **48 h**.
- **Poulios et al. (2025)**, Int J Sports Physiol Perform 20(10):1349-1362 —
  mantenimiento **1:1**: velocidad recuperada en **≤24 h**, fuerza **48 h**.
  Textual: *«Increased work-to-rest ratio causes higher levels of exercise-induced
  muscle damage»*.

> **Dentro de cada familia, MÁS descanso por repetición = MÁS daño y MÁS días de
> recuperación**, porque con más descanso se corre más rápido. El formato denso
> **cuesta menos días**, no más. Esto es directamente relevante para cuántos días
> caben en su semana.

**Frecuencia:** 2 sesiones/semana bastan (Skovgaard 2017; Jeppesen 2024).
**Fase de la temporada: NO ESTABLECIDO.** Bangsbo 2025 cierra reconociéndolo:
*«studies on optimizing SET in the weeks leading to competition are also
essential»*. Si el diseño fija una fase, **es doctrina suya, no literatura**.

### 5.5 Natación: cero estudios. Es un resultado, no una laguna del buscador

Dos censos independientes en Europe PMC:

- «speed endurance production» + «speed endurance maintenance»: **17 artículos en
  toda la base**, todos de fútbol o velocistas de atletismo. Cruzados con `swim*`:
  **2 resultados, ambos reviews** que mencionan la natación como ejemplo de prueba,
  no como población.
- `"lactate tolerance" AND (swimming OR swimmers)`: **48 resultados, CERO
  ensayos** con la tolerancia como variable manipulada.
- `"speed endurance" AND (swimming OR swimmers)`: **cero estudios** que prueben
  producción vs mantenimiento en nadadores en el agua.

> **No existe ni un solo estudio de intervención que aplique la distinción
> producción/mantenimiento a nadadores.** La única comparación cabeza a cabeza del
> mundo es **en 13 futbolistas** (Iaia et al. 2015). Correr no es nadar:
> **esos números no se trasladan a la piscina.**

Agrava el problema que **la natación no transfiere**: bici y carrera transfieren
entre sí, la natación no (**Millet et al. (2002)**, Int J Sports Med 23(1):55-63,
n=4).

**Y el contexto de población, que es determinante:** toda esa literatura es de
**nadadores puros de 50-200 m**, buena parte adolescentes (media 15,4 años) o
niños de 9-11. **Su atleta es de triatlón**, donde el segmento de nado dura 20-60
min a intensidad casi constante. **La transferencia no está validada.**

### 5.6 La inversión: más descanso produce MÁS estrés, no menos

Es el hallazgo que le da la vuelta al motivo del encargo. El review de **EJAP 2025
(Papadimitriou et al.)** sostiene que las series de **producción** (descanso
largo) desarrollan mejor los marcadores anaeróbicos que los protocolos de
**tolerancia** (HIIT tradicional, USRPT). Y el dato medido lo respalda
(**Terzi et al. 2021**, n=27 nadadores de nivel nacional):

| serie | lactato pico |
|---|---|
| `4x50 máx` con **2 min** (producción) | **14,7 ± 3,1 mmol/L** |
| USRPT `20x25` con **35 s** (tolerancia) | 13,6 ± 3,1 mmol/L |
| la propia **carrera de 100 m** | 10,8 ± 3,3 mmol/L |

**La serie de descanso largo produce un 36 % más de lactato que la carrera
entera.** «Más descanso = menos estrés metabólico» es falso.

**Converge con la fisiología de la recuperación** de [§5.4](#54-recuperación-entre-sesiones-el-dato-contraintuitivo):
a mayor descanso por repetición, más daño muscular y más días de recuperación
(Tzatzakis 2020, Poulios 2025). **Mismo mecanismo: con más descanso se va más
rápido, y lo que cuesta es la velocidad.** Dos literaturas distintas —lactato en
nadadores, cinética de recuperación en futbolistas— apuntando a lo mismo.

### 5.7 Maglischo abandonó ese vocabulario él mismo

**No se dan números de *Swimming Fastest* porque no se ha podido leer la fuente.**
Lo que sí está verificado: en **2012** (*Journal of Swimming Research* 19(2))
Maglischo **sustituyó las zonas nombradas por lactato** por zonas de tipo de fibra
(En-1/En-2/En-3 + Sp), y sostiene que el sprint no tiene que ver con nadar a
concentraciones concretas de lactato. Los términos Sp1/Sp2 de su diapositiva de
2013 aparecen bajo el encabezado *«Training schemes used around the world»* — es
el marco que **expone para sustituirlo**, no el suyo.

> **Consecuencia para el nombre.** «Tolerancia» viene de un marco que su propio
> autor jubiló hace catorce años. Sigue siendo la palabra del oficio, pero no es
> la palabra de la ciencia actual. Se mantiene la propuesta de nombre por
> legibilidad, **con el aviso puesto** ([§8](#8-lo-que-le-queda-por-decidir-a-él)).

### 5.8 Discrepancia de ratios sin resolver — usar rango, no valor

| fuente | producción | mantenimiento |
|---|---|---|
| Stöggl et al. 2024 | **4-6×** | **1-3×** |
| Mohr & Iaia 2014 | **>5×** | **1×** |
| Review EJAP 2025 | **1:5-1:8** | — |

**No cuadran.** Cualquier cifra que se cablee tiene que ser **un rango
configurable, no un valor**. Es además regla suya: los parámetros de doctrina son
variables, no constantes.

### 5.9 La recuperación activa en nado: su `r=100Z1` está en cuestión

**Cinco estudios de Toubekis en nadadores, replicado:** con descansos **≤2 min**,
la recuperación **pasiva preserva mejor el rendimiento**. La activa al **50-60 %**
de la velocidad de 100 m cuesta **2,5-2,8 %**, y la caída no aparece en el primer
sprint sino **a partir del segundo**. Al **40 %** el coste desaparece.

Y un desacoplamiento que importa: la recuperación activa **baja el lactato de 18,3
a 14,1 mmol/L y sube el pH de 7,12 a 7,23 sin mejorar el tiempo**. Marcador y
rendimiento, separados.

**Esto toca su corpus directamente**: sus recuperaciones de nado son `r=100Z1` —
**activas**. ¿A qué % de su velocidad de 100 va su Z1?

**No se puede contestar hoy, y conviene decir por qué:**

- El único umbral de nado registrado en base es **`css_swim_s_per_100m = 70`**, y
  existe para **1 de 21 atletas** (`athlete_physiology`).
- La banda de Z1 como % del umbral vive en **`lib/zones.ts`, zona vedada**: se
  describe, no se lee ni se parchea.
- Sin una marca de 100 m medida de este atleta, el % es inderivable.

**Lo único que se puede afirmar:** su recuperación de nado es activa, los descansos
medidos en su piscina son de 10-30 s (**muy por debajo de los 2 min** del umbral de
Toubekis), y por tanto **cae de lleno en el régimen donde la evidencia prefiere la
pasiva**. Si la propuesta llegara a tocar natación, esto habría que resolverlo
antes. Como no la toca ([§6.4](#64-natación-no-se-propone-familia-nueva)), queda
**señalado como pregunta abierta**, no como cambio.

### 5.10 La literatura confirma la medición del nado, por otro camino

Medido sobre **370 repeticiones de piscina suyas**
(`docs/investigacion/descanso-entre-repeticiones.md` §4): el descanso **no escala
con la distancia** — 10" plano de 25 a 150 m; p50 = 10", p90 = 30".

Un 50 (~30 s) con 10-20" es ratio **1:0,5**. Un 25 (~15 s) con 10" es **1:0,7**.

> **En la piscina ya trabaja en régimen de mantenimiento, y por debajo del suelo
> 1:1 del canon. En bici y carrera trabaja en producción.** Su Z7 de bici medido
> en el histórico es `20"Z7/1’40`, nueve de nueve idénticos: **exactamente 1:5**,
> el ratio canónico de producción.

Dos mediciones independientes —la mía sobre el catálogo
([§3.4](#34-sensibilidad-la-conclusión-del-nado-no-depende-del-ritmo-supuesto)) y
ésta sobre 370 repeticiones del histórico— **dicen lo mismo**. Es el resultado más
sólido del documento.

### 5.11 Un conflicto interno que hay que resolver antes de cablear nada

Sus propios documentos no dicen lo mismo sobre qué es la Z7:

| documento | qué DECÍA (todo esto está corregido desde el 2026-08-29 — ver la nota del final de esta sección) |
|---|---|
| `docs/metodologias/pyramidal.md` | «Z7 neuromuscular, Z8 anaeróbico» |
| `docs/metodologias/estructura-sesion-validez.md` §3.3 | «Z7-Z8 · Velocidad / anaeróbico-**aláctico**» |
| El encargo | «Z7 = anaeróbico **láctico** / tolerancia» |

**La fisiología decide:** en una pieza de 30 s a tope la glucólisis aporta el
**70 %** de la energía y la PCr el 29 % (Bangsbo 2025, citando Nevill et al.
1996). **Un `20"Z7` no es aláctico** — y, medido en la segunda vuelta,
**tampoco lo es un `6"`**: tras un solo sprint de 6 s el lactato muscular ya está
en 28,6 mmol/kg (Gaitanos 1993, biopsia). **La categoría «aláctico» no existe a
ninguna duración**
([§11.6](#116-la-fisiología-aláctico-no-es-defendible-a-ninguna-duración)). Si la Z7 es la casilla de tolerancia
láctica, la sección Z7-Z8 de `estructura-sesion-validez.md` está aplicando
literatura del régimen equivocado. **No se ha tocado nada; queda señalado.**

> [!NOTE]
> **Él contestó a esto el 2026-08-29**: *«depende de la pieza — dime el corte y
> separo la zona en dos»*. El corte, medido, está en
> [§11](#11-el-corte-de-la-z7-dónde-está-medido). **Pero partir la zona no cierra
> este conflicto**: sigue sin decidirse qué sistema energético nombra cada mitad
> ([§15, punto 2](#15-dónde-este-segundo-encargo-estaba-equivocado)).

> [!NOTE]
> **CERRADO el 2026-08-29 por él: «las dos, y las separa el corte de carrera».**
> De las tres etiquetas, **«aláctica» se retira** —está medida como falsa a
> cualquier duración— y las otras dos se reparten por el corte: **por debajo
> neuromuscular, por encima láctica**. Ya no está sólo señalado: está aplicado.
> Los sitios que decían «aláctico» y lo que dicen ahora:
>
> | fichero | decía | dice |
> |---|---|---|
> | `docs/metodologias/estructura-sesion-validez.md` §3.1 y §3.3 | «Velocidad / anaeróbico-aláctico» | «Velocidad / neuromuscular-glucolítico», con las 4 mediciones y las 5 citas en una caja `[!IMPORTANT]` |
> | `docs/metodologias/umbral-natacion-z4.md` §5 | Z7 «Velocidad / aláctico» · Z8 «Sprint puro / aláctico» | «neuromuscular-glucolítico» · «vía de los fosfágenos dominante», con el aviso |
> | `docs/metodologias/pyramidal.md` §3 | «Z7 neuromuscular» a secas | «neuromuscular por debajo del corte y glucolítica por encima» |
> | `docs/investigacion/descanso-entre-repeticiones.md` | «ratios 1:4 a 1:10 para trabajo aláctico» | «para calidad máxima por repetición en Z7-Z8» + el porqué |
> | `lib/ai/swim/session-validity.ts` · `expert-checks.ts` | «la banda aláctica» · «velocidad-aláctico» | la cinética de PCr sigue entera; la CATEGORÍA se retira, con la cita |
> | `scripts/issurin-doc.md` · `variacion-distribucion-entre-bloques.md` | «velocidad máxima (aláctica)», de Issurin | se cita sin la etiqueta y se dice por qué: el residual es suyo, el nombre del sistema no |
>
> **La cita que lo sostiene, para que nadie lo reponga:** tras UN sprint de 6 s la
> PCr ha caído un 57 % y el lactato muscular está en **28,6 mmol/kg** de peso seco
> —el reparto ya es mitad y mitad— (**Gaitanos et al. 1993**, *J Appl Physiol*
> 75(2):712-719, n=8, **biopsia**); la glucólisis arranca «within 5 s»
> (**Hultman & Sjöholm 1983**); y **Chamari & Padulo (2015)**, *Sports Med Open*
> 1:9, piden decir **«phosphagens pathway»**.

---

## 6. La propuesta

### 6.1 Dónde encaja sin romper nada

La base impone **una familia por coordenada** (disciplina × zona × objetivo):
`workout_families` lleva `unique (discipline_id, zone_id, objective_id,
owner_user_id)` y `workout_blocks` un `unique` sobre
`(discipline_id, zone_id, objective_id, level_id)`. Medido el 2026-08-21: 502
bloques → 502 coordenadas, 1:1 perfecto.

**Un objetivo nuevo (`tolerancia`) crea coordenada nueva.** No choca, no obliga a
levantar ningún `unique`, y no necesita el «varios bloques por coordenada» que él
pidió y que hoy el SQL prohíbe. La familia entra por la puerta que ya existe.

> [!WARNING]
> **Estatuto de lo que sigue.** Estos números son **doctrina de entrenador
> configurable, no parámetros respaldados por la ciencia.** Razones, todas
> medidas: (a) no existe ni un ensayo de este formato en natación
> ([§5.5](#55-natación-cero-estudios-es-un-resultado-no-una-laguna-del-buscador));
> (b) las fuentes discrepan entre sí en los ratios
> ([§5.8](#58-discrepancia-de-ratios-sin-resolver--usar-rango-no-valor));
> (c) el review de 2025 dice que **los efectos no dependen del formato**; y (d) el
> motivo que se dio para quererlo sale al revés al medirlo
> ([§5.6](#56-la-inversión-más-descanso-produce-más-estrés-no-menos)).
> **Cablear esto como constante sería un error.** Va como rango, y lo calibra él.

### 6.2 Los diez peldaños — **ciclismo Z7 · tolerancia**, nivel N5

Es donde el hueco es mayor (factor 4,8) y donde el molde vecino es más limpio.
**Calcado de la gramática de su `ciclismo Z6 mantenimiento`**: dos aperturas
compuestas + tres tramos de pieza fija con el descanso comprimiéndose.

Todos los peldaños quedan dentro del techo de volumen de
[§5.3](#53-el-techo-de-volumen-que-es-más-bajo-de-lo-que-parece) (6-10
repeticiones, 3-5 min de trabajo real) **y dentro de su propio sobre medido**
(su `7x40"Z7` = 4,7 min).

| # | peldaño | ratio | repes · trabajo | de dónde sale |
|---|---|---:|---|---|
| v1 | `2x(40"Z7/20"; 30"Z7/20"; 20"Z7/20" r’=5’)` | — | 6 · 3,0′ | **forma suya** (Z6 mant. v1) · **piezas suyas** |
| v2 | `2x(40"Z7/20"; 30"Z7/20"; 20"Z7/20")r’=3’` | — | 6 · 3,0′ | **forma suya** (Z6 mant. v2: el macro se aprieta) |
| v3 | `2x(3x40"Z7 r’=1’20)R’=5’Z1` | 2,00 | 6 · 4,0′ | **pieza suya** · ratio en banda de literatura (1-3×) |
| v4 | `2x(3x40"Z7 r’=1’)R’=5’Z1` | 1,50 | 6 · 4,0′ | **paso de compresión suyo** (Z6 mant. v3→v5) |
| v5 | `2x(4x40"Z7 r’=40")R’=5’Z1` | 1,00 | 8 · 5,3′ | **suelo del canon** + su `2x1’Z6 r=1’` |
| v6 | `2x(3x45"Z7 r’=1’10)R’=5’Z1` | 1,56 | 6 · 4,5′ | **pieza suya** (45") · nuevo tramo |
| v7 | `2x(3x45"Z7 r’=45")R’=5’Z1` | 1,00 | 6 · 4,5′ | **suyo** (Z6 mant. v7 es exactamente 1,00) |
| v8 | `2x(3x45"Z7 r’=35")R’=5’Z1` | **0,78** | 6 · 4,5′ | **sólo su corpus** (Z6 mant. v8 = 0,75) — **bajo el canon** |
| v9 | `2x(3x50"Z7 r’=50")R’=6’Z1` | 1,00 | 6 · 5,0′ | **pieza suya** (50") · tramo C |
| v10 | `2x(3x50"Z7 r’=40")R’=6’Z1` | **0,80** | 6 · 5,0′ | **sólo su corpus** — **bajo el canon** |

**Las tres procedencias, separadas y sin mezclar:**

| procedencia | qué aporta |
|---|---|
| **Su corpus** *(innegociable)* | las piezas `40"/45"/50"` son las tres únicas de su Z7 bici (n=90); el macro `R’` de 3-6′ Z1; la forma compuesta de v1-v2; la estructura en tres tramos; que el tramo final lleve la pieza mayor |
| **Su familia vecina** *(Z6 mant. bici, n=100)* | el mecanismo «pieza fija, descanso que baja en tres escalones»; los ratios de llegada 1,00 y 0,75-0,78; que el macro suba un escalón al final |
| **Sólo literatura** | la banda 1-3× del formato y el **suelo 1:1**; el techo de 6-10 repeticiones y 3-5 min |

> [!CAUTION]
> **v8 y v10 bajan de 1:1, y ninguna fuente primaria prescribe por debajo de 1:1.**
> Se proponen **sólo** porque su propia Z6 de bici llega a 0,75 y su piscina a
> 0,44-0,50. **Es extrapolación de su práctica, no de la ciencia.** Si él prefiere
> quedarse en el suelo del canon, se eliminan y la familia acaba en 1,00 — la
> propuesta sigue en pie.

### 6.3 Los diez peldaños — **carrera Z7 · tolerancia**, nivel N5

| # | peldaño | ratio | repes · trabajo | procedencia |
|---|---|---:|---|---|
| v1 | `3x(3x20"Z7 r=40")R=3’Z1` | 2,00 | 9 · 3,0′ | forma `3x(Nx…)R=3’Z1` **suya** (Z6 mant. carrera) |
| v2 | `3x(3x20"Z7 r=30")R=3’Z1` | 1,50 | 9 · 3,0′ | **suyo** (su Z6 carrera mant. vive en 1,50) |
| v3 | `3x(4x20"Z7 r=20")R=3’Z1` | 1,00 | 12 · 4,0′ | **suyo** (`6x30"Z8 / 30"andando` = 1,00) |
| v4 | `3x(3x30"Z7 r=1’)R=3’Z1` | 2,00 | 9 · 4,5′ | pieza 30" **suya** (su Z7 carrera más corta) |
| v5 | `3x(3x30"Z7 r=45")R=3’Z1` | 1,50 | 9 · 4,5′ | **suyo** (`3x(2x30"Z6 r=45")R=3’Z1`, literal) |
| v6 | `2x(4x30"Z7 r=30")R=3’Z1` | 1,00 | 8 · 4,0′ | **suyo** (el `/30"andando` de su histórico) |
| v7 | `2x(4x40"Z7 r=1’)R=4’Z1` | 1,50 | 8 · 5,3′ | pieza 40" **suya** |
| v8 | `2x(3x40"Z7 r=40")R=4’Z1` | 1,00 | 6 · 4,0′ | **suelo del canon** a pieza de 40" |
| v9 | `2x(3x50"Z7 r=50")R=4’Z1` | 1,00 | 6 · 5,0′ | pieza 50" **suya** · ratio **canon** |
| v10 | `2x(3x50"Z7 r=40")R=4’Z1` | **0,80** | 6 · 5,0′ | **sólo su corpus** — **bajo el canon** |

**En carrera la procedencia es más fuerte que en bici**: v3, v5 y v6 son
transposiciones directas de cosas que él ha escrito (`r=45"` a 30" de pieza;
`30"/30"` andando). **Sólo v10 sale del canon**, y v8-v9 son exactamente el suelo
1:1 de la literatura.

### 6.4 Natación: **no se propone familia nueva**

Ésta es la parte donde el encargo se cae, y conviene decirlo claro. **Dos motivos
independientes, y cualquiera de los dos basta:**

**1. Ya lo hace.** `50 c/1’` en N7–N10 (n=40) da ratio 0,50–1,00 para cualquier
ritmo plausible. Y medido por otro camino sobre **370 repeticiones suyas de
piscina**, su descanso es p50 = 10" y p90 = 30"
([§5.10](#510-la-literatura-confirma-la-medición-del-nado-por-otro-camino)):
estructuralmente **ya trabaja en régimen de mantenimiento, por debajo del suelo
del canon**. Crear una familia de tolerancia en nado sería **duplicar lo que ya
existe con otro nombre**, y el catálogo ya arrastra duplicados señalados en sus
propias `perillas` (`v4≡v5`, `v8≡v9`).

**2. La evidencia no lo respalda; en nado apunta al revés.** Cero ensayos
(§5.5), y el review de EJAP 2025 sostiene que en nadadores las series de
**producción** desarrollan mejor los marcadores anaeróbicos
([§5.6](#56-la-inversión-más-descanso-produce-más-estrés-no-menos)).

**Lo que sí falta en natación es una etiqueta.** Hoy esas casillas viven bajo
`desarrollo_generico` y `mantenimiento`, mezcladas con las de `c/2’` que son
producción franca. Ningún motor puede pedir «dame trabajo de tolerancia en nado»
porque nada lo distingue. **La propuesta para nado es marcar, no crear** — y cómo
se marque (un flag en la casilla, un `objetivo` distinto para las de salida
apretada) es decisión suya.

**Y una pregunta abierta que hay que resolver antes de tocar nada de nado:** sus
recuperaciones son `r=100Z1`, **activas**, con descansos de 10-30 s. La evidencia
en nadadores prefiere la **pasiva** por debajo de 2 min de descanso
([§5.9](#59-la-recuperación-activa-en-nado-su-r100z1-está-en-cuestión)).

### 6.5 El eje de nivel (los otros nueve niveles)

De su `ciclismo Z6 mantenimiento`: **el nivel mueve sólo el número de vueltas**,
todo lo demás idéntico. Aplicado aquí:

| niveles | vueltas |
|---|---|
| N1–N2 | `1x(…)` o `2x(…)` con menos repeticiones |
| N3–N5 | `2x(…)` |
| N6–N8 | `3x(…)` |
| N9–N10 | `3x(…)` con una repetición más por vuelta |

**Esto es lo más flojo de la propuesta.** Su Z6 escala así, pero su Z7 de
producción escala moviendo repeticiones *y* pieza. Cuál de los dos ejes vale para
tolerancia **no está medido y no me lo invento**: es la primera pregunta de
[§8](#8-lo-que-le-queda-por-decidir-a-él).

---

## 7. Lo innegociable y lo que es variación

Separarlo es regla suya, y aquí va separado.

### Innegociable — sale de su corpus con población detrás

1. **Las piezas de Z7 son 40"/45"/50" en bici** (n=90 casillas, sin excepción) y
   **20"–1’20" en carrera** (n=100).
2. **El macro-descanso entre vueltas es Z1 y largo**: `R’:3’`–`5’` bici, `R=3’`–`4’`
   carrera. En las **479 casillas de Z7 de bici y carrera** no hay una sola vuelta
   sin macro-descanso franco; en las 90 de `ciclismo Z7 mantenimiento` es
   **`R’:3’` en las 90**. **Comprimir el micro no autoriza a tocar el macro.**
3. **La estructura es en vueltas**, `Nx(Mx pieza)`, no serie corrida — salvo en los
   peldaños que él marca como «serie pura», que van al final.
4. **El macro sube un escalón en los dos últimos peldaños** (v9–v10), nunca antes.
   Es invariante declarado en su columna de nado Z6.
5. **La pieza crece de tramo en tramo y nunca decrece dentro de un tramo.**

### Innegociable — sale de la literatura, no de él

6. **Techo de volumen: 6-10 repeticiones, 3-5 min de trabajo real por sesión.**
   Doce repeticiones fue **peor** que seis en ciclistas muy entrenados
   ([§5.3](#53-el-techo-de-volumen-que-es-más-bajo-de-lo-que-parece)). Coincide con
   su propio sobre medido (`7x40"` = 4,7′), así que no hay conflicto.
7. **Suelo de ratio 1:1.** Ninguna fuente primaria prescribe por debajo. Bajar de
   ahí es decisión suya y va marcada como tal en las tablas.
8. **Dos sesiones por semana bastan.** Duplicar la frecuencia no compró nada
   (Skovgaard 2017).

### Variación — se puede mover sin traicionar nada

- El número exacto de repeticiones por vuelta (3, 4, 5).
- Los pasos intermedios de compresión (`1’20 → 1’ → 40"` podría ser
  `1’15 → 55" → 40"`).
- Si el tramo C lleva 2 o 3 vueltas.
- El terreno en bici (llano / cuesta 3-4 %): él usa ambos en Z6.
- El orden de los tramos dentro de los diez peldaños.

---

## 8. Lo que le queda por decidir a él

### La pregunta previa, que hay que hacerle antes que las demás

> **El motivo que dio para querer el formato no se sostiene medido.** «Descanso
> corto para tolerar la acidez» va al revés: el descanso largo produce **más**
> lactato (14,7 vs 13,6 mmol/L) y **más** daño muscular. El formato sigue
> teniendo un caso a favor —otro perfil de rendimiento, a menor coste de
> recuperación—, **pero es un caso distinto del que él dio.**
>
> **Hay que volver a preguntárselo con esto delante.** Si lo que quería era que el
> atleta sufriera la acidez, lo que pidió no se lo da. Si lo que quería era
> resistencia a la fatiga en esfuerzos máximos largos, sí — y entonces la
> propuesta de [§6](#6-la-propuesta) va bien encaminada.

### Lo que la literatura ya contesta (y él puede aceptar o no)

| pregunta | respuesta medida | fuerza |
|---|---|---|
| ¿Cuántos días caben en la semana? | **2 sesiones/semana bastan**; 4 no compraron nada | Skovgaard 2017, n=18 |
| ¿Cuánto hay que dejar entre sesiones? | **24-48 h** tras tolerancia (1:1); **72 h** tras producción (1:5) | Tzatzakis 2020 / Poulios 2025, n=10+10 |
| ¿Cuánto volumen por sesión? | **6-10 repes, 3-5 min**; 12 fue peor que 6 | Bangsbo 2025 / Jeppesen 2024 |
| ¿En qué fase entra? | **NO ESTABLECIDO.** Bangsbo 2025 lo reconoce como hueco abierto | — |

**El dato que más le puede cambiar el plan:** la tolerancia **cuesta menos días de
recuperación que la producción**. Si hoy raciona la Z7 por lo cara que sale,
la de descanso corto le sale más barata.

### Lo que sólo puede decidir él

> [!NOTE]
> **Tres de estos siete ya tienen respuesta suya (2026-08-29).** El **2** (el
> nombre) queda sin objeto: no hay objetivo nuevo, hay una escalera dentro de la
> celda. El **5** (natación) queda cerrado: etiqueta, no familia
> ([§14](#14-natación-cerrado-en-una-línea)). El **7** (qué es la Z7) recibe una
> respuesta parcial —partir por pieza— que **no cierra el conflicto**
> ([§15](#15-dónde-este-segundo-encargo-estaba-equivocado)). Los cuatro
> restantes siguen abiertos, y la segunda vuelta añade tres más
> ([§12.5](#125-entonces-dónde-cuelga--la-propuesta) y
> [§13.3](#133-y-una-consecuencia-que-él-tiene-que-decidir)).

1. **El eje de nivel.** ¿La tolerancia escala por vueltas (como su Z6 mant.) o por
   pieza+repeticiones (como su Z7 de producción)? **No está medido.**
2. **El nombre.** `tolerancia` es propuesta, y **viene de un marco que Maglischo
   jubiló en 2012** ([§5.7](#57-maglischo-abandonó-ese-vocabulario-él-mismo)). Lo
   único cerrado es que **no puede ser «mantenimiento»**
   ([§2](#2-antes-de-nada-mantenimiento-ya-es-una-palabra-ocupada)).
3. **¿Convive con la producción o la sustituye?** Los datos no lo dicen: hoy no hay
   con qué comparar porque el formato no existe en el catálogo. **Aviso:** el
   review de 2025 sostiene que **los efectos no dependen del formato**, así que
   «sustituir» podría no costar nada — o podría perder el perfil de velocidad pura
   que la producción sí da (Iaia ×3).
4. **El suelo del ratio.** La propuesta baja a 0,78–0,80 en dos peldaños. **El
   canon no baja de 1,00.** Su Z6 llega a 0,75 en bici y 0,44 en nado. ¿Hasta dónde
   deja bajar?
5. **Natación: ¿marcar o no marcar?** Si acepta que ya lo hace, queda decidir cómo
   se etiqueta lo que ya está ([§6.4](#64-natación-no-se-propone-familia-nueva)).
6. **La recuperación de nado, activa o pasiva.** Sus `r=100Z1` son activas y sus
   descansos de 10-30 s caen en el régimen donde la evidencia prefiere la pasiva
   ([§5.9](#59-la-recuperación-activa-en-nado-su-r100z1-está-en-cuestión)).
7. **Qué es la Z7, de una vez.** Sus propios documentos la llaman neuromuscular,
   aláctica y láctica en tres sitios distintos
   ([§5.11](#511-un-conflicto-interno-que-hay-que-resolver-antes-de-cablear-nada)).
   Sin eso cerrado, cualquier familia de Z7 se cablea sobre arena.

---

## 9. Dónde el encargo estaba equivocado

Se pidió explícitamente que se dijera. Ocho cosas, y la primera es la grande:

1. **«Sus 345 marcas de Z7».** No cuadra con nada contable. Lo real: **679
   casillas** de Z7 en el catálogo (7 familias, 70 bloques-nivel); 519 casillas
   cuyo texto contiene el token; 595 apariciones del token en el catálogo; y **19
   apariciones en las 543 sesiones suyas del histórico**. Ninguna combinación da
   345. La cifra habrá que reconstruirla o retirarla.

2. **«Las 345 marcas son todas del primer tipo».** En bici y carrera, cierto y
   rotundo (0 de 240). **En natación, no**: `50 c/1’` en N7–N10 es formato de
   mantenimiento para cualquier ritmo del rango, y son 40 piezas.

3. **«De las 229 sesiones de nado, 66 las escribió el atleta».** Medido hoy con la
   criba del repo: **61**, no 66. Y el módulo `_censo-corpus.ts` **está siendo
   editado por otro agente mientras yo medía** (cambió a las 15:37 de hoy, de 4
   señales de criba a 7; entre mi primera y mi segunda ejecución el recuento pasó
   de 36 a 61). Las cifras de este documento son de la versión de las 15:37.

4. **El encargo daba por hecho que el hueco era uno.** Son dos disciplinas con
   hueco total, una sin hueco, y con factores muy distintos (4,8 en bici, 2,7 en
   carrera). Tratarlo como un solo hueco habría producido una familia de nado
   redundante.

5. **El encargo no avisaba de que «mantenimiento» ya es un objetivo del catálogo
   con 290 casillas en Z7.** Es el riesgo más caro de todo el trabajo y no estaba
   en el encargo. Si se hubiera implementado sin mirar, la colisión habría entrado
   en base de datos.

6. **«Mantenimiento: descanso corto, tolerar la acidez.»** Las dos mitades fallan.
   El **ratio** no es «igual o menor que el trabajo» sino **1× a 3×, con suelo en
   1:1** (Stöggl 2024; Mohr & Iaia 2014) — ninguna fuente primaria baja de 1:1. Y
   la **acidez** va al revés: el descanso largo produce más lactato (14,7 vs 13,6
   mmol/L, Terzi 2021) y más daño muscular (Tzatzakis 2020 / Poulios 2025). **El
   formato no sirve para sufrir más.**

7. **El encargo daba por supuesto que producción y mantenimiento son dos estímulos
   distintos.** A nivel de **rendimiento** sí, replicado tres veces (Iaia 2015,
   2017; Vitale 2018). A nivel **molecular no**, y el propio review de Bangsbo
   2025 lo dice: *«The effects of SET are evident regardless of whether the SET has
   been carried out as production or maintenance training»*. Vender la familia
   nueva como «otro estímulo» sería pasarse de lo que la evidencia sostiene.

8. **«Usa el agente `investigador-cientifico` … el campo dice *speed endurance
   production vs maintenance*.»** Acertado como término de búsqueda, **pero la
   búsqueda devuelve sobre todo un vacío**: 17 artículos en toda Europe PMC usan
   ambos términos, **cero en natación**, cero metaanálisis, y ningún estudio de
   comparación directa pasa de n=29. El encargo esperaba parámetros; lo que hay es
   una base empírica pequeña y sesgada (varones jóvenes, fútbol y atletismo, **cero
   mujeres**, cero triatletas).

**Lo que el encargo acertó de pleno:** mandar cribar al atleta (sin la criba, las
sesiones de club habrían metido `aer1/aer2` como falsos positivos de zona), exigir
`.range()`, avisar de que buscar «Z7» en la literatura no encuentra nada, pedir que
las tres procedencias fueran separadas —sin esa exigencia, el suelo 1:1 del canon
y el 0,75 de su Z6 se habrían mezclado en una sola cifra—, y **dar autoridad para
tumbar el encargo**: sin ella, la inversión del punto 6 se habría quedado en una
nota a pie de página en vez de en el resumen.

---

## 10. Lo que no se ha podido medir

- **La fase del año.** Ni el catálogo ni el histórico fechan la Z7 por mesociclo,
  así que la pregunta «¿en qué fase entra?» no tiene respuesta medible hoy.
- **702 casillas de Z6/Z7/Z8 sin medida de densidad** (34 % de esa población). Casi
  todas escriben el descanso **en metros** (`r=100Z1`, `R=200Z1`) en vez de en
  reloj. Convertirlas exige un ritmo de Z1 supuesto y no se ha hecho.
- **El ritmo real del atleta en Z7.** Se ha usado banda (30"–40" el 50) y se ha
  comprobado que la conclusión aguanta todo el rango
  ([§3.4](#34-sensibilidad-la-conclusión-del-nado-no-depende-del-ritmo-supuesto)),
  pero no hay ritmo medido.
- **Carrera en metros** (`5x200Z6 r=1’30`): sin ritmo de carrera no se convierte a
  densidad. Quedan fuera de la tabla de ratios; las de carrera en tiempo sí entran.
- **Si el formato «funciona» para este atleta.** No hay ni una sesión ejecutada de
  tolerancia con la que contrastar. Todo lo de aquí es diseño.
- **A qué % de su velocidad de 100 va su Z1 de nado.** Es la pregunta que abre la
  evidencia de Toubekis. El único umbral de nado en base es
  `css_swim_s_per_100m = 70`, y sólo para **1 de 21 atletas**; la banda de Z1 vive
  en `lib/zones.ts`, **zona vedada** (se describe, no se lee ni se parchea); y no
  hay marca de 100 m medida. **Inderivable hoy**
  ([§5.9](#59-la-recuperación-activa-en-nado-su-r100z1-está-en-cuestión)).
- **Dos fuentes primarias no leídas**, citadas por cadena secundaria: *Fitness
  Training in Football* (Bangsbo, 1994/2007) y **Hostrup & Bangsbo (2017)**,
  J Physiol 595(9):2897-2913 (Wiley devuelve 403). Los ratios se les atribuyen de
  forma consistente, pero **no se ha leído el original**.
- **Maglischo (*Swimming Fastest*)**: no se ha podido comprobar si usa literalmente
  «lactate production/tolerance sets». **No se da ningún número suyo.**
- **La cinética de W′** quedó abierta. Lo que sí hay es la de fosfocreatina tras 30 s
  máximos (Bogdanis 1995/1996, n=14 y n=8, **en ciclismo**): 65 % a 1,5 min, 79 % a
  3,8 min, 85 % a 6 min. **Ni a los 6 minutos se recupera del todo** — la regla de
  entrenador «3-5 min = recuperación completa» es optimista. No se ha trasladado a
  natación porque la modalidad es distinta.

---

## Reproducir las cifras

Todos en `scripts/eval/`, solo lectura, con
`npx dotenvx run -f .env.local --quiet -- npx tsx <fichero>`:

| script | qué contesta |
|---|---|
| `_z7-mant-censo.ts` | el mapa: zonas, objetivos, poblaciones |
| `_z7-mant-que-es.ts` | qué es el objetivo `mantenimiento` en Z7 |
| `_z7-mant-motor.ts` | el motor de medida (regex propias, no toca el parser) |
| `_z7-mant-autotest.ts` | los 12 casos conocidos que validan el motor |
| `_z7-mant-veredicto.ts` | el barrido de clasificación en los dos corpus |
| `_z7-mant-nado-lupa.ts` | el nado en detalle: salidas, niveles, peldaños |
| `_z7-mant-cierre.ts` | cobertura, compresión en Z6, sensibilidad |
| `_z7-mant-alternantes.ts` | el punto ciego: `/30"andando`, `+45" suave` |
| `_z7-mant-modelo-z6.ts` | el molde vecino, peldaño a peldaño |
| `_z7-mant-345.ts` | de dónde sale (y de dónde no) la cifra de 345 |
| `_z7-mant-criba.ts` | auditoría de la criba del atleta |
| `_z7-mant-semantica.ts` | `perilla` / `esqueleto` de las familias de Z7 |
| `_z7-mant-z1-ritmo.ts` | si hay umbral de nado en base (hay uno, de 21) |
| `_z7-mant-comprobar.ts` | comprobación final de las cifras del resumen |
| `_z7-mant-min.ts` | el ratio mínimo por disciplina y zona |

> [!NOTE]
> Todos importan `_censo-corpus.ts`, que **es de otro agente y cambió durante esta
> medición** (15:37 del 2026-08-29: la criba pasó de 4 señales a 7). Las cifras de
> este documento son de esa versión. Si el módulo vuelve a cambiar, los recuentos
> de sesiones suyas se moverán; los del catálogo, no.

---
---

# SEGUNDA VUELTA — sus tres respuestas, y lo que cambian

> **Fecha: 2026-08-29, misma jornada.** El entrenador contestó a las tres
> preguntas de la primera vuelta. Dos de sus respuestas **cambian el encargo en
> lo esencial**; la tercera lo confirma. Lo de arriba sigue siendo válido salvo
> donde se diga aquí.

| # | Lo que preguntó la primera vuelta | Lo que él contestó |
|---|---|---|
| 1 | Sus docs definen la Z7 de tres formas incompatibles | **«Depende de la pieza. Un 6" y un 60" son cosas distintas aunque los dos digan Z7. Dime el corte y separo la zona en dos.»** |
| 2 | ¿Objetivo nuevo (`tolerancia`) o renombrar? | **«Ni una cosa ni otra. El descanso corto entra como otra escalera dentro de la Z7 que ya tienes. Menos vocabulario, más cerca de tu estructura.»** |
| 3 | El motivo que dio era falso; ¿sigue en pie? | **«Sí, por ese motivo — sigue adelante.»** Adopta el motivo medido: distinto perfil a menor coste de recuperación |

**Lo que su respuesta 2 resuelve de golpe:** la colisión de vocabulario de
[§2](#2-antes-de-nada-mantenimiento-ya-es-una-palabra-ocupada) **desaparece**. No
se crea objetivo, no se renombran sus 290 casillas, «mantenimiento» sigue siendo
suyo y significando lo suyo. El nombre `tolerancia` de [§6](#6-la-propuesta) deja
de ser un objetivo y pasa a ser, como mucho, el nombre de una escalera dentro de
la celda.

---

## 11. El corte de la Z7: dónde está, medido

**Resumen: el corte que pide no es el mismo en las tres disciplinas, y en dos de
ellas no está donde él lo describe.** En una ya está trazado, en otra sí existe
pero en otro sitio, y en la tercera no hay corte que trazar.

**Y un hallazgo que no buscaba:** el único corte real —el de carrera, entre 60 y
75 s— **cae encima de dos fronteras publicadas** que él no ha leído: la línea de
1 min de Chamari & Padulo (2015) y el cruce anaeróbico/aeróbico de 78,6 s de
Gastin & Suppiah (2026, 102 estudios). **Su doctrina dobla el descanso justo donde
el esfuerzo deja de ser predominantemente anaeróbico**
([§11.6](#116-la-fisiología-aláctico-no-es-defendible-a-ninguna-duración)).

### 11.1 Cómo se reparten sus piezas de Z7 (n=650)

| duración | ciclismo | carrera | natación |
|---|---:|---:|---:|
| 15 s | — | 6 | — |
| 18 s (25 m) | — | — | 35 |
| 20 s | — | 12 | — |
| 25 s | — | 3 | — |
| 30 s | — | **47** | — |
| 35 s (50 m) | — | — | **106** |
| 40 s | **30** | 29 | — |
| 45 s | **30** | 7 | — |
| 50 s | **30** | 5 | — |
| 53 s (75 m) | — | — | **125** |
| 60 s | — | **55** | — |
| 70 s (100 m) | — | — | 69 |
| 75–120 s | — | 61 | — |

*(650 piezas de Z7: 315 escritas en tiempo, 335 estimadas de metros con la banda
de ritmo declarada en [§3.4](#34-sensibilidad-la-conclusión-del-nado-no-depende-del-ritmo-supuesto).)*

### 11.2 Ciclismo: el corte ya está trazado, y es la frontera Z7/Z8

Su catálogo, piezas en tiempo:

| zona | piezas | descansos |
|---|---|---|
| Z6 | 30, 60, 90, 120 s | 40–120 s |
| **Z7** | **40, 45, 50 s** | **180 s, y sólo 180 s** |
| Z8 | 10 s | 60 s |
| Z8 «al 100 %» | **6, 10, 20, 30 s** | 60–180 s |

**No hay ningún 6" dentro de su Z7 de bici: los 6" viven en Z8.** La Z7 de bici es
una banda de diez segundos de ancha (40–50 s). **No hay nada que partir.** El
corte que él describe —«un 6" y un 60" son cosas distintas»— es exactamente la
frontera Z7/Z8 que su catálogo **ya tiene dibujada**.

> [!WARNING]
> **Y aquí aparece una contradicción entre su catálogo y su práctica.** En su
> notación cruda, su Z7 de bici es **20 s**, no 40–50: `6x20"Z7/1’40suave`,
> `8x20"Z7 r=1’40`, once piezas, todas a 20 s y todas con descanso de 100 s.
> **Su catálogo dice que un Z7 de bici dura 40–50 s; lo que él prescribió dice
> que dura 20 s.** Es un factor de 2 en la definición de la zona.
>
> Y va más lejos: en su práctica, `6x20"Z8/1’20"` y `6x20"Z7/1’40` **duran lo
> mismo**. En lo que prescribió, **la duración NO distingue Z7 de Z8 en bici** —
> los distingue el descanso. Justo lo contrario de lo que él propone ahora.
>
> **Esto hay que resolverlo antes de partir nada**, porque partir por duración una
> zona cuya duración su propia práctica contradice es construir sobre arena.

### 11.3 Carrera: sí hay corte, y está en 60 s — no en 6"

Su Z7 de carrera va de 15 a 120 s (n=225) y **sí cambia de régimen**, pero por
arriba:

| | n | descanso absoluto (mediana) | reparto de descansos |
|---|---:|---|---|
| pieza **≤ 60 s** | 164 | **120 s** | 90 s ×30 · 120 s ×90 · 180 s ×40 · 240 s ×4 |
| pieza **> 60 s** | 61 | **240 s** | 180 s ×13 · 210 s ×2 · **240 s ×46** |

**El descanso se dobla, 120 → 240 s, al pasar de 60 a 75 s de pieza.** Y coincide
con el mayor hueco de la distribución: entre 60 s y 75 s no usa ningún valor.
**Ese corte es suyo, no mío: está en sus cifras, n=225.**

**Y cambia SOLO el descanso.** Se pidió comprobar los tres ejes; los tres,
barriendo cortes (mediana a cada lado):

| corte | n < / ≥ | descanso ABS | repeticiones | volumen total |
|---|---|---|---|---|
| 30 s | 21 / 204 | 90 → 180 s | 4 → 4 | 60 → 210 s |
| 45 s | 97 / 128 | 120 → 180 s | 4 → 3 | 120 → 250 s |
| 60 s | 109 / 116 | 120 → 180 s | 4 → 3 | 120 → 270 s |
| **75 s** | 164 / 61 | **120 → 240 s** | 4 → 3 | 150 → 300 s |
| 90 s | 182 / 43 | 120 → 240 s | 4 → 3 | 180 → 360 s |

**El descanso da un salto (se dobla); las repeticiones y el volumen sólo
derivan.** El régimen que cambia es el del descanso, y sólo ése. El salto más
limpio cae entre **60 y 75 s**.

Pero es un corte por arriba —separa «hasta el minuto» de «más del minuto»—, **no
el corte corto/largo que él describe**. Y su Z7 de carrera **solapa con su Z8**
(Z8 de carrera: 10, 15, 20, 30 s): en la banda 15–30 s hay piezas de las dos
zonas. Ahí el solape es real y sí habría algo que ordenar.

### 11.4 Natación: no hay corte que trazar

Las cuatro «duraciones» del nado (18, 35, 53, 70 s) son las cuatro distancias de
piscina —25, 50, 75 y 100 m— convertidas con una banda de ritmo. **Los huecos
entre ellas son el largo de la piscina, no una decisión de doctrina.** Partir la
Z7 de nado por duración sería partirla por la longitud del vaso.

### 11.5 La prueba que hay que hacer siempre: ¿cambia el régimen, o es aritmética?

Se pidió comprobar si las dos mitades se comportan distinto. **En bici, no — y el
motivo es aritmético.**

Su ciclismo Z7, las 90 casillas: el descanso absoluto es **180 s en las 90, con
mínimo 180 y máximo 180**. Un solo valor. Por tanto:

```
pieza 40 s → ratio 180/40 = 4,50
pieza 45 s → ratio 180/45 = 4,00      ← esto NO son tres regímenes:
pieza 50 s → ratio 180/50 = 3,60         es 180 dividido por tres números
```

> [!CAUTION]
> **Corrección a mi propia primera vuelta.** En
> [§4.2](#42-su-z7-de-producción-la-recuperación-es-una-constante) presenté ese
> gradiente 4,50 → 4,00 → 3,60 como si describiera algo. **No describe nada**: es
> una constante dividida por la duración. Cualquier «tendencia» del ratio contra
> el tamaño de pieza en su bici es un artefacto. Lo que sí es real, y más fuerte,
> es que **el descanso no varía nunca**.

En carrera el descanso **sí** toma cinco valores (90, 120, 180, 210, 240 s) y sí
salta entre el 60 y el 75 s: ahí el régimen es real.

**Y en bici no cambia ninguno de los tres ejes.** Partiendo por el único sitio
posible (45 s): descanso **180 → 180** (idéntico), repeticiones 6 → 4 y volumen
240 → 200 s — y esas dos últimas son, otra vez, la aritmética de tres tamaños de
pieza dentro de una banda de diez segundos.

> **Dicho como se pidió: en ciclismo el corte sería MÍO, no suyo.** Nada en sus
> cifras lo respalda.

### 11.6 La fisiología: «aláctico» no es defendible a ninguna duración

Se pidió usarla **como referencia, no como decisor**. Así va — y da dos cosas: una
etiqueta que hay que retirar, y una coincidencia con su corte que no esperaba.

#### La etiqueta «aláctico» está medida como falsa, y desde 1983

No es que deje de ser defendible a partir de cierto segundo. **No lo es en ningún
punto**, porque la glucólisis no tiene retraso de activación:

| medición | fuente |
|---|---|
| Tras **UN solo sprint de 6 s**: la PCr ha caído un **57 %** y el lactato muscular está en **28,6 mmol/kg** de peso seco | **Gaitanos et al. (1993)**, *J Appl Physiol* 75(2):712-719, n=8, **biopsia** |
| La fosforilasa de glucógeno pasa del **12 % en reposo al 47 % dentro de los primeros 6 s** | **Parolin et al. (1999)**, *Am J Physiol* 277(5):E890-900, n=6, biopsias a 6/15/30 s |
| Lactato muscular **36 mmol/kg** a los 10 s | **Jacobs et al. (1983)**, *J Appl Physiol* 55(2):365-367, n=22 |
| «Glycolysis began within 5 s after initiation of contraction» | **Hultman & Sjöholm (1983)**, *J Physiol* 345:525-532, n=9 |

Y la crítica al término está **publicada y revisada por pares**: Chamari &
Padulo (2015), *Sports Med Open* 1:9, sostienen que en vez de «anaerobic a-lactic
pathway» debe decirse **«phosphagens pathway»**, y que llamar a estos esfuerzos
«anaerobic a-lactic exercises» es incorrecto.

> [!CAUTION]
> **`docs/metodologias/estructura-sesion-validez.md` §3.3 llamaba a la banda Z7-Z8
> «velocidad / anaeróbico-aláctico».** No es una simplificación pedagógica
> discutible: es una categoría que la literatura ha medido que no existe. **Y su
> Z7 de carrera tiene 204 de 225 piezas de 30 s o más**, donde ni siquiera la
> versión benévola del término se sostiene.
>
> **YA NO lo dice.** Cuando se escribió esto quedaba sólo señalado, fuera del
> alcance del diseño. El 2026-08-29 él decidió retirar la etiqueta y se retiró de
> los seis sitios en que aparecía: ver la nota del final de
> [§5.11](#511-un-conflicto-interno-que-hay-que-resolver-antes-de-cablear-nada).

#### El cruce PCr/glucólisis: entre 6 y 20 s, y la dispersión es real

- **Tasas instantáneas**: la PCr hace pico a los ~3-6 s y la glucólisis la cruza
  hacia los **~5-8 s** (Gastin & Suppiah 2026, sobre datos de Gastin & Lawson 1994).
- **Acumulado**: no hay un número. A los **6 s el reparto ya es ~50/50**
  (Gaitanos 1993, el único con biopsia justo ahí). A los 10 s, Serresse (1988)
  dice que la PCr aún gana y Sousa (2017) que ya gana la glucólisis. A los 15 s,
  Archacki (2024, n=50) da **tres respuestas distintas según el tipo de atleta**
  — fondistas 47/41, deportes de equipo 35/57, velocidad-fuerza 45/48.

**Parte de esa dispersión no es ruido de método: es variación entre atletas.**

#### La coincidencia: su corte de carrera cae sobre dos fronteras publicadas

Su corte medido —el descanso se dobla entre **60 y 75 s**
([§11.3](#113-carrera-sí-hay-corte-y-está-en-60-s--no-en-6))— no lo eligió
mirando literatura. Y cae encima de dos líneas que la literatura sí traza:

| frontera publicada | dónde está | fuente |
|---|---|---|
| «High Intensity Efforts» → «Endurance Intensive Efforts» | **1 min** | Chamari & Padulo (2015), *Sports Med Open* 1:9 |
| Cruce anaeróbico / aeróbico (el aeróbico pasa a mandar) | **78,6 s** (IC ±1,1) | Gastin & Suppiah (2026), *Sports Med*, 102 estudios, 311 puntos |

Reparto acumulado en esa banda (misma fuente): a **60 s**, 58 % anaeróbico /
42 % aeróbico; a **75 s**, 51 / 49.

> **Su doctrina dobla el descanso justo donde el esfuerzo deja de ser
> predominantemente anaeróbico.** Nadie se lo dijo: sale de sus 225 piezas. Es la
> mejor validación externa que tiene este documento — y es de él, no mía.

#### Lo que la fisiología NO decide aquí

- **Ciclismo (40-50 s)**: la banda entera cae en territorio glucolítico. **La
  fisiología no separa nada dentro de diez segundos.** Refuerza §11.2: ahí no hay
  corte que hacer.
- **La frontera que sí sería fisiológica** —donde la PCr deja de mandar— está en
  la banda de los **6-20 s**, que es donde vive su **Z8**, no su Z7. Otra vez: el
  corte que él describe es la frontera Z7/Z8.
- **Si algún día quiere una casilla realmente dominada por fosfágenos**, el corte
  tendría que estar **por debajo de 6 s** — y ahí ya no hay datos. A 6 s el
  reparto es mitad y mitad.

#### Dos avisos de método que vienen con estas cifras

1. **El error de predicción del modelo agregado es de ±12-14 %**, muy superior a
   lo que sugieren sus intervalos de confianza estrechos. Los propios autores
   piden que la tabla se lea con cautela.
2. **Un `6"` aislado y un `10x6"` son metabólicamente distintos.** En el décimo
   sprint de 10×6 s **no hubo cambio en el lactato muscular**: la potencia venía
   de PCr y del sistema aeróbico (Gaitanos 1993). **Un modelo que asigne la misma
   zona a los dos describe mal el estímulo** — y esto toca de lleno a la escalera
   de tolerancia, que es precisamente repetición corta con descanso corto.

**No verificado:** no hay ninguna biopsia muscular publicada durante nado
máximo, ni cifra de tres sistemas a 45 s ni a 60 s, ni medición directa de PCr al
final de un sprint aislado de 10 s. Y **«el sistema aláctico dura 10-12 segundos»
no tiene ninguna fuente primaria**: sólo divulgación.

### 11.7 El corte propuesto

| disciplina | corte | procedencia | ¿es suyo? |
|---|---|---|---|
| **Ciclismo** | **ninguno dentro de Z7** — el corte es la frontera Z7/Z8 que ya existe (Z8 ≤30 s · Z7 40-50 s) | su catálogo, n=90 + 238 | **suyo, ya trazado** |
| **Carrera** | **60 s** — por debajo descanso 90-120 s, por encima 240 s | su catálogo, n=225 **+ dos fronteras publicadas que caen ahí** ([§11.6](#116-la-fisiología-aláctico-no-es-defendible-a-ninguna-duración)) | **suyo, medido — y validado por fuera** |
| **Natación** | **ninguno** — las duraciones son distancias de piscina | su catálogo, n=335 | no procede |

**Ninguno de los tres es el corte que él describió.** Si lo que quiere es separar
«6 segundos» de «60 segundos», eso en su modelo ya se llama **Z8 frente a Z7**, y
en bici ya está hecho. **Antes de partir la Z7 conviene preguntarle si lo que
quiere no es, en realidad, ordenar el solape Z7/Z8 de carrera** (piezas de 15-30 s
que hoy están en las dos zonas).

> [!NOTE]
> **CABLEADO el 2026-08-29, y medido aplicándolo a las otras dos.** Él contestó:
> *«cáblealo y comprueba si aplica a las otras… si falla, se queda solo en
> carrera»*. Se hizo, y **falla en las dos**, así que se queda solo en carrera.
> Vive en `lib/workouts/repertorio-de-descanso.ts` como `CORTE_DE_PIEZA_S`, con
> su población al lado; el arnés es `scripts/eval/_z7-corte-vara.ts`.
>
> Con las dos varas de la casa, sobre sus **178 peldaños** de carrera·Z7 que la
> rejilla coloca y que llevan recuperación legible:
>
> | regla | acierto EXACTO | dentro de SU REPERTORIO |
> |---|---|---|
> | HOY — una horquilla `1’–4’` | 79,8 % (142/178) | 99,4 % (177/178) |
> | corte 30" / 45" | 80,9 % (144) | 100,0 % (178) |
> | **corte 60"** | **82,0 % (146)** | **100,0 % (178)** |
> | corte 75" | 81,5 % (145) | 100,0 % (178) |
> | corte 90" | 79,8 % (142) | 99,4 % (177) |
>
> **Gana 4 y no pierde ninguna**, y aguanta fuera de muestra (mismo 82,0 % / 100 %
> recalibrando sin la celda que se predice; el corte de 90" sí se cae a 78,7 %,
> que es la señal de que el pico en 60 no es artefacto).
>
> **Bici:** el corte **no se puede trazar** — por encima de 60 s hay cero piezas
> (las suyas son 40/45/50 s, n=150). El único con población a los dos lados es el
> de 45 s, y ahí las dos horquillas salen idénticas (`1’–3’` y `1’–3’`): sobre sus
> 89 peldaños medibles, **93,3 % con corte y 93,3 % sin él, gana 0 y pierde 0**.
>
> **Nado:** no hay horquilla que partir — de sus **341 series de natación·Z7,
> cero** escriben la recuperación en metros; ahí la lleva la SALIDA. Y como
> predictor de esa salida (n=286), el corte de carrera llevado al agua acierta el
> **36,7 %**, contra el **52,4 %** de partir por `50 m` frente a `75 m y más`, que
> es el largo del vaso. Confirma [§11.4](#114-natación-no-hay-corte-que-trazar) por
> otro camino.
>
> **Y una corrección a [§9](#9-dónde-el-encargo-estaba-equivocado) punto 1: la
> cifra de 345 SÍ cuadra con algo contable.** Son sus **345 series hoja de
> carrera·Z7** (245 con el trabajo en tiempo + 100 en metros), y ya estaban
> contadas en el repo desde antes: `HORQUILLA_DE_DESCANSO_S["carrera|Z7"]` lleva
> `n: 345` escrito. No eran «345 marcas de Z7» en general — eran las de carrera.

---

## 12. Cómo cuelga la segunda escalera del modelo de hoy

Se pidió mirar qué admite el modelo **antes** de proponer nada. Mirado. La
conclusión corta: **el eje existe y el motor existe, pero no hay sitio, y el eje
está mal medido en un tercio del catálogo.** Tres muros, los tres medidos.

### 12.1 La buena noticia: el eje que hace falta ya es el eje de la rejilla

`lib/ai/library-context.ts:92-102` define la fila de la rejilla así:

> «Una **FILA** de la rejilla: una forma de repartir el volumen (**densidad**).»
> `continuidad` · **`descansoRelativo`: "Descanso por repetición dividido por el
> tamaño de la pieza. Sin unidad."** · `reparto`

**`descansoRelativo` es exactamente el ratio de este documento.** La columna es
volumen, la fila es densidad. **La segunda escalera no es una estructura nueva:
son filas de la rejilla con menos `descansoRelativo`.** Es literalmente lo que él
pidió —«otra escalera dentro de la Z7 que ya tienes»— y el vocabulario ya es el
suyo: fila, densidad, rejilla. **Cero palabras nuevas.**

Y el motor de compresión también está: `RestProgression`
(`lib/library/block-resolver.ts:93-96`), *«progresión de DENSIDAD: el descanso se
acorta semana a semana mientras el trabajo total se mantiene»*, con
`factor_per_week` y `min_s`.

### 12.2 Muro 1 — no hay sitio: 49 de 70 celdas de Z7 están llenas

La espina está capada a diez peldaños por celda: `workouts.variation_index` 1..10,
CHECK `workouts_variation_index_check`, UNIQUE `(block_id, variation_index)`.

Medido sobre los **3.416 workouts** (paginando: PostgREST corta en 1.000 y
`.range()` solo no lo levanta):

| peldaños en la celda | celdas de Z7 |
|---|---|
| 9 | 21 (queda **1** sitio) |
| **10** | **49 — LLENA** |

**49 de las 70 celdas de Z7 no tienen ni un hueco, y las otras 21 tienen uno.**
Una segunda escalera necesita diez. **No caben.**

> El CHECK 1..10 **no está en `supabase/migrations/`** — la migración de
> alternativas colgadas lo cita pero no lo crea. Es el mismo caso que el `unique`
> de `workout_blocks`: **no encontrarlo en el repo no prueba que no exista**. La
> prueba de que está vivo es indirecta y dura: en los 3.416 workouts los índices
> usados son exactamente 1..10, sin un solo 11.

### 12.3 Muro 2 — el único sitio con hueco es invisible para el motor

Existe un mecanismo para colgar peldaños sin robar índice
(`20260804202544_alternativas_colgadas.sql`): `variation_index NULL` +
`parent_workout_id` = semilla + `source`. Tiene índice parcial, tiene CHECK propio
y tiene UI (el popover «+N alternativas» con **[Promocionar]** y **[Descartar]**).

**No sirve para esto, por dos razones que dice la propia migración:**

> «El motor del plan, las escaleras y la rejilla **filtran `variation_index IS NOT
> NULL`**.»

1. **Una escalera colgada sería invisible al periodizador** — y que el
   periodizador pueda elegirla es *todo el objetivo* del encargo
   ([§13](#13-qué-le-pide-esto-al-periodizador)).
2. **Promocionar desplaza su espina**: *«[Promocionar] (la colgada toma un índice:
   hueco libre o **intercambio — el desplazado pasa a colgada del promovido**)»*.
   Sus diez son intocables; este camino los toca.

Y un dato que conviene saber: **de los 3.416 workouts, las colgadas son 0.** El
mecanismo está construido, migrado e indexado, y **nunca se ha usado**.

### 12.4 Muro 3 — el eje de densidad está ciego en el 30 % del catálogo

Éste es el peor, porque es silencioso. La métrica guardada `workouts.density`
**funciona bien cuando la casilla está en tiempo** — sus tres peldaños de bici Z6
con la misma pieza y distinto descanso:

| notación | `density` |
|---|---|
| `2x(6x1’ cuesta 5-7% PZ6 r’= 1’15 PZ2) r’=10’PZ1` | 0,255 |
| `2x(6x1’ cuesta 5-7% PZ6 r’= 1’ PZ2) r’=10’PZ1` | 0,273 |
| `2x(6x1’ cuesta 5-7% PZ6 r’= 45" PZ2) r’=10’PZ1` | **0,293** |

Sube al comprimir. Perfecto. **Pero cuando la casilla se mide en METROS, el
descanso escrito en tiempo no se cuenta:**

```
5x200 Z7 r=2’    →  density = 1,000   recovery_amount = 0
4x500 Z7 r=4’    →  density = 1,000   recovery_amount = 0
4x50 c/1’30      →  density = 1,000   recovery_amount = 0
```

Censo sobre las **2.810 casillas que escriben un descanso**:

| coordenada | escriben descanso | **ciegas** | % |
|---|---:|---:|---:|
| `carrera Z4 · m` | 90 | 90 | **100 %** |
| `carrera Z5 · m` | 190 | 187 | 98 % |
| `carrera Z6 · m` | 200 | 200 | **100 %** |
| **`carrera Z7 · m`** | **100** | **100** | **100 %** |
| `carrera Z8 · m` | 39 | 39 | **100 %** |
| `natacion Z6 · m` | 330 | 104 | 32 % |
| **`natacion Z7 · m`** | **200** | **88** | 44 % |
| `natacion Z8 · m` | 68 | 18 | 26 % |
| **TOTAL** | **2.810** | **836** | **30 %** |

**836 casillas escriben un descanso que la métrica no ve.** Y entre ellas están
**las 100 de `carrera Z7 desarrollo_progresion`, al 100 %**: precisamente una de
las dos coordenadas donde hay que meter la escalera nueva.

> **Una escalera de compresión se ordena por densidad. Hoy la densidad guardada
> vale 1,000 para todo lo escrito en metros.** Sin arreglar esto, la segunda
> escalera no se puede ni ordenar ni verificar con el dato que hay en la tabla.

**Y hay una mitad que ya se está arreglando, hoy mismo, por otra mano.**
`lib/library/matriz-celda.ts` lleva un comentario fechado **2026-08-29** que
describe este mismo fallo y lo corrige **para la rejilla**:

> «LA QUE ESTÁ EN LA OTRA UNIDAD (2026-08-29). `measureHardness` no la puede
> sumar y por eso `descansoRelativo` sale 0 y la casilla se iba MUDA con el dato
> delante. Se lee aparte, EN SU UNIDAD, y se parte por el volumen igual que la
> otra para que signifique lo mismo en toda la fila.»

Conviene separar las dos capas, porque **el arreglo no cubre las dos**:

| capa | qué calcula | estado |
|---|---|---|
| **Rejilla** (`matriz-celda.ts`, `descansoRelativo`) | el eje de filas que se PINTA | **arreglándose hoy** — `recuperacionEnLaOtraUnidad` lee la recuperación cruzada |
| **Métrica guardada** (`workouts.density`, vía `measureHardness`) | lo que hay EN LA TABLA | **sigue ciega**: 836 casillas con `density=1` y `recovery_amount=0` |

**La rejilla verá bien la densidad; la columna con la que se ordena, se filtra y
se verifica, no.** Para pintar la escalera nueva basta con lo primero; para que el
periodizador la elija y para verificarla en tests hace falta lo segundo.

> [!NOTE]
> `matriz-celda.ts` **lo está tocando otro agente ahora mismo**, igual que
> `_censo-corpus.ts`. Antes de proponer nada sobre esa capa hay que volver a
> mirarla: puede haber cambiado desde esta medición.

**Y la pantalla ya lo confiesa.** `components/library/ladder-curve.tsx:171-172`
pinta la escalera distinguiendo:

```
· círculo relleno   → medido, densidad fiable
· rombo hueco       → medido, densidad NO fiable (solo continuidad)
```

**El sistema ya sabe que la densidad no es de fiar en parte del catálogo y lo
dibuja.** Lo que no hay es el arreglo. Para la escalera de tolerancia eso
significa que, sin tocar nada, **sus peldaños se pintarían como rombos huecos**
— medidos pero sin densidad fiable, que es justo el eje que los ordena.

### 12.5 Entonces, ¿dónde cuelga? — la propuesta

Descartados por medición: **objetivo nuevo** (lo descartó él), **familia nueva**
(el `unique` de `workout_families` lo prohíbe), **colgadas** (invisibles al motor y
desplazan su espina), **espina de 11 en adelante** (el CHECK la capa en 10, y
ensucia sus diez).

**Lo que queda, y es lo más pequeño que funciona: un discriminador de escalera en
`workouts`.**

- Una columna que diga a qué escalera pertenece el peldaño —`produccion` por
  defecto, `tolerancia` la nueva—, con el UNIQUE pasando de
  `(block_id, variation_index)` a `(block_id, escalera, variation_index)`.
- **Sus diez siguen siendo sus diez**: la escalera de producción no se toca, no se
  renumera y no se desplaza. La nueva tiene sus propios 1..10.
- El motor del plan, las escaleras y la rejilla **siguen filtrando
  `variation_index IS NOT NULL`** — la escalera nueva es visible desde el primer
  día, sin tocar ese filtro.
- **En pantalla, con su vocabulario y sin inventar nada.** La rejilla tiene eje
  de filas por densidad **desde el 2026-08-19**
  (`cell-matrix-panel.tsx:912`: *«la fila pasó a ser densidad»*). Las palabras ya
  existen todas — **celda, rejilla, fila, casilla, peldaño, densidad**— y la
  única nueva sería el nombre de la escalera. Dos formas, y la segunda es la
  barata:
  - **un selector de escalera sobre la misma celda** (producción / tolerancia),
    con la rejilla entera cambiando de contenido; o
  - **filas más abajo en la MISMA rejilla**, con menos `descansoRelativo` — que
    es exactamente como su `ciclismo Z6 mantenimiento` ya enseña su propia
    compresión (`r’=1’ → 50" → 40"`, [§4.1](#41-z6-la-escalera-de-compresión-que-ya-tiene-escrita)).

  **La segunda no necesita UI nueva**: son filas de una rejilla que ya sabe
  pintar filas por densidad. La primera es más clara para elegir, pero hay que
  construir el selector.

**Lo que esto exige antes de escribir una línea**, y en este orden:

1. **Terminar el arreglo de la ceguera de densidad** (§12.4): la rejilla ya se
   está arreglando hoy, pero **la columna guardada `workouts.density` sigue
   ciega en 836 casillas**. Sin eso, la escalera se pinta pero no se puede
   ordenar, filtrar ni verificar.
2. **Decidir el discriminador** y ampliar el UNIQUE. Toca `workouts`, no
   `workout_blocks`.
3. **Resolver la contradicción catálogo/práctica de la Z7 de bici** (§11.2).

> [!CAUTION]
> **Esto no es «sólo dónde se cuelga».** El encargo de esta segunda vuelta daba
> por hecho que, estando el mecanismo, quedaba únicamente elegir el punto de
> enganche. **Medido, faltan las tres cosas de arriba** — y la tercera, la ceguera
> de la densidad, afecta a 836 casillas y no la había visto nadie.

---

## 13. Qué le pide esto al periodizador

Su respuesta 3 acepta el motivo medido: **distinto perfil de rendimiento a menor
coste de recuperación.** Como el argumento *es* el coste de recuperación, **dónde
cae en la semana deja de ser un detalle posterior y pasa a ser parte del diseño.**

### 13.1 El porqué, escrito para que no se vuelva a torcer

> **La escalera de tolerancia NO entra para que el atleta sufra más la acidez.**
> Medido, produce **menos** lactato que la de producción (13,6 frente a 14,7
> mmol/L; la propia carrera de 100 m, 10,8 — Terzi 2021, n=27) y **menos** daño
> muscular (Tzatzakis 2020 / Poulios 2025).
>
> **Entra por dos cosas medibles:** (a) otro perfil de rendimiento —esfuerzo
> máximo largo y resistencia a la fatiga, replicado tres veces (Iaia 2015, 2017;
> Vitale 2018)—, y (b) **se recupera en 24-48 h en vez de 72 h**, así que cabe en
> semanas donde la sesión de producción no cabe.

### 13.2 Lo que el periodizador tiene que saber, y hoy no sabe

| lo que necesita | valor | fuente | ¿lo sabe hoy? |
|---|---|---|---|
| Coste de recuperación de cada escalera | **72 h** producción · **24-48 h** tolerancia | Tzatzakis 2020 / Poulios 2025, n=10+10 | **No** |
| Frecuencia máxima útil | **2 sesiones/semana**; 4 no compran nada | Skovgaard 2017, n=18 | No |
| Techo de volumen por sesión | **6-10 repes, 3-5 min**; 12 peor que 6 | Bangsbo 2025 / Jeppesen 2024 | No |
| Qué escalera pedir según el hueco de la semana | — | esta propuesta | **No existe el concepto** |

**Las tres peticiones concretas:**

1. **Que la sesión lleve su coste de recuperación, no sólo su carga.** Hoy el
   periodizador puede colocar dos sesiones de Z7 con 48 h entre ellas sin que nada
   avise; con producción eso es insuficiente (72 h) y con tolerancia es correcto.
   **El coste es del formato, no de la zona** — y hoy la zona es lo único que se
   ve.
2. **Que pueda pedir escalera, no sólo celda.** «Dame Z7 de bici, nivel 6» tiene
   hoy una sola respuesta. Con dos escaleras hacen falta dos, y el criterio de
   elección es el hueco de recuperación que queda en la semana.
3. **Que el tope de 2/semana sea del conjunto, no de cada escalera.** Si no, dos
   escaleras se convierten en cuatro sesiones y se pasa el techo que la literatura
   sí fija.

### 13.3 Y una consecuencia que él tiene que decidir

Si la tolerancia se recupera en 24-48 h y la producción en 72 h, **la tolerancia
puede ocupar semanas de carga donde hoy no cabe nada de Z7** — y ésa es exactamente
la ganancia. Pero también significa que **es más fácil pasarse**: el techo de
2/semana y de 3-5 min de trabajo sigue siendo el mismo, y con una sesión más barata
la tentación de meter tres es mayor. **El techo lo tiene que poner él, y tiene que
ser del conjunto.**

---

## 14. Natación, cerrado en una línea

**Ya lo hace por la salida (`50 c/1’` en N7–N10) y la evidencia en nadadores apunta
al revés: no lleva escalera nueva, lleva etiqueta.** Lo que falta es poder
distinguir en el catálogo las casillas de salida apretada de las de `c/2’`, que hoy
conviven bajo el mismo objetivo sin nada que las separe.

---

## 15. Dónde este segundo encargo estaba equivocado

Se volvió a pedir que se dijera. Cuatro cosas:

1. **«Si el mecanismo ya está, la pregunta es sólo dónde se cuelga.»** No lo es.
   El eje existe y el motor de compresión existe, pero faltan tres cosas
   medidas: **no hay sitio** (49 de 70 celdas de Z7 llenas, tope 1..10 en un
   CHECK de SQL), **el único sitio con hueco es invisible al motor del plan** (las
   colgadas se filtran fuera, y promocionarlas desplaza su espina), y **la
   densidad guardada está ciega en 836 casillas**. La tercera no la había visto
   nadie y es la que bloquea de verdad.

2. **«Tu hallazgo de las tres definiciones incompatibles queda resuelto así: hay
   que partir la zona.»** Partir la zona **no resuelve ese conflicto** — y ahora
   se sabe por qué: **una de las tres etiquetas es falsa a cualquier duración**.
   «Aláctico» no describe ningún esfuerzo máximo: la glucólisis arranca sin
   retraso y a los 6 s el lactato muscular ya está en 28,6 mmol/kg (Gaitanos
   1993, biopsia). No hay que elegir entre las tres ni repartirlas entre las dos
   mitades: **hay que retirar una** y decidir entre las otras dos. Cortar por
   duración no hace ese trabajo.

3. **«Un 6" y un 60" son cosas distintas aunque los dos digan Z7.»** En su corpus
   **no hay ningún 6" en Z7**, en ninguna disciplina. Los 6" viven en Z8
   (`5x6" al 100%`, ciclismo). El ejemplo describe **la frontera Z7/Z8, que ya
   está trazada**, no una división interna de la Z7. Donde sí hay solape real es
   entre Z7 y Z8 de **carrera**, en la banda 15–30 s — y eso es otro problema,
   más pequeño y más concreto.

4. **«Puede que el corte no sea el mismo en las tres disciplinas.»** Acertó, y de
   largo: son tan distintos que **en dos de las tres no hay corte que hacer**. Lo
   que el encargo no anticipó es que la respuesta correcta pudiera ser «aquí no
   se corta» — y en bici y en nado lo es.

**Lo que este segundo encargo acertó, y fue decisivo:** mandar mirar **qué admite
el modelo antes de proponer** (sin eso, la propuesta habría sido colgar la
escalera de las alternativas colgadas, que es justo el sitio donde el motor no la
ve); pedir que **se viera en pantalla** (llevó al eje de filas de la rejilla, que
es la respuesta y estaba a la vista); exigir la **prueba de si las dos mitades
cambian de régimen** (sin ella me habría quedado con el gradiente 4,50→4,00→3,60
de mi primera vuelta, que es una división aritmética y no un hallazgo); y
**mantener el derecho a tumbarlo**, que es lo que ha hecho falta tres veces.

---

## Reproducir las cifras de la segunda vuelta

Mismo modo de ejecución. **Aviso:** `npx dotenvx` empezó a fallar con `E404` a
media jornada; el binario local sí funciona —
`./node_modules/.bin/dotenvx run -f .env.local --quiet -- npx tsx <fichero>`.

| script | qué contesta |
|---|---|
| `_z7-corte-distribucion.ts` | cómo se reparten sus piezas de Z7 por duración (§11.1) |
| `_z7-corte-regimen.ts` | si hay dos regímenes o el ratio es aritmética (§11.5) |
| `_z7-corte-z8.ts` | si el corte ya existe como frontera Z7/Z8 (§11.2-11.3) |
| `_z7-corte-tres-ejes.ts` | descanso, repeticiones y volumen a cada lado del corte (§11.3, §11.5) |
| `_z7-escalera-sitio.ts` | cuántas celdas de Z7 están llenas (§12.2) |
| `_z7-density-ve.ts` | si `density` ve el descanso corto (§12.4) |
| `_z7-density-ciega.ts` | el censo de las 836 casillas ciegas (§12.4) |

> [!WARNING]
> **`_z7-escalera-sitio.ts` nació con el error que este mismo documento
> advierte.** La primera versión leía `.range(0, 4999)` en una sola llamada y
> obtuvo exactamente 1.000 filas — el tope de PostgREST. Con esas 1.000 salía
> «3 de 70 celdas llenas»; paginando de 500 en 500 salen los 3.416 workouts
> reales y **49 de 70**. La cifra publicada es la segunda. Se deja dicho porque
> el error es fácil de repetir y silencioso: **no da aviso, da un número
> plausible**.
