# Veredicto del juez experto — Iteración 02 (rúbrica v1)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla) + auditor de producto.
> Batería: 12 planes generados 2026-07-11 (`iteracion-02-gates.json`), BD dev `nlxoxzvtykvjuzbwkubs`.
> Método: SQL directo semana a semana (5 escenarios en profundidad completa: im-ancla,
> sprint-novato, diez-k, edge-sin-datos, edge-im-8s; resto medio + spot-checks) + lectura de
> código para D6/D7/D8 (build-default-macro, plan-warnings, foto-fill/-core, target-tss,
> phase-mapping, mesocycle-progression, build-plans, plan-warnings.tsx, page.tsx). Todo
> descuento lleva evidencia [CONFIRMADO]; lo no verificable se marca [PLAUSIBLE] y no descuenta.
> Rúbrica v1 sin cambios → scores comparables con it01 (71/100).

## Delta vs it01

Los 14 hallazgos del veredicto 01, re-verificados HOY contra BD y código frescos:

| # | Hallazgo it01 | Estado it02 | Evidencia fresca |
|---|---|---|---|
| 1 | **P0 [D3]** short prescribe 29-32% del tiempo en Z5-Z8 | **RESUELTO** | SQL `methodology_zone_templates` cejuela short: Z5+ = 2/6/7/8% por fase; 'all' = 2/8/8/8% (migraciones 20260711120000/140000 aplicadas). Targets reales: sprint-novato/diez-k/duatlon/edge-sin-datos pico = 8.7% (antes 34.1%) |
| 2 | P1 [D3] semanas REC con sesiones Z6 (HIT) | **RESUELTO** | SQL sobre los 12 planes: **0 sesiones Z4+ en semanas REC** (chequeo más duro que el gate, que mira Z5+). Fix en código: foto-fill-core.ts:247-257 refresca `microRows` en memoria tras el tipado |
| 3 | P1 [D7] TSS plantilla idéntica para 6h y 17h | **RESUELTO** | `computeZoneWeightedTss` (target-tss.ts:92-110): TSS = horas×Σ(pct×IF²)×100. BD: 47-58 TSS/h en los 12 planes (IF 0.69-0.76, humano), sube con la fase (49→53→55). Recomputado a mano: base long 11.2h → 566 ≈ 553 BD ✓ |
| 4 | P1 [D7] edges degradan en silencio | **RESUELTO** | Tabla `plan_warnings` (migración 20260711130000) + banner UI (plan-warnings.tsx, page.tsx:483). 5 avisos correctos en BD; bonus: im-justo avisa proactivamente `ventana_insuficiente` (16<20 sem para IM) |
| 5 | P1 [D1] ningún plan tiene taper | **RESUELTO** (con secuela P1 nueva) | `buildDefaultMacro` + `taperWeeksFor`: meso Descarga en 11/11 planes con evento (2 sem long / 1 short, tier A); factores 0.5/0.3 del target verificados (16h→8.0/4.8 im-ancla). Secuela: REC redundante justo antes (hallazgo nuevo #1) |
| 6 | P1 [D4/D8] monocultivo de sesiones (0 Z2, argmax) | **RESUELTO** | Grids sprint-novato/diez-k/im-ancla/edge-sin-datos: Z2 presente en todas las disciplinas/semanas, cobertura de calidad en orden de peso (foto-fill.ts:391-404, Z2_COVERAGE_MIN_WEIGHT=20), rotación por disciplina visible |
| 7 | P1 [D6] prescripción ignora available_days (12 ses / 5 días) | **RESUELTO** | im-justo ahora 10 sesiones/sem = exactamente 5 días×2; sprint-novato 6/4 días; gate nuevo `schedUnplaced`=0 en los 12 (build-plans.ts:304-308: prescrito−colocado) |
| 8 | P1 [D6] edge-sin-datos inventa atleta competitivo sin marcar | **PARCIAL → P2** | Ahora avisa (`horas_asumidas`+`nivel_asumido` en BD) pero el fallback sigue siendo ≈11h/N5 con IMPACTO 13.0h (SQL semanas; sin weekly_hours_target en athletes) |
| 9 | P2 [D8] loading_pattern miente (cicla 2+1/3+1/4+1) | **RESUELTO** | BD: im-ancla 4+1/4+1/3+1/3+1/3+1/null — coincide con las semanas reales de cada meso (verificado contra los tipos); build-default-macro.ts:115 la deriva del chunk real, taper null |
| 10 | P2 [D6/D8] dial volume_vs_intensity no toca horas | **PERSISTE** | oly-diales horas = escala exacta 10/11 de edge-sin-datos (misma banda/estructura: 7.0/8.5/10.0 vs 7.7/9.4/11.0); solo cambian los % de zona |
| 11 | P2 [modelado] modality CHECK↔TS + available_days NOT NULL | **PERSISTE** | athletes.available_days=[1..7] en edge-sin-datos (default, "desconocido" irrepresentable); harnessFindings de it02 lo re-documentan |
| 12 | P2 [D8] migración cejuela-long sin commitear y divergente | **PARCIAL** | Renombrada al timestamp aplicado (20260703144654 ✓) pero sigue `??` untracked — y ahora acompañada de las 3 nuevas 20260711* también sin commit (`git status`) |
| 13 | P2 [gates] schedOffDays tautológico, pass ignora avisos | **RESUELTO** | schedOffDays eliminado; gates duros nuevos: `schedUnplaced`, `z5TimeCeilingWeeks` (techo 13%), `recWeeksWithHit`, `missingExpectedWarnings` (build-plans.ts:337-347). schedWarnings sigue informativo (soft) pero los duros cubren lo que importa |
| 14 | P2 [D2] IMPACTO +24% sobre target sin techo | **PARCIAL** | Clamp de max_weekly_hours implementado pero **inejercitable**: max_weekly_hours NULL en los 12 atletas de la batería (SQL); im-ancla IMPACTO 19.8h vs target 16h sigue ahí (presupuesto en MEDIA sí: 0.94) |

**Score por dimensión, it01 → it02**: D1 10.2→13.6 · D2 13.8→14.0 · D3 8.1→12.9 ·
D4 9.9→12.7 · D5 8.5→8.8 · D6 7.3→7.8 · D7 5.9→8.6 · D8 7.3→7.9.

## Score

| Escenario | D1/15 | D2/15 | D3/15 | D4/15 | D5/10 | D6/10 | D7/10 | D8/10 | Total /100 |
|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 13 | 14 | 13 | 13 | 9 | 8 | 9 | 8 | **87** |
| im-justo | 13 | 14 | 13 | 13 | 9 | 8 | 9 | 8 | **87** |
| half-limitador | 13 | 14 | 13 | 13 | 8 | 9 | 9 | 8 | **87** |
| oly-diales | 15 | 14 | 12 | 12 | 8 | 8 | 8 | 8 | **85** |
| sprint-novato | 14 | 14 | 12 | 12 | 9 | 8 | 9 | 8 | **86** |
| maraton | 13 | 14 | 13 | 13 | 9 | 8 | 9 | 8 | **87** |
| diez-k | 14 | 14 | 13 | 13 | 9 | 8 | 9 | 8 | **88** |
| bici-fondo | 15 | 14 | 13 | 13 | 9 | 8 | 9 | 8 | **89** |
| duatlon | 15 | 14 | 14 | 13 | 9 | 8 | 9 | 8 | **90** |
| edge-im-8s | 12 | 14 | 12 | 13 | 9 | 8 | 8 | 8 | **84** |
| edge-sin-datos | 15 | 14 | 13 | 12 | 8 | 5 | 7 | 8 | **82** |
| edge-mantenimiento | 11 | 14 | 14 | 12 | 9 | 8 | 8 | 7 | **83** |
| **Media** | **13.6** | **14.0** | **12.9** | **12.7** | **8.8** | **7.8** | **8.6** | **7.9** | **86 / 100** |

**Score global: 86/100 (it01: 71).** Los 8 fixes del ciclo son reales y verificados en BD:
la banda short vuelve a la doctrina, las REC son descarga de verdad, el TSS es del atleta,
los edges avisan, hay taper por tier y la foto cuadra con el calendario (`schedUnplaced=0`).
Ya no hay ningún hallazgo que rompa la credibilidad (P0=0) y queda UN solo P1: la costura
meso-pico→taper produce 3 semanas casi planas de suavidad antes del evento A. El resto es
pulido (P2) y deuda de medición. Aún no es el "entrenador profesional" de 90+: le faltan los
openers de race-week, targets que no contradigan a las sesiones en REC/AJUSTE, y ejercitar
clamp/tier/determinismo en la batería.

### Verificación de gates por muestreo (juez.md §Método 5)

- **PASS verificados por SQL directo**: `recWeeksWithHit=0` — re-comprobado con criterio MÁS
  duro (Z4+ en vez de Z5+): 0 sesiones en los 12 planes ✓. `planWarnings` — los counts del
  JSON (1/1/2/1) coinciden 1:1 con las filas de `plan_warnings` ✓. `z5TimeCeilingWeeks=0` —
  máximo real short = 11.0% (taper) < techo 13 ✓. `budgetRatio` im-ancla recomputado a mano:
  media CARGA+IMPACTO 15.11h / 16h = 0.94 ✓ exacto. `deload` im-ancla meso0: REC 7.5h vs mín.
  semana trabajo 11.2h = recorte 53% (41-60% Bosquet/Mujika) ✓. Pico único: 1 IMPACTO/meso en
  los 12 ✓ (string_agg de tipos).
- **FAIL**: no existe ningún gate FAIL en it02 (12/12 PASS). Verifiqué los gates "con señal":
  `schedWarnings` 3/5/5/1 (half/oly/sin-datos/duatlon) son reales pero su CONTENIDO no se
  persiste en el JSON (solo el count) → no auditable sin re-ejecutar el scheduler (va a deuda).
- **Diseño de gates**: `z5TimeCeilingWeeks` EXIME a los escenarios con diales
  (build-plans.ts:257) — decisión deliberada ("intención del coach") pero deja el cruce
  doctrinal del dial sin ningún vigilante (ver hallazgo #3). El bug tautológico de it01
  (schedOffDays) está eliminado y `pass` ahora incluye los duros que importan.

---

## Hallazgos

### P0

**Ninguno.** El P0 de it01 (short 29-32% Z5+) está resuelto y verificado en plantillas Y en
targets reales de los 5 planes short; no ha aparecido ningún hallazgo nuevo de esa gravedad.

### P1

**[P1] [D1] REC redundante inmediatamente antes del taper: el último estímulo fuerte queda a ~4 semanas del evento A y el atleta encadena 3 semanas suaves casi planas.**
- Evidencia [CONFIRMADO] (SQL semana a semana, los 5 planes con taper de 2 semanas):
  - im-ancla: IMPACTO 17.0h (22-jun) → REC **7.9h** → AJUSTE **8.0h** (¡sube!) → AJUSTE 4.8h → carrera.
  - im-justo: REC 5.4 → AJUSTE 5.5; half-limitador: REC 6.4 → AJUSTE 6.5; maraton: REC 4.5 →
    AJUSTE 4.5; edge-im-8s: REC 5.9 → AJUSTE 6.0 (en una ventana de 8 semanas: 3 de las 8 suaves).
  - Causa en código: `buildDefaultMacro` cierra el último meso de carga (pico) con el patrón
    estándar rampa→IMPACTO→REC (mesocycle-progression.ts, `mesocycleWeekPlan`) y a continuación
    empieza el meso descarga con factor 0.5 — la REC (≈0.47) y la 1ª semana de taper (0.5)
    quedan al mismo nivel. Era deuda consciente del ciclo anterior; ahora está [CONFIRMADO] en BD.
- Doctrina: el taper de 2-3 semanas (Bosquet 2007/Mujika) parte del ÚLTIMO bloque de carga —
  la semana previa al taper no es una descarga: aquí el atleta pierde frescura-forma con 21-27
  días sin estímulo de sobrecarga antes de un IM/maratón (riesgo real de detraining leve).
- Escenarios: im-ancla, im-justo, half-limitador, maraton, edge-im-8s (los short con taper de
  1 semana NO lo sufren: REC 5.0→AJUSTE 3.5 en oly, caída real).
- Fix (1 línea): cuando el meso siguiente es descarga, el pico termina en IMPACTO (patrón
  "n+0") y el taper absorbe la recuperación como su primera semana.

### P2

**[P2] [D3/D8] Los % objetivo no se modulan por tipo de semana: la foto muestra targets de fase/race en semanas cuyo reparto es (correctamente) todo fácil.**
- Evidencia [CONFIRMADO]: microcycle_zone_targets idénticos para CARGA/IMPACTO/REC dentro del
  meso (im-ancla específico: 30.1% Z3Z4 también en la REC cuyas sesiones son Z1×1+Z2×1); en
  Descarga el mapeo descarga→race (phase-mapping.ts:36) pone 43.3% Z3Z4 (long) / 11.0% Z5+
  (short) mientras las sesiones del taper son Z1/Z2 (+nat Z3). El coach lee "43% del tiempo a
  ritmo de carrera" y ve 6 sesiones suaves en la misma columna.
- Sub-caso race-week sin calidad: diez-k AJUSTE = Z1×1+Z2×1, CERO sesiones de calidad en
  semana de competición (target 11% Z5+); en long no hay openers de bici/carrera (solo 3
  shorts llevan 1×Z4 de natación/único opener). El taper mantiene intensidad por doctrina —
  las sesiones no la mantienen.
- Fix: modular los targets persistidos por tipo de semana (o etiquetar en la foto "mix de la
  fase") + suelo de 1 sesión de calidad corta en AJUSTE cuando la fase-race lo pida.

**[P2] [D3/D7] El dial de intensidad cruza el techo doctrinal en silencio.**
- Evidencia [CONFIRMADO]: oly-diales (volume_vs_intensity −0.7): Z5+ = 13.5% del tiempo en
  pico y **16.9% en taper** vs techo Cejuela 11.3% (docs/metodologias/cejuela.md, gate=13%).
  El gate z5TimeCeiling exime a los diales por diseño (build-plans.ts:257) y plan_warnings no
  tiene código para ello → nadie se entera de que el coach ha salido de la doctrina.
- Fix: respetar el dial pero persistir aviso `dial_fuera_doctrina` cuando Z5+ proyectado > techo.

**[P2] [D3] sprint-novato: la carrera no tiene NINGUNA sesión ≥Z4 en todo el plan — el cap de duras con 4 días borra la intensidad de competición de la disciplina de impacto.**
- Evidencia [CONFIRMADO]: grid completo — carrera: base Z1/Z2/Z3, pico Z2/Z3, taper Z1/Z2;
  nat y bici sí llevan Z4. Causa: hardCap = días(4) − largas(2) = 2 (foto-fill.ts:443-448) y
  la degradación empieza por carrera (DEMOTE_ORDER, doctrina de impacto). El duatlón (7 días)
  demuestra el contraste: carrera Z4 + bici Z4/Z5 ✓.
- Matiz: para un N3 es prudencia defendible (lesividad), pero el parcial de carrera de un
  sprint se corre a Z4-Z5 y el plan no lo toca nunca — un coach metería ritmos cortos de
  competición o estriding.
- Fix: nLongs sensible a la banda/distancia (sprint con 8h no reserva 2 días de larga → cap 3).

**[P2] [D6/D7] edge-sin-datos: el fallback sigue siendo un atleta competitivo (≈11h, N5, IMPACTO 13.0h) — ahora declarado, no corregido.**
- Evidencia [CONFIRMADO]: SQL semanas 7.7-13.0h sin weekly_hours_target ni niveles en BD; los
  2 avisos (`horas_asumidas`, `nivel_asumido`) existen y son claros (gran mejora vs it01, por
  eso baja de P1 a P2). La rúbrica pide "detecta y PIDE": detecta y cuenta, pero siembra más
  volumen que el sprint-novato que sí declaró 8h.
- Fix: fallback tier prudente (7-8h) + flujo real que pregunte al coach antes de sembrar.

**[P2] [D2/D6] max_weekly_hours NULL en los 12 atletas: el clamp nuevo es inejercitable y la semana IMPACTO sigue +24% sobre el target declarado.**
- Evidencia [CONFIRMADO]: SQL athletes (12× null); im-ancla IMPACTO 19.8h vs target 16h. El
  presupuesto EN MEDIA se respeta (0.85-0.95, criterio de rúbrica → sin descuento D2); es
  contrato: el clamp existe en código pero ningún dato de la batería lo activa.
- Fix: poblar max_weekly_hours en ≥1 atleta de la batería + etiqueta "semana pico +X%" en la foto.

**[P2] [D6/D8] `volume_vs_intensity` sigue sin tocar el volumen (persiste it01).**
- Evidencia [CONFIRMADO]: horas de oly-diales = 10/11 × horas de edge-sin-datos exactamente
  (7.0/8.5/10.0 vs 7.7/9.4/11.0; misma banda y estructura); solo difieren los % de zona.
- Fix: renombrar el dial o conectar el extremo −1/+1 al presupuesto de horas.

**[P2] [modelado] `athletes.modality` CHECK↔tipo TS divergente + `available_days` NOT NULL (persisten it01).**
- Evidencia [CONFIRMADO]: edge-sin-datos cae al default [1..7] — "no me lo ha dicho" sigue
  siendo irrepresentable y `dias_asumidos` no puede existir como aviso; 'duathlon' sigue
  irrepresentable como modality (el motor usa athlete_goal_events.sport, daño acotado).
- Fix: available_days nullable con semántica "desconocido" + alinear CHECK↔tipo.

**[P2] [D8] CUATRO migraciones sin commitear: los cambios de BD de esta iteración no están capturados en el repo.**
- Evidencia [CONFIRMADO]: `git status` → `??` en 20260703144654 (renombrada ✓ pero untracked),
  20260711120000 (short ceiling), 20260711130000 (plan_warnings), 20260711140000 (all ceiling).
  Todas aplicadas en BD (plantillas y tabla verificadas) — el repo no las tiene.
- Fix: commit de las 4.

**[P2] [D1/D7] edge-mantenimiento: +5% de sobrecarga eterna entre mesos base contradice "mantener", y el aviso no lo cuenta.**
- Evidencia [CONFIRMADO]: IMPACTO 7.6→8.0→8.4h (mesos 0→1→2, +5% compuesto); el aviso
  `sin_evento` habla de zonas/taper pero no de que el plan sigue construyendo volumen sin fin.
  Mejora real vs it01 (avisa, intensidad 89% Z1Z2 ✓ REC limpias ✓) — queda el contrato del
  "mantenimiento" sin plantilla propia.
- Fix: racha de mesos maintenance → factor inter-meso 1.0 (mesoAccumulationByMeso ya devuelve
  1.0 para no-carga; forzar fase maintenance en vez de base en el harness/producto).

**[P2] [D4] sprint-novato race week: 6 sesiones de ~28 min para un novato de 4 días.**
- Evidencia [CONFIRMADO]: AJUSTE 2.8h / 6 sesiones (SQL); frecuencia 100% de la semana CARGA
  mantenida en taper. Mujika recomienda mantener frecuencia ≥80% — en élite; para N3 con 4
  días, 6 micro-sesiones (2 dobles) es poco realista; 3-4 sesiones sería lo entrenable.
- Fix: cap de sesiones del taper = min(sesiones CARGA, días disponibles).

### Lo que SÍ está a nivel (sin hallazgo, con evidencia)

- **Onda de carga**: rampa intra-meso, REC 45-55%, pico único/meso, +5% entre mesos de la
  misma fase (17.9→18.9→19.8 en IM), presupuesto medio 0.85-0.95, 22 valores distintos de
  horas en 24 semanas — verificado semana a semana en los 12.
- **TSS creíble**: 47-58 TSS/h, escala con horas Y con fase; fórmula horas×ΣIF²×100 anclada
  al atleta, fallback midpoint solo sin datos.
- **Zonas doctrinales**: long pico/race sin Z5+ (persiste ✓); short pico 8.7% ≤ techo; base
  84-89% Z1Z2; progresión pirámide→ritmo carrera (Z3Z4 11.8→30.1→41.4 en IM).
- **REC de verdad**: 0 sesiones Z4+ en REC en los 12 planes; sesiones ↓ (10-12→6, 4→2).
- **Taper por tier**: 2 sem long / 1 short, factores 0.5→0.3/0.35 exactos, mix race
  (intensidad mantenida en targets), 1×Z4 opener en 3 shorts.
- **Foto = calendario**: cap por días×2 (im-justo 10/10), hardCap de duras cruzado,
  schedUnplaced=0 y schedHardStackDays=0 en los 12.
- **Individualización viva**: limitador 70.3 → natación 16% del tiempo + 4.0 ses/sem vs 3.1
  de las otras y calidad Z4 propia; N3→6 ses vs N5→9 vs N6→12; duatlón sin natación fantasma;
  mono-deporte 100% limpio.
- **Honestidad de producto**: warnings persistidos + banner (código verificado), ≈ en
  estimados, ediciones del coach intactas (fill-empty salta tipos/celdas no nulos,
  foto-fill-core.ts:231,316-326), loading_pattern honesto.

---

## Top fixes para la siguiente iteración

Ordenados por (impacto en score ÷ esfuerzo):

1. **Fusionar la REC del pico con el taper** (P1): si el meso siguiente es descarga, el pico
   termina en IMPACTO y el taper arranca como recuperación — build-default-macro/
   mesocycle-progression, ~1 condición + test. Quita el único P1 (5 planes long).
2. **Targets modulados por tipo de semana** (P2 #2): aplicar el shift REC/AJUSTE también al %
   persistido (o etiquetar "mix de fase" en la foto) — mata la contradicción targets↔sesiones
   en los 12 planes y sube D3/D8.
3. **Suelo de calidad en race week** (P2 #2b): ≥1 sesión corta de intensidad de carrera en el
   taper (openers bici/carrera en long, calidad en shorts — diez-k hoy compite tras 2 semanas
   sin tocar ritmo).
4. **Aviso `dial_fuera_doctrina`** (P2 #3): warning persistido cuando el dial proyecta Z5+ >
   techo (13%); el gate ya exime, el motor no puede callar.
5. **hardCap sensible a la distancia** (P2 #4): reservar días de larga solo si la disciplina
   tiene salida larga real en esa banda (sprint 4 días → cap 3 → carrera recupera su Z4).
6. **Batería que ejercite el clamp y el fallback prudente** (P2 #5/#6): 1 atleta con
   max_weekly_hours poblado + fallback sin-datos a 7-8h; y de paso tier B/C en un escenario.
7. **Commit de las 4 migraciones untracked** (P2 #9): 10 minutos, cierra la brecha repo↔BD.

## Deuda de medición

1. **Determinismo sigue sin verificar**: una sola generación por escenario; falta el gate 2×
   (mismo input → diff vacío). Sigue [PLAUSIBLE] por código, no [CONFIRMADO].
2. **schedWarnings sin payload**: el JSON solo trae counts (3/5/5/1); el contenido de los
   avisos del scheduler no se persiste → no auditable sin re-ejecutar. Añadir los textos al
   gates JSON.
3. **tier siempre "A"**: build-plans.ts:556 fija tier A → taper B (1 sem) y C (train-through)
   y la transición post-evento siguen sin ejercitarse; metodologías ≠ cejuela tampoco.
4. **Contenido entrenable (D4) sin ejercitar end-to-end**: la coordenada
   disciplina×zona×objetivo×nivel existe, pero la batería sigue sin resolver
   coordenada→workout del catálogo ni crear assignments [PLAUSIBLE, no re-verificado en it02]
   — D4 sigue puntuando etiquetas, no entrenos enlazados.
5. **max/min_weekly_hours y current_ctl nunca poblados**: el clamp de horas y el ancla del
   PMC (TSB/rampa proyectados desde CTL=0 sin ≈) no son medibles con los atletas actuales.
6. **available_days "desconocido" irrepresentable** (NOT NULL default 1-7): el aviso
   `dias_asumidos` no puede existir hasta la migración a nullable.
7. **UI sin pasada visual**: banner de warnings, ≈, 3 estados de celda y foto verificados EN
   CÓDIGO (fichero:línea citados); falta captura renderizada para cerrar D8.
8. **Diales → macro no medible**: `progresion_base_vs_especifico` no llega a buildDefaultMacro
   (los límites de fase no se mueven); si es contrato deseado, documentarlo; si no, gate.
