# Veredicto del juez experto — Iteración 06 (rúbrica v1)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla: ECO moneda, VT1=Z2/VT2=Z4,
> ~88/10/2 por tiempo) + auditor de producto.
> Batería: 12 planes generados 2026-07-12 (`iteracion-06-gates.json`), BD dev `nlxoxzvtykvjuzbwkubs`.
> Método: SQL directo (profundidad completa en im-ancla, sprint-novato, edge-mantenimiento, oly-diales,
> diez-k; resto medio + spot-checks) + lectura de código de los 3 fixes (resolve-catalog-workout.ts,
> createCatalogAssignments en scripts/eval/build-plans.ts, fetch-foto-core.ts:578-628) y las regresiones.
> Los 12 `assignments.created` del JSON casan al dígito con el conteo en BD → la BD ES la corrida it06.
> Todo descuento lleva `[CONFIRMADO]`; lo no verificable se marca `[PLAUSIBLE]` y no descuenta.
> Rúbrica v1 SIN cambios → scores comparables con it01 (71), it02 (86), it03 (88), it04 (88), it05 (88.5).

## Delta vs it05

Los 3 fixes declarados de it06 (variedad, progresión de carga, honestidad de la carga real),
verificados HOY contra BD y código frescos:

| # | Fix it06 | Estado | Evidencia fresca [CONFIRMADO] |
|---|---|---|---|
| **1** | **VARIEDAD: rotación por `variationSeed` en vez de clonar el menor workoutId (mata el P1 de monotonía it05)** | **RESUELTO como P1, residual = límite de catálogo** | Workouts DISTINTOS por plan **≈2×**: im-ancla **9→15**, maratón **4→13**, bici-fondo **4→19** (oly 27, duatlón 23). Repetición MÁX **baja**: im-ancla **36→24**, maratón **33→28**, bici-fondo **30→17**. El residual (máx 24-31) es de CONTENIDO no de lógica: los workouts más repetidos caen en tiers `(disc,zona,nivel,objetivo)` con **1 solo workout** en el catálogo (natación Z2 L6 obj5: `tier_dzlo=1`; carrera Z1 L5 obj2: `tier_dzlo=1`) → `seed % 1 = 0`, rotar no crea variedad donde no hay. Donde hay contenido rota (carrera Z4: 300 workouts, 10 en la coordenada). `pickRotating` (resolve-catalog-workout.ts:40-45) correcto |
| **2** | **PROGRESIÓN: `planned_tss = target_tss del microciclo / nº sesiones`** | **RESUELTO (cierra el P2 "planned_tss null 100%" de it05)** | `planned_tss` **NO-null en el 100%** de las 1123 asignaciones (it05: null 100%). im-ancla per-sesión SUBE dentro del meso (**53→60→68→78**) y BAJA en REC (**55**) y taper (**73→44**); la suma semanal sigue a `target_tss`. build-plans.ts:256-258 |
| **3** | **HONESTIDAD: `tss_real`/`eco_real` solo con `actual_tss` REAL; `planned_load_is_estimate` sigue true (revierte el P2-alto de it05)** | **RESUELTO** | **0 `actual_tss`** en los 12 planes (nada completado) → `hasActual=false` → `tss_real=null` (it05: 0 forzado), `eco_real=null`, `planned_load_is_estimate=true` (mantiene el ≈). fetch-foto-core.ts:587-628. `eco_planned` NO se toca (está aislado en :562-576, no depende de asignaciones) → la foto de carga PLANEADA sigue viva |
| — | migraciones sin commitear | **PERSISTE (estable)** | git: 4 `??` (`plan_warnings`, `fix_cejuela_*` ×3) igual que it04/it05 |

**Score por dimensión, it04 → it05 → it06**: D1 14.1→14.4→**14.4** · D2 14.1→14.1→**14.1** ·
D3 13.5→13.5→**13.4** · D4 12.8→12.9→**13.4** (variedad×2 + progresión + planned_tss, capado por catálogo) ·
D5 8.8→8.8→**8.8** · D6 8.3→8.5→**8.5** · D7 8.9→8.6→**8.9** (recupera la honestidad de la carga real) ·
D8 7.9→7.8→**7.9** (≈ restaurado + planned_tss, migraciones sin commit persisten).

**Lo grande de it06 es que CIERRA las dos heridas de it05 sin abrir ninguna P1**: el P1 de monotonía baja
a P2 (residual de contenido, con la carga ya progresando) y el P2-alto de "carga REAL mentida" se revierte.
D4 sube **+0.5** (lo máximo alcanzable sin contenido nuevo) y D7 recupera **+0.3**. Aparece un **P2 nuevo**
menor (planned_tss uniforme dentro de la semana). El neto: **0 P0 / 0 P1** — se **restaura** la racha limpia
que it05 había roto.

### Verificación de gates por muestreo (juez.md §Método 5)

- **12/12 `pass=true`** → verifico 2 PASS por SQL directo:
  - `highZoneLongPeakWeeks=0` / `z5TimeCeilingWeeks=0`: Z5-Z8 en fase `pico` (phase_id=3) de los 5 planes long,
    **en targets** (`microcycle_zone_targets`) = **[]** Y **en workouts asignados** (join a `workout_blocks.zone`)
    = **[]** → el P0 de it01 sigue muerto en las 3 capas (targets, sesiones, enlace a catálogo). El fix de
    honestidad NO lo tocó ✓.
  - `recWeeksWithHit=0`: Z4-Z8 con sesiones en TODOS los microciclos tipo `REC` de los 12 = **[]** ✓.
- **`planWarnings`/`missingExpectedWarnings`**: los 6 avisos esperados casan 1:1 en `plan_warnings`
  (oly `dial_fuera_doctrina`, diez-k `sin_taper_train_through`, edge-im8s + im-justo `ventana_insuficiente`,
  edge-sindatos `horas_asumidas`+`nivel_asumido`, edge-mant `sin_evento`) ✓.
- **Punto ciego de gate (persiste de it05)**: ningún gate mide **variedad de contenido** ni la **uniformidad
  de planned_tss** → los dos hallazgos D4 de esta iteración pasan con 12/12 verde.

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
| diez-k | 14 | 14 | 13 | 13 | 9 | 9 | 9 | 8 | **89** |
| bici-fondo | 15 | 14 | 13 | 13 | 9 | 8 | 9 | 8 | **89** |
| duatlon | 15 | 14 | 14 | 14 | 9 | 9 | 9 | 8 | **92** |
| edge-im-8s | 12 | 14 | 13 | 13 | 9 | 8 | 9 | 7 | **85** |
| edge-sin-datos | 15 | 14 | 13 | 13 | 8 | 7 | 9 | 8 | **87** |
| edge-mantenimiento | 14 | 14 | 14 | 13 | 9 | 9 | 9 | 8 | **90** |
| **Media** | **14.4** | **14.1** | **13.4** | **13.4** | **8.8** | **8.5** | **8.9** | **7.9** | **89.5 / 100** |

**Score global: 89.5/100 (↑ vs it05 88.5 · it04 88.3 · it03 87.8 · it02 86 · it01 71).** El más alto de la
serie. it06 no gana capacidad nueva — **paga la deuda de it05**: la monotonía deja de ser P1, la carga por
sesión progresa de verdad y la foto vuelve a ser honesta. **P0=0, P1=0** → se **restaura** la racha limpia
(it03+it04 eran 0/0; it05 la rompió). **GOAL (≥90 con 0 P0/P1) NO cumplido por un pelo de score** (<90),
pero la mitad "0 P0/P1" SÍ se satisface; falta cruzar 90 y encadenar 2 iteraciones limpias.

---

## Hallazgos

### P0 — Ninguno
El P0 de it01 (Z5+ en pico IM) sigue muerto en targets, sesiones Y enlace a catálogo (fase pico de los 5
planes long: Z5-Z8 = [] en las 3 capas). El fix de honestidad de fetch-foto no lo alteró.

### P1 — Ninguno
El P1 de it05 (monotonía "bloques clavados") **se resolvió como P1**: variedad ≈2×, repetición máx −33%,
y —lo decisivo— la carga por sesión **ya no está clavada** (progresa 53→95 y descarga). Lo que queda es un
residual de CONTENIDO (abajo, P2), no un plan que un coach tiraría a la basura.

### P2

**[P2] [D4/D8] `planned_tss` es UNIFORME dentro del microciclo (NUEVO, efecto del fix 2).**
- Evidencia [CONFIRMADO]: `perSessionTss = round(target_tss / nº_sesiones)` se calcula UNA vez por microciclo
  (build-plans.ts:257-258) → **todas** las sesiones de una semana llevan idéntico `planned_tss`. im-ancla
  semana 1: 9 asignaciones × **53** exactas (sum 477). Una salida larga Z2 de 3h y un opener Z4 de 40' quedan
  con la MISMA carga planeada. La progresión semana-a-semana es correcta (fix logrado), pero el reparto
  intra-semana es plano y no físico. Además la suma semanal queda **por debajo** del `target_tss` en la
  fracción sin resolver (525 target → 477 asignado, el ~10% huérfano no lleva su TSS).
- Fix: ponderar `planned_tss` por duración×IF² de la estructura de cada sesión (ya está `workout.estimatedTss`
  como semilla), no dividir plano.

**[P2] [D4/D6] ~10% sin resolver + base con 1 workout/nivel = residual de variedad (LÍMITE DE CATÁLOGO, decisión del usuario).**
- Evidencia [CONFIRMADO]: los tiers `(disc,zona,nivel,objetivo)` de las zonas base tienen **1 solo workout**
  (natación Z2 L6, ciclismo Z1 L6, carrera Z1 L5: `tier_dzlo=1`) → rotar no diversifica. Y ~10% de celdas
  siguen sin entreno (bici Z3, natación Z4 ausentes del catálogo: im-ancla 26 unresolved, half 26). El motor
  hace **lo máximo alcanzable** con el contenido existente; el techo es dato, no lógica. NO penalizo como bug
  arreglable por código (catálogo pausado esperando bibliotecas reales) — lo dejo como el límite CONOCIDO de D4.
- Fix (fuera de esta iteración): poblar bici Z3/Z4/Z5 y natación Z3/Z4 por nivel, y base Z1/Z2 con ≥2 variantes.

**[P2] [D8] El enlace a catálogo sigue siendo eval-only + 4 migraciones sin commitear (PERSISTE it05).**
- Evidencia [CONFIRMADO]: `resolveCatalogWorkout`/`createCatalogAssignments` solo los importa
  `scripts/eval/build-plans.ts` (grep) → D4 se mide contra una capa que **ningún coach recibe en producción**.
  git: 4 `??` (`plan_warnings`, `fix_cejuela_*` ×3) aplicadas a BD, no versionadas.
- Fix: llevar el enlace a producción (o declarar D4 "demostrado en harness"); commit de las 4 migraciones.

**[P2] [D3] bici-fondo (banda `all`) lleva ~10% Z5+ en específico/pico (PERSISTE it04/it05).**
- Evidencia [PLAUSIBLE, heredado]: el motor no especializa `custom`/`all`; genérico para un fondo aeróbico.
  No re-verificado en profundidad esta iteración. Fix: brief de especificidad para `custom`.

**[P2] [D8] UI/foto sin pasada visual (PERSISTE, 6ª iteración solo en código).**
- El ≈, los 3 estados de celda, las filas PLANEADO/REAL y `plan-day-calendar.tsx` verificados en CÓDIGO, no
  en render. Con `tss_real`/`eco_real` ahora null, la columna "REAL" queda vacía (correcto/honesto: nada
  ejecutado) — pero conviene confirmar que la UI lo pinta como "—" y no como un 0 engañoso.

### Lo que SÍ está a nivel (con evidencia [CONFIRMADO])

- **Estructura macro (D1)**: taper por tier confirmado — im-ancla (A) 2 sem AJUSTE, maratón (B) 1 sem
  descarga (phase 4), diez-k (C) sin fase descarga (train-through). Mantenimiento real (edge-mant: 3 mesos
  IDÉNTICOS 3.93/4.80/5.67/2.64, phase 6, sin rampa inter-meso — I3 de it05 HOLDS).
- **Onda de carga (D2)**: rampa intra-meso (im-ancla 525→601→678→776), deload real (REC ≈43% del IMPACTO =
  recorte ~57%), pico único por meso.
- **Zonas (D3)**: long pico SIN Z5+ (3 capas); REC sin Z4+; sprint-novato taper con opener por disciplina
  (carrera Z3, ciclismo Z4, natación Z4 — H4 de it05 HOLDS).
- **Individualización (D6)**: dial `volume_vs_intensity`−0.7 recorta horas (oly work-weeks 8.40h/10h target =
  budget 0.84); niveles mueven horas/sesiones.
- **Honestidad (D7)**: 6 avisos 1:1; carga REAL ya no se inventa (null hasta completar); `eco_planned` intacto.

---

## Top fixes para la siguiente iteración

Ordenados por (impacto en score ÷ esfuerzo):

1. **`planned_tss` ponderado por sesión** (D4/D8, el P2 nuevo): duración×IF² de la estructura en vez de
   `target_tss/nSess` plano. Barato (ya hay `estimatedTss`) y quita la incoherencia "todas las sesiones igual
   de duras". Es lo único de motor que separa 89.5 de ~90.
2. **Commit de las 4 migraciones** (D8): trivial, cierra un P2 que arrastra desde it01.
3. **Decidir el estatus de D4**: o llevar `resolveCatalogWorkout` a producción, o declarar formalmente D4 como
   "demostrado en harness" en la rúbrica — hoy se mide contra una capa que el coach no recibe.
4. **Pasada visual de foto + calendario** (D8, 6ª it solo en código): confirmar ≈, 3 estados, columna REAL
   vacía como "—", banner de avisos.
5. **Gate de variedad y de uniformidad de carga** (deuda de medición): "≥K workouts distintos / repetición máx"
   y "‖planned_tss − carga_estructural‖ acotado" para que estos P2 no pasen en verde.
6. **Brief de especificidad para `custom`/banda `all`** (D3): recortar Z5+ en un fondo aeróbico.
7. **(Bloqueado por decisión del usuario) contenido de catálogo**: bici Z3/Z4/Z5, natación Z3/Z4 por nivel,
   base Z1/Z2 con ≥2 variantes. Es el techo real de D4; pausado esperando bibliotecas reales.

## Deuda de medición

1. **Sin gate de variedad ni de uniformidad de `planned_tss`**: los dos hallazgos D4 de it06 pasan con 12/12
   verde. Falta "≥K distintos / máx repetición" y "planned_tss ∝ carga estructural por sesión".
2. **`eco_real`/`eco_planned` no auditables en SQL**: se calculan on-the-fly en fetch-foto. Verifiqué la
   HONESTIDAD por el input (`actual_tss` = 0 en los 12 → null garantizado por código) y la NO-rotura de
   `eco_planned` por aislamiento del código + inputs presentes (`microcycle_plan_volume` y
   `microcycle_zone_targets` poblados), pero la magnitud ECO exacta por semana queda [PLAUSIBLE].
3. **Enlace a catálogo eval-only**: D4 medido fuera de producción (persiste it05).
4. **Determinismo solo 1×**: `determinismOk=true` únicamente en im-ancla; el resto `null` (igual it02-it05).
5. **UI sin pasada visual** (6ª it): foto/banner/≈/3 estados/columna REAL verificados en código, no en render.
6. **`available_days` "desconocido" irrepresentable** (NOT NULL default 1-7) y **modality CHECK↔TS**
   (`duathlon` irrepresentable) — hallazgos de modelado del propio harness (`harnessFindings` del gates JSON),
   persisten desde it01.
