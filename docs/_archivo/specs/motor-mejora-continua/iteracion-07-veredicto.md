# Veredicto del juez experto — Iteración 07 (rúbrica v1)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla: ECO moneda, VT1=Z2/VT2=Z4,
> ~88/10/2 por tiempo) + auditor de producto.
> Batería: 12 planes generados 2026-07-12 (`iteracion-07-gates.json`), BD dev `nlxoxzvtykvjuzbwkubs`.
> Método: SQL directo (profundidad completa en im-ancla, maratón, diez-k, sprint-novato, oly-diales,
> edge-mantenimiento; resto medio + spot-checks) + lectura del fix único en `createCatalogAssignments`
> (scripts/eval/build-plans.ts:184-316) y del consumidor de la carga (fetch-foto-core.ts:562-680).
> Los 12 `assignments.created` + los per-week counts casan con la BD → la BD ES la corrida it07.
> Todo descuento lleva `[CONFIRMADO]`; lo no verificable se marca `[PLAUSIBLE]` y no descuenta.
> Rúbrica v1 SIN cambios → scores comparables con it01 (71), it02 (86), it03 (88), it04 (88),
> it05 (88.5), it06 (89.5).

## Delta vs it06

Fix ÚNICO de it07: **`planned_tss` PONDERADO por duración×IF² por sesión** (antes `target_tss/nSess`
plano). Verificado HOY contra BD y código frescos:

| # | Fix it07 | Estado | Evidencia fresca [CONFIRMADO] |
|---|---|---|---|
| **1** | **`planned_tss` ponderado (dur×IF²) reparte el `target_tss` del microciclo entre sesiones — mata el P2·D4 "uniforme dentro de la semana" de it06** | **LOGRADO en su efecto declarado, con un coste nuevo (ver hallazgo #1)** | it06 tenía **9×53 idénticas**; it07 im-ancla semana 1 = **8 valores distintos** (14…76). El gradiente es **físicamente coherente**: semana IMPACTO 04-27 → bici Z4 **219** > bici Z2 138 > bici Z1 85 > carrera Z3 83 > carrera Z2 63 > carrera Z1 39 > natación Z3 33 > natación Z2 25 > **natación Z1 15**. Cross-disciplina bici>carrera>natación por horas; dentro de disciplina más zona = más TSS. Casa clavado con el ejemplo del brief (bici Z4≈219, natación Z1≈15). build-plans.ts:225-232, 285-292 |
| **2** | **Suma semanal ≈ `target_tss`** | **SOLO cuando el catálogo resuelve el 100%** | Maratón (**0 unresolved**): sum = target **exacto** semana a semana (295=295, 360=360, 437≈436, 583≈584…). Confirma que **la fórmula es correcta**: la normalización por peso reparte todo el target si todas las sesiones existen. |

**Score por dimensión, it05 → it06 → it07**: D1 14.4→14.4→**14.4** · D2 14.1→14.1→**14.1** ·
D3 13.5→13.4→**13.4** · D4 12.9→13.4→**13.5** (+0.1: coherencia intra-semana, capada por catálogo y
compensada por el nuevo coste de infra-representación) · D5 8.8→8.8→**8.8** · D6 8.5→8.5→**8.5** ·
D7 8.6→8.9→**8.9** · D8 7.8→7.9→**7.9**.

**Lectura honesta**: el fix hace EXACTAMENTE lo que prometía en su capa (dosis por sesión coherente), y
en los escenarios que resuelven limpio (maratón, diez-k: 0 unresolved) queda **impecable** (coherente +
suma exacta). PERO **no es el +0.5 limpio que it06 proyectó**: la ponderación, al concentrar carga en las
sesiones pesadas, **agranda el infra-tiro de la suma semanal** en las semanas de carga (im-ancla 525→**423**
= 81%, vs it06 91%) y, en el peor caso, **invierte la onda a nivel de suma-de-sesiones** (edge-mant IMPACTO
199 < CARGA 232). Todo esto vive en la **capa de detalle** (el `planned_tss` por asignación); la carga
semanal que ve el coach lee `eco_planned ?? target_tss` (fetch-foto-core.ts:670), **independiente de la
suma de asignaciones** → la onda mostrada sigue correcta. Neto: **D4 +0.1**, resto plano.

### Verificación de gates por muestreo (juez.md §Método 5)

- **12/12 `pass=true`**. Verifico 3 guardas por SQL directo, todas **[]**:
  - **Z5-Z8 en pico de larga (P0 de it01)**: en `microcycle_zone_targets` de fase pico (phase_id=3) de los
    5 planes long = **[]**; Y en workouts asignados (join `workout_blocks.zone`) en pico de los 5 = **[]**.
    El P0 sigue muerto en las 2 capas (targets + enlace a catálogo). El fix de planned_tss no lo tocó ✓.
  - **REC sin HIT**: Z5-Z8 asignados en microciclos REC/RECU de los 12 = **[]** ✓.
- **Honestidad de la carga real**: 1125 asignaciones, **0 con `actual_tss`** → `tss_real`/`eco_real` null,
  `planned_load_is_estimate=true` (código fetch-foto-core.ts:587-628, verificado por el input) ✓.
- **Punto ciego de gate (persiste it06)**: ningún gate mide la **suma-de-sesiones vs target_tss** ni la
  **variedad de contenido** → el hallazgo #1 (infra-tiro/inversión) y el residual de catálogo pasan en verde.

---

## Score

| Escenario | D1/15 | D2/15 | D3/15 | D4/15 | D5/10 | D6/10 | D7/10 | D8/10 | Total /100 |
|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 15 | 15 | 14 | 14 | 9 | 9 | 9 | 8 | **93** |
| im-justo | 14 | 14 | 14 | 13 | 9 | 8 | 9 | 8 | **89** |
| half-limitador | 15 | 14 | 13 | 14 | 9 | 9 | 9 | 8 | **91** |
| oly-diales | 15 | 14 | 13 | 14 | 8 | 9 | 9 | 8 | **90** |
| sprint-novato | 14 | 14 | 13 | 13 | 9 | 8 | 8 | 8 | **87** |
| maraton | 15 | 14 | 14 | 14 | 9 | 9 | 9 | 8 | **92** |
| diez-k | 14 | 14 | 13 | **14** | 9 | 9 | 9 | 8 | **90** |
| bici-fondo | 15 | 14 | 13 | 13 | 9 | 8 | 9 | 8 | **89** |
| duatlon | 15 | 14 | 14 | 14 | 9 | 9 | 9 | 8 | **92** |
| edge-im-8s | 12 | 14 | 13 | 13 | 9 | 8 | 9 | 7 | **85** |
| edge-sin-datos | 15 | 14 | 13 | 13 | 8 | 7 | 9 | 8 | **87** |
| edge-mantenimiento | 14 | 14 | 14 | 13 | 9 | 9 | 9 | 8 | **90** |
| **Media** | **14.4** | **14.1** | **13.4** | **13.5** | **8.8** | **8.5** | **8.9** | **7.9** | **89.6 / 100** |

**Score global: 89.6/100 (↑ +0.1 vs it06 89.5 · it05 88.5 · it04 88.3 · it03 87.8 · it02 86 · it01 71).**
El más alto de la serie por un pelo. El único mover de escenario es **diez-k 89→90** (D4 13→14): es el
escenario que resuelve LIMPIO (0 unresolved), donde la coherencia por sesión aterriza entera sin el coste
del infra-tiro. **P0=0, P1=0** → se **mantiene** la racha limpia (it03, it04, it06; it05 la rompió, it07 no).
**GOAL (≥90 con 0 P0/P1) NO cumplido**: falta cruzar 90 y el fix no dio el empujón. La mitad "0 P0/P1"
SÍ se satisface.

---

## Hallazgos

### P0 — Ninguno
Z5+ en pico de larga sigue muerto en targets Y en workouts asignados (fase pico de los 5 planes long:
Z5-Z8 = [] en ambas capas). El fix de planned_tss no lo alteró.

### P1 — Ninguno
El fix no rompe ningún plan a ojos de un coach: la estructura (fases/taper/deload), las zonas, el
calendario y la honestidad se mantienen. El coste del fix (abajo) es de capa de detalle, no de plan.

### P2

**[P2] [D4/D8] La ponderación agranda el infra-tiro de la suma-de-sesiones y puede INVERTIR la onda a nivel de detalle (NUEVO, efecto del fix).**
- Evidencia [CONFIRMADO]: `perSessionTss = round(microTss·wSess/totalW)` normaliza por el peso de TODAS las
  sesiones prescritas (numerador incluye las no resueltas), pero **solo inserta las resueltas**
  (build-plans.ts:281-292) → la suma insertada = `microTss · (peso resuelto / peso total)`. Como las no
  resueltas caen en coordenadas PESADAS (bici Z3/Z4 en pico, natación Z4), el agujero se concentra en las
  semanas duras: im-ancla semana 1 **525→423 (81%)** vs it06 **91%**; fase pico **72%** (646→468). El caso
  extremo: **edge-mant IMPACTO 199 < CARGA 232** (la semana de más carga suma MENOS que la anterior a nivel
  de asignaciones, porque su sesión de impacto es un hueco de catálogo). it06 (división plana) preservaba el
  orden [PLAUSIBLE por su mecánica documentada: todas las sesiones iguales]; it07 lo invierte [CONFIRMADO].
- **Mitigante fuerte**: la carga semanal que ve el coach lee `eco_planned ?? target_tss`
  (fetch-foto-core.ts:670), calculada desde `plan_volume × zone%` — **independiente de la suma de
  asignaciones**. La onda mostrada, PMC/ramp/ACWR y la columna TSS NO se ven afectadas. El infra-tiro solo
  aflora si se suman a mano las sesiones del calendario. Es la capa de detalle, no la de producto.
- Fix (barato): normalizar por el peso de las sesiones **resueltas** (denominador = `totalW` recomputado
  solo sobre lo que se inserta) → la suma vuelve a ≈ target y la onda deja de invertirse; el hueco de
  catálogo se refleja como sesiones ausentes, no como dosis encogida.

**[P2] [D4/D6] ~10% sin resolver + base con 1 workout/nivel = residual de variedad (LÍMITE DE CATÁLOGO, pausado por decisión del usuario).**
- Evidencia [CONFIRMADO]: la semana IMPACTO 04-27 de im-ancla prescribe 12 sesiones (bici Z1-Z4, carrera
  Z1-Z3, natación Z1-Z4) pero solo 10 resuelven — faltan **bici Z3** y **natación Z4** del catálogo (los
  huecos ya conocidos de it06). im-ancla 26 unresolved, half 26, oly 10. El motor hace **lo máximo alcanzable**
  con el contenido existente. NO lo penalizo como bug nuevo (catálogo pausado esperando bibliotecas reales)
  — lo mantengo como el límite CONOCIDO de D4, igual que en it06.
- Fix (fuera de esta iteración): poblar bici Z3/Z4/Z5 y natación Z3/Z4 por nivel, y base Z1/Z2 con ≥2 variantes.

**[P2] [D8] Enlace a catálogo eval-only + 4 migraciones sin commitear (PERSISTE it05/it06).**
- Evidencia [CONFIRMADO]: `resolveCatalogWorkout`/`createCatalogAssignments` solo los importa
  `scripts/eval/build-plans.ts` → D4 se mide contra una capa que **ningún coach recibe en producción**.
  git: 4 `??` (`plan_warnings`, `fix_cejuela_*` ×3) aplicadas a BD, no versionadas.
- Fix: llevar el enlace a producción o declarar D4 "demostrado en harness" en la rúbrica; commit de las 4 migraciones.

**[P2] [D8] El `planned_tss` por sesión es una ASIGNACIÓN del target, no el `estimated_tss` del workout (menor, defensible).**
- Evidencia [CONFIRMADO]: `perSessionTss` deriva del `target_tss` semanal repartido por peso, no de la
  estructura del workout concreto asignado (que tiene su propio `estimated_tss`). Un coach que abra la sesión
  "bici Z4 · 219 TSS" ve la DOSIS que la periodización quiere en ese hueco, que puede diferir del TSS nominal
  del template del catálogo. Es coherente con it06 (que también asignaba target/nSess, no el nominal) → no es
  regresión; es la doctrina "la periodización manda la dosis, el catálogo es plantilla". Sin doc en
  docs/metodologias que lo explicite. Fix: documentar la ponderación dur×IF² y su semántica.

**[P2] [D3] bici-fondo (banda `all`) lleva ~algo de Z5+ en específico/pico (PERSISTE it04/it05/it06).**
- Evidencia [PLAUSIBLE, heredado]: el motor no especializa `custom`/`all`. No re-verificado en profundidad.
  Fix: brief de especificidad para `custom`.

**[P2] [D8] UI/foto sin pasada visual (PERSISTE, 7ª iteración solo en código).**
- ≈, 3 estados de celda, filas PLANEADO/REAL, `plan-day-calendar.tsx` verificados en CÓDIGO, no en render.
  Con el nuevo `planned_tss` por sesión coherente, conviene confirmar cómo pinta la dosis por día.

### Lo que SÍ está a nivel (con evidencia [CONFIRMADO])

- **Estructura macro (D1)**: taper por tier — im-ancla (A) 2 sem AJUSTE (437→262), maratón (B) 1 sem AJUSTE
  (172), diez-k (C) sin fase descarga (train-through, acaba en REC). Mantenimiento real (edge-mant: 3 mesos
  IDÉNTICOS 189/231/277/123, phase 6, sin rampa inter-meso).
- **Onda de carga (D2)**: rampa intra-meso (im-ancla 525→601→678→776), deload real (REC ≈43% del IMPACTO,
  recorte ~57%), pico único por meso, pico reduce volumen vs específico (951 pico < 1043 específico).
- **Zonas (D3)**: long pico SIN Z5+ (2 capas); REC sin Z4+.
- **Sesiones/objetivo (D4)**: `planned_tss` por sesión ahora coherente (dur×IF²), suma exacta cuando resuelve
  (maratón). Enlace a workout real por sesión con objetivo derivado.
- **Individualización (D6)**: dial `volume_vs_intensity −0.7` recorta horas (oly work-weeks media 8.40h/10h =
  budget 0.84); niveles mueven horas/sesiones.
- **Honestidad (D7)**: 0 `actual_tss` → carga real null (no inventada); `eco_planned` intacto; ≈ mantenido.

---

## Top fixes para la siguiente iteración

Ordenados por (impacto en score ÷ esfuerzo):

1. **Normalizar `planned_tss` por peso RESUELTO** (D4/D8, el P2 nuevo): recomputar `totalW` solo sobre las
   sesiones que se insertan → la suma vuelve a ≈ target y desaparece la inversión de onda (edge-mant). Barato
   (una línea de recuento). Deshace el único coste del fix de it07.
2. **Commit de las 4 migraciones** (D8): trivial, cierra un P2 que arrastra desde it01.
3. **Decidir el estatus de D4**: llevar `resolveCatalogWorkout` a producción, o declarar formalmente D4 como
   "demostrado en harness" en la rúbrica. Hoy la mitad de D4 se mide contra una capa que el coach no recibe —
   y **ese es el techo real que bloquea el 90**.
4. **Documentar la ponderación dur×IF²** en docs/metodologias (D8): qué es `planned_tss` por sesión (dosis
   de la periodización, no TSS del template) y por qué se pondera así.
5. **Gate de suma-de-sesiones vs target y de variedad** (deuda de medición): "‖Σ planned_tss − target_tss‖
   acotado salvo unresolved" y "≥K workouts distintos" — para que el infra-tiro/inversión y el residual de
   catálogo no pasen en verde.
6. **Brief de especificidad para `custom`/banda `all`** (D3): recortar Z5+ en un fondo aeróbico.
7. **(Bloqueado por decisión del usuario) contenido de catálogo**: bici Z3/Z4/Z5, natación Z3/Z4 por nivel,
   base Z1/Z2 con ≥2 variantes. **Es el techo real de D4 y de cruzar 90** — sin contenido, los ajustes de
   motor ya casi no dan margen. Pausado esperando bibliotecas reales.

## Deuda de medición

1. **Sin gate de suma-de-sesiones vs target_tss ni de variedad**: el infra-tiro (81% en semanas de carga,
   72% en pico) y la inversión de onda de edge-mant pasan con 12/12 verde. Falta acotar
   "Σ planned_tss ≈ target_tss (salvo unresolved contabilizado)".
2. **`eco_real`/`eco_planned` no auditables en SQL**: se calculan on-the-fly en fetch-foto. Verifiqué la
   HONESTIDAD por el input (`actual_tss`=0 en los 1125 → null garantizado) y la NO-rotura de `eco_planned`
   (aislado en :562-576, inputs `plan_volume`+`zone_targets` poblados), pero la magnitud ECO exacta queda
   [PLAUSIBLE].
3. **Enlace a catálogo eval-only**: D4 medido fuera de producción (persiste it05/it06).
4. **Determinismo solo 1×**: `determinismOk=true` únicamente en im-ancla; el resto `null`.
5. **UI sin pasada visual** (7ª it): foto/banner/≈/3 estados/dosis-por-día verificados en código, no en render.
6. **`available_days` "desconocido" irrepresentable** (NOT NULL default 1-7) y **modality CHECK↔TS**
   (`duathlon` irrepresentable) — hallazgos de modelado del propio harness, persisten desde it01.
