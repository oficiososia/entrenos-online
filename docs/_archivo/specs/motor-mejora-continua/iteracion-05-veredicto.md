# Veredicto del juez experto — Iteración 05 (rúbrica v1)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla: ECO moneda, VT1=Z2/VT2=Z4,
> ~88/10/2 por tiempo) + auditor de producto.
> Batería: 12 planes generados 2026-07-11 (`iteracion-05-gates.json`), BD dev `nlxoxzvtykvjuzbwkubs`.
> Método: SQL directo semana a semana (profundidad completa en im-ancla, im-justo, oly-diales,
> sprint-novato, edge-mantenimiento; resto medio + spot-checks) + lectura de código para los fixes
> (resolve-catalog-workout, createCatalogAssignments, fetch-foto-core, seed-plan-volume-core,
> mesocycle-progression, phase-map/discipline-volume, periodization-foto.tsx) y las regresiones.
> Todo descuento lleva `[CONFIRMADO]`; lo no verificable se marca `[PLAUSIBLE]` y no descuenta.
> Rúbrica v1 SIN cambios → scores comparables con it01 (71), it02 (86), it03 (88), it04 (88).

## Delta vs it04

Los 4 fixes declarados de it05 (I1, I2, I3, regresión H4), verificados HOY contra BD y código frescos:

| # | Fix it05 | Estado | Evidencia fresca [CONFIRMADO] |
|---|---|---|---|
| **I1** | **Enlace COORDENADA→ENTRENO REAL del catálogo (D4)** | **REAL pero primer corte pobre** | 12/12 planes con `workout_assignments` (im-ancla 202, half 172…); **100% enlazan a un workout CON `structure`** (`no_struct=0`), `planned_load_is_estimate` pasa a **false**, `eco_real` computable. PERO: `resolveCatalogWorkout` es **eval-only** (grep: solo `scripts/eval/build-plans.ts` lo importa); contenido **monótono** (4-10 workouts distintos/plan, uno repetido ≤36×); `planned_tss` **null** en todas (estimated_tss del bloque null) |
| **I2** | **Dial `volume_vs_intensity` → HORAS (D6)** | **RESUELTO** | oly-diales (dial −0.7) media semanas de trabajo = **8.40h** vs target 10h → **budget 0.84** (era ~0.92). seed-plan-volume-core.ts:290-302 `weeklyHours × (1 + clamped×0.12)` → ×0.916. Cierra el P2 persistente it02/it03/it04 |
| **I3** | **Fase MANTENIMIENTO real (D1/D7)** | **RESUELTO** | edge-mantenimiento: 3 mesos **idénticos** (CARGA 3.93 / 4.80, IMPACTO 5.67, REC 2.64 cada uno) → **sin rampa inter-meso** (it04 rampaba 7.63→8.03→8.43). PHASE_VOLUME_FACTOR 0.6 (4.80/8=0.6); `ACCUM_LOAD_PHASES={base,build}` excluye maintenance. mesocycle-progression.ts:234, discipline-volume.ts:268/632 |
| **H4** | **Regresión it04: taper sprint pierde openers (D3/D5)** | **RESUELTA** | sprint-novato taper (AJUSTE): carrera Z2+Z3, **ciclismo Z4, natación Z4** → cada disciplina con ≥1 opener (it04: nat/bici quedaban Z2-only) |
| — | migraciones sin commitear | **PERSISTE (estable)** | git: **4** `??` (igual que it04): `plan_warnings`, `fix_cejuela_*` ×3 |

**Score por dimensión, it03 → it04 → it05**: D1 13.8→14.1→**14.4** (I3) · D2 14.1→14.1→**14.1** ·
D3 13.5→13.5→**13.5** · D4 12.8→12.8→**12.9** (enlace real, capado por monotonía) · D5 8.8→8.8→**8.8** ·
D6 8.0→8.3→**8.5** (I2) · D7 8.8→8.9→**8.6** (regresión honestidad "carga real") · D8 7.9→7.9→**7.8**.

**El lever grande NO despega D4**: el enlace es real y el fontanería `eco_real` es de producción, pero
el primer corte entrega contenido **monótono, con desajuste de nivel y ~10% sin resolver** → D4 sube solo
**+0.1** (de "etiquetas" a "clones reales"), NO cruza a "entrenable pro". Además introduce un **P1** nuevo
(monotonía / bloques clavados) y un P2-alto (métrica "REAL" decoplada). Los aciertos limpios (I3 mantenimiento,
I2 dial) suben D1/D6 pero se compensan con la caída de D7.

### Verificación de gates por muestreo (juez.md §Método 5)

- **12/12 `pass=true`** → verifico PASS por SQL directo:
  - `highZoneLongPeakWeeks=0`: Z5-Z8 en `pico` de los 5 planes long (targets) = **[]**; y **0 assignments Z5+** en pico long (query sobre bloques de los assignments) = **[]** → el P0 de it01 sigue muerto en targets, sesiones Y ahora también en el enlace al catálogo ✓.
  - `recWeeksWithHit=0`: Z4+ en TODAS las REC/RECU de los 12 = **[]** ✓.
  - `deloadFails=0`: im-justo REC = 47% del IMPACTO en cada meso (recorte 53%) ✓.
  - `planWarnings`/`missingExpectedWarnings=0`: los 6 esperados casan 1:1 (oly `dial_fuera_doctrina`, diez-k `sin_taper_train_through`, edge-im8s `ventana_insuficiente`, edge-sindatos `horas_asumidas`+`nivel_asumido`, edge-mant `sin_evento`) ✓.
- **Reconstrucción de `unresolved`** (gate nuevo): sesiones en celdas cuyo (disciplina,zona) no existe en el catálogo = **exactamente bici Z3 + natación Z4**; suma por plan = el `unresolved` del JSON al dígito (im-ancla 20+6=26 ✓, half 16+10=26 ✓, sprint 4+5=9 ✓). El gate es fiel.
- **Punto ciego de gate**: ningún gate mide **variedad de contenido** ni **coherencia eco_real↔eco_planned**; por eso la monotonía (36 repeticiones) y el decople de la carga "real" pasan con 12/12 verde.

---

## Score

| Escenario | D1/15 | D2/15 | D3/15 | D4/15 | D5/10 | D6/10 | D7/10 | D8/10 | Total /100 |
|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 15 | 15 | 14 | 13 | 9 | 9 | 8 | 8 | **91** |
| im-justo | 14 | 14 | 14 | 13 | 9 | 8 | 9 | 8 | **89** |
| half-limitador | 15 | 14 | 14 | 13 | 9 | 9 | 9 | 8 | **91** |
| oly-diales | 15 | 14 | 13 | 13 | 8 | 9 | 8 | 8 | **88** |
| sprint-novato | 14 | 14 | 13 | 12 | 9 | 8 | 8 | 8 | **86** |
| maraton | 15 | 14 | 14 | 13 | 9 | 9 | 9 | 8 | **91** |
| diez-k | 14 | 14 | 13 | 13 | 9 | 9 | 9 | 8 | **89** |
| bici-fondo | 15 | 14 | 13 | 13 | 9 | 8 | 8 | 7 | **87** |
| duatlon | 15 | 14 | 14 | 13 | 9 | 9 | 9 | 8 | **91** |
| edge-im-8s | 12 | 14 | 13 | 13 | 9 | 8 | 9 | 7 | **85** |
| edge-sin-datos | 15 | 14 | 13 | 12 | 8 | 7 | 9 | 7 | **85** |
| edge-mantenimiento | 14 | 14 | 14 | 13 | 9 | 9 | 8 | 8 | **89** |
| **Media** | **14.4** | **14.1** | **13.5** | **12.9** | **8.8** | **8.5** | **8.6** | **7.8** | **88.5 / 100** |

**Score global: 88.5/100 (≈ PLANO vs it04 88.3 · it03 87.8 · it02 86 · it01 71).** it05 gana capacidad real
(fontanería del enlace a catálogo, mantenimiento correcto, dial que toca horas) pero el corte del lever D4 no
es entregable y añade un P1 → el neto es plano y **NO cruza 90**. **edge-mantenimiento sube 83→89** (I3, ya no es
el ancla). **P0=0, P1=1** → se **rompe** la racha limpia de it03+it04 (0/0). GOAL (≥90 con 0 P0/P1) **NO cumplido
por doble motivo** (score <90 **y** P1>0).

---

## Hallazgos

### P0 — Ninguno
El P0 de it01 (Z5+ en pico IM) sigue muerto en targets, sesiones Y en el nuevo enlace al catálogo
(0 assignments con bloque Z5+ en el pico de los 5 planes long = []).

### P1

**[P1] [D4] Monotonía "bloques clavados": el enlace al catálogo clona 1 entreno por coordenada (NUEVO, el precio del lever I1).**
- Evidencia [CONFIRMADO]: por plan hay **4-10 workouts distintos**, uno repetido hasta **36×**: im-ancla = mismo rodaje Z2 de **208 min ×36**, mismo nado Z2 ×24, mismo trote Z2 ×34 (9 únicos / 202 sesiones); **maratón = 4 únicos / 82 (un run ×33)**; bici-fondo 4/64 (×30). `resolveCatalogWorkout` elige el **menor `workoutId` determinista por coordenada** (disc×zona×nivel×objetivo) y `createCatalogAssignments` lo replica por sesión → un plan de 24 semanas se construye con ~9 sesiones idénticas. Un coach reescribe cada duplicado antes de usarlo (rúbrica: "bloques clavados" = P1; "un plan bonito pero inentrenable es un FAIL").
- Alcance honesto: `resolveCatalogWorkout` es **eval-only** (solo lo importa `scripts/eval/build-plans.ts`); ningún path de producción crea estos assignments todavía. Es P1 sobre el **artefacto D4 medido**, no sobre un plan que un coach reciba HOY.
- Fix: variedad en el resolver (rotar entre los N bloques de la coordenada / progresar volumen-de-sesión por semana), no un pick fijo clonado.

### P2

**[P2-alto] [D7/D8] La "carga REAL" de la foto se decopla del plan y pierde el ≈ (NUEVO, efecto del enlace).**
- Evidencia [CONFIRMADO]: con assignments, `planned_load_is_estimate` pasa a **false** (fetch-foto-core.ts:620) → la fila "ECO/TSS PLANEADO" **quita el ≈** (periodization-foto.tsx:1261-1267) aunque el número siga siendo la estimación horas×zona y **el plan no haya empezado**. La fila "ECO REAL" se **rellena desde estructuras PLANEADAS** y **no sigue la rampa**: bici planeada 6.0→11.6h, pero los bloques son de **duración fija** → asignada plana ~8h y en el **pico** IMPACTO **4.55h vs 10.54h plan (43%)**. En modo TSS, `tss_real=0` en **todas** las semanas (todos los `actual_tss` null) mientras `eco_real` sí trae número → incoherencia interna. Un coach que mire la fila "REAL" ve una curva que contradice su propio plan.
- Fix: mantener `planned_load_is_estimate=true` hasta que haya `actual_tss` (completado), o escalar el bloque asignado al volumen de la semana; separar "concreto-planeado" de "real-ejecutado".

**[P2] [D4/D6] Desajuste de nivel por hueco de catálogo: la calidad tri cae a niveles equivocados (NUEVO).**
- Evidencia [CONFIRMADO]: cobertura del catálogo — **bici Z4 = 2 bloques / 1 nivel (L10)**, **natación Z3 = 1 bloque (L3)**; carrera Z1-Z8 completa (10 niveles). El resolver, al no haber (disc,zona,nivel) exacto, cae a (disc,zona) → **bici Z4 SIEMPRE resuelve a L10** y **natación Z3 SIEMPRE a L3**, sea cual sea el atleta: **sprint-novato N3 recibe un VO2 élite L10 (16×60" Z4) ×5**; half/oly/im (N5-6) idem. Carrera sí casa nivel (Z3→L6 para N6). El motor resuelve bien cuando el dato existe; el límite es el catálogo.
- Fix: rellenar bici Z3/Z4/Z5 y natación Z3/Z4 por nivel en el catálogo (P0 de datos), o degradar a un nivel cercano en vez de al único disponible.

**[P2] [D4] ~10% de sesiones sin resolver = exactamente la calidad específica (bici Z3, natación Z4) (NUEVO).**
- Evidencia [CONFIRMADO]: los `unresolved` son **solo** bici Z3 (ausente del catálogo) y natación Z4 (ausente): im-ancla 20+6, half 16+10, im-justo 13, oly 3+7, duatlón 9, sprint 4+5. Son las sesiones de **ritmo de carrera/umbral** que más importan en build/pico → el enlace deja huérfano justo lo específico, y esas celdas quedan sin entreno (≈) mientras el microciclo declara `is_estimate=false` por las otras.
- Fix: cubrir bici Z3 y natación Z4 en el catálogo; hasta entonces, avisar de la celda sin resolver.

**[P2] [D8] `planned_tss` null en el 100% de los assignments: el enlace no aporta número de carga.**
- Evidencia [CONFIRMADO]: `estimated_tss` del bloque es null en todo el catálogo → `planned_tss` de las 1123 asignaciones = null. El enlace da estructura (para `eco_real`) pero **no** una carga TSS planeada por sesión.
- Fix: derivar `planned_tss` de la estructura (duración×IF²) al asignar, o poblar `estimated_tss` en el catálogo.

**[P2] [D3] bici-fondo (banda `all`) lleva ~10% Z5+ en específico/pico (PERSISTE it04).**
- Evidencia [CONFIRMADO]: específico Z5 4.46+Z6 3.34+Z7 1.11 = 8.9%; pico 9.9%; descarga 11.0% (bajo el techo 13, gate OK). Genérico para un fondo aeróbico; el motor no especializa `custom`/`all`. Fix: brief de especificidad para custom.

**[P2] [D8] 4 migraciones sin commitear (PERSISTE, estable vs it04).**
- Evidencia [CONFIRMADO]: git `??` en `20260703…long_peak_race_no_vo2`, `20260711120000…short…`, `20260711130000_plan_warnings`, `20260711140000…all_band…`. Aplicadas a BD, no versionadas. Fix: commit.

### Lo que SÍ está a nivel (con evidencia [CONFIRMADO])

- **Estructura macro (D1)**: base larga bien dimensionada; taper por tier; pico único/meso; costura pico→IMPACTO→taper; **mantenimiento real** (I3: edge-mant plano 3 mesos, sin +5%).
- **Onda de carga (D2)**: rampa intra-meso; sobrecarga inter-meso (im-justo base 10.47→11.59 → específico 12.98 → pico 11.68); deload 47% real; single-peak.
- **Zonas (D3)**: long pico/race SIN Z5+ (targets, sesiones y assignments); REC 0 sesiones Z4+; H4 arreglado (taper sprint con opener por disciplina); limitador natación (half).
- **Individualización (D6)**: **dial `volume_vs_intensity` ya toca horas** (I2, oly budget 0.84); niveles mueven horas/sesiones; limitador → volumen+zonas.
- **Honestidad (D7)**: 6 avisos correctos 1:1; dial fuera de doctrina señalado; determinismo `true` en im-ancla. (La caída de D7 es solo por la nueva métrica "REAL", no por los avisos.)

---

## Top fixes para la siguiente iteración

Ordenados por (impacto en score ÷ esfuerzo):

1. **Variedad en el enlace a catálogo** (D4, el P1): rotar entre los N bloques de cada coordenada y/o progresar el volumen-de-sesión por semana, en vez de clonar el menor `workoutId`. Sin esto el contenido es "bloques clavados" y D4 no pasa de ~13. **Es lo que impide que el lever grande despegue.**
2. **No marcar carga "REAL" sobre datos PLANEADOS** (D7/D8, P2-alto): `planned_load_is_estimate` debe seguir true hasta que haya `actual_tss`; `eco_real`/`tss_real` reservados para lo ejecutado. Barato (1 condición en fetch-foto-core) y devuelve honestidad a la foto.
3. **Cubrir los huecos de catálogo** (D4/D6): bici Z3/Z4/Z5 y natación Z3/Z4 por nivel — hoy fuerzan L10/L3 y dejan ~10% sin resolver (justo la calidad específica). Es dato, no motor, pero es el techo real de D4.
4. **`planned_tss` desde la estructura** (D8): duración×IF² al asignar, o poblar `estimated_tss` del catálogo.
5. **Pasada visual de la foto + calendario por día** (D8, 5ª it solo en código): render del banner, ≈, 3 estados de celda, filas PLANEADO/REAL, `plan-day-calendar.tsx`.
6. **Cerrar P2 baratos**: commit de las 4 migraciones; brief de especificidad para `custom`/banda `all`.
7. **Llevar el enlace a producción** (o declarar D4 como "demostrado en harness"): hoy `resolveCatalogWorkout` es eval-only; D4 se mide contra contenido que ningún coach recibe aún.

## Deuda de medición

1. **`eco_real` no auditable en SQL**: se calcula on-the-fly en fetch-foto (`weeklyEcoLoad` parsea estructuras); el decople se probó vía **duración asignada de bici** [CONFIRMADO] y es estructural (bloques de duración fija × nº de sesiones), pero la magnitud ECO exacta por semana queda [PLAUSIBLE]. Faltaría persistir `eco_real`/`eco_planned` o un endpoint del harness que los vuelque.
2. **Enlace a catálogo eval-only**: `resolveCatalogWorkout`/`createCatalogAssignments` solo en `scripts/eval`. D4 se mide contra una capa que no es la de producción → el juez no puede saber si producción variará el contenido.
3. **Determinismo solo 1×**: `determinismOk=true` únicamente en im-ancla; el resto `null` (igual que it02-it04).
4. **Sin gate de variedad ni de coherencia eco_real↔eco_planned**: los dos hallazgos nuevos (monotonía, carga real decoplada) pasan con 12/12 verde. Falta un gate "≥K workouts distintos por plan / repetición máx." y "‖eco_real − eco_planned‖ acotado".
5. **UI sin pasada visual** (5ª it): foto, banner, ≈, 3 estados, filas PLANEADO/REAL verificados en código, no en render.
6. **`available_days` "desconocido" irrepresentable** (NOT NULL default 1-7) y **modality CHECK↔TS** (`duathlon` irrepresentable): persisten desde it01.
