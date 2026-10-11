# Veredicto del juez experto — Iteración 17 (rúbrica v2, dos ejes)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla) + auditor de producto.
> **Puntúa la ESTRUCTURA (eje 1)** de los 13 planes de it17. La iteración añade un 13º escenario
> nuevo — **`oly-modo-calidad`** — que ejercita la capa de **MODOS DE BLOQUE** (`block-modes.ts`):
> el coach elige el CARÁCTER de un mesociclo ('calidad') en vez de mover diales crudos. BD dev
> `nlxoxzvtykvjuzbwkubs`. Contexto: `iteracion-17-gates.json` (13/13 PASS),
> `iteracion-16-veredicto.md` (94.4/100, 0 P0/P1, **1ª LIMPIA** de las 2 del GOAL).

## Método aplicado

1. Leí la rúbrica v2 y el protocolo del juez v2 (contrato de dos ejes). Puntúo SOLO estructura; el
   contenido del entreno (catálogo/generación/variedad) es EJE 2 y NO entra en la nota.
2. Leí el código del mecanismo nuevo (`lib/periodization/block-modes.ts` +
   `lib/periodization/zone-emphasis.ts`) para juzgar el escenario del modo contra lo que el motor
   dice que hace, no contra el resumen del gates JSON.
3. Interrogué la BD fresca para los 13 planes: onda de volumen (`microcycle_plan_volume`), estructura
   de mesos/fases (`mesocycles`×`training_phases`×`microcycles`), % de tiempo por zona
   (`microcycle_zone_targets`), reparto de sesiones por zona×disciplina
   (`microcycle_zone_distribution`), avisos (`plan_warnings`), diales (`coach_dial_overrides`) y el
   **calendario REAL** (`workout_assignments` → `workouts` → `workout_blocks.zone_id`).
4. **Foco especial — el escenario del MODO** (`oly-modo-calidad`): comparé sus % de zona semana a
   semana contra `oly-diales` (mismos N5/N5/N5, olímpico 12s 10h, pero con diales crudos) y contra
   `edge-sin-datos` (olímpico N5 neutro, sin diales ni modo) como referencia. Verifiqué (a) que el
   modo elevó la calidad específica de la distancia (Z5+ en corta) de forma coherente y en doctrina,
   y (b) que deload/pico/taper/calendario siguen sanos.
5. **Re-derivé desde cero** (no cité de it16) los checks de calendario que fueron los P1 de it15:
   `≤1 dura/día`, `<48h misma disciplina`, `REC sin HIT`, `available_days` — contra la zona
   ENTREGADA real. Muestreo de gates: los 13 son PASS; verifiqué por SQL crudo ≥4 (calendario ×3 +
   cobertura `null_zone=0` + techo Z5+ largo) y coinciden con mi derivación. **No hay bug de gate.**

---

## El escenario del MODO — `oly-modo-calidad` (foco de it17)

**Qué es**: olímpico 12s · 10h · N5/N5/N5, donde el coach elige el MODO `'calidad'` en lugar de
mover los diales. Según `block-modes.ts`, en banda CORTA la calidad es la banda ALTA (Z5+): el
`qualityBias` pre-multiplica la banda alta por `(1 + 1·DIAL_SCALE) = ×1.2` (más suave que el ×1.28
que producen los diales de `oly-diales`) MANTENIENDO las horas (`hoursMultiplier = 1.0`), sin usar el
balancín `volume_vs_intensity`.

### (a) El modo SÍ elevó Z5+ de forma coherente y EN doctrina `[CONFIRMADO]`

`microcycle_zone_targets`, % de tiempo por banda, olímpico, por fase (los tres planes son la MISMA
distancia/nivel; solo cambia el control del coach):

| Fase | Métrica | neutro (`edge-sin-datos`) | **`oly-modo-calidad`** | `oly-diales` (crudo) |
|---|---|---|---|---|
| base | Z5+ (high) | 1.6% | **2.0%** | 2.8% |
| específico | Z5+ | 6.7% | **7.9%** | 10.6% |
| **pico (IMPACTO)** | **Z5+** | **8.7%** | **10.2%** | **13.5%** |
| pico | base aeróbica (Z1+Z2) | 72.9% | **71.7%** | 64.0% |
| descarga/taper | Z5+ (máx del plan) | 11.0% | **12.9%** | 16.9% |

- **Distance-aware correcto**: como el olímpico es CORTA, la calidad sube en la banda ALTA (Z5+), no
  en la media — es la banda específica de la prueba. El uplift es consistente ~×1.2 (pico 8.7×1.2 =
  10.4 ≈ 10.2; específico 6.7×1.2 = 8.0 ≈ 7.9), exactamente lo que `qualityFactorForZone` predice.
- **En doctrina, sin necesidad de aviso**: el Z5+ de pico queda en **10.2%** (bajo el techo ~11%
  élite Cejuela) y el máximo del plan es **12.9%** en el taper — justo bajo el umbral del aviso.
  Consecuencia verificada en `plan_warnings`: `oly-modo-calidad` **NO tiene `dial_fuera_doctrina`**
  (solo `contenido_generado`), mientras `oly-diales` SÍ lo tiene ("…hasta 16.9%… por encima del techo
  doctrinal ~11%"). El modo legible produce un plan sano por construcción; el dial crudo se pasa y
  hay que avisarlo.
- **Preserva la base aeróbica**: el punto fino. `oly-diales` usa el balancín (sube high, HUNDE low a
  64.0%); `oly-modo-calidad` solo levanta la banda de calidad y deja la base casi intacta (71.7%, ≈
  el neutro 72.9%). Doctrinalmente superior (Cejuela: no sacrificar el sustrato aeróbico para meter
  intensidad).
- **Progresión sana**: Z5+ rampa base 2.0 → específico 7.9 → pico 10.2 (polarización ascendente hacia
  A), pico único por meso, ramp intra-meso ascendente, REC recorta al 46.6% (4.67/10.03 en base).
- **Mantuvo horas**: `budgetRatio` 0.92 (vs `oly-diales` 0.84, que recortó volumen con el dial). Las
  semanas IMPACTO de `oly-modo-calidad` (10.03/11.80/10.61h) van por encima de las de `oly-diales`
  (9.19/10.81/9.73h) — el modo NO tocó el presupuesto, el dial sí. `[CONFIRMADO]`

### (b) Deload / pico / taper / calendario siguen sanos `[CONFIRMADO]`

Estructura: base→específico→pico→descarga (taper 1 semana, correcto para olímpico), un IMPACTO por
meso, REC al ~46.6%. Calendario re-derivado fresco: `oly-modo-calidad` coloca **14 duras** (idéntico
al neutro y a `oly-diales`) con **0 días con ≥2 duras, 0 pares <48h de la misma disciplina, 0 HIT en
semanas REC**. Clave: el modo **profundiza el MIX de zona** (más share Z5+) SIN añadir días duros —
no hay presión nueva sobre el calendario. `coach_dial_overrides` no tiene filas para este plan (el
modo se aplica como `qualityBias` horneado en los targets, no como dial persistido — ver P2 nuevo).

**Veredicto del modo**: la capa de modos legibles del coach produce **estructura sólida**. El efecto
es correcto (calidad específica de la distancia ↑), sano (deload/pico/taper/calendario intactos) y
en doctrina (sin romper el techo, sin necesidad de aviso), y es más prudente que el dial crudo
equivalente. Es la prueba que it17 buscaba.

---

## Score

Escalas v2: D1/15 D2/15 D3/15 D4/12 D5/12 D6/11 D7/10 D8/10 = **100 (estructura)**.

| Escenario | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 | **Total** |
|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 15 | 14 | 15 | 12 | 12 | 11 | 9 | 9 | **97** |
| im-justo | 14 | 14 | 15 | 12 | 12 | 11 | 9 | 9 | **96** |
| half-limitador | 15 | 13 | 15 | 12 | 12 | 11 | 9 | 9 | **96** |
| oly-diales | 14 | 13 | 14 | 12 | 12 | 11 | 9 | 9 | **94** |
| **oly-modo-calidad** | 14 | 14 | 15 | 12 | 12 | 10 | 9 | 9 | **95** |
| sprint-novato | 13 | 14 | 14 | 12 | 12 | 10 | 9 | 9 | **93** |
| maraton | 14 | 13 | 15 | 12 | 12 | 10 | 9 | 9 | **94** |
| diez-k | 15 | 14 | 15 | 12 | 12 | 10 | 9 | 9 | **96** |
| bici-fondo | 14 | 14 | 14 | 12 | 12 | 10 | 9 | 9 | **94** |
| duatlon | 14 | 14 | 15 | 12 | 12 | 10 | 9 | 9 | **95** |
| edge-im-8s | 13 | 13 | 14 | 11 | 12 | 10 | 10 | 9 | **92** |
| edge-sin-datos | 14 | 13 | 14 | 11 | 12 | 9 | 10 | 9 | **92** |
| edge-mantenimiento | 14 | 14 | 14 | 12 | 12 | 10 | 9 | 9 | **94** |
| **Media** | **14.08** | **13.62** | **14.54** | **11.85** | **12.00** | **10.23** | **9.15** | **9.00** | **94.5 / 100** |

### Por qué estos números (deltas vs it16 por dimensión)

El motor no cambió para los 12 planes compartidos (mismos IDs regenerados, mismos 12/12 gates que
re-verifiqué frescos); el 13º (`oly-modo-calidad`) es una adición limpia que puntúa alto (95). El
resultado es **plano-al-alza vs it16 (94.4 → 94.5)**, honesto: no hay inflación, la iteración
CONSOLIDA el nivel de it16 y demuestra el mecanismo nuevo sin romper nada.

- **D1 Macro (14.08, =)**: secuencias de fase correctas por distancia+ventana. **Taper por tier
  re-verificado**: IM/70.3 (A) = descarga 2 semanas; maratón (B) = 1 semana (`3.15h` tras pico
  `9.56h`); 10k (C) = train-through SIN taper, avisado (`sin_taper_train_through`); `edge-im-8s` =
  comprimido base→pico, avisado (`ventana_insuficiente`); `im-justo` = 16s para IM, avisado
  (`ventana_insuficiente`); `edge-mantenimiento` = 3 mesos `mantenimiento` sin pico, avisado
  (`sin_evento`). **Sobrecarga progresiva entre mesos de la misma fase CONFIRMADA** (im-ancla base
  IMPACTO 15.24→16.85h, específico 17.93→19.00h — 19.00 = maxHours exacto; half-limitador base
  12.38→13.70, específico 14.58→16.11). El modo no altera la macro. Carried P2: sprint-novato/edge-im-8s
  saltan `base`→`pico` (defensible en ventana comprimida).
- **D2 Onda (13.58→13.62, +0.04)**: rampa intra-meso ascendente + descarga real. **Semanas REC
  recortan al ~46.6% del pico del meso** en TODOS los planes (im-ancla base 15.24→7.10 = 46.6%;
  específico 19.00→9.25 = 48.7%) — dentro del 40-60%. Pico único por meso. `oly-modo-calidad` sube a
  14 (budget 0.92, mantiene horas por diseño del modo). `edge-mantenimiento` deliberadamente PLANO (3
  mesos idénticos 3.93/4.80/5.67/2.64h, factor inter-meso 1.0) — "mantener mantiene". Carried P2: el
  pico de volumen GLOBAL cae en `específico`, no en `pico` (elección consistente del motor: máxima
  carga 6 semanas fuera, luego afila a intensidad con algo menos de volumen — defensible para larga).
- **D3 Zonas (14.50→14.54, +0.04)**: **techo Z5+ perfecto en larga** — el `pico` de im-ancla,
  im-justo, half-limitador, maratón y edge-im-8s tiene **0.0% de Z5+** (banda `high` vacía; la
  polarización va a la MEDIA Z3/Z4 = 41.4%, ritmo de competición). bici-fondo (banda 'all') 9.9% bajo
  techo. **0 semanas REC con HIT** (real). **El modo eleva D3**: `oly-modo-calidad` sube a 15 por su
  calidad distance-aware EN doctrina (mejor que `oly-diales`=14, que se pasa a 16.9% y se avisa).
  Carried P2: emphasis de intensidad de natación en tri equilibrado sin limitador (im-ancla:
  natación 16 duras prescritas vs ciclismo 12 vs carrera 10; fracción dura 22%/15%/13%).
- **D4 Coordenadas (11.83→11.85, ≈)**: cada sesión con su coordenada; **cobertura 100%**
  (`null_zone=0`, `generated_only=0`, `unresolved=0` en los 13 planes → ninguna sesión, ni generada,
  escapa a una zona real). Prescrito = entregado en bici y carrera (im-ancla ciclismo 12=12, carrera
  10=10). El déficit de Z4+ de natación (ver Eje 2) NO descuenta D4 por contrato explícito de la
  rúbrica. Carried P2: `assign-catalog-workouts.ts` calcula objetivo sin `isLong` (impacto real cero).
- **D5 Calendario (12.00, =)**: la dimensión más limpia, **re-derivada fresca desde
  `workout_assignments`**: **0 días con >1 dura**, **0 duras de la misma disciplina a <48h**
  (LAG sobre fecha por plan×disciplina; el P1 de it15 sigue cerrado), **0 duras cross-disciplina el
  mismo día**, **0 REC con HIT**, **0 violaciones de `available_days`** (im-justo cae EXACTO en
  {L,M,X,J,S}; sprint-novato EXACTO en {M,J,S,D}; im-ancla usa los 7). `realCalMaxPerDay ≤ 2` (una
  dura + una suave máximo). El modo no introdujo ninguna violación.
- **D6 Individualización (10.25→10.23, ≈)**: nivel mueve volumen (N6 im-ancla 16h vs N3 sprint 8h);
  **limitador mueve frecuencia Y zonas** (half-limitador, limitador=natación N4: natación recibe la
  MAYOR frecuencia 77 vs 62 carrera vs 59 ciclismo, el mayor Z4+ prescrito 15/8/10 y el mayor Z2
  31/28/23 — sube volumen y base aeróbica de la disciplina débil); **duatlón = 2 disciplinas reales
  sin natación fantasma** (solo ciclismo 51 + carrera 39 sesiones, verificado); diales persistidos y
  visibles (oly-diales en `coach_dial_overrides`); datos faltantes detectados y avisados
  (edge-sin-datos). El MODO es un eje de individualización nuevo que produjo estructura correcta,
  pero no aporta punto extra en un plan N5-simétrico sin nivel/limitador que diferenciar (D6=10,
  igual que el resto de planes de nivel plano). Ligera baja de media por añadir un plan D6=10.
- **D7 Honestidad (9.17→9.15, ≈)**: **todos los edge degradan CON aviso explícito**
  (`missingExpectedWarnings=0`: los avisos esperados presentes en los 5 edge/dial). El modo es honesto
  POR CONSTRUCCIÓN: produce un plan en doctrina que NO necesita caveat (no se pasa y luego se disculpa,
  como sí hace el dial). Contenido generado señalado (`contenido_generado`). No sube por: determinismo
  solo 1/13 verificado (`im-ancla=true`, resto `null` — deuda vieja desde it02, no regresión).
- **D8 Producto (9.00, =)**: avisos legibles y específicos (buen lenguaje de coach). Sin render de
  navegador (sin credenciales de coach de prueba, igual que it12-it16) → D8 por código+BD. El modo
  aplicó estructura correcta pero aún no se persiste/superficie como artefacto de primera clase (P2
  nuevo abajo).

---

## Hallazgos

### P0
**Ninguno** `[CONFIRMADO]`. Cero Z5+ en pico de larga distancia (banda high vacía en 5 planes), cero
apilado intra-día, cero REC con HIT, cero violaciones de `available_days`, cero duras <48h de la misma
disciplina — los 13 planes, re-derivado fresco. El modo no introdujo ningún P0.

### P1
**Ninguno.** Ni el escenario del MODO ni ninguna de mis derivaciones frescas destapan un P1
estructural. Verifiqué explícitamente que `oly-modo-calidad` NO rompe nada: mantiene deload (REC
46.6%), pico único, taper (1 sem olímpico), calendario limpio (14 duras, 0 violaciones) y techo
doctrinal (Z5+ pico 10.2%, máx 12.9% < 13%, sin `dial_fuera_doctrina`). Los 2 P1 de it15 (rotación
del suelo, duras <48h) siguen cerrados.

### P2 (solo estructura)

**[P2 NUEVO · D6/D8] El MODO de bloque se aplica correctamente pero no se persiste ni se superficia
como artefacto de primera clase.** `oly-modo-calidad` no tiene fila en `coach_dial_overrides` ni
columna de modo consultable: el efecto vive horneado en `microcycle_zone_targets` (vía `qualityBias`).
Un coach que audite la BD ve el Z5+ elevado pero no el "por qué" (a diferencia de los diales, que SÍ
son visibles y trazables). Es exactamente el gap que `block-modes.ts` declara como futuro increment
("La persistencia por mesociclo y la UI son otro increment"). No es defecto de estructura del plan
(la estructura ES correcta), es trazabilidad/producto. Fix: persistir el modo elegido por mesociclo
(+ exponerlo en la foto/rationale) como se hace con los diales.

**[P2 carried · D3] Emphasis de intensidad de natación en tri equilibrado sin limitador.** Persiste
desde it16: im-ancla (N6/N6/N6, sin limitador) prescribe MÁS duras a natación que a bici/carrera
(16/12/10; fracción dura 22%/15%/13%). Calibración discutible de la distribución para una prueba de
larga dominada por bici/carrera. Fix: acotar la fracción dura de natación (o sesgar la intensidad
específica hacia bici/carrera) en larga distancia sin limitador de natación.

**[P2 carried · medición/D8] El harness no mide fidelidad zona-prescrita vs zona-entregada.** El
déficit sistemático de Z4+ de natación (Eje 2, abajo) sigue INVISIBLE para la batería: 13/13 PASS pese
a que natación entrega ~0-40% de sus duras prescritas. `oly-modo-calidad` es el caso más nítido:
prescribe 7 duras de natación, entrega **0**. Fix: gate que exponga el delta duras prescritas−entregadas
por disciplina.

**[P2 carried · D2, se puede CERRAR] Tapers de 1 semana recortan ~67%** (maratón B: 3.15h vs pico
9.56h = cut 67%), por encima del "40-60%" de la rúbrica para la DESCARGA. Pero eso es doctrina de
TAPER (afilamiento, recorte 60-70% correcto), no de deload de medio plan (que se cumple a ~46.6%).
Recomendación: aclarar en la rúbrica que el 40-60% aplica al deload REC, no al afilamiento final. No
es defecto del motor.

**[P2 carried · D4] `assign-catalog-workouts.ts` calcula el objetivo sin `isLong`** — impacto real
cero (`objectives` sin códigos BASE). Sin cambios.

**[P2 carried · D1] sprint-novato/edge-im-8s saltan `base`→`pico` sin `especifico`** — defensible en
ventana comprimida (10 y 8 semanas). Sin cambios.

---

## Top fixes para la siguiente iteración

Ordenados por (impacto ÷ esfuerzo). Nota: el GOAL del eje 1 queda cerrado con it17 (ver abajo); estos
fixes son de PULIDO (P2) y de EJE 2 (contenido), ya no bloquean nada.

1. **Persistir + superficiar el MODO de bloque por mesociclo** (P2 nuevo D6/D8): cierra el único P2
   nuevo de it17 y convierte la capa de modos en un control trazable como los diales. Habilita la UI.
2. **Gate de fidelidad zona prescrita-vs-entregada** (P2 medición): barato, alto valor — hace medible
   el mayor agujero real (Z4+ de natación, 0/7 en oly-modo-calidad) y evita que "13/13 PASS" oculte
   que la intensidad prescrita no llega al atleta.
3. **[EJE 2] Rellenar el catálogo de bloques Z4+ de natación** (o priorizar su generación): es el techo
   real de calidad entrenable en TODOS los planes con natación. No afecta el score de estructura.
4. **Acotar el emphasis de intensidad de natación en tri equilibrado sin limitador** (P2 D3).
5. **Aclarar rúbrica: taper (60-70% cut) ≠ deload (40-60% cut)** (cierra un P2 estale de D2 sin tocar
   código).
6. **Cerrar deuda de determinismo**: doble-run del harness como paso aislado (12/13 planes sin verificar
   reproducibilidad, deuda desde it02).

---

## Eje 2 — contenido (observaciones, NO puntúa la estructura)

**Hallazgo dominante — déficit sistemático de Z4+ de natación (catálogo), persistente.** Check
prescrito (`microcycle_zone_distribution`) vs entregado (calendario real, `workout_blocks.zone_id`):

| Plan | natación duras: prescritas → entregadas | bici (presc=entreg) | carrera (presc=entreg) |
|---|---|---|---|
| im-ancla | 16 → **6** | 12 = 12 | 10 = 10 |
| half-limitador (limitador=nat) | 15 → **5** | 10 = 10 | 8 = 8 |
| **oly-modo-calidad** | 7 → **0** | 7 = 7 | 7 = 7 |

- El déficit es **100% natación**: bici y carrera entregan EXACTAMENTE las duras prescritas en todos
  los planes; TODOS los planes sin natación (maratón, 10k, bici-fondo, duatlón) tienen delta 0. Las
  coordenadas Z4+ de natación se resuelven a Z3/adyacente porque el catálogo de natación no tiene
  bloques Z4+ para esa coordenada — avisado vía `contenido_generado`. No es regresión (el catálogo no
  cambió desde it16).
- **Ironía del MODO**: `oly-modo-calidad` es el caso más nítido — el modo PRESCRIBIÓ correctamente más
  Z5+ (estructura ✓, verificado en targets) y la distribución colocó 7 duras de natación, pero el
  catálogo entrega **0/7**. En cambio bici y carrera SÍ entregan sus 7 duras al Z5+ elevado: **el
  efecto del modo es real y ENTREGADO en 2 de 3 disciplinas**. Lo que falla en natación es puro Eje 2
  (resolve-or-generate de contenido de alta intensidad), no la capa de modos ni la estructura.
- Por el contrato de dos ejes esto **NO descuenta estructura**: el eje 1 emite la coordenada correcta
  y la coloca en un día real; es el contenido de natación de alta intensidad el que falta. Máxima
  prioridad de PRODUCTO, cero impacto en el score de periodización.

---

## Deuda de medición

1. **Determinismo solo 1/13** (`im-ancla=true`, resto `null` en gates) — la brecha más vieja del bucle.
   No re-ejecuté el harness (riesgo de invalidar mis queries en vivo). Próxima: doble-run aislado.
2. **Fidelidad zona prescrita-vs-entregada no está en los gates** — la medí a mano (top-fix #2).
3. **Persistencia del MODO no consultable** — el modo elegido no se guarda como artefacto; solo pude
   verificar su EFECTO (targets) y contrastar contra el código, no leer "modo='calidad'" en la BD.
4. **Sin render de navegador** (sin credenciales de coach de prueba) — D8 por código+BD, igual que
   it12-it16.

---

## GOAL v2 (estructura ≥92/100 con 0 P0/P1, en 2 iteraciones consecutivas) — **CERRADO** ✅

**it17 es una iteración LIMPIA** ✓: estructura **94.5/100** (≥92) con **0 P0 / 0 P1**. Todos los checks
de it16 siguen verdes re-derivados frescos (calendario 0 violaciones en 6 categorías, techo Z5+ largo
0.0%, cobertura 100%), sin regresiones. El escenario nuevo del MODO se maneja limpio (95/100) y prueba
que la capa de modos legibles del coach produce estructura sólida, en doctrina y sin romper nada.

Es la **2ª iteración LIMPIA CONSECUTIVA** tras it16 (94.4, 0 P0/P1). Con dos limpias seguidas
(**it16 → it17**), **se cumple el GOAL del eje 1**: estructura ≥92 con 0 P0/P1 en 2 iteraciones
consecutivas. La periodización (ESTRUCTURA) del motor alcanza su objetivo de calidad.

El único hallazgo grande de la iteración (déficit de Z4+ de natación, con `oly-modo-calidad` como caso
más nítido: 0/7 duras de natación entregadas) es de **EJE 2** (contenido/catálogo) y NO bloquea el GOAL
del eje 1 por diseño del contrato de dos ejes — pero es la prioridad de producto más alta para que el
plan que el atleta ENTRENA iguale al que el motor PRESCRIBE. El backlog restante es todo P2 (pulido) y
Eje 2 (contenido); el eje 1 puede considerarse maduro y el foco del bucle debería girar al Eje 2.
