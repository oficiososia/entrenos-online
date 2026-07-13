# Reparto de intensidad ESPECÍFICO POR DISCIPLINA

Capa del motor de periodización que diferencia el reparto de zonas por disciplina
(natación / ciclismo / carrera) para el **mismo** atleta. Se aplica SOBRE el % de
la metodología (Cejuela) y sobre la capa de distancia (`phase_sequence_factor`),
sin tocarlas: solo redistribuye **dentro de cada banda** de zona y modula la
**frecuencia de sesiones de calidad** por disciplina.

Implementación: `lib/periodization/foto-fill.ts`
(`DISCIPLINE_ZONE_BIAS` + `DISCIPLINE_QUALITY_FREQ`).

## Por qué (la foto plana miente)

Sin esta capa, las 3 disciplinas reciben una distribución de zonas casi idéntica
(mismo % → mismo reparto). Un entrenador NO entrena igual los tres deportes: cada
uno tiene un coste musculo-esquelético y un perfil de recuperación distintos.

## Doctrina y evidencia (brief 2026-07)

> **Aviso de rigor**: NO existe una tabla validada de "% de zona por disciplina"
> para triatletas (el único dato observacional, Falk Neto 2021, describe a
> recreativos que lo hacían *mal*: demasiada Z3 en bici/carrera). Por tanto la
> **DIRECCIÓN** está anclada en fisiología [evidencia limitada]; las **MAGNITUDES**
> son de ingeniería, conservadoras y calibrables [heuristica].

### Ciclismo — el "motor aeróbico"
- Concéntrico, sin impacto → **menos daño muscular y recuperación más rápida** que
  la carrera. `[evidencia]` Chan et al. 2021 (*Phys Ther Sport*, RCT de
  recuperación: el ciclismo recupera mejor que la carrera). El bajo impacto habilita
  **volúmenes altos de baja intensidad** (Solli et al. 2017, *Front Physiol*, esquí
  de fondo élite ~88-91% LIT como arquetipo).
- **Dirección**: cargar el **Z2 largo** (endurance) sobre el Z1-recuperación; VO2
  **neutro** en esta capa (la banda alta la modula la DISTANCIA, no la disciplina —
  el ciclismo tolera VO2 y se recupera rápido).

### Carrera — dosificar el impacto
- Excéntrico + impacto → **−16% de fuerza voluntaria a 24 h**, sin recuperar del
  todo hasta el día 4 (`[evidencia]` Coratella et al. 2024, *EJAP*). Es el segmento
  con **58-72% de las lesiones** del triatleta (`[evidencia]` Andersen et al. 2022,
  revisión sistemática). Techo de volumen en corredores ~60 km/sem
  (Rasmussen 2013; Nielsen *Run Clever* 2018).
- **Dirección**: concentrar la calidad en **umbral (Z3/Z4)**, **recortar la banda
  alta (Z5+ VO2/anaeróbico de alto impacto)** y **reducir la FRECUENCIA** de
  sesiones de calidad (protección de apilamiento de impacto).

### Natación — bajo coste, límite técnico
- Bajo impacto/coste sistémico → **tolera más frecuencia** de sesiones sin el mismo
  riesgo. Su cuello de botella es **técnico/fatiga previa**, no la recuperación
  muscular. TID piramidal por volumen (Z1 dominante). `[evidencia limitada]`
  González-Ravé et al. 2021 (*IJSPP*, revisión de TID en natación élite).
- **Dirección**: **piramidal por volumen** (énfasis Z1); VO2 **neutro** (no subir
  Z5+ por encima de las otras); **más frecuencia** de calidad (bajo coste).

### Interferencia (regla de secuenciación, la impone `session-scheduler.ts`)
- Fatiga residual entre sesiones duras (AMPK ≥3 h; ≥6 h recomendado) `[evidencia]`
  (revisión de entrenamiento concurrente 2024). Una sesión dura de bici altera la
  mecánica de la carrera posterior. → **máx. 1 dura (Z4+)/día**, ≥48 h entre duras
  de la misma disciplina, **no** dos duras de disciplinas distintas el mismo día,
  natación en fresco.

## Tablas (calibración actual, `foto-fill.ts`)

`DISCIPLINE_ZONE_BIAS` (multiplicador de peso por banda; 1.0 = neutro):

| Disciplina | Z1 | Z2 | Z3/Z4 (mid) | Z5+ (high) |
|---|---|---|---|---|
| ciclismo | 0.90 | **1.15** | 1.00 | 1.00 |
| carrera | 1.00 | 1.00 | **1.10** | **0.85** |
| natación | **1.15** | 1.05 | 1.00 | 1.00 |

`DISCIPLINE_QUALITY_FREQ` (multiplicador de nº de sesiones de calidad):

| Disciplina | Factor |
|---|---|
| natación | **1.20** |
| ciclismo | 1.05 |
| carrera | **0.80** |

Ambas capas son desactivables (`() => 1`) y sobreescribibles por intención
explícita del coach (pillar C, futuro).

## Fuentes
- Chan HCK et al. 2021. *Moderate intensity cycling is better than running on the recovery of eccentric exercise-induced muscle damage.* Phys Ther Sport. doi:10.1016/j.ptsp.2021.05.010
- Coratella G et al. 2024. *Downhill running increases markers of muscle damage…* Eur J Appl Physiol 124:1875-1883. doi:10.1007/s00421-023-05412-z
- Andersen CA et al. 2022. *A Systematic Review of Long-Distance Triathlon Musculoskeletal Injuries.* (PMC8884864)
- Nielsen RO et al. 2018. *Progression in Running Intensity or Volume… Run Clever.* PMID:29895234
- Solli GS, Tønnessen E, Sandbakk Ø 2017. *The Training Characteristics of the World's Most Successful Female Cross-Country Skier.* Front Physiol 8:1069. doi:10.3389/fphys.2017.01069
- González-Ravé JM et al. 2021. *Training Intensity Distribution… in Elite Swimmers: A Systematic Review.* IJSPP 16(7):913-926. doi:10.1123/ijspp.2020-0906
- Seiler S 2010. *What is best practice for training intensity and duration distribution…* IJSPP 5(3):276-291.

> Contra-uso: NO usar Aoyagi et al. 2021 (intensidad en COMPETICIÓN, no
> entrenamiento) ni la cifra "20-30% vs 10-15% de daño" (sin fuente primaria
> verificable) como plantilla de prescripción.
