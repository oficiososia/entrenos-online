# Su ley de bajar de nivel, medida

> *«Una cosa que tienes que ir aprendiendo con todos estos entrenos es **cómo hace
> las progresiones**, pero sobre todo **cómo baja de nivel los entrenos, para que
> el motor que lo hace replique cómo actúa él**. Puedes ir generando los ejemplos
> o lo que haga falta para el agente encargado. La idea es probarlo y que esté
> bien.»* — él, 2026-08-24

Y, el mismo día:

> *«las progresiones por zonas y habilidades serán diferentes»*

Esa segunda frase resultó ser la clave. **No hay una ley: hay dos**, y la
frontera cae donde él dijo que caería.

---

## Sobre qué está medido todo lo que sigue

**Las TRES celdas completas de `ciclismo · Z6`** que él etiquetó a mano en el
título del export de TrainingPeaks (nivel + peldaño, sin deducir nada):

| celda | objetivo | peldaños | familia | `scaling_rule` |
|---|---|---|---|---|
| `D.A` | `desarrollo_activar` | 100 (10 niveles × 10) | `d8e94764…` | **NULL** |
| `D.MA` | `desarrollo_habilidad` | 100 | `0fdde83b…` | **NULL** |
| `M` | `mantenimiento` | 100 | `d83ea70d…` | **NULL** |

**300 peldaños suyos · 270 escalones** (27 escaleras de nivel × 9 pasos).
Los 300 los lee el parser del proyecto, 300 de 300.

> [!WARNING]
> **Esto es su ley EN Z6 DE BICI, y así hay que leerla.** Tres celdas, una zona,
> una disciplina. Nada de lo que sigue está comprobado en nado, en carrera, ni
> en ninguna otra zona. Cada vez que abajo se dice «su ley», léase «su ley en
> estas tres celdas».

La celda `mantenimiento` se cruzó además contra el export fresco (`tp5/`+`tp6/`,
98 entrenos): **96 idénticos byte a byte, 2 distintos, 2 que no vienen en el
CSV** — ver «Lo que el CSV trae y la base no» al final.

---

## 1. LA LEY, destilada

### 1.1 El eje de niveles mueve UNA cosa: cuánto trabajo hay

Su rejilla tiene dos ejes y no hacen lo mismo:

- **El eje de FILAS (el peldaño) es el TIEMPO.** Dentro de un nivel, él escribe
  la misma serie tres veces con tres descansos distintos —
  `8x1’ r’=1’15` · `8x1’ r’=1’` · `8x1’ r’=45"` — y eso son **tres peldaños**.
- **El eje de NIVELES es el VOLUMEN.** Al bajar de nivel cambia cuánto trabajo
  hay, y **el descanso se queda quieto**.

Medido: de los **138 escalones que mueven algo, 4 tocan el descanso (3 %)** — y
los cuatro están en `D.MA`. En `D.A` y en `M` son **0 de 87**.

> **La conclusión práctica:** un motor que al bajar de nivel toque el descanso
> está inventando. No es que él lo haga poco: es que en dos de las tres celdas
> no lo hace nunca.

### 1.2 La escalera de la CUENTA — su ley en su forma más legible

Ésta es la tabla que hay que mirar antes que ninguna otra (`_escalado-ley.ts`,
sección 6b). El `·` marca dónde CAMBIA algo respecto al nivel de abajo:

```
D.A · activar          N1    N2    N3    N4    N5    N6    N7    N8    N9   N10
  .2  Kx(60";40";20")  ·4     4    ·5     5    ·6    ·7    ·8     8    ·9   ·10
  .6  Kx1’             ·8     8   ·10    10   ·12   ·14   ·16    16   ·18   ·20
  .9  Kx1’30           ·6     6    ·7     7    ·8   ·10   ·11    11   ·12   ·13

M · mantenimiento      N1    N2    N3    N4    N5    N6    N7    N8    N9   N10
  .1  Kx(60";40";20")  ·2     2    ·3     3     3    ·4     4     4    ·5     5
  .6  Kx1’             ·4     4    ·6     6     6    ·8     8     8   ·10    10
  .9  Kx1’30           ·3     3    ·4     4     4    ·5     5     5    ·6     6
```

**La pieza no se toca. Lo que sube es la CUENTA.** Y la cuenta es siempre un
entero.

### 1.3 LAS MESETAS SON DISTINTAS SEGÚN LA HABILIDAD — *el hallazgo*

Cuántos escalones REALES tiene la escalera de diez niveles (dos niveles con el
texto idéntico son un solo escalón):

| celda | escalones reales | dónde están las mesetas |
|---|---|---|
| `D.A` · activar | **7** | N1=N2 · N3=N4 · N5 · N6 · N7=N8 · N9 · N10 |
| `D.MA` · habilidad | **7** | N1=N2 · N3=N4 · N5 · N6 · N7=N8 · N9 · N10 |
| `M` · mantenimiento | **4** | N1=N2 · **N3=N5** · **N6=N8** · N9=N10 |

**Las dos celdas de DESARROLLO comparten mapa de mesetas al peldaño. La de
MANTENIMIENTO tiene otro, y no se parece.** El desarrollo usa siete escalones
para cubrir los diez niveles; el mantenimiento usa cuatro, con mesetas de tres
niveles en medio.

Y encaja con lo que significan: desarrollar pide grano fino, mantener no.

> [!IMPORTANT]
> Esto **corrige la memoria del proyecto**, que decía «N1=N2=N3, N4=N5». Ninguna
> de las tres celdas hace eso. También corrige lo que se dio por bueno el
> 24-ago con solo dos celdas: **el mapa de mesetas no es una propiedad de la
> zona**, porque las tres celdas son la MISMA zona (`ciclismo · Z6`) y dos
> mapas distintos conviven en ella.

### 1.4 La fracción de N10: 0,40 es su ancla

`N1 / N10` medido sobre las 30 escaleras (dosis = segundos de trabajo mandados):

| celda | media N1/N10 | escaleras en 0,40 exacto |
|---|---|---|
| `D.A` | 0,41 | 8 de 10 |
| `D.MA` | 0,44 | 6 de 10 |
| `M` | 0,42 | 8 de 10 |

**22 de las 30 escaleras arrancan exactamente en 0,40.** El `0.40` que ya tiene
el motor para Z6 (`LEVEL_FACTORS_HIGHZONE`) **está bien**. Lo que no está bien
es la forma de la curva entre medias — ver §3.

Las 8 escaleras que no dan 0,40: `D.A .9`/`.10` (0,46), `D.MA .3` (0,60),
`.5` (0,57), `.9` (0,39), `.10` (0,45), `M .9`/`.10` (0,50). **Todas son
peldaños donde la cuenta es pequeña** (3, 5, 6, 13): con enteros pequeños no se
puede aterrizar en 0,40 exacto. Eso es la restricción, no una excepción.

---

## 2. LAS DOS MECÁNICAS: ¿se sostiene su doctrina?

Su doctrina escrita (`lib/workouts/escalado-nivel.ts`, destilada de
`COLUMN_SYSTEM` en `lib/ai/catalog-generators.ts`):

> *«DOS MECÁNICAS, y SOLO dos, para bajar un escalón. Elige UNA por escalón:
> (a) QUITAR una serie/repetición entera · (b) BAJAR LOS METROS de las series en
> proporción. **No inventes una tercera.**»*

**Medido sobre los 270 escalones:**

| mecánica | `D.A` | `D.MA` | `M` | TODAS |
|---|---|---|---|---|
| MESETA (idénticos) | 33 (37 %) | 39 (43 %) | 60 (67 %) | 132 (49 %) |
| **(a) quitar repeticiones** | **57 (63 %)** | 20 (22 %) | **30 (33 %)** | 107 (40 %) |
| **(b) bajar la dosis** | 0 | **22 (24 %)** | 0 | 22 (8 %) |
| (a)+(b) las dos a la vez | 0 | 2 (2 %) | 0 | 2 (1 %) |
| solo el descanso | 0 | 0 | 0 | **0** |
| estructural (aparece/desaparece pieza) | 0 | 7 (8 %) | 0 | 7 (3 %) |

### Veredicto: SE SOSTIENE, con dos matices que hay que decir

**De los 138 escalones que mueven algo, 129 (93 %) son una de sus dos
mecánicas.** La doctrina no es una idealización: es lo que hace.

Pero hay que decir tres cosas que los datos enseñan y la doctrina no:

**(i) CUÁL de las dos depende de la habilidad, y es tajante.**

| celda | (a) cuenta | (b) tamaño |
|---|---|---|
| `D.A` · activar | **100 %** | 0 % |
| `M` · mantenimiento | **100 %** | 0 % |
| `D.MA` · habilidad | 39 % | **33 %** (+ 2 % las dos, + 14 % estructural) |

**En `activar` y en `mantenimiento` NUNCA toca el tamaño de la pieza: sube y
baja la cuenta, y punto. En `habilidad de mantener` es al revés — ahí la pieza
crece** (`8’ puerto` → `10’` → `12’` → … → `20’`; `2x(4’ progresivos)` →
`2x(10’)`). Tiene sentido: la habilidad que entrena es *sostener más rato*, y
eso no se entrena con más repeticiones cortas.

**(ii) «Una por escalón» se cumple 136 de 138 veces.** Los dos incumplimientos
están los dos en `D.MA`, y los dos merecen su ojo:

```
D.MA .10  N7 → N6   4x4’ → 5x3’       cuentas 4→5 Y piezas 4’→3’   (16’ → 15’)
D.MA .10  N3 → N2   4x2’30 → 3x3’     cuentas 4→3 Y piezas 2’30→3’ (10’ →  9’)
```

En los dos, las dos palancas se mueven **en direcciones opuestas** para aterrizar
en un volumen que con una sola no se alcanza. No es descuido: es aritmética.

**(iii) Hay una tercera mecánica que la doctrina no nombra: AÑADIR UNA PIEZA
SUELTA.** 7 escalones (todos en `D.MA`). El caso limpio:

```
D.MA .1   N10   5x(2x2’ … ) r’=5’PZ1                              20’
D.MA .1   N9    2x1’ PZ6 r’=2’ + 4x(2x2’ … ) r’=5’PZ1             18’
D.MA .1   N8    4x(2x2’ … ) r’=5’PZ1                              16’
```

Necesita un peldaño entre `4x(…)` = 16’ y `5x(…)` = 20’. Como la cuenta es
entera y no hay «4,5x», **antepone una pieza pequeña** (`2x1’`) y clava los 18’.
Lo mismo en `.2`. Y en `.5` la pirámide gana una pieza nueva al llegar a N7
(`1’ all out`) que no existe por debajo.

> **Esto es doctrina suya que hoy no está escrita en ningún sitio.** No la
> invento yo: está en cuatro entrenos suyos. Pero **cómo se llama y cuándo se
> aplica es decisión suya** — ver §5, pregunta 2.

---

## 3. LOS REDONDEOS: «LA PISCINA MANDA» en bici

En nado la restricción dura es el largo de piscina. En bici el equivalente es la
rejilla del reloj. Medido sobre **422 tamaños de pieza y 452 descansos** de los
300 entrenos:

| múltiplo | piezas | descansos |
|---|---|---|
| 60 s | 62 % | 51 % |
| 30 s | 80 % | 56 % |
| 15 s | 81 % | 69 % |
| 10 s | 99 % | 87 % |
| **5 s** | **100 %** | **100 %** |

**La regla dura es el múltiplo de 5 s. No hay una sola excepción en 874 números.**
Por debajo de eso no hay rejilla única: el 60 s no llega ni a dos tercios.

Su vocabulario completo, con frecuencias:

```
PIEZAS     20"(40) 30"(30) 40"(40) 1'(142) 1'30(41) 2'(49) 2'15(2) 2'30(4)
           2'45(2) 3'(21) 4'(13) 5'(7) 6'(2) 7'(5) 8'(9) 9'(1) 10'(8)
           12'(1) 14'(1) 16'(2) 18'(1) 20'(1)
DESCANSOS  20"(120) 40"(10) 45"(30) 50"(10) 1'(40) 1'15(30) 1'30(20)
           2'(52) 3'(50) 5'(40) 10'(50)
CUENTAS    2 3 4 5 6 7 8 9 10 11 12 13 14 16 18 20   — todas enteras
```

**Lo que él NUNCA escribe** y por tanto un motor no debe producir: `2’07`,
`1’23`, `7,4x`. Ni un tiempo fuera del múltiplo de 5, ni una cuenta fraccionaria.

---

## 4. QUÉ HACE HOY EL MOTOR, y a cuánto se queda

### 4.0 Primero: hoy no hace NADA. Las tres familias abortan.

`propagateFamily` exige `family.scaling_rule` y, si no la hay, aborta con
`code: "no_scaling_rule"` y **cero escrituras**. Medido:

**Las tres familias tienen `scaling_rule = NULL`. Cero de tres.**

O sea: la propagación de estas tres celdas hoy **no se ejecuta**. Todo lo que
sigue mide qué escribiría el motor **si se aceptara la regla por defecto de la
zona** (`defaultScalingRule("Z6")`), que es exactamente lo que
`evaluateDefaultRuleProposal` le pondría delante para que él la acepte.

### 4.1 La tabla del motor contra la suya

`LEVEL_FACTORS_HIGHZONE` (Z6) contra la media medida de cada celda:

```
            N1    N2    N3    N4    N5    N6    N7    N8    N9   N10   error medio
motor      0.40  0.40  0.50  0.50  0.60  0.60  0.80  0.80  1.00  1.00
él · D.A   0.41  0.41  0.52  0.52  0.60  0.70  0.81  0.81  0.89  1.00     0.029
él · D.MA  0.44  0.44  0.53  0.53  0.59  0.68  0.82  0.82  0.91  1.00     0.036
él · M     0.42  0.42  0.61  0.61  0.61  0.81  0.81  0.81  1.00  1.00     0.050
```

**El motor acierta el arranque (0,40) y el techo. Falla en dos sitios concretos
y siempre en los mismos:**

- **N6** — el motor lo empareja con N5 (0,60). Él lo sube: 0,70 en desarrollo,
  **0,81 en mantenimiento**. Es el mayor error de la tabla (0,21 en `M`).
- **N9** — el motor lo empareja con N10 (1,00), o sea **hace N9 idéntico a N10**.
  En desarrollo él lo pone en 0,89–0,91. (En mantenimiento el motor acierta:
  ahí N9 = N10 de verdad.)

Dicho de otra forma: **el motor tiene cinco escalones emparejados de dos en dos
({1,2}{3,4}{5,6}{7,8}{9,10}). Ninguna de las tres celdas hace eso.** El
desarrollo tiene siete escalones, el mantenimiento cuatro.

### 4.2 El banco de pruebas: el número de partida

`_escalado-liston.ts` — se le da al motor **su N10** y se le piden N1..N9;
su texto es el patrón de oro. Holdout: la regla «medida» se ajusta con sus
peldaños `.1–.5` y se puntúa sobre los `.6–.10`.

```
                                  D.A          D.A          D.MA         D.MA         M            M
                                  HOY          MEDIDO       HOY          MEDIDO       HOY          MEDIDO
1. INNEGOCIABLE (rechaza)
   escaleras sin violaciones      5/5          5/5          4/5          4/5          5/5          5/5
     · no escala                    0            0            1            1            0            0
2. DE SU FAMILIA (marca)
   pieza fuera de vocabulario       0            0            0            0            0            0
   descanso movido                  0            0            0            0            0            0
   palanca distinta a la suya      10            0           23           20           15            0
   meseta en otro sitio            10            0           19           15           15            0
3. RIQUEZA
   dosis EXACTA que la suya    27 (60%)     33 (73%)     16 (36%)     14 (31%)     26 (58%)     41 (91%)
   distancia media a su dosis     5,2%         3,1%        28,6%        30,2%        10,0%         3,0%
```

**EL NÚMERO DE PARTIDA, dicho aunque sea malo:** con la regla por defecto de la
zona, el motor clava la dosis exacta de **69 de 135 niveles derivados (51 %)**, con
una distancia media a su dosis del **14,6 %** sobre las tres celdas.

Por celda: **`D.A` 60 % · `M` 58 % · `D.MA` 36 %.**

**Y lo que ese número enseña:**

1. **En `D.A` y `M` la distancia es casi toda TABLA.** Cambiando solo la tabla de
   la zona (columna MEDIDO, sin tocar una línea del motor) sube de 60 %→73 % y
   de 58 %→**91 %**, con la distancia media cayendo a 3,1 % y 3,0 %. Ahí no hay
   problema de motor: hay una tabla mal calibrada.

2. **En `D.MA` la tabla NO arregla nada — de hecho empeora (36 % → 31 %).** Y ésa
   es la conclusión importante del banco: **una tabla por nivel, por bien
   calibrada que esté, no puede reproducir `desarrollo_habilidad`**, porque ahí
   la palanca no es la cuenta. La regla de Z6 emite `dimension: "reps"`
   (`getDimensionForZone`: *«en la zona alta la palanca SÍ es el nº de series»*)
   y en esta celda **la palanca es el tamaño de la pieza en 24 % de los
   escalones y la cuenta solo en 22 %**.

### 4.3 Tres defectos concretos del motor, con su prueba

**(1) Una pieza continua sin repeticiones NO SE ESCALA — y sale a cero.**

`D.MA .7` = `20’ puerto progresivos PZ3 a PZ6`. El motor devuelve la misma
estructura en los diez niveles → la escalera entera es plana. Y peor: la dosis
sale **0"**, no 20’ (razón en el defecto 3). Reproducible con
`scripts/eval/_escalado-probe-rampa.ts`.

Causa: `dimension: "reps"` sobre una estructura sin nodo `repeat`. No hay nada
que multiplicar. **Su escalera real ahí es `8’ 8’ 10’ 10’ 12’ 14’ 16’ 16’ 18’
20’` — perfectamente escalable, pero por la palanca que el motor no usa en Z6.**

**(2) Con cuentas pequeñas, la escalera de diez niveles colapsa a dos valores.**

`D.MA .6` = `2x(10’ progresivos …)`. La cuenta es 2. Con factores 0,40…1,00 y
redondeo a entero, `2 × factor` solo puede dar **1 o 2**. Resultado: el motor
escribe `2x` en N7..N10 y `1x` en N1..N6. Él escribe diez ramplas distintas
(`4’ 4’ 5’ 5’ 6’ 7’ 8’ 8’ 9’ 10’`), moviendo el tamaño.

**(3) La SEMILLA que come el motor está peor que el texto en 16 de 300 (5 %).**

`propagateFamily` escala la `structure` GUARDADA, no el texto. Medido
(`_escalado-semilla.ts`):

```
D.MA  N1..N10 .7   guardada      0"  · texto  8’…20’   ← los DIEZ niveles sin duración
D.MA  N10.4        guardada     35’  · texto     20’   ← +75 %
D.MA  N9.4         guardada     17’  · texto     18’
D.MA  N7..N10 .5   guardada  26–30’  · texto  25–28’
```

Las diez filas de `.7` tienen la rampa guardada **sin `duration_s`**, aunque el
parser de hoy sí la lee del texto (`duration_s: 1200`). Es la misma mina que ya
documenta `structure-loss.ts`: **la estructura persistida es más pobre que el
texto, y el motor come la persistida.** Los 284 restantes coinciden.

> [!NOTE]
> **No he tocado `propagate-family.ts` ni ningún fichero de producción.** Los
> tres defectos van reportados, no arreglados, como pedía el encargo.

---

## 5. LO QUE HAY QUE PREGUNTARLE

Cinco cosas. Ninguna la decido yo.

**1. ¿El mapa de mesetas es de la HABILIDAD o de la CELDA?**
Medido: `activar` y `habilidad` comparten mapa (7 escalones), `mantenimiento`
tiene otro (4). Con tres celdas no se puede distinguir «es del objetivo» de «es
de estas tres celdas concretas». Si es del objetivo, la tabla del motor tiene que
dejar de ser por zona y pasar a ser **por zona × objetivo**, que es un cambio de
forma, no de números.

**2. ¿Cómo se llama la tercera mecánica, y cuándo la usa?**
Antepone una pieza suelta (`2x1’ PZ6 r’=2’ + 4x(…)`) para conseguir un peldaño
intermedio que la cuenta entera no da. Sale 7 veces, todas en `D.MA`. ¿Es una
mecánica con nombre, o un apaño de esos dos entrenos? **La doctrina escrita dice
«no inventes una tercera» y él ha escrito una tercera: hay que preguntarle si la
bendice o si esos cuatro entrenos son excepciones.**

**3. Los dos escalones con las dos palancas a la vez (`D.MA .10`, N7→N6 y
N3→N2): ¿son a propósito o son un desliz?** Están listados en la §7 del guion.

**4. ¿La rejilla de 5 s es la regla, o es 15 s con excepciones?**
El 100 % de sus 874 números son múltiplos de 5 s, pero el 81 % lo son de 15 s.
Poner el listón en 5 s deja pasar un `1’25`; ponerlo en 15 s rechazaría sus
propios `20"`, `40"`, `50"`. **He puesto 5 s en el banco porque es lo único con
cero excepciones**, pero el que sabe si un `2’05` es escribible es él.

**5. `D.MA .3` cambia en N6, N7, N9 y N10.** El 24-ago se dio por bueno que «el
`.3` de D.MA no cambia en ningún nivel». Con los 10 niveles delante, **sí
cambia**: `2’+1’ → 2’30+1’ → 3’+1’ → 3’+1’30 → 3’+2’`. Lo anterior se midió
sobre el CSV de 5 niveles, que se corta justo donde empieza a moverse.

---

## 6. LO QUE NO HE PODIDO VERIFICAR

- **Si esto vale fuera de `ciclismo · Z6`.** Son tres celdas de una zona de una
  disciplina. La tabla `LEVEL_FACTORS_HIGHZONE` la usan también Z7 y Z8, y las
  de Z1–Z3 siguen siendo heurísticas sin datos (así están marcadas en el
  código). Nada de esto las toca.
- **Si el mapa de mesetas del desarrollo es de los DOS objetivos de desarrollo o
  casualidad de dos celdas.** Haría falta `desarrollo_progresion` o
  `desarrollo_generico` etiquetadas para separar las dos hipótesis.
- **Cuánto dura el descanso donde él escribe «bajada».** 10 peldaños llevan un
  descanso escrito que el parser guarda como nota sin número (`r’=3’/2’` →
  `note: "3'/2'"`). El método de despeje (`PlannedDuration − trabajo`) está
  descrito en el `LEEME.md` del histórico y **no lo he aplicado aquí**: es
  derivado, no suyo, y no hace falta para la ley de niveles.
- **Si la `structure` guardada de las otras 499 filas de `workout_blocks` está
  igual de desfasada que estas 16.** He medido las 300 de estas tres celdas;
  extrapolar el 5 % al catálogo entero sería exactamente el error que ya se pagó
  esta semana.

---

## 7. Lo que el CSV trae y la base no

Cruce de `tp5/`+`tp6/` (98 entrenos de `M`) contra la base:
**96 idénticos · 2 distintos · 2 que el CSV no trae** (`N9.10` y `N10.10`).

Los 2 distintos son el mismo caso, `N9.2` y `N10.2`:

```
CSV   5x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=3 ’) en llano
BASE  5x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20")r’=3’ en llano
```

**La versión del CSV lleva un `3 ’` con espacio y el paréntesis movido, y el
parser la TRUNCA**: se come la tercera pieza (`20"PZ6`) y el descanso. 500 s de
trabajo en vez de 600 — un 17 % menos, en silencio. **La base tiene la buena.**

> [!CAUTION]
> Si alguien re-importa desde ese CSV, esas dos filas pierden el 17 % sin un solo
> aviso. **Para estas tres celdas, la fuente buena es la BASE, no el CSV.**

---

## 8. Cómo volver a correr todo esto

```bash
# 1. volcar las 3 celdas de la base a scripts/eval/_escalado-corpus.json
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json \
  scripts/eval/_escalado-recon.ts

# 2. la ley medida (8 secciones)
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json \
  scripts/eval/_escalado-ley.ts

# 3. el banco de pruebas: motor de hoy contra su patrón de oro
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json \
  scripts/eval/_escalado-liston.ts [--detalle]

# 4. la semilla: estructura guardada contra el texto
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json \
  scripts/eval/_escalado-semilla.ts
```

| fichero | qué hace |
|---|---|
| `_escalado-recon.ts` | vuelca las 3 celdas de la base (paginado con `.range()`) |
| `_escalado-lectura.ts` | módulo compartido: receta, dosis, clasificación de escalón |
| `_escalado-ley.ts` | la medición de la ley — 8 secciones |
| `_escalado-liston.ts` | el banco de pruebas, tres puertas |
| `_escalado-semilla.ts` | estructura guardada contra texto re-parseado |
| `_escalado-probe-rampa.ts` | sonda del defecto (1): rampa continua sin repeticiones |

**Todos son SOLO LECTURA.** Ni un `INSERT`, ni un `UPDATE`, ni una llamada a
ningún modelo. Para añadir una cuarta celda, basta con una línea en la lista
`CELDAS` de `_escalado-recon.ts`.

### Cómo se lee el banco de pruebas

> **Una progresión distinta a la suya NO es mala.** Las tres puertas están
> separadas justo por eso:
>
> - **Puerta 1 · INNEGOCIABLE** — lo único que RECHAZA, y solo cosas que ningún
>   entrenador discutiría: escalera desordenada, N1 igual que N10, tiempo fuera
>   del múltiplo de 5 s, cuenta fraccionaria, más de 30 repeticiones.
> - **Puerta 2 · DE SU FAMILIA** — se **MARCA**, nunca se veta. Pieza fuera de su
>   vocabulario, palanca distinta, meseta en otro sitio. Puede ser variedad
>   legítima. **Un motor que marque mucho no es peor.**
> - **Puerta 3 · RIQUEZA** — el número, sin puertas: cuántos niveles clavan su
>   dosis y a qué distancia media se queda.
>
> **El juez sigue siendo él leyendo.** Estas puertas dicen dónde mirar.
