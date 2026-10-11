# Veredicto del juez experto — Iteración 03 (rúbrica v1)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla: ECO moneda, VT1=Z2/VT2=Z4,
> ~88/10/2 por tiempo) + auditor de producto.
> Batería: 12 planes generados 2026-07-11 (`iteracion-03-gates.json`), BD dev `nlxoxzvtykvjuzbwkubs`.
> Método: SQL directo semana a semana (profundidad completa en im-ancla, diez-k, oly-diales,
> edge-sin-datos, sprint-novato; resto medio + spot-checks) + lectura de código para D6/D7/D8
> (build-default-macro, mesocycle-progression, phase-mapping, foto-fill, foto-fill-core,
> fetch-foto-core, seed-target-tss-core, plan-warnings). Todo descuento lleva evidencia
> `[CONFIRMADO]`; lo no verificable se marca `[PLAUSIBLE]` y no descuenta. Rúbrica v1 SIN cambios
> → scores comparables con it01 (71) e it02 (86).

## Delta vs it02

Los fixes it03 (G1–G6) y los hallazgos it02, re-verificados HOY contra BD y código frescos:

| # | Hallazgo/fix it02 | Estado it03 | Evidencia fresca [CONFIRMADO] |
|---|---|---|---|
| G1 | **P1: REC redundante pre-taper** | **RESUELTO** | Los 5 planes long cierran el pico en IMPACTO y el taper sigue directo, SIN REC intermedia. im-ancla: …CARGA 15.26 → **IMPACTO 17.00** → AJUSTE 8.00 → 4.80. im-justo 11.68→5.50; half 13.80→6.50; maratón 9.56→3.15; edge-im-8s 12.74→6.00. `endsInImpact` (mesocycle-progression.ts:118-137, resolveWeekPlansByMicrocycle:314-321) verificado en BD |
| G2 | **P2: targets no modulados por tipo** | **RESUELTO (residual menor)** | `modulateZoneTargetsByType` aplicada al display (fetch-foto-core.ts:503) Y al TSS persistido (seed-target-tss-core.ts:165). REC 49.8 TSS/h vs 53.4 CARGA en im-ancla especifico → la descarga refleja su intensidad. Residual: REC profunda muestra ~20% Z3Z4 (shift mid×0.72) con 0 sesiones de calidad (era 30-43% en it02) |
| G3 | **P2: race-week sin calidad (opener)** | **RESUELTO** | TODOS los tapers llevan ≥1 sesión de calidad/disciplina: long→opener Z3 (im-ancla/justo/half/maratón/im-8s AJUSTE z3=1), short→opener Z4 (oly/duatlón/sin-datos AJUSTE z4=1). foto-fill.ts:419 |
| G4 | **P2: dial cruza techo en silencio** | **RESUELTO** | `dial_fuera_doctrina` persistido en oly-diales: "…hasta **16.9%** en la semana más dura, por encima del techo (~11% Cejuela)". plan-warnings.ts:98-103; maxZ5PlusPct desde targets reales (foto-fill-core.ts:164-176) |
| G5 | **P2: sprint carrera sin Z4** | **PERSISTE** | Revertido (longDayReservations=full, foto-fill-core.ts:359); el opener de carrera en corta cae en **Z3, no Z4**. Grid sprint carrera: z4=0 en las 10 semanas; ciclismo/natación z4=1 desde meso1 y en AJUSTE |
| G6a | **P2: fallback competitivo (sin datos)** | **RESUELTO** | edge-sin-datos siembra ~7h prudente (IMPACTO pico 8.26h) vs 11h/13.0h de it02; comparable al sprint-novato declarado (8h). 2 avisos correctos |
| G6b | **P2: clamp max_weekly_hours inejercitable** | **RESUELTO** | im-ancla max=19; pico meso3 IMPACTO = **19.00** exacto (it02 sin clamp = 19.8); progresión 17.93→18.89→19.00 (última comprimida +0.6% = clamp activo) |
| G6c | **Deuda: tier siempre A** | **RESUELTO** | maratón tier B (taper 1 sem: IMPACTO 9.56→AJUSTE 3.15→carrera); diez-k tier C (SIN meso descarga: 3 mesos base/especifico/pico, cierra en REC) |
| G6d | **Deuda: determinismo sin verificar** | **RESUELTO (parcial)** | im-ancla `determinismOk=true` (gate 2×); resto `null` (no re-ejecutado) |
| — | P2: dial volume_vs_intensity no toca horas | **PERSISTE** | oly-diales (dial −0.7) siembra su target 10h; solo cambian %zona |
| — | P2: modality CHECK↔TS + available_days NOT NULL | **PERSISTE** | harnessFindings it03; edge-sin-datos available_days=[1..7] default |
| — | P2: migraciones sin commitear | **PERSISTE** | git status: `??` en 20260703144654, 20260711120000_fix_cejuela_short… |
| — | P2: edge-mantenimiento rampa +5% eterna | **PERSISTE (mitigado)** | IMPACTO 7.63→8.03→8.43; media preservada (onda ±5%) pero sube en bloque; sin_evento no lo menciona |
| — | P2: sprint taper 6 sesiones para novato 4 días | **PERSISTE** | sprint AJUSTE 2.80h / **6 sesiones** (≈28 min); cap de taper por días no aplicado |

**Score por dimensión, it01 → it02 → it03**: D1 10.2→13.6→**13.8** · D2 13.8→14.0→**14.1** ·
D3 8.1→12.9→**13.5** · D4 9.9→12.7→**12.8** · D5 8.5→8.8→**8.8** · D6 7.3→7.8→**8.0** ·
D7 5.9→8.6→**8.8** · D8 7.3→7.9→**7.9**.

### Verificación de gates por muestreo (juez.md §Método 5)

- **PASS por SQL directo**: `recWeeksWithHit=0` — re-comprobado con criterio más duro (Z4+): 0 sesiones
  en TODAS las REC de los 12 planes ✓. `highZoneLongPeakWeeks=0` — **0 sesiones Z5+ en pico/descarga
  de los 5 planes long** (query con HAVING > 0 devolvió []) → el P0 de it01 sigue muerto también a
  nivel de SESIONES, no solo targets ✓. `planWarnings`/`missingExpectedWarnings` — los 6 avisos en BD
  coinciden 1:1 con los `expectWarnings` (dial_fuera_doctrina, ventana×2, horas/nivel, sin_evento) ✓.
  `budgetRatio` im-ancla: media CARGA+IMPACTO ≈ 15.0h / 16h ✓.
- **Sin FAIL**: 12/12 PASS (igual que it02). El `z5TimeCeilingWeeks=0` de oly-diales NO es "no hay
  breach" — es la EXENCIÓN por diales (build-plans.ts): oly pico 13.5% / descarga 16.9% Z5+ SÍ cruzan
  el techo, pero ahora los cubre `dial_fuera_doctrina` (el vigilante que faltaba en it02) ✓.
- **Bug de gate hallado**: ninguno nuevo.

---

## Score

| Escenario | D1/15 | D2/15 | D3/15 | D4/15 | D5/10 | D6/10 | D7/10 | D8/10 | Total /100 |
|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 14 | 15 | 14 | 13 | 9 | 9 | 9 | 8 | **91** |
| im-justo | 13 | 14 | 14 | 13 | 9 | 8 | 9 | 8 | **88** |
| half-limitador | 14 | 14 | 14 | 13 | 9 | 9 | 9 | 8 | **90** |
| oly-diales | 15 | 14 | 13 | 13 | 8 | 8 | 9 | 8 | **88** |
| sprint-novato | 14 | 14 | 12 | 12 | 9 | 8 | 9 | 8 | **86** |
| maraton | 14 | 14 | 14 | 13 | 9 | 8 | 9 | 8 | **89** |
| diez-k | 13 | 14 | 13 | 13 | 9 | 8 | 8 | 8 | **86** |
| bici-fondo | 15 | 14 | 14 | 13 | 9 | 8 | 9 | 8 | **90** |
| duatlon | 15 | 14 | 14 | 13 | 9 | 9 | 9 | 8 | **91** |
| edge-im-8s | 12 | 14 | 13 | 13 | 9 | 8 | 9 | 8 | **86** |
| edge-sin-datos | 15 | 14 | 13 | 12 | 8 | 7 | 9 | 8 | **86** |
| edge-mantenimiento | 11 | 14 | 14 | 12 | 9 | 8 | 8 | 7 | **83** |
| **Media** | **13.8** | **14.1** | **13.5** | **12.8** | **8.8** | **8.0** | **8.8** | **7.9** | **88 / 100** |

**Score global: 88/100 (it01: 71 · it02: 86).** Los 6 fixes del ciclo son reales y verificados en BD:
la costura pico→taper cierra en IMPACTO (el único P1 de it02 muere), el opener existe en TODOS los
tapers, el dial fuera de doctrina ya no calla, el fallback sin-datos es prudente (~7h), el clamp se
ejercita (pico 19.00 con max=19) y hay tier B/C (afilamiento corto / train-through). **P0=0, P1=0.**
Lo que queda son P2 de pulido y deuda estructural: el motor aún NO es el "entrenador profesional" de
90+ porque (a) el contenido de D4 sigue siendo etiquetas, no entrenos del catálogo enlazados;
(b) la carrera de un sprint nunca toca Z4; (c) el tier C no comunica que no afila; (d) la fase base
de un IM es de un solo meso.

---

## Hallazgos

### P0
**Ninguno.** El P0 de it01 (Z5+ en pico IM) sigue resuelto en targets Y sesiones (query HAVING>0 = []).

### P1
**Ninguno.** El único P1 de it02 (REC redundante pre-taper) está [CONFIRMADO] resuelto en los 5 planes long.

### P2

**[P2] [D3] sprint-novato: la carrera nunca alcanza Z4 en las 10 semanas — bici y natación sí (PERSISTE it02).**
- Evidencia [CONFIRMADO] (grid SQL): carrera z4=0/z5=0 en todas las semanas; ciclismo y natación z4=1
  desde el meso1 y **también en el taper** (AJUSTE ciclismo z4=1, natación z4=1, carrera **z3=1**).
- Causa: G5 se revirtió (longDayReservations=full para no romper foto=calendario) y el opener del
  taper de carrera cae en Z3 (bias carrera mid×1.1 / high×0.85, foto-fill.ts:272). El parcial de
  carrera de un sprint se corre a Z4-Z5: el plan nunca lo ensaya. Prudencia defendible para un N3,
  pero es la disciplina de impacto la que se queda muda.
- Fix (1 línea): en corta, forzar el opener de carrera a la zona de competición (Z4) o subir el cap
  solo la semana de taper.

**[P2] [D7/D8] diez-k (tier C): el plan NO comunica que no afila (train-through).**
- Evidencia [CONFIRMADO]: `plan_warnings` de diez-k = 0 filas; plan-warnings.ts solo emite
  ventana/horas/nivel/sin_evento/dial — no hay código para "sin taper por prioridad C". Un coach ve
  un 10k que termina en una REC sin afilamiento y sin una sola palabra que lo explique. Matiz: el
  último meso cierra en REC (2.97h, −53%), así que NO es train-through puro; la última calidad
  (IMPACTO 03-30) queda a ~12 días de la carrera.
- Fix: aviso `sin_taper_train_through` para tier C (honestidad de degradación, igual que sin_evento).

**[P2] [D1] La fase base de un IM está infra-dimensionada: 1 solo meso (5 sem) en 24 semanas (NUEVO).**
- Evidencia [CONFIRMADO]: im-ancla = base 1 meso(5s) · especifico 3 mesos(13s) · pico 1(4s) · taper(2s).
  `buildDefaultMacro` asigna SIEMPRE i=0→base, i=último→pico, resto→build (build-default-macro.ts:109),
  independiente de la distancia. Los 13 meses "especifico" cargan 30.1% Z3Z4 — mucho umbral seguido
  para un evento aeróbico; un coach de IM extendería la base (8-12 sem). Matiz: el "especifico" es 66%
  Z1Z2, así que la base aeróbica no está ausente, solo etiquetada como build → crítica doctrinal medida.
- Fix: nº de mesos base sensible a banda (long → ≥2 base antes del primer especifico).

**[P2] [D6/D8] El dial `volume_vs_intensity` sigue sin tocar el volumen (PERSISTE it02).**
- Evidencia [CONFIRMADO]: oly-diales (dial −0.7 = menos volumen/más intensidad) siembra ~10h (= su
  target declarado); solo cambian los %zona (Z5+ pico 13.5% / descarga 16.9%). El nombre promete
  volumen; el motor solo mueve intensidad.
- Fix: conectar el extremo −1/+1 del dial al presupuesto de horas, o renombrarlo `intensity_emphasis`.

**[P2] [D4/D6] sprint-novato: 6 sesiones/semana para un N3 con 4 días (incl. taper 6×28 min) (PERSISTE it02).**
- Evidencia [CONFIRMADO]: sprint AJUSTE 2.80h / 6 sesiones; CARGA también 6 sesiones. Con 4 días = 2
  dobles. Colocables (schedUnplaced=0) pero poco realista para un principiante.
- Fix: cap de sesiones = min(baseline, días) para niveles bajos; cap del taper = min(CARGA, días).

**[P2] [D1/D7] edge-mantenimiento: +5% de rampa entre mesos base contradice "mantener" (PERSISTE, mitigado).**
- Evidencia [CONFIRMADO]: IMPACTO 7.63→8.03→8.43 (mesos 0→1→2). La media de la racha se preserva
  (onda ±5%, mesoAccumulationByMeso), pero DENTRO del bloque sube ~10%; el aviso sin_evento no lo dice.
- Fix: fase `maintenance` real (factor inter-meso 1.0) en vez de forzar base.

**[P2] [modelado] `athletes.modality` CHECK↔tipo TS divergente + `available_days` NOT NULL (PERSISTE).**
- Evidencia [CONFIRMADO]: harnessFindings it03; discipline-volume Modality {running,cycling,swimming,
  duathlon} ≠ CHECK {running_only,…}; edge-sin-datos cae al default [1..7] → `dias_asumidos`
  irrepresentable. Daño acotado (el motor usa goal_events.sport).
- Fix: alinear tokens + available_days nullable con semántica "desconocido".

**[P2] [D3/D8] Residual de modulación: la REC profunda muestra ~20% Z3Z4 con 0 sesiones de calidad (NUEVO, menor).**
- Evidencia [CONFIRMADO]: im-ancla especifico REC persistido 30.1% Z3Z4 → display modulado ~20%
  (ZONE_TYPE_SHIFT.REC mid×0.72); sesiones z3=z4=0. Muy inferior al 30-43% de it02 pero no cero.
- Fix: shift REC más agresivo en la banda mid, o etiqueta "mix de la fase" en la columna.

**[P2] [D8] `loading_pattern="3+1"` en el meso pico que en realidad es 4 semanas de carga sin REC (NUEVO, cosmético).**
- Evidencia [CONFIRMADO]: im-ancla meso4 (pico) lp="3+1" pero semanas CARGA×3 + IMPACTO (el taper
  absorbe la descarga, endsInImpact). La etiqueta "+1" implica una REC que ya no está.
- Fix: derivar la etiqueta del patrón real cuando endsInImpact (regresión menor del fix G1).

**[P2] [D8] Migraciones sin commitear (PERSISTE it02).** git status → `??` en 20260703144654 y
20260711120000_fix_cejuela_short_high_intensity_ceiling. Fix: commit.

### Lo que SÍ está a nivel (con evidencia)

- **Onda de carga (D2)**: rampa intra-meso ascendente, deload real 45-55% (im-ancla IMPACTO 16.05→REC
  7.47 = −53%), pico único/meso (doublePeakMesos=0), sobrecarga inter-meso (17.93→18.89→19.00 en IM),
  clamp exacto (19.00 con max=19), 22-23 valores de horas distintos.
- **Doctrina de zonas (D3)**: long pico/race SIN Z5+ (targets Y sesiones); short pico ≤8.7% ≤ techo;
  base 84-89% Z1Z2; progresión pirámide→race (Z3Z4 11.8→30.1→41.4 en IM); REC 0 sesiones Z4+.
- **Diferenciación por disciplina (D3)**: carrera protegida (tope Z3 en long), bici/natación a Z4;
  limitador natación en half → Z4 propio + Z5 en especifico + más sesiones. Sin natación fantasma en
  duatlón. Mono-deporte 100% limpio.
- **Taper por tier (D1)**: A completo (2 sem long / 1 short), B corto (1 sem), C train-through
  (sin meso descarga). Opener en todos.
- **Honestidad (D7)**: determinismo CONFIRMADO (im-ancla), 6 avisos correctos, dial fuera de doctrina
  señalado, fallback prudente y declarado, TSS del atleta (47-61 TSS/h, escala con fase e intensidad),
  ediciones del coach intactas (fill-empty + skip override, código verificado).

---

## Top fixes para la siguiente iteración

Ordenados por (impacto en score ÷ esfuerzo):

1. **Contenido entrenable end-to-end** (D4, techo real): resolver coordenada disciplina×zona×objetivo→
   workout del catálogo y crear assignments en el harness. D4 lleva 2 iteraciones puntuando etiquetas,
   no entrenos; es el mayor freno para cruzar 90.
2. **Aviso `sin_taper_train_through` para tier C** (P2 diez-k): 1 código en plan-warnings.ts + test.
   Cierra el hueco de honestidad de la degradación C.
3. **Opener de carrera a Z4 en corta** (P2 sprint): forzar la zona de competición del opener de carrera
   en banda short (o cap sensible a banda solo en taper). Devuelve a la carrera su intensidad de sprint.
4. **Base sensible a distancia** (P2 IM): long → ≥2 mesos base antes del primer especifico
   (build-default-macro). Sube D1 en im-ancla/half/im-justo.
5. **Cap de sesiones por nivel/días** (P2 sprint novato): min(baseline, días) para N≤3; cap del taper.
6. **Cerrar los P2 baratos**: etiqueta loading_pattern del meso endsInImpact; commit de migraciones;
   fase maintenance con factor 1.0.
7. **Pasada visual de la foto** (D8): captura renderizada del banner de avisos, ≈, 3 estados de celda y
   la onda — D8 lleva 3 iteraciones verificado solo en código.

## Deuda de medición

1. **Determinismo solo 1×**: `determinismOk=true` únicamente en im-ancla; el resto `null`. Falta el
   gate 2× en toda la batería para pasar de parcial a completo.
2. **D4 sin ejercitar end-to-end**: la coordenada existe pero la batería no resuelve coordenada→workout
   ni crea assignments; `planned_load_is_estimate` es siempre true (0 asignaciones) → tss_real/eco_real
   nunca se miden. D4 y el toggle ECO/TSS real quedan [PLAUSIBLE].
3. **PMC desde CTL=0**: current_ctl y min_weekly_hours son NULL en los 12 atletas → TSB/rampa/ACWR
   proyectados desde 0 sin ≈; el clamp de min y el ancla real del PMC no son medibles.
4. **schedWarnings sin payload**: el JSON solo trae counts (3/5/7/1); el contenido de los avisos del
   scheduler no se persiste → no auditable sin re-ejecutar.
5. **max_weekly_hours poblado en 1 solo atleta** (im-ancla): el clamp se ejercita, pero el resto de la
   batería no lo toca; falta un caso con min_weekly_hours.
6. **UI sin pasada visual**: foto, banner de avisos, ≈, 3 estados de celda y openers verificados en
   código (fichero:línea), no en render.
7. **available_days "desconocido" irrepresentable** (NOT NULL default 1-7): el aviso `dias_asumidos`
   no puede existir hasta migrar a nullable.
