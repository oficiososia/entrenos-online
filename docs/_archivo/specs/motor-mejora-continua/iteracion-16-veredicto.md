# Veredicto del juez experto — Iteración 16 (rúbrica v2, dos ejes)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla) + auditor de producto.
> **Puntúa la ESTRUCTURA (eje 1)** tras los 2 fixes que atacan los 2 P1 de it15: (P1#1) el suelo
> de calidad que dejaba a `carrera` con 0 Z4+ en el pico de `sprint-novato`, resuelto rotando por
> semana la disciplina sacrificada cuando la agenda no cabe; (P1#2) las duras de la MISMA
> disciplina a <48h en semanas IMPACTO, resuelto colocando las duras por disciplina al stride
> mínimo ≥48h en el scheduler. BD dev `nlxoxzvtykvjuzbwkubs`. Contexto: `iteracion-16-gates.json`
> (12/12 PASS), `iteracion-15-veredicto.md` (92.9/100, 2 P1).

## Método aplicado

1. Leí la rúbrica v2 y el protocolo del juez v2 (contrato de dos ejes). Puntúo SOLO estructura.
2. Interrogué la BD fresca para los 12 planes: distribución de zonas por fase/semana/disciplina
   (`microcycle_zone_distribution`), % de tiempo por zona (`microcycle_zone_targets`), onda de
   volumen (`microcycle_plan_volume`), estructura de mesos/fases (`mesocycles`×`training_phases`),
   avisos (`plan_warnings`), diales (`coach_dial_overrides`) y el **calendario REAL**
   (`workout_assignments` → `workouts` → `workout_blocks.zone_id`).
3. **Re-derivé desde cero** (no cité de it15) los tres checks que motivaron los P1 de it15:
   `<48h` misma disciplina, `≤1 dura/día`, y `REC sin HIT` — contra la zona ENTREGADA real.
4. **Check adversarial nuevo**: comparé sesiones duras PRESCRITAS (zone-distribution) vs
   ENTREGADAS (calendario real) por plan y disciplina, para detectar si el fix de `<48h` degradó
   o descartó intensidad en silencio. Destapó un hallazgo grande de EJE 2 (ver abajo).
5. Muestreo de gates: todos los gates de it16 son PASS (no hay FAIL que cruzar). Verifiqué por SQL
   crudo ≥4 gates PASS (`z5TimeCeilingWeeks`, `schedHardTooClose`, `recWeeksWithHit`,
   `realCalAvailViolations`, `schedHardStackDays`) — coinciden con mi derivación. **No hay bug de
   gate** en esta iteración.

---

## Verificación de los 2 P1 de it15 — ambos CERRADOS

### P1#1 (it15) — `sprint-novato`: carrera con 0 Z4+ en las 4 semanas de pico → **CERRADO** `[CONFIRMADO]`

Distribución semana a semana (`microcycle_zone_distribution`, `periodization_id`
`3e586d47-…`), columna `hard` = Σ sesiones Z4+:

| Semana (pico) | carrera | ciclismo | natacion | sacrificada |
|---|---|---|---|---|
| 2026-03-09 | **1** | 1 | 0 | natacion |
| 2026-03-16 | 0 | 1 | 1 | carrera |
| 2026-03-23 | **1** | 0 | 1 | ciclismo |
| 2026-03-30 | **1** | 1 | 0 | natacion |
| **Σ pico** | **3** | 3 | 2 | rota |

`carrera` pasa de **0/4 (it15) → 3/4 (it16)** semanas de pico con dura. Con `hardCap=2` (4 días
disponibles, 3 disciplinas compiten), cada semana exactamente 2 disciplinas reciben calidad y la
sacrificada **ROTA** (natacion→carrera→ciclismo→natacion) en vez del orden estático que en it15
condenaba siempre a carrera. Reparto del bloque equilibrado (carrera 3, ciclismo 3, natacion 2 +
1 en descarga). El síntoma exacto del P1 de it14/it15 desaparece.

### P1#2 (it15) — duras de la MISMA disciplina a <48h en IMPACTO → **CERRADO** `[CONFIRMADO]`

Re-derivación desde cero con `LAG()` sobre `scheduled_date` real por (plan, disciplina), duras =
zona ENTREGADA Z4+ (mismo método que destapó el P1 en it15): **0 pares a <48h en los 12 planes**
(query devuelve vacío). Verificado que la cobertura es completa: `null_workout=0` en los 12 planes
→ ninguna sesión (ni generada) escapa al join de zona. Los 3 planes que it15 marcó
(im-ancla, half-limitador, duatlon — este último con Z4→Z5→Z6 en 3 días seguidos) están limpios.
El gate nuevo `schedHardTooClose=0` coincide con mi derivación real.

---

## Score

Escalas v2: D1/15 D2/15 D3/15 D4/12 D5/12 D6/11 D7/10 D8/10 = **100 (estructura)**.

| Escenario | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 | **Total** |
|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 15 | 14 | 15 | 12 | 12 | 11 | 9 | 9 | **97** |
| im-justo | 14 | 14 | 15 | 12 | 12 | 11 | 9 | 9 | **96** |
| half-limitador | 15 | 13 | 15 | 12 | 12 | 11 | 9 | 9 | **96** |
| oly-diales | 14 | 13 | 14 | 12 | 12 | 11 | 9 | 9 | **94** |
| sprint-novato | 13 | 14 | 14 | 12 | 12 | 10 | 9 | 9 | **93** |
| maraton | 14 | 13 | 15 | 12 | 12 | 10 | 9 | 9 | **94** |
| diez-k | 15 | 14 | 15 | 12 | 12 | 10 | 9 | 9 | **96** |
| bici-fondo | 14 | 14 | 14 | 12 | 12 | 10 | 9 | 9 | **94** |
| duatlon | 14 | 14 | 15 | 12 | 12 | 10 | 9 | 9 | **95** |
| edge-im-8s | 13 | 13 | 14 | 11 | 12 | 10 | 10 | 9 | **92** |
| edge-sin-datos | 14 | 13 | 14 | 11 | 12 | 9 | 10 | 9 | **92** |
| edge-mantenimiento | 14 | 14 | 14 | 12 | 12 | 10 | 9 | 9 | **94** |
| **Media** | **14.08** | **13.58** | **14.50** | **11.83** | **12.00** | **10.25** | **9.17** | **9.00** | **94.4 / 100** |

### Por qué estos números (deltas vs it15 por dimensión)

- **D1 Macro (14.08, =)**: secuencias de fase correctas para cada distancia+ventana; **taper por
  tier verificado fresco**: IM/70.3 (A) = descarga de 2 semanas; maratón (B) = 1 semana; 10k (C) =
  train-through, sin taper, avisado (`sin_taper_train_through`); edge-mantenimiento = fase
  mantenimiento sin pico, avisado (`sin_evento`); edge-im-8s = comprimido, avisado
  (`ventana_insuficiente`). **Sobrecarga progresiva entre mesos de la misma fase CONFIRMADA**
  (im-ancla base 15.24→16.85h, especifico 17.93→19.00h; half-limitador base 12.38→13.70h,
  especifico 14.58→16.11h — no son mesos clónicos). Carried P2: sprint-novato/edge-im-8s saltan
  `base`→`pico` sin `especifico` (defensible en ventana comprimida).
- **D2 Onda (13.58, =)**: rampa intra-meso ascendente + descarga real; **las semanas REC recortan
  a ~46-47% del pico del meso** (im-ancla base 15.24→7.10; especifico 19.00→9.25 = 48.7%) — dentro
  del 40-60%. Pico único por meso; presupuesto respetado en media (im-ancla toca EXACTO maxHours
  19.0h en especifico2). **edge-mantenimiento es deliberadamente PLANO**: 3 mesos idénticos
  (3.93/4.80/5.67/2.64h, `distinctWeeklyHours=4`) — factor inter-meso 1.0, "mantener mantiene", no
  construcción. No sube a 15 por: pico de volumen global en especifico2 (no en pico), algunas
  IMPACTO por encima del target semanal declarado (dentro de maxHours-default), y mantenimiento a
  0.60 del presupuesto (defensible pero conservador).
- **D3 Zonas (14.42→14.50, +0.08)**: **techo Z5+ perfecto** — 0.0% de tiempo en Z5+ en TODAS las
  semanas de pico de los planes de larga distancia (im-ancla ×4, im-justo ×3, half-limitador ×3,
  edge-im-8s ×3, maratón ×3); bici-fondo 9.9% (bajo techo). **0 semanas REC con HIT** en el
  calendario real. **Suelo de calidad cerrado**: cada disciplina recibe Z4+ en especifico/pico en
  todos los planes no-mantenimiento (sprint-novato carrera 3, era 0). Dial de oly-diales lleva Z5+
  a 16.9% y se AVISA (`dial_fuera_doctrina`). Sube por el P1#1 cerrado; no sube más por la
  observación estructural de emphasis de natación (ver P2).
- **D4 Coordenadas (11.75→11.83, ≈)**: cada sesión con su coordenada; **0 sesiones descartadas**
  (prescrito = entregado por disciplina: im-ancla carrera 76=76, ciclismo 80=80, natacion 72=72);
  largo escala por distancia (fix de it15, código intacto) y en Z1/Z2. `unresolved=0`,
  `schedUnplaced=0`. **Nota crítica de contrato**: el déficit de Z4+ de natación (ver Eje 2) NO
  descuenta D4 — la rúbrica es explícita en que D4 no penaliza si el catálogo tiene o no el
  entreno. Carried P2 (isLong no alimenta `deriveSessionObjective`, impacto real cero).
- **D5 Calendario (11.0→12.0, +1.0)**: la dimensión que más sube. **Cero violaciones de todo tipo
  en los 12 planes, re-derivadas frescas**: 0 días con >1 dura (`≤1 dura/día`), 0 duras misma
  disciplina a <48h (P1#2 cerrado), 0 duras cross-disciplina el mismo día, 0 largos de bici+carrera
  el mismo día, 0 violaciones de `available_days` (im-justo cae EXACTO en {L,M,X,J,S};
  sprint-novato EXACTO en {M,J,S,D}), 0 REC con HIT. Es el D5 más limpio del bucle.
- **D6 Individualización (10.17→10.25, +0.08)**: nivel mueve volumen (N6 im-ancla 16h vs N3
  sprint 8h); **limitador mueve frecuencia Y zonas** (half-limitador, limitador=natación N4:
  natación recibe la MAYOR frecuencia — 77 sesiones vs 62 carrera vs 59 ciclismo — y el mayor Z4+
  prescrito, 13/8/10); diales persistidos y visibles (oly-diales, ambos en
  `coach_dial_overrides`); datos faltantes detectados y avisados (edge-sin-datos:
  `horas_asumidas`+`nivel_asumido`, default prudente N5). La rotación cierra la brecha LATENTE de
  it15 (el suelo ya no sacrifica siempre a la misma disciplina).
- **D7 Honestidad (8.92→9.17, +0.25)**: **todos los edge degradan CON aviso explícito**
  (`missingExpectedWarnings=0`: los 6 avisos esperados presentes); contenido generado señalado
  (`contenido_generado`). El **sacrificio silencioso de it15 se resuelve** (ahora rota y equilibra,
  no concentra). No sube más por: determinismo solo 1/12 verificado (`im-ancla=true`, resto null —
  deuda vieja, no regresión) y porque el déficit prescrito-vs-entregado de natación no se superficie
  con un aviso de fidelidad de zona específico (`contenido_generado` es genérico).
- **D8 Producto (9.0, =)**: avisos legibles y específicos (buen lenguaje de coach); migraciones
  siguen el patrón. Sin render de navegador (sin credenciales de coach de prueba, igual que
  it12-it15) → D8 por código+BD, sin cambio.

---

## Hallazgos

### P0
Ninguno `[CONFIRMADO]`. Cero apilado intra-día, cero Z5+ en pico de larga distancia, cero REC con
HIT, cero violaciones de `available_days`, cero duras <48h — los 12 planes, verificado fresco.

### P1
**Ninguno.** Los 2 P1 de it15 están cerrados (evidencia arriba) y ninguna de mis derivaciones
frescas ni el check adversarial prescrito-vs-entregado destapa un P1 estructural nuevo.

### P2 (solo estructura)

**[P2 nuevo · D3] Emphasis de intensidad de natación en tri de nivel equilibrado sin limitador.**
En im-ancla (N6/N6/N6, sin limitador declarado) la distribución prescribe MÁS sesiones Z4+ a
natación que a bici/carrera (16/12/10 en build+peak; fracción dura 22%/15%/13%). Para una carrera
de larga distancia dominada por bici/carrera, concentrar la frecuencia de intensidad en natación
es una calibración discutible de la distribución (decisión de EJE 1 en la prescripción, no del
catálogo). Raíz probable: sesgo por disciplina en el reparto de calidad/zone-emphasis. Fix: acotar
la fracción dura de natación (o sesgar la intensidad específica hacia bici/carrera) en larga
distancia cuando no hay limitador de natación.

**[P2 nuevo · medición/D8] El harness no mide fidelidad zona-prescrita vs zona-entregada.** El
déficit sistemático de Z4+ de natación (ver Eje 2) es INVISIBLE para la batería: 12/12 PASS pese a
que natación entrega ~35% de las duras prescritas. Fix: gate que exponga el delta duras
prescritas−entregadas por disciplina (falla o avisa si una disciplina entrega < X% de su intensidad
prescrita) — convierte un agujero de contenido silencioso en una señal medible.

**[P2 · D2, se puede CERRAR] Tapers de 1 semana recortan ~67%** (maratón B: 3.15h vs pico 9.56h =
33%; cut 67%), por encima del "40-60%" que la rúbrica pide para la DESCARGA. Pero eso es doctrina
de TAPER (afilamiento pre-competición, recorte 60-70% correcto), no de deload de medio plan (que se
cumple a ~46%). Recomendación: aclarar en la rúbrica que el criterio 40-60% aplica al deload REC,
no al afilamiento final. No es un defecto del motor.

**[P2 · D4, carried it14/it15] `assign-catalog-workouts.ts` calcula el objetivo sin `isLong`** —
impacto real cero (`objectives` sin códigos BASE). Sin cambios.

**[P2 · D1, carried] sprint-novato/edge-im-8s saltan `base`→`pico` sin `especifico`** — defensible
en ventana comprimida (10 y 8 semanas). Sin cambios.

**[P2 menor · D7] La rotación por agenda de sprint-novato no se superficie con aviso.** Cada semana
una disciplina omite su sesión de calidad por falta de días. La rotación es la decisión CORRECTA
(un novato de sprint a 4 días no debe hacer 9 duras/semana) y equilibrada, por lo que probablemente
no necesita aviso — lo dejo como observación de transparencia, no defecto.

---

## Top fixes para la siguiente iteración

Ordenados por (impacto ÷ esfuerzo):

1. **Gate de fidelidad zona prescrita-vs-entregada** (P2 medición): barato, alto valor — hace
   medible el mayor agujero real (Z4+ de natación) y evita que futuros "12/12 PASS" oculten que la
   intensidad prescrita no llega al atleta.
2. **[EJE 2] Rellenar el catálogo de bloques Z4+ de natación** (o priorizar su generación): es el
   techo real de calidad entrenable en TODOS los planes con natación (ver Eje 2). No afecta el score
   de estructura, pero es lo que más mejora el plan que el atleta vive.
3. **Acotar el emphasis de intensidad de natación en tri equilibrado sin limitador** (P2 D3):
   revisar el sesgo por disciplina en el reparto de calidad para larga distancia.
4. **Aclarar rúbrica: taper (60-70% cut) ≠ deload (40-60% cut)** (cierra un P2 estale de D2 sin
   tocar código).
5. **Cerrar deuda de determinismo**: doble-run del harness como paso aislado (11/12 planes sin
   verificar reproducibilidad, deuda desde it02).
6. **Aviso opcional de rotación por agenda** (P2 D7): `plan_warning` cuando `hardCap` < nº
   disciplinas y se rota el suelo — barato, cierra la transparencia.
7. **Reusar `built.sessions` en `assign-catalog-workouts.ts`** (P2 D4 heredado, impacto cero hoy).

---

## Eje 2 — contenido (observaciones, NO puntúa la estructura)

**Hallazgo dominante — déficit sistemático de Z4+ de natación (catálogo).** Check adversarial
prescrito (zone-distribution) vs entregado (calendario real, `workout_blocks.zone_id`):

| Plan | natación duras prescritas → entregadas | bici (presc=entreg) | carrera (presc=entreg) |
|---|---|---|---|
| im-ancla | 16 → **6** (10 caen a Z3) | 12 = 12 | 10 = 10 |
| half-limitador (limitador=nat) | 15 → **5** | 10 = 10 | 8 = 8 |
| im-justo | 5 → **0** | 5 = 5 | 5 = 5 |
| oly-diales | 7 → **0** | 7 = 7 | 7 = 7 |
| edge-sin-datos | 7 → **0** | 7 = 7 | 7 = 7 |
| edge-im-8s | 3 → **0** | 3 = 3 | 3 = 3 |
| sprint-novato | 3 → **0** | 3 = 3 | 4 = 4 |

- El déficit es **100% natación**: bici y carrera entregan EXACTAMENTE las duras prescritas en
  todos los planes; TODOS los planes sin natación (maratón, 10k, bici-fondo, duatlón) tienen delta
  0. Las coordenadas Z4+ de natación se resuelven a Z3/adyacente porque el catálogo de natación no
  tiene bloques Z4+ para esa coordenada (nivel×objetivo) — avisado vía `contenido_generado`.
- **Es EJE 2 puro y no descuenta estructura**: la estructura EMITE la coordenada correcta y la
  COLOCA en un día real (0 sesiones descartadas: prescrito_total = entregado_total por disciplina).
  Lo que falla es el resolve-or-generate del contenido de natación de alta intensidad. No es una
  regresión (el catálogo de natación no cambió; it15 no lo medía → era invisible).
- Ironía del limitador: en half-limitador la disciplina limitadora (natación) es justo donde la
  intensidad prescrita no se entrega (5/15) — el plan quiere atacar el limitador con Z4+ pero el
  catálogo no lo respalda. Máxima prioridad de contenido.

---

## Deuda de medición

1. **Determinismo solo 1/12** (`im-ancla=true`, resto `null` en gates) — la brecha más vieja del
   bucle. No re-ejecuté el harness (riesgo de invalidar mis queries en vivo). Próxima iteración:
   doble-run aislado.
2. **Fidelidad zona prescrita-vs-entregada no está en los gates** — la medí a mano esta vez (y
   destapó el hallazgo de natación). Debería ser un gate estándar (top-fix #1).
3. **Sin render de navegador** (sin credenciales de coach de prueba) — D8 por código+BD, igual que
   it12-it15.
4. **`workout_blocks.target_duration_seconds` NULL en algunas filas** (heredado de it15) — limita
   verificar el presupuesto por sesión en esas filas.

---

## GOAL v2 (estructura ≥92/100 con 0 P0/P1, en 2 iteraciones consecutivas)

**it16 es una iteración LIMPIA** ✓: estructura **94.4/100** (≥92) con **0 P0 / 0 P1**. Los 2 P1 de
it15 están cerrados con evidencia fresca (rotación del suelo → carrera 3/4 pico; scheduler por
disciplina → 0 duras <48h en los 12 planes), sin regresiones — los dos fixes son compatibles y no
introdujeron ninguna violación de calendario nueva (verificado: 0 en las 6 categorías de D5).

Es la **1ª de las 2 iteraciones limpias consecutivas** que exige el GOAL (it15 tuvo 2 P1 → el
contador arranca ahora en 1). **Si it17 vuelve a salir limpia (≥92, 0 P0/P1), se cumple el GOAL del
eje 1.** El único hallazgo grande de esta iteración (déficit de Z4+ de natación) es de EJE 2
(contenido/catálogo) y NO bloquea el GOAL del eje 1 por diseño del contrato de dos ejes — pero es
la prioridad de producto más alta para que el plan que el atleta ENTRENA iguale al que el motor
PRESCRIBE.
