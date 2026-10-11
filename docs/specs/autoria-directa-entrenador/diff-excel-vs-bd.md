# Diff: el Excel del entrenador (fuente de verdad) vs la base de datos

**Fecha:** 2026-08-03 · **Alcance:** catálogo completo (`workout_blocks` + `workouts`) · **Modo:** solo lectura, sin escrituras en BD

**Fuentes analizadas**

| Fichero | Qué es |
|---|---|
| `Biblioteca de entrenamientos.xlsx` | El libro completo. **6 hojas**, no una: `GENERAL`, `NIVELES`, `NATACION`, `CICLISMO`, `CARRERA`, `Hoja1` (vacía). |
| `Biblioteca de entrenamientos - GENERAL.csv` | Exportación de la hoja `GENERAL` **y nada más**. Idéntica celda a celda salvo el formato de los números de peldaño (`1` vs `1.0`). |

---

## 1. Resumen ejecutivo

| Métrica | Valor |
|---|---:|
| **Entrenos en la FUENTE** (hojas NATACION + CICLISMO + CARRERA) | **2 974** |
| Entrenos en la hoja `GENERAL` / CSV (recorte de la anterior) | 2 424 |
| Filas totales en `workouts` | 2 672 |
| — de ellas, material original del coach (`source IS NULL`, bloque con dueño) | **2 484** |
| — generadas por IA (`source = 'llm_variation'`) | 98 |
| — fillers "continuo" (`workout_blocks.owner_user_id IS NULL`) | 90 |
| **(a) Coordenadas en FUENTE y en BD** | **2 366** |
| — con texto **idéntico** tras normalizar tipografía | **2 365 (99,96 %)** |
| — con texto divergente | **1** |
| **(b) En FUENTE pero NO en BD — PERDIDOS** | **608** (600 pérdida real + 8 reindexados) |
| **(c) En BD pero NO en FUENTE** | **118** (90 replicados + 20 sin origen + 8 reindexados) |

### El veredicto en una frase

**La importación no falló en fidelidad: falló en cobertura.** De lo que llegó, el 99,96 % es literalmente el texto del coach. Pero **seis columnas enteras de CARRERA nunca se importaron**: 600 entrenos, 10 niveles × 10 peldaños cada una, todos ellos escaleras completas y bien construidas.

### Y una corrección importante a la hipótesis de partida

Las cuatro quejas concretas del coach **no son bugs de importación**. Son huecos de su propio Excel:

| Queja | Veredicto |
|---|---|
| "Ciclismo Z3 entero vacío en BD" | **La hoja CICLISMO tiene Z3 vacía** (columnas 5–8, cero celdas). No se perdió nada: nunca existió. |
| "Natación Z4 inexistente" | **La hoja NATACION tiene Z4 vacía** (columnas 10–13, cero celdas). Ídem. |
| "Ciclismo Z4 solo N10" | **La fuente solo trae N10.** La importación fue fiel. |
| "Nado Z5 con bloques huecos" | **La fuente también los tiene huecos.** Z5-Mantenimiento y Z5-Activar están vacías en las 10 filas de nivel; Z5-Habilidad solo tiene N7–N10. Los 34 bloques huecos de la BD corresponden **uno a uno** con agujeros del Excel. |

Lo que sí es un problema de la BD es otra cosa, y estaba tapado por esas quejas: **los 600 de carrera, más 90 filas de ciclismo Z5 replicadas de N10 a los 10 niveles, más 20 filas de natación Z3 que no salen del Excel.**

---

## 2. La fuente: qué hay realmente en el Excel

### 2.1 `GENERAL` (y el CSV) es un recorte, no el original

La hoja `GENERAL` pone las tres disciplinas en horizontal (NATACION col 0, CICLISMO col 21, CARRERA col 40) pero con **paneles más estrechos**: se deja fuera la columna *Progresión a máximo volumen* en varias zonas. Las hojas por disciplina traen **38 coordenadas** (disciplina × zona × objetivo) con datos; `GENERAL` solo **33**.

Faltan en `GENERAL` y sí están en las hojas por disciplina:
`carrera Z4·Progresión`, `carrera Z5·Progresión`, `carrera Z6·Progresión`, `carrera Z7·Progresión`, `carrera Z3·Activar`, `ciclismo Z4·Activar`, `ciclismo Z5·Habilidad`, `natacion Z6·Progresión`.

> **Conclusión operativa:** la fuente de verdad para reimportar son las hojas `NATACION` / `CICLISMO` / `CARRERA`, no el CSV.

### 2.2 Estructura de las hojas por disciplina (113 filas × ~26 columnas)

```
fila 0   NATACION | Z1 ... Z8            (cabecera de zona, se extiende a varias columnas)
fila 1            | Mantenimiento / Desarrollo   (objetivo, una por columna)
fila 2            | Activar y recuperar / Habilidad de mantener / Progresión a máximo volumen
fila 3   Nivel1   | 5’  12’  12’ ...     <- VOLUMEN EN ZONA por nivel (el "18'/25'/30'/35'" de la captura)
filas 4-13        | peldaños 1..10
fila 14  N2       | volumen ...
filas 15-24       | peldaños 1..10
...  bloque de 11 filas, hasta N10 en la fila 102 (peldaños 103-112)
```

La fila de marcador de nivel **también lleva el tiempo-en-zona objetivo** de ese nivel para cada columna. Es exactamente la cabecera que el coach enseñó en la captura y **no está en la hoja GENERAL** de forma alineada.

### 2.3 Mapeo de cabeceras a `objectives`

Confirmado contra la tabla `objectives` cruzando por nombre. El Excel tiene erratas tipográficas que hay que absorber (`Mantenimineto`, `Desarrollol`, `Desarrolllo`, `Mantenimiento de zona`, `Desarrollo de zona`) y columnas donde el objetivo está en blanco pero el sub-objetivo no (se hereda `Desarrollo`).

| Cabecera fila 1 | Cabecera fila 2 | `objectives.code` |
|---|---|---|
| Mantenimiento (y variantes) | — | `mantenimiento` (id 1) |
| Desarrollo | Activar y recuperar | `desarrollo_activar` (id 2) |
| Desarrollo | Habilidad de mantener | `desarrollo_habilidad` (id 3) |
| Desarrollo | Progresión a máximo volumen … | `desarrollo_progresion` (id 4) |
| Desarrollo | *(vacío)* | `desarrollo_generico` (id 5) |

Resultado: **0 coordenadas duplicadas** y **1 sola columna sin cabecera** (`CARRERA` col 20, "ZONA6 M", con cero datos). El mapeo es limpio.

### 2.4 La hoja `NIVELES`

Tabla de referencia con los tiempos/velocidades de Z4 y Z6 por nivel y disciplina — **no contiene entrenos**, es el ancla de ritmos:

| | NAT Z4 | NAT Z6 | CIC Z4 | CIC Z6 | CAR Z4 | CAR Z6 |
|---|---|---|---|---|---|---|
| NIVEL1 | 02:00:00 | 01:50:00 | 2.4 | 3.5 | 06:00:00 | 05:00:00 |
| NIVEL10 | 01:05:00 | 01:00:00 | 6.0 | 8.0 | 03:00:00 | 02:45:00 |

*(natación y carrera en min/100 m y min/km; ciclismo en W/kg)*

---

## 3. Método

- **Parser de la fuente:** por hoja, forward-fill de la cabecera de zona, objetivo+sub-objetivo por columna, bloques de 11 filas. Volúmenes parseados con notación del coach (`12’`=720 s, `30"`=30 s, `2’30`=150 s, `+-200metros`=200 m, `5’ +-500metros`=ambos).
- **Validación cruzada del parser de volúmenes:** los `zone_volume_seconds` que ya hay en BD coinciden **exactamente** con los que extrae el parser (carrera Z4·Activar N1=1200 / N10=3300; Z5·Activar 840/1920; Z6·Activar 420/960; Z7·Mant 60/360; natación Z7 en metros 300→1000). El parser es fiable.
- **Normalización de texto para comparar:** comillas tipográficas (`’ ′ ´ \`` → `'`, `“ ” ″` → `"`), espacios duros, colapso de espacios, comparación final case-insensitive.
- **Exclusiones de la comparación:** los 90 fillers "continuo" (`owner_user_id IS NULL`) y las 98 filas con `source IS NOT NULL`.
- **Artefactos:** `excel-inventory.json` (inventario normalizado de la fuente + volúmenes + mapa de columnas) fuera del repo, en el scratchpad de la sesión.

---

## 4. El diff

### 4.1 (a) En fuente y en BD: 2 366 coordenadas, 2 365 idénticas

La importación conservó el texto **verbatim**. Una sola divergencia en todo el catálogo:

| Coordenada | Fuente (hoja CARRERA) | BD | Diagnóstico |
|---|---|---|---|
| carrera Z4 · Habilidad · N8 · peldaño 1 | `8.0` (fila 82, col 11) | `8` | **La celda del Excel está corrupta**: contiene el número de nivel en vez del entreno. La hoja `GENERAL` conserva el valor bueno: **`13x1000Z4 r=1’30"`**. |

> Es el único caso donde `GENERAL` gana a las hojas por disciplina. Confirma además que **la importación se hizo desde las hojas por disciplina**, no desde el CSV (importó el `8` corrupto).

Un barrido de toda la fuente buscando celdas degeneradas (número suelto o texto de menos de 4 caracteres) devuelve **exactamente 2 celdas**, ambas el mismo fallo:

| Celda | Coordenada | Recuperable desde |
|---|---|---|
| `CARRERA` fila 82, col 11 | carrera Z4·Habilidad N8 p1 | `GENERAL` → `13x1000Z4 r=1’30"` |
| `CARRERA` fila 63, col 12 | carrera Z4·**Progresión** N6 p4 | ⚠️ `GENERAL` no tiene esta columna. Por la escalera (N6 = `3x4’ / 3x5’ / 3x6’ / **?** / 3x8’ / 3x9’ / 3x10’`, y N5 = `…3x6’ / 3x7’ / 3x8’…`) el valor es **`3x7’Z4 r=3’Z1`** |

### 4.2 (b) EN FUENTE Y NO EN BD — el hallazgo principal: 600 entrenos de CARRERA

**Seis columnas completas de la hoja `CARRERA`, 10 niveles × 10 peldaños cada una, no llegaron nunca a la base de datos.**

| # | Coordenada | Entrenos perdidos | Niveles | Columna Excel | ¿Existe el bloque en BD? |
|---|---|---:|---|---|---|
| 1 | **carrera Z5 · Habilidad de mantener** | **100** | 1–10 | col 15 | ❌ No existe |
| 2 | **carrera Z6 · Habilidad de mantener** | **100** | 1–10 | col 19 | ❌ No existe |
| 3 | **carrera Z4 · Progresión a máx. volumen** | **100** | 1–10 | col 12 | ❌ No existe |
| 4 | **carrera Z5 · Progresión a máx. volumen** | **100** | 1–10 | col 16 | ❌ No existe |
| 5 | **carrera Z6 · Progresión a máx. volumen** | **100** | 1–10 | col 21 | ❌ No existe |
| 6 | **carrera Z7 · Progresión a máx. volumen** | **100** | 1–10 | col 24 | ❌ No existe |
| — | carrera Z8 · Mantenimiento | 8 | 3–10 | col 25 | ✅ Sí (ver 4.2.2) |

No hay bloque en `workout_blocks` para ninguna de las seis: **hay que crear 60 bloques y 600 workouts.**

#### 4.2.1 Lo perdido no es relleno: son escaleras completas

**carrera Z4 · Progresión** (peldaños 1→10, textos literales del coach):

```
N1   3x3’Z4 r=2’Z1 | 3x3’30Z4 r=2’Z1 | 3x4’Z4 r=2’Z1 | 2x6’ Z4 r=5’ Z1 | 2x7’ Z4 r=5’ Z1
     2x8’ Z4 r=5’ Z1 | 2x9’ Z4 r=5’ Z1 | 2x10’ Z4 r=5’ Z1 | 15’ Z4 | 20’Z4
N5   3x3’Z4 r=2’Z1 | 3x4’Z4 r=2’Z1 | 3x5’Z4 r=2’Z1 | 3x6’Z4 r=3’Z1 | 3x7’Z4 r=3’Z1
     3x8’Z4 r=3’Z1 | 3x9’Z4 r=3’Z1 | 2x14’ Z4 r=5’ Z1 | 25’ Z4 | 30’Z4
N10  6x4’Z4 r=2’Z1 | 5x5’Z4 r=2’Z1 | 4x7’Z4 r=2’Z1 | 3x10’Z4 r=3’Z1 | 3x12’Z4 r=3’Z1
     3x14’Z4 r=3’Z1 | 3x16’Z4 r=3’Z1 | 2x25’ Z4 r=5’ Z1 | 40’ Z4 | 55’Z4
```

Es la mecánica canónica del coach de manual: **la escalera empieza fraccionada y densa y termina en continuo** (`55’Z4` en el último peldaño de N10), justo la "vara de juez" documentada del proyecto.

**carrera Z6 · Progresión:**

```
N1   5x200Z6 r=1’30 | 6x200Z6 r=1’30 | 7x200Z6 r=1’30 | 5x300Z6 r=1’30 | 4x400Z6 r=2’ ...
N10  5x400Z6 r=1’30 | 2x1000Z6 r=2’ | 5x500Z6 r=1’30 | 5x600Z6 r=1’30 | 3x1000Z6 r=2’ ...
```

**carrera Z5 · Habilidad** (la que trae la notación de series descendentes):

```
N1   6x500 Z5 r=2’ Z1 | 2x500Z5 r=2’ + 1x1000Z5 r=4’ +2x500Z5 r=2’ | 4x700Z5 r=3’ | ...
     ... | 1500/1000/500Z5 r=4’/3’ | ... | 2000Z5 r=5’Z1 +1000Z5 | 3000Z5
N10  3x1000Z5 r=3’ + 2x2000Z5 r=4’ +3x1000Z5 r=3’ | ... | 4000/3000/2000/1000Z5 r=5’/4’/3’ | ... | 10000Z5
```

#### 4.2.2 Los 8 de carrera Z8 · Mantenimiento **no** son una pérdida

El texto **sí está en la BD**, pero en otro peldaño: la fuente los pone en el **peldaño 10** de los niveles N3–N10 y la importación los colocó en el **peldaño 1**. Contenido idéntico (`6x10" prog a Z8 r=2’` en N3–N6, `6x20"prog a Z8 r=2’` en N7–N10). Es un reindexado, no una pérdida — pero ver §7.4, porque genera una colisión con lo generado esta semana.

### 4.3 (c) EN BD Y NO EN FUENTE: 118 filas

| Origen | Filas | Diagnóstico |
|---|---:|---|
| **ciclismo Z5 · Habilidad, niveles 1–9** | **90** | **La fuente solo define N10** (10 peldaños). La importación **replicó los mismos 10 textos en los 10 niveles**: hay 100 filas en BD pero solo **10 textos distintos**. Un N1 y un N10 son literalmente el mismo entreno (`Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6`, `10x2’ PZ5 cuesta 5%. R’:2’ activo`…). Prueba adicional: de los 10 bloques, **solo 1 tiene `zone_volume_seconds`** (el N10, 1800 s = 30’), que es el único que la fuente define. |
| **natación Z3 · Activar** | **20** | **No está en el Excel en ninguna hoja.** 10 niveles × 2 peldaños, y **los peldaños 1 y 2 son duplicados exactos** entre sí. Forman una escalera coherente por nivel (`6x100Z3 c/2'` → `7x100Z3 c/1'50"` → **`crol`** → `9x100Z3 c/1'40"` → `10x100Z3 c/1'35"` …). Origen desconocido: no viene del Excel. |
| carrera Z8 · Mantenimiento | 8 | Las mismas 8 filas de §4.2.2, contadas aquí por estar en peldaño 1 en vez de 10. |

**El caso `crol` que vio el coach queda explicado.** Bloque **512** = `natacion / Z3 / desarrollo_activar / N3`; sus workouts 2595 y 2596 tienen `description = 'crol'` y `structure = 8x100 Z3, send_off 105 s`. La estructura **es correcta** y encaja perfectamente en la escalera (6, 7, **8**, 9, 10 ×100). Lo que está mal es la `description`: alguien escribió `crol` donde iba `8x100Z3 c/1'45"`. Como esta coordenada no existe en el Excel, **no hay fuente contra la que restaurarla**: hay que decidir si se corrige por inferencia de la escalera o se pregunta al coach.

### 4.4 Inconsistencia de criterio en la importación original

El mismo patrón "la fuente solo trae N10" se resolvió de dos maneras distintas:

| Coordenada | Fuente | Qué hizo la importación |
|---|---|---|
| ciclismo Z4 · Mantenimiento | solo N10 | 1 bloque, solo N10 ✅ |
| ciclismo Z4 · Activar | solo N10 | 1 bloque, solo N10 ✅ |
| ciclismo Z5 · Mantenimiento | solo volumen N10, sin entrenos | 1 bloque hueco ✅ |
| **ciclismo Z5 · Habilidad** | **solo N10** | **10 bloques, texto replicado** ❌ |

---

## 5. Tablas por disciplina × zona

Leyenda: *Fuente* = celdas con texto en las hojas por disciplina · *BD original* = `workouts` con `source IS NULL` en bloques con dueño · *Generados* = `source='llm_variation'`.

### 5.1 Natación

| Zona | Objetivo | Fuente | Niveles fuente | BD original | Niveles BD | Generados | Δ |
|---|---|---:|---:|---:|---:|---:|---|
| Z1 | *(todas)* | 0 | 0 | 0 | 0 | 0 | +20 fillers |
| Z2 | *(todas)* | 0 | 0 | 0 | 0 | 0 | +10 fillers |
| Z3 | Des·Activar | 0 | 0 | 20 | 10 | 0 | **+20 sin origen** |
| Z4 | *(todas)* | **0** | 0 | 0 | 0 | 0 | vacío en la fuente |
| Z5 | Mant. | **0** | 0 | 0 | 0 | 0 | 10 bloques huecos (fiel) |
| Z5 | Des·Activar | **0** | 0 | 0 | 0 | 0 | 10 bloques huecos (fiel) |
| Z5 | Des·Habilidad | 40 | 4 (N7–N10) | 40 | 4 | 0 | ✅ |
| Z5 | Des·Progresión | 0 | 0 | — | — | 0 | vacío en la fuente |
| Z6 | Mant. | 30 | 3 | 30 | 3 | 0 | ✅ (7 bloques huecos, fiel) |
| Z6 | Des·Activar | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z6 | Des·Habilidad | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z6 | Des·Progresión | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z7 | Mant. | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z7 | Des. genérico | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z8 | Mant. | 18 | 6 | 18 | 6 | 0 | ✅ |
| Z8 | Des. genérico | 60 | 6 | 60 | 6 | 0 | ✅ |
| **TOTAL** | | **648** | | **668** | | **0** | +30 fillers |

### 5.2 Ciclismo

| Zona | Objetivo | Fuente | Niveles fuente | BD original | Niveles BD | Generados | Δ |
|---|---|---:|---:|---:|---:|---:|---|
| Z1–Z2 | *(todas)* | 0 | 0 | 0 | 0 | 0 | +30 fillers |
| Z3 | *(todas)* | **0** | 0 | 0 | 0 | 0 | **vacío en la fuente** |
| Z4 | Mant. | 10 | **1 (N10)** | 10 | 1 | 0 | ✅ |
| Z4 | Des·Activar | 10 | **1 (N10)** | 10 | 1 | 0 | ✅ |
| Z5 | Mant. | 0 | 0 | 0 | 0 | 0 | 1 bloque hueco (fiel) |
| Z5 | Des·Habilidad | 10 | **1 (N10)** | 100 | 10 | 0 | **+90 replicados** |
| Z6 | Mant. | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z6 | Des·Activar | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z6 | Des·Habilidad | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z7 | Mant. | 90 | 10 | 90 | 10 | 0 | ✅ |
| Z7 | Des. genérico | 90 | 10 | 90 | 10 | 0 | ✅ |
| Z8 | Mant. | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z8 | Des. genérico | 100 | 10 | 100 | 10 | 0 | ✅ |
| **TOTAL** | | **710** | | **800** | | **0** | +30 fillers |

### 5.3 Carrera — donde está el agujero

| Zona | Objetivo | Fuente | Niveles fuente | BD original | Niveles BD | Generados | Δ |
|---|---|---:|---:|---:|---:|---:|---|
| Z1–Z2 | *(todas)* | 0 | 0 | 0 | 0 | 0 | +30 fillers |
| Z3 | Mant. | 15 | 10 | 15 | 10 | 13 | ✅ |
| Z3 | Des·Activar | 15 | 10 | 15 | 10 | 13 | ✅ |
| Z4 | Mant. | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z4 | Des·Activar | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z4 | Des·Habilidad | 100 | 10 | 100 | 10 | 0 | ✅ (1 celda corrupta) |
| Z4 | **Des·Progresión** | **100** | **10** | **0** | **0** | 0 | **🔴 PERDIDO (100)** |
| Z5 | Mant. | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z5 | Des·Activar | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z5 | **Des·Habilidad** | **100** | **10** | **0** | **0** | 0 | **🔴 PERDIDO (100)** |
| Z5 | **Des·Progresión** | **100** | **10** | **0** | **0** | 0 | **🔴 PERDIDO (100)** |
| Z6 | Mant. | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z6 | Des·Activar | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z6 | **Des·Habilidad** | **100** | **10** | **0** | **0** | 0 | **🔴 PERDIDO (100)** |
| Z6 | **Des·Progresión** | **100** | **10** | **0** | **0** | 0 | **🔴 PERDIDO (100)** |
| Z7 | Mant. | 100 | 10 | 100 | 10 | 0 | ✅ |
| Z7 | Des. genérico | 99 | 10 | 99 | 10 | 0 | ✅ |
| Z7 | **Des·Progresión** | **100** | **10** | **0** | **0** | 0 | **🔴 PERDIDO (100)** |
| Z8 | Mant. | 8 | 8 | 8 | 8 | 72 | ⚠️ peldaño 10 → 1 |
| Z8 | Des. genérico | 79 | 8 | 79 | 8 | 0 | ✅ |
| **TOTAL** | | **1 616** | | **1 016** | | **98** | **−600** |

**Carrera pierde el 37 % de su catálogo.** Y no cualquier 37 %: pierde **el objetivo "Progresión a máximo volumen" completo en Z4, Z5, Z6 y Z7** — es decir, la columna que sostiene los bloques de mayor volumen en zona de todo el plan de carrera.

---

## 6. Volumen en zona (`zone_volume_*`) que trae la fuente

La fila de marcador de nivel del Excel lleva el tiempo-en-zona objetivo. Tabla completa extraída (N1 → N10):

| Disciplina | Zona | Objetivo | N1 | N2 | N3 | N4 | N5 | N6 | N7 | N8 | N9 | N10 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| carrera | Z3 | Mant. | 16’ | 16’ | 16’ | 20’ | 24’ | 28’ | 32’ | 36’ | 38’ | 40’ |
| carrera | Z3 | Activar | 30’ | 34’ | 38’ | 44’ | 50’ | 56’ | 62’ | 68’ | 74’ | 80’ |
| carrera | Z4 | Mant. | 12’ | 14’ | 16’ | 18’ | 20’ | 22’ | 24’ | 26’ | 28’ | 30’ |
| carrera | Z4 | Activar / Habilidad / **Progresión** | 20’ | 20’ | 25’ | 25’ | 30’ | 35’ | 40’ | 45’ | 50’ | 55’ |
| carrera | Z5 | Mant. | 6’ | 7’ | 8’ | 9’ | 10’ | 12’ | 13’ | 14’ | 16’ | 17’ |
| carrera | Z5 | Activar / **Habilidad** / **Progresión** | 14’ | 16’ | 18’ | 20’ | 22’ | 24’ | 26’ | 28’ | 30’ | 32’ |
| carrera | Z6 | Mant. | 3’ | 3’ | 3’ | 4’ | 5’ | 6’ | 7’ | 8’ | 9’ | 10’ |
| carrera | Z6 | Activar / **Habilidad** | 7’ | 8’ | 9’ | 10’ | 11’ | 12’ | 13’ | 14’ | 15’ | 16’ |
| carrera | Z6 | **Progresión** | — | — | 9’ | 10’ | 11’ | 12’ | 13’ | 14’ | 15’ | 16’ |
| carrera | Z7 | Mant. | 1’ | 2’ | 2’ | 3’ | 4’ | 4’ | 5’ | 5’ | 6’ | 6’ |
| carrera | Z7 | genérico / **Progresión** | 4’ | 4’ | 5’ | 6’ | 7’ | 8’ | 9’ | 10’ | — | 12’ |
| carrera | Z8 | Mant. | — | — | 30" | 30" | 30" | 30" | 1’ | 1’ | 1’ | 1’ |
| carrera | Z8 | genérico | — | — | 1’ | 1’ | 1’ | 1’ | 2’ | 2’ | 2’ | 2’ |
| ciclismo | Z4 | Mant. / Activar | — | — | — | — | — | — | — | — | — | 30’ / 60’ |
| ciclismo | Z5 | Mant. / Habilidad | — | — | — | — | — | — | — | — | — | 15’ / 30’ |
| ciclismo | Z6 | Mant. | 4’ | 4’ | 6’ | 6’ | 6’ | 8’ | 8’ | 8’ | 10’ | 10’ |
| ciclismo | Z6 | Activar / Habilidad | 8’ | 8’ | 10’ | 10’ | 12’ | 14’ | 16’ | 16’ | 18’ | 20’ |
| ciclismo | Z7 | genérico | 5’ | 6’ | 7’ | 8’ | 9’ | 10’ | 11’ | 12’ | 14’ | 16’ |
| ciclismo | Z7 | Mant. | — | — | — | — | — | — | — | — | — | 8’ |
| ciclismo | Z8 | Mant. | 1’ | 1’ | 1’ | 1’ | 2’ | 2’ | 2’30 | 2’30 | 3’ | 3’ |
| ciclismo | Z8 | genérico | 2’ | 2’ | 2’ | 2’ | 3’ | 3’ | 4’ | 4’ | 5’ | 5’ |
| natacion | Z5 | Mant. | 5’ | 5’ | 5’ | 6’ | 7’ | 8’ | 10’ | 12’ | 14’ | 16’ |
| natacion | Z5 | Activar / Habilidad | 12’ | 14’ | 16’ | 18’ | 20’ | 22’ | 24’ | 26’ | 28’ | 30’ |
| natacion | Z6 | Mant. | 1’ | 2’ | 3’ | 4’ | 5’ | 6’ | 7’ | 8’ | 9’ | 10’ |
| natacion | Z6 | Activar / Habilidad | 7’ | 8’ | 9’ | 10’ | 11’ | 12’ | 13’ | 14’ | 15’ | 16’ |
| natacion | Z6 | Progresión | 7’ | 8’ | 9’ | 10’ | — | 12’ | 13’ | 14’ | 15’ | 16’ |
| natacion | Z7 | Mant. | 200 m | 200 m | 200 m | 200 m | 300 m | 300 m | 400 m | 400 m | 500 m | 500 m |
| natacion | Z7 | genérico | 300 m | 300 m | 400 m | 400 m | 600 m | 600 m | 700 m | 800 m | 900 m | 1000 m |
| natacion | Z8 | genérico | — | — | — | — | 4’ | 4’ | 4’ | 4’ | 4’ | 4’ |
| natacion | Z8 | Mant. | — | — | — | — | — | — | — | — | — | 2’ |

> **Dato relevante:** la fuente da el mismo tiempo-en-zona a *Activar*, *Habilidad* y *Progresión* dentro de una misma zona. El objetivo cambia **cómo** se reparte ese tiempo (fraccionado vs continuo), no cuánto. Eso valida el diseño de `zone_volume_seconds` a nivel de bloque.
>
> **Nota:** natación Z7 N10 trae **dos** magnitudes en la misma celda (`5’ +-500metros` para Mantenimiento, `9’ +-1000metros` para genérico). El parser recoge ambas; en BD solo se está usando `zone_volume_meters`.

---

## 7. Plan de reimportación (propuesto, **no ejecutado**)

### 7.1 Qué se insertaría

**60 bloques nuevos en `workout_blocks`** (6 coordenadas × 10 niveles) y **600 workouts nuevos**.

Restricciones de integridad relevantes (verificadas):
- `workout_blocks` UNIQUE `(discipline_id, zone_id, objective_id, level_id)` → un bloque por coordenada, ninguno colisiona.
- `workouts` UNIQUE `(block_id, variation_index)` y CHECK `variation_index BETWEEN 1 AND 10`.
- `workouts_source_check`: `source ∈ {NULL, 'coach', 'llm_variation', 'voice'}`.

Valores de columna para los bloques nuevos:

| Columna | Valor |
|---|---|
| `discipline_id` | 3 (carrera) |
| `zone_id` | Z4→12, Z5→15, Z6→18, Z7→21 |
| `objective_id` | `desarrollo_habilidad`→3, `desarrollo_progresion`→4 |
| `level_id` | 1..10 |
| `owner_user_id` | **`9388b85d-83e4-49c9-8627-af64c789cb37`** (el dueño de los 321 bloques del coach; los 90 con `NULL` son los fillers) |
| `name` | **`NULL`** — los 321 bloques del coach lo tienen a `NULL`; solo los creados por IA llevan nombre (`"Z3 · desarrollo_activar · N3"`) |
| `zone_volume_seconds` | de la tabla §6, ver §7.3 |
| `target_duration_seconds` / `target_volume_meters` | **derivados** — los calcula el pipeline, no se escriben a mano |
| `progression_mechanic`, `hardness_span`, `family_id` | derivados / posteriores |

Valores para los 600 workouts:

| Columna | Valor |
|---|---|
| `description` | **verbatim del Excel**, sin tocar tipografía |
| `variation_index` | 1..10, el peldaño de la fuente |
| `source` | **`NULL`** — así lo tienen las 2 484 filas originales del coach. Ninguna fila del catálogo usa `'coach'` hoy; poner `'coach'` rompería todas las consultas que filtran `source IS NULL` para distinguir original de generado. |
| `structure`, `structure_status` | vía `parseWorkoutDescription()` (`lib/workouts/parser.ts`) |
| métricas (`hardness`, `density`, `continuity`, `pieces`, `zone_amount`, `measure_unit`, …) | vía `computeWorkoutHardnessPatch()` (`lib/workouts/hardness-metrics.ts`) |

### 7.2 Coste real de estructurar los 600: **casi cero LLM**

Pasados los 600 textos perdidos por el parser determinista `parseWorkoutDescription()`:

| Coordenada | n | `parsed` | `partial` | `unparsed` |
|---|---:|---:|---:|---:|
| carrera Z4 · Progresión | 100 | **100** | 0 | 0 |
| carrera Z5 · Habilidad | 100 | 90 | 10 | 0 |
| carrera Z5 · Progresión | 100 | **100** | 0 | 0 |
| carrera Z6 · Habilidad | 100 | **100** | 0 | 0 |
| carrera Z6 · Progresión | 100 | **100** | 0 | 0 |
| carrera Z7 · Progresión | 100 | **100** | 0 | 0 |
| **TOTAL** | **600** | **590 (98,3 %)** | **10** | **0** |

Los 10 `partial` son todos el mismo patrón, la **serie descendente** de carrera Z5·Habilidad peldaño 6: `1500/1000/500Z5 r=4’/3’`, `2500/2000/1500/1000Z5 r=5’/4’/3’`. **No hace falta LLM**: o se añade ese patrón al parser (`d1/d2/d3ZONA r=r1/r2`) o se dejan en `partial`, que es el mismo estado en que ya viven 361 filas del catálogo actual.

### 7.3 `zone_volume_seconds` para los 60 bloques nuevos

| Bloque | N1 | N2 | N3 | N4 | N5 | N6 | N7 | N8 | N9 | N10 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Z4 · Progresión | 1200 | 1200 | 1500 | 1500 | 1800 | 2100 | 2400 | 2700 | 3000 | 3300 |
| Z5 · Habilidad | 840 | 960 | 1080 | 1200 | 1320 | 1440 | 1560 | 1680 | 1800 | 1920 |
| Z5 · Progresión | 840 | 960 | 1080 | 1200 | 1320 | 1440 | 1560 | 1680 | 1800 | 1920 |
| Z6 · Habilidad | 420 | 480 | 540 | 600 | 660 | 720 | 780 | 840 | 900 | 960 |
| Z6 · Progresión | **NULL** | **NULL** | 540 | 600 | 660 | 720 | 780 | 840 | 900 | 960 |
| Z7 · Progresión | 240 | 240 | 300 | 360 | 420 | 480 | 540 | 600 | **NULL** | 720 |

Los tres `NULL` son huecos reales del Excel (Z6·Progresión N1–N2, Z7·Progresión N9). Se pueden dejar a `NULL` o **interpolar de la columna hermana de la misma zona** (que trae 420/480 y 660 respectivamente) — decisión del coach; la recomendación es dejarlos `NULL` y no inventar.

### 7.4 Colisiones con lo sembrado esta semana

Solo hay **una**, y es menor.

**`carrera Z8 · Mantenimiento`, niveles 3–10, peldaño 10.** La fuente pone su único entreno de esa columna en el peldaño 10; la BD lo tiene en el peldaño 1 y los peldaños 2–10 los rellenó el LLM (`source='llm_variation'`, 72 filas) con una escalera correcta:

```
N3 p1  6x10" prog a Z8 r=2’            (coach, source NULL)
N3 p2  20" prog a Z8 r=2’ + 4x10"…     (llm_variation)
...
N3 p10 60" prog a Z8                   (llm_variation)  ← ocupa la posición de la fuente
```

**Propuesta: no tocar nada.** No hay pérdida de contenido — el texto del coach está presente y en la posición correcta para una escalera (el peldaño 1 es el más fácil, y `6x10"` lo es). La escalera generada respeta la mecánica. Reindexar a p10 rompería la progresión y desplazaría 9 filas generadas. **La fuente manda en el contenido, no en el índice, cuando el índice de la fuente es un artefacto de maquetación** (el coach escribió en la última fila del bloque, no en la primera).

Las otras 26 filas `llm_variation` (carrera Z3 Mant. 13 + Z3 Activar 13) están en coordenadas de peldaño que la fuente **no** ocupa: la fuente trae 15 entrenos repartidos y el LLM completó los huecos. Sin colisión.

**Ninguna de las 6 columnas perdidas tiene una sola fila generada.** La reimportación de los 600 es puramente aditiva: **cero conflictos**.

### 7.5 Correcciones aparte de la reimportación

| # | Qué | Acción propuesta | ¿Necesita al coach? |
|---|---|---|---|
| 1 | `carrera Z4·Habilidad N8 p1` = `8` (celda corrupta, ya en BD) | Restaurar `13x1000Z4 r=1’30"` desde la hoja `GENERAL` | Confirmar |
| 1b | `carrera Z4·Progresión N6 p4` = `8.0` (celda corrupta, en la reimportación) | No hay copia en `GENERAL`. Por la escalera, **`3x7’Z4 r=3’Z1`** | Confirmar |
| 2 | `carrera Z5·Habilidad` p9: `40000Z5` (fila 68), `50000Z5` (fila 101), `2x50000Z5` (fila 112) | **Cero de más.** La escalera del p9 es 2000/2000/2000/3000/3000/**4000**/4000/2x4000/**5000**/2x**5000**. Corregir al importar | Confirmar |
| 3 | `natacion Z3·Activar N3` (bloque 512, workouts 2595/2596): `description='crol'` con `structure=8x100Z3@105s` | La estructura es correcta y encaja (6,7,**8**,9,10 ×100). Poner `description = "8x100Z3 c/1'45\""` | **Sí** — no hay fuente |
| 4 | `natacion Z3·Activar`: peldaños 1 y 2 duplicados exactos en los 10 niveles | Origen desconocido, no está en el Excel. Decidir: ¿escalera real de 10 peldaños o borrar el duplicado? | **Sí** |
| 5 | `ciclismo Z5·Habilidad` N1–N9: 90 filas replicadas de N10 | **Falsa diferenciación por nivel**: un N1 recibe el entreno de un N10 (`3x10’ PZ5 cuesta 5%`). Opciones: (a) borrar N1–N9 y dejar solo N10, como se hizo con Z4 — coherente con la fuente; (b) pedir al coach la escalera real de N1–N9 | **Sí** |
| 6 | `carrera Z8·Mant.` N3–N6: la fuente da `30"` de tiempo-en-zona y la BD tiene `NULL`; N7–N10 la fuente da `1’` y la BD `60` ✅ | Sembrar `zone_volume_seconds=30` en N3–N6 | No |

### 7.6 Orden de ejecución sugerido

1. **Migración aditiva**: crear los 60 bloques (`owner_user_id` del coach, `name` NULL, `zone_volume_seconds` de §7.3) y los 600 workouts (`description` verbatim, `source` NULL, `variation_index` de la fuente).
2. Correr `scripts/backfill-parse-structures.ts` (archivo 2026-10-11-scripts-versionados) (o la ruta equivalente) para poblar `structure` + `structure_status` — 98,3 % determinista.
3. Correr `scripts/backfill-hardness-metrics.ts` para las 9 columnas derivadas + `progression_mechanic` / `hardness_span` de los bloques.
4. Aplicar las correcciones 1, 2 y 6 de §7.5 (no necesitan decisión del coach más allá de confirmar).
5. Llevar al coach los puntos 3, 4 y 5 de §7.5.
6. Revisar `docs/bd/` y la Hoja del catálogo: carrera pasa de 1 016 a 1 616 entrenos originales (+59 %).

---

## 8. Anexo: anomalías del propio Excel

| Anomalía | Dónde | Impacto |
|---|---|---|
| Celda con el número de nivel en vez del entreno | `CARRERA` filas 82/col 11 y 63/col 12 (`8.0`) | 2 entrenos; el primero recuperable desde `GENERAL`, el segundo por la escalera |
| Un cero de más en distancias | `CARRERA` col 15, filas 68/101/112 (`40000`, `50000`, `2x50000`) | 3 entrenos, corregible por la escalera |
| Erratas de cabecera | `Mantenimineto`, `Desarrollol`, `Desarrolllo`, `Mantenimiento de zona`, `Desarrollo de zona` | Absorbidas por el parser |
| Columna sin cabecera de objetivo | `CARRERA` col 20 (`ZONA6 M`) | Sin datos, inocua |
| Objetivo en blanco con sub-objetivo relleno | `CARRERA` cols 8, 12, 15, 16, 19, 21, 24 | Se hereda `Desarrollo`; validado contra `GENERAL` |
| Volumen y distancia en la misma celda | `NATACION` Z7 N10 (`5’ +-500metros`, `9’ +-1000metros`) | El parser recoge ambos |
| Entreno único colocado en la última fila del bloque | `CARRERA` Z8·Mantenimiento (peldaño 10) | Reindexado a p1 en la importación |
| Hoja `GENERAL` desalineada respecto a las de disciplina | Le faltan 5 columnas de objetivo y 550 entrenos | **No usar como fuente** |

---

## 9. Artefactos de esta auditoría

Fuera del repo, en el scratchpad de la sesión
`…/5ac91473-0f57-47b4-bd7d-fd1415160cca/scratchpad/`:

| Fichero | Contenido |
|---|---|
| `excel-inventory.json` | Inventario normalizado de la fuente: 2 974 entrenos `{disciplina, zona, objetivo_code, nivel, peldaño, texto, hoja, fila, col}` + 344 volúmenes + mapa de columnas por hoja |
| `db-inventory.json` | 2 672 filas de `workouts` con su coordenada resuelta |
| `diff.json` | Las tres categorías: `lost` (608), `extra` (118), `divergent` (1), `collisions` (8) |
| `parse-coverage.json` | Cobertura del parser determinista sobre los 600 perdidos |
| `parse_excel.py`, `load_db.py`, `diff.py`, `tables.py`, `volumes.py`, `try-parse.ts` | Los scripts, reejecutables |
