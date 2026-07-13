# Veredicto del juez experto — Iteración 11 (rúbrica v1)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla: ECO moneda, VT1=Z2/VT2=Z4,
> ~88/10/2 por tiempo) + auditor de producto.
> Batería: 12 planes `batería it11` (`iteracion-11-gates.json`, generada 2026-07-13T06:55Z), BD dev
> `nlxoxzvtykvjuzbwkubs`. IDs verificados 1:1 contra la BD (nombre, fechas, `weekly_hours_target`,
> `available_days`, `modality` — casan con `iteracion-11-gates.json`; **la BD ES la corrida it11**).
> Método: SQL directo agregado sobre los 12 planes (no solo muestreo puntual) para las dimensiones
> D3/D4/D5/D7, + spot-checks profundos en im-ancla/half-limitador/maratón/diez-k/duatlón/edge-mantenimiento
> para D1/D2/D6, + lectura de código de la Capa 3 (`assign-catalog-workouts.ts`, `resolve-catalog-workout.ts`,
> `session-scheduler.ts`, `build-week-schedule.ts`) y de los consumidores de UI (`microcycle-grid.tsx`,
> `day-cell.tsx`, `assignment-card.tsx`, `plan-day-calendar.tsx`, `queries.ts`). Todo descuento lleva
> `[CONFIRMADO]` con la query/fichero:línea citados; lo no verificable se marca `[PLAUSIBLE]` y no descuenta.
> Rúbrica v1 sin cambios → comparable con it01(71)…it07(**89.6**, el mejor de la serie, 0 P0/P1).

## Qué cambió desde it07 (lo nuevo de esta iteración)

`lib/periodization/assign-catalog-workouts.ts` pasó de vivir SOLO en `scripts/eval` a estar **en
producción**: `foto-fill-core.ts:427` lo llama tras sembrar la rejilla, así que cada "Rellenar foto" real
que hace un coach crea `workout_assignments` enlazando cada sesión con un entreno del catálogo (o uno
GENERADO adaptando la zona adyacente). Esto es exactamente lo que it07 pedía en su Top Fix #3 ("decidir el
estatus de D4… llevar `resolveCatalogWorkout` a producción") — **hecho**. Es un cambio estructural grande, no
un ajuste de coeficiente como en it08-it10 (cuyos gates son idénticos a it07 y no se re-evalúan aquí en
detalle salvo para confirmar estabilidad).

Verificando ese cambio a fondo aparece **un P0 nuevo y sistémico**: la fecha (`scheduled_date`) que
`assignCatalogWorkouts` escribe para cada asignación es una carga posterior, NO planificada por
`session-scheduler.ts` (el motor de calendario que SÍ existe, está testeado, y es el que usa la pestaña
"Foto"). El resultado: la pestaña "Calendario" del plan (`workout_assignments` reales) apila casi toda la
semana en 1-2 días mientras la pestaña "Foto → Calendario por día" (que recalcula en cliente, ignorando
`scheduled_date`) muestra la semana bien repartida. **Dos calendarios contradictorios para el mismo plan.**
Detalle completo en el hallazgo P0 de abajo.

---

## Score

| Escenario | D1/15 | D2/15 | D3/15 | D4/15 | D5/10 | D6/10 | D7/10 | D8/10 | Total /100 |
|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 15 | 15 | 13 | 14 | 3 | 9 | 9 | 7 | **85** |
| im-justo | 14 | 14 | 14 | 14 | 3 | 8 | 9 | 7 | **83** |
| half-limitador | 15 | 14 | 12 | 13 | 2 | 9 | 8 | 6 | **79** |
| oly-diales | 15 | 14 | 12 | 14 | 2 | 9 | 9 | 6 | **81** |
| sprint-novato | 14 | 14 | 12 | 13 | 2 | 8 | 9 | 6 | **78** |
| maraton | 15 | 14 | 14 | 15 | 4 | 9 | 9 | 7 | **87** |
| diez-k | 14 | 14 | 13 | 15 | 4 | 9 | 9 | 7 | **85** |
| bici-fondo | 15 | 14 | 13 | 14 | 2 | 8 | 9 | 6 | **81** |
| duatlon | 15 | 14 | 14 | 15 | 2 | 9 | 9 | 6 | **84** |
| edge-im-8s | 12 | 14 | 13 | 14 | 3 | 8 | 9 | 6 | **79** |
| edge-sin-datos | 15 | 14 | 12 | 12 | 2 | 7 | 8 | 6 | **76** |
| edge-mantenimiento | 14 | 14 | 14 | 14 | 4 | 9 | 9 | 7 | **85** |
| **Media** | **14.4** | **14.1** | **13.0** | **13.9** | **2.8** | **8.5** | **8.8** | **6.4** | **81.9 / 100** |

**Delta vs baseline it07 (89.6):** D1 14.4→**14.4** (=) · D2 14.1→**14.1** (=) · D3 13.4→**13.0** (−0.4) ·
D4 13.5→**13.9** (+0.4) · D5 8.8→**2.8** (**−6.0**) · D6 8.5→**8.5** (=) · D7 8.9→**8.8** (−0.1) ·
D8 7.9→**6.4** (−1.5).

**Score global: 81.9/100 (↓ −7.7 vs it07 89.6).** Caída fuerte, casi enteramente explicada por D5 (calendario
real roto por el nuevo código de producción) y D8 (dos calendarios que se contradicen). D1/D2/D6 no se
tocaron y se mantienen; D3/D7 bajan un poco por la dilución de intensidad de las adaptaciones generadas; D4
sube porque la Capa 3 ya mide contra producción de verdad Y el reparto de `planned_tss` quedó exacto (ver
"Resuelto desde it07" abajo) — pero ese +0.4 no compensa ni de lejos el −6.0 de D5.

**GOAL (≥90 con 0 P0/P1 en 2 iteraciones seguidas): NO CUMPLIDO.** Además de no cruzar 90, esta iteración
**rompe la racha de 0 P0/P1** (limpia en it03/04/06/07): hay 1 P0 confirmado (afecta 12/12 planes) y 1 P1
confirmado (afecta 5/12 directamente). Por el propio contrato del juez ("el score debe poder BAJAR… no hay
inflación por cortesía"), esto es lo que corresponde: se envió a producción una pieza nueva sin verificar el
día en que aterrizan las asignaciones ni sin test sobre esa pieza.

---

## Hallazgos

### P0

**[P0] [D5 · Calendario y recuperación] `assignCatalogWorkouts` apila casi toda la semana en 1-2 días e ignora `available_days` — el calendario REAL de producción está roto y contradice a la Foto.**

- **Causa raíz** `[CONFIRMADO]` — `lib/periodization/assign-catalog-workouts.ts:198-213`: por cada CELDA
  `(microciclo, disciplina, zona)` de `microcycle_zone_distribution`, el índice `i` de sus sesiones se
  reinicia a 0 y la fecha se calcula como `scheduled_date: addDays(micro.week_start, i % 7)`
  (línea 206). Como casi todas las celdas tienen `planned_sessions_count = 1`, **todas** caen en `i=0` →
  el mismo día (`week_start`, lunes). El código NUNCA llama a `session-scheduler.ts`/`build-week-schedule.ts`
  — el motor que SÍ reparte bien la semana (≤1 dura/día, ≥48h, largas en finde, respeta `availableDays`) y
  que ya existe, está testeado (`session-scheduler.test.ts`, `build-week-schedule.test.ts`) y se usa en
  `plan-day-calendar.tsx`. Es decir: **la pieza correcta existe, pero Capa 3 no la usa.**

- **Magnitud, medida en los 12 planes** `[CONFIRMADO]` (SQL agregado, 166 microciclos):

  | Escenario | fechas distintas/semana (media) | sesiones máx. en 1 día (media / peor) | semanas con ≥2 duras el mismo día |
  |---|---|---|---|
  | im-ancla | 1.75 de 7 | 8.6 / 11 | 0 |
  | im-justo | 1.69 | 7.9 / 9 | 0 |
  | half-limitador | 1.70 | 8.8 / **12** | 2 |
  | oly-diales | **1.00** | 8.3 / 9 | **7 de 12** |
  | sprint-novato | **1.00** | 5.5 / 6 | 0 (pero ver abajo) |
  | maratón | 2.06 | 3.3 / 4 | 0 |
  | diez-k | 1.90 | 2.9 / 4 | 0 |
  | bici-fondo | 1.88 | 3.4 / 5 | 7 de 16 |
  | duatlón | 1.83 | 6.1 / 8 | **7 de 12 (máx. 3 duras el mismo día)** |
  | edge-im-8s | 1.63 | 7.9 / 9 | 0 |
  | edge-sin-datos | **1.00** | 8.3 / 9 | **7 de 12** |
  | edge-mantenimiento | **1.00** | 6.3 / 7 | 0 |

  **12/12 planes afectados** (166/170 microciclos con síntoma). Ejemplo concreto — im-ancla, semana
  IMPACTO 2026-04-27: **11 sesiones** (incl. `ciclismo Z4`) todas en el mismo lunes, 1 sola sesión (`carrera
  Z2`) el martes, **nada** miércoles-domingo. half-limitador, semana IMPACTO 2026-02-16: **10 sesiones, 1
  única fecha** para toda la semana.

- **Viola `available_days` de verdad, no solo la regla de duras** `[CONFIRMADO]`: sprint-novato tiene
  `available_days = [2,4,6,7]` (mar/jue/sáb/dom — **nunca lunes**). Las 55 asignaciones de su plan:
  **55/55 caen en `isodow=1` (lunes)** — un día que este atleta declaró explícitamente que NO entrena.
  ```sql
  select extract(isodow from scheduled_date::date), count(*) from workout_assignments … → [{"isodow":"1","n":55}]
  ```
  Esto no es un matiz de "recuperación justa": es servir el 100% del plan en un día imposible para ese atleta.

- **Llega al producto, no se queda en la BD** `[CONFIRMADO]` — trazado completo del pipeline:
  `app/(app)/periodization/[id]/page.tsx` renderiza la pestaña **"Calendario"** con
  `<PeriodizationTimeline mesocycles={periodization.mesocycles} …>`, cuyos `mc.assignments` vienen de
  `lib/periodization/queries.ts:403-408` (`select … scheduled_date … from workout_assignments`, dato real).
  `components/periodization/periodization-timeline.tsx:285` usa `<MicrocycleGrid>`, que en
  `microcycle-grid.tsx:54-61` agrupa **por `scheduled_date === iso` exacto** en una rejilla Lun-Dom.
  `day-cell.tsx:62-64` renderiza **todas** las `AssignmentCard` del día **sin límite ni truncado**. Y
  `assignment-card.tsx` SÍ pinta contenido real (nombre de sesión/descripción, incl. la nota
  "⚙ GENERADO…"). Un coach que abra la pestaña "Calendario" de cualquiera de los 12 planes ve el lunes
  reventado de tarjetas (hasta 12) y el resto de la semana casi vacío.
- **Contradice a la propia app**: la pestaña **"Foto → Calendario por día"**, 5 líneas más abajo en la MISMA
  página (`plan-day-calendar.tsx`), recalcula en cliente vía `buildWeekSchedule` **ignorando por completo**
  `scheduled_date` — y esa sí reparte bien la semana. Mismo plan, dos calendarios que no coinciden.
- **Por qué pasa en verde en los gates**: `computeGates`/`schedHardStackDays` en `scripts/eval/build-plans.ts`
  llama a `buildWeekSchedule` **de forma independiente** (la simulación correcta), nunca lee
  `workout_assignments.scheduled_date`. El gate audita el algoritmo bueno que NO se usa en producción, no
  las filas reales que sí llegan al coach. 12/12 `pass:true` conviven con este P0 — punto ciego real de la
  batería (ver Deuda de medición).
- **Por qué esto es P0 y no P1**: viola simultáneamente los 5 criterios explícitos de D5 (≤1 dura/día, ≥48h
  entre duras, no 2 duras cross-disciplina, largas en días distintos, respeta `available_days`) en la vista
  que un coach identificaría como "el calendario de verdad" (arrastrar/soltar, marcar completado, exportar
  CSV — funciones que "Foto → Calendario por día" no tiene). Es sistémico (mismo código, 12/12 planes), no
  un caso límite.
- **Escenarios afectados**: TODOS (12/12); el subgrupo con duras realmente apiladas el mismo día es
  duatlón/oly-diales/edge-sin-datos (7/12 semanas c/u, hasta 3 duras juntas) y bici-fondo/half-limitador (2-7
  semanas); sprint-novato además viola `available_days` al 100%.
- **Fix sugerido**: en `assign-catalog-workouts.ts`, agrupar las celdas de `zd` por microciclo, construir
  `ZoneCount[]` y llamar a `buildWeekSchedule({ zoneCounts, phase, microcycleType, levelN, availableDays })`
  (ya existe, ya está testeado) **una vez por semana**, y usar el día que esa función asigna a cada sesión
  para `scheduled_date` — en vez del `i % 7` ciego. Requiere pasar `availableDays` del atleta a
  `assignCatalogWorkouts` (hoy no los recibe). Barato: la pieza de cálculo ya existe, es enchufarla.

### P1

**[P1] [D3/D4/D7 · Zonas / Sesiones / Honestidad] Toda adaptación GENERADA diluye hacia la zona MÁS FÁCIL — nunca hacia arriba — y el `planned_tss` no refleja la dosis realmente entregada.**

- **Causa raíz del sesgo** `[CONFIRMADO]` — `lib/periodization/resolve-catalog-workout.ts:130-132`:
  ```ts
  const zonesByDistance = [...new Set(inDisc.map(r => r.zoneCode))]
    .filter(zc => zc !== zoneCode)
    .sort((a,b) => Math.abs(zoneNum(a)-target) - Math.abs(zoneNum(b)-target) || zoneNum(a)-zoneNum(b));
  ```
  El desempate (`|| zoneNum(a) - zoneNum(b)`) es **ascendente**: cuando dos zonas están a la misma
  distancia de la prescrita (p.ej. Z3 y Z5 respecto a un Z4 sin contenido), **siempre gana la de número más
  bajo** (más fácil). El propio test (`resolve-catalog-workout.test.ts:68-79`) solo cubre casos donde una
  zona está genuinamente MÁS cerca (no un empate real) — el empate real (el que ocurre en producción, donde
  el catálogo tiene Z3 y Z5 para casi toda disciplina) **no está testeado**.
- **Medido en los 12 planes** `[CONFIRMADO]` — de las **119** sesiones GENERADAS de toda la batería, el
  **100%** son adaptaciones hacia abajo:
  - **84 sesiones**: prescrito Z3 servido con contenido real de **Z2** (`"⚙ … adaptado de Z2 para Z3"`).
  - **35 sesiones**: prescrito **Z4** (zona DURA por doctrina del propio motor, `isHardZone: zona≥4`)
    servido con contenido real de **Z3** (moderado): im-ancla 6, half-limitador 10, oly-diales 7,
    edge-sin-datos 7, sprint-novato 5. **Cero** adaptaciones hacia una zona más intensa en toda la batería.
  - Ejemplo textual real (half-limitador): `"⚙ GENERADO: adaptado de Z3 para Z4 — pendiente de validación
    del coach"` × 10 — un coach que agenda "ciclismo Z4" para esa semana recibe, en 10 ocasiones, un
    entreno cuyo contenido/estructura es de Z3.
- **El TSS no delata la dilución** `[CONFIRMADO]` — `assign-catalog-workouts.ts:197`: `wSess =
  sessWeight(zoneCode, …)` usa `zoneCode` = la zona **PRESCRITA** (Z4), no `res.block.zoneCode` (Z3, la
  realmente entregada). El `planned_tss` de esas 35 sesiones se calcula con el IF² de Z4 (0.88²=0.774) como
  si el atleta fuera a hacer una sesión dura, aunque el contenido que recibe es de Z3 (IF² 0.64, ~17% menos
  carga real). La columna TSS de la foto/compliance seguirá leyendo "dosis dura cumplida" cuando el
  contenido real es más suave.
- **Por qué es P1 y no P0**: nunca cruza el techo doctrinal (Z5+ en pico de larga sigue en `[]` en las 2
  capas, verificado abajo), siempre degrada hacia MENOS riesgo (no hacia más), y sí lleva marca honesta
  `⚙`/aviso `contenido_generado` persistido — no es una mentira silenciosa, es una imprecisión de magnitud.
  Pero es la práctica adversarial exacta que pedía el brief ("Z3 bici resuelto con Z2 = demasiado fácil") y
  además desvirtúa el número de carga que el coach usa para decidir la semana siguiente.
- **Escenarios afectados directamente** (con Z4→Z3): half-limitador, edge-sin-datos, oly-diales, im-ancla,
  sprint-novato. El sesgo de desempate (causa raíz) afecta a los 10/12 planes con `generated > 0`.
- **Fix sugerido**: (a) invertir/alternar el criterio de desempate o documentarlo explícitamente como
  "conservador a propósito" (defendible por seguridad, pero hoy no está ni decidido ni escrito en ningún
  sitio); (b) calcular `planned_tss` de las sesiones generadas con el IF² de `res.block.zoneCode` (lo que
  REALMENTE se entrega), no de la zona prescrita — o, alternativamente, marcarlo como "TSS aspiracional,
  contenido real más suave" en el propio `custom_description`.

### P2

**[P2] [D8 · Producto] Variedad de contenido sigue muy baja — ahora medible con precisión (antes solo "% sin resolver").**
- Evidencia `[CONFIRMADO]`: ratio `workout_id` distintos / asignaciones totales, por plan: im-ancla
  **15/228 (0.07)**, half-limitador **17/198 (0.09)**, im-justo 13/138 (0.09), oly-diales 26/99 (0.26),
  edge-sin-datos 26/99 (0.26), sprint-novato 15/55 (0.27), bici-fondo 19/70 (0.27), duatlón 22/90 (0.24),
  edge-im-8s 13/68 (0.19), maratón 12/82 (0.15), edge-mantenimiento 11/75 (0.15). im-ancla es el peor caso
  real: **15 entrenos distintos repartidos en 24 semanas** — el mismo bloque se repite ~15 veces de media a
  lo largo de 6 meses.
- Es la misma raíz que it07 ya marcaba ("~10% sin resolver + base con 1 workout/nivel"), pero ahora que
  `unresolved=0` en los 12 planes (ver "Resuelto desde it07"), esa métrica quedó obsoleta; este ratio la
  sustituye con una cifra estable y accionable.
- Fix (bloqueado por decisión del usuario, ya conocido): poblar catálogo Z3/Z4 bici y natación con ≥2-3
  variantes por coordenada. Mientras tanto, barato: implementar el "gate de variedad" que it07 ya proponía
  (Top fix #5) y que 4 iteraciones después sigue sin existir.

**[P2] [D8 · Producto] El texto "pendiente de validación del coach" no tiene ningún flujo de validación construido.**
- Evidencia `[CONFIRMADO]`: `assign-catalog-workouts.ts:210` y el aviso `contenido_generado` prometen una
  "cola de validación del coach" (comentario del propio fichero, referencia a
  `docs/specs/planificacion-3-capas`). Busqué una acción/UI de validar-y-promover una sesión GENERADA a
  catálogo real: no existe. Lo único parecido en el repo (`components/library/expert-review-button.tsx`,
  `app/(app)/library/expert-review-action.ts`) es una feature distinta y no conectada
  (`docs/specs/entrenador-experto-pulido`, "Pulir con experto" sobre bloques de biblioteca, sin relación con
  `workout_assignments` ni con el flag `generated`).
- Fix: o se construye la cola de validación prometida, o se suaviza el texto para no prometer un flujo que
  hoy no existe.

### Resuelto desde it07 (verificado, no re-descuenta — crédito explícito)

- **`Σ planned_tss ≈ target_tss` ya no se rompe** `[CONFIRMADO]`: it07's Top Fix #1 pedía normalizar por el
  peso RESUELTO. Ya no hace falta: con `resolveOrGenerate` cubriendo prácticamente toda coordenada,
  `unresolved = 0` en los 12 planes de esta batería, así que el numerador y denominador de `perSessionTss`
  cuadran solos. Verificado en im-ancla, 24/24 semanas: suma de `planned_tss` vs `target_tss` entre 99.6% y
  100.4% cada semana (antes it07: 81% en semanas de carga, 72% en pico). Cierra ese hallazgo.
- **Las 4 migraciones sueltas de it05-07 ya están commiteadas** `[CONFIRMADO]`: `git status` sobre
  `supabase/migrations/` no muestra nada pendiente; el commit `2dfecb1` incluye el esquema de Capa 3
  versionado. Cierra ese P2.
- **bici-fondo con Z5 en específico/pico: CONFIRMADO que NO es un bug** `[CONFIRMADO]` — it07 lo dejaba como
  `[PLAUSIBLE, heredado]`. Verificado ahora: `microcycle_zone_targets` prescribe Z5 al 4.46-5.5% (Z4+Z5
  combinado ~10-14%, bajo el techo doctrinal de 13% que mide solo Z5-Z8), y las 7 sesiones Z5 asignadas
  tienen `custom_description IS NULL` (catálogo real, no generado). Un fondo de bici en fase específica con
  un ~10% de techo de vez en cuando es doctrina razonable, no una fuga. Cierro el flag.
- **`edge-mantenimiento` con `budgetRatio=0.6`: confirmado intencional, no bug** `[CONFIRMADO]` —
  `lib/periodization/discipline-volume.ts:268`, `PHASE_VOLUME_FACTOR.maintenance = 0.6`, con comentario
  explícito citando el protocolo de temporada baja de Friel (ATP) y objetivo "≤10% pérdida de CTL". No lo
  penalizo; lo dejo documentado para que no se re-litigue en it12.
- **Capa 3 ya no es "eval-only"**: D4 ya se mide contra lo que el coach realmente recibe. Cierra el P2 de
  it07 sobre esto (recogido en el +0.4 de D4).

### Lo que sigue a nivel (con evidencia `[CONFIRMADO]`, sin cambios respecto a it07)

- **Z5+ en pico de larga**: `[]` en `microcycle_zone_targets` Y en `workout_assignments` (join a
  `workout_blocks.zone`) de im-ancla/half-limitador, fase `pico`. El P0 original de it01 sigue muerto.
- **REC sin HIT**: `[]` sesiones Z4-Z8 en `workout_assignments` de microciclos REC/RECU en los 12 planes.
- **Individualización por limitador (D6)**: half-limitador, semana CARGA 2026-02-16 — natación (limitador,
  N4) recibe **4 sesiones/2.30h** con zonas Z1-Z2-Z3-**Z4**, frente a ciclismo/carrera (N7) con **3
  sesiones** cada una y solo Z1-Z2-Z3 (sin Z4). El limitador mueve frecuencia Y techo de zona, tal como pide
  la doctrina D6.
- **Duatlón sin natación fantasma**: `workout_assignments` de "Duatlón sprint" = 51 ciclismo + 39 carrera + 0
  natación.
- **Honestidad (D7)**: los 12 planes tienen exactamente los `plan_warnings` que les tocan (`sin_taper_train_
  through` en diez-k, `ventana_insuficiente` en edge-im-8s **y también, sin que el gate lo exigiera, en
  im-justo** — 16 semanas para un Ironman, aviso proactivo no forzado, buena señal —, `horas_asumidas` +
  `nivel_asumido` en edge-sin-datos, `sin_evento` en edge-mantenimiento, `dial_fuera_doctrina` en
  oly-diales con el número correcto: "hasta 16.9% … por encima del techo doctrinal ~11%"). 0 avisos
  inventados, 0 esperados ausentes.
- **Estructura macro (D1)**: taper por tier confirmado — im-ancla (A, 2 sem AJUSTE 437→262), maratón (B, 1
  sem AJUSTE 172… aquí 3.2h), diez-k (C, sin fase descarga, termina en REC). Progresión inter-meso: maratón
  peak-hours por meso 8.6→9.5(base)→10.6(específico)→9.6(pico, correctamente por debajo del específico).

---

## Top fixes para la siguiente iteración

Ordenados por (impacto en score ÷ esfuerzo):

1. **Enchufar `buildWeekSchedule` dentro de `assignCatalogWorkouts`** (D5, el P0): sustituir
   `addDays(micro.week_start, i % 7)` (assign-catalog-workouts.ts:206) por el reparto real del scheduler,
   pasando `availableDays` del atleta. Barato (la pieza ya existe y está testeada) y es, con diferencia, el
   mayor impacto en score disponible (D5 vale 10 pts y hoy promedia 2.8).
2. **Test para `assign-catalog-workouts.ts`** (hoy es el único módulo nuevo de Capa 3 sin `.test.ts` — los
   otros 7 hermanos del mismo commit sí lo tienen): al menos "sesiones repartidas en ≥N días", "0 duras el
   mismo día", "todas las fechas ⊆ availableDays". Habría cazado este P0 antes de producción.
3. **Gate de calendario real** (deuda de medición, ver abajo): que `computeGates` lea
   `workout_assignments.scheduled_date` en vez de re-simular con `buildWeekSchedule` — para que este tipo de
   P0 no vuelva a pasar 12/12 en verde.
4. **Resolver el desempate de `resolveOrGenerate` y el TSS de las sesiones generadas** (P1): decidir y
   documentar si el sesgo "siempre más fácil" es intencional; si lo es, calcular `planned_tss` desde
   `res.block.zoneCode` real, no desde la zona prescrita.
5. **Gate de variedad de contenido** (`distinct workout_id / asignaciones`): ya propuesto en it07 (Top fix
   #5), sigue sin existir; ahora hay una cifra estable (0.07-0.27) para fijarle un umbral.
6. **Confirmar visualmente la pestaña "Calendario"** tras el fix del #1 (screenshot real, no solo SQL):
   esta iteración se verificó por BD/código con alta confianza pero sin render en navegador.
7. (Bloqueado, recordatorio) contenido de catálogo real Z3/Z4 bici y natación — sigue siendo la causa de
   fondo de por qué hace falta "generar" nada; sin esto los fixes de motor tienen techo.

## Deuda de medición

1. **Punto ciego real de los gates**: `schedHardStackDays`/`schedLongsSameDay`/`schedUnplaced` en
   `scripts/eval/build-plans.ts:304-338` computan sobre una llamada PROPIA a `buildWeekSchedule`, nunca
   sobre `workout_assignments.scheduled_date`. Por eso el P0 de esta iteración pasa 12/12 en verde. Sin
   arreglar esto, cualquier futura regresión de `assign-catalog-workouts.ts` seguirá siendo invisible a los
   gates automáticos.
2. **`assign-catalog-workouts.ts` sin test**: confirmado por `git show --stat` del commit `2dfecb1` (el que
   introdujo Capa 3): los 7 módulos nuevos hermanos tienen `.test.ts`, este no.
3. **Determinismo solo 1×** (im-ancla); el resto `determinismOk: null`. Persiste desde it02.
4. **Sin render de navegador esta vez**: el hallazgo P0 se apoya en SQL + lectura de código (alta
   confianza, cadena completa trazada: query→componente→componente→componente), pero no en una captura de
   la pestaña "Calendario" real. Recomendado para it12 antes de dar el fix por cerrado.
5. **`eco_real`/`eco_planned` exactos** siguen sin ser auditables directamente en SQL (se calculan on-the-fly
   en `fetch-foto-core.ts`); heredado de it07, sin cambios esta iteración.
