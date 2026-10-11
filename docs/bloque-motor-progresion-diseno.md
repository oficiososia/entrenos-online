# Diseño — Progresión en el motor (modelo "escalera + dos perillas")

> Revisado 2026-10-11: `lib/orchestrator/micro-pipeline.ts` (el destino de §5-§6 y donde el
> aviso de abajo situaba el filtro por nivel) cayó en `b4aa91a` el 2026-08-21; la elección de
> peldaño vive hoy en `selectPeldano` (`lib/orchestrator/peldano-selection.ts`), que llama
> `lib/planning/workout-selector.ts`. `getVariationFor` ya no existe (el P1 se hizo en esa
> parte), y `scripts/tmp-medir-escalon-volumen-por-nivel.ts` nunca se versionó.

> ## ⚠️ AVISO 2026-08-21 — §1-§7 vigentes; §8, §9 y §10 caducados
>
> - **§8** da `generateAllVariations` por escritura a eliminar: se sigue llamando desde
>   dos sitios de producción (`app/(app)/chat/proposals-actions.ts` y
>   `app/(app)/library/blocks/[blockId]/actions.ts`).
> - **§9** dice que faltan los Z1-Z2 del catálogo. Ya no faltan. Lo que queda es otra
>   cosa: los huecos que la siembra dejó en Z4 con pinta de entreno, documentados en
>   `lib/library/hueco-sin-rellenar.ts`.
> - **§10** marca P2 y P3 como pendientes. Están hechas: el filtro por nivel del atleta
>   vivía en `lib/orchestrator/micro-pipeline.ts` (borrado el 2026-08-21), y `selectPeldano`
>   (`lib/orchestrator/peldano-selection.ts`) está cableado en `lib/planning/workout-selector.ts`.
>
> El resto sigue en pie, incluida la investigación del §7 — que es la parte cara de
> reproducir y el motivo de conservar el documento entero.


> Documento de diseño para validar antes de implementar. Define cómo el motor
> coloca y progresa los entrenos del catálogo en el calendario, qué datos usa de
> cada bloque, y qué código sobra.
>
> **Decisiones del entrenador ya tomadas:**
> - Progresión → **en el motor**, no como reglas dentro del bloque.
> - Hueco del catálogo Z1-Z2 (base aeróbica) → **parkeado**, se aborda más adelante.
> - Validado con literatura + verificado contra el catálogo real.

---

## 1. La idea central, en una frase

> El catálogo guarda **familias de entrenos con una "escalera" de variantes**
> (de fragmentado a continuo, de menos a más volumen). El **motor elige el peldaño
> adecuado** según el nivel del atleta y la posición de la semana en el macro.
> El bloque no sabe qué semana es; **el motor lo sabe y selecciona.**

Esto se sostiene en dos ejes independientes:

| Eje | Pregunta | Lo resuelve | Dato |
|---|---|---|---|
| **Nivel** (quién) | ¿Qué familia/techo es para ESTE atleta? | El **nivel del atleta** elige la familia de su nivel | `athlete_discipline_levels` → `workout_blocks.level` |
| **Semana** (cuándo / cómo) | ¿Qué peldaño toca esta semana? | El **motor** mapea fase+semana → peldaño + volumen | `microcycle.type` + `target_tss` + fase |

### 1.1 Los TRES ejes (confirmado con datos + entrenador)

Verificado contra el catálogo (natación Z6, mismo objetivo, niveles 1/5/10 ×
variaciones): hay **tres ejes ortogonales**, no dos:

| Eje | Qué cambia | Ejemplo | Cada cuánto | Lo mueve |
|---|---|---|---|---|
| **NIVEL** | **Magnitud** (misma estructura, números mayores) | `100m → 150m → 200m` | Lento (re-evaluación de forma, ~meses) | **Fijo** durante el bloque de entreno; lo pone el atleta |
| **VARIACIÓN** | **Estructura** (fragmentado → continuo) | `6×25 → 3×50 → 3×100` | **Semanal**, dentro del meso | **El motor sube la escalera** |
| **VOLUMEN** | **Cuánto** de la sesión | factor 1.0 / 0.5 … | Por tipo de semana | Factor del motor (CARGA/REC…) |

**Confirmado por el entrenador:** las variaciones dentro de un nivel **son una
progresión ordenada** (se suben en orden, fragmentado→continuo), NO un menú.

→ El **nivel no es la progresión semanal** (un N6 no sube a N7 en mitad de un meso).
La progresión que el motor recorre semana a semana es la **VARIACIÓN**, al **nivel
fijo** del atleta, ajustada en **volumen** por el tipo de semana. Las "dos perillas"
que mueve el motor son **variación (peldaño) + volumen**; el **nivel** es el contexto
fijo que selecciona la familia.

---

## 2. La "escalera" — verificada en el catálogo real

Cada bloque `(disciplina, zona, objetivo, nivel)` contiene varias **variaciones
ordenadas por `variation_index`** = los peldaños de la progresión. Verificado:
**268 bloques, media 8.9 variaciones/bloque, 242 con escalera (≥3 peldaños).**

Ejemplo real — bloque 21 (ciclismo · Z4 · activar · N10):

```
variation_index  descripción        estructura     volumen
   1             6×8'  PZ4           fragmentado    ~48'
   2             4×12' PZ4           menos frag.    ~48'
   3             3×17' PZ4           …              ~51'
   4             2×25' PZ4           …              ~50'
   5             50'   PZ4           CONTINUO       ~50'
   6             6×10' PZ4           fragmentado    ~60'   ← tier de +volumen
   …
  10             60'   PZ4           CONTINUO       ~60'   ← pico
```

**Aprendizaje clave:** la escalera codifica DOS cosas a la vez — **continuidad**
(fragmentado → continuo) y **volumen** (~48' → ~60'). El orden `variation_index`
NO es un ranking lineal de dificultad; agrupa sub-secuencias. → El motor **no debe
fiarse del índice crudo**; debe seleccionar por los **metadatos derivados** de cada
variación (ver §4).

---

## 3. Las dos perillas que mueve el motor

Para una sesión de una semana, el motor decide:

1. **Qué peldaño (estructura/especificidad)** → según la **posición en el macro**:
   - Fases tempranas (base / build temprano) → peldaños **fragmentados** (`6×8'`).
   - Acercándose a la prueba (build tardío / pico) → peldaños **continuos/específicos** (`2×25'`, `50'`).
   - *Principio:* general→específico, fragmentado→continuo (literatura de especificidad).

2. **Cuánto volumen** → según el **tipo de semana** (factor que el motor YA tiene):
   - CARGA 1.0 · IMPACTO 1.15 · REC 0.5 · taper ~0.5.
   - En deload/taper: **bajar volumen, mantener intensidad** (peldaño de menos volumen, misma zona) — literatura confirmada.

> Ej. build sem.1 → peldaño fragmentado, volumen normal (`6×8'`). Build sem.4
> (deload) → peldaño fragmentado de menos volumen. Pico → peldaño continuo (`2×25'`).
> Semana de carrera → continuo pero recortado.

---

## 4. Qué necesita el motor de cada variación (metadatos de selección)

El motor **selecciona** la variación cuyos metadatos encajan con el objetivo de la
semana. No escala nada (los peldaños ya existen, los creó el entrenador). Por cada
variación necesita, derivables de la `structure`:

| Metadato | De dónde | Uso en la selección |
|---|---|---|
| `discipline`, `zone`, `objective`, `level` | bloque | Filtro de la familia (nivel del atleta) |
| **TSS / volumen estimado** | `target_*` + `summarizeWorkload` | Casar con el target de carga de la semana |
| **Continuidad** (nº de intervalos / fragmentación) | contar `repeat`/`interval` en `structure` | Casar con la especificidad de la fase |
| `variation_index` | workouts | Orden/desempate dentro de la familia |

→ **`variation_index` se CONSERVA y se formaliza** como orden de la escalera (no se
elimina; era lo que codifica la progresión estructural). Para los bloques sin
parsear, la continuidad se infiere de la descripción o queda como "no rankeable".

---

## 5. La foto global del sistema (verificada en código)

```
Atleta (athlete_discipline_levels, current_ctl, weekly_hours_target, modality)
  └→ MACRO → fases (base/build/peak/taper) · PHASE_VOLUME_FACTOR (.85/1.0/.9/.5)
      └→ MESO → semanas CARGA/IMPACTO/REC · target_tss · intensity_mult (1.0/1.15/.7)
          └→ FOTO → sesiones por (zona × disciplina × semana)
              └→ MICRO-PIPELINE → hoy: filtra candidatos por DISCIPLINA, LLM elige
                  └→ workout_assignments (calendario)
```

**El motor YA es dueño de la progresión temporal** (factores de fase/micro/taper).
Hoy lee del catálogo solo: `target_duration_seconds`, `discipline`, `zone`, `level.n`.
**No** usa `progression_rules` ni `variation_index` (los fetchea y los descarta).

**El cambio:** el micro-pipeline pasa de "filtrar por disciplina y que el LLM elija"
a **seleccionar el peldaño** por `(nivel del atleta) × (target de carga + continuidad de la fase)`.

---

## 6. Cambios concretos en el micro-pipeline

1. **Filtrar la familia por nivel del atleta** (hoy no lo hace): un N6 recibe bloques de su nivel, no de todos.
2. **Seleccionar el peldaño** dentro de la familia: elegir la variación cuyo `(TSS, continuidad)` mejor case con `(target_tss de la semana, especificidad de la fase)`.
   - Determinista (motor pone el *cuánto* y el *qué peldaño*); la IA solo redacta la sesión y la coloca en el día. ← criterio del entrenador (mantener determinismo).
3. La IA recibe el peldaño elegido **como ejemplo/plantilla**; no inventa cargas.

**Mapa fase → continuidad** (regla determinista a calibrar con el entrenador):
base → peldaños fragmentados · build → mezcla, subiendo · peak → continuos/específicos · taper → continuo recortado.

---

## 7. Reglas deterministas del motor (literatura)

Números para calibrar (encajan con los factores que ya existen):
- **Rampa CTL: 5-8 TSS/semana** (no la "regla del 10%" SEMANAL, desacreditada). [TrainingPeaks/Coggan; Buist 2008, PMID 17940147]
  - **OJO con la unidad, y esta línea la tenía mal.** Citaba a Frandsen 2025 (PMID 40623829) como
    quien desacredita "la regla del 10%", y ese estudio dice casi lo contrario. Lo que desacredita
    es el 10% **semanal** y el ACWR; lo que su conclusión RECOMIENDA es un corte **por sesión** por
    debajo del 10% (*"a session-specific cut-off below 10%"*). En su cohorte de 5.205 corredores y
    588.071 sesiones, la categoría de referencia —la de menor tasa de lesión por sobreuso— es
    «regresión o progresión hasta +10%» de una sesión frente a la más larga de los 30 días previos,
    y las bandas superiores suben (>10-30%: HRR 1,64 [1,31-2,05]; >100%: 2,28 [1,50-3,48]).
  - Quien está desacreditado es el 10% SEMANAL, por el único ECA que lo probó: Buist et al. 2008,
    n=532 corredores noveles, 20,8% vs 20,3% de lesionados (p=0,90).
  - Consecuencia para el catálogo: el eje de volumen de una celda ES un escalón por sesión, así que
    le aplica el hallazgo de Frandsen, no el desmentido de Buist. Ver `DEFAULT_STEP_RATIO` en
    `lib/workouts/cell-matrix.ts`.
  - **El escalón se fija POR NIVEL** (`STEP_RATIO_BY_LEVEL`, N1..N10, mismo fichero) y hoy está
    uniforme al +10% de la literatura. Al lado, medidas y listas para elegir, las dos calibraciones
    del entrenador: su catálogo en este mismo eje (peldaño→peldaño dentro de la celda, +14,3% de
    mediana sobre 987 transiciones que suben) y su calendario (`LADDER_DOCTRINE.volumeStepRatio`,
    ×1,20 semana a semana). **La decisión de cuál manda es del entrenador**; el código expone las
    tres con su cita y no elige. Reejecutable: `scripts/tmp-medir-escalon-volumen-por-nivel.ts`.
- **Carga 2:1 / 3:1**; **deload −40-60% volumen, mantener intensidad**. (factor REC 0.5 encaja)
- **Taper 8-14 días, −41-60% volumen, mantener intensidad** → +2.6-3% rendimiento. [PLOS 2023; Mujika/Bosquet]
- **Secuenciación: 48h entre HIT, 2-4 HIT/sem**; clave pronto, larga/brick finde, brick antes de día fácil.
- **Distribución polarizada 80/20** (Seiler) → implica catálogo con Z1-Z2 (hoy vacío, §9).

---

## 8. Código muerto a eliminar (inventario verificado)

| Item | Veredicto |
|---|---|
| `getVariationFor()` (`variation-cache.ts`) | **MUERTO** — nunca llamado. Eliminar. |
| Tabla `workout_variations` + escritura del cache (`generateAllVariations`) | **HUÉRFANA** — se escribe, nunca se lee. Eliminar escritura (drop tabla en fase posterior). |
| Duplicado `workouts.structure` | **MUERTO en escritura** — simplificar lecturas a `workout_blocks.structure`. |
| `progression_rules` + `resolveBlockFor` + `block-detail-progression-pane` + `progression-editor` + `/api/ai/propose-progression` | Activa solo en UI; huérfana en planificación. **Se deprecia** — la escalera + el motor la reemplazan. |
| **`variation_index`** | ⚠️ **NO se elimina** — es la escalera de progresión. Se conserva y se formaliza. |

---

## 9. Hueco del catálogo (PARKEADO)

Cobertura real: el Excel solo tiene **calidad Z3-Z8**. Falta **Z1-Z2** (base aeróbica:
recovery, rodaje, long, nado suave) en las 3 disciplinas → **0 bloques**, y **ciclismo
Z4/Z5** casi vacío. El motor no puede llenar un día "Z2 rodaje" sin esos bloques.
**Decisión diferida por el entrenador.** No se actúa ahora.

---

## 10. Plan de implementación por fases

| Fase | Qué | Riesgo |
|---|---|---|
| **P1** | Eliminar código muerto seguro: `getVariationFor`, cache `workout_variations`, simplificar coalesce de `structure` | Bajo |
| **P2** | Micro-pipeline: filtrar familia por **nivel** del atleta | Medio |
| **P3** | Micro-pipeline: **seleccionar el peldaño** por (TSS objetivo + continuidad de fase). Requiere derivar `continuidad` de la `structure` y el mapa fase→continuidad | Medio-alto |
| **P4** | Formalizar reglas del motor §7 donde falten; deprecar UI de progresión por bloque + drop columnas/tabla huérfanas | Medio-alto |
| **(Diferido)** | Cubrir hueco Z1-Z2 del catálogo (§9) | — |

**Verificación tras cada fase:** `tsc` 0 · `npm test` · `eval:integration` · sin commit (lo decide el coach).

---

_Valida este modelo (escalera + dos perillas) y arrancamos por la Fase 1._
