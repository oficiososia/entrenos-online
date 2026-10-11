# Veredicto del juez experto — Iteración 04 (rúbrica v1)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla: ECO moneda, VT1=Z2/VT2=Z4,
> ~88/10/2 por tiempo) + auditor de producto.
> Batería: 12 planes generados 2026-07-11 (`iteracion-04-gates.json`), BD dev `nlxoxzvtykvjuzbwkubs`.
> Método: SQL directo semana a semana (profundidad completa en im-ancla, diez-k, sprint-novato,
> half-limitador, edge-mantenimiento; resto medio + spot-checks) + lectura de código para los fixes
> (build-default-macro, plan-warnings, seed-plan-volume-core, foto-fill-core) y las regresiones.
> Todo descuento lleva `[CONFIRMADO]`; lo no verificable se marca `[PLAUSIBLE]` y no descuenta.
> Rúbrica v1 SIN cambios → scores comparables con it01 (71), it02 (86), it03 (88).

## Delta vs it03

Los 4 fixes declarados de it04 (H1, H3, H4, H5a), re-verificados HOY contra BD y código frescos:

| # | Fix it04 | Estado | Evidencia fresca [CONFIRMADO] |
|---|---|---|---|
| H1 | **`sin_taper_train_through` (tier C, D7)** | **RESUELTO** | `plan_warnings` de diez-k = 1 fila code=`sin_taper_train_through` ("El plan no incluye fase de afilamiento…"). Los 12 avisos casan 1:1 con `expectWarnings`. plan-warnings.ts:86-92; wiring `hasTaperMeso` en foto-fill-core.ts:179-188 (`some(p==="taper")`) |
| H3 | **Base sensible a distancia (D1)** | **RESUELTO** | Larga distancia → **2 mesos base** ahora: im-ancla base(5s)+base(5s)+esp(4s)+esp(4s)+pico(4s)+taper(2s); im-justo/half/maratón idem (2 base). build-default-macro.ts:108-109 `nBase = band==="long" && nMesos>=4 ? 2 : 1`. Doctrina mejora: im-ancla específico 13s→**8s** a 30% Z3Z4, base 5s→**10s** (42% del plan, textbook) |
| H4 | **Cap taper 1 sesión/día (D6)** | **RESUELTO** | sprint-novato taper (AJUSTE) = carrera2+ciclismo1+natación1 = **4 sesiones** (era 6×28min en it03), 4 días disponibles → 1/día. seed-plan-volume-core.ts:403 `maxPerDay = phase==="taper" ? 1 : 2` |
| H5a | **loading_pattern del pico endsInImpact = null (D8)** | **RESUELTO** | im-ancla pico `loading_pattern=null` (era "3+1" en it03); todos los picos long/short con taper → null; base/específico conservan "n+1" honesto (terminan en REC). build-default-macro.ts:123-124 |
| — | dial volume_vs_intensity → horas | **PERSISTE** | oly-diales (dial −0.7) siembra su target 10h (IMPACTO 10.0/11.8/10.6); solo cambian %zona |
| — | fase maintenance real | **PERSISTE** | edge-mantenimiento IMPACTO 7.63→8.03→8.43 (+5%/meso); sin_evento no lo menciona |
| — | carrera a Z4 en corta (build) | **PERSISTE (mitigado)** | sprint carrera toca Z4 **solo en el taper** (04-06 AJUSTE Z2+Z4); las 9 semanas de carga topan en Z3. **La nota del briefing "el opener cae en Z3" es INCORRECTA**: el opener de carrera ES Z4 |
| — | modality CHECK↔TS + available_days NOT NULL | **PERSISTE** | harnessFindings it04 |
| — | migraciones sin commitear | **EMPEORA** | git: **4** `??` (eran 2): +`plan_warnings.sql`, +`fix_cejuela_all_band…sql` |

**Score por dimensión, it02 → it03 → it04**: D1 13.6→13.8→**14.1** · D2 14.0→14.1→**14.1** ·
D3 12.9→13.5→**13.5** · D4 12.7→12.8→**12.8** · D5 8.8→8.8→**8.8** · D6 7.8→8.0→**8.3** ·
D7 8.6→8.8→**8.9** · D8 7.9→7.9→**7.9**. Solo se mueven D1 (+0.3, H3), D6 (+0.3, H4), D7 (+0.1, H1).

### Verificación de gates por muestreo (juez.md §Método 5)

- **No hay gates FAIL en it04** (12/12 `pass=true`) → verifico PASS por SQL directo:
  `highZoneLongPeakWeeks=0` — query `z.order_index>=5 AND sessions>0` sobre pico+descarga de los 5 planes
  long devolvió **[]** → **0 sesiones Z5+ en pico/descarga** (el P0 de it01 sigue muerto a nivel de
  SESIÓN, no solo de targets) ✓. `recWeeksWithHit=0` — `z.order_index>=4` en TODAS las REC de los 12
  planes = **[]** ✓. `planWarnings`/`missingExpectedWarnings=0` — casan 1:1 con `expectWarnings` ✓.
  `deloadFails=0` — im-ancla REC/IMPACTO = 47-49% (recorte 51-53%) ✓.
- **Punto ciego de gate hallado**: el degradado del taper de sprint (nat/bici pierden su opener Z4,
  quedan Z2-only) es INVISIBLE a `schedUnplaced`/`schedWarnings` (siguen 0) — los gates miden
  colocabilidad, no calidad del reparto de intensidad en el taper. No es bug, es cobertura ausente.

---

## Score

| Escenario | D1/15 | D2/15 | D3/15 | D4/15 | D5/10 | D6/10 | D7/10 | D8/10 | Total /100 |
|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 15 | 15 | 14 | 13 | 9 | 9 | 9 | 8 | **92** |
| im-justo | 14 | 14 | 14 | 13 | 9 | 8 | 9 | 8 | **89** |
| half-limitador | 15 | 14 | 14 | 13 | 9 | 9 | 9 | 8 | **91** |
| oly-diales | 15 | 14 | 13 | 13 | 8 | 8 | 9 | 8 | **88** |
| sprint-novato | 14 | 14 | 12 | 12 | 9 | 9 | 9 | 8 | **87** |
| maraton | 15 | 14 | 14 | 13 | 9 | 8 | 9 | 8 | **90** |
| diez-k | 13 | 14 | 13 | 13 | 9 | 8 | 9 | 8 | **87** |
| bici-fondo | 15 | 14 | 14 | 13 | 9 | 8 | 9 | 8 | **90** |
| duatlon | 15 | 14 | 14 | 13 | 9 | 9 | 9 | 8 | **91** |
| edge-im-8s | 12 | 14 | 13 | 13 | 9 | 8 | 9 | 8 | **86** |
| edge-sin-datos | 15 | 14 | 13 | 12 | 8 | 7 | 9 | 8 | **86** |
| edge-mantenimiento | 11 | 14 | 14 | 12 | 9 | 8 | 8 | 7 | **83** |
| **Media** | **14.1** | **14.1** | **13.5** | **12.8** | **8.8** | **8.3** | **8.9** | **7.9** | **88 / 100** |

**Score global: 88/100 (88.3 preciso vs it03 87.8 · it02 86 · it01 71).** Los 4 fixes son reales y
verificados en BD, pero todos son de nivel **P2** y mueven ≈+0.5 en agregado: la base larga ahora está
bien dimensionada (D1↑), el taper del novato es realista (D6↑) y el tier C comunica que no afila (D7↑).
**El motor NO cruza 90** porque los techos estructurales de it03 siguen intactos: D4 puntúa coordenadas,
no entrenos del catálogo (0 assignments); el dial no toca horas; sin fase maintenance; UI/docs verificados
solo en código. **P0=0, P1=0** (la condición de P del GOAL se mantiene por 2ª iteración).

---

## Hallazgos

### P0 — Ninguno
El P0 de it01 (Z5+ en pico IM) sigue muerto en targets Y sesiones (query `order_index>=5` en
pico/descarga de los 5 planes long = []).

### P1 — Ninguno
Sin bloques clavados, sin REC con HIT (Z4+ en REC = [] en los 12), sin doble pico, sin datos inventados
sin ≈. Costura pico→IMPACTO→taper intacta (im-ancla …19.00 → pico 17.00 → taper 8.00→4.80).

### P2

**[P2] [D4] Contenido sin enlazar al catálogo: 0 `workout_assignments` en los 12 planes (PERSISTE, 3ª it — techo #1).**
- Evidencia [CONFIRMADO]: `count(workout_assignments)` por microciclo de los 12 planes = **0**.
  `planned_load_is_estimate` siempre true → tss_real/eco_real nunca se miden. La coordenada
  disciplina×zona×objetivo existe (zone_distribution + session-objective.ts) pero no resuelve a un
  entreno real → D4 "puntúa a medias" por definición de la rúbrica. Es el mayor freno para 90.
- Fix: resolver coordenada→workout del catálogo y crear assignments en el harness.

**[P2] [D3/D5] Efecto colateral de H4: el taper de sprint pierde los openers de natación y bici (NUEVO).**
- Evidencia [CONFIRMADO]: taper de sprint-novato = carrera Z2+**Z4**, ciclismo **Z2-only**, natación
  **Z2-only**. Los otros 3 planes short (oly/duatlón/sin-datos) dan **Z4 a las 3 disciplinas** en el
  taper. El cap a 4 sesiones (H4) con 4 días + carrera con 2 sesiones exprime el opener de nat/bici.
  Invierte it03 (donde nat/bici tenían Z4 y carrera Z3). Roza el fix G3 (≥1 calidad/disciplina en taper).
- Fix: al capar el taper, preservar ≥1 opener (calidad) por disciplina antes de recortar el fácil.

**[P2] [D6/D8] El dial `volume_vs_intensity` sigue sin tocar horas (PERSISTE it02/it03).**
- Evidencia [CONFIRMADO]: oly-diales (dial −0.7 = menos volumen) siembra su target 10h (IMPACTO 10.0/11.8/10.6);
  solo cambian %zona (por eso salta `dial_fuera_doctrina`). El nombre promete volumen; el motor solo mueve intensidad.
- Fix: conectar el extremo −1/+1 al presupuesto de horas, o renombrar `intensity_emphasis`.

**[P2] [D1/D7] edge-mantenimiento: +5% de rampa entre mesos base contradice "mantener" (PERSISTE).**
- Evidencia [CONFIRMADO]: IMPACTO 7.63→8.03→8.43 (mesos base 0→1→2). Sin fase `maintenance`
  (factor inter-meso 1.0); el aviso `sin_evento` no menciona que el volumen sube en bloque.
- Fix: fase maintenance real en vez de forzar base con rampa.

**[P2] [D3] sprint: la carrera solo toca Z4 en el taper; 9 semanas de carga topan en Z3 (PERSISTE, mitigado).**
- Evidencia [CONFIRMADO]: carrera z4=1 solo en descarga (04-06); base+pico tope Z3. Bici/natación sí
  llegan a Z4 en el pico. Un sprint se corre a Z4-Z5; el plan no ensaya el ritmo de carrera en la
  disciplina de impacto durante el build. Mitigado vs it03 (ahora hay Z4 en el taper).
- Fix: 1 sesión de carrera a Z4 en el pico de banda corta (o subir el tope solo la semana pico).

**[P2] [D7] diez-k (tier C): el aviso dice "se llega entrenando" pero el plan cierra en REC (NUEVO, menor).**
- Evidencia [CONFIRMADO]: `sin_taper_train_through` (H1) cierra el hueco de comunicación de it03 (bien),
  pero el último micro es una REC (pico 2.97h, −53%) → hay descarga de facto sin ser meso taper. El mensaje
  "train-through" es literalmente cierto (no hay meso de afilamiento) pero podría leerse como "sin recorte".
- Fix: matizar el mensaje ("sin meso de afilamiento dedicado; el plan cierra en su semana de recuperación").

**[P2] [D8] 4 migraciones sin commitear — EMPEORA vs it03 (PERSISTE agravado).**
- Evidencia [CONFIRMADO]: git `??` en `20260703144654_fix_cejuela_long_peak…`, `20260711120000_fix_cejuela_short…`,
  **`20260711130000_plan_warnings.sql`** (nueva), **`20260711140000_fix_cejuela_all_band…sql`** (nueva).
  Aplicadas a la BD, no versionadas. Fix: commit.

**[P2] [D3] bici-fondo (band=all) lleva ~8.9% Z5+ en específico (PERSISTE, menor).**
- Evidencia [CONFIRMADO]: específico Z5 4.5 + Z6 3.3 + Z7 1.1 = 8.9% (bajo el techo ~13, pero genérico
  para un fondo aeróbico). El motor no especializa distancia `custom`/banda `all`. Fix: brief de especificidad para custom.

**[P2] [D1, menor] H3 crea un 2º meso base idéntico en zonas al 1º (NUEVO, observación).**
- Evidencia [CONFIRMADO]: im-ancla base mo0 = base mo1 en zonas (22.6/61.5/7.3/4.6/1.6/1.6/0.8);
  específico mo2 = mo3. La progresión intra-fase es SOLO de volumen (base IMPACTO 15.24→16.85);
  zonas planas. No es "fallo" de rúbrica (los bloques no son idénticos: el volumen progresa), pero es
  una oportunidad de progresión intra-fase (base1 más aeróbica → base2 introduce algo más de Z3).

### Lo que SÍ está a nivel (con evidencia [CONFIRMADO])

- **Estructura macro (D1)**: base larga bien dimensionada (H3: im-ancla 42% base/33% específico/17% pico/8% taper);
  taper por tier (A 2s long / B 1s / C sin meso, train-through comunicado); pico único/meso; costura pico→IMPACTO→taper.
- **Onda de carga (D2)**: rampa intra-meso ascendente; sobrecarga inter-meso (im-ancla base 15.24→16.85 →
  específico 17.93→19.00); deload 47-49% del IMPACTO; clamp exacto (19.00 con max=19); pico único.
- **Zonas (D3)**: long pico/race SIN Z5+ (targets y sesiones); base 84% Z1Z2; pirámide→race (Z3Z4 11.8→30→41);
  REC 0 sesiones Z4+; limitador natación (half) → hasta 6 sesiones de nado en específico (vs 4 bici/carrera).
- **Honestidad (D7)**: 6 avisos correctos 1:1; dial fuera de doctrina señalado; loading_pattern honesto (H5a);
  determinismo `true` en im-ancla; ediciones del coach intactas (fill-empty, código verificado).

---

## Top fixes para la siguiente iteración

Ordenados por (impacto en score ÷ esfuerzo):

1. **Contenido entrenable end-to-end** (D4, techo #1, 3ª it): resolver coordenada→workout del catálogo y
   crear `workout_assignments` en el harness. Único lever que mueve D4 (12.8→~14) y desbloquea tss_real/eco_real. **Sin esto no se cruza 90.**
2. **Preservar opener por disciplina al capar el taper** (P2 NUEVO sprint): al truncar por `maxPerDay`,
   recortar primero la sesión fácil, no la de calidad. Barato (1 ajuste en el cap + test), devuelve el opener a nat/bici.
3. **Dial `volume_vs_intensity` → horas + fase maintenance** (D6/D1): conectar el dial al presupuesto (oly-diales)
   y una fase maintenance con factor inter-meso 1.0 (edge-mant, el escenario más bajo = 83). Sube D6 y saca a edge-mant de 83.
4. **Carrera a Z4 en el pico de banda corta** (P2 sprint): 1 sesión de ritmo de carrera en el pico short.
5. **Pasada visual de la foto + calendario por día** (D8, 4ª it solo en código): render del banner de avisos,
   ≈, 3 estados de celda, la onda y `plan-day-calendar.tsx`. D8 lleva 4 iteraciones sin verificación visual.
6. **Cerrar P2 baratos**: commit de las 4 migraciones; matizar el mensaje de `sin_taper_train_through`.

## Deuda de medición

1. **D4 sin ejercitar end-to-end**: 0 `workout_assignments`; `planned_load_is_estimate` siempre true →
   D4 y el toggle ECO/TSS real quedan [PLAUSIBLE]. La coordenada existe (session-objective.ts) pero no
   se persiste ni resuelve a catálogo.
2. **Determinismo solo 1×**: `determinismOk=true` únicamente en im-ancla; el resto `null` (igual que it03).
3. **UI sin pasada visual** (4ª it): foto, banner, ≈, 3 estados de celda y el NUEVO `plan-day-calendar.tsx`
   (con objetivos de session-objective.ts) verificados en código, no en render. El motor de objetivos/scheduler
   existe y está testeado, pero no es medible en BD (no persiste objetivos; alimenta gates y UI).
4. **Punto ciego de gate**: `schedUnplaced`/`schedWarnings` miden colocabilidad, no la calidad del reparto de
   intensidad del taper (no detectaron la pérdida de openers de sprint). Falta un gate "≥1 calidad/disciplina en taper".
5. **schedWarnings sin payload**: el JSON solo trae counts; el contenido no se persiste → no auditable sin re-ejecutar.
6. **PMC desde CTL=0 / min_weekly_hours NULL**: TSB/rampa/ACWR proyectados desde 0 sin ≈; el ancla real del PMC no es medible.
7. **available_days "desconocido" irrepresentable** (NOT NULL default 1-7): el aviso `dias_asumidos` no puede existir hasta migrar a nullable.
