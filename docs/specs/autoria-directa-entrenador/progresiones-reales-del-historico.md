# Progresiones reales del histórico — catálogo navegable

> **Fuente única**: [`progresiones.md`](../importacion-historico-coach/progresiones.md)
> (884 líneas). Todo lo de abajo es texto literal de ese documento o análisis
> directo de él — cero sesiones inventadas. BD en solo-lectura: proyecto
> Supabase `nlxoxzvtykvjuzbwkubs`. Fecha: 2026-08-02.
>
> ⚠️ **§5 (propuesta de siembra) está OBSOLETA.** Se escribió contra una tabla
> `workout_week_steps` (eje "semana") que se creó y se **revirtió el mismo día**
> (commit `c91ff42`): el coach zanjó, mostrando su Excel original, que **no hay
> eje semana** — los 10 peldaños de cada celda (`workouts.variation_index`) YA
> SON la progresión, a volumen-en-zona constante, de la forma más troceada
> (arriba) a la más continua y dura (abajo). Lo que sigue vigente y es lo
> valioso de este informe: **§1-§4** — las secuencias literales del histórico,
> su mecánica, y el mapeo/cobertura por coordenada. Al sembrar, el destino son
> los `variation_index` de la celda, no una tabla de semanas.

## 0. Honestidad sobre las fuentes

El doc fuente detectó **48 grupos** (44 `ESCALERA` + 4 `ESCALERA_DEBIL`) pero
solo **reproduce el literal peldaño a peldaño de 20** (§2.1-2.3, `Gxx`); los
otros 28 solo aparecen como fila agregada en el índice de §5 (disciplina/
zona/objetivo/n/ventana), sin fechas ni texto — la fuente lo dice explícito
("los literales completos están disponibles regenerando el análisis; aquí el
índice", L452). §2 de este doc trae los 20 literales completos; la tabla de
§1 cubre los 48 marcando sin ambigüedad cuáles no tienen literal. Dos `G` más
se citan sin secuencia completa — **G26** (`8x3'→4x3'`, patrón de G18) y
**G32** (cambio de zona en el paso 4) — no se sitúan por falta de fecha/disciplina.

**Cruce con trabajo previo**: [`doctrina-escalera.md`](./doctrina-escalera.md)
ya combinó esta Fuente A con un muestreo de la Fuente B (catálogo real, 28
bloques). Reuso su hallazgo clave (§1: peldaño-**tier** = `variation_index`
vs. peldaño-**semana** = dosis real, el eje de `workout_week_steps`) y su
confianza-por-celda (§6) como contraste: la mía mide "¿esta escalera mapea a
una coordenada con contenido?"; la suya, "¿confío en la doctrina de la celda?".

## 1. Tabla maestra — 48 grupos, mapeo y confianza

Regla de confianza: **ALTA** = celda con contenido real (bloques y workouts
> 0) y zona única sin ambigüedad. **MEDIA** = celda casi vacía, o la escalera
mezcla dos zonas en la misma sesión. **BAJA** = la celda **no existe**, o la
cadena no es una escalera de zona única (mesociclo completo).

| Ref | Disc | Zona | Objetivo aparente | N | Ventana | Dim | Coordenada BD (confianza) |
|---|---|---|---|---|---|---|---|
| — | Bici | Z3 | tempo / umbral bajo | 3 | 21d | tiempo | — no existe la celda · **BAJA** |
| G02 | Bici | Z4 | umbral, pirámide | 3 | 14d | tiempo | ciclismo/Z4 · **MEDIA** (2 bloques, celda casi vacía) |
| — | Bici | Z4 | umbral | 10 | 70d | tiempo | ciclismo/Z4 · **MEDIA** |
| G04 | Bici | Z4 | umbral, densificación | 3 | 17d | tiempo | ciclismo/Z4 · **MEDIA** |
| — | Bici | Z4 | umbral | 3 | 10d | tiempo | ciclismo/Z4 · **MEDIA** |
| G06 | Bici | Z5 | VO2/supraumbral, "Criterium" | 5 | 28d | tiempo | ciclismo/Z5 · **ALTA** |
| G07 | Bici | Z5 | VO2/supraumbral, por % potencia | 5 | 28d | tiempo | ciclismo/Z5 · **ALTA** |
| — | Bici | Z5 | VO2/supraumbral | 5 | 39d | tiempo | ciclismo/Z5 · **ALTA** |
| G09 | Bici | Z6 | VO2max/VAM, neuromuscular subida | 3 | 14d | tiempo | ciclismo/Z6 · **ALTA** |
| — | Bici | Z6 | VO2max/VAM | 6 | 16d | tiempo | ciclismo/Z6 · **ALTA** |
| — | Bici | Z7 | anaeróbico láctico | 5 | 25d | tiempo | ciclismo/Z7 · **ALTA** |
| — | Bici | Z8 | neuromuscular (familia 5N.x, densidad) | 3 | 30d | tiempo | ciclismo/Z8 · **ALTA** |
| G13 | Carrera | Z1+Z2 | aeróbico alternado, "CacOS" | 5 | 28d | tiempo | carrera/Z1+Z2 · **MEDIA** (2 zonas BD en 1 sesión) |
| — | Carrera | Z1+Z2 | aeróbico entreumbrales | 4 | 23d | tiempo | carrera/Z1+Z2 · **MEDIA** |
| — | Carrera | Z1+Z2 | rodaje + progresivos | 5 | 28d | distancia | carrera/Z1+Z2 · **MEDIA** |
| — | Carrera | Z1+Z2 | rodaje + progresivos ("plantilla, no escalera" — fuente lo excluye) | 18 | 142d | tiempo | excluida de las 44 |
| — | Carrera | Z3 | tempo | 5 | 23d | tiempo | carrera/Z3 · **ALTA** |
| G17 | Carrera | Z3 | tempo, consolidación isovolumen | 6 | 39d | tiempo | carrera/Z3 · **ALTA** |
| G18 | Carrera | Z4 | umbral, dos ciclos con reinicio | 8 | 63d | tiempo | carrera/Z4 · **ALTA** |
| — | Carrera | Z4 | umbral | 3 | 14d | distancia | carrera/Z4 · **ALTA** |
| G20 | Carrera | Z4/Z5 | cuesta + llano, baja de zona | 5 | 25d | tiempo | carrera/Z4↔Z5 · **MEDIA** (cruza 2 zonas) |
| — | Carrera | Z5 | VO2/supraumbral | 4 | 16d | tiempo | carrera/Z5 · **ALTA** |
| G22 | Carrera | Z5/Z6 | bloque completo (mesociclo entero, no escalera simple) | 13 | 72d | distancia | sin coordenada única · **BAJA** |
| — | Carrera | Z5 | VO2/supraumbral | 3 | 10d | tiempo | carrera/Z5 · **ALTA** |
| — | Carrera | Z5 | VO2/supraumbral | 5 | 32d | distancia | carrera/Z5 · **ALTA** |
| — | Carrera | Z5 | VO2/supraumbral | 4 | 21d | distancia | carrera/Z5 · **ALTA** |
| — | Carrera | Z5 | VO2/supraumbral | 3 | 14d | tiempo | carrera/Z5 · **ALTA** |
| G27 | Carrera | Z6 | VO2max/VAM cuesta, "cuestas #1-3" | 3 | 14d | tiempo | carrera/Z6 · **ALTA** |
| — | Carrera | Z6 | VO2max/VAM (posible familia 4N.x, ver §2) | 3 | 13d | tiempo | carrera/Z6 · **ALTA** |
| G29 | Carrera | Z6 | VO2max/VAM cuesta + Z4 llano | 4 | 22d | tiempo | carrera/Z6 + Z4(sec.) · **MEDIA** |
| G30 | Carrera | Z4/Z6 | doble bloque | 6 | 40d | tiempo | carrera/Z4 + Z6(congelado) · **MEDIA** |
| G31 | Carrera | Z6 | VO2max/VAM cuesta | 3 | 12d | tiempo | carrera/Z6 · **ALTA** |
| — | Carrera | Z6 | VO2max/VAM | 4 | 21d | tiempo | carrera/Z6 · **ALTA** |
| G33 | Carrera | Z3→Z6 | progresivo dentro de la repetición | 3 | 15d | tiempo | carrera/Z6 (techo del progresivo) · **MEDIA** |
| — | Nado | Z1+Z2 | aeróbico + material | 8 | 47d | distancia | natacion/Z1+Z2 · **MEDIA** |
| — | Nado | Z1+Z2 | técnica + aeróbico | 4 | 21d | distancia | natacion/Z1+Z2 · **MEDIA** |
| — | Nado | Z1+Z2 | técnica | 3 | 29d | distancia | natacion/Z1+Z2 · **MEDIA** |
| — | Nado | Z1+Z2 | aeróbico variado | 5 | 29d | distancia | natacion/Z1+Z2 · **MEDIA** |
| G36 | Nado | Z3 | tempo, reparto corto→largo | 3 | 14d | distancia | natacion/Z3 · **ALTA** |
| — | Nado | Z3 | tempo + técnica | 4 | 20d | distancia | natacion/Z3 · **ALTA** |
| — | Nado | Z3 | aeróbico-tempo | 6 | 63d | distancia | natacion/Z3 · **ALTA** |
| G38 | Nado | Z4 | umbral, aguas abiertas (dist→tiempo) | 6 | 33d | dist→tiempo | — no existe la celda · **BAJA** |
| — | Nado | Z4 | umbral | 3 | 14d | distancia | — no existe la celda · **BAJA** |
| — | Nado | Z4 | umbral | 3 | 14d | distancia | — no existe la celda · **BAJA** |
| — | Nado | Z4 | umbral | 3 | 11d | distancia | — no existe la celda · **BAJA** |
| G42 | Nado | Z6 | VO2max | 5 | 26d | distancia | natacion/Z6 · **ALTA** |
| G43 | Nado | Z6 | VO2max | 3 | 14d | distancia | natacion/Z6 · **ALTA** |
| G44 | Nado | Z4+Z8 | velocidad + umbral | 3 | 16d | distancia | Z8 **ALTA** + Z4 no existe (**BAJA**) |

**Confianza sobre las 48 filas**: ALTA 26 (54%) · MEDIA 15 (31%) · BAJA 6
(13%: ciclismo/Z3 + 4× nado/Z4, celdas inexistentes, + G22 mesociclo) · 1
excluida por la fuente. `doctrina-escalera.md` califica bici Z4 como BAJA en
su escala combinada (Fuente A+B); aquí es MEDIA en sentido más estrecho
(mapeo disciplina×zona inequívoco) — ambas coinciden en que es la celda con
mayor brecha entre material real (4 escaleras) y contenido ya sembrado (2
bloques, un solo nivel).

## 2. Secuencias literales completas (las 20 escaleras con detalle en la fuente)

Formato: fecha (`+Nd` = días desde el paso anterior) — texto literal — `[volumen]`
solo cuando la fuente lo da explícito (no recalculo yo: el propio doc avisa de
que su extractor de volumen es aproximado, línea 87-94).

### Bici
#### G02 · Bici · Z4 — pirámide (→ ciclismo/Z4 · MEDIA) — 3 peldaños, 2024-09-25→2024-10-09 (14d)
1. 09-25 — `3X(4'-3'-2' Z4 /2' suave)` [1620 s]
2. 10-02 +7d — `3X(4'-4'-1' Z4 /2' suave)` [1620 s]
3. 10-09 +7d — `3X(5'-5'-1' Z4 /2' suave)` [1980 s]

*Palanca*: escalón central sube 3'→4'→5', el último se acorta 2'→1' (1→2 isovolumen, 2→3 +22%, cifra dada por la fuente). No toca series/zona/descanso. *Freno R5*: no — termina en el mayor volumen.
#### G04 · Bici · Z4 — densificación (→ ciclismo/Z4 · MEDIA) — 3 peldaños, 2025-02-20→2025-03-09 (17d)
1. 02-20 — `12x2'Z4/2'` [1440 s]
2. 02-26 +6d — `2x 5x2'Z4/2'` [1200 s]
3. 03-09 +11d — `4x4'Z4/2'` [960 s]

*Palanca*: baja volumen (-33% extremo a extremo) mientras alarga el intervalo (2'→4') con descanso fijo en 2': trabajo:descanso pasa de 1:1 a 2:1. Ocurre en pretemporada tardía. *Freno R5*: la escalera entera es un recorte progresivo.
#### G06 · Bici · Z5 — "Criterium" (→ ciclismo/Z5 · ALTA) — 5 peldaños, 2024-08-03→2024-08-31 (28d)
1. 08-03 — `50' Z1 4x1' Z5 /2' 3x8' race pace` [1680 s]
2. 08-10 +7d — `... 3x10' race pace` [2040 s]
3. 08-17 +7d — `... 3x12' race pace` [2400 s]
4. 08-24 +7d — `... 1x20' race pace 1x10' race pace` [2040 s]
5. 08-31 +7d — `... 1x20' race pace` [1440 s]

*Palanca*: 3 pasos de +2'/semana (reps fijas=3), luego consolidación a continuo con -40% de volumen. Calentamiento `50' Z1 4x1' Z5/2'` idéntico en los 5; el coach numera Criterium #1-#5. *Freno R5*: sí, fuerte — afinamiento hacia el formato de carrera.
#### G07 · Bici · Z5 — por % potencia (→ ciclismo/Z5 · ALTA) — 5 peldaños, 2024-09-15→2024-10-13 (28d)
1. 09-15 — `50' Z1 4x1' Z5 /2' 3x11' @85% /8' suaves` [2220 s]
2. 09-22 +7d — `... 3x13' @85% /8' suaves` [2580 s]
3. 09-29 +7d — `... 3x15' @85% /8' suaves` [2940 s]
4. 10-06 +7d — `... 2x20' @85% /8' suaves` [2640 s]
5. 10-13 +7d — `4x1' Z5 /2' 3x15' @83% /8' suaves` [2940 s]

*Palanca*: mismo patrón que G06 (+2'/semana, consolidación 3x15'→2x20'), pero con %potencia; el paso 5 baja intensidad 85%→83% igualando volumen y pierde el calentamiento largo. Descanso 8' constante en los 5. *Freno R5*: sí, por intensidad más que por volumen.
#### G09 · Bici · Z6 — neuromuscular en subida (→ ciclismo/Z6 · ALTA) — 3 peldaños, 2025-07-29→2025-08-12 (14d)
1. 07-29 — `3x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6 r'=4') *en subida`
2. 08-05 +7d — `3x(2x60"PZ6/20" + 4x20"PZ6 r'=5') *en subida`
3. 08-12 +7d — `3x(3x60"PZ6/20" + 3x20"PZ6 r'=5') *en subida`

*Palanca*: el intervalo largo (60") gana reps 1→2→3 dentro de cada serie, el corto (20") las pierde 4→3; macro-descanso 4'→5'. Mecánica de **densidad (R6)**, no de volumen — sin cifra de volumen dada por la fuente. *Freno R5*: no aplica en sentido clásico.

### Carrera
#### G13 · Carrera · Z1+Z2 — alternancia "CacOS" (→ carrera/Z1+Z2 · MEDIA) — 5 peldaños, 2024-08-04→2024-09-01 (28d)
1. 08-04 — `3x 10'Z1 10' Z2 2' andando` [1800 s]
2. 08-11 +7d — `4x 8'Z1 8' Z2 2' andando` [1920 s]
3. 08-18 +7d — `4x 9'Z1 9' Z2 2' andando` [2160 s]
4. 08-25 +7d — `4x 10'Z1 10' Z2 2' andando` [2400 s]
5. 09-01 +7d — `2x 15'Z1 15' Z2 2' andando` [1800 s] ← descarga + consolidación (anotado así en la fuente)

*Palanca*: sube el bloque 8'→9'→10' (+1'/semana), series/descanso fijos; el último paso consolida (2x15') volviendo al volumen del paso 1. *Freno R5*: sí, explícito en la fuente.
#### G17 · Carrera · Z3 — tempo, consolidación isovolumen (→ carrera/Z3 · ALTA) — 6 peldaños, 2025-03-26→2025-05-04 (39d)
1. 03-26 — `20' Z1 10x2'Z3/1' suave 10'Z1`
2. 04-01 +6d — `20' Z1 12x2'Z3/1' suave 10'Z1`
3. 04-11 +10d — `20' Z1 4x3'Z3/1' suave 6x2'Z3/1' suave 10'Z1`
4. 04-15 +4d — `20' Z1 4x4'Z3/1' suave 4x2'Z3/1' suave 10'Z1`
5. 04-23 +8d — `20' Z1 5x4'Z3/1' suave 10'Z1`
6. 05-04 +11d — `20' Z1 2x7' Z3/1' suave 1x7' Z5 10' Z1`

*Palanca*: volumen clavado en 1200-1440 s (rango dado por la fuente) durante 5 peldaños; funde repeticiones cortas en intervalos largos (2'→3'+2'→4'+2'→4'puro→7'). El último paso introduce Z5 (transición al siguiente bloque). *Freno R5*: sí — tipo consolidación, sin subir volumen.
#### G18 · Carrera · Z4 — umbral, dos ciclos con reinicio (→ carrera/Z4 · ALTA) — 8 peldaños, 2024-08-01→2024-10-03 (63d)
1. 08-01 — `8x2' Z4 /1'`
2. 08-15 +14d — `4x6' Z4 /2'`
3. 08-21 +6d — `3x8' Z4 /2'`
4. 08-29 +8d — `3x10' Z4 /2'`
5. 09-05 +7d — `4x2' Z4 /1'` ← reinicio
6. 09-14 +9d — `5x4' Z4 /1'`
7. 09-21 +7d — `6x4' Z4 /1'`
8. 10-03 +12d — `6x5' Z4 /1' suave`

*Palanca*: ciclo 1, volumen 960→1440→1440→1800 s (cifras dadas por la fuente) alargando intervalo y bajando reps; reinicio a dosis baja; ciclo 2 sube reps (4→5→6) antes de alargar. Los dos ciclos **terminan en el mismo volumen (1800 s)**: el 1º con 2' de descanso, el 2º con 1' — progresión de densidad entre mesociclos, no de volumen. *Freno R5*: sí — el paso 8 cierra "suave" pese a igualar el pico.
#### G20 · Carrera · Z4/Z5 — cuesta + llano, baja de zona (→ carrera/Z4↔Z5 · MEDIA) — 5 peldaños, 2026-02-15→2026-03-12 (25d)
1. 02-15 — `20'Z1 10x40" en subida. rec bajada suave ---- 2x5'Z5/2' suave ---- 8'Z1`
2. 02-22 +7d — `... 2x6'Z5/2' suave ...`
3. 03-01 +7d — `20'Z1 6x60" en subida ... 10'Z4 ... 8'Z1`
4. 03-06 +5d — `... 3x6'Z4 ...`
5. 03-12 +6d — `... 4x5'Z4 ...`

*Palanca*: el bloque de cuestas cambia una vez (10x40"→6x60") y se congela; el bloque principal **baja de zona (Z5→Z4)** y a cambio alarga/multiplica: 600→720→600→1080→1200 s (los 5 valores los da la fuente). Regla "para subir volumen, baja una zona". *Freno R5*: no hay recorte de volumen (pico al final), pero sí un frenazo de intensidad Z5→Z4.
#### G22 · Carrera · Z5/Z6 — bloque completo, mesociclo (sin coordenada única · BAJA) — 13 pasos, 2025-01-08→2025-03-21 (72d)
1. 01-08 — `20'Z1 4x40" prog -- 6x800/1' Z6 5'Z1 6x30"Z8/30"andando -- 5'Z1` [4800 m]
4. 02-02 +25d(acum. desde p1) — `... 2x2000/2' Z5 5'Z1 6x400/1' Z6 -- 5'Z1` [6400 m] ← pico
9. 03-06 — `... 7x600/1' Z5 -- 5'Z1`
13. 03-21 — `15'Z1 4x40" prog -- 5'Z1` ← solo calentamiento (activación pre-carrera)
*(pasos 2-3, 5-8, 10-12 resumidos — ver texto completo en la fuente, líneas 244-258).*

*Palanca*: envoltorio invariante 72 días (`Z1+4x40"prog…5'Z1`); la casilla central migra de Z6 fraccionado corto (800m) a Z5 largo (2000m) hasta el pico del 2-feb, luego oscila. *Freno R5*: el caso de libro — el paso 13 es solo el calentamiento.
#### G27 · Carrera · Z6 — VO2max cuesta, "cuestas #1-3" (→ carrera/Z6 · ALTA) — 3 peldaños, 2024-07-30→2024-08-13 (14d)
1. 07-30 — `2x(4x1'Z6 en cuesta / R:Bajada suave)` [480 s]
2. 08-06 +7d — `2x(5x1'Z6 en cuesta / R:Bajada suave)` [600 s]
3. 08-13 +7d — `2x(6x1'Z6 en cuesta / R:Bajada suave)` [720 s]

*Palanca*: +1 repetición/semana, resto **idéntico carácter a carácter**. Volumen +25%, +20% (cifras de la fuente). *Freno R5*: no — termina en el pico; el coach titula "cuestas #1/#2/#3".
#### G29 · Carrera · Z6 — cuesta + Z4 llano (→ carrera/Z6 + Z4 sec. · MEDIA) — 4 peldaños, 2025-05-28→2025-06-19 (22d)
1. 05-28 — `20'Z1 --- 2x 5x1' Z6 en cuesta 5' suaves --- 5' Z4 en llano 5' Z1`
2. 06-05 +8d — `16'Z1 --- 2x 7x40" Z6 en cuesta 5' suaves --- 6' Z4 en llano 5' Z1`
3. 06-12 +7d — `16'Z1 --- 2x 8x40" Z6 en cuesta 5' suaves --- 8' Z4 en llano 5' Z1`
4. 06-19 +7d — `16'Z1 --- 2x 10x40" Z6 en cuesta 5' suaves --- 5' Z1`

*Palanca*: acorta el intervalo (1'→40") para poder subir reps (5→7→8→10); el bloque Z4 secundario crece 5'→6'→8' y **desaparece en el último paso**. *Freno R5*: parcial — el bloque cuesta no frena, el Z4 sí se recorta a cero (afinamiento local).
#### G30 · Carrera · Z4/Z6 — doble bloque (→ carrera/Z4 + Z6 congelado · MEDIA) — 6 peldaños, 2025-10-29→2025-12-08 (40d)
1. 10-29 — `2x(2'Z4-1'Z1-1'Z4-1'Z1-1'Z4-1'Z1) 4x(30"Z6-1'30 Z1)`
2. 11-05 +7d — `4x(2'Z4-1'facil) 4x(1'Z4-1'facil) 4x(30"Z6-1'30 Z1)`
3. 11-12 +7d — `3x(3'+2'+1'Z4/1'facil) 6x(20"Z6-1'Z1)`
4. 11-19 +7d — `4x(3'Z4/1'facil) 4x(2'Z4/1'facil) 6x(20"Z6-1'Z1)`
5. 11-26 +7d — `2x 4x(3'Z4/1'facil) + 3' 6x(20"Z6-1'Z1)`
6. 12-08 +12d — `8x(3'Z4/1'facil) 6x(20"Z6-1'Z1)`

*Palanca*: convergencia hacia el set limpio — intervalo mínimo 1'→2'→3', reps del intervalo largo 2→4→8. Volumen 1320→1920 s (extremos dados por la fuente). El bloque Z6 de cola se congela en `6x(20"Z6-1'Z1)` desde el paso 3. *Freno R5*: no explícito — termina en el mayor volumen (8x3').
#### G31 · Carrera · Z6 — VO2max cuesta (→ carrera/Z6 · ALTA) — 3 peldaños, 2025-11-23→2025-12-05 (12d)
1. 11-23 — `rodaje en terreno roto 2x(6x30" Z6 en subida, r:bajada)`
2. 11-30 +7d — `... 2x(7x30" Z6 en subida, r:bajada)`
3. 12-05 +5d — `... 2x(8x30" Z6 en subida, r:bajada)`

*Palanca*: idéntica a G27 (+1 rep/semana, resto verbatim), 16 meses después — la firma se repite entre temporadas. Sin cifra de volumen dada aquí. *Freno R5*: no, termina en pico.
#### G33 · Carrera · Z3→Z6 — progresivo dentro de la repetición (→ carrera/Z6, techo · MEDIA) — 3 peldaños, 2026-04-25→2026-05-10 (15d)
1. 04-25 — `20'Z1 4x20" PROGR 2x 8' PROG Z3-Z6`
2. 05-02 +7d — `20'Z1 4x20" PROGR 2x 10' PROG Z3-Z6`
3. 05-10 +8d — `20'Z1 4x20" PROGR 2x 12' PROG Z3-Z6`

*Palanca*: +2' de intervalo/semana, reps fijas (2), calentamiento verbatim. Caso puro de R3 en variante "intervalo". Sin cifra de volumen total dada. *Freno R5*: no, termina en pico (serie corta).

### Nado
#### G36 · Nado · Z3 — tempo, reparto corto→largo (→ natacion/Z3 · ALTA) — 3 peldaños, 2024-07-30→2024-08-13 (14d)
1. 07-30 — `12x50/10" 1Z1 1ESP 12x100/10" 1Z1 1Z2 8x200/10" BR PA 1Z1 1 50Z1-100PROGZ3-50Z1 200Z1` [3400 m]
2. 08-06 +7d — `10x50/10" ... 10x100/10" ... 10x200/10" BR PA 1Z1 1 ...` [3500 m]
3. 08-13 +7d — `10x50/10" ... 10x100/10" ... 12x200/10" BR PA 1Z1 1Z2 1 ...` [3900 m]

*Palanca*: traslada volumen de series cortas (50/100m: 12→10 reps) a la serie larga (200m: 8→10→12 reps). Volumen total +3%, +11% (cifras de la fuente) — progresión de especificidad, no de carga. *Freno R5*: no explícito.
#### G38 · Nado · Z4 — umbral, aguas abiertas (→ celda no existe · BAJA) — 6 peldaños, 2024-07-31→2024-09-02 (33d)
1. 07-31 — `3x8' 1ºZ1 2ºPROG Z2 3º10CL Z1-10CL PROG 2x4x25 salidas. 2x300 Z4/30" 8'Z1`
2. 08-05 +5d — `... 2x400 Z4/30" 8'Z1`
3. 08-12 +7d — `... 6x25 salidas. 600Z4/30" 4x50 salidas. 4x200 Z4/50" 1Z4-1Z5 8'Z1`
4. 08-19 +7d — `... 6x25 salidas. 600Z4/30" 6x50 salidas. 600Z4/30" 8'Z1`
5. 08-26 +7d — `-20'Z1 -6'10CLZ1-10CLPROG 6x30" salidas. 3x6 Z4/1' 6'Z1`
6. 09-02 +7d — `-20'Z1 -6'10CLZ1-10CLPROG 6x30" salidas. 3x4' Z4/1' 6'Z1`

*Palanca*: progresión de volumen específico (2x300→2x400→600+4x200→600+600) y más densidad de salidas (4x25→6x25, 4x50→6x50). Los 2 últimos pasos **cambian la dimensión de distancia a tiempo** (3x6'→3x4') — señal de paso a mar abierto. *Freno R5*: sí — el último paso (3x4') es menor que el anterior (3x6').
#### G42 · Nado · Z6 (→ natacion/Z6 · ALTA) — 5 peldaños, 2024-09-14→2024-10-10 (26d)
1. 09-14 — `2x400/10"AL tubo 8x100/15"... ·2x4x50/15"Z6· ·400Z4· 100Z1 200AL ESP/Z1 4x50PN 100Z1`
2. 09-20 +6d — `4x200/10"AL tubo ... ·2x6x50/15"Z6· ·400Z4· ...`
3. 09-27 +7d — `(idéntico) ·2x4x50/15"Z6· ·500Z4· 100Z1`
4. 10-04 +7d — `(idéntico) ·2x4x50/15"Z6· ·500Z4· 100Z1`
5. 10-10 +6d — `(idéntico) ·2x4x50/15"Z6· ·900Z3· 100Z1`

*Palanca*: calentamiento técnico (~30 palabras) literal en las 5 semanas; solo cambian 2 casillas (serie Z6 4x50→6x50→4x50; continuo umbral 400→500→900). El último paso **cambia calidad por volumen aeróbico** (900m Z3 en vez de 500m Z4). Sin cifra de volumen total dada. *Freno R5*: sí, transición explícita.
#### G43 · Nado · Z6 (→ natacion/Z6 · ALTA) — 3 peldaños, 2025-08-01→2025-08-15 (14d)
1. 08-01 — `6x100/10"1.Z1... 6x50/10"prog1-3 ---- 3x 3x100/30"Z6 100.50ESP50Z1 100.PN Z1` [1800 m]
2. 08-08 +7d — `... 3x 4x100/30"Z6 ...` [2100 m]
3. 08-15 +7d — `8x100/10".. 8x50/10"prog1-4 ---- 3x200/120"Z6 ... 6x100/60"Z6 ...` [2400 m]

*Palanca*: +1 repetición en el paso 2 (3x100→4x100); el paso 3 consolida (100→200 continuo) y amplía el calentamiento (6x100→8x100). Volumen +17%, +14% (cifras de la fuente). *Freno R5*: tipo consolidación — el volumen sigue subiendo pero la estructura se funde en continuo.
#### G44 · Nado · Z4+Z8 — velocidad + umbral (→ Z8 ALTA + Z4 no existe/BAJA) — 3 peldaños, 2025-12-23→2026-01-08 (16d)
1. 12-23 — `4x150/10".. 800/20"AL PA Z1 2x200 5CLPROG-5CLZ1 4x50PROG1-4 ·3x5x100/15"Z4 4x25/30"Z8 200/20"...·`
2. 12-30 +7d — `(idéntico) ·3x6x100/15"Z4 6x25/30"Z8 200/20"...·`
3. 01-08 +9d — `(idéntico) ·3x[200/15"Z4→4x150/15"Z4→6x100/15"Z4] 6x25/30"Z8 200/20"...·`

*Palanca*: doble palanca — el bloque Z4 gana reps (5x100→6x100) y el Z8 también (4x25→6x25); en el paso 3 el bloque Z4 se reestructura en escalera descendente (200→150→100) manteniendo el Z8 en 6x25. Los ~35 primeros metros de texto son idénticos en los 3. *Freno R5*: reestructuración de forma, no recorte de volumen.

## 3. Cobertura disciplina × zona

Bloques/workouts = contenido real hoy en `workout_blocks`/`workouts` (consulta
SQL, 2026-08-02). Escaleras = nº de grupos de §1 en esa celda (Z1+Z2 combinados,
como agrupa la fuente).

| Disc | Zona | Bloques BD | Workouts BD | Escaleras histórico | ¿Progresión real usable? |
|---|---|---|---|---|---|
| Nado | Z1+Z2 | 30 | 30 | 4 | Parcial — existe, pero doctrina deriva a sesión computada (§4) |
| Nado | Z3 | 10 | 20 | 3 | **Sí** |
| Nado | Z4 | **0** | **0** | 4 | **No** — la celda no existe pese a 4 escaleras reales |
| Nado | Z5 | 30 | 40 | 0 | No — sin histórico que copiar |
| Nado | Z6 | 40 | 330 | 2 | **Sí** |
| Nado | Z7 | 20 | 200 | 0 | No |
| Nado | Z8 | 12 | 78 | 1 | **Sí** |
| Bici | Z1+Z2 | 30 | 30 | 0 | No |
| Bici | Z3 | **0** | **0** | 1 | **No** — la celda no existe pese a 1 escalera real |
| Bici | Z4 | 2 | 20 | 4 | **Sí — mayor oportunidad** (celda casi vacía + 4 escaleras reales) |
| Bici | Z5 | 11 | 100 | 3 | **Sí** |
| Bici | Z6 | 30 | 300 | 2 | **Sí** |
| Bici | Z7 | 20 | 180 | 1 | **Sí** |
| Bici | Z8 | 20 | 200 | 1 | **Sí** (mecánica densidad, familia 5N.x) |
| Carrera | Z1+Z2 | 30 | 30 | 4 | Parcial — igual que nado Z1/Z2 |
| Carrera | Z3 | 20 | 56 | 2 | **Sí** |
| Carrera | Z4 | 30 | 300 | 3 | **Sí** |
| Carrera | Z5 | 20 | 200 | 6 | **Sí** — mejor cobertura relativa |
| Carrera | Z6 | 20 | 200 | 7 | **Sí** — mejor cobertura absoluta (incl. familia 4N.x) |
| Carrera | Z7 | 20 | 199 | 0 | No |
| Carrera | Z8 | 16 | 159 | 0 | No |

**12 de 21 celdas** (Z1/Z2 unido) tienen progresión real aprovechable hoy; 7
no tienen nada que copiar; 2 son parciales. Las más urgentes, en sentidos
opuestos: **bici Z4** (mucho material real, catálogo casi vacío) y **nado Z4**
(mucho material real, la celda **ni existe** — hay que abrirla primero).

`objectives` (5 códigos: mantenimiento / desarrollo_activar / _habilidad /
_progresion / _generico) es un eje **distinto** de la zona, no codifica
"umbral"/"VO2max". Solo 4 celdas tienen abierto `desarrollo_progresion`
(el nombre más afín a estas 44 escaleras): natación Z1/Z6, ciclismo Z2,
carrera Z2. Para el resto no hace falta forzar ese `objective_id` —
`workout_week_steps` no tiene columna de objetivo propia, hereda la del
bloque de su `workout_id`.

## 4. Propuesta de siembra a `workout_week_steps` (sin ejecutar)

Esquema real en BD (ya existe, 0 filas): `id, workout_id→workouts.id (FK
CASCADE), week_in_meso smallint CHECK 1..3, description text NOT NULL no-vacío,
structure jsonb opcional, UNIQUE(workout_id, week_in_meso)`. El comentario de
la propia tabla ya lo dice: es contenido a generar/guardar porque
`progression_rules` no sirve (410/411 bloques en NULL).

**Por qué encaja exactamente con este histórico**: `doctrina-escalera.md` §1
ya distinguió dos ejes de peldaño — **tier** (`variation_index`, misma dosis
menos fragmentación) y **semana** (dosis real, ×1,20 mediana por calendario).
`workout_week_steps` ES el eje semana. Las 44 escaleras de este documento no
son una fuente análoga: son literalmente esa serie temporal.

**Receta propuesta**: (1) el "peldaño final" (`workout_id`) debe ser el paso
de **mayor dosis**, no el último cronológico — el 82% de las escaleras (R5)
frenan *después* del pico, y ese frenazo es cierre de mesociclo, no "la
versión definitiva". (2) Los 1-3 pasos **inmediatamente anteriores** al pico
rellenan `week_in_meso` 1..3 (el más antiguo en 1, el más próximo en 3). (3)
Los pasos **posteriores** al pico no entran aquí: son cabecera de la
siguiente escalera (G18: el "reinicio" del paso 5 abre el ciclo 2, no
continúa el 1).

**El desajuste de nº de pasos** (distribución real: 20 escaleras de 3
peldaños/moda, 6 de 4, 9 de 5, 4 de 6, 5 de ≥8, contra un tope duro de 3
semanas previas), y cómo resolverlo:
- **3 peldaños** (moda): encaje casi perfecto, solo 2 pasos previos → usar
  `week_in_meso` 1 y 2; no rellenar el 3 con nada inventado.
- **4 peldaños**: encaje **exacto** — 3 pasos previos llenan las 3 semanas.
- **5-6 peldaños**: sobran pasos. **Tomar los 3 últimos antes del pico**, no
  promediar — R1 dice cadencia semanal constante (mediana 7,0d exactos), así
  que los 3 últimos SON "las 3 semanas antes de la versión final". Los más
  antiguos no se descartan del catálogo: nutren el nivel/peldaño-tier
  inferior de la misma familia, no esta tabla.
- **≥8 peldaños** (5/44, p.ej. G18 con 8, G22 con 13): normalmente son **dos
  mesociclos encadenados** por el propio detector (G18 lo dice: "dos ciclos"
  con reinicio a mitad). Recomendación: partirlos en **dos filas de siembra
  independientes**, no forzar 8 pasos en 3 huecos.

**Caso especial R6 (densidad, Z6-Z8)**: en 5N.x/4N.x y G09, lo que cambia
semana a semana no es la dosis sino el macro-descanso/fragmentación con el
trabajo total **clavado**. `description` es texto libre, la tabla lo admite
sin cambio de esquema — pero si el motor consumidor asume "semana 3 > semana 1
en volumen" como invariante, estas ~9-11 filas (Bici Z6/Z8 + parte de Carrera
Z6) lo van a romper. Declarar la excepción, no forzar el patrón de volumen.

**Z1/Z2 y gran parte de Z3, fuera de esta tabla por decisión ya tomada**:
`doctrina-escalera.md` §2.9 resolvió que van por "sesión computada" (duración
del presupuesto semanal), no por catálogo de peldaños — 0 bloques con
escalera completa en Fuente B. Las 8 escaleras aeróbicas reales de este
documento no deberían sembrar `workout_week_steps`; sirven para calibrar el
generador de sesión computada (p.ej. el +1'/semana de G13).

**Dos ejemplos**: *G27 (ALTA, simple)* — pico=paso 3 (`2x6x1'`);
`week_in_meso`=1→paso1 (`2x4x1'`), =2→paso2 (`2x5x1'`); `workout_id`=el
peldaño "2x6x1' Z6 cuesta" en carrera/Z6 (a localizar/crear). 3 filas, 0
inventadas. *G18 (ALTA, complejo)* — dos filas de siembra (dos ciclos):
ciclo 1 pico=paso4 (`3x10'`), previas=pasos 2-3; ciclo 2 el paso 8 va marcado
"suave" (frenazo disfrazado) — mejor pico=paso 7 (`6x4'`), previas=pasos 5-6.

**Recomendación final**: "los 3 últimos pasos antes del pico" como regla por
defecto en escaleras de 5+ peldaños; partir en mesociclos independientes solo
cuando el histórico marca un reinicio explícito. Empezar por las 26 escaleras
ALTA, priorizando **bici Z4** (celda casi vacía + 4 escaleras sin usar) sobre
celdas ya pobladas (carrera Z4/Z5/Z6). Para nado Z4 y bici Z3 (celda
inexistente), sembrar requiere abrir antes la fila en `workout_blocks` —
fuera del alcance de esta propuesta, que no ejecuta nada.
