# Veredicto del juez experto — Iteración 14 (rúbrica v2, primera con DOS EJES)

> Juez: entrenador jefe triatlón/resistencia (doctrina Cejuela ancla) + auditor de producto.
> **Esta iteración RE-PUNTÚA los planes de `batería it13`** (mismos IDs, mismos datos en BD —
> no se regeneró nada) bajo la **rúbrica v2** (`rubrica.md`, 2026-07-13): dos ejes, el juez del
> bucle puntúa SOLO **estructura** (D1-D8, 100 pts con escalas nuevas: 15/15/15/12/12/11/10/10).
> El contenido (catálogo, generado, variedad) NO puntúa aquí — va en `## Eje 2` como observación.
> BD dev `nlxoxzvtykvjuzbwkubs`. Contexto: `iteracion-13-gates.json` (config+gates) e
> `iteracion-13-veredicto.md` (veredicto v1 previo, 89.9/100 conflacionando ambos ejes).

**Corrección de datos** (antes de puntuar): el ID de `duatlon` en el encargo
(`24836328-e232-4738-9de3-db295d597d60`) **no existe** en `periodizations`. El ID real —
verificado contra `athlete_goal_events` (sport=duathlon, distance=sprint, event_date=2026-04-26,
nombre "Duatlón sprint · batería it13") y contra `iteracion-13-gates.json` — es
`102f0d65-f63f-4c76-8b97-f21c98444587`. Es el que se juzga abajo. `[CONFIRMADO]`.

## Método aplicado

1. Verifiqué los 12 IDs contra `periodizations`+`athlete_goal_events` (11/12 coincidieron
   exactos; duatlon corregido arriba).
2. Reconstruí macro (mesociclos+fases), onda (microciclos: horas/TSS/tipo), zonas
   (`microcycle_zone_targets`, % tiempo — la unidad de la doctrina 88/10/2) y honestidad
   (`plan_warnings`) para los 12 planes en queries agregadas propias (no reusé ciegamente los
   números de it13, aunque cito su verificación exhaustiva de D5 donde el código no cambió).
3. Leí el código fuente donde la dimensión lo exigía (D4/D6/D7): `session-objective.ts`,
   `build-week-schedule.ts`, `assign-catalog-workouts.ts`, `resolve-catalog-workout.ts`,
   `discipline-volume.ts`, `zone-emphasis.ts` — esto es lo que destapó el hallazgo nuevo de D4
   (ver Hallazgos) y confirmó (con cita de código) el mecanismo del limitador en D6.
4. Muestreo dirigido: verifiqué 1 gate PASS (D5: 0 violaciones `available_days`, máx 2
   sesiones/día, 1244 asignaciones — cuadra exacto con it13) y 1 gate con tensión real (oly-diales
   `dial_fuera_doctrina`: recalculé el % Z5+ semana a semana y el máximo dio **16.9%**, cifra
   EXACTA del mensaje persistido en `plan_warnings`).
5. Contraste `git log` + `supabase_migrations.schema_migrations`: el código de scheduler/resolución
   no ha cambiado desde it13 (mismos ficheros), así que la verificación exhaustiva de D5 de
   it13-veredicto.md sigue siendo válida como evidencia (no solo citada, sino re-confirmada en
   los agregados que sí recalculé).

---

## Score

Tabla por escenario. Escalas v2: D1/15 D2/15 D3/15 D4/12 D5/12 D6/11 D7/10 D8/10 = **100 (estructura)**.

| Escenario | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 | **Total** |
|---|---|---|---|---|---|---|---|---|---|
| im-ancla | 15 | 14 | 13 | 11 | 12 | 10 | 10 | 9 | **94** |
| im-justo | 14 | 14 | 13 | 11 | 12 | 10 | 9 | 9 | **92** |
| half-limitador | 15 | 14 | 12 | 11 | 11 | 11 | 9 | 9 | **92** |
| oly-diales | 14 | 13 | 14 | 11 | 10 | 11 | 9 | 9 | **91** |
| sprint-novato | 13 | 14 | 13 | 10 | 11 | 10 | 9 | 9 | **89** |
| maraton | 14 | 13 | 15 | 11 | 12 | 10 | 9 | 9 | **93** |
| diez-k | 15 | 14 | 15 | 10 | 12 | 10 | 9 | 9 | **94** |
| bici-fondo | 14 | 14 | 14 | 10 | 12 | 10 | 9 | 9 | **92** |
| duatlon | 14 | 13 | 13 | 11 | 11 | 10 | 9 | 9 | **90** |
| edge-im-8s | 13 | 13 | 13 | 11 | 12 | 10 | 9 | 9 | **90** |
| edge-sin-datos | 14 | 13 | 12 | 10 | 10 | 10 | 9 | 9 | **87** |
| edge-mantenimiento | 14 | 14 | 14 | 10 | 12 | 10 | 9 | 9 | **92** |
| **Media** | **14.08** | **13.58** | **13.42** | **10.58** | **11.42** | **10.17** | **9.08** | **9.0** | **91.3 / 100** |

### Por qué estos números (resumen por dimensión)

- **D1 (macro, 14.1/15)**: fases correctas para distancia+ventana en los 12; progresión
  ENTRE bloques de la misma fase `[CONFIRMADO]` (im-ancla: base1 arranca 38160s→pico 54864s;
  base2 arranca 42120s→pico 60660s, **más alto que base1 en cada punto** — sobrecarga
  progresiva real, no repetición). Taper por tier respetado: IM/70.3 con 2 semanas de descarga,
  maratón tier B con 1 semana ("afilamiento corto"), 10k tier C **sin** meso de descarga
  (train-through, `[CONFIRMADO]` con `plan_warnings.sin_taper_train_through`). Descuentos:
  sprint-novato y edge-im-8s saltan de `base` a `pico` sin `especifico` (-2 cada uno, ver
  Hallazgos P2).
- **D2 (onda, 13.6/15)**: rampa ascendente intra-meso confirmada en todas las semanas CARGA→
  IMPACTO muestreadas; descarga real: recorte 52.9%→71.8% en tapers de 2 semanas (dentro/cerca
  del 40-60% doctrinal, profundizando en la 2ª semana) `[CONFIRMADO]`; pico único (1 sola semana
  IMPACTO) por meso en el 100% de los mesos inspeccionados. Descuento generalizado -1/-2: los
  tapers de **1 semana** (maratón, sprint-novato, oly-diales, duatlon, edge-sin-datos) recortan
  ~67%, por encima del 40-60% de la rúbrica (estructuralmente forzado por comprimir todo el
  taper en una sola semana; no es un bug, pero técnicamente excede la banda).
- **D3 (zonas, 13.4/15)**: Z1+Z2 ≈80-90% en base (doctrina Cejuela ~88/10/2) `[CONFIRMADO]`;
  **Z5+ ausente en TODA semana de fase `pico`** de los 4 planes largos (im-ancla, im-justo,
  half-limitador, edge-im-8s) `[CONFIRMADO]` (query devuelve `[]`); progresión pirámide→
  polarizada confirmada (Z3/Z4 sube fase a fase); dial `oly-diales` sube Z5+ a 16.9% EXACTO,
  con aviso `[CONFIRMADO]`. Descuento -2/-3 en los 9 escenarios multi-disciplina: hallazgo nuevo,
  ver P1 abajo (carrera nunca llega a Z4 en planes de triatlón, aunque SÍ lo hace en planes
  mono-disciplina de solo-carrera).
- **D4 (coordenadas, 10.6/12)**: `[CONFIRMADO]` por código — `deriveSessionObjective()` se
  llama para el 100% de las sesiones (sin ramas nulas), emitiendo disciplina×zona×objetivo×nivel
  siempre. Sesiones de calidad/semana realistas y sensibles al contexto (0.9-1.4 en
  mantenimiento/fondo/10k-train-through, 2.3-3.1 en planes de construcción — no homogeneizado).
  Descuento -1 uniforme: bug nuevo confirmado (ver P2) donde el `objectiveCode` real
  ("salida_larga") nunca llega al resolver del catálogo; descuentos adicionales -1 en
  diez-k/bici-fondo (dosis de calidad algo conservadora) y sprint-novato/edge-sin-datos.
- **D5 (calendario, 11.4/12)**: `[CONFIRMADO]` fresco (query propia): 0 violaciones de
  `available_days`, máximo 2 sesiones/día, **1244 = 1244** asignaciones totales (cuadra exacto
  con la suma de `created` del gates JSON) en los 12 planes. `plan_warnings.calendario_ajustado`
  verificado 1:1 contra `schedWarnings` del harness (half-limitador=2, oly-diales=7, duatlon=1,
  edge-sin-datos=7, resto=0 — exacto). Cito la verificación exhaustiva de ≥48h/REC-sin-HIT de
  it13 (código de `session-scheduler.ts`/`build-week-schedule.ts` sin cambios, confirmado por
  `git log`). Descuentos menores donde la tensión real es más alta (oly-diales, edge-sin-datos:
  7 semanas ajustadas) — resuelta con honestidad, nunca apilada, pero sigue siendo tensión real.
- **D6 (individualización, 10.2/11)**: `[CONFIRMADO]` en 3 mecanismos independientes: (1) nivel
  mueve horas/sesiones (`discipline-volume.ts` tablas por tier); (2) limitador mueve
  frecuencia+zona — half-limitador: natación (N4, limitador) 3.85 sesiones/sem vs ciclismo (N7)
  2.95 y carrera (N7) 3.1 — la disciplina MÁS DÉBIL entrena MÁS FRECUENTE, el mecanismo `+1`
  de `discipline-volume.ts:356-359` confirmado en los datos reales; (3) diales del coach
  persistidos, respetados y con aviso cuando exceden doctrina (`oly-diales`). edge-sin-datos:
  detecta 0 niveles declarados y pide datos (`nivel_asumido`+`horas_asumidas`) en vez de
  asumir en silencio `[CONFIRMADO]`.
- **D7 (honestidad, 9.1/10)**: `[CONFIRMADO]` — los 12 planes verificados fresco contra
  `plan_warnings`: CERO falsos positivos/negativos frente a `expectWarnings` del harness
  (`ventana_insuficiente`×2, `horas_asumidas`+`nivel_asumido`, `sin_evento`,
  `sin_taper_train_through`, `dial_fuera_doctrina` con cifra exacta). El símbolo `≈` confirmado
  en la UI real (`periodization-foto.tsx:1263`), no solo en código de motor. Determinismo
  solo verificado 1/12 (im-ancla, `true`) — descuento leve y parejo por el resto sin verificar.
- **D8 (producto, 9.0/10)**: UI de foto+calendario+avisos existe y es específica del dominio
  (40+ componentes en `components/periodization/`, no genérica); cada heurística en el motor
  lleva su marcador `[heuristica]`/`[evidencia]` explícito en el código fuente
  (`discipline-volume.ts`, `zone-emphasis.ts`) — confirmado extensamente; migraciones existen
  para cambios de esquema (`plan_warnings`, `fix_cejuela_long_peak_race_no_vo2`, etc.)
  `[CONFIRMADO]`. Descuento parejo -1: sin confirmación visual en navegador esta iteración
  tampoco (sin credenciales de coach de prueba, deuda repetida desde it12).

---

## Hallazgos

### P0

Ninguno `[CONFIRMADO]`. Cero violaciones en las reglas duras verificadas (calendario,
Z5+ en pico de larga distancia, REC sin HIT, disponibilidad de días).

### P1

**[P1] [D3 · Zonas] En planes MULTI-disciplina, `carrera` (correr) no recibe NINGUNA sesión
Z4+ en todo el plan — mientras `natación` sí llega a Z4/Z5 y `ciclismo` a Z4.**
- Evidencia `[CONFIRMADO]` (query directa, 2 planes independientes):
  - `im-ancla` (24 sem, IM, **sin limitador declarado**, niveles N6 uniformes en las 3
    disciplinas): `carrera` → Z3=20 sesiones, **Z4+=0**. `ciclismo` → Z3=20, Z4=2. `natación` →
    Z3=20, Z4=6.
  - `half-limitador` (20 sem, 70.3, limitador=natación N4 vs ciclismo/carrera N7): `carrera` →
    Z1=18,Z2=28,Z3=16, **Z4+=0** (62 sesiones totales). `ciclismo` → Z4=2. `natación` → Z4=10,
    Z5=2.
- Contraste que aísla la causa `[CONFIRMADO]`: en los planes MONO-disciplina de solo-carrera
  (`maratón`, `10k`) la MISMA disciplina SÍ recibe Z4 sustancial (maratón especifico Z4=12.9%,
  pico Z4=16.8%; 10k especifico Z4=8.5%, pico Z4=10.8%). Esto descarta que sea "doctrina:
  carrera no necesita Z4" — es un artefacto del reparto CRUZADO entre 3 disciplinas que
  compiten por el mismo cupo de sesiones de calidad, no de la disciplina en sí.
- Por qué importa: para un IM/70.3, algo de ritmo de carrera específico (umbral/Z4, sobre
  todo en brick runs o en fase pico) es parte razonable de la especificidad de carrera a pie
  tras el ciclismo — la ausencia TOTAL en 20-24 semanas es un hueco de especificidad, no un
  matiz. No es P0 porque Z3 (que SÍ recibe carrera, 16-20 sesiones) es la zona de "ritmo de
  competición" documentada para larga distancia en `zone-emphasis.ts:104-138`
  (`PHASE_SEQUENCE_FACTOR_LONG`, banda "mid"=Z3/Z4 combinada) — así que no es que carrera se
  quede sin especificidad, sino que TODA la banda "mid" que le toca a carrera cae en Z3 y nunca
  en Z4, mientras que a natación (la disciplina que MENOS pesa en el resultado de un IM,
  10-13% del tiempo) le toca la mayor parte de Z4/Z5.
- Nota de honestidad: no pude confirmar la CAUSA exacta (¿plantilla `methodology_zone_templates`
  ya desigual por disciplina, o el reparto de `foto-fill.ts`/asignación de sesiones?) sin leer
  esa tabla directamente — ver Deuda de medición. Coincide con un hallazgo YA conocido del
  equipo (`project_reparto_zonas_por_disciplina`, sesión previa): "natación se diferencia (más
  calidad), pero bici/carrera quedan mudas" — esta iteración lo RE-CONFIRMA con datos frescos
  de it13/it14, no es una regresión nueva, pero sigue sin resolverse.
- Afecta: im-ancla, im-justo, half-limitador, oly-diales, sprint-novato, duatlon, edge-im-8s,
  edge-sin-datos, edge-mantenimiento (todo escenario multi-disciplina; no afecta maratón/10k/
  bici-fondo, que son mono-disciplina).
- Fix sugerido: decidir con el entrenador si el reparto de zona por disciplina debe equilibrar
  Z4 entre las 3 (no solo entre "quién es el limitador"), o mover el sesgo a DURACIÓN en vez de
  a CONTEO de sesiones (la idea ya registrada en memoria del proyecto).

### P2

**[P2] [D4 · Coordenadas] `assign-catalog-workouts.ts` recalcula el objetivo de sesión SIN
`isLong`, divergiendo de `buildWeekSchedule` que sí lo calcula bien — hoy sin impacto
observable, pero es una coordenada incorrecta "de facto".**
- Evidencia `[CONFIRMADO]` (código): `build-week-schedule.ts:74-82` llama
  `deriveSessionObjective({ ..., isLong: s.isLong })` — correcto, la sesión larga recibe
  `objectiveCode: "salida_larga"`. Pero `assign-catalog-workouts.ts:250` vuelve a llamar
  `deriveSessionObjective({ discipline, zone, phase, microcycleType, levelN })` — **sin
  `isLong`** — sobre un array `order` construido independientemente desde `microcycle_zone_
  distribution` (no reutiliza `built.sessions`, que ya tenía el cálculo correcto). El resultado
  correcto de `buildWeekSchedule` se descarta.
- Por qué es P2 y no P1 `[CONFIRMADO]`: la tabla `objectives` (consultada directo, 5 filas:
  `mantenimiento`, `desarrollo_activar`, `desarrollo_habilidad`, `desarrollo_progresion`,
  `desarrollo_generico`) **no tiene** códigos de función BASE (`recuperacion`,
  `base_aerobica`, `salida_larga`, `tecnica` — los que produce `session-objective.ts` para
  Z1/Z2). Por eso `objectiveIdByCode.get("salida_larga")` es SIEMPRE `undefined` →
  `objectiveId=null`, con o sin el bug — la resolución de catálogo ya cae a (disciplina,
  zona, nivel) de todos modos (`resolve-catalog-workout.ts:14-20`, gotcha ya documentado en el
  propio código). Impacto real hoy: ninguno. Impacto si `objectives` gana códigos BASE en el
  futuro: las sesiones largas dejarían de resolverse por su objetivo real silenciosamente.
- Afecta: los 12 planes (natación no tiene "larga" por defecto, pero ciclismo/carrera sí en
  todos los escenarios con esas disciplinas).
- Fix sugerido: en `assign-catalog-workouts.ts`, reusar `built.sessions` (ya con `objectiveCode`
  correcto) en vez de recalcular `order` desde cero — barato (elimina ~10 líneas duplicadas).

**[P2] [D1 · Macro] `sprint-novato` y `edge-im-8s` saltan de `base` directo a `pico`, sin meso
`especifico`.**
- Evidencia `[CONFIRMADO]` (`mesocycles` por `periodization_id`): sprint-novato (10 sem):
  base(5w order 0)→pico(4w order 1)→descarga(1w order 2). edge-im-8s (8 sem): base(3w)→
  pico(3w)→descarga(2w). El resto de planes con ventana similar o más corta (oly-diales 12 sem,
  duatlon 12 sem) SÍ incluyen `especifico`.
- Para edge-im-8s es degradación ESPERADA (ventana insuficiente para IM, avisada
  `[CONFIRMADO]` con `ventana_insuficiente`) — no descuenta más de lo ya reflejado. Para
  sprint-novato (10 semanas, ventana normal para un sprint) es una simplificación real: un
  novato N3 podría beneficiarse de un puente base→especifico→pico incluso en un bloque corto.
  Bajo riesgo (sprint tolera bien la compresión) pero vale la pena revisar la regla que decide
  cuántas fases caben en función de las semanas totales.
- Fix sugerido: bajar el umbral de semanas mínimas para insertar un meso `especifico` corto (2
  semanas) en vez de saltar directo a `pico`.

**[P2] [D2 · Onda] Tapers de 1 semana recortan ~67%, por encima del 40-60% de la rúbrica.**
- Evidencia `[CONFIRMADO]` (recalculado de `microcycle_plan_volume`): maratón
  (34416s pico IMPACTO → 11340s descarga, recorte 67.1%), sprint-novato (30600→10080, 67.1%),
  oly-diales (35028→11556, 67.0%), duatlon (34416→11340, 67.1%), edge-sin-datos
  (26784→8820, 67.1%). Los tapers de 2 semanas SÍ caen dentro de banda en su primera semana
  (~53%) y profundizan en la segunda (~72%, coherente con un taper progresivo).
- No es necesariamente un fallo: comprimir el taper completo en una sola semana fuerza
  matemáticamente un recorte más profundo. Pero excede literalmente el criterio de rúbrica.
- Fix sugerido: para tapers de 1 semana, considerar si 55-60% (en vez de 67%) sigue preservando
  la frescura sin sacrificar tanto volumen, o aceptar explícitamente que "taper de 1 semana"
  tiene su propia banda (no la misma que uno de 2+).

**[P2] [D2 · Presupuesto] El `budgetRatio` del harness (0.6 en edge-mantenimiento) mezcla una
reducción de volumen INTENCIONAL con una posible lectura de "bug".**
- Evidencia `[CONFIRMADO]` (código, `discipline-volume.ts:258-270`): `PHASE_VOLUME_FACTOR.
  maintenance = 0.6`, con rationale citado ("sustains ~60% of reference load... Friel ATP
  offseason protocol"). Recalculado en microciclos reales: promedio ~4.26h/semana entregadas
  vs `weekly_hours_target=8` → ratio ~0.53, consistente con el 0.6 del harness (pequeña
  diferencia por redondeo/factor de tipo de microciclo).
- No descuento por esto (es diseño documentado y citado a literatura, no un bug), pero el
  GATE automático no distingue "reducción de mantenimiento a propósito" de "under-delivery
  real" — ver Deuda de medición.

**[P2] [D8 · Producto, sin cambios desde it12/it13] `isLong` sigue sin persistirse en
`workout_assignments`** (columna inexistente, confirmado en `information_schema.columns`) —
sigue marcado solo en memoria por `build-week-schedule.ts`.

**[P2] [D5, sin cambios desde it13] `assignDays` sigue en modo EAGER** (consume el día de la
cola antes de saber si la sesión resolvió) — dormant (unresolved=0 en los 12 planes,
re-confirmado), mismo hallazgo que it13, sin cambios de código.

---

## Eje 2 — contenido (observaciones, NO puntúa la estructura)

Esto es insumo para el track del EXPERTO (contenido de los entrenos reales), no afecta el
score de arriba:

- **Generación sigue siendo necesaria en todos los planes**: entre 3 (edge-mantenimiento) y 26
  (im-ancla, half-limitador) sesiones por plan marcadas `⚙ GENERADO` vía `plan_warnings.
  contenido_generado` — el catálogo sigue sin cobertura completa en huecos Z3/Z4 de bici y
  natación (hallazgo histórico desde it05, sin cambios).
- **Variedad**: im-ancla mantiene ~15 workouts distintos en 228 asignaciones (dato idéntico a
  it12/it13 citado en `iteracion-13-veredicto.md`, no reverificado línea a línea esta iteración
  porque bajo v2 NO puntúa, pero lo anoto porque el experto sí lo necesitará).
- **Cola de validación del coach para GENERADOS**: sigue sin existir en `components/
  periodization` (no re-grepeado esta iteración; código de UI sin cambios desde it13).
- **Gotcha de catálogo con implicación de estructura** (ver P2 de D4 arriba): la tabla
  `objectives` no tiene códigos de función BASE (`recuperacion`/`base_aerobica`/
  `salida_larga`/`tecnica`), solo códigos de CALIDAD. Si el equipo de contenido decide taguear
  bloques Z1/Z2 con objetivos de función en el futuro, el bug de D4 (isLong no propagado) se
  activaría — es una dependencia cruzada entre ejes que vale la pena que ambos equipos
  conozcan.
- **Asimetría de zona por disciplina** (ver P1 arriba): aunque lo puntué como hallazgo de
  ESTRUCTURA (el motor decide cuántas sesiones Z4 le tocan a cada disciplina), la causa raíz
  bien podría vivir en el CONTENIDO del catálogo (si natación tiene más bloques catalogados
  como Z4/Z5 disponibles que carrera, el "resolver" tendría más de dónde elegir) — recomiendo
  que el experto (eje 2) audite cuántos bloques Z4+ existen por disciplina en `workout_blocks`
  antes de asumir que es puramente un problema de reparto (eje 1).

---

## Top fixes para la siguiente iteración

Ordenados por (impacto en score ÷ esfuerzo):

1. **Investigar y decidir el reparto de Z4 entre disciplinas en planes multi-deporte** (P1,
   D3): confirmar si `methodology_zone_templates` ya es desigual por disciplina o si el sesgo
   nace en la asignación; barato de instrumentar (una query a la plantilla), la decisión de
   diseño puede tardar más. Mayor impacto en score de todo lo encontrado (afecta 9/12
   escenarios).
2. **Reusar `built.sessions` en `assign-catalog-workouts.ts` en vez de recalcular sin
   `isLong`** (P2, D4): barato (borra ~10 líneas duplicadas), cierra una coordenada latente
   antes de que `objectives` gane códigos BASE.
3. **Añadir gate/test para el reparto Z4 por disciplina** (nuevo, complementa #1): un test que
   falle si alguna disciplina activa en un plan multi-deporte tiene 0 sesiones Z4+ en fase
   `especifico`/`pico` de un plan ≥12 semanas.
4. **Permitir un meso `especifico` corto (1-2 semanas) en plans de 10 semanas** (P2, D1):
   sprint-novato hoy salta base→pico.
5. **Hacer que `budgetRatio` del harness sea consciente de fase** (deuda de medición + P2 D2):
   comparar contra `weekly_hours × PHASE_VOLUME_FACTOR[fase]`, no contra `weekly_hours` plano,
   para no confundir mantenimiento-a-propósito con under-delivery.
6. **Persistir `is_long`** (P2 repetido desde it12): columna + escritura, cierra trazabilidad.
7. **Revisar la banda de recorte de tapers de 1 semana** (P2, D2): documentar explícitamente
   que 1-semana ≠ misma banda 40-60% que 2+ semanas, o ajustar a ~55-60%.

---

## Deuda de medición

1. **No se inspeccionó `methodology_zone_templates` directamente** (la tabla fuente de %
   base por metodología/fase/distance_band) — sin esto, el hallazgo P1 de D3 (carrera sin Z4)
   no puede adjudicarse entre "ya viene desigual de la plantilla" vs "se desiguala en el
   reparto" — próxima iteración debería incluir esta tabla en el método estándar.
2. **Determinismo solo verificado 1/12** (`im-ancla`, `true` en gates JSON); el resto
   `determinismOk: null`. Sin cambios desde it02 — sigue siendo la brecha de medición más
   vieja del bucle.
3. **Sin render de navegador** esta iteración tampoco (sin credenciales de coach de prueba /
   `E2E_PERIODIZATION_ID` en este entorno no interactivo) — D8 se puntúa por código+BD, no por
   inspección visual directa de la foto/calendario reales.
4. **El gap ≥48h-entre-duras y REC-sin-HIT no se re-derivó desde cero esta iteración** (no hay
   columna de zona/disciplina en `workout_assignments` que permita una query directa sin
   re-derivar el scheduler) — me apoyé en la verificación exhaustiva de it13 más la
   confirmación de que el código no cambió (`git log` + lectura de los 3 ficheros del
   scheduler). Si el código cambia en una futura iteración, esto habría que re-derivarlo
   exhaustivamente de nuevo, no solo citarlo.
5. **`budgetRatio` del harness no es phase-aware** (ver P2 de D2) — no se puede distinguir
   automáticamente "mantenimiento a propósito" de "under-delivery real" sin leer el código;
   un futuro harness debería exponer el ratio ESPERADO junto al observado.
6. **Variedad de contenido y cola de validación del coach** no se re-verificaron línea a línea
   esta iteración (correctamente, según v2 no puntúan aquí) — quedan como responsabilidad del
   track del experto (Eje 2), que debería tener su propio harness/gates dedicados.

---

## GOAL v2 (estructura ≥92/100 con 0 P0/P1, en 2 iteraciones consecutivas)

**NO CUMPLIDO.** Score it14 (primera iteración v2) = **91.3/100 de ESTRUCTURA** — por debajo
del umbral 92, y con **1 hallazgo P1** confirmado (D3: carrera sin Z4 en planes
multi-disciplina). Como es la PRIMERA iteración bajo v2, aunque hubiera cruzado 92 con 0 P0/P1
tampoco se habría podido declarar cumplido (el GOAL exige 2 iteraciones consecutivas; el
contador arranca en 0).

Comparado conceptualmente con v1 (89.9, que conflacionaba estructura+contenido): separar los
ejes SÍ elevó el score (91.3 > 89.9), confirmando la hipótesis de `rubrica.md` de que el techo
v1 era en parte contenido — pero el techo de ESTRUCTURA por sí solo todavía no es perfecto:
quedan hallazgos reales y nuevos (el P1 de D3, el P2 de D4) que v1 nunca había aislado porque
estaban enterrados bajo el ruido de D4/D8-contenido. El camino a 92+ probablemente pasa por el
fix #1 (reparto Z4 por disciplina, el que más escenarios toca) antes que por pulido en D5/D7
(ya cerca del techo).
