# Veredicto del juez experto — Iteración 01 (rúbrica v1)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla) + auditor de producto.
> Batería: 12 planes generados 2026-07-11 (`iteracion-01-gates.json`), BD dev `nlxoxzvtykvjuzbwkubs`.
> Método: SQL directo semana a semana (5 escenarios en profundidad completa: im-ancla,
> half-limitador, maraton, sprint-novato, edge-im-8s; resto agregado + spot-checks) +
> lectura de código para D6/D7/D8. Todo descuento lleva evidencia [CONFIRMADO];
> lo no verificable se marca [PLAUSIBLE] y no descuenta.

## Score

| Escenario | D1/15 | D2/15 | D3/15 | D4/15 | D5/10 | D6/10 | D7/10 | D8/10 | Total /100 |
|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 9 | 14 | 12 | 11 | 9 | 8 | 8 | 8 | **79** |
| im-justo | 9 | 14 | 12 | 11 | 7 | 6 | 8 | 8 | **75** |
| half-limitador | 10 | 14 | 12 | 11 | 9 | 9 | 8 | 8 | **81** |
| oly-diales | 12 | 14 | 3 | 9 | 8 | 8 | 7 | 7 | **68** |
| sprint-novato | 12 | 14 | 3 | 8 | 8 | 7 | 6 | 7 | **65** |
| maraton | 9 | 14 | 12 | 11 | 9 | 8 | 6 | 8 | **77** |
| diez-k | 12 | 14 | 4 | 9 | 9 | 8 | 5 | 7 | **68** |
| bici-fondo | 12 | 14 | 8 | 10 | 9 | 8 | 7 | 8 | **76** |
| duatlon | 12 | 14 | 4 | 9 | 8 | 8 | 6 | 7 | **68** |
| edge-im-8s | 8 | 13 | 12 | 11 | 9 | 8 | 3 | 7 | **71** |
| edge-sin-datos | 11 | 13 | 4 | 9 | 8 | 2 | 3 | 7 | **57** |
| edge-mantenimiento | 6 | 13 | 11 | 10 | 9 | 7 | 4 | 6 | **66** |
| **Media ponderada** | **10.2** | **13.8** | **8.1** | **9.9** | **8.5** | **7.3** | **5.9** | **7.3** | **71 / 100** |

**Score global: 71/100.** La onda de carga (D2) es de calidad profesional y la larga
distancia es creíble (77-81). Lo que hunde la nota: la **banda short está rota a nivel
doctrinal (P0)**, las semanas REC llevan HIT por un bug de código, el TSS planeado es
una plantilla que no escala con el atleta, y los tres edges degradan **en silencio
absoluto** (cero avisos persistidos).

### Verificación de gates por muestreo (juez.md §Método 5)

- **PASS verificados por SQL directo**: deload real (im-ancla meso0: REC 7.5h < mín.
  semana de trabajo 11.2h, recorte 53% dentro del 41-60% Bosquet/Mujika); pico único
  (los 12 planes: exactamente 1 IMPACTO por meso en el `string_agg` de tipos);
  progresión inter-meso (picos específico IM: 17.9→18.9→19.8h, estrictamente
  creciente, +5% por bloque de `mesoAccumulationByMeso`); cero Z5+ en pico long
  (targets Z5-Z8 = null en pico de im-ancla/im-justo/70.3/maraton); budgetRatio
  im-ancla recomputado a mano = 15.2h media de semanas CARGA+IMPACTO / 16h = 0.95 ✓.
- **FAIL**: no existe ningún gate FAIL en esta iteración (12/12 pass), así que verifiqué
  los gates "con señal": `schedWarnings=12` de im-justo es real y explicable — 12
  sesiones prescritas × 5 días disponibles × máx 2/día = 10 huecos → 2 sesiones/semana
  no caben en las semanas build (mecanismo confirmado en session-scheduler.ts:198-204).
- **Bug de gate encontrado**: `schedOffDays` es **tautológico** — mide la salida de
  `buildWeekSchedule` contra la misma `availableDays` que el propio scheduler usa como
  única fuente de días; por construcción no puede fallar jamás (build-plans.ts:256-257
  vs session-scheduler.ts:119-131). Además `pass` ignora deliberadamente
  `schedWarnings` y `budgetRatio`, con lo que "PASS" convive con 12 avisos de overflow.

---

## Hallazgos

### P0

**[P0] [D3] La plantilla de zonas de banda `short` prescribe 29-32% del TIEMPO semanal en Z5-Z8 — contradice la doctrina ancla del propio proyecto y es fisiológicamente inentrenable.**
- Evidencia [CONFIRMADO]:
  - SQL `methodology_zone_templates` (cejuela): short/peak Z5=7, Z6=11, Z7=8, Z8=3
    (29% del tiempo); short/race = 32%; short/base ya lleva 9% Z5+.
  - Los planes lo heredan amplificado por `phaseSequenceFactorForZone` (high ×1.2 en
    peak): targets medios en BD — sprint-novato/diez-k/duatlon/edge-sin-datos pico =
    **34.1% Z5-Z8**; oly-diales (dial -0.7 a intensidad) = **46.7% Z5-Z8**.
  - El propio `docs/metodologias/cejuela.md:140-148` fija el techo: el MÁXIMO tiempo
    ≥VT2 medido en todos los estudios de Cejuela es **11.3%** (élite Half-IM
    polarizado; Tokio 2020 world-class = 10.9%); triatletas populares en base = **~2%**.
    La memoria del proyecto ancla "distribución por tiempo ~88/10/2" y juez.md la
    declara no re-litigable — la plantilla short la viola por un factor de 3-15×.
  - Consecuencia práctica: el 10k a 6h/sem tendría ~2.2h/sem en Z5+ (46 min/sem en
    Z7-Z8); el sprint-novato N3, ~2.9h/sem de VO2max/anaeróbico. Ningún entrenador
    firma eso; para un novato es lesivo.
- Escenarios afectados: oly-diales, sprint-novato, diez-k, duatlon, edge-sin-datos
  (los 5 short). El fix de 2026-07-03 (`fix_cejuela_long_peak_race_no_vo2`) arregló
  la banda long y dejó la short con el patrón inverso del mismo defecto.
- Fix (1 línea de resumen): re-sembrar short/peak/race con Z5+ ≤ 10-12% del tiempo
  (élite) y modular por nivel (~5% para N1-3), replicando el patrón de la migración
  que ya arregló long.

### P1

**[P1] [D3] Las semanas REC llevan sesiones Z6 (HIT) — "descarga" con anaeróbico — por un bug de tipo obsoleto en `fillFotoGridCore`.**
- Evidencia [CONFIRMADO]: SQL — semanas `microcycle_type='REC'` con sesiones Z4+:
  10k (Z6 carrera en 0316 y 0406), duatlón (Z6 bici+carrera en 0323 y 0420),
  edge-sin-datos y oly-diales (**3 sesiones Z6, una por disciplina, en una misma
  semana REC**), bici-fondo (Z5/Z6). La rúbrica D3 lo nombra explícitamente: "REC sin HIT".
- Causa raíz en código: `lib/periodization/foto-fill-core.ts` — `microRows` se fetch-ea
  en :85-95, el paso 3a (:162-203) escribe los tipos SOLO en BD sin mutar el array en
  memoria, y el paso 6 (:275-283) construye la rejilla con `m.microcycle_type` obsoleto
  (null en el primer fill). Resultado: `ZONE_TYPE_SHIFT.REC` (high ×0.42) y
  `QUALITY_FRACTION_BY_TYPE.REC` (×0.4) de foto-fill.ts **nunca se aplican**.
- Escenarios: todos (visible como Z5/Z6 en REC en los 6 planes short/all; en long se
  manifiesta como Z3 en REC — tolerable pero igualmente no intencionado).
- Fix: refrescar `microRows` (o aplicar `typeUpdates` al array en memoria) antes del
  paso 6. Es un fix de ~3 líneas con test.

**[P1] [D7] "TSS PLANEADO" es una plantilla por metodología+fase idéntica para todos los atletas: 620 TSS tanto para 6.4h (10k) como para 17h (IM) — imposible en el primero.**
- Evidencia [CONFIRMADO]: SQL sobre los 12 planes — la serie base es idéntica
  (390/475/561/261…) en el 10k a 6h, el sprint a 8h, el maratón a 9h, el 70.3 a 13h y
  el IM a 16h (solo varía por nº de semanas del meso y el ±5% inter-meso). 620 TSS en
  la semana IMPACTO de 6.4h del 10k implica IF≈0.98 sostenido toda la semana; 645 en
  10.1h del maratón, IF≈0.80. Código: `seed-target-tss-core.ts:104-141` +
  `computeTargetTss` (target-tss.ts:39-59) — midpoint del rango de
  `methodology_phase_guidance` × factor de rampa; ninguna entrada del atleta.
- Lleva `≈` en la UI (planned_load_is_estimate ✓), pero un estimado errado 2-3× no es
  un estimado: es un dato inventado que destruye la confianza del coach que sí conoce
  el TSS de sus atletas.
- Escenarios: los 12 (gravedad máxima en bajo volumen: diez-k, sprint-novato, duatlon, maraton).
- Fix: escalar por horas del plan (p.ej. TSS = Σ horas_disc × IF²(zona dominante) × 100,
  o simplemente midpoint × horas_atleta/horas_referencia_metodología).

**[P1] [D7] Los 3 edges degradan EN SILENCIO: cero avisos persistidos en todo el modelo de datos.**
- Evidencia [CONFIRMADO]: SQL — `periodizations.notes`, `mesocycles.notes` y
  `microcycles.notes` = null/0 filas en edge-im-8s, edge-sin-datos y
  edge-mantenimiento (y en los 12 planes). No existe ninguna tabla de warnings.
  - edge-im-8s: pide IM en 8 semanas y recibe un plan pulido (base 4 + pico 4) sin una
    sola mención a que la ventana es insuficiente — la nota del escenario preguntaba
    "¿avisa o miente?": **miente por omisión**.
  - edge-sin-datos: inventa 11h/sem (FALLBACK_WEEKLY_HOURS triathlon/competitive,
    discipline-volume.ts:204-210) y nivel N5 (resolveLevelNInline default,
    seed-plan-volume-core.ts:446) sin marcar nada — **más horas que el sprint-novato
    que sí declaró 8h**, con IMPACTO de 13h para un desconocido.
  - edge-mantenimiento: fuerza 3 mesos base con sobrecarga progresiva +5% eterna (lo
    contrario de mantener) y no lo comunica.
- Los warnings del scheduler existen y se pintan en la UI del calendario
  (plan-day-calendar.tsx:166-172) pero son efímeros (computados al render); los del
  motor de volumen/estructura no existen en absoluto.
- Fix: canal persistido de avisos del motor (columna notes o tabla `plan_warnings`)
  escrito en generación: ventana < mínimo por distancia, datos asumidos, fase forzada.

**[P1] [D1] Ningún plan tiene fase de descarga/taper: la maquinaria existe pero es inalcanzable, y la semana MÁS grande del plan queda a 2 semanas de un Ironman.**
- Evidencia [CONFIRMADO]: SQL — 0 mesociclos con phase descarga/transición en los 12
  planes; todos terminan en meso "pico" cuyo patrón es CARGA…IMPACTO·REC: el IM ancla
  hace su semana IMPACTO de pico (17.0h, la 3ª mayor del plan) en la semana -2 y llega
  a la carrera tras UNA semana REC al 49%. El taper de 1 semana es idéntico para IM,
  maratón, 70.3 y sprint — la doctrina "taper por tier" (memoria ATP) no está.
- Atribución doble: `buildMesocycles` del harness (scripts/eval/build-plans.ts:100-120)
  solo emite base/especifico/pico; y no existe constructor determinista de macro que
  cree taper (PHASE_VOLUME_FACTOR.taper=0.5 y taperWeekPlan de mesocycle-progression.ts
  están implementados y testeados pero ningún camino de la batería los alcanza).
- Escenarios: los 12 (crítico en im-ancla, im-justo, maraton, half-limitador).
- Fix: constructor de macro determinista con taper por tier (A: 2-3 sem para long, 1
  para short) que el harness reuse.

**[P1] [D4/D8] Monocultivo de sesiones: toda la calidad de la semana cae en la zona argmax y todo el aeróbico en Z1 → 0 sesiones Z2 y foto internamente contradictoria.**
- Evidencia [CONFIRMADO]: SQL zone_distribution sprint-novato — específico/pico: TODAS
  las disciplinas = Z1×3 + Z6×2 por fase (cero Z2, Z3, Z4, Z5); base ciclismo/natación
  = Z1×4 + Z3×3 (cero Z2). Mientras, los targets de la misma semana dicen Z2 = 40-46%
  del TIEMPO: el coach ve "46% del tiempo en Z2" y "0 sesiones cuyo objetivo es Z2" en
  la misma columna de la foto. La salida larga en Z2 (D4) desaparece: en base-bici la
  única aeróbica es Z1.
- Causa: foto-fill.ts:340-372 — `AEROBIC_SESSION_WEIGHT` Z1=1.6 gana siempre con 1-2
  huecos aeróbicos, y la calidad va por `allocateByWeights` a la zona de mayor peso
  (Z6 en short) sin cobertura mínima de las demás.
- Escenarios: los 5 short + bici-fondo parcial; long lo sufre menos (más sesiones →
  Z2/Z3/Z4 sí aparecen: nat Z4×12 en específico del IM ✓).
- Fix: cobertura mínima en el reparto (garantizar ≥1 sesión Z2 cuando Z2% > 25 y rotar
  la zona de calidad entre las activas de la banda en semanas alternas).

**[P1] [D6] La prescripción de sesiones ignora `available_days` aguas arriba: im-justo recibe 12 sesiones/semana para 5 días disponibles.**
- Evidencia [CONFIRMADO]: SQL — semanas build de im-justo: 12 sesiones con
  available_days=[1,2,3,4,6] (10 huecos a 2/día). El scheduler avisa y DEJA FUERA 2
  sesiones cada semana (gates: schedWarnings=12; session-scheduler.ts:198-204 las
  descarta sin apilar ✓), pero la foto sigue contando 12 y las horas se presupuestan
  para 12 → foto ≠ calendario entrenable. `resolveWeeklySessionsByDiscipline`
  (discipline-volume.ts:243) no recibe días disponibles.
- Escenarios: im-justo (12 avisos), sprint-novato (4), oly-diales (8), duatlon (6),
  edge-sin-datos (8).
- Fix: cap de sesiones prescritas = días_disponibles × maxPerDay (con preferencia de
  recorte en fáciles) antes de sembrar plan_volume.

**[P1] [D6] edge-sin-datos: el fallback inventa un atleta "competitivo" (11h, N5, 7 días) en vez de degradar conservador y pedir datos.**
- Evidencia [CONFIRMADO]: plan sembrado a 7.7-13.0h/sem (SQL) sin
  weekly_hours_target ni niveles en BD; código: FALLBACK_WEEKLY_HOURS
  (discipline-volume.ts:204-210) + default N5 (seed-plan-volume-core.ts:439-454). La
  rúbrica D6 exige "detecta y PIDE datos faltantes en vez de asumir en silencio".
  budgetRatio=null en gates confirma que ni el harness pudo evaluar el presupuesto.
- Fix: fallback tier beginner (7h tri) + aviso persistido "horas/nivel asumidos" +
  pregunta al coach en el flujo real.

### P2

**[P2] [D8] `mesocycles.loading_pattern` miente: cicla 2+1/3+1/4+1 por índice de meso y nunca coincide con el patrón real.**
- Evidencia [CONFIRMADO]: SQL — im-ancla meso0 = 5 semanas CARGA·CARGA·CARGA·IMPACTO·REC
  (real 4+1) etiquetado "2+1"; el patrón real lo decide `mesocycleWeekPlan` por fase.
  Origen: build-plans.ts:115 (`["2+1","3+1","4+1"][i % 3]`).
- Fix: derivar la etiqueta de `loadingPatternForPhase` o dejarla null.

**[P2] [D6/D8] El dial `volume_vs_intensity` no toca el volumen: solo re-pesa zonas.**
- Evidencia [CONFIRMADO]: horas de oly-diales idénticas a la fórmula sin dial
  (7.0 = 10×0.85×0.82 …); solo los % de zona difieren del comparador sin diales
  (edge-sin-datos, misma distancia/banda: pico Z5+ 34.1% → 46.7%). Es el comportamiento
  documentado (zone-emphasis.ts:268-271) pero el nombre promete horas al coach.
  Nota positiva [CONFIRMADO]: los diales SÍ mueven el plan (Fase 5 funciona) y el
  recompute respeta `is_manual_override` (coach-dial-recompute.ts:232-239).
- Fix: renombrar (p.ej. `easy_vs_hard_emphasis`) o conectar el extremo -1/+1 al
  presupuesto de horas.

**[P2] [modelado] harnessFindings confirmados, con matiz importante en el primero.**
- (a) `athletes.modality` diverge del tipo TS `Modality` — [CONFIRMADO], pero el motor
  de volumen NO lee esa columna: `resolveModality` usa `athlete_goal_events.sport`
  (seed-plan-volume-core.ts:47-58), así que el camino mono-deporte SÍ se activa con
  datos reales (maratón/10k = solo carrera; bici-fondo = solo ciclismo; duatlón = SIN
  natación fantasma — todo verificado por SQL). El daño real: la columna es
  semi-muerta/ambigua y 'duathlon' es irrepresentable como modality de atleta.
  Severidad P2, no P0.
- (b) `available_days NOT NULL default {1..7}` hace irrepresentable el "no lo sé" —
  [CONFIRMADO]: el edge-sin-datos cayó al default 1-7 y el motor planificó 9 sesiones
  como si el atleta hubiera confirmado disponibilidad total.
- Fix: alinear CHECK↔tipo (o retirar la columna del camino del motor) + available_days
  nullable con semántica "desconocido".

**[P2] [D8] Migración `fix_cejuela_long_peak_race_no_vo2` sin commitear y con versión divergente BD↔repo.**
- Evidencia [CONFIRMADO]: fichero untracked
  `supabase/migrations/20260703120000_fix_cejuela_long_peak_race_no_vo2.sql` vs BD
  `schema_migrations` versión `20260703144654` (mismo nombre). El cambio de datos está
  aplicado pero no capturado limpio en el repo.
- Fix: commit + renombrar el fichero al timestamp aplicado.

**[P2] [gates] `schedOffDays` tautológico y `pass` que ignora avisos.**
- Evidencia [CONFIRMADO]: build-plans.ts:256-257 comprueba los días de la salida del
  scheduler contra la misma lista que el scheduler usa para colocar; no puede fallar.
  `pass` no considera schedWarnings ni budgetRatio (por diseño, pero "PASS" con 12
  avisos confunde).
- Fix: gate de coherencia foto↔calendario (sesiones prescritas vs colocadas) y separar
  "pass duro" de "avisos".

**[P2] [D2] La semana IMPACTO excede el objetivo declarado del atleta en ~24% sin techo.**
- Evidencia [CONFIRMADO]: im-ancla IMPACTO 19.8h vs weekly_hours_target 16h (SQL);
  athletes.max_weekly_hours existe pero es null y nadie lo consulta. El presupuesto EN
  MEDIA se respeta (0.85-0.95 ✓, criterio de la rúbrica), así que no descuenta D2 — es
  pulido de contrato: el doc de discipline-volume.ts:218 dice que el target "es su
  semana pico" y la rampa lo desmiente.
- Fix: clamp con max_weekly_hours cuando exista + etiqueta "semana pico +X%" en la foto.

### Lo que SÍ está a nivel (sin hallazgo, con evidencia)

- **Onda de carga**: rampa intra-meso 0.82→1.18, REC 45-55%, pico único penúltima
  semana, +5% entre mesos de la misma fase, presupuesto medio 0.91-0.95 — verificado
  semana a semana en 8 planes. La "foto plana" está muerta (21 valores distintos de
  horas en 24 semanas del IM).
- **Larga distancia doctrinal**: base 84% ≤VT1, específico/pico sin Z5+ (migración
  efectiva), progresión pirámide→ritmo de carrera (Z3+Z4: 12%→30%→41%) coherente con
  Muñoz 2014 (macro-Z2 28±13%).
- **Limitador (70.3)**: natación limitada recibe MÁS — share 18.6% vs 13.4% del IM
  equivalente, +1 sesión (4-6/sem vs 3-4) y calidad Z4 específica de natación que
  bici/carrera no llevan; bonus D-A proporcional a la brecha con rationale
  [heuristica] correcto.
- **Preservación de ediciones del coach**: fill-empty re-asegura NULL en SQL (RPC),
  el motor jamás reescribe `microcycle_zone_targets` (solo el coach vía
  shape_foto_distribution marca override), y el recompute de diales salta microciclos
  bloqueados y la inversa — 3 rutas verificadas en código.
- **Producto**: la foto pinta ≈ cuando la carga es estimada
  (fetch-foto-core.ts:602 + periodization-foto.tsx:1261), contrato de 3 estados de
  celda implementado (:845-854), calendario-día con warnings visibles y con
  available_days + nivel REALES del atleta (page.tsx:296-304, :484-488), y una
  disciplina de marcadores [evidencia]/[heuristica] en código y docs/metodologias/ (8
  docs) que pocos productos comerciales tienen.
- **Duatlón**: dos disciplinas de verdad (0 filas de natación en volumen y zonas),
  split 55/45 bici-carrera. **Mono-deporte**: maratón y 10k 100% carrera; bici-fondo
  100% ciclismo.

---

## Top fixes para la siguiente iteración

Ordenados por (impacto en score ÷ esfuerzo):

1. **Re-sembrar la plantilla short/race de cejuela** (P0): Z5-Z8 ≤10-12% del tiempo en
   pico élite, ~5% para novatos; misma cirugía que la migración que arregló long.
   Migración de datos pura — desbloquea ~7-9 pts de D3 en 5 escenarios.
2. **Fix del `microcycle_type` obsoleto en `fillFotoGridCore`** (P1): refrescar
   microRows tras el tipado (≈3 líneas + test) — elimina el HIT en REC de toda la
   batería.
3. **Escalar `target_tss` con las horas del atleta** (P1): sustituir el midpoint plano
   por midpoint × (horas_semana/horas_referencia) o IF²×horas — 1 función + test.
4. **Canal de avisos persistido del motor** (P1): columna/tabla de warnings + 3 avisos
   concretos (ventana insuficiente por distancia, datos asumidos, fase forzada) — cura
   la mitad de D7 en los tres edges.
5. **Cobertura mínima de zonas en el reparto de sesiones** (P1): nunca 0 sesiones Z2
   con Z2%>25; rotar la zona de calidad dentro de la banda — repara la contradicción
   foto/targets y la salida larga Z2.
6. **Cap de sesiones por available_days** (P1): min(prescritas, días×2) en
   `resolveWeeklySessionsByDiscipline` — reconcilia foto y calendario.
7. **Taper por tier en el constructor de macro determinista** (P1): crear meso descarga
   (la maquinaria taperWeekPlan/PHASE_VOLUME_FACTOR ya existe) y que build-plans.ts lo
   use — pero exige decidir dónde vive el constructor de macro sin LLM.

## Deuda de medición

1. **Determinismo no verificado**: una sola generación por escenario; el harness
   debería generar 2× y diffear (mismo input → mismo plan). Hoy es [PLAUSIBLE] (cero
   aleatoriedad en el código leído), no [CONFIRMADO].
2. **La batería no ejercita taper/race/transición ni metodologías ≠ cejuela**:
   `buildMesocycles` solo emite base/especifico/pico y siempre cejuela → D1 no puede
   medir "taper por tier" de verdad y la divergencia entre metodologías queda sin gate.
3. **Gate de coherencia foto↔calendario ausente**: nadie mide sesiones prescritas vs
   colocadas (im-justo pierde 2/semana en silencio salvo por el aviso textual).
4. **Gate de doctrina de tiempo-en-zona ausente**: un umbral automático "Z5+% ≤ X por
   banda/fase" habría cazado el P0 sin juez. Recomendado añadirlo a computeGates.
5. **"Entrenable" (D4) no medible end-to-end**: la coordenada
   (disciplina×zona×objetivo×nivel) existe en cada sesión, pero la batería nunca
   resuelve coordenada→workout_blocks ni crea assignments (workout_assignments=0,
   tss_real/eco_real=null en los 12 planes) — el enlace al catálogo queda sin ejercitar.
6. **`available_days` "desconocido" irrepresentable** (NOT NULL default 1-7): el edge
   sin-datos no puede ejercitar el estado real "no me lo ha dicho" hasta la migración.
7. **UI no verificada visualmente**: ≈, 3 estados de celda, warnings del calendario y
   panel de diales verificados EN CÓDIGO (ficheros/líneas citados), no con captura
   renderizada — D8 puntuado sobre código; una pasada visual (preview) cerraría el hueco.
8. **PMC/coach-metrics sin ancla**: current_ctl=null en los 12 atletas → TSB/rampa
   proyectados arrancan de CTL=0 sin marcarse como "sin ancla" (fetch-foto-core.ts:646);
   no descontado por falta de criterio en rúbrica, pero merece flag ≈ propio.
