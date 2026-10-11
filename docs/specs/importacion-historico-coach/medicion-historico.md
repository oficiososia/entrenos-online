# Medición del histórico real (2024-07-01 → 2026-07-01) — volumen, mixtos, dureza y celdas planas

> **Qué es este documento.** Construye ENCIMA de [`progresiones.md`](./progresiones.md) (que detectó 44 escaleras con una heurística de texto — R1-R6 — sin poder medir cada peldaño). Aquí SÍ se mide: cada prescripción pasa por el parser y el medidor de dureza reales del repo (`parseWorkoutDescription`, `measureHardness`), y las escaleras se redetectan con el MISMO método (§1 de ese documento) sobre las filas crudas para poder medirlas peldaño a peldaño.

> **PRIVACIDAD.** Del CSV de TrainingPeaks solo se leyeron `Title`, `WorkoutType`, `WorkoutDescription`, `PlannedDuration`, `PlannedDistanceInMeters`, `WorkoutDay`. Ninguna métrica de ejecución ni de salud (pulso, potencia, TSS, RPE, sensaciones, comentarios) se leyó ni aparece aquí. Los CSV de origen no están en el repositorio.

> **Reproducibilidad**: `npx tsx scripts/analisis-historico-tp.ts (archivo 2026-10-11-scripts-versionados) [csv1] [csv2]` regenera este informe. No necesita base de datos — la pregunta 4 usa un snapshot embebido en el script (fecha y SQL de refresco en su comentario).

---

## 0. Cobertura del parser y redetección de escaleras

Prescripciones estructuradas (Swim/Bike/Run, descripción no vacía, deduplicadas): **602**.

| Estado del parser | n | % |
|---|---|---|
| `parsed` (limpio) | 84 | 14.0% |
| `partial` (degradado, con nota) | 497 | 82.6% |
| `unparsed` (no reconoce ningún paso) | 21 | 3.5% |

Por disciplina:

| Disciplina | parsed | partial | unparsed | n |
|---|---|---|---|---|
| carrera | 13.2% | 86.8% | 0.0% | 228 |
| ciclismo | 30.6% | 67.3% | 2.0% | 147 |
| natacion | 4.0% | 88.1% | 7.9% | 227 |

**El gotcha silencioso** (el que no se ve en `status`): de las 494 filas que el parser da por buenas (`parsed`/`partial`) pero que `measureHardness` NO puede medir (82.1% del total), el patrón dominante es:

| Patrón (no excluyente) | n sobre las 494 silenciosas |
|---|---|
| múltiples bloques sin separador '+' (calentamiento/serie/vuelta a la calma pegados solo con espacios) | 218 (44.1%) |
| ninguna zona Z1-8 en el texto | 164 (33.2%) |
| modificador libre de ciclismo (cuesta/de pie/al%) | 33 (6.7%) |
| texto libre (técnica/calentamiento/vuelta a la calma) | 6 (1.2%) |
| alternativa ' o ' | 1 (0.2%) |
| sin categoría reconocida | 92 (18.6%) |

**Fallos declarados** (`partial`/`unparsed`, 518 filas, 86.0% del total):

| Patrón (no excluyente) | n sobre los 518 fallos |
|---|---|
| múltiples bloques sin separador '+' (calentamiento/serie/vuelta a la calma pegados solo con espacios) | 231 (44.6%) |
| ninguna zona Z1-8 en el texto | 157 (30.3%) |
| texto libre (técnica/calentamiento/vuelta a la calma) | 27 (5.2%) |
| modificador libre de ciclismo (cuesta/de pie/al%) | 17 (3.3%) |
| alternativa ' o ' | 1 (0.2%) |
| sin categoría reconocida | 112 (21.6%) |

**Medibles por `measureHardness` (lo que de verdad alimenta las preguntas 1-3): 87/602 (14.5%)**.

**Redetección de escaleras** (mismo método de progresiones.md §1, sobre las mismas filas — 1099 únicas tras deduplicar, contra las 1.099 de aquel análisis: la pequeña diferencia es esperable, dos reimplementaciones independientes de una heurística de similitud de texto no coinciden dígito a dígito). Cadenas ≥3 sesiones: **65** (28 con variación real ["escalera"], 37 con la misma sesión repetida ["repetición"]), cubriendo **288** sesiones. Mecánica dominante de las escaleras (`classifyProgressionMechanic`): **plana**=2 · **mixta**=1.

---

## 1. ¿Cuándo sube el volumen y cuándo no?

Sobre **8 transiciones** consecutivas dentro de escaleras redetectadas (ambos peldaños medibles), **0** cambian de dimensión a mitad de camino (de distancia a tiempo o viceversa — no comparables numéricamente, excluidas) y quedan **8 transiciones comparables**. La zona se mantiene en 100.0% de ellas (n=8) — coherente con la R2 de progresiones.md.

| | n | % |
|---|---|---|
| Sube volumen en zona | 5 | 62.5% |
| Mantiene (±5%, isovolumen) | 1 | 12.5% |
| Baja (descarga/afinamiento) | 2 | 25.0% |

### Desglose por zona × disciplina

| Disciplina | Zona | n | % sube | % mantiene | % baja |
|---|---|---|---|---|---|
| ciclismo | Z4 | 4 ⚠ muestra pobre | 50.0% | 0.0% | 50.0% |
| ciclismo | Z5 | 4 ⚠ muestra pobre | 75.0% | 25.0% | 0.0% |

**Aviso de cobertura**: con 8 transiciones medibles la muestra queda concentrada en ciclismo — carrera y natación quedan casi sin transiciones medibles dentro de escalera (§0: ahí es donde más pesa el problema de "múltiples bloques sin separador"). Para el reparto por zona con más cobertura (aunque sin cruzar por disciplina), la referencia sigue siendo progresiones.md §3.3 (166 transiciones, extractor de texto):

| Zona | Sube volumen | Isovolumen | Baja volumen | n |
|---|---|---|---|---|
| Z3 | 29% | 36% | 31% | 16 |
| Z4 | 43% | 11% | 46% | 36 |
| Z5 | 47% | 23% | 30% | 30 |
| Z6 | 58% | 18% | 24% | 38 |
| Z7 | 25% | 75% | 0% | 5 |
| Z8 | 43% | 43% | 14% | 7 |

### Cuando sube, ¿por dónde? (mecanismo)

| Mecanismo | n sobre 5 subidas | % |
|---|---|---|
| intervalo | 5 | 100.0% |

Ninguna subida medida usa el mecanismo "repeticiones" en esta muestra. Ejemplo real de subida (mecanismo "intervalo"):

- `3x10' Z4` (2024-12-27) → `3x12' Z4` (2025-01-03) — ciclismo/Z4, +20%

Con n=5 no se puede declarar que un mecanismo domine sobre el otro. progresiones.md §3.3 (n mayor, extractor de texto) encontró los dos casi a la par: **+1 repetición** manteniendo el intervalo en 14 subidas y **+2′ de intervalo** manteniendo las repeticiones en 12, sobre 34 y 24 subidas respectivamente — el coach usa ambas palancas, sin preferencia fuerte por ninguna.

### ¿Aguanta el umbral del generador (>15%)?

El generador usa hoy un umbral fijo del **15%** para declarar mecánica "volumen" entre 1er y último peldaño (`VOLUME_MECHANIC_RATIO`, lib/ai/rung-generator.ts:210, calibrado a ojo sobre 2 ejemplos: ciclismo/Z7 `4x40"→4x50"` y ciclismo/Z4/N10 `16x1'→15x2'`, ambos muy por encima del umbral).

- Subidas reales medidas: **n=5**
- Mediana de subida real: **+20%**
- % de subidas reales por ENCIMA del 15% (el umbral las detectaría): **80.0%**
- % de subidas reales por DEBAJO del 15% (el umbral las confundiría con "sin cambio"): **20.0%**

**Veredicto**: el 15% **aguanta razonablemente** — solo ~20% de las subidas reales quedarían por debajo y se confundirían con ruido. La mediana real (+20%) es coherente con el ×1,20 (+20%) que ya reportaba progresiones.md §3.3 con el extractor de texto (n=75, todas las disciplinas). **Muestra pequeña (n=5, solo ciclismo) — dirección plausible, no cifra cerrada.**

---

## 2. Entrenos mixtos — ¿qué mueve entre peldaños?

Sesiones con dos o más zonas duras (Z3+) declaradas en la misma prescripción (ej. `4x(60"Z6 r'=60"Z1 + 40"Z7) R'=3'Z1` es Z6 Y Z7): **3** de 602 filas medibles (0.5%). Dentro de escaleras, con transición comparable (misma zona alta, misma unidad, ambos peldaños medibles): **0 transiciones**.

**Muestra insuficiente** (n=0) para pronunciarse sobre transición a transición. Se mantiene la evidencia INDIRECTA ya reportada en lib/workouts/hardness.ts (contraste de tolerancia sobre 163 escaleras): contar la zona adyacente como trabajo empeora la correlación con el orden del coach de 0,669 a 0,426 — es decir, la zona alta es la que porta la señal de progresión y el sostén es andamio. Este script no pudo confirmarlo con transiciones directas por escasez de escaleras mixtas completas en 2 años de calendario.

---

## 3. Frecuencia por dureza — las fronteras que calibran las palabras

Sobre **87** prescripciones medibles (de 602, 14.5%) en **2.00 años** de calendario. Fronteras naturales (k-means 1D sobre la dureza 0-1, k=5, init determinista por cuantiles — sin aleatoriedad):

| Tramo | Dureza (rango) | Peldaño-coach equiv. (1-10) |
|---|---|---|
| 1 | 0.00 – 0.51 | ~1-6 |
| 2 | 0.51 – 0.87 | ~6-9 |
| 3 | 0.87 – 1.00 | ~9-10 |

### Reparto por tramo y disciplina (veces/año)

| Tramo | natacion | ciclismo | carrera | Total | veces/año (total) |
|---|---|---|---|---|---|
| 1 | 0 | 9 | 8 | 17 | 8.5 |
| 2 | 1 | 3 | 0 | 4 | 2.0 |
| 3 | 7 | 24 | 35 | 66 | 33.0 |

### Lo más duro de cada coordenada (disciplina × zona) — veces al año

| Disciplina | Zona | n total | n tramo 3 (el más duro) | veces/año |
|---|---|---|---|---|
| carrera | Z1 | 16 | 16 | 8.0 |
| carrera | Z2 ⚠ | 4 | 4 | 2.0 |
| carrera | Z4 | 12 | 5 | 2.5 |
| carrera | Z5 | 5 | 5 | 2.5 |
| carrera | Z6 | 6 | 5 | 2.5 |
| ciclismo | Z2 ⚠ | 3 | 3 | 1.5 |
| ciclismo | Z3 ⚠ | 4 | 4 | 2.0 |
| ciclismo | Z4 | 15 | 12 | 6.0 |
| ciclismo | Z5 | 5 | 5 | 2.5 |
| ciclismo | Z6 ⚠ | 4 | 0 | 0.0 |
| ciclismo | Z7 | 5 | 0 | 0.0 |
| natacion | Z1 | 5 | 4 | 2.0 |
| natacion | Z4 ⚠ | 2 | 2 | 1.0 |
| natacion | Z6 ⚠ | 1 | 1 | 0.5 |

El peldaño más duro de una coordenada concreta aparece, en el histórico real, una mediana de **2.5 veces al año** en las coordenadas con muestra suficiente (n≥5, 8 coordenadas; ver tabla para el detalle por disciplina/zona) — cuantifica lo que el coach describe como "eso se hará poco".

---

## 4. Las 56 celdas planas — ¿cuáles tienen progresión real disponible?

**56** `workout_blocks` con `progression_mechanic='plana'` y `hardness_span=0` (snapshot BD 2026-08-02, SQL de refresco en el comentario del código). De ellas, **17** tienen MENOS de 10 filas (bajo-sembradas: 2-3 peldaños en vez de 10, no solo "planas" sino incompletas) — un problema distinto y más urgente que la falta de progresión. Se agrupan en **9 coordenadas** (disciplina × zona); el nivel de atleta (N1-N10) no cambia la respuesta, así que se reporta por coordenada.

| Prioridad | Disciplina | Zona | celdas planas | bajo-sembradas | escaleras reales | fuente del recuento | mejor candidata | diagnóstico |
|---|---|---|---|---|---|---|---|---|
| 1 · urgente | natacion | Z3 | 10 | 10 | 3 | progresiones.md §2.4 | G36 · 3 peldaños · 2024-07-30→2024-08-13 | texto idéntico (bajo-sembrado, ver n_rungs) |
| 1 · urgente | natacion | Z8 | 6 | 6 | 1 | progresiones.md §2.4 | G44 (mixto Z4+Z8) · 3 peldaños · 2025-12-23→2026-01-08 | texto distinto, no medible (parser no llega) |
| 2 · vale la pena | carrera | Z6 | 10 | 0 | 7 | progresiones.md §2.4 | G27 · VO2max en cuesta · 3 peldaños · 2024-07-30→2024-08-13 | dureza 1.00 SOSPECHOSA — punto ciego de unidad mixta (ver Anexo): probablemente SÍ progresaba y no se detectó |
| 2 · vale la pena | carrera | Z5 | 7 | 0 | 6 | progresiones.md §2.4 | G22 · bloque Z5/Z6 · 13 peldaños · 2025-01-08→2025-03-21 | dureza 1.00 SOSPECHOSA — punto ciego de unidad mixta (ver Anexo): probablemente SÍ progresaba y no se detectó |
| 2 · vale la pena | ciclismo | Z4 | 1 | 0 | 4 | progresiones.md §2.4 | 10 peldaños, 2024-12-27→2025-03-07 (redetección propia) | texto distinto, no medible (parser no llega) |
| 2 · vale la pena | carrera | Z4 | 6 | 0 | 3 | progresiones.md §2.4 | G18 · umbral · 8 peldaños · 2024-08-01→2024-10-03 | texto distinto, no medible (parser no llega) |
| 2 · vale la pena | carrera | Z3 | 2 | 0 | 2 | progresiones.md §2.4 | G17 · tempo · 6 peldaños · 2025-03-26→2025-05-04 | dureza 1.00 SOSPECHOSA — punto ciego de unidad mixta (ver Anexo): probablemente SÍ progresaba y no se detectó |
| 2 · vale la pena | natacion | Z6 | 10 | 0 | 2 | progresiones.md §2.4 | G42 · 5 peldaños · 2024-09-14→2024-10-10 | texto distinto, dureza igual (1.00→1.00) — plana confirmada |
| 3 · SIN COBERTURA | carrera | Z8 | 4 | 1 | 0 | redetección propia | — | texto distinto, no medible (parser no llega) |

**Descubrimiento colateral** — 3 de las 9 coordenadas (carrera/Z6, carrera/Z5, carrera/Z3) miden dureza 1.00 en ambos extremos porque `measureHardness` tiene un punto ciego: cuando la sesión es dominante en distancia y el descanso viene en TIEMPO (`r=25"Z1`, `R=5'Z1`), esos tramos de descanso no tienen `distance_m` y valen 0 en la unidad elegida — nunca cortan la racha, así que TODAS las repeticiones se funden en un solo tramo continuo (`pieces=1`, dureza=1.00 siempre). Una prescripción de 24 repeticiones de 800 m con descanso mide EXACTAMENTE igual que un continuo de 19.200 m. Estas celdas probablemente SÍ progresan de verdad y el `progression_mechanic='plana'` de BD es un falso negativo de la métrica, no una ausencia real de progresión — más razón para copiar la escalera real en vez de fiarse de `hardness_span`. (Detalle técnico completo en el Anexo; no se ha tocado `lib/workouts/hardness.ts` — está fuera del alcance de este informe.)

**Lectura para el coach**:

- **Arreglar primero**: natacion/Z3 (10 celdas, 10 con solo 2 filas); natacion/Z8 (6 celdas, 6 con solo 3 filas) — están incompletas Y tienen material real que copiar. Doble beneficio.
- **Sin cobertura en el histórico** (no copiar, no hay de dónde): carrera/Z8. Estas 4 celdas necesitan otra vía (literatura, o adaptar una zona vecina de la que sí haya escaleras reales) — generarlas desde cero seguiría siendo la única opción hoy.
- **Vale la pena, no urgente** (ya tienen 10 filas, pero copiar la escalera real las haría progresar de verdad): carrera/Z6, carrera/Z5, ciclismo/Z4, carrera/Z4, carrera/Z3, natacion/Z6.

---

## Anexo · Límites honestos de este análisis

- La detección de escaleras es una REIMPLEMENTACIÓN del método de progresiones.md §1, no el script original (no se guardó). Los umbrales (0,72 / 0,58 / 24 días / Jaccard 45-55%) son los documentados; la tokenización exacta puede diferir en el margen.
- Las preguntas 1 y 2 solo usan transiciones donde AMBOS peldaños son medibles por `measureHardness` — el 85.5% no medible queda fuera de esas dos preguntas (sigue dentro de la cobertura del parser reportada en §0).
- `pieces`/`zoneSeconds÷pieces` como proxy de "repeticiones"/"duración de intervalo" es una aproximación: funciona bien en series limpias (`8x2'Z4/1'`) y puede desviarse en estructuras muy irregulares (pirámides, bloques con recuperaciones asimétricas) — mismo aviso de honestidad que progresiones.md §1 sobre su extractor.
- **Punto ciego de `measureHardness` en unidad mixta** (descubierto al diagnosticar la P4, detalle en esa sección): cuando una sesión dominante en distancia declara el descanso en TIEMPO (`r=25"Z1`), esos tramos valen 0 en la unidad "m" y nunca cortan la racha — `pieces` se colapsa a 1 y `continuity`/`density`/`hardness` se van a 1.00 aunque la sesión esté muy fragmentada. Esto es MUY COMÚN en carrera (series por metros con recuperación en segundos/minutos, ej. `8x1000Z4 r=1'30"`), así que: (a) en la P1, el mecanismo "intervalo" puede estar sobre-representado en carrera porque `pieces` deja de distinguir "más repeticiones" de "tramo más largo"; (b) en la P3, el tramo más duro puede estar sobre-poblado de carrera por el mismo motivo. No se ha corregido `lib/workouts/hardness.ts` aquí — es un hallazgo para un ticket aparte, no parte del encargo de este informe.
- Todo lo marcado con ⚠ es muestra pobre (n<5): dirección plausible, no cifra para apostar fuerte.

_Generado por `scripts/analisis-historico-tp.ts` (archivo 2026-10-11-scripts-versionados)._