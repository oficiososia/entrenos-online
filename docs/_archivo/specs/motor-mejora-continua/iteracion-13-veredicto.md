# Veredicto del juez experto — Iteración 13 (rúbrica v1)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla: ECO moneda, VT1=Z2/VT2=Z4,
> ~88/10/2 por tiempo) + auditor de producto.
> Batería: 12 planes `batería it13` (`iteracion-13-gates.json`, generada 2026-07-13T16:03:16Z), BD dev
> `nlxoxzvtykvjuzbwkubs`, commit `463ebde`. IDs verificados 1:1 contra la BD y contra `iteracion-13-gates.json`.
> Método: esta iteración cierra 2 P2 de bajo riesgo (avisos del scheduler + test de `assignDays`), así que
> el foco fue ADVERSARIAL sobre el REFACTOR (`assignDays`), no solo sobre la feature nueva: releí el diff
> línea a línea, reconstruí a mano la diferencia de orden de operaciones entre el código viejo (lazy) y el
> nuevo (eager), y la CONFIRMÉ con un test temporal aislado (`lib/periodization/_tmp-judge-it13-
> assigndays.test.ts`, ejecutado y borrado tras el check — misma metodología que it12). Verificación
> **exhaustiva** (no muestreo) sobre los 1244 `workout_assignments` / 168 microciclos de los 12 planes
> para las reglas de D5, más contraste 1:1 de `plan_warnings.calendario_ajustado` en BD contra el
> `schedWarnings` del harness. Todo descuento o crédito lleva `[CONFIRMADO]` con la query o el fichero:línea
> citados. Rúbrica v1 sin cambios → comparable con it07(89.6)…it11(81.9)…it12(89.5).

---

## Verificación P2 it12

### 1. "Avisos del scheduler descartados" → **CERRADO**

Causa raíz it12: `built.warnings` (calculado por `buildWeekSchedule` dentro de `assign-catalog-workouts.ts`)
se calculaba y se tiraba — nunca llegaba a `plan_warnings`.

Fix (commit `463ebde`): `assign-catalog-workouts.ts:241` cuenta `schedWarningWeeks` (nº de microciclos
con `built.warnings.length > 0`) y lo devuelve en `AssignResult`; `foto-fill-core.ts:439-445` llama a
`schedulerAdjustedWarning(assigned.schedWarningWeeks)` (`plan-warnings.ts:144-150`) y lo persiste con
`appendPlanWarning` bajo el código `calendario_ajustado`.

**Verificado en BD** (`select periodization_id, code, message from plan_warnings where periodization_id in
(...)`), contrastado 1:1 contra `schedWarnings` de `iteracion-13-gates.json` (que es una RE-simulación
independiente de `buildWeekSchedule` sobre los mismos datos, hecha por el harness — no el mismo cálculo de
producción, pero sí la misma función real, no un mock):

| Plan | `schedWarnings` (gates, re-simulación) | `plan_warnings.calendario_ajustado` en BD | Coincide |
|---|---|---|---|
| half-limitador | 2 | **"En 2 semanas..."** | `[CONFIRMADO]` |
| oly-diales | 7 | **"En 7 semanas..."** | `[CONFIRMADO]` |
| duatlon | 1 | **"En 1 semana..."** (singular correcto) | `[CONFIRMADO]` |
| edge-sin-datos | 7 | **"En 7 semanas..."** | `[CONFIRMADO]` |
| im-ancla, im-justo, sprint-novato, maraton, diez-k, bici-fondo, edge-im-8s, edge-mantenimiento | 0 (los 8) | **ausente** (los 8) | `[CONFIRMADO]` |

El aviso es **honesto**: aparece EXACTAMENTE en los 4 planes con tensión real (y con el conteo exacto), y
está ausente en los otros 8 — incluidos maraton y diez-k, tal como se esperaba. No hay ruido (ningún plan
sin tensión real lo dispara) ni silencio (ningún plan con tensión real se queda sin avisar).

**Conectado extremo a extremo** `[CONFIRMADO]`: `components/periodization/plan-warnings.tsx:15-33` es
genérico (`warnings.map((w) => <li key={w.code}>{w.message}</li>)`, sin registro por código), y
`app/(app)/periodization/[id]/page.tsx:158-162` hace `select code, message from plan_warnings ... order by
created_at` y lo pasa a `<PlanWarnings warnings={planWarnings}/>` — el aviso nuevo se renderiza sin
necesitar ningún cambio de UI ni migración (la tabla ya era `code`+`message` genérica). Cero deuda de
producto en este fix, a diferencia de otros avisos que sí necesitaron trabajo de UI en iteraciones previas.

**Origen de la señal verificado como real, no ruido**: `session-scheduler.ts:153,181,187,201` solo empuja a
`warnings` cuando de verdad no cupo algo (larga sin hueco sin duplicar día, duras sin sitio sin violar
descanso, `<minRest` entre duras, fácil sin ningún día con hueco) — no hay falsos positivos estructurales.

### 2. "Módulo `assign-catalog-workouts.ts` sin test" → **CERRADO (con un hallazgo nuevo, ver abajo)**

Fix: se extrajo la lógica de reparto de días a `assignDays()` (`assign-catalog-workouts.ts:48-71`), pura y
exportada, con 5 tests en `assign-catalog-workouts.test.ts` (reparto por disc|zona en orden, no-apilado,
fallback rotatorio solo por días disponibles, alineación 1:1, determinismo). Los 5 pasan
`[CONFIRMADO]` (`npx vitest run lib/periodization` → **407/407 tests**, up from 402 en it12 — +5 exactas).

**Verificación adversarial de que el refactor NO reintrodujo el P0** (exhaustiva, no muestreo, sobre los 12
planes / 1244 asignaciones / 168 microciclos):

| Regla D5 | Query | Resultado |
|---|---|---|
| Total asignaciones íntegras | `count(*) workout_assignments` vs Σ `created` de gates | **1244 = 1244** `[CONFIRMADO]` |
| Respeta `available_days` | `isodow(scheduled_date) = any(available_days)` | **0 violaciones** / 1244 `[CONFIRMADO]` |
| ≤1 dura (Z4+)/día | fechas con >1 sesión Z4-Z8 | **0** `[CONFIRMADO]` |
| Máx. sesiones/día (no apilado) | `max(count(*) group by fecha)` | **2** (igual que it12, nunca ≥3) `[CONFIRMADO]` |
| ≥48h entre duras misma disciplina | `lag()` por (plan,disciplina) sobre fechas Z4+, gap<2 | **0 violaciones** `[CONFIRMADO]` |
| Coherencia foto↔calendario (unresolved=0) | Σ`planned_sessions_count` vs `count(*)` asignado, por plan | **diff=0 en los 12** `[CONFIRMADO]` |
| REC sin HIT | Z5-8 en microciclos REC/RECU | **0** `[CONFIRMADO]` |
| Z5+ en pico (im-ancla, half-limitador) | `microcycle_zone_distribution` en fase `peak` | **`[]`** `[CONFIRMADO]` |
| TSS honesto (Σ`planned_tss` vs `target_tss`) | ratio por microciclo, 168 con target | **99.24%–100.56%** (it12: 99.2%–100.6%, prácticamente idéntico) `[CONFIRMADO]` |

**Calendario intacto: 0 regresiones del P0 it11.** Los números coinciden con it12 punto por punto (mismo
rango de ratio TSS, mismo máximo de 2 sesiones/día, 0 violaciones en todas las reglas duras). Esto es
coherente con que `resolve-catalog-workout.ts`, `build-week-schedule.ts` y `session-scheduler.ts` están
**byte-a-byte sin cambios** desde `af03261` (`git diff af03261 463ebde -- <esos 3 ficheros>` → sin salida,
`[CONFIRMADO]`) — el refactor tocó SOLO el reparto de días dentro de `assign-catalog-workouts.ts`, no la
doctrina de zonas ni el scheduler.

**Hallazgo nuevo del refactor (ver sección Hallazgos, P2): el orden de consumo de `assignDays` cambió de
LAZY a EAGER.** El código viejo llamaba `nextDay()` SOLO para sesiones que `resolveOrGenerate` ya había
resuelto con éxito (si fallaba, `continue` saltaba el `nextDay`, sin gastar cola). El código nuevo
(`assign-catalog-workouts.ts:254-255`) llama `assignDays()` sobre TODAS las sesiones potenciales de la
semana ANTES de saber cuáles resuelven — si una sesión intercalada resulta `unresolved`, su día ya fue
"gastado" de la cola o del fallback, desplazando el día de la siguiente sesión de la misma clave
(disciplina|zona). **Confirmado mecánicamente** con un test temporal aislado que reproduce el escenario
(ver Hallazgos P2 abajo). **Dormant en esta batería**: `unresolved: 0` en los 12 planes, tanto en
`iteracion-13-gates.json` como re-verificado por SQL directa (Σ prescrito = Σ asignado, diff=0 en los 12)
— así que NO causó ninguna violación real hoy, y por la regla de honestidad del juez ("sin evidencia no hay
descuento") no resta puntos esta iteración. Pero es una regresión de COMPORTAMIENTO real introducida por
el refactor, latente, que un test dedicado debería fijar antes de que el catálogo tenga alguna vez un hueco
real (`resolveOrGenerate` solo devuelve `null` si la disciplina entera no tiene NINGÚN workout — improbable
hoy con el catálogo actual, pero no imposible).

### 3-5. Los 3 P2 restantes de it12 → **siguen ABIERTOS (sin cambios, confirmado)**

- **`isLong` no persistido** `[CONFIRMADO]`: `information_schema.columns` de `workout_assignments` sigue
  sin columna `is_long` (ni ninguna variante). `build-week-schedule.ts:70` sigue marcando `.isLong=true`
  solo en memoria. Sin cambios.
- **Variedad de contenido** `[CONFIRMADO]`: im-ancla sigue en **15 workouts distintos / 228 asignaciones**
  — idéntico al dato de it12 ("~15 distintos en 24 semanas"). El catálogo no cambió y la fórmula de
  resolución tampoco (confirmado por el diff vacío de `resolve-catalog-workout.ts`).
- **Cola de validación del coach para GENERADOS** `[CONFIRMADO]`: `grep -r "expert-review\|pendiente de
  validaci" components/periodization` → 0 resultados. Sigue sin existir la conexión (el
  `custom_description` promete "pendiente de validación del coach" pero no hay bandeja donde revisarlas).

---

## Score

| Escenario | D1/15 | D2/15 | D3/15 | D4/15 | D5/10 | D6/10 | D7/10 | D8/10 | Total /100 | Δ vs it12 |
|---|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 15 | 15 | 14 | 14 | 9 | 9 | 9 | 8 | **93** | = |
| im-justo | 14 | 14 | 14 | 14 | 9 | 8 | 9 | 8 | **90** | = |
| half-limitador | 15 | 14 | 13 | 13 | **9** | 9 | 9 | 7 | **89** | +1 |
| oly-diales | 15 | 14 | 13 | 14 | **8** | 9 | 9 | 7 | **89** | +1 |
| sprint-novato | 14 | 14 | 13 | 13 | 9 | 8 | 9 | 7 | **87** | = |
| maraton | 15 | 14 | 14 | 15 | 10 | 9 | 9 | 8 | **94** | = |
| diez-k | 14 | 14 | 13 | 15 | 10 | 9 | 9 | 8 | **92** | = |
| bici-fondo | 15 | 14 | 13 | 14 | 10 | 8 | 9 | 7 | **90** | = |
| duatlon | 15 | 14 | 14 | 15 | **9** | 9 | 9 | 7 | **92** | +1 |
| edge-im-8s | 12 | 14 | 13 | 14 | 9 | 8 | 9 | 7 | **86** | = |
| edge-sin-datos | 15 | 14 | 13 | 12 | **8** | 7 | 9 | 7 | **85** | +1 |
| edge-mantenimiento | 14 | 14 | 14 | 14 | 10 | 9 | 9 | 8 | **92** | = |
| **Media** | **14.4** | **14.1** | **13.4** | **13.9** | **9.2** | **8.5** | **9.0** | **7.4** | **89.9 / 100** | **+0.4** |

**De dónde sale el +0.4 (y de dónde NO sale)**: el único movimiento es **D5 +0.4** (8.8→9.2), en los 4
escenarios donde el scheduler tuvo tensión real (half-limitador, oly-diales, duatlon, edge-sin-datos), cada
uno +1 punto en D5. Justificación: la rúbrica lista **"overflow avisa, nunca apila"** como un criterio
explícito de D5 (`rubrica.md` fila D5), y it12 catalogó el hallazgo original como **"[P2] [D5 · Calendario]"**
— la propia etiqueta del juez anterior confirma que este fix pertenece a D5, no a D7/D8. "Nunca apila" ya
se cumplía (0 violaciones, it12 y it13); "avisa" pasó de NO a SÍ en los 4 escenarios con tensión real. **No
subí D7 ni D8** aunque también se podría argumentar una conexión: D7 ya estaba en 9.0/10 gracias a los
avisos de honestidad que YA existían (`horas_asumidas`, `nivel_asumido`, `dial_fuera_doctrina`...), así que
un aviso más del mismo tipo no cierra ningún criterio D7 que siguiera abierto; D8 tiene sus propios 2 P2
sin tocar (variedad, cola de validación) que siguen siendo la razón dominante de su 7.4/10, y ninguna de
las viñetas explícitas de D8 (foto legible, calendario usable, edición fluida, número con evidencia,
migraciones) describe literalmente "panel de avisos muestra un tipo más de aviso". Subir D7/D8 también
habría sido contar el MISMO fix dos veces sin una viñeta de rúbrica que lo sostenga — con la regla de "no
hay inflación por cortesía" en mente, prefiero un crédito más conservador y defendible en una sola
dimensión a repartirlo de forma optimista en tres.

**Delta vs it07 (89.6, techo histórico previo)**: it13 (89.9) es ahora el **mejor score de la serie**,
superando a it07 por primera vez desde que it11 rompiera la racha. A diferencia de it07, este 89.9 se
apoya en verificación exhaustiva (no muestreo) de producción real en dos iteraciones consecutivas (it12 e
it13), no en una medición de una sola pasada.

---

## Hallazgos

### P0

Ninguno `[CONFIRMADO]` — 0 violaciones en las 8 reglas duras verificadas exhaustivamente (tabla de arriba).

### P1

Ninguno `[CONFIRMADO]`.

### P2

**[P2 · NUEVO] [D5 · Calendario] `assignDays` pasó de consumo LAZY a EAGER — desplaza el día de sesiones
posteriores de la misma clave si una sesión intercalada resulta `unresolved`. Dormant hoy, pero es una
regresión de comportamiento real y confirmada del refactor de este mismo commit.**
- Evidencia `[CONFIRMADO]` (código): antes (`af03261`), `nextDay(disc,zone)` se llamaba DENTRO del `if
  (!res) { continue; }` — es decir, solo para sesiones ya resueltas. Ahora (`463ebde`,
  `assign-catalog-workouts.ts:254-255`), `assignDays(built.days, order.map(...), availableDays)` se llama
  sobre el array `order` COMPLETO (todas las sesiones potenciales, resueltas o no) antes del bucle
  `resolveOrGenerate`. Si la sesión `i` no resuelve, su día ya se gastó de la cola/fallback compartido, y
  la sesión `i+1` de la misma (disciplina,zona) recibe un día DISTINTO al que habría recibido con el
  comportamiento viejo.
- Evidencia `[CONFIRMADO]` (test temporal, ejecutado y borrado —
  `lib/periodization/_tmp-judge-it13-assigndays.test.ts`): con una cola de 2 huecos (días 3 y 6) para
  carrera Z5 y 2 sesiones de esa clave donde la primera es hipotéticamente `unresolved`, el código EAGER
  actual asigna el día **6** a la única sesión que sobrevive, mientras que el comportamiento LAZY (filtrar
  antes de repartir días) le habría dado el día **3**. Test verde, confirma la divergencia mecánica.
- Evidencia `[CONFIRMADO]` (dormancy en esta batería): `unresolved: 0` en los 12 planes
  (`iteracion-13-gates.json` + re-verificado por SQL: Σ`planned_sessions_count` = `count(*)
  workout_assignments`, diff=0 en los 12) — `resolveOrGenerate` solo devuelve `null` si la disciplina
  entera no tiene NINGÚN workout en el catálogo (`resolve-catalog-workout.ts:137`), algo que no ocurre con
  el catálogo actual (~2374 entrenos). Cero impacto observado hoy.
- Impacto potencial si deja de ser dormant: el día "robado" sale de la cola legítima o del fallback
  compartido (`fbIdx`) sin comprobar colisión con sesiones ya colocadas — el mismo punto ciego que ya tenía
  el fallback antes de it11, ahora alcanzable en más casos. No rompería `available_days` (el fallback sigue
  acotado a esa lista) pero SÍ podría, en un caso límite, favorecer un apilado que antes no ocurría.
- Fix sugerido: filtrar `order` a las sesiones que `resolveOrGenerate` YA resolvió antes de llamar a
  `assignDays` (o resolver primero, repartir después — invierte el orden de las dos fases). Barato: es
  reordenar 2 bloques de ~10 líneas ya escritos. Añadir un test con un `resolveOrGenerate` mockeado que
  devuelva `null` intercalado, para que dqe dependa de datos reales del catálogo.

**[P2] [D5/D8 · Producto] `isLong` sigue sin persistirse (sin cambios desde it12).** Ver "Verificación P2
it12" arriba — el propio commit lo reconoce explícitamente ("isLong-persistido queda fuera: necesita
migración + UI, no es 'pequeño'").

**[P2] [D8 · Producto] Variedad de contenido sigue baja (sin cambios; bloqueado por catálogo, ya conocido
desde it05).** im-ancla: 15 workouts distintos / 228 asignaciones, idéntico a it12.

**[P2] [D8 · Producto] Cola de validación del coach para GENERADOS sigue sin construir (sin cambios desde
it11).**

**[P2 menor] [D7 · Honestidad] El mensaje de `calendario_ajustado` es genérico ("una sesión dura o una
larga sin hueco ideal") pero `session-scheduler.ts` en realidad distingue 4 causas distintas (larga sin
hueco, duras sin sitio, duras <minRest, fácil sin hueco, o "sin días disponibles" en el caso extremo) —
`schedWarningWeeks` las colapsa todas en un solo contador por semana. No es deshonesto (la sustancia es
correcta: hubo tensión, se resolvió lo mejor posible) pero es menos preciso de lo que podría ser. Fix
barato: incluir el texto de `built.warnings` real (no solo el conteo) en el mensaje o en un tooltip.**

### Resuelto desde it12 (verificado, crédito explícito)

Ver "Verificación P2 it12" arriba — 2/5 P2 cerrados con evidencia BD + tests + SQL exhaustiva; 3/5 siguen
abiertos sin cambios (esperado, ninguno se tocó este commit).

### Lo que sigue a nivel (re-verificado esta iteración, sin cambios respecto a it12)

- Z5+ en pico de larga: `[]` en im-ancla y half-limitador, re-verificado `[CONFIRMADO]`.
- REC sin HIT: 0/168 microciclos, `[CONFIRMADO]` (exhaustivo, no solo muestreo).
- TSS honesto: ratio 99.24%-100.56% en 168 microciclos con `target_tss`, `[CONFIRMADO]` — rango
  prácticamente idéntico al de it12 (99.2%-100.6%), consistente con que la fórmula de ponderación
  (`sessWeight`/`ZONE_IF`) no se tocó.
- Suite de tests: **407/407 verdes** (it12: 402/402; +5 = los tests nuevos de `assignDays`).
- Coherencia foto↔calendario: diff=0 en los 12 planes (unresolved=0 confirmado independientemente en BD,
  no solo confiando en el JSON del harness).

---

## Top fixes para la siguiente iteración

Ordenados por (impacto en score ÷ esfuerzo):

1. **Arreglar el orden eager/lazy de `assignDays` vs `resolveOrGenerate`** (P2 nuevo, de facto prioridad
   alta pese a ser P2 hoy): barato (reordenar 2 bloques ya escritos), cierra una regresión de comportamiento
   confirmada antes de que el catálogo tenga un hueco real que la active. Añadir test con
   `resolveOrGenerate` mockeado a `null` intercalado.
2. **Persistir `is_long` en `workout_assignments`** (P2 D5/D8, sigue igual desde it12): columna nueva +
   escribirla desde `built.days[].sessions[].isLong`; cierra el gap de trazabilidad de "cuál es la larga
   de la semana" sin tener que re-derivar el scheduler.
3. **Mensaje de `calendario_ajustado` con la causa real, no solo el conteo** (P2 menor nuevo): usar el
   texto de `built.warnings` en vez de un genérico fijo; barato, mejora precisión de D7.
4. **Cerrar el P2 de variedad de contenido con un gate explícito** (repetido desde it07/it11/it12, sigue
   sin existir 6 iteraciones después): `distinct workout_id / asignaciones` con umbral.
5. **Confirmar visualmente la pestaña "Calendario"** (screenshot real, repetido desde it12): sigue
   bloqueado por falta de credenciales de coach de prueba / `E2E_PERIODIZATION_ID`.
6. Cola de validación del coach para sesiones GENERADAS (P2 desde it11, sin construir).
7. (Bloqueado, recordatorio) contenido de catálogo real Z3/Z4 bici y natación — causa de fondo por la que
   hace falta "generar" nada.

## Deuda de medición

1. **Sin render de navegador**: no re-intentado esta iteración (it12 ya documentó el bloqueo: `/login`
   sin credenciales de coach de prueba en este entorno no interactivo). Sigue recomendado dejar
   `E2E_PERIODIZATION_ID`/credenciales de test disponibles.
2. **Determinismo solo 1×** (im-ancla, `determinismOk:true` en `iteracion-13-gates.json`); el resto
   `determinismOk: null`. Sin cambios desde it02.
3. **`eco_real`/`eco_planned` exactos** siguen sin ser auditables directamente en SQL (on-the-fly en
   `fetch-foto-core.ts`).
4. **El bug eager/lazy de `assignDays`** (ver Hallazgos P2 nuevo) no tiene forma de detectarse desde SQL —
   solo se puede confirmar con un test unitario que mockee `resolveOrGenerate` devolviendo `null` de forma
   intercalada, porque con datos reales `unresolved` siempre es 0. Ninguno de los gates actuales
   (`iteracion-NN-gates.json`) lo cazaría si el catálogo cambiara.
5. **`schedWarningWeeks` es un CONTADOR de semanas, no de causas**: no distingue si la tensión de una
   semana fue por una larga sin hueco, duras sin sitio, o descanso <48h — un futuro audit no puede
   diagnosticar la causa exacta sin re-derivar el scheduler para esa semana específica.

---

## GOAL (≥90 con 0 P0/P1 en 2 iteraciones consecutivas)

**NO CUMPLIDO.** Score it13 = **89.9/100** — a **0.1 punto de cruzar 90**, pero NO lo cruza. Siendo
riguroso con el criterio pedido:

- it13 tiene 0 P0/P1 (limpia), igual que it12 → **2 iteraciones consecutivas limpias** (it12 + it13).
- Pero **ninguna de las dos alcanza el umbral de 90** (it12=89.5, it13=89.9). El GOAL exige ≥90 **Y** 0
  P0/P1 en la MISMA iteración, dos veces seguidas — no basta con acumular "limpias" por un lado y
  "casi-90" por otro. Como ninguna de las 2 iteraciones de la ventana actual cruza 90, el contador de
  "2 consecutivas que cumplen ambas condiciones" sigue en **0**, no en 1 ni en 2.
- Hace falta una futura iteración que cruce 90 CON 0 P0/P1, y **luego otra más** (también ≥90 y limpia)
  para cerrar el bucle. Dado que el freno actual es casi puramente D8 (7.4/10, el más bajo de las 8
  dimensiones) y D6 (8.5/10), los próximos ~2-3 puntos probablemente salgan de ahí (variedad de contenido,
  cola de validación, o algo de individualización) más que de más pulido en D5/D7 (ya cerca del techo).

**it13 es el mejor score de la serie (89.9, supera a it07 con 89.6)**, con la base de evidencia más sólida
hasta ahora (verificación exhaustiva no-muestreada en dos iteraciones seguidas), pero el GOAL sigue sin
cumplirse.
