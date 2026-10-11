# Cómo progresa el entrenador — las escaleras del histórico

> **Qué es este documento.** El entreno suelto es un dato; la **progresión de 3-5
> semanas es método**. Este documento extrae del histórico real del entrenador
> (dos años de calendario de TrainingPeaks) las **escaleras** —grupos de sesiones
> que son variaciones del mismo esquema en semanas consecutivas—, caracteriza
> **qué variable mueve y en qué orden**, y destila las **reglas de progresión**
> que queremos llevar al motor de peldaños y al sistema de familias.
>
> **Estado**: análisis cerrado sobre datos reales. No toca código.
> **Fecha**: julio 2026.
> **Documento hermano**: [`analisis-y-adaptacion.md`](../../_archivo/specs/importacion-historico-coach/analisis-y-adaptacion.md)
> cubre el **mapeo campo a campo** de esos datos a nuestro modelo (`Step`,
> parser, plan de importación por fases). Este cubre **el método del entrenador**.

> **PRIVACIDAD.** Los ficheros de origen son datos personales y **no están ni
> deben estar en el repositorio**; se procesan en local. Aquí solo aparecen
> **prescripciones de entrenamiento** (contenido de entreno). Ningún dato
> fisiológico ni de salud del atleta (FC, potencia, peso, TSS ejecutado,
> sensaciones, comentarios) se reproduce ni debe importarse al catálogo.

---

## 0. Resumen ejecutivo — las 5 reglas

Sobre **1.099 filas de calendario** (dos exports anuales, jul-2024 → jul-2026),
700 con prescripción escrita y 510 descripciones distintas, se han detectado
**48 escaleras** (44 de ellas con progresión real) que agrupan **230 sesiones**.

| # | Regla | Cifra | n |
|---|-------|-------|---|
| **R1** | **Un peldaño por semana, en el mismo hueco.** La escalera avanza con cadencia semanal | mediana 7 días exactos; 84 % de los saltos ≤ 8 días; 66 % de las escaleras usan ≤ 2 días de la semana | 166 transiciones |
| **R2** | **La zona NO se toca dentro de la escalera.** El estímulo se fija primero; lo que progresa es la dosis | zona constante en **86 %**; descanso constante en **78 %** | 126 / 105 transiciones comparables |
| **R3** | **Progresa el VOLUMEN, y en pasos pequeños.** Cuando sube, sube ~+20 % | mediana **×1,20** por peldaño (65 % entre +10 % y +20 %); +1 repetición (mediana) o +2′ de intervalo (mediana) | 75 subidas |
| **R4** | **Edita UN bloque y deja el resto verbatim.** La sesión es un andamio fijo con una casilla editable | 66 % de las transiciones cambian **una sola isla** de texto; 89 % ≤ 2 islas; texto intacto: nado 81 %, carrera 67 %, bici 50 % | 153 transiciones |
| **R5** | **La escalera termina en descarga o en carrera, no en el pico.** Solo un cuarto acaba arriba | 82 % (36/44) acaba bajando volumen, en semana de descarga, justo antes de una, o en carrera/test; solo **25 %** tiene el pico en el último peldaño | 44 escaleras |

**La excepción que confirma el modelo**: en las zonas neuromusculares (Z8) el
entrenador **no progresa volumen** — mantiene el trabajo total clavado en ~180″ y
progresa la **arquitectura del descanso**. Ver §4.3. Es una segunda mecánica, no
una variante de la primera.

**Longitud de la escalera**: mediana **21 días**, media 27; moda **3 peldaños**,
media 4,8. Es decir: **la escalera es el mesociclo**, y encaja con la ondulación
3:1 / 4:1 ya conocida. Hay **2 escaleras activas en paralelo** por semana
(mediana; máximo 8) — el entrenador lleva varias a la vez, típicamente una por
disciplina más una de fuerza.

---

## 1. Método de detección (para poder auditarlo y repetirlo)

No se ha buscado a ojo. El procedimiento, sobre los dos exports fusionados y
deduplicados (1.112 → **1.099 filas únicas**):

1. **Normalización del texto**: comillas tipográficas (`’ ” ×`) a ASCII, colapso
   de espacios, sin acentos, minúsculas.
2. **Esqueleto estructural**: se sustituye todo número por `#`, conservando la
   unidad (`'`, `"`, `x`, `/`, `()`). `8x2' Z4 /1'` y `3x10' Z4 /2'` producen el
   mismo esqueleto `#x#' z# /#'`.
3. **Similitud**: Jaccard sobre tokens (45 %) + Jaccard sobre bigramas (55 %) del
   esqueleto.
4. **Encadenado codicioso** por disciplina y orden cronológico: una sesión se une
   a una escalera si dista ≤ 24 días del último peldaño, se parece ≥ 0,72 a él y
   ≥ 0,58 al primero (el segundo umbral impide que la cadena derive hasta otro
   entreno distinto).
5. **Clasificación**: `ESCALERA` (≥ 3 peldaños, estructurados, con variación
   real), `ESCALERA_DEBIL`, `REPETICION` (misma descripción repetida),
   `SIN_ESTRUCTURA`.

Resultado bruto: **74 cadenas ≥ 3 sesiones**, que cubren 369 entrenos. De ellas:

| Clase | Cadenas | Lectura |
|-------|---------|---------|
| `ESCALERA` | **44** | progresión real — el material valioso |
| `REPETICION` | 23 | la misma sesión clavada N semanas (fuerza, «muy suave», multisaltos) |
| `ESCALERA_DEBIL` | 4 | varía poco, mayoría de peldaños idénticos |
| `SIN_ESTRUCTURA` | 3 | texto libre sin series |

**Cómo se cuantifica la mecánica.** Para cada peldaño se extraen: series por
tiempo `(reps, seg)`, series por distancia `(reps, m)`, anidamientos `Nx(…)`,
descansos explícitos (`/1'`, `r=30"`, `R'=3'`, `R:5'`), zonas citadas (incluida
la notación de potencia `PZ6`), volumen de trabajo con los multiplicadores de
anidamiento aplicados, e intervalo/repeticiones máximos. Entre peldaños
consecutivos se etiqueta la **palanca principal**.

> **Honestidad sobre el cálculo de volumen.** El extractor de volumen es una
> aproximación: acierta en las series limpias (`8x2'`, `6x800/1'`, `3x(5x200)`),
> pero en las descripciones con recuperaciones marcadas con guion dentro de un
> paréntesis (`2x(2'Z4-1'Z1-1'Z4-1'Z1)`) suma también los tramos suaves, y en
> algunas notaciones sueltas de la familia `5N.x` se queda corto o largo. Las
> cifras de volumen **agregadas** son sólidas (las direcciones y los ratios se
> mantienen); las de un peldaño concreto pueden desviarse. Donde importa —§4.3—
> los totales están verificados a mano.

---

## 2. Las escaleras detectadas (44 grupos, con los escalones literales)

Notación del entrenador que hace falta para leerlos: `NxT'` = N repeticiones de
T minutos; `NxDIST` = N repeticiones de DIST metros; `/1'` o `r=30"` =
recuperación; `R'=5'` o `R:5'` = recuperación **entre series** (macro-descanso);
`Nx( … )` = N series del bloque; `PROG` = progresivo; `TOPE` = a tope;
`--------` = separador de bloques. Nado (traducido por el entrenador el
2026-08-12): `AL` aletas, `PA` palas, `PN`/`PS` patada (pies), `BR` brazada
(brazos, el pull), `TUBO` snorkel, `ESP` espalda, `M` mariposa, `BZ` braza,
`EST` estilos, `CR` crol, `CL` **ciclos** (1 ciclo = 2 brazadas; `5 CL` dice
cada cuánto cambia el contenido dentro de la pieza, NO son metros),
`RESP C3/C5` respiración cada 3/5, `DESC` descanso **nadado** (suma al
volumen), `MAT CRUZ` una pala y una aleta en lados contrarios,
`PM`/`PMD` punto muerto / punto muerto doble, `GAMBRILL` ejercicio de técnica.
`prog 1-4` = progresión **autorregulada** repartida sobre 4 repeticiones (el
destino es su ritmo de entrenamiento, no una zona).

### 2.1 Carrera

#### G18 · Run · Z4 · umbral — 8 peldaños, 2024-08-01 → 2024-10-03 (63 d)

```
1. 2024-08-01   8x2' Z4 /1'
2. 2024-08-15   4x6' Z4 /2'
3. 2024-08-21   3x8' Z4 /2'
4. 2024-08-29   3x10' Z4 /2'
5. 2024-09-05   4x2' Z4 /1'          ← reinicio
6. 2024-09-14   5x4' Z4 /1'
7. 2024-09-21   6x4' Z4 /1'
8. 2024-10-03   6x5' Z4 /1' suave
```

**Mecánica.** Dos ciclos. En el primero **alarga el intervalo** (2′→6′→8′→10′)
bajando repeticiones (8→4→3→3): volumen 960→1440→1440→1800 s. Entonces
**reinicia** a un peldaño bajo (4x2′, la mitad de volumen del pico) y sube otra
vez, ahora **subiendo repeticiones** (4→5→6) antes de alargar (4′→5′).
**No toca**: la zona (Z4 en los 8). **El descanso es función del intervalo, no
del calendario**: 1′ para intervalos ≤ 4′, 2′ para ≥ 6′ — y ese acoplamiento se
respeta en los 8 peldaños.
**El detalle que importa**: los dos ciclos terminan en 1800 s de trabajo, pero el
primero con 2′ de recuperación y el segundo con 1′. **Mismo volumen, la mitad de
descanso** — la progresión entre mesociclos es de densidad, no de volumen.

#### G27 · Run · Z6 · VO2max en cuesta — 3 peldaños, 2024-07-30 → 2024-08-13 (14 d)

```
1. 2024-07-30   2x(4x1'Z6 en cuesta / R:Bajada suave)      [480 s]
2. 2024-08-06   2x(5x1'Z6 en cuesta / R:Bajada suave)      [600 s]
3. 2024-08-13   2x(6x1'Z6 en cuesta / R:Bajada suave)      [720 s]
```

**Mecánica.** `+1 repetición por semana`, nada más. El resto del texto es
**idéntico carácter a carácter**. Volumen +25 %, +20 %.
**No toca**: series (2), duración del intervalo (1′), zona (Z6), recuperación
(«bajada suave»), terreno.
Los títulos del propio entrenador son `cuestas #1`, `cuestas #2`, `cuestas #3`:
**él mismo numera los peldaños**.

#### G31 · Run · Z6 · cuesta — 3 peldaños, 2025-11-23 → 2025-12-05 (12 d)

```
1. 2025-11-23   rodaje en terreno roto 2x(6x30" Z6 en subida, r:bajada)
2. 2025-11-30   rodaje en terreno roto 2x(7x30" Z6 en subida, r:bajada)
3. 2025-12-05   rodaje en terreno roto 2x(8x30" Z6 en subida, r:bajada)
```

**Mecánica.** Exactamente la misma que G27, **un año y medio después**: `+1
repetición/semana`, todo lo demás verbatim. La firma «+1 rep/semana en cuestas
Z6» se repite entre temporadas — no es casualidad de un mesociclo.

#### G29 · Run · Z6 · cuesta + Z4 llano — 4 peldaños, 2025-05-28 → 2025-06-19 (22 d)

```
1. 2025-05-28   20'Z1 --- 2x 5x1' Z6 en cuesta 5' suaves --- 5' Z4 en llano 5' Z1
2. 2025-06-05   16'Z1 --- 2x 7x40" Z6 en cuesta 5' suaves --- 6' Z4 en llano 5' Z1
3. 2025-06-12   16'Z1 --- 2x 8x40" Z6 en cuesta 5' suaves --- 8' Z4 en llano 5' Z1
4. 2025-06-19   16'Z1 --- 2x 10x40" Z6 en cuesta 5' suaves --- 5' Z1
```

**Mecánica.** **Acorta el intervalo para poder subir repeticiones**: 1′→40″
libera espacio y las reps van 5→7→8→10. En paralelo, el bloque Z4 de llano crece
5′→6′→8′ y **desaparece en el último peldaño** (afinamiento local).
**No toca**: número de series (2), zona (Z6), recuperación (5′ suaves), y el
calentamiento se congela en 16′ desde el peldaño 2.

#### G30 · Run · Z4/Z6 · doble bloque — 6 peldaños, 2025-10-29 → 2025-12-08 (40 d)

```
1. 2025-10-29   2x(2'Z4-1'Z1-1'Z4-1'Z1-1'Z4-1'Z1)  4x(30"Z6-1'30 Z1)
2. 2025-11-05   4x(2'Z4-1'facil) 4x(1'Z4-1'facil)  4x(30"Z6-1'30 Z1)
3. 2025-11-12   3x(3'+2'+1'Z4/1'facil)             6x(20"Z6-1'Z1)
4. 2025-11-19   4x(3'Z4/1'facil) 4x(2'Z4/1'facil)  6x(20"Z6-1'Z1)
5. 2025-11-26   2x 4x(3'Z4/1'facil) + 3'           6x(20"Z6-1'Z1)
6. 2025-12-08   8x(3'Z4/1'facil)                   6x(20"Z6-1'Z1)
```

**Mecánica.** Ejemplo de libro de **convergencia hacia el set limpio**. El bloque
Z4 empieza troceado y heterogéneo (2′/1′/1′ mezclados) y **converge a un set
uniforme** `8x(3'Z4/1')`. El intervalo mínimo sube 1′→2′→3′ y las repeticiones
del intervalo largo 2→4→8. Volumen 1320→1920 s.
**No toca**: el bloque Z6 de cola, que se congela en `6x(20"Z6-1'Z1)` desde el
peldaño 3 y ya no se mueve. **La escalera progresa un bloque y ancla el otro.**

#### G33 · Run · Z3-Z6 · progresivo — 3 peldaños, 2026-04-25 → 2026-05-10 (15 d)

```
1. 2026-04-25   20'Z1 4x20" PROGR 2x 8' PROG Z3-Z6
2. 2026-05-02   20'Z1 4x20" PROGR 2x 10' PROG Z3-Z6
3. 2026-05-10   20'Z1 4x20" PROGR 2x 12' PROG Z3-Z6
```

**Mecánica.** `+2′ de intervalo por semana`, repeticiones fijas (2). Calentamiento
verbatim. Es el caso puro de la R3 en su variante «intervalo».

#### G17 · Run · Z3 · tempo — 6 peldaños, 2025-03-26 → 2025-05-04 (39 d)

```
1. 2025-03-26   20' Z1 10x2'Z3/1' suave 10'Z1
2. 2025-04-01   20' Z1 12x2'Z3/1' suave 10'Z1
3. 2025-04-11   20' Z1 4x3'Z3/1' suave 6x2'Z3/1' suave 10'Z1
4. 2025-04-15   20' Z1 4x4'Z3/1' suave 4x2'Z3/1' suave 10'Z1
5. 2025-04-23   20' Z1 5x4'Z3/1' suave 10'Z1
6. 2025-05-04   20' Z1 2x7' Z3/1' suave 1x7' Z5 10' Z1
```

**Mecánica.** **Consolidación gradual**: mantiene el volumen clavado en 1200-1440 s
durante 5 peldaños y va **fusionando repeticiones cortas en intervalos largos**
(2′ → mezcla 3′+2′ → mezcla 4′+2′ → 4′ puro → 7′). Es progresión **isovolumen**:
lo que sube es la duración del esfuerzo continuo, no la carga total.
**No toca**: volumen total, zona (Z3), descanso (1′ suave), calentamiento (20′) ni
vuelta a la calma (10′). El último peldaño introduce Z5 — señal de transición al
siguiente bloque.

#### G20 · Run · Z4/Z5 · cuesta + llano — 5 peldaños, 2026-02-15 → 2026-03-12 (25 d)

```
1. 2026-02-15   20'Z1 10x40" en subida. rec bajada suave ---- 2x5'Z5/2' suave ---- 8'Z1
2. 2026-02-22   20'Z1 10x40" en subida. rec bajada suave ---- 2x6'Z5/2' suave ---- 8'Z1
3. 2026-03-01   20'Z1 6x60" en subida. rec bajada suave ---- 10'Z4 ---- 8'Z1
4. 2026-03-06   20'Z1 6x60" en subida. rec bajada suave ---- 3x6'Z4 ---- 8'Z1
5. 2026-03-12   20'Z1 6x60" en subida. rec bajada suave ---- 4x5'Z4 ---- 8'Z1
```

**Mecánica.** Dos bloques con vidas independientes. El de cuestas cambia una vez
(10x40″ → 6x60″) y luego se congela. El bloque principal **baja de zona** (Z5 →
Z4) y a cambio **alarga y multiplica**: 2x5′ → 2x6′ → 10′ continuo → 3x6′ → 4x5′
(600→720→600→1080→1200 s). Es la regla «para subir volumen, baja una zona».

#### G22 · Run · Z5/Z6 · bloque completo — 13 peldaños, 2025-01-08 → 2025-03-21 (72 d)

Esta cadena no es una escalera sino un **mesociclo entero visto desde una sola
sesión semanal**. Vale por lo que enseña sobre la forma global:

```
 1. 2025-01-08   20'Z1 4x40" progresivos -- 6x800/1' Z6  5'Z1 6x30"Z8/30"andando -- 5'Z1     [4800 m]
 2. 2025-01-15   20'Z1 4x40" progresivos -- 2x(1000/1' + 800/1' + 600/1') Z6 …               [ ~4800 m]
 3. 2025-01-22   15'Z1 4x40" progresivos -- 2x1000 2x800 2x600 2x400 /1' Z6 …                [5600 m]
 4. 2025-02-02   20'Z1 4x40" progresivos -- 2x2000/2' Z5  5'Z1  6x400/1' Z6 -- 5'Z1          [6400 m]  ← pico
 5. 2025-02-06   20'Z1 4x40" progresivos -- 3000/2' PROG en Z5  5'Z1  10x300/50" Z6 -- 5'Z1
 6. 2025-02-11   20'Z1 4x40" progresivos -- 2x2000/2' Z5  5x300/50" Z6  5'Z1 -- 5'Z1
 7. 2025-02-18   15'Z1 4x40" progresivos -- 2km Z5  6x500/60" Z6 -- 5'Z1
 8. 2025-02-27   15'Z1 4x40" progresivos -- 3x(600-500-400) /50" Z5 -- 5'Z1
 9. 2025-03-06   15'Z1 4x40" progresivos -- 7x600/1' Z5 -- 5'Z1
10. 2025-03-12   15'Z1 4x40" progresivos -- 7x700/1' Z5 -- 5'Z1
11. 2025-03-16   15'Z1 4x40" progresivos -- 2x2000/1' Z5 -- 5'Z1
12. 2025-03-19   15'Z1 4x40" progresivos -- 1x500/1' Z7 5x700/1' Z5 -- 5'Z1
13. 2025-03-21   15'Z1 4x40" progresivos -- 5'Z1                                             ← solo calentamiento
```

**Mecánica.** El **envoltorio es invariante durante 72 días**: `Z1 + 4x40"
progresivos … 5'Z1`, con el calentamiento bajando 20′→15′ a mitad de bloque. Lo
que evoluciona es la casilla central: **de Z6 fraccionado corto (800 m) a Z5
largo (2000 m)**, es decir, **la zona baja mientras el intervalo se alarga**. El
volumen sube hasta el pico del 2-feb (6400 m) y luego oscila. El peldaño 13 es
**solo el calentamiento**: es la sesión de activación previa a la competición.
Ahí está la R5 al desnudo.

#### G13 · Run · Z1/Z2 · alternancia («CacOS») — 5 peldaños, 2024-08-04 → 2024-09-01 (28 d)

```
1. 2024-08-04   3x 10'Z1 10' Z2 2' andando        [1800 s]   título: CacOS #1
2. 2024-08-11   4x 8'Z1 8' Z2 2' andando          [1920 s]
3. 2024-08-18   4x 9'Z1 9' Z2 2' andando          [2160 s]
4. 2024-08-25   4x 10'Z1 10' Z2 2' andando        [2400 s]
5. 2024-09-01   2x 15'Z1 15' Z2 2' andando        [1800 s]   ← descarga + consolidación
```

**Mecánica.** El aeróbico **también tiene escalera**, y la mecánica es la misma:
sube el bloque (8′→9′→10′, +1′/semana) con series y descanso fijos, y el último
peldaño consolida (2x15′) bajando volumen al nivel de partida. La R3 y la R5
aplican también a Z1/Z2.

### 2.2 Bici

#### G06 · Bike · Z5 · «Criterium» — 5 peldaños, 2024-08-03 → 2024-08-31 (28 d)

```
1. 2024-08-03   50' Z1 4x1' Z5 /2' 3x8' race pace              [1680 s]   Criterium #1
2. 2024-08-10   50' Z1 4x1' Z5 /2' 3x10' race pace             [2040 s]   Criterium #2
3. 2024-08-17   50' Z1 4x1' Z5 /2' 3x12' race pace             [2400 s]   Criterium #3
4. 2024-08-24   50' Z1 4x1' Z5 /2' 1x20' race pace 1x10' race pace  [2040 s]   Criterium #4
5. 2024-08-31   50' Z1 4x1' Z5 /2' 1x20' race pace             [1440 s]   Criterium #5
```

**Mecánica.** Tres peldaños de **`+2′ de intervalo/semana`** con repeticiones
fijas (3), y luego **consolidación en continuo** (3x12′ → 1x20′+1x10′ → 1x20′)
con caída de volumen del 40 %: es un **afinamiento hacia el objetivo**, y el
objetivo es literalmente un formato de carrera («race pace», «Criterium»).
**No toca**: el calentamiento `50' Z1 4x1' Z5 /2'` es **idéntico en los cinco**.
El entrenador numera los peldaños en el título (#1…#5).

#### G07 · Bike · Z5 · por % — 5 peldaños, 2024-09-15 → 2024-10-13 (28 d)

```
1. 2024-09-15   50' Z1 4x1' Z5 /2' 3x11' @85% /8' suaves       [2220 s]
2. 2024-09-22   50' Z1 4x1' Z5 /2' 3x13' @85% /8' suaves       [2580 s]
3. 2024-09-29   50' Z1 4x1' Z5 /2' 3x15' @85% /8' suaves       [2940 s]
4. 2024-10-06   50' Z1 4x1' Z5 /2' 2x20' @85% /8' suaves       [2640 s]
5. 2024-10-13   4x1' Z5 /2' 3x15' @83% /8' suaves              [2940 s]
```

**Mecánica.** Idéntica a G06 (`+2′/semana`, reps fijas, consolidación 3x15′ →
2x20′), pero aquí la intensidad va en **% de potencia**, no en zona — y en el
último peldaño **baja del 85 % al 83 %** manteniendo el volumen. Ese es el único
sitio del corpus donde ajusta intensidad con esa granularidad: lo hace porque
tiene potenciómetro. **Descanso constante en 8′ en los cinco.**

#### G02 · Bike · Z4 · pirámide — 3 peldaños, 2024-09-25 → 2024-10-09 (14 d)

```
1. 2024-09-25   3X(4'-3'-2' Z4 /2' suave).      [1620 s]
2. 2024-10-02   3X(4'-4'-1' Z4 /2' suave).      [1620 s]
3. 2024-10-09   3X(5'-5'-1' Z4 /2' suave).      [1980 s]
```

**Mecánica.** Progresión **dentro de la pirámide**: el escalón central sube
(3′→4′→5′) y el primero después (4′→4′→5′), mientras el último se acorta (2′→1′).
Peldaño 1→2 es **isovolumen** (mismo total, reparto distinto); 2→3 sube +22 %.
**No toca**: series (3), zona (Z4), descanso (2′), forma pirámide descendente.

#### G09 · Bike · Z6 · neuromuscular en subida — 3 peldaños, 2025-07-29 → 2025-08-12 (14 d)

```
1. 2025-07-29   3x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6 r'=4') *en subida
2. 2025-08-05   3x(2x60"PZ6/20" + 4x20"PZ6 r'=5') *en subida
3. 2025-08-12   3x(3x60"PZ6/20" + 3x20"PZ6 r'=5') *en subida
```

**Mecánica.** El intervalo largo (60″) gana repeticiones 1→2→3 dentro de cada
serie, mientras el corto (20″) las pierde 4→3. Series (3), zona (PZ6, en
potencia), micro-descanso (20″) y terreno fijos; el macro-descanso pasa de 4′ a
5′ y se queda.

#### G04 · Bike · Z4 · densificación — 3 peldaños, 2025-02-20 → 2025-03-09 (17 d)

```
1. 2025-02-20   12x2'Z4/2'          [1440 s]
2. 2025-02-26   2x 5x2'Z4/2'        [1200 s]
3. 2025-03-09   4x4'Z4/2'           [ 960 s]
```

**Mecánica.** Aquí **baja volumen y alarga intervalo** (2′→4′) con descanso fijo
en 2′: la relación trabajo:descanso pasa de 1:1 a 2:1. Es progresión de
**intensidad relativa por densidad**, no por zona. Ocurre en pretemporada tardía.

### 2.3 Natación

Natación es la disciplina donde la R4 se ve con más claridad: **la sesión completa
se copia palabra por palabra y solo cambia una serie** (mediana del texto intacto:
**81 %**).

#### G42 · Swim · Z6 — 5 peldaños, 2024-09-14 → 2024-10-10 (26 d)

```
1. 2024-09-14   2x400/10" AL tubo  8x100/15" 1-resp C3-C5 1- 5 CL PROG -5 CL Z1 1- PROG Z3
                1- M-ESP-BZ-CR   ·2x 4x50/15" Z6·  ·400 Z4·  100Z1 200 AL ESP/Z1 4x50 PN 100 Z1
2. 2024-09-20   4x200/10" AL tubo  8x100/15" 1-resp C3-C5 1- 5 CL PROG -5 CL Z1 1- PROG Z3
                1- M-ESP-BZ-CR   ·2x 6x50/15" Z6·  ·400 Z4·  100Z1 200 AL ESP/Z1 4x50 PN 100 Z1
3. 2024-09-27   … (idéntico) …    ·2x 4x50/15" Z6·  ·500 Z4·  100Z1
4. 2024-10-04   … (idéntico) …    ·2x 4x50/15" Z6·  ·500 Z4·  100Z1
5. 2024-10-10   … (idéntico) …    ·2x 4x50/15" Z6·  ·900 Z3·  100Z1
```

**Mecánica.** Todo el calentamiento técnico (~30 palabras, con material, estilos
y respiración) es **literalmente el mismo durante 5 semanas**. Solo se editan dos
casillas: la serie Z6 (4x50 → 6x50 → vuelta a 4x50) y el continuo umbral
(400 → 500 → 900 pero bajando a Z3). El último peldaño **cambia calidad por
volumen aeróbico**: 900 m en Z3 en lugar de 500 m en Z4.

#### G43 · Swim · Z6 — 3 peldaños, 2025-08-01 → 2025-08-15 (14 d)

```
1. 2025-08-01   6x100/10" 1.Z1 1.puños-ok-manos-prog  6x50/10" prog 1-3
                ---------- 3x 3x100/30" Z6  100. 50 ESP 50Z1  100. PN Z1          [1800 m]
2. 2025-08-08   6x100/10" … 6x50/10" prog 1-3
                ---------- 3x 4x100/30" Z6  100. 50 ESP 50Z1  100. PN Z1          [2100 m]
3. 2025-08-15   8x100/10" … 8x50/10" prog 1-4
                ---------- 3x200/120" Z6 … 6x100/60" Z6 …                          [2400 m]
```

**Mecánica.** `+1 repetición` en el peldaño 2 (3x100 → 4x100 dentro de cada
serie); en el peldaño 3 **consolida** (100 → 200 continuo) y de paso amplía el
calentamiento (6x100 → 8x100, prog 1-3 → 1-4). Volumen +17 %, +14 %.
**No toca**: la salida cada 30″, la zona (Z6), la estructura de 3 series, ni la
vuelta a la calma.

#### G36 · Swim · Z3 — 3 peldaños, 2024-07-30 → 2024-08-13 (14 d)

```
1. 2024-07-30   12x50/10" 1 Z1 1 ESP  12x100/10" 1 Z1 1 Z2  8x200/10" BR PA 1 Z1 1
                50Z1-100 PROG Z3-50Z1  200 Z1                                       [3400 m]
2. 2024-08-06   10x50/10" 1 Z1 1 ESP  10x100/10" 1 Z1 1 Z2  10x200/10" BR PA 1 Z1 1
                50Z1-100 PROG Z3-50Z1  200 Z1                                       [3500 m]
3. 2024-08-13   10x50/10" 1 Z1 1 ESP  10x100/10" 1 Z1 1 Z2  12x200/10" BR PA 1 Z1 1 Z2 1
                50Z1-100 PROG Z3-50Z1  200 Z1                                       [3900 m]
```

**Mecánica.** **Traslada volumen de las series cortas a la larga**: 50 m y 100 m
bajan de 12 a 10 repeticiones, y la serie de 200 m sube 8→10→12. El volumen total
sube poco (+3 %, +11 %) pero **su distribución se desplaza hacia el bloque largo**.
Es progresión de especificidad, no de carga.
**No toca**: la salida cada 10″, el material (BR PA), la alternancia «1 Z1 / 1 Z2»
ni el 200 Z1 de cierre.

#### G44 · Swim · Z4 + Z8 — 3 peldaños, 2025-12-23 → 2026-01-08 (16 d)

```
1. 2025-12-23   4x150/10" 50Z1-25 DESC-50Z1-25ESP  800/20" AL PA Z1  2x 200 5CLPROG-5CLZ1
                4x50 PROG 1-4  ·3x 5x100/15" Z4  4x25/30" Z8  200/20" 75Z1-25ESP·
2. 2025-12-30   … (idéntico) …                     ·3x 6x100/15" Z4  6x25/30" Z8  200/20" …·
3. 2026-01-08   … (idéntico) …                     ·3x[200/15" Z4 → 4x150/15" Z4 → 6x100/15" Z4]
                                                     6x25/30" Z8  200/20" …·
```

**Mecánica.** Doble palanca en el mismo bloque: el trabajo Z4 gana repeticiones
(5x100 → 6x100) y el Z8 también (4x25 → 6x25). En el peldaño 3, el bloque Z4
**deja de repetirse igual y se convierte en una escalera descendente dentro de la
sesión** (200 → 150 → 100), manteniendo el Z8 en 6x25.
**No toca**: los ~35 primeros metros de texto —calentamiento, material, técnica—
son idénticos en los tres.

#### G38 · Swim · Z4 · aguas abiertas — 6 peldaños, 2024-07-31 → 2024-09-02 (33 d)

```
1. 2024-07-31   3x8' 1º Z1 2º PROG Z2 3º 10 CL Z1 - 10CL PROG  2x 4x25 salidas.  2x300 Z4/30"  8'Z1
2. 2024-08-05   3x8' … (idéntico) …                            2x 4x25 salidas.  2x400 Z4/30"  8'Z1
3. 2024-08-12   3x8' … (idéntico) …    6x25 salidas.  600 Z4/30"  4x50 salidas.  4x200 Z4/50" 1Z4-1Z5  8'Z1
4. 2024-08-19   3x8' … (idéntico) …    6x25 salidas.  600 Z4/30"  6x50 salidas.  600 Z4/30"  8'Z1
5. 2024-08-26   -20' Z1 -6' 10 CL Z1 - 10CL PROG  6x30" salidas.  3x6 Z4/1'  6'Z1
6. 2024-09-02   -20' Z1 -6' 10 CL Z1 - 10CL PROG  6x30" salidas.  3x4' Z4/1'  6'Z1
```

**Mecánica.** Progresión de volumen específico (2x300 → 2x400 → 600+4x200 →
600+600) y **aumento de la densidad de salidas** (4x25 → 6x25 + 4x50 → 6x50).
En los dos últimos peldaños **cambia la unidad de prescripción de distancia a
tiempo** (3x6′, 3x4′): es el paso a mar abierto, donde no hay pared que contar.
**Ojo para la importación**: la misma familia de sesiones cambia de dimensión a
mitad de escalera.

### 2.4 El listado completo

Las 44 escaleras, por disciplina y zona (los literales completos de todas están
disponibles regenerando el análisis; aquí el índice):

| Disciplina | Z1/Z2 | Z3 | Z4 | Z5 | Z6 | Z7 | Z8 | Total |
|---|---|---|---|---|---|---|---|---|
| Swim | 4 | 3 | 4 | – | 2 | – | 1 | **14** |
| Bike | – | 1 | 4 | 3 | 2 | 1 | 1 | **12** |
| Run  | 4 | 2 | 3 | 6 | 7 | – | – | **22** |
| **Total** | **8** | **6** | **11** | **9** | **11** | **1** | **2** | **48**\* |

\* 48 grupos incluyendo las 4 `ESCALERA_DEBIL`; 44 con progresión plenamente
verificada. Reparto de longitudes: 20 escaleras de 3 peldaños, 6 de 4, 9 de 5,
4 de 6, 5 de ≥ 8.

---

## 3. La mecánica: qué mueve y qué no toca

### 3.1 Lo que mueve — palanca principal de cada transición

Sobre las **166 transiciones** entre peldaños consecutivos de las 44 escaleras:

| Palanca principal | n | % |
|---|---|---|
| Baja volumen (descarga / afinamiento) | 30 | 18,1 % |
| Sube volumen alargando el **intervalo** | 27 | 16,3 % |
| Sube volumen (reps e intervalo a la vez) | 25 | 15,1 % |
| Sube volumen añadiendo **repeticiones** | 20 | 12,0 % |
| Isovolumen, cambia la estructura | 17 | 10,2 % |
| Idéntico (repite el peldaño) | 13 | 7,8 % |
| Reestructura: menos reps, intervalo más largo | 10 | 6,0 % |
| Sube de zona | 10 | 6,0 % |
| Densidad: acorta el descanso | 8 | 4,8 % |
| Isovolumen: menos reps, intervalo más largo | 6 | 3,6 % |

**Lectura**: **43 % de las transiciones son subida de volumen** y solo **6 % son
subida de zona**. El volumen es la palanca por defecto, con distancia.

### 3.2 Lo que NO toca — y esto es lo más informativo

| Variable | Se mantiene | n comparable |
|---|---|---|
| **Zona** | **86 %** (108 igual / 10 sube / 8 baja) | 126 |
| **Descanso** | **78 %** (82 igual / 12 sube / 11 baja) | 105 |
| **Texto de la sesión** | mediana **67 %** de las palabras intacto; 66 % de las transiciones cambian **una sola isla** de texto | 153 |

El descanso, cuando cambia, **no cambia por calendario sino por acoplamiento al
intervalo**: en G18 el descanso es 1′ mientras el intervalo ≤ 4′ y 2′ cuando ≥ 6′,
en los ocho peldaños. Es una **función**, no un dial independiente.

### 3.3 Cuánto sube — el tamaño del peldaño

| Medida | Valor | n |
|---|---|---|
| Ratio de volumen cuando sube | **mediana ×1,20**, media ×1,54 | 75 |
| … concentración | **65 %** de las subidas están entre **+10 % y +20 %** | 49/75 |
| Δ repeticiones con intervalo fijo | **mediana +1** (14 casos de +1, 9 de +2) | 34 subidas |
| Δ intervalo con repeticiones fijas | **mediana +2′** (12 casos de +2′, 6 de +1′) | 24 subidas |

La media (×1,54) está inflada por unos pocos saltos grandes de reestructuración;
**la mediana ×1,20 es la cifra a usar**.

---

## 4. Las reglas generales de progresión de este entrenador

### R1 · Un peldaño por semana, en el mismo hueco del microciclo

- Mediana de días entre peldaños: **7,0 exactos**. La moda es 7 (85 de 166
  transiciones, 51 %). El **84 %** de los saltos caen en ≤ 8 días.
- El **66 %** de las escaleras usan como mucho **2 días de la semana** distintos;
  el 27 % usa un único día para todos sus peldaños.
- Se solapan **2 escaleras activas por semana** (mediana; máx. 8) — normalmente
  una por disciplina, más las de fuerza.

**Consecuencia para el motor**: el peldaño no es un atributo de la sesión, es un
atributo de **la coordenada (disciplina × zona × hueco semanal)**. La escalera es
lo que ocupa ese hueco semana tras semana.

### R2 · Primero se fija el estímulo, luego se progresa la dosis

- **Zona constante en el 86 %** de las transiciones. Cuando cambia, casi siempre
  es **al final** de la escalera y señala el paso al siguiente bloque (G17 mete Z5
  en el peldaño 6; G32 pasa a Z5 en el 4; G20 baja Z5→Z4 a mitad).
- **Descanso constante en el 78 %**, y cuando varía lo hace acoplado al intervalo.
- **Diferencia clara por disciplina** (n = 22 / 42 / 62 transiciones comparables):

  | | Zona constante | Descanso constante |
  |---|---|---|
  | **Nado** | **100 %** (22/22) | **97 %** (32/33) |
  | **Carrera** | 89 % (55/62) | 74 % (35/47) |
  | **Bici** | 74 % (31/42) | 60 % (15/25) |

  **En natación la zona nunca se mueve dentro de una escalera** — ni una vez en
  22 transiciones comparables. La bici es la disciplina donde más juega con zona
  y descanso (y no por casualidad: es donde tiene potenciómetro y puede prescribir
  al 83 % o al 85 %).

### R3 · Progresa el volumen, en pasos de ~+20 %, y con dos variantes intercambiables

Mediana **×1,20** por peldaño. Dos formas de conseguirlo, y las usa casi por
igual:

- **+1 repetición** manteniendo el intervalo (mediana +1; G27, G31, G43, G44).
- **+2′ de intervalo** manteniendo las repeticiones (mediana +2′; G06, G07, G33).

Y una tercera, menos frecuente pero muy característica: **acortar el intervalo
para poder subir repeticiones** (G29: 1′→40″ permite 5→10 reps).

**Reparto de palanca por zona** (n = transiciones con zona identificada):

| Zona | Sube volumen | Isovolumen | Baja volumen |
|---|---|---|---|
| Z3 (n=16) | 29 % | 36 % | 31 % |
| Z4 (n=36) | 43 % | 11 % | 46 % |
| Z5 (n=30) | 47 % | 23 % | 30 % |
| **Z6 (n=38)** | **58 %** | 18 % | 24 % |
| Z7 (n=5) | 25 % | **75 %** | 0 % |
| Z8 (n=7) | 43 % | 43 % | 14 % |

**Cuanto más alta la zona (hasta Z6), más se progresa por volumen**; en Z3 domina
el isovolumen (consolidación de intervalos). A partir de Z7 la muestra es pequeña
pero apunta a isovolumen — y eso conecta con §4.3.

### R4 · La sesión es un andamio fijo con una casilla editable

- El **66 %** de las transiciones modifican **una sola isla** de texto; el 89 %,
  dos o menos. La mediana de palabras que no cambian es del **67 %**.
- Por disciplina: **nado 81 %** de texto intacto, carrera 67 %, bici 50 %.
- En natación esto es literal: en G42, treinta palabras de calentamiento técnico
  (material, estilos, ciclos, respiración) se copian sin tocar una coma durante
  cinco semanas, y solo cambian dos números.

**Consecuencia para el motor**: coincide exactamente con nuestro modelo de
**bloques reutilizables de primera clase** + **familia**. Un grupo de progresión
no son N sesiones independientes: es **una sesión con un bloque parametrizado y
N valores del parámetro**. Sembrar las N sesiones enteras duplicaría el andamio
N veces.

### R5 · La escalera no termina en el pico: termina en descarga o en carrera

- Solo el **25 %** de las escaleras (11/44) tiene su máximo de volumen en el
  último peldaño. El **50 %** acaba al menos un 5 % por debajo de su pico.
- El **64 %** (28/44) tiene su último peldaño **en una semana de descarga o justo
  antes de una** (descarga = semana con < 82 % del volumen planificado medio de
  las 3 anteriores; se detectan 30 semanas de descarga en 98 semanas con plan,
  31 %).
- Sumando todos los finales «con freno» (baja volumen, descarga, o carrera/test),
  **36 de 44 escaleras (82 %)**. Solo 8 siguen subiendo sin freno inmediato.
- El final canónico tiene tres formas, y aparecen las tres:
  1. **Consolidación**: fracciona menos y alarga (G06 `3x12'` → `1x20'`;
     G17 `5x4'` → `2x7'`).
  2. **Recorte de volumen** manteniendo la estructura (G18 pico 3x10′ → reinicio
     4x2′; G26 `8x3'` → `4x3'`).
  3. **Activación de carrera**: el peldaño se queda **solo en el calentamiento**
     (G22 peldaño 13: `15'Z1 4x40" progresivos 5'Z1`).

Contraste honesto: la hipótesis de que **el último peldaño siempre consolida**
(menos reps, intervalo más largo) **NO se sostiene**: solo ocurre en 10 de 44
(23 %). Es un patrón real pero minoritario, concentrado en bici Z5 y carrera Z3.

### R6 (excepción) · En zona neuromuscular no progresa volumen: progresa arquitectura

El entrenador tiene una **biblioteca numerada de peldaños** que reutiliza entre
temporadas: los códigos `5N.1` … `5N.7`, `6N.1` … `6N.8` (bici, Z8) y `4N.1` …
`4N.3` (carrera, Z6) — 26 sesiones —, más los títulos con `#N` (`Criterium #1..#5`,
`cuestas #1..#3`, `CacOS #1`) — 9 sesiones —: **35 sesiones numeradas por él mismo**.

El código funciona como **identificador estable de peldaño**: de los 6 códigos
reutilizados más de una vez, **4 reproducen el texto verbatim** meses o años
después (`5N.1-Z8` idéntico el 2024-08-01, 2024-11-29 y 2025-03-31; `5N.3-Z8` en
tres fechas; `5N.4-Z8` en dos; `5N.2-Z8` en cuatro salvo un espacio suelto) y
**2 varían** (`5N.5-Z8`, `5N.7-Z8`). No es una plantilla congelada, pero sí un
vocabulario compartido con el que el entrenador se refiere a un peldaño concreto.

La familia `5N.x` de bici, con el trabajo total verificado a mano:

| Peldaño | Prescripción | Trabajo total |
|---|---|---|
| `5N.1` | `3x(2x20" al 100% R'=3' + 2x10" al 100% R'=1') R'=5'Z1` | 3×60″ = **180″** |
| `5N.2` | `3x(3x20" al 100% R'=3') R'=5'Z1` | 3×60″ = **180″** |
| `5N.3` | `3x(30" al 100% R'=3' + 3x10" al 100% R'=1'30) R'=3'` | 3×60″ = **180″** |
| `5N.4` | `3x(30"+20"+10" al 100% R'=2')` | 3×60″ = **180″** |
| `5N.5` | `2x30" al 100% R'=3'. R:5'Z1 + 6x20" al 100% R'=2'` | 60+120 = **180″** |
| `5N.6` | `2x30" R'=3'. R:5'Z1 + 3x20" R'=2' + 6x10" R=1'` | 60+60+60 = **180″** |
| `5N.7` | `3x30" R'=3'. R:5'Z1 + 5x20" R'=2'` · var.: `4x30" R'=3'. 4x10" R=1'` | 90+100 = **190″** · var. 120+40 = **160″** |

**El trabajo total está clavado en 180″ en seis de los siete peldaños** (el
séptimo, con dos variantes, se mueve entre 160″ y 190″). Lo que
cambia entre peldaños es:
- el **macro-descanso**: `R'=5'` (peldaños 1-2) → `R'=3'` (3) → desaparece (4) →
  estructura plana sin series (5-7);
- la **fragmentación**: de series anidadas `3x(…)` a una lista continua;
- el **reparto** entre intervalos de 30″ / 20″ / 10″, con los de 30″ ganando peso
  conforme sube el índice.

Lo mismo en carrera, en la familia `4N.x` (Z6), donde el **volumen tampoco se
mueve**:

```
4N.1-Z6.D.A   2024-11-27   3x(5x200 Z6 r=30"Z1) R=5'Z1     → 3000 m,  2 macro-descansos de 5'
4N.2-Z6.D.A   2024-12-07   2x(8x200 Z6 r=30"Z1) R=5'Z1     → 3200 m,  1 macro-descanso de 5'
4N.3-Z6.D.A   2024-12-12   15x200 Z6 r=30"Z1               → 3000 m,  0 macro-descansos
```

**Mismo volumen (3000-3200 m), misma micro-recuperación (30″), y el macro-descanso
va desapareciendo peldaño a peldaño.** Es una escalera de **densidad pura**.

**Consecuencia para el motor**: hay **dos mecánicas de peldaño**, no una:

| | Escalera de VOLUMEN | Escalera de DENSIDAD |
|---|---|---|
| **Dónde** | Z3-Z6, todas las disciplinas | Z6-Z8 neuromuscular y VAM |
| **Fijo** | zona, descanso, estructura | zona, **trabajo total** |
| **Progresa** | reps (+1) o intervalo (+2′), ~+20 % | macro-descanso ↓, fragmentación ↓ |
| **Codificado por el coach** | títulos `#1 #2 #3` | códigos `5N.x`, `4N.x`, `6N.x` |

Nuestro motor de peldaños hoy solo modela la primera. La segunda hay que añadirla.

---

## 5. Grupos de progresión listos para sembrar

Un **grupo de progresión** = `{disciplina, zona, objetivo aparente, N escalones
ordenados}`. Son **48 grupos, 230 escalones**.

```
disciplina  zona   objetivo                    escalones  ventana   dimensión
──────────────────────────────────────────────────────────────────────────────
Bike        Z3     tempo / umbral bajo             3       21 d     tiempo
Bike        Z4     umbral (VT2)                    3       14 d     tiempo
Bike        Z4     umbral (VT2)                   10       70 d     tiempo
Bike        Z4     umbral (VT2)                    3       17 d     tiempo
Bike        Z4     umbral (VT2)                    3       10 d     tiempo
Bike        Z5     VO2 / supraumbral               5       28 d     tiempo   ← "Criterium #1..#5"
Bike        Z5     VO2 / supraumbral               5       28 d     tiempo   ← por % de potencia
Bike        Z5     VO2 / supraumbral               5       39 d     tiempo
Bike        Z6     VO2max / VAM                    3       14 d     tiempo
Bike        Z6     VO2max / VAM                    6       16 d     tiempo
Bike        Z7     anaeróbico láctico              5       25 d     tiempo
Bike        Z8     neuromuscular                   3       30 d     tiempo   ← familia 5N.x (densidad)
Run         Z1/Z2  aeróbico alternado              5       28 d     tiempo   ← "CacOS"
Run         Z1/Z2  aeróbico entreumbrales          4       23 d     tiempo
Run         Z1/Z2  rodaje + progresivos            5       28 d     distancia
Run         Z1/Z2  rodaje + progresivos           18      142 d     tiempo   ← plantilla, no escalera
Run         Z3     tempo                           5       23 d     tiempo
Run         Z3     tempo                           6       39 d     tiempo   ← consolidación isovolumen
Run         Z4     umbral (VT2)                    8       63 d     tiempo   ← dos ciclos con reinicio
Run         Z4     umbral (VT2)                    3       14 d     distancia
Run         Z4     umbral (VT2)                    5       25 d     tiempo
Run         Z5     VO2 / supraumbral               4       16 d     tiempo
Run         Z5     VO2 / supraumbral              13       72 d     distancia ← bloque completo
Run         Z5     VO2 / supraumbral               3       10 d     tiempo
Run         Z5     VO2 / supraumbral               5       32 d     distancia
Run         Z5     VO2 / supraumbral               4       21 d     distancia
Run         Z5     VO2 / supraumbral               3       14 d     tiempo
Run         Z6     VO2max / VAM (cuesta)           3       14 d     tiempo   ← "cuestas #1..#3"
Run         Z6     VO2max / VAM                    3       13 d     tiempo
Run         Z6     VO2max / VAM (cuesta)           4       22 d     tiempo
Run         Z6     VO2max / VAM (doble bloque)     6       40 d     tiempo
Run         Z6     VO2max / VAM (cuesta)           3       12 d     tiempo
Run         Z6     VO2max / VAM                    4       21 d     tiempo
Run         Z6     VO2max / VAM (progresivo)       3       15 d     tiempo
Swim        Z1/Z2  aeróbico + material             8       47 d     distancia
Swim        Z1/Z2  técnica + aeróbico              4       21 d     distancia
Swim        Z1/Z2  técnica                         3       29 d     distancia
Swim        Z1/Z2  aeróbico variado                5       29 d     distancia
Swim        Z3     tempo (reparto corto→largo)     3       14 d     distancia
Swim        Z3     tempo + técnica                 4       20 d     distancia
Swim        Z3     aeróbico-tempo                  6       63 d     distancia
Swim        Z4     umbral (aguas abiertas)         6       33 d     distancia → tiempo
Swim        Z4     umbral                          3       14 d     distancia
Swim        Z4     umbral                          3       14 d     distancia
Swim        Z4     umbral                          3       11 d     distancia
Swim        Z6     VO2max                          5       26 d     distancia
Swim        Z6     VO2max                          3       14 d     distancia
Swim        Z8     velocidad + umbral              3       16 d     distancia
```

**Dimensión de prescripción por disciplina** (dato duro para el importador):

| | Por **tiempo** | Por **distancia** |
|---|---|---|
| Nado | 2 escalones | **42** |
| Bici | **54** | 0 |
| Carrera | 86 | 24 |

**La bici nunca se prescribe por distancia. El nado casi nunca por tiempo (salvo
aguas abiertas). La carrera usa las dos**, y la elección no es aleatoria: el
trabajo de pista (Z5/Z6, `6x800`, `7x600`) va en metros; el de rodaje y umbral
en campo (`3x10' Z4`, `10x2'Z3`) va en minutos.

### Cómo entran estos grupos en el modelo

Aplicando la R4, cada grupo debe sembrarse como:

```
familia   := { disciplina, zona, objetivo, andamio de sesión (bloques fijos) }
peldaño_i := { índice, fecha_origen, bloque(s) variable(s) con sus parámetros }
```

y **no** como N sesiones independientes. Para el 66 % de las transiciones basta
con parametrizar **un solo bloque**; para el 89 %, dos.

Los códigos propios del entrenador (`5N.x`, `4N.x`, `6N.x`, `#1..#5`) deben
conservarse como **identificador de peldaño**, porque son su vocabulario y ya
codifican el orden: son la prueba de que el modelo de familia + peldaño no es un
invento nuestro, es cómo él ya trabaja.

---

## 6. Criterio de filtro: qué entra al catálogo y qué es ruido

### 6.1 Clasificación de las 1.099 filas

| Clase | Filas | % | Decisión |
|---|---|---|---|
| **Estructurado** (nado/bici/carrera con series) | **462** | 42,0 % | candidato |
| Sin descripción (solo tipo + duración) | 399 | 36,3 % | **descartar** |
| Fuera de modelo (fuerza, pliometría, custom, día libre) | 98 | 8,9 % | **descartar** (no tenemos modelo) |
| Ruido de texto libre («muy suave», «sin mirar el ritmo», «Z1») | 98 | 8,9 % | **descartar** |
| Solo aeróbico sin estructura (duración + zona) | 42 | 3,8 % | **descartar** |

Por disciplina, filas estructuradas: **nado 195/310 (63 %)**, carrera 165/356
(46 %), **bici 102/333 (31 %)**. La bici es la peor documentada: 186 de sus 333
filas no llevan ninguna descripción. Coherente con lo ya sabido —el entrenador no
escribe el rodaje, solo detalla las series— pero cuantificado.

### 6.2 Embudo hasta el catálogo

```
1.099  filas de calendario (dos años, deduplicadas)
  700  con descripción escrita
  510  descripciones distintas
  462  filas estructuradas de nado/bici/carrera → 396 descripciones distintas
  190  … dentro de una escalera          (Tier A)
  120  … huérfanas con zona de calidad ≥ Z3   (Tier B)
   86  … huérfanas aeróbicas/técnicas         (Tier C)
```

### 6.3 Criterio propuesto — tres niveles

| Tier | Definición | Distintas | Nado / Bici / Carrera | Por qué |
|---|---|---|---|---|
| **A · siembra prioritaria** | pertenece a una escalera detectada | **190** | 46 / 43 / 101 | Trae **índice de peldaño y familia**. Es el método, no solo el contenido. |
| **B · catálogo suelto** | huérfana estructurada con zona ≥ Z3 | **120** | 51 / 35 / 34 | Sesión de calidad completa. Vale como pieza aunque no sepamos su escalera. |
| **C · reserva** | huérfana estructurada aeróbica o técnica | **86** | 68 / 6 / 12 | Casi todo nado técnico. Útil para el catálogo de bloques, no para el motor de peldaños. |

**Recomendación**: sembrar **A + B = 310 descripciones distintas** (de 510, un
61 % del material escrito). Tier C se reserva para una segunda pasada de
**bloques** de natación (68 de sus 86 son nado técnico: tienen valor como
biblioteca de bloques de técnica, que es justo uno de nuestros huecos conocidos).

**Qué se descarta y por qué**:

| Descarte | Filas | Motivo |
|---|---|---|
| Sin descripción | 399 | No hay nada que importar. El entrenador no escribe el rodaje aeróbico. |
| Fuera de modelo (fuerza/pliometría) | 98 | No tenemos modelo de series×reps×%1RM. **Deuda conocida, no ruido.** |
| Ruido de texto libre | 98 | «muy suave», «continuo Z1», «sin mirar el ritmo»: son intención, no estructura. Se resuelven con un objetivo de sesión, no con un entreno del catálogo. |
| Solo aeróbico sin estructura | 42 | Duración + zona. Nuestro motor ya sabe generarlos. |

**Aviso importante sobre las 23 cadenas `REPETICION`** (la misma sesión clavada
N semanas): **no son ruido, son señal de otra cosa.** Cubren 75 entrenos de
fuerza, 6 de multisaltos y varias de rodaje. Muestran que en fuerza el entrenador
**no progresa semana a semana** sino **por bloques de semanas cambiando el
esquema de repeticiones**:

```
2024-11-04 … 2024-11-19   "3 x 8 (20) ~65% 1RM"   ×3 semanas
2024-11-28                "4 x 6 (12) ~75% 1RM"   ← cambia el esquema
2025-11-10 … 2025-12-09   "4 x 6 (12) ~75% 1RM"   ×5 semanas
2025-12-15 … 2026-03-28   "4 x 5 (10) ~80% 1RM"   ×14 semanas
```

Es decir: **en fuerza la unidad de progresión es el bloque de 3-14 semanas, no la
semana**; y progresa **intensidad relativa** (65 % → 75 % → 80 % 1RM) bajando
repeticiones (8 → 6 → 5). Cuando modelemos fuerza, esta es la mecánica a
implementar, y es **la contraria** a la de resistencia.

---

## 7. Qué implica esto para nuestro motor

Sin entrar en implementación, lo que este análisis obliga a revisar:

1. **El peldaño es de la coordenada, no de la sesión** (R1). La escalera ocupa un
   hueco fijo del microciclo y avanza semanalmente. Nuestro modelo de peldaños
   debería indexarse por `(disciplina, zona, hueco)` y no por sesión suelta.

2. **Hay DOS mecánicas de peldaño, no una** (R6). La de volumen (Z3-Z6) y la de
   densidad (Z6-Z8, trabajo constante y macro-descanso que se evapora). Hoy solo
   modelamos la primera; las sesiones neuromusculares generadas por volumen
   creciente **contradicen** lo que hace este entrenador.

3. **El paso por defecto debe ser +20 %, no «el siguiente peldaño del catálogo»**
   (R3). Y con dos variantes de igual rango: `+1 repetición` o `+2′ de intervalo`.

4. **La zona se fija al abrir el mesociclo y no se toca** (R2), con natación como
   caso absoluto (100 %). Cualquier generador que mueva la zona dentro de un
   mesociclo de nado está fuera de doctrina para este entrenador.

5. **La familia debe guardar el andamio, no N sesiones** (R4). Una escalera es
   una sesión con un bloque parametrizado. Esto encaja con `family_id` +
   propagación viva y con bloques reutilizables de primera clase; el importador
   debe producir eso, no 230 sesiones planas.

6. **El cierre del mesociclo es parte de la escalera** (R5): el último peldaño es
   consolidación, recorte o activación de carrera en el 82 % de los casos. El
   generador no debería dejar el mesociclo terminando en su pico.

7. **La dimensión de prescripción es una propiedad de la disciplina** (§5): bici
   siempre tiempo, nado casi siempre distancia, carrera mixta según sea pista o
   campo. El importador y el generador deben respetarlo.

---

## Anexo · Reproducibilidad

El análisis es determinista y se regenera desde los dos CSV originales (que
**no** están en el repositorio). Pasos: fusión y deduplicación por
`(fecha, tipo, título, descripción)` → normalización de texto → esqueleto con
números enmascarados → similitud token+bigrama → encadenado codicioso
(umbrales 0,72 / 0,58, hueco máximo 24 días) → extracción de features numéricas
(series, anidamientos, descansos, zonas incluyendo `PZx`, volumen con
multiplicadores) → etiquetado de palanca por transición → agregados.

Parámetros sensibles y su efecto: bajar el umbral de similitud a 0,65 fusiona
escaleras vecinas de la misma coordenada (más cobertura, menos precisión);
subirlo a 0,80 rompe las escaleras que consolidan (G06 se parte al llegar a
`1x20'`). El valor 0,72 se eligió porque conserva íntegras las escaleras que el
propio entrenador numera (`cuestas #1..#3`, `Criterium #1..#5`), que funcionan
como conjunto de validación.
