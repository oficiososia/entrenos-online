# Veredicto del juez experto — Iteración 12 (rúbrica v1)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla: ECO moneda, VT1=Z2/VT2=Z4,
> ~88/10/2 por tiempo) + auditor de producto.
> Batería: 12 planes `batería it12` (`iteracion-12-gates.json`, generada 2026-07-13T07:31Z), BD dev
> `nlxoxzvtykvjuzbwkubs`. IDs verificados 1:1 contra la BD (nombre, `available_days`,
> `weekly_hours_target` — casan con `iteracion-12-gates.json`).
> Método: esta iteración corrige el P0 y el P1 que **yo mismo** reporté en it11
> (`iteracion-11-veredicto.md`), así que el foco fue ADVERSARIAL: no dar el fix por bueno porque el
> commit lo diga, sino re-derivar la evidencia SQL desde cero y buscar activamente una regresión NUEVA
> que el fix pudiera haber introducido. Verificación **exhaustiva** (no muestreo) sobre los 170
> microciclos de los 12 planes para las 5 reglas explícitas de D5, más una **simulación de código
> reproducida localmente** (`buildWeekSchedule` ejecutado vía un test temporal, borrado después) para
> el caso más ajustado de la batería (im-justo, semana de 5 días sin holgura), que encontró una señal
> que parecía una regresión, la investigó a fondo y la **descartó** tras confirmar que coincidía
> exactamente con la salida real de la BD. Todo descuento lleva `[CONFIRMADO]` con la query citada.
> Rúbrica v1 sin cambios → comparable con it01(71)…it07(89.6, mejor de la serie)…it11(81.9, regresión).

---

## Verificación de fixes it11

### P0 (D5) — calendario apilado en 1 día + ignoraba `available_days`: **CERRADO**

Causa raíz it11: `assign-catalog-workouts.ts:206` calculaba `scheduled_date` con `addDays(week_start, i % 7)`
por celda, sin pasar por `session-scheduler.ts`. Fix (commit `af03261`): ahora agrupa las celdas por
microciclo, construye `ZoneCount[]` y llama a `buildWeekSchedule({ zoneCounts, phase, microcycleType,
levelN, availableDays })` una vez por semana, leyendo `available_days` real del atleta
(`assign-catalog-workouts.ts:106-120, 190-224`). Verificado en BD, **los 170 microciclos de los 12
planes**, no solo im-ancla:

| Criterio D5 | Medición | Resultado |
|---|---|---|
| Apilado (fechas distintas/semana, sesiones máx/día) | Media por plan: 3.9–6.8 fechas distintas/semana (antes 1.0–2.06); máx. sesiones/día: 1–2 (antes 5.5–11) | `[CONFIRMADO]` 0/170 microciclos con ≥3 sesiones en 1 solo día (`realCalSingleDayWeeks=0` en los 12 gates, re-derivado independientemente por SQL) |
| ≤1 dura (Z4+)/día | 0 fechas con >1 sesión Z4-Z8 (join `workout_assignments→workouts→workout_blocks→zones`, zona ENTREGADA) | `[CONFIRMADO]` 0 resultados en los 12 planes |
| ≥48h entre duras de la misma disciplina | `lag()` sobre fechas de duras por (plan, microciclo, disciplina); gap mínimo exigido 2 días | `[CONFIRMADO]` 0 violaciones en los 12 planes |
| No 2 duras cross-disciplina el mismo día | Incluido en el primer check (agrupa por fecha sin filtrar disciplina) | `[CONFIRMADO]` 0 resultados |
| Largas de bici y carrera en días DISTINTOS | Simulación reproducida de `buildWeekSchedule` con el `zoneCounts` REAL (orden `ctid` de `microcycle_zone_distribution`, sin `ORDER BY` en el código de producción) para el caso más ajustado (im-justo, `available_days=[1,2,3,4,6]`, 10 sesiones/10 huecos, holgura CERO) | `[CONFIRMADO]` la simulación reproduce EXACTAMENTE la BD real sesión-por-sesión (ver detalle abajo); las dos largas caen en días 4 y 6, nunca coinciden |
| Respeta `available_days` | Todas las `scheduled_date` de los 12 planes vs `athletes.available_days` | `[CONFIRMADO]` 0 violaciones sobre TODAS las asignaciones de los 12 planes (no solo sprint-novato) |
| Sprint-novato nunca en lunes | `available_days=[2,4,6,7]` | `[CONFIRMADO]` 55/55 asignaciones en isodow ∈ {2,4,6,7}; **0 en isodow=1** |
| Largas al finde | ¿≥1 sesión aeróbica bici/carrera en sáb/dom por semana, en planes con finde disponible? | `[CONFIRMADO]` 100% de las semanas (0 semanas sin sesión de finde) en los 11 planes con sábado/domingo disponible |

**Nota metodológica relevante**: mi primer intento de verificar "largas en días distintos" con una query
proxy (mayor duración de la semana en Z1/Z2 por disciplina) SÍ encontró 2 microciclos (ambos en
im-justo) donde el proxy apuntaba a colisión el mismo día (2026-04-25 y 2026-05-09, ambos sábado). En
vez de reportarlo como hallazgo, lo investigué: reconstruí el `zoneCounts` exacto de esa semana desde
`microcycle_zone_distribution` (orden físico `ctid`, que es el que Supabase devuelve sin `ORDER BY`
explícito — el código de producción no lo tiene), lo ejecuté con un test temporal contra el
`buildWeekSchedule` real (`lib/periodization/_tmp-judge-check.test.ts`, borrado tras el check) y comparé
sesión-por-sesión contra la BD. Coincide exactamente: la sesión larga real de ciclismo cae el sábado
(día 6) y la de carrera cae el jueves (día 4, no el sábado) — mi proxy había etiquetado como "la larga"
una sesión de carrera de mayor duración (90 min, sábado) que en realidad es una repetición NORMAL de Z2,
mientras la larga real (la que el algoritmo separa estructuralmente del finde de bici) es la de 57 min
del jueves. La rotación del catálogo puede darle más duración a una sesión "normal" que a "la larga" —
esto es una variación de contenido, no una violación de la regla D5 (que sigue intacta: los dos días son
distintos). Lo dejo documentado como hallazgo P2 de trazabilidad (ver Hallazgos), no como regresión D5.

**Veredicto P0: CERRADO.** Las 5 reglas de D5 se cumplen con evidencia exhaustiva (no muestreo) en los
170 microciclos. Además, el nuevo gate `realCalSingleDayWeeks`/`realCalAvailViolations`
(`scripts/eval/build-plans.ts`) ahora lee `workout_assignments.scheduled_date` directamente — cierra el
punto ciego que hacía pasar el P0 de it11 en verde 12/12.

### P1 (D3/D4/D7) — dilución de zona + TSS que no reflejaba la dosis real: **CERRADO**

Causa raíz it11: (a) el desempate de `resolveOrGenerate` siempre elegía la zona más fácil sin
documentarlo; (b) `planned_tss` se ponderaba por la zona PRESCRITA, no la ENTREGADA.

**(a) Desempate documentado + testeado** `[CONFIRMADO]` — `resolve-catalog-workout.ts:127-134` ahora
lleva un comentario explícito ("DESEMPATE CONSERVADOR (decisión it11, P1)... intencional") y
`resolve-catalog-workout.test.ts:91-100` añade el caso de empate real (Z3 vs Z5 para un Z4 sin
contenido) con el resultado esperado documentado. La LÓGICA del desempate no cambió (sigue eligiendo la
zona de número menor en empate) — la decisión tomada fue "documentar como intencional", no "invertir",
que era la alternativa que yo mismo ofrecí en it11. Es una opción legítima de las que planteé.

**(b) `planned_tss` ponderado por zona ENTREGADA** `[CONFIRMADO]` — `assign-catalog-workouts.ts:254-257`:
`sessWeight(p.deliveredZone, microId, p.discId)` en vez de la zona prescrita. Verificación con cálculo a
mano, microciclo `38c4f714-d17d-4d6e-b7bb-52152a1d21a5` (half-limitador, semana CARGA, `target_tss=628`):

- `microcycle_plan_volume`: natación 8280s/4 sesiones → 0.575h/sesión; ciclismo 23004s/3 → 2.13h/sesión;
  carrera 13284s/3 → 1.23h/sesión.
- 10 sesiones totales, pesos `hPerSesión × IF(zona ENTREGADA)²` (IF: Z1=.55 Z2=.7 Z3=.8 Z4=.88):
  Σpesos = 5.6854.
- Sesión natación con `custom_description="adaptado de Z3 para Z4"` (prescrito Z4, entregado Z3): peso =
  0.575 × 0.8² = 0.368. `perSessionTss = round(628 × 0.368 / 5.6854) = round(40.65) = 41`.
- **BD real: `planned_tss = 41.0`** — coincide EXACTO con el cálculo a mano usando la zona ENTREGADA
  (Z3). Si se hubiera ponderado por la zona PRESCRITA (Z4, IF=0.88), el peso habría sido 0.575×0.88²
  =0.445, dando ~49 (un 19% más) — la diferencia de magnitud que it11 denunciaba.
- Bonus: Σ`planned_tss` de esa semana = 41+87+67+115+71+115+19+31+41+41 = **628 exacto** = `target_tss`.

**Verificado en TODOS los 12 planes** (no solo el ejemplo de half-limitador): Σ`planned_tss` semanal vs
`target_tss` está entre **99.2% y 100.6%** en las 170 semanas, sin excepción — el fix de ponderación no
rompió el presupuesto en ningún plan (era el riesgo obvio de tocar esa fórmula).

**Veredicto P1: CERRADO.** El número de carga ya no miente (confirmado con aritmética exacta, no solo
inspección visual), y la práctica "conservadora" está documentada, testeada, y — per la propia regla del
juez de no re-litigar doctrina ya decidida — no vuelve a puntuar como fallo de doctrina; el hueco de
fondo (catálogo sin variedad Z3/Z4 bici/natación, la RAZÓN de que haga falta generar) sigue abierto y
pasa a la lista de P2/bloqueados (sin cambios, ya conocido desde it05).

---

## Score

| Escenario | D1/15 | D2/15 | D3/15 | D4/15 | D5/10 | D6/10 | D7/10 | D8/10 | Total /100 |
|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 15 | 15 | 14 | 14 | 9 | 9 | 9 | 8 | **93** |
| im-justo | 14 | 14 | 14 | 14 | 9 | 8 | 9 | 8 | **90** |
| half-limitador | 15 | 14 | 13 | 13 | 8 | 9 | 9 | 7 | **88** |
| oly-diales | 15 | 14 | 13 | 14 | 7 | 9 | 9 | 7 | **88** |
| sprint-novato | 14 | 14 | 13 | 13 | 9 | 8 | 9 | 7 | **87** |
| maraton | 15 | 14 | 14 | 15 | 10 | 9 | 9 | 8 | **94** |
| diez-k | 14 | 14 | 13 | 15 | 10 | 9 | 9 | 8 | **92** |
| bici-fondo | 15 | 14 | 13 | 14 | 10 | 8 | 9 | 7 | **90** |
| duatlon | 15 | 14 | 14 | 15 | 8 | 9 | 9 | 7 | **91** |
| edge-im-8s | 12 | 14 | 13 | 14 | 9 | 8 | 9 | 7 | **86** |
| edge-sin-datos | 15 | 14 | 13 | 12 | 7 | 7 | 9 | 7 | **84** |
| edge-mantenimiento | 14 | 14 | 14 | 14 | 10 | 9 | 9 | 8 | **92** |
| **Media** | **14.4** | **14.1** | **13.4** | **13.9** | **8.8** | **8.5** | **9.0** | **7.4** | **89.5 / 100** |

**Delta vs it11 (81.9):** D1 14.4→**14.4** (=) · D2 14.1→**14.1** (=) · D3 13.0→**13.4** (+0.4) · D4
13.9→**13.9** (=) · D5 **2.8→8.8 (+6.0)** · D6 8.5→**8.5** (=) · D7 8.8→**9.0** (+0.2) · D8 6.4→**7.4**
(+1.0). **Score global: 89.5/100 (↑ +7.6 vs it11).**

**Delta vs it07 (89.6, mejor histórico):** prácticamente empatado (−0.1). D1/D2/D4/D6 sin cambios (código
no tocado). D3 recupera a nivel it07 (la deshonestidad de TSS estaba deprimiendo D3 en it11, ya no). D7
mejora ligeramente SOBRE it07 (el texto ahora explicita "carga estimada según Zx", más transparente que
antes). D5 iguala a it07 pero con un fundamento mucho más sólido: it07 nunca tuvo un gate que leyera
`scheduled_date` real (esa pieza vivía solo en `scripts/eval`, per it11 P0) — es decir, el 8.8 de it07
pudo no haber sido nunca verificado contra producción real, mientras que el 8.8 de it12 SÍ lo está,
exhaustivamente. D8 recupera la mayor parte de la caída de it11 (la contradicción entre pestañas
"Calendario" y "Foto→Calendario por día" está resuelta a nivel de datos) pero no del todo: quedan 2 P2 de
producto sin tocar desde it07 (cola de validación inexistente, variedad de contenido) más 1 nuevo (el
flag `isLong` no se persiste, ver Hallazgos).

**GOAL (≥90 con 0 P0/P1 en 2 iteraciones consecutivas): NO CUMPLIDO — pero por primera vez desde it07 la
condición de limpieza (0 P0/P1) se cumple.** Faltan 0.5 puntos para cruzar el umbral de 90 en ESTA
iteración; y aunque los cruzara, it11 (la iteración anterior) NO estuvo limpia (1 P0 + 1 P1), así que el
contador de "2 consecutivas" empieza de nuevo en it12. Hace falta una it13 también ≥90 con 0 P0/P1 para
cerrar el bucle.

---

## Hallazgos

### P0

Ninguno. Ver "Verificación de fixes it11" arriba.

### P1

Ninguno. Ver "Verificación de fixes it11" arriba.

### P2

**[P2] [D5/D8 · Producto] El flag `isLong` (sesión larga de la semana) no se persiste — un coach no
puede saber desde la BD/UI cuál asignación es "la larga" cuando hay varias sesiones de la misma
zona/disciplina esa semana.**
- Evidencia `[CONFIRMADO]`: `build-week-schedule.ts:65-71` marca `.isLong=true` en memoria sobre un
  objeto de sesión, pero ni `assign-catalog-workouts.ts` ni el esquema de `workout_assignments` guardan
  esa marca. Caso real: im-justo, microciclo `91090d3a-5ea1-4527-acc5-365c281159bd` (semana
  2026-04-20) — la carrera Z2 del jueves (57 min) es estructuralmente "la larga" (el algoritmo la separó
  del finde de bici a propósito), mientras la carrera Z2 del sábado (90 min) es una repetición NORMAL de
  la misma zona con más duración por rotación de catálogo. Sin el flag persistido, ni el coach en la UI
  ni un futuro gate automático pueden distinguir cuál es cuál — solo lo puede reconstruir quien
  re-derive el scheduler completo (como hice yo para este veredicto).
- Impacto: no rompe D5 (la regla "días distintos" se cumple estructuralmente pese a esto), pero es un
  gap de trazabilidad que puede confundir a un coach leyendo el calendario ("¿por qué mi rodaje largo de
  57 min es más corto que el de 90 min de otro día?").
- Fix sugerido: persistir `is_long` en `workout_assignments` (columna nueva) o al menos incluir la
  etiqueta en `custom_description` para sesiones marcadas largas, igual que ya se hace con "GENERADO".

**[P2] [D5 · Calendario] Los avisos internos del scheduler (`buildWeekSchedule().warnings`) se calculan
en `assign-catalog-workouts.ts` pero se descartan — no llegan a `plan_warnings`.**
- Evidencia `[CONFIRMADO]`: `grep "warnings" lib/periodization/assign-catalog-workouts.ts` no devuelve
  ninguna línea que lea o persista `built.warnings` (la variable existe, `built.days` se consume, `built.
  warnings` no se toca). En esta batería no causó daño observable porque, exhaustivamente verificado,
  0/170 microciclos violan una regla dura — pero el mecanismo de aviso al coach para casos futuros más
  ajustados (más duras que huecos, más largas que fin de semana) queda mudo en producción aunque el
  cálculo YA sabe que hay tensión. Distinto del `schedWarnings` que reportan los `gates` (eso es una
  RE-simulación del harness de evaluación, no lectura de lo que la app calculó de verdad).
- Fix sugerido: en `assign-catalog-workouts.ts`, cuando `built.warnings.length > 0`, insertar un
  `plan_warnings` (código nuevo p.ej. `calendario_ajustado`) con el mensaje, igual que ya se hace con
  otros avisos del motor.

**[P2] [D8 · Producto] Variedad de contenido sigue baja (sin cambios; bloqueado por catálogo, ya
conocido desde it05/it11).** Sin re-medir esta iteración (el catálogo no cambió y la fórmula de
resolución tampoco): sigue siendo cierto que im-ancla usa ~15 workouts distintos repartidos en 24
semanas. Recordatorio, no nuevo hallazgo.

**[P2] [D8 · Producto] "Pendiente de validación del coach" sigue sin cola de validación construida
(sin cambios desde it11).** El comentario y el `custom_description` siguen prometiendo un flujo que no
existe (`expert-review-button.tsx`/`expert-review-action.ts` son una feature distinta y no conectada,
verificado igual que en it11 — no reinspeccionado a fondo esta iteración porque el código no cambió).

**[P2] [Medición] `assign-catalog-workouts.ts` sigue sin `.test.ts` propio — el Top Fix #2 de it11 no se
abordó.** `[CONFIRMADO]` — `Glob lib/periodization/assign-catalog-workouts*.ts` solo devuelve el
fichero de implementación. Es el único módulo de Capa 3 sin test dedicado (los 7 hermanos del mismo
commit original sí lo tienen). La cobertura de esta iteración vino de verificación SQL exhaustiva
externa (este veredicto) y de la nueva batería de gates — protege HOY, pero un test unitario (p.ej.
"con 2 sesiones Z2 de la misma disciplina, nunca reparte al fallback ronda-robin", "con `availableDays`
de 3 días y 8 sesiones, 0 días con >2") seguiría cazando regresiones sin necesitar re-sembrar y
consultar BD.

### Resuelto desde it11 (verificado, no re-descuenta — crédito explícito)

Ver sección "Verificación de fixes it11" arriba — P0 y P1 completos, con evidencia SQL y aritmética
exacta.

### Lo que sigue a nivel (re-verificado esta iteración, sin cambios respecto a it07/it11)

- **Z5+ en pico de larga**: `[]` en `microcycle_zone_targets` (im-ancla, half-limitador, fase `peak`),
  re-verificado `[CONFIRMADO]`.
- **REC sin HIT**: 0 sesiones Z4-Z8 en microciclos REC/RECU, verificado esta vez en los 12 planes
  agregados (no solo muestreo), `[CONFIRMADO]` 0 resultados.
- **Individualización por limitador (D6)**: half-limitador semana CARGA — natación (limitador, N4) 4
  sesiones/semana vs ciclismo/carrera (N7) 3 sesiones/semana cada una, re-verificado `[CONFIRMADO]`.
- **Honestidad (D7)**: los `plan_warnings` de los 12 planes siguen siendo exactamente los esperados
  (`sin_taper_train_through` diez-k, `ventana_insuficiente` edge-im-8s + im-justo proactivo,
  `horas_asumidas`+`nivel_asumido` edge-sin-datos, `sin_evento` edge-mantenimiento,
  `dial_fuera_doctrina` oly-diales) más el nuevo `contenido_generado` en los 10/12 planes con
  `generated>0` — coherente y sin avisos inventados ni ausentes (`missingExpectedWarnings=0` en los 12
  gates, re-confirmado por SQL directa sobre `plan_warnings`).
- **Coherencia foto↔calendario**: Σ`planned_sessions_count` (prescrito) = `count(*)`
  `workout_assignments` (asignado) EXACTO en los 12 planes (diff=0 en los 12), `[CONFIRMADO]`.
- **Suite de tests**: 402/402 verdes (`npx vitest run lib/periodization`), coincide con lo declarado en
  el commit `af03261`.

---

## Top fixes para la siguiente iteración

Ordenados por (impacto en score ÷ esfuerzo):

1. **Persistir `is_long` en `workout_assignments`** (P2 D5/D8 nuevo): barato (columna + 1 línea en
   `assign-catalog-workouts.ts` para escribirla desde `built.days[].sessions[].isLong`), cierra un gap
   de trazabilidad real y facilita auditar D5 sin tener que re-simular el scheduler.
2. **Persistir `built.warnings` de `assign-catalog-workouts.ts` en `plan_warnings`** (P2 D5): el cálculo
   ya existe y hoy se tira; barato, y cierra el último resquicio de "aviso silencioso" en Capa 3.
3. **Test dedicado para `assign-catalog-workouts.ts`** (deuda de it11, sigue sin hacer): al menos
   "reparto multi-sesión de la misma (disc,zona) no colisiona con el fallback", "conteo total = Σ
   `planned_sessions_count`". Evitaría depender de verificación SQL manual cada iteración.
4. **Cerrar el P2 de variedad de contenido con un gate explícito** (`distinct workout_id / asignaciones`
   por umbral, ya propuesto en it07 Top fix #5 y it11 Top fix #5, sigue sin existir 5 iteraciones
   después).
5. **Confirmar visualmente la pestaña "Calendario"** (screenshot real): esta iteración lo intenté (Browser
   preview del dev server) pero `/periodization/[id]` exige login y no tengo credenciales de coach de
   prueba en este entorno — quedó verificado por SQL + simulación de código reproducida (alta confianza,
   la MISMA técnica que usó it11 para encontrar el P0 originalmente), pero no por render de navegador.
   Recomendado para it13 con credenciales de test o un `E2E_PERIODIZATION_ID` ya preparado
   (`tests/README.md` lo referencia).
6. (Bloqueado, recordatorio) contenido de catálogo real Z3/Z4 bici y natación — sigue siendo la causa de
   fondo por la que hace falta "generar" nada; el desempate conservador y el TSS honesto mitigan el
   síntoma, no la causa.
7. Cola de validación del coach para sesiones GENERADAS (P2 desde it11, sin construir).

## Deuda de medición

1. **Sin render de navegador**: intenté abrir `/periodization/930069be-.../` en el dev server local
   (`npm run dev` vía preview) pero la app redirige a `/login` y no dispongo de credenciales de coach de
   prueba en este entorno no interactivo. La verificación de D5/D8 se apoya en SQL exhaustivo (170/170
   microciclos, no muestreo) + una simulación reproducida del código real de `buildWeekSchedule` que
   coincidió exactamente con la BD — pero sigue sin ser un screenshot. Recomendado dejar
   `E2E_PERIODIZATION_ID`/credenciales de test disponibles para que el juez pueda confirmar visualmente.
2. **Determinismo solo 1×** (im-ancla, `determinismOk:true`); el resto `determinismOk: null`. Persiste
   sin cambios desde it02.
3. **`eco_real`/`eco_planned` exactos** siguen sin ser auditables directamente en SQL (se calculan
   on-the-fly en `fetch-foto-core.ts`); heredado sin cambios.
4. **El `isLong` no persistido** (ver Hallazgos P2) significa que cualquier verificación futura de "largas
   en días distintos" tendrá que re-derivar el scheduler como hice yo aquí, en vez de poder consultarlo
   directamente — coste que se repetirá cada iteración hasta que se persista.
5. **`schedWarnings` de los gates es una RE-simulación del harness, no lo que la app calculó** — sigue
   siendo así (ver P2 nuevo de arriba); no puedo saber desde SQL si `assign-catalog-workouts.ts` encontró
   tensión real en oly-diales/edge-sin-datos (7 `schedWarnings` cada uno) porque esos avisos se
   descartan antes de persistirse.
