# Veredicto del juez experto — Iteración 15 (rúbrica v2, dos ejes)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla) + auditor de producto.
> **Re-puntúa la ESTRUCTURA (eje 1)** tras 4 commits que atacan 2 hallazgos de it14: el P1 de
> D3 (`carrera` sin Z4+ en tri) y el realismo de la sesión larga (D4). BD dev `nlxoxzvtykvjuzbwkubs`,
> HEAD `64cf739` (2026-07-14 08:21). Contexto: `iteracion-15-gates.json`,
> `iteracion-14-veredicto.md` (v2 previo: 91.3/100, 1 P1).

## Método aplicado

1. Leí los 6 commits de it15 (`1db4df0`, `f5daa8d`, `20a5a19`, `d18673e`, `41e9f69`, `64cf739`)
   completos (no solo el mensaje) — `foto-fill.ts`, `discipline-volume.ts`,
   `assign-catalog-workouts.ts`, `seed-plan-volume-core.ts`, `foto-fill-core.ts` y la migración
   `20260714120000_add_planned_duration_to_assignments.sql`.
2. Confirmé `git status`/`git diff --stat` limpios: HEAD=`64cf739`, sin cambios sin commitear —
   lo que hay en BD corresponde exactamente al código que audito.
3. Interrogué `microcycle_zone_distribution` (sesiones prescritas por disciplina×zona×fase) para
   los 9 planes multi-disciplina del P1 de it14, `workout_assignments.planned_duration_s` (la
   duración REAL asignada del largo) para los 12, `microcycle_zone_targets` (% TIEMPO por zona,
   la métrica real de la doctrina 88/10/2 y del techo Z5+ — **distinta** de la tabla de sesiones)
   y `plan_warnings` para honestidad.
4. **Re-derivé desde cero** (no cité) 3 gates que it14 dejó como deuda de medición: ≤1 dura/día
   real, ≥48h entre duras de la MISMA disciplina, y REC sin HIT — las tres contra la zona
   ENTREGADA real (`workout_blocks.zone_id` vía `workout_assignments.workout_id`), no la
   prescrita. Esto destapó el hallazgo P1 nuevo de D5 (ver abajo) que un muestreo dirigido no
   habría encontrado.
5. Corrí la suite completa (`npx vitest run`: **121 archivos / 2315 tests, todos verdes**) y
   `tsc --noEmit` (**0 errores**) — no como sustituto de la verificación en BD, sino para
   descartar regresiones de código fuera del área tocada.
6. Muestreo dirigido de gates: 1 PASS fresco (`z5TimeCeilingWeeks`, duatlón con sesión Z6 real:
   8.66%/10.96% de tiempo, bajo el techo 13%) y re-confirmé 1 FAIL-exento ya conocido
   (`oly-diales` dial, 16.87% — coincide con el 16.9% de it14, código de `zone-emphasis.ts` sin
   tocar).

---

## Verificación de fixes — CERRADO / ABIERTO con evidencia SQL

### Fix 1 — Suelo de calidad por disciplina (P1 it14: carrera sin Z4+ en tri) → **PARCIALMENTE CERRADO**

Query (`microcycle_zone_distribution` × `zones` × `disciplines`, filtrando `Z[4-8]`) para los 9
planes multi-disciplina de it14:

| Plan | carrera Z4+ (antes it14 → ahora it15) | ciclismo Z4+ (antes → ahora) | natación Z4+ (ahora) |
|---|---|---|---|
| im-ancla | 0 → **10** (especifico 6, pico 4) | 2 → **12** (esp. 6+Z5·2, pico 4) | 16 |
| im-justo | ? → **5** | → **5** | 5 |
| half-limitador | 0 → **8** (esp. 5, pico 3) | → **10** | 15 |
| oly-diales | ? → **7** | → **7** | 7 |
| duatlon (sin natación) | ? → **7** | → **14** (incl. 1×Z6 en pico) | n/a |
| edge-im-8s | → **3** | → **3** | 3 |
| edge-sin-datos | → **7** | → **7** | 7 |
| edge-mantenimiento | 0 → **0** | 0 | 0 |
| **sprint-novato** | 0 → **0 en pico** (solo 1 en descarga) | → **4/semana** | 4-5/semana |

**8/9 CERRADO** con evidencia limpia: carrera y ciclismo reciben Z4+ sustancial en
especifico/pico en im-ancla, im-justo, half-limitador, oly-diales, duatlon, edge-im-8s,
edge-sin-datos `[CONFIRMADO]`. edge-mantenimiento se queda en 0 Z4+ para las 3 disciplinas,
pero es **esperado**: `HARD_FLOOR_PHASES` (`foto-fill.ts`) solo cubre `build`/`peak`, y este
escenario fuerza `training_phase=mantenimiento` todo el bloque (`forcePhase:6`) — el suelo nunca
aplica por diseño, no es una regresión.

**1/9 (`sprint-novato`) NO CERRADO — reproduce el MISMO síntoma del P1 de it14**, confinado a un
escenario de agenda apretada, no edge. Verificación semana a semana
(`microcycle_zone_distribution` por `microcycle_id`, 34f0ba28-...):

- Las 4 semanas de `pico` muestran `total_sessions` **empatado 2/2/2** entre natación, ciclismo y
  carrera. `hard_sessions`: natación=1, ciclismo=1, carrera=**0** — LAS 4 SEMANAS, sin excepción.
  Solo en la semana de `descarga` (totales 2/1/1, sin empate) carrera recupera 1 sesión Z4.
- Causa raíz confirmada en código: `d18673e` añade `limiterDiscipline` como criterio de
  prioridad #1 para decidir a quién protegerle el suelo cuando `hardCap` no alcanza (aquí
  hardCap=2, 3 disciplinas piden suelo → solo 2 caben). Pero **`limiterDiscipline` nunca se
  cablea** en el único call site: `foto-fill-core.ts:384-388` llama
  `computeZoneDistribution(weeks, { disciplines: [...disciplines], availableDaysCount,
  longDayReservations })` — sin `limiterDiscipline`. La prioridad cae siempre al criterio #2
  (sesiones totales de la semana, empatadas aquí) y luego al #3: **orden ESTÁTICO** del array
  `ENDURANCE_DISCIPLINES = ["natacion", "ciclismo", "carrera"]` (`foto-fill.ts:23`) — carrera,
  al ir última, pierde el desempate **todas las semanas, deterministamente**, sin importar quién
  sea el limitador real del atleta.
- Es **silencioso**: `plan_warnings` para este `periodization_id` tiene EXACTAMENTE 1 fila
  (`contenido_generado`) — nada que indique al coach que carrera se quedó sin ritmo específico en
  las 4 semanas de pico de su preparación para un sprint. `schedWarnings=0` en el gates JSON
  confirma que el scheduler tampoco lo ve (la reducción ocurre aguas arriba, en la prescripción,
  antes de que el scheduler tenga nada que ajustar).
- Por qué importa: sprint-novato es un escenario de la **batería normal** (1-9), no un EDGE
  (10-12) donde la nota de expectativa manda degradación. Para un principiante camino a un
  sprint, ni siquiera un poco de ritmo de carrera en el bloque de pico es exactamente el mismo
  hueco de especificidad que motivó el P1 de it14 — solo que ahora es **condicional a la
  capacidad de agenda** en vez de universal, y el mecanismo que se construyó explícitamente para
  arbitrar esto (`limiterDiscipline`) está listo pero apagado.

### Fix 2 — Longos escalan con la distancia (D4) → **CERRADO**

Query (`workout_assignments.planned_duration_s`, no-nulo = override de la sesión LARGA, cruzado
con `workout_blocks.discipline_id`) — máximo por disciplina y plan:

| Plan (distancia) | carrera max | ciclismo max | Doctrina (`TRI_LONG_PEAK_MIN`/`RUN_LONG_PEAK_MIN`) |
|---|---|---|---|
| diez-k (10k) | **75 min** (4500s) | — | 75 min ✓ exacto |
| maraton (marathon) | **165 min** (9900s) | — | 165 min ✓ exacto |
| oly-diales (olympic) | **80 min** | **120 min** | 80/120 ✓ exacto |
| half-limitador (70.3) | **105 min** | **210 min** | 105/210 ✓ exacto |
| im-ancla (ironman) | **150 min** (2h30) | **330 min** (5h30) | 150/330 ✓ exacto |
| duatlon/sprint-novato (sprint) | **55 min** | **75 min** | 55/75 ✓ exacto |
| bici-fondo (cycling_only) | — | **300 min** (5h) | 300 ✓ exacto |
| im-justo (ironman, 11h/sem) | 125 min | 285 min | < pico (capado por presupuesto, correcto) |
| edge-im-8s (ironman, 8 sem) | 127 min | 284 min | < pico (ventana corta, degradación correcta) |

**Confirmado con precisión al minuto** en los 7 escenarios de presupuesto holgado: el máximo
alcanzado coincide EXACTO con la tabla doctrinal de `discipline-volume.ts`
(`TRI_LONG_PEAK_MIN`/`RUN_LONG_PEAK_MIN`/`CYCLING_LONG_PEAK_MIN`). `maratón (165min) > diez-k
(75min)` `[CONFIRMADO]`; `IM ciclismo (5h30) > olímpico ciclismo (2h)` `[CONFIRMADO]`; IM
carrera 2h30 es realista para un rodaje de maratón post-triatlón `[CONFIRMADO]`. En los 3
escenarios de presupuesto/ventana ajustada (im-justo, edge-im-8s, y carrera de
edge-sin-datos con 59min < 80min olímpico) el largo se queda POR DEBAJO del pico — el cap por
presupuesto (`LONG_MAX_WEEKLY_SHARE=0.6`) funciona como está documentado, es degradación
correcta, no un bug.

**No rompe presupuesto ni calendario** `[CONFIRMADO]`: en la semana pico de im-ancla
(2026-06-29..07-05), la suma de duraciones de carrera esa semana (2760+9000+6240=18000s) casi
iguala EXACTO el presupuesto semanal prescrito (`microcycle_plan_volume.planned_duration_s`
=18072s, diferencia 72s por redondeo); ciclismo (3900+19800=23700s conocido) queda muy por debajo
de su presupuesto (39384s). El largo de ciclismo (2026-07-05) y el de carrera (2026-07-01) caen
en DÍAS DISTINTOS, intacto el fix P0-it11. Hueco menor: algunas filas de `workout_blocks`
tienen `target_duration_seconds` NULL (bloques de catálogo sin duración registrada) — no se
puede sumar la duración de esas sesiones para el chequeo de presupuesto; es un hueco de datos del
catálogo (Eje 2), no un bug de estructura.

---

## Hallazgo NUEVO (no pedido en el encargo, hallado por re-derivación adversarial)

**[P1] [D5 · Calendario] La mayor densidad de duras que trae el Fix 1 crea <48h entre duras de
la MISMA disciplina (ciclismo) en semanas IMPACTO — 3 planes.**

Re-derivé desde cero (no cité de it13/it14) el gate "≥48h entre duras de la misma disciplina"
contra la zona REAL entregada (`workout_assignments` → `workouts` → `workout_blocks.zone_id`),
algo que it14 dejó explícitamente como deuda de medición. Resultado, vía `LAG()` sobre fechas
reales por (plan, disciplina):

- **duatlon**: ciclismo recibe Z4 (mar 04-14) → Z5 (mié 04-15) → Z6 (jue 04-16) — **3 días
  SEGUIDOS**, subiendo de intensidad cada día, en la semana IMPACTO de `especifico`.
- **half-limitador**: ciclismo Z5 (mié) → Z4 (jue) en 2 semanas IMPACTO distintas
  (2026-04-15/16 y 2026-05-06/07).
- **im-ancla**: mismo patrón, 2 semanas IMPACTO (2026-04-29/30 y 2026-05-27/28), Z5→Z4.
- Confirmado que NINGUNA es sesión GENERADA (`custom_description IS NULL` en las 6/6 filas) —
  son resoluciones de catálogo normales, no un artefacto de adaptación.
- Estas mismas 3 semanas pasan el gate `schedHardStackDays=0` (no hay 2 duras el MISMO día) y
  `realCalMaxPerDay≤2` — el gate automático actual solo mide apilado intra-día, no espaciado
  inter-día entre duras de una disciplina, así que no lo detecta.
- Causa probable: antes del Fix 1, ciclismo tenía ~2 sesiones Z4+ en TODO el plan de im-ancla (it14:
  "ciclismo → Z4=2"); ahora tiene 12 (especifico Z4=6+Z5=2, pico Z4=4) — 6× más densidad. El
  scheduler de días (`session-scheduler.ts`/`build-week-schedule.ts`, **sin cambios de código**
  en it15) nunca necesitó espaciar 2 duras de la misma disciplina dentro de una semana porque casi
  nunca ocurría; ahora sí ocurre y no hay ninguna regla que lo evite.
- Por qué P1 y no P0: son semanas puntuales (2-3 de las ~16-24 del plan), no todo el bloque, y no
  hay apilado el mismo día ni dato inventado — pero un coach real SÍ movería una de las dos
  sesiones antes de asignar el plan (riesgo real de sobrecarga en la disciplina más pesada del
  IM/70.3/duatlón).
- Afecta: im-ancla, half-limitador, duatlon (los 3 planes donde ciclismo tiene semanas IMPACTO con
  presupuesto para 2 duras). No afecta a im-justo, oly-diales, sprint-novato, edge-im-8s,
  edge-sin-datos, edge-mantenimiento, maratón, diez-k, bici-fondo (0 violaciones, verificado
  igual en los 12).
- Fix sugerido: en `computeZoneDistribution`/scheduler, cuando una disciplina recibe >1 sesión
  dura la misma semana, forzar que caigan en días no-adyacentes (o degradar la 2ª a Z3 si la
  semana no tiene hueco de 48h), igual que ya se hace para el reparto ENTRE disciplinas.

---

## Score

Tabla por escenario. Escalas v2: D1/15 D2/15 D3/15 D4/12 D5/12 D6/11 D7/10 D8/10 = **100 (estructura)**.

| Escenario | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 | **Total** |
|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 15 | 14 | 15 | 12 | 10 | 10 | 10 | 9 | **95** |
| im-justo | 14 | 14 | 15 | 12 | 12 | 10 | 9 | 9 | **95** |
| half-limitador | 15 | 14 | 15 | 12 | 9 | 11 | 9 | 9 | **94** |
| oly-diales | 14 | 13 | 15 | 12 | 10 | 11 | 9 | 9 | **93** |
| sprint-novato | 13 | 14 | 12 | 12 | 12 | 10 | 7 | 9 | **89** |
| maraton | 14 | 13 | 15 | 12 | 12 | 10 | 9 | 9 | **94** |
| diez-k | 15 | 14 | 15 | 12 | 12 | 10 | 9 | 9 | **96** |
| bici-fondo | 14 | 14 | 14 | 12 | 12 | 10 | 9 | 9 | **94** |
| duatlon | 14 | 13 | 15 | 12 | 9 | 10 | 9 | 9 | **91** |
| edge-im-8s | 13 | 13 | 14 | 11 | 12 | 10 | 9 | 9 | **91** |
| edge-sin-datos | 14 | 13 | 14 | 11 | 10 | 10 | 9 | 9 | **90** |
| edge-mantenimiento | 14 | 14 | 14 | 11 | 12 | 10 | 9 | 9 | **93** |
| **Media** | **14.08** | **13.58** | **14.42** | **11.75** | **11.0** | **10.17** | **8.92** | **9.0** | **92.9 / 100** |

### Por qué estos números (deltas vs it14, resumen por dimensión)

- **D1/D2 (macro/onda, sin cambios: 14.08/13.58)**: código no tocado por los 4 fixes
  (`resolveDisciplineHours`, mesociclos/fases intactos). Re-confirmé sobrecarga progresiva en
  im-ancla (máximo de duración por disciplina asciende meso a meso dentro de la misma fase:
  base1=31284s → base2=34560s → especifico1=39384s → especifico2=41723s) `[CONFIRMADO]`, sin
  regresión.
- **D3 (zonas, 13.42→14.42, +1.0)**: el Fix 1 cierra el hueco en 8/9 escenarios — subo esos
  casi a techo (Z4+ presente para las 3 disciplinas, techo Z5+ doctrinal respetado — 0% en pico
  de los planes `long`, bajo 13% en los `short` sin dial). `sprint-novato` se queda EXACTAMENTE
  donde estaba (mismo síntoma, ver arriba) — no baja más pero tampoco sube.
- **D4 (coordenadas, 10.58→11.75, +1.17)**: el Fix 2 ataca directo el criterio "salida larga...
  realista" de la rúbrica, con la evidencia más limpia de toda esta iteración (coincidencia
  exacta al minuto con la tabla doctrinal en 7/9 escenarios verificados, degradación apropiada
  en el resto). El P2 de it14 (`assign-catalog-workouts.ts` recalcula el objetivo sin `isLong`)
  **sigue abierto** — confirmado en el diff de `41e9f69`: el nuevo `isLong` posicional solo
  alimenta `resolveLongDurationOverride` (duración), la llamada a `deriveSessionObjective` en la
  línea de arriba no cambió — pero mantengo el impacto real en cero (mismo razonamiento que it14:
  `objectives` sigue sin códigos BASE), así que no vuelve a descontar aquí.
- **D5 (calendario, 11.42→11.0, -0.42)**: el hallazgo P1 nuevo (ciclismo <48h en 3 planes) baja
  esos 3 escenarios -2 cada uno. A cambio, `sprint-novato` SUBE (11→12): el `schedUnplaced=4` de
  la iteración intermedia (`20a5a19`) está genuinamente resuelto por el Fix capacity-aware
  (`d18673e`) — 0 sesiones sin colocar, 0 apilado, confirmado fresco. El resto re-verificado
  limpio en los 12 planes: 0 días con >1 dura de disciplinas distintas, 0 violaciones de
  `available_days`, 0 días con ≥3 sesiones, 0 semanas REC/RECU con Z4+ — las tres últimas
  re-derivadas desde cero esta vez (cerraba deuda de medición de it14).
- **D6 (individualización, sin cambios: 10.17)**: mecanismo de nivel/limitador no tocado. Nota:
  el propio `limiterDiscipline` sin cablear (causa del hallazgo de sprint-novato) es también una
  brecha de individualización LATENTE — hoy no se materializa en ningún escenario con limitador
  declarado porque ninguno de ellos (half-limitador, etc.) llega a estrangular `hardCap`, pero el
  día que un plan combine limitador declarado + agenda apretada, el mecanismo actual protegería a
  quien más sesiones tenga esa semana, NO al limitador — no descuento por algo no observado, lo
  marco como top-fix.
- **D7 (honestidad, 9.08→8.92, -0.16)**: bajo `sprint-novato` (9→7): la degradación silenciosa
  del suelo de intensidad (sin aviso en `plan_warnings`) es un patrón NUEVO en it15 (antes de
  `d18673e` el suelo se protegía incondicionalmente, así que este modo de fallo — sacrificar una
  disciplina sin avisar — no podía ocurrir). El resto sin cambios: `≈` confirmado en UI
  (sin re-verificar esta vez, código no tocado), determinismo sigue solo 1/12 verificado
  (`im-ancla=true`, deuda sin cerrar, no es regresión).
- **D8 (producto, sin cambios: 9.0)**: la migración nueva (`planned_duration_s`) sigue el patrón
  establecido (`planned_tss`), documentada con comentario de columna explicando root cause y
  mecanismo — buena práctica, consistente con lo ya puntuado.

---

## Hallazgos

### P0

Ninguno `[CONFIRMADO]`. Cero apilado el mismo día, cero violaciones de `available_days`, cero
Z5+ en pico de larga distancia, cero semanas REC con HIT — los 12 planes, verificado fresco.

### P1

**[P1] [D3 · Zonas] `sprint-novato`: el suelo de calidad NO cierra el P1 de it14 — carrera
sigue con 0 Z4+ en las 4 semanas de `pico`, por un desempate estático que ignora al limitador.**
Ver "Verificación de fixes" arriba para evidencia completa (query semana a semana, código de
`foto-fill-core.ts:384-388` que no cablea `limiterDiscipline`, `plan_warnings` sin aviso).
Afecta: sprint-novato (único escenario de la batería normal con `hardCap` &lt; nº disciplinas).
Fix sugerido: cablear `limiterDiscipline` desde `foto-fill-core.ts` (el parámetro ya existe y
está testeado, decisión de `d18673e`) Y, aunque no haya limitador declarado, considerar rotar
la disciplina sacrificada semana a semana en vez de un desempate estático — hoy el mismo
`ENDURANCE_DISCIPLINES` fijo decide siempre el perdedor.

**[P1] [D5 · Calendario] Ciclismo recibe 2-3 sesiones duras en días consecutivos (&lt;48h) en
semanas IMPACTO — efecto colateral nuevo del Fix 1, en 3/12 planes.** Ver sección dedicada
arriba. Afecta: im-ancla, half-limitador, duatlon (2 instancias cada uno; duatlon las tiene 3
días seguidos con intensidad ASCENDENTE Z4→Z5→Z6). Fix sugerido: gate/regla que fuerce ≥48h
entre duras de la MISMA disciplina, no solo entre disciplinas distintas.

### P2

**[P2, abierto desde it14, sin cambios] `assign-catalog-workouts.ts` sigue calculando el
objetivo de sesión sin `isLong`** — confirmado que el nuevo `isLong` de `41e9f69` alimenta SOLO
la duración, no `deriveSessionObjective`. Impacto real: ninguno (mismo motivo que it14:
`objectives` no tiene códigos BASE). Fix sugerido: sin cambios respecto a it14 (reusar
`built.sessions`).

**[P2 nuevo] `limiterDiscipline` existe en `FotoFillOptions` (`d18673e`) y está testeado, pero
nunca se pasa desde el único call site (`foto-fill-core.ts:384-388`).** Hoy sin impacto
observable (ningún escenario combina limitador declarado + `hardCap` estrangulado), pero es la
causa raíz del P1 de sprint-novato de arriba — lo trato como P2 (latente, no materializado en
ningún escenario CON limitador) separado del P1 (materializado, sin limitador declarado).
Fix sugerido: 1 línea en `foto-fill-core.ts` — pasar el limitador del atleta si existe.

**[P2, abierto desde it13/it14, sin cambios] `assignDays` sigue en modo EAGER** — dormant
(unresolved=0 en los 12 planes, re-confirmado).

**[P2, abierto desde it14, sin cambios] Tapers de 1 semana recortan ~67%**, por encima del
40-60% de la rúbrica — no re-verificado número a número esta iteración (código de taper no
tocado por estos 4 fixes), lo mantengo como abierto por continuidad.

**[P2, abierto desde it14, sin cambios] `sprint-novato`/`edge-im-8s` saltan de `base` a `pico`
sin meso `especifico`** — código de fases no tocado.

**[P2 nuevo, catálogo] Algunas filas de `workout_blocks.target_duration_seconds` son NULL**,
lo que impide sumar la duración real de esas sesiones para verificar presupuesto semanal
completo (afectó parcialmente la verificación de presupuesto de natación en im-ancla). Es un
hueco de dato de catálogo (Eje 2), pero limita la medibilidad de estructura (Eje 1, D2/D5) en
esas sesiones — ver Deuda de medición.

---

## Top fixes para la siguiente iteración

Ordenados por (impacto en score ÷ esfuerzo):

1. **Cablear `limiterDiscipline` desde `foto-fill-core.ts` hacia `computeZoneDistribution`**
   (P2→cierra el P1 de sprint-novato): 1 línea, el parámetro ya existe y está testeado desde
   `d18673e`. No garantiza que sprint-novato (sin limitador declarado) mejore por sí solo, pero
   es prerrequisito antes de decidir el criterio de desempate sin limitador (rotación semanal).
2. **Rotar (no fijar) la disciplina sacrificada cuando `hardCap` no alcanza y no hay limitador
   declarado** (cierra el P1 de sprint-novato de raíz): en vez de `disciplines.indexOf()` fijo,
   alternar semana a semana o meso a meso cuál disciplina cede el suelo — así carrera recupera
   AL MENOS algo de Z4 en el bloque completo, en vez de 0/4 semanas.
3. **Avisar explícitamente cuando el suelo de capacidad sacrifica una disciplina**
   (`plan_warnings`, nuevo code p.ej. `suelo_intensidad_no_protegido`): cierra el hueco de D7
   (honestidad) del mismo hallazgo — barato, mismo patrón que `calendario_ajustado`.
4. **Forzar ≥48h entre duras de la MISMA disciplina dentro de una semana** (cierra el P1 nuevo
   de D5): cuando una disciplina recibe >1 sesión Z4+ en la semana, o se degradan a Z3 si no
   caben espaciadas, o se reparte 1 al meso/semana siguiente.
5. **Gate automático para el hallazgo de D5** (nuevo, complementa #4): test que falle si 2
   sesiones Z4+ de la misma disciplina caen a &lt;48h en `workout_assignments.scheduled_date`
   real — el gate actual (`schedHardStackDays`) solo mira apilado intra-día.
6. **Reusar `built.sessions` en `assign-catalog-workouts.ts`** (P2 heredado de it14, sin
   cambios): barato, cierra la coordenada latente antes de que `objectives` gane códigos BASE.
7. **Persistir un booleano `is_long` explícito en `workout_assignments`** (en vez de inferirlo
   por `planned_duration_s IS NOT NULL`, que es un proxy correcto hoy pero fràgil si algún día
   una sesión no-larga también recibe un override de duración por otro motivo).

---

## Eje 2 — contenido (observaciones, NO puntúa la estructura)

- **Todas las sesiones de las 3 semanas del hallazgo de D5 (ciclismo &lt;48h) son de catálogo
  real, no generadas** (`custom_description IS NULL`) — el contenido en sí (qué entreno exacto
  es) no es el problema, es la coordenada de CUÁNDO cae.
- **Huecos de duración en catálogo**: varias filas de `workout_blocks` para natación (im-ancla,
  semana pico) no tienen `target_duration_seconds` — el experto debería revisar si esos bloques
  necesitan la duración rellenada (afecta la posibilidad de verificar presupuesto real, aunque no
  es una decisión de estructura).
- **Generación sigue siendo necesaria en todos los planes** (no re-verificado línea a línea esta
  iteración — sin cambios de código en el resolvedor de catálogo salvo el override de duración).
- **Gotcha cruzado (repetido de it14)**: la tabla `objectives` sigue sin códigos de función BASE.
  Si el equipo de contenido decide taguear bloques Z1/Z2 con objetivos de función, el P2 de D4
  (isLong no llega a `deriveSessionObjective`) se activaría con impacto real — vale la pena que
  ambos equipos lo tengan presente antes de ese cambio.
- **Asimetría natación vs bici/carrera** (parcialmente cerrada por el Fix 1): natación sigue
  recibiendo el mayor volumen de Z4/Z5 en varios planes (im-ancla: natación 16 vs ciclismo 12 vs
  carrera 10) — ya no hay ceros, pero el experto podría auditar si esa proporción (natación >
  ciclismo > carrera en Z4+) refleja bloques Z4+ realmente disponibles en el catálogo por
  disciplina, o si el motor podría equilibrar aún más.

---

## Deuda de medición

1. **Determinismo solo verificado 1/12** (`im-ancla=true`), igual que it02-it14 — sigue siendo
   la brecha más vieja del bucle. No re-ejecuté el harness dos veces esta iteración (el coste de
   regenerar sobre la BD que estoy auditando en vivo introduce el riesgo de invalidar mis propias
   queries a mitad de verificación); recomiendo que la PRÓXIMA iteración lo haga como paso
   aislado, antes o después de juzgar, no durante.
2. **`workout_blocks.target_duration_seconds` NULL en algunas filas** (ver P2 nuevo) — impide
   verificar el presupuesto semanal completo por disciplina en esas sesiones concretas
   (natación, semana pico de im-ancla). Un futuro harness podría exponer el % de sesiones con
   duración conocida como parte de los gates.
3. **No re-inspeccioné `methodology_zone_templates` directamente** (fuente de origen de los %
   por metodología/fase/distancia) — sigue pendiente desde it14; no bloqueó nada esta vez porque
   el hallazgo de D3 ya tiene causa raíz confirmada en código (desempate de `foto-fill.ts`, no la
   plantilla).
4. **`≥48h`/REC-sin-HIT SÍ se re-derivaron desde cero esta vez** (cerrando la deuda #4 de it14) —
   y fue precisamente esa re-derivación la que encontró el P1 nuevo de D5. Recomiendo mantenerlo
   como paso estándar (no solo citar iteraciones previas) en cada juicio futuro, dado que acaba
   de demostrar su valor.
5. **Sin render de navegador** esta iteración tampoco (mismo motivo que it12-it14: sin
   credenciales de coach de prueba en este entorno) — D8 se sigue puntuando por código+BD.

---

## GOAL v2 (estructura ≥92/100 con 0 P0/P1, en 2 iteraciones consecutivas)

**NO CUMPLIDO** — con un matiz importante: el score **SÍ cruza el umbral de 92** por primera vez
(**92.9/100**, +1.6 vs it14), confirmando que los 2 fixes de fondo (suelo de calidad, largos por
distancia) son reales y mueven la aguja donde dijeron que la moverían (D3 +1.0, D4 +1.17). Pero
el GOAL exige **0 P0/P1**, y esta iteración tiene **2 P1 confirmados**: uno es el mismo P1 de it14
sin cerrar del todo (sprint-novato, ahora acotado a agenda apretada en vez de universal — real
progreso, pero no CERRADO), y el otro es una regresión nueva y genuina (ciclismo &lt;48h en 3
planes), efecto colateral directo de haber aumentado la densidad de duras para resolver el primer
P1. Incluso si ambos P1 se hubieran cerrado, el contador de "2 iteraciones consecutivas" seguiría
en 0 (it14 tuvo 1 P1, esta tiene 2) — haría falta esta MISMA iteración limpia + una más para
declarar GOAL cumplido.

Lectura honesta: el motor está mejorando en la dimensión correcta (D3/D4, exactamente los
hallazgos que it14 pidió atacar primero), pero cada fix de "suelo mínimo garantizado" sigue
introduciendo un nuevo modo de fallo en el borde (antes: protección incondicional →
sobre-prescripción/`schedUnplaced`; ahora: protección condicionada por capacidad → sacrificio
silencioso + densidad sin espaciar). El patrón sugiere que el problema de fondo — repartir un
recurso escaso (días de calidad entrenable) entre 3 disciplinas que compiten — necesita una
solución más completa (rotación entre semanas, o el `limiterDiscipline` ya construido pero sin
cablear) en vez de una tercera vuelta de parches puntuales.
