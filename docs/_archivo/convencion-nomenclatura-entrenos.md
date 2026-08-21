# Convención de Nomenclatura del Catálogo — Entrenos Online

> **ARCHIVADO el 2026-08-21 — no lo uses como referencia.**
>
> Su hecho fundacional es falso hoy. El §1 dice que «el nombre del bloque **NO** es una
> columna propia, es el primer renglón de `notes`»: la columna `workout_blocks.name`
> **existe** (`lib/database.types.ts`) y `lib/library/display-name.ts` la prefiere
> cuando está.
>
> Además, el inventario del §2.1 está hecho sobre los bloques 307-358, que se borraron
> en `20260620140000_delete_non_excel_blocks.sql`; sus cifras («360 bloques / 2.432
> workouts») quedaron atrás; y el plan del §7 nunca se ejecutó — `normalizeBlockName`
> no existe en el repo.
>
> El censo vivo del dominio está en
> [`../biblioteca/INVENTARIO.md`](../biblioteca/INVENTARIO.md).


**Fecha de auditoría:** 2026-06-12  
**Bloques auditados:** 360 (119 natación · 98 ciclismo · 143 carrera)  
**Workouts derivados:** 2.432 (variaciones de nivel × semana)

---

## 1. Arquitectura de nombres: cómo funciona hoy

El catálogo tiene **dos campos de texto** que actúan como "nombre" de cada bloque:

| Campo | Tabla | Qué contiene | Dónde se ve |
|---|---|---|---|
| `workout_blocks.notes` | workout_blocks | **Nombre de pantalla** (primera línea = título de la tarjeta) | Tarjeta en /library · Header en /library/blocks/[id] |
| `workouts.description` | workouts | **Prescripción del entreno** (el texto de las series/estructura) | Detalle del entreno · PDF atleta |

La función `extractDisplayName(notes, fallback)` extrae la primera línea del campo `notes` y la usa como título visible. **El nombre del bloque NO es una columna propia**, es el primer renglón de `notes`.

---

## 2. El caos actual — Inventario por disciplina

### 2.1 Carrera (143 bloques)

#### Z1 — Recuperación
| notes (= nombre actual) | description (= prescripción) |
|---|---|
| `Recovery jogging Z1 30 min N3` | `Recovery jogging Z1 30' N3 — ritmo totalmente conversacional, FC <= 65% FCmax` |
| `Recovery jogging Z1 35 min N4` | `Recovery jogging Z1 35' N4 — trote suave, recuperación activa, sin objetivos de ritmo` |

**Patrón actual:** inglés (`Recovery jogging`), zona explícita en el nombre, nivel al final.

#### Z2 — Rodaje aeróbico
| notes (= nombre actual) | description (= prescripción) |
|---|---|
| `Rodaje Z2 base 30 min N2` | `Rodaje base Z2 30' N2 — warmup 5 Z1 + 20 min Z2 + 5 Z1, introducción al rodaje aeróbico` |
| `Long run Z2 90 min N3` | `Long run Z2 90' N3 — warmup 10 Z1 + 75 min Z2 + 5 Z1 cooldown, primera tirada larga` |
| `Rodaje Z2 base 75 min N6` | `Rodaje base Z2 75' N6 — warmup 8 Z1 + 62 min Z2 + 5 Z1, desarrollo aeróbico progresivo` |
| `Long run Z2 150 min N7` | `Long run Z2 150' N7 — warmup 10 Z1 + 135 min Z2 + 5 Z1, tirada larga élite` |

**Problemas:** "Rodaje Z2 base" vs "Long run Z2" — mezcla español/inglés. La misma tipología de entreno (continuo aeróbico Z2) tiene dos nombres distintos dependiendo de si es largo o corto.

#### Z4 — Intervalos umbral (el peor caso)
| notes (= nombre actual) | description (= prescripción) |
|---|---|
| *(null — sin notes)* | `8x500Z4 r=1'` |
| *(null — sin notes)* | `10x2'Z4 r=2'Z1` |
| *(null — sin notes)* | `8x3'Z4 r=2'Z1` |
| *(null — sin notes)* | `7x1000Z4 r=1'30` |
| *(null — sin notes)* | `2x(3x2'Z4 r=1'Z1) r=3'Z1` |
| *(null — sin notes)* | `2x(5x2'Z4 r=1'Z1) r=3'Z1` |

**El 70% de los bloques Z4 de carrera no tienen `notes`**. La tarjeta cae en fallback `Bloque #N`. El `description` es la prescripción técnica cruda (sin contexto, sin español, sin mayúscula).

#### Z5 — VO2max
| notes | description |
|---|---|
| *(null)* | `3x(2x1'Z5 r=1')r=5'Z1` |
| *(null)* | `3x(3x300Z5 r=1')r=5'Z1` |
| *(null)* | `3x(4x400Z5 r=1')r=5'Z1` |

**Mismo problema:** 20 bloques Z5 sin notes. El `description` mezcla metros y minutos en la misma serie (300Z5, 400Z5 vs 1'Z5) sin convención clara.

#### Z6 — Alta intensidad
| notes | description |
|---|---|
| *(null)* | `3x(3x200Z6 r=30"Z1)R=5'Z1` |
| *(null)* | `3x(2x30"Z6 r=45")R=3'Z1` |

**Problema notación:** uso de `"` (comillas) para segundos y `'` para minutos — inconsistente a veces (`30"` vs `45"`), mayúsculas en R de recuperación inconsistentes (`r=` vs `R=`).

#### Z7 — Alta intensidad sprint
| notes | description |
|---|---|
| *(null)* | `3x(2x40"Z7 r=2')r=3'Z1` |
| *(null)* | `3x20"Z7 r=1'30` |

#### Z3 — Carrera (todos los bloques 1-20)
**100% sin notes**. 20 bloques de carrera Z3 sin nombre de pantalla — caen en `Bloque #N`.

---

### 2.2 Ciclismo (98 bloques)

#### Z1 — Recovery
| notes | description |
|---|---|
| `Recovery activa Z1 ciclismo 30 min N3` | `Recovery Z1 bici 30' — cadencia alta 95-105 rpm, FC <= 65% FCmax, ritmo conversacional` |
| `Recovery activa Z1 ciclismo 60 min N6` | `Recovery Z1 bici 60' — rodaje largo de recuperación, FC <= 65% FCmax todo el tiempo` |

**Problema:** el nombre usa "ciclismo" (largo) y la prescripción usa "bici" (corto). Inconsistencia español/inglés ("Recovery").

#### Z2 — Base aeróbica
| notes | description |
|---|---|
| `Rodaje Z2 base 60 min N3` | `Rodaje base Z2 60' N3 — warmup 10 min Z1 + 45 min Z2 + 5 min Z1 cooldown, cadencia 85-95 rpm` |
| `Long ride Z2 120 min N4` | `Long ride Z2 120' N4 — warmup 15 min Z1 + 100 min Z2 + 5 min Z1 cooldown` |
| `Brick Z2: bici 60 min Z2 + carrera 15 min Z2 N8` | `Brick Z2 aeróbico 75 min N8 — bici 60 min Z2 + transición + carrera 15 min Z2 todo aeróbico` |

**Problemas:** "Rodaje" (español) vs "Long ride" (inglés). Los bricks tienen nombres muy verbosos en notes.

#### Z3 — Tempo
| notes | description |
|---|---|
| `Tempo Z3 bici 2x15min N3 — intro al tempo` | `Tempo Z3 bici 2×15' N3 — warmup 10 Z1 + 2×15 Z3 (r5' Z1) + 5 min Z1, introducción al tempo` |
| `Tempo Z3 bici 3x15min N5 — sweet spot bajo` | `Tempo Z3 bici 3×15' N5 — warmup 10 Z1 + 3×15 Z3 (r5' Z1) + cooldown 6 Z1` |

**Problema notación en notes:** `2x15min` (en notes) vs `2×15'` (en description). El notes usa `x` (ge de multiplicación) mientras el description usa `×` (símbolo matemático).

#### Z6 — Alta intensidad
| notes | description |
|---|---|
| *(null)* | `2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r'=5') en llano` |
| *(null)* | `2x(2x2' cuesta 5-7% PZ6 r'= 2' PZ2) r'=5'PZ1` |

**Problema: PZ4, PZ6 vs Z4, Z6** — ciclismo usa el prefijo "P" (potencia) en descriptions pero no en notes. Inconsistente: a veces `PZ6`, a veces `Z6`.

#### Z8 — Neuromuscular
| notes | description |
|---|---|
| *(null)* | `5x6" al 100% R'=2'` |
| *(null)* | `3x(20" al 100% R'=3'+2x10" al 100% R'=1') R'=5'Z1` |

---

### 2.3 Natación (119 bloques)

#### Z1-Z2 (bloques regenerados recientemente — los mejores)
| notes | description |
|---|---|
| `Recovery natación Z1 800m N3` | `Recovery natación Z1 800m N3 — técnica y soltar, todo muy suave sin objetivo de ritmo` |
| `Natación aeróbica Z2 1500m N3` | `Natación aeróbica Z2 1500m N3 — warmup 200m Z1 + drills 200m + 900m Z2 + 200m Z1 cooldown` |
| `Long swim Z2 3500m N5` | `Long swim Z2 3500m N5 — warmup 400m Z1 + drills 200m + 2700m Z2 + 200m Z1 cooldown` |
| `Drills puros Z1 N3 — técnica básica, sin componente aeróbico` | `Drills natación básicos Z1 900m N3 — warmup 200m + 5×50m catch up/fist swim suave + 300m Z1 cooldown` |

**Problema:** "Recovery natación" vs "Long swim" vs "Natación aeróbica" — 3 patrones para Z1-Z2. Además los notes de drills son demasiado verbosos.

#### Z5-Z8 (bloques del Excel original — sin notes)
| notes | description |
|---|---|
| *(null)* | `4x50/10" + 6x200/100Z1 + 12x75/25 Z1 (95%RZ6)` |
| *(null)* | `6x50/30" Z6` |
| *(null)* | `3x(5x50Z6 C/1'30) R=100Z1` |
| *(null)* | `3x(100Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1` |
| *(null)* | `2x(2x50 c/1'30)r';200Z1` |
| *(null)* | `4x(3x25/5"Z8)/10' o 400Z1` |

**Problemas:** `C/` vs `c/` vs `r=` vs `r'=` vs `R=` — la recuperación tiene 5 notaciones distintas para el mismo concepto. Los bloques Z5-Z8 de natación **todos** sin notes (40+ bloques).

---

## 3. Resumen del caos — Los 5 problemas principales

| # | Problema | Impacto | Ejemplos |
|---|---|---|---|
| 1 | **Sin nombre (notes null)** | ~200 bloques muestran "Bloque #N" | 100% de Z3-Z8 carrera, Z4-Z8 ciclismo, Z5-Z8 natación |
| 2 | **Español vs inglés mezclado** | Inconsistencia visual en el catálogo | "Rodaje" vs "Long run" · "Recovery" vs "Recuperación" · "Long ride" vs "Fondo" |
| 3 | **Notación de recuperación: 5 formas** | Difícil de leer y parsear | `r=`, `r'=`, `R=`, `C/`, `c/` — todos significan lo mismo |
| 4 | **Multiplicador: 2 formas** | Inconsistencia tipográfica | `x` vs `×` (en notes y descriptions) |
| 5 | **Unidades tiempo: minutos con apostrofe vs "min"** | `30 min` (notes) vs `30'` (description) — el mismo dato en 2 formatos |

---

## 4. Convención Propuesta — COMPLETA

### 4.1 Decisiones de notación (la lista de reglas)

| Decisión | Opción elegida | Razón |
|---|---|---|
| **Idioma** | Español siempre | Público hispanohablante. Solo términos sin traducción natural quedan en inglés (brick, drill, fartlek) |
| **Multiplicador** | `×` (símbolo Unicode ×) | Tipográficamente correcto, no ambiguo con la "x" de "kilómetros" |
| **Minutos** | `'` (apostrofe simple) | Compacto, estándar en deportes: `30'`, `1'30"` |
| **Segundos** | `"` (comillas dobles) | Estándar: `30"`, `45"` |
| **Kilómetros vs metros** | `m` hasta 999 m · `km` desde 1.000 m | Ejemplo: `800 m`, `1,5 km`, `10 km` |
| **Recuperación** | `r` minúscula siempre, sin acento | `r=`, `r=1'`, `r=100 m Z1`. La `R` mayúscula solo para el bloque completo: `R=3'` |
| **Zonas** | `Z1`–`Z8` (sin prefijo P) | Simple, válido para todas las disciplinas. La potencia queda implícita en ciclismo |
| **Nivel** | Sin nivel en el nombre (el nivel está en la tarjeta del catálogo) | El nivel ya es visible por el sistema de variaciones, incluirlo duplica información |
| **Mayúsculas** | Primera letra del nombre en mayúscula, resto minúsculas salvo términos propios | "Series 6×400 m Z5" · "Rodaje 10 km" |
| **Coma decimal** | Punto siempre: `1.5 km` | Consistencia con el formato técnico |

### 4.2 Patrón de NOMBRE por tipo de entreno

#### CARRERA

| Tipo | Zona | Patrón de nombre | Ejemplo N5 | Ejemplo N8 |
|---|---|---|---|---|
| Recuperación activa | Z1 | `Trote recuperación {duración}'` | `Trote recuperación 40'` | `Trote recuperación 50'` |
| Rodaje aeróbico base | Z2 | `Rodaje {duración}'` | `Rodaje 60'` | `Rodaje 75'` |
| Tirada larga aeróbica | Z2 | `Tirada larga {duración}'` | `Tirada larga 120'` | `Tirada larga 135'` |
| Tempo/umbral continuo | Z3 | `Tempo {duración}'` | `Tempo 30'` | `Tempo 40'` |
| Series de umbral por tiempo | Z4 | `Series {reps}×{tiempo}' Z4` | `Series 10×3' Z4` | `Series 12×3' Z4` |
| Series de umbral por distancia | Z4 | `Series {reps}×{distancia} Z4` | `Series 7×1.000 m Z4` | `Series 9×1.000 m Z4` |
| Series VO2 por tiempo | Z5 | `Series {reps}×{tiempo}' Z5` | `Series 15×1' Z5` | `Series 18×1' Z5` |
| Series VO2 por distancia | Z5 | `Series {reps}×{distancia} Z5` | `Series 12×400 m Z5` | `Series 18×400 m Z5` |
| Series anaeróbicas | Z6 | `Series {reps}×{distancia/tiempo} Z6` | `Series 18×200 m Z6` | `Series 24×200 m Z6` |
| Strides/sprints cortos | Z7 | `Strides {reps}×{tiempo}"` | `Strides 9×40"` | `Strides 9×40"` |
| Sprints neuromusculares | Z8 | `Sprints {reps}×{tiempo}"` | `Sprints 6×10"` | `Sprints 6×10"` |

#### CICLISMO

| Tipo | Zona | Patrón de nombre | Ejemplo N4 | Ejemplo N7 |
|---|---|---|---|---|
| Recovery bici | Z1 | `Recovery bici {duración}'` | `Recovery bici 40'` | `Recovery bici 60'` |
| Rodaje base | Z2 | `Rodaje bici {duración}'` | `Rodaje bici 75'` | `Rodaje bici 90'` |
| Fondo aeróbico | Z2 | `Fondo bici {duración}'` | `Fondo bici 120'` | `Fondo bici 210'` |
| Brick aeróbico | Z2 | `Brick Z2 bici {dur}'+carrera {dur}'` | `Brick Z2 bici 60'+carrera 15'` | — |
| Tempo bici | Z3 | `Tempo bici {reps}×{duración}'` | `Tempo bici 2×20'` | `Tempo bici 2×30'` |
| Brick tempo | Z3 | `Brick tempo bici {dur}'+carrera {dur}'` | — | `Brick tempo bici 75'+carrera 20'` |
| Series umbral | Z4 | `Series {reps}×{tiempo}' Z4` | — | — |
| Series VO2 | Z5 | `Series {reps}×{tiempo}' Z5` | — | — |
| Series neuro llano | Z6 | `Series {reps}×(60"-40"-20") Z6` | `Series 3×(60"-40"-20") Z6` | `Series 4×(60"-40"-20") Z6` |
| Series neuro cuesta | Z6 | `Series {reps}×2' cuesta Z6` | `Series 6×2' cuesta Z6` | `Series 8×2' cuesta Z6` |
| Sprints neuro | Z8 | `Sprints {reps}×{tiempo}"` | `Sprints 5×6"` | `Sprints 5×20"` |

#### NATACIÓN

| Tipo | Zona | Patrón de nombre | Ejemplo N3 | Ejemplo N6 |
|---|---|---|---|---|
| Recovery natación | Z1 | `Recovery natación {distancia}` | `Recovery natación 800 m` | `Recovery natación 1.400 m` |
| Drills técnica | Z1-Z2 | `Drills técnica {distancia}` | `Drills técnica 1.200 m` | `Drills técnica 1.800 m` |
| Natación aeróbica | Z2 | `Natación aeróbica {distancia}` | `Natación aeróbica 1.500 m` | `Natación aeróbica 3.000 m` |
| Fondo aeróbico | Z2 | `Fondo natación {distancia}` | `Fondo natación 3.000 m` | `Fondo natación 4.000 m` |
| Series Z5 | Z5 | `Series {reps}×{distancia} Z5` | `Series 12×200 m Z5` | `Series 15×200 m Z5` |
| Series Z6 | Z6 | `Series {reps}×{distancia} Z6` | `Series 15×50 m Z6` | `Series 30×50 m Z6` |
| Series mixtas Z6 | Z6 | `Series mixtas {metros} Z6` | `Series mixtas 900 m Z6` | — |
| Series Z7 | Z7 | `Series {reps}×{distancia} Z7` | `Series 12×50 m Z7` | `Series 12×50 m Z7` |
| Sprints Z8 | Z8 | `Sprints {reps}×{distancia} Z8` | `Sprints 12×25 m Z8` | `Sprints 12×25 m Z8` |

### 4.3 Patrón de DESCRIPCIÓN (el campo workouts.description)

La prescripción debe seguir este formato de 3 partes:

```
{estructura completa} — {nota fisiológica o de ejecución}
```

**Reglas:**
1. La estructura va primero: siempre en notación compacta `reps×distancia/tiempo zona r=recuperación`
2. El separador entre estructura y nota es ` — ` (espacio-guion largo-espacio)
3. La nota fisiológica es opcional pero recomendada para Z1-Z3
4. Nunca repetir el nombre del bloque en la descripción (ya está en notes)

**Ejemplos rellenos:**

Rodaje Z2:
```
Warmup 5' Z1 + 30' Z2 + 5' Z1 cooldown — ritmo aeróbico estable, conversación fluida
```

Series Z4 por distancia:
```
7×1.000 m Z4 r=1'30" — pace de umbral, sensación de esfuerzo controlado al 85-90%
```

Series Z5 carrera:
```
3×(5×400 m Z5 r=1') R=5' Z1 — esfuerzo VO2max, últimas 2 reps deben sentirse al límite
```

Series Z6 natación:
```
3×(6×50 m Z6 C/1'15") R=200 m Z1 — trabajo de intensidad, mantener técnica en el esfuerzo
```

Tempo ciclismo:
```
Warmup 10' Z1 + 3×15' Z3 (r=5' Z1) + 6' Z1 cooldown — sweet spot, potencia sostenida sin acumular fatiga
```

Sprints ciclismo Z8:
```
5×6" al máximo R=2' Z1 — esprints neuromusculares, máxima aplicación de fuerza desde parado
```

**Regla recuperación en description:**
- Recuperación corta intra-serie: `r=30"`, `r=1'`
- Recuperación entre bloques: `R=3'` (R mayúscula)
- Recuperación con natación activa: `r=100 m Z1`
- Send-off piscina (ciclo fijo): `C/1'15"` (C de cycle, siempre mayúscula)

---

## 5. Tabla ANTES → DESPUÉS (20 ejemplos reales)

| ID block | Disciplina | Zona | notes HOY (nombre actual) | notes PROPUESTO |
|---|---|---|---|---|
| 324 | Carrera | Z1 | `Recovery jogging Z1 30 min N3` | `Trote recuperación 30'` |
| 325 | Carrera | Z1 | `Recovery jogging Z1 35 min N4` | `Trote recuperación 35'` |
| 334 | Carrera | Z2 | `Rodaje Z2 base 30 min N2` | `Rodaje 30'` |
| 328 | Carrera | Z2 | `Rodaje Z2 base 40 min N3` | `Rodaje 40'` |
| 336 | Carrera | Z2 | `Long run Z2 90 min N3` | `Tirada larga 90'` |
| 340 | Carrera | Z2 | `Long run Z2 150 min N7` | `Tirada larga 150'` |
| 33 | Carrera | Z4 | *(null — Bloque #33)* | `Series 8×500 m Z4` |
| 37 | Carrera | Z4 | *(null — Bloque #37)* | `Series 7×1.000 m Z4` |
| 27 | Carrera | Z4 | *(null — Bloque #27)* | `Series 10×3' Z4` |
| 85 | Carrera | Z5 | *(null — Bloque #85)* | `Series 9×300 m Z5` |
| 89 | Carrera | Z5 | *(null — Bloque #89)* | `Series 15×400 m Z5` |
| 175 | Carrera | Z6 | *(null — Bloque #175)* | `Series 9×200 m Z6` |
| 307 | Ciclismo | Z1 | `Recovery activa Z1 ciclismo 30 min N3` | `Recovery bici 30'` |
| 311 | Ciclismo | Z2 | `Rodaje Z2 base 60 min N3` | `Rodaje bici 60'` |
| 315 | Ciclismo | Z2 | `Long ride Z2 120 min N4` | `Fondo bici 120'` |
| 323 | Ciclismo | Z3 | `Tempo Z3 bici 2x15min N3 — intro al tempo` | `Tempo bici 2×15'` |
| 321 | Ciclismo | Z3 | `Tempo Z3 bici 1x40min N6 — tempo sostenido` | `Tempo bici 1×40'` |
| 341 | Natación | Z1 | `Recovery natación Z1 800m N3` | `Recovery natación 800 m` |
| 344 | Natación | Z2 | `Natación aeróbica Z2 1500m N3` | `Natación aeróbica 1.500 m` |
| 348 | Natación | Z2 | `Long swim Z2 3500m N5` | `Fondo natación 3.500 m` |

**Cambios más impactantes:**
- Los ~200 bloques con `notes = null` que hoy muestran `Bloque #N` — todos necesitan un nombre nuevo
- Los 30+ bloques con inglés en el nombre → traducción a español
- Eliminar el nivel (N3, N4...) del nombre — el nivel lo muestra la UI separadamente
- Eliminar la zona del nombre si la tarjeta ya la muestra con un badge

---

## 6. Decisiones que requieren confirmación de Miguel

Antes de ejecutar, confirmar estas 4 decisiones:

### D1 — ¿Zona en el nombre o no?
- **Opción A (propuesta):** Sin zona en el nombre cuando la UI ya muestra un badge de zona. `Rodaje 60'` en vez de `Rodaje Z2 60'`
- **Opción B:** Con zona siempre en el nombre. `Rodaje Z2 60'` para mayor claridad en exportaciones/PDFs
- **Recomendación:** Opción A para UI, Opción B si el PDF para el atleta no muestra el badge

### D2 — ¿Recovery en español o inglés?
- **Opción A:** `Trote recuperación 30'` (puro español)  
- **Opción B:** `Recovery 30'` (aceptado en el lenguaje del triatlón, más corto)
- **Recomendación:** Opción B — "recovery" es término standard en el mundillo, más corto en la tarjeta

### D3 — ¿Nivel en el nombre o solo en la UI?
- **Opción A (propuesta):** Sin nivel en el nombre (ya está en la variación y la tarjeta)
- **Opción B:** Con nivel: `Rodaje 60' N5`
- **Recomendación:** Opción A — el nivel ya se muestra en la tarjeta con un badge; ponerlo en el nombre es ruido

### D4 — Descripción de series: ¿estructura expandida o compacta?
- **Opción A (compacta):** `10×3' Z4 r=2'` — solo el dato clave
- **Opción B (expandida):** `Warmup 10' Z1 + 10×3' Z4 (r=2' Z1) + 5' Z1 cooldown — esfuerzo al 85-90% FCmax`
- **Recomendación:** Opción B para descripción (incluye calentamiento y contexto fisiológico), Opción A para el nombre en notes

---

## 7. Plan de aplicación masiva (360 bloques)

### Fase 1 — Determinista automático: ~230 bloques (~64%)

Los bloques que tienen `notes` pero con formato inconsistente pueden transformarse con una función de normalización pura:

```typescript
// Regla: extraer duración/distancia + tipo + zona de los notes actuales
// Input: "Rodaje Z2 base 40 min N3"  → Output: "Rodaje 40'"
// Input: "Long run Z2 90 min N3"     → Output: "Tirada larga 90'"
// Input: "Recovery jogging Z1 30 min N3" → Output: "Recovery 30'"
// Input: "Long ride Z2 120 min N4"   → Output: "Fondo bici 120'"
// Input: "Tempo Z3 bici 2x15min N3 — intro al tempo" → Output: "Tempo bici 2×15'"
```

Estos pueden procesarse sin IA porque el patrón de los `notes` actuales es predecible.

Para los **`notes = null`** (Z4, Z5, Z6, Z7 en carrera/ciclismo), el nombre puede derivarse de la `description` si esta sigue el patrón `{reps}x{distancia/tiempo}Z{n}`:

```typescript
// "8x500Z4 r=1'"          → "Series 8×500 m Z4"
// "10x2'Z4 r=2'Z1"        → "Series 10×2' Z4"
// "7x1000Z4 r=1'30"       → "Series 7×1.000 m Z4"
// "3x(3x300Z5 r=1')r=5'Z1" → "Series 9×300 m Z5"  (expandir los grupos)
```

**Una función TypeScript pura puede hacer esto para el 60-70% de los casos sin IA.**

### Fase 2 — IA para description: ~130 bloques (~36%)

Los bloques que necesitan IA son los que tienen `description` en formato crudo del Excel sin contexto legible:
- Z5-Z8 de natación: `4x50/10" + 6x200/100Z1 + 12x75/25 Z1 (95%RZ6)` → necesita descripción narrativa
- Z6-Z8 de ciclismo: `2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r'=5') en llano` → necesita normalización P→Z y explicación
- Descriptions vacías (Z3 carrera, varios Z4)

Para estos, el endpoint `/api/ai/regenerate-block-structure` ya existe y puede extenderse para también **normalizar el nombre y reescribir la descripción** además de generar la estructura.

### Fase 3 — Revisión coach: ~30 bloques (~8%)

Bloques especiales (brick, progresivos, test, fuerza) que requieren confirmación manual del coach porque el nombre propuesto por IA puede ser ambiguo.

### Secuencia de ejecución recomendada

```
1. Crear función normalizeBlockName(notes, description, disciplina, zona, objetivo, duración) → string
   - Pure function, sin DB, testeable
   - Cubre los ~230 deterministas

2. Script SQL de UPDATE para aplicar los nombres deterministas en bulk:
   UPDATE workout_blocks SET notes = normalizeBlockName(...) WHERE zone_id IN (...)

3. Extender /api/ai/regenerate-block-structure para que devuelva también:
   - suggested_name: string (el nombre propuesto)
   - suggested_description: string (la descripción reescrita en formato canónico)
   Reutilizar el flujo de bulk-regenerate-client.tsx — el coach ya tiene una UI para revisar y aceptar

4. El coach ejecuta el bulk-regenerate para los ~130 restantes vía /library/admin/regenerate
   (ya existe la UI, solo hay que extender el payload)
```

### Coste estimado
- Fase 1: gratis (función pura determinista, UPDATE SQL)
- Fase 2: ~130 llamadas a gpt-4o-mini × ~$0.001 ≈ **$0.13**
- Fase 3: ~1 hora de revisión manual del coach

---

## 8. Resumen ejecutivo para decidir

El catálogo tiene **~200 bloques sin nombre** (muestran `Bloque #N`) y **~50 bloques con inglés mezclado**. Las inconsistencias afectan principalmente a Z3-Z8 de las tres disciplinas.

La convención propuesta se resume en:

| Regla | Valor |
|---|---|
| Idioma | Español (excepto: recovery, brick, drill, fartlek, sprint) |
| Multiplicador | `×` |
| Tiempo | `'` y `"` |
| Distancia | `m` < 1.000 m · `km` ≥ 1.000 m |
| Recuperación description | `r=` intra-serie · `R=` inter-bloque · `C/` send-off piscina |
| Zona en nombre | Solo cuando la UI no muestra badge (PDFs, exports) |
| Nivel en nombre | Nunca (el sistema lo gestiona) |

**El caos más prioritario a resolver:** los ~200 bloques sin `notes` de Z3-Z8. Sin nombre de pantalla el catálogo es ilegible para el coach al asignar entrenos.
