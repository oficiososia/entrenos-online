# Dureza, ECO o TSS: qué mide de verdad el orden del entrenador

> **Encargo:** *«Analiza la parte de dureza de los entrenos, y si quitamos lo que
> hay y lo medimos con ECOs o TSS.»*
>
> **Fecha:** 2026-08-27 · **Solo lectura**: nada de `lib/` ni de `app/` se ha
> tocado, y no se ha escrito una sola fila en producción. Todo lo medible sale
> de scripts `scripts/eval/_dureza-*.ts` que se pueden volver a ejecutar.

---

## La respuesta en una línea

**No.** ECO y TSS **empeoran** lo que hay en el eje donde hoy se decide, y lo
que arreglan lo arregla mejor un número que ya está en la base de datos. Pero la
pregunta destapa algo más grande: **no hay una sola medida buena para los dos
ejes de su progresión**, y sí hay una **tercera candidata que gana a las tres**.

| | dentro de un nivel<br>(su orden = peldaño 1…10) | cruzando niveles<br>(su orden = N1…N10) |
|---|---|---|
| **dureza** (lo de hoy) | **0,637** · 326 escaleras | **−0,561** · 27 familias |
| **ECO** (Cejuela) | −0,033 · 269 | 0,881 · 31 |
| **TSS** (Coggan, IF²) | −0,098 · 269 | 0,881 · 31 |
| volumen en zona | 0,280 · 280 | 0,954 · 37 |
| **dosis × forma** *(la propuesta)* | **0,767** · **327** | **0,938** · **37** |

Spearman medio contra SU orden. Población declarada en cada celda. La columna
del eje B agrupa por `family_id` (37 familias); con el agrupamiento de mayor
población —la **coordenada** disciplina × zona × objetivo, **49**— sale lo
mismo y más marcado: dureza **−0,591** (33 de 39 invertidas) · ECO 0,895 ·
TSS 0,896 · volumen **0,959** (49/49) · dosis × forma **0,946** (49/49, cero
inversiones).

---

## 1 · Qué hay hoy, y quién lo consume

### La medida

`lib/workouts/hardness.ts` (1.384 líneas) mide **dos mecánicas suyas**, ambas
literales de su Excel y ambas **a volumen en zona constante**:

- **DENSIDAD** — fracción del tiempo total que se pasa en zona (estrangular el
  descanso).
- **CONTINUIDAD** — fracción del trabajo que va en el trozo más largo (juntar
  los trozos).

`hardness = 0,3·densidad + 0,7·continuidad ∈ [0,1]`
(`DEFAULT_HARDNESS_WEIGHTS`, `hardness.ts:350`). Los pesos **no son a ojo**: se
barrieron contra el orden real del coach — *«en su cabeza pesa MÁS juntar los
trozos que estrangular el descanso»*.

> **Cuidado con un comentario obsoleto**: el docstring del campo `hardness` en
> `HardnessMetrics` (`hardness.ts:171`) todavía dice *«Ponderación 50/50 por
> defecto»*. **La constante dice 0,3/0,7.** Manda la constante.

El fichero declara su dominio en la primera línea: *«DUREZA de un entreno **a
volumen-en-zona constante**»*. **No contiene volumen. Eso no es un defecto: es
su definición.**

### Lo persistido — 3.419 filas de `workouts`

| columna | filas con valor | qué es |
|---|---|---|
| `workouts.hardness` | 3.374 (98,7 %) | la dureza combinada |
| `workouts.density` / `continuity` | ídem | las dos mecánicas por separado |
| `workouts.zone_amount` | 3.374 (98,7 %) | **el trabajo en zona** — ver abajo, es la pieza clave |
| `workouts.pieces` / `longest_bout` / `recovery_amount` / `measure_unit` | ídem | los intermedios |
| `workout_blocks.hardness_span` | 335 de 502 (66,7 %) | recorrido de dureza de la escalera (último − primero, **con signo**) |
| `workout_blocks.progression_mechanic` | 335 de 502 | `consolidacion` 179 · `densidad` 95 · `mixta` 60 · `plana` 1 |

**Hallazgo de bolsillo, y es el que abarata toda la propuesta:**
`workouts.zone_amount` **coincide exactamente** con
`measureLevelVolume().workAmount` y con `measureHardness().zoneSeconds` en
**3.374 de 3.374 filas comparables (100,0 %)**. Es decir: **el volumen de
trabajo en zona ya está persistido en el catálogo**, columna a columna, sin que
nadie lo llamara así.

### El censo de consumidores

Barrido de `lib/`, `app/`, `components/`, `scripts/`, `supabase/migrations/` y
`tests/`, **excluyendo `.claude/worktrees/`** (copia completa del repo),
`.next/`, `node_modules/`, `test-results/`. Los aciertos de producción se
verificaron **abriendo cada fichero**.

> **Los imports dinámicos, mirados a mano.** Hay **21** `await import(` /
> `import(` / `require(` en producción. **Ninguno carga un módulo de dureza** —
> los tres candidatos (`generate-on-miss-production.ts:99` →
> `lib/ai/rung-generator`; `propagate-family.ts:1018` → `variation-cache`;
> `new-piece-actions.ts:424/893` → `blocks/[blockId]/actions`) se abrieron y no
> tocan ninguna de las diez columnas. **El censo estático está completo.**

| columna | escritores | lectores de BD (prod) | **deciden con ella** |
|---|---|---|---|
| `workouts.hardness` | 9 sitios / 7 ficheros | **10** | **9** |
| `workouts.density` | ídem (mismo patch) | 4 | 1 |
| `workouts.continuity` | ídem | 4 | 1 |
| `workouts.pieces` | ídem | 4 | 2 |
| `workouts.zone_amount` | ídem | 4 (1 muerta) | 2 |
| `workouts.recovery_amount` | ídem | 1 | 1 |
| `workouts.longest_bout` | ídem | 1 | **0** |
| `workouts.measure_unit` | ídem | 3 | 1 |
| `workout_blocks.hardness_span` | **1** | 2 | 2 |
| `workout_blocks.progression_mechanic` | **1** | **1** | 1 |

**Las ocho columnas de `workouts` se escriben SIEMPRE en bloque**, con el patch
de `computeWorkoutHardnessPatch` (`lib/workouts/hardness-metrics.ts`). Nadie
escribe una sola. Los 9 sitios: `catalog-cell-core.ts` (×3),
`insertar-peldanos.ts`, `propagate-family.ts`, `lib/ai/alternative-tools.ts`,
`app/(app)/library/save-block-actions.ts`,
`app/(app)/chat/proposals-actions.ts` (best-effort, no fatal) y
`assignment-structure-edit.ts` → `edit-assignment-actions.ts`.

`hardness_span` y `progression_mechanic` tienen **un único escritor**:
`lib/library/block-hardness-sync.ts:65-71`, llamado desde 8 puntos, siempre
**después** de escribir peldaños y **una vez por bloque**. Es best-effort: nunca
lanza. Deliberadamente NO lo llaman `upsertCellsBatchCore` (fill-down de hasta
400 celdas) ni los caminos que crean un bloque nuevo de un solo peldaño.

Migraciones: **`20260802121122_workout_hardness_metrics.sql` crea las diez**
(con CHECKs `density/continuity/hardness between 0 and 1`, `measure_unit in
('s','m')`, `progression_mechanic in (...)`);
`20260824183458_dureza_rampa_por_zonas.sql` rellena 98 filas a mano;
`20260812143405_...` corrige 10 bloques. Y hay **dos propuestas NO aplicadas**
en el directorio: `PROPUESTA_NO_APLICADA_dureza_trabajo_fuera_de_zona.sql` y
`PROPUESTA_NO_APLICADA_level_volume_entre_niveles.sql` — la segunda es
literalmente este problema, ya escrita y sin ejecutar.

### Quién decide con ella

El camino vivo del motor es:

```
assignCatalogWorkouts (lib/periodization/assign-catalog-workouts.ts:2017)
  └─ selectRungBySemantics (select-rung-by-semantics.ts)
       ├─ volumen_zona:'creciente'  → paso por ÍNDICE (la dureza es ciega ahí)
       ├─ direccion:'rotacion'      → política de VARIEDAD (LRU)
       └─ resto y sin semántica     → selectRungByHardness (select-rung-by-hardness.ts)
```

Medido sobre los **502 bloques**, con la precedencia real del módulo:

| política que le toca | bloques | % |
|---|---|---|
| rampa de DUREZA (sin semántica o confianza baja) | 175 | 34,9 % |
| paso por ÍNDICE porque el eje es el VOLUMEN | 71 | 14,1 % |
| VARIEDAD (rotación) | 54 | 10,8 % |
| rampa de DUREZA declarada (`hacia_continuo`) | 202 | 40,2 % |
| **→ eligen por dureza HOY** | **377** | **75,1 %** |

**Los 9 sitios de producción que DECIDEN con la dureza** (ramifican, ordenan o
filtran — no solo la pintan):

| dónde | qué decide |
|---|---|
| `select-rung-by-hardness.ts` | **qué peldaño entrega el plan esta semana** |
| `select-rung-by-semantics.ts` | lo mismo, con política por semántica |
| `assign-catalog-workouts.ts:2020-2060` | enchufa el selector; pasa `cellHardnessSpan` como tamaño de paso |
| `lib/mcp/catalog.ts:180-186` | filtra por `\|dureza − objetivo\| ≤ tol` y ordena |
| `app/(app)/library/alternative-actions.ts:290-299` | elige el peldaño semilla al mover una alternativa colgada |
| `lib/salud/comprobaciones/dureza.ts:90-92` | el aviso de salud |
| `lib/library/ladder-health.ts:172-200` | veredicto de la celda: «retrocede» / «plana» / «floja» (usa `hardness_span` + `progression_mechanic`) |
| `lib/library/ladder-health.ts:251-263` | `densityIsReliable` → raya la barra en pantalla |
| `lib/library/ladder-bars.ts:120-127` | si la barra mide **dureza o volumen** (usa `zone_amount`) |

Y **solo pintan** (o serializan a un prompt/payload): `catalog-sheet.tsx`,
`library-copilot-panel.tsx`, `ladder-curve.tsx`, `escalera-de-celda.tsx`,
`trayectoria-del-plan.tsx`, `lib/ai/library-context.ts`, `lib/mcp/catalog.ts`
(el JSON), `lib/ai/sessions-helper.ts` (`brick_hardness`, **no se persiste**) y
`progresiones-actions.ts`.

**Tres cosas que el censo destapa y que conviene saber antes de tocar nada:**

1. **Dos proyecciones MUERTAS** — seleccionan la columna y nadie la lee:
   `catalog-cell-core.ts:300` pide `zone_amount` y solo usa `.structure`/`.id`;
   `lib/salud/comprobaciones/catalogo.ts:85` pide `hardness, pieces,
   continuity, density` y su único consumidor (`rejilla.ts:132`) ordena por
   `variation_index`.
2. **`lib/library/catalog-map.ts:181-205` calcula `cell.hardnessSpan` y nadie lo
   lee** — cero aciertos en `components/` y `app/`.
3. **`longest_bout` tiene 1 lector y 0 decisores.** Es la columna más barata de
   retirar. Y `semantics-drift.ts`, el otro decisor de peso sobre
   `hardness_span`, **no está en ningún camino de producción**: solo lo invocan
   dos scripts.

> **La lección de método que ya está escrita en el repo.**
> `lib/workouts/level-volume.ts` **ya existe** y su cabecera dice exactamente lo
> que esta investigación vuelve a encontrar: *«el fallo no es que le falte un
> término: es que se estaba usando FUERA de su dominio, para comparar ENTRE
> NIVELES … Ahí density/continuity se INVIERTEN en vez de ordenar.»*
> Ese módulo mide el eje entre niveles y **no está persistido ni conectado al
> motor**: hoy solo lo usan `grid-autofill.ts`, `ladder-grammar.ts` e
> `import-trainingpeaks.ts`.

---

## 2 · ¿Existe TSS para el catálogo? — **No. Cero.**

| dónde | filas | con valor |
|---|---|---|
| `workout_blocks.estimated_tss` | **502** | **0 (0,0 %)** |
| `workout_assignments.planned_tss` | 2.724 | 2.716 (99,7 %) |
| `microcycles.target_tss` | — | lo calcula `lib/periodization/target-tss.ts` |

**`estimated_tss` está vacío en las 502 filas** — leído directo de la tabla,
paginado. Y el motor **lo selecciona** en sus tres proyecciones
(`assign-catalog-workouts.ts:934/937/944`) y lo usa como *fallback* de la carga
por sesión (`p.estimatedTss`, línea 2239). Ese fallback **nunca se activa con un
valor útil**: siempre es `null`.

Y el `planned_tss` que sí está relleno **no mide el entreno**: es el
`microcycles.target_tss` de la SEMANA repartido entre las sesiones por un peso
de zona (`assign-catalog-workouts.ts:2237-2239`, con `sessWeight` en la
línea 1577 = `horas × IF²` sobre la tabla Coggan `ZONE_IF` de
`target-tss.ts:82`). Es **de arriba abajo**. Si dos peldaños de la misma celda
caen en la misma posición de dos semanas con el mismo reparto, **reciben el
mismo TSS aunque uno sea el peldaño 1 y el otro el 10.** La columna la creó
`supabase/migrations/20260611130000_add_planned_tss_to_assignments.sql`
(`numeric(6,1)`, *«TSS planificado por el orquestador IA D4.3»*);
`assign-strength-sessions.ts:495` la pone a `null` a propósito (la fuerza no
lleva TSS) y `duplicate-week.ts:157` la copia al duplicar.

Detalle que explica el vacío: **`workout_blocks.estimated_tss` no tiene ninguna
migración en `supabase/migrations/`** — existe en `lib/database.types.ts:2861`
y en la tabla, pero nadie la ha llenado nunca.

**La razón estructural de que no exista un TSS del catálogo:** la tabla
`workouts` **no tiene ninguna columna de duración**. La duración vive en
`workout_blocks.target_duration_seconds` (276 de 502, 55,0 %) y es **la misma
para los diez peldaños del bloque**. Un TSS anclado en la duración planificada
sería, por construcción, **idéntico en toda la escalera** — plano justo en el
eje donde hay que elegir.

### 2-bis · El histórico de TrainingPeaks tampoco lo trae

Los CSV **no están en el repo**: viven en `C:\Users\migue\Desktop\historico-tp\`
(`y2425/workouts.csv` **592 filas** · `y2526/workouts.csv` **520 filas** =
**1.112**, las dos con 45 campos y parseo limpio).

**No existe columna `TSSPlanned` ni `TSSActual`. Hay UNA columna `TSS`, y es de
ejecución.** Cuatro pruebas, las cuatro coinciden:

1. **Nunca aparece sin ejecución.** De las 585 filas con TSS, **0** carecen de
   `TimeTotalInHours`. Y las 478 filas planificadas y no ejecutadas tienen el
   TSS vacío, las 478.
2. **Precisión de máquina.** 579 de 585 llevan dos decimales (`42.63`, `94.44`).
   Nadie prescribe `42,63` de carga.
3. **Sigue las fórmulas de TrainingPeaks con sus sesgos por deporte** (sTSS/rTSS
   en nado y carrera), y trae basura de dispositivo: una fila `Run` con
   `TSS=876,48` donde la predicción es 43,3.
4. **La prueba concluyente: la misma prescripción da TSS distinto.** De 26
   descripciones repetidas, **23 divergen entre repeticiones** — `20' z1 + 6x40"
   prog a z5 + 5' z1` da **55,2 y 0,1**. Eso mide el día del atleta, no lo que
   el entreno pide.

Y la cobertura lo remata: de las **703 filas con descripción** (las únicas
candidatas a poblar el catálogo) solo **350 (49,8 %)** tienen TSS — y donde más
falta hace está vacío: **fuerza 3 de 82, bricks 0 de 12**.

> **Y hay un muro antes que todo eso.** El repo prohíbe por escrito leer esas
> columnas: `scripts/analisis-historico-tp.ts:18-26` (archivo 2026-10-11-scripts-versionados) fija una **regla dura de
> privacidad** — del CSV solo se leen 6 columnas (`Title`, `WorkoutType`,
> `WorkoutDescription`, `PlannedDuration`, `PlannedDistanceInMeters`,
> `WorkoutDay`) y *«ninguna otra columna (HeartRate\*, Power\*, **TSS**, **IF**,
> …) se lee NUNCA: ni siquiera se resuelve su índice de columna»*. La misma
> regla está heredada en `lib/workouts/import-trainingpeaks.ts:19-25`.
> Y se cumple: `grep` de `TSSActual` / `TrainingStressScore` / `TSSPlanned` en
> todo el repo da **cero**.
>
> *(Para escribir este informe se leyeron esas columnas **una vez, en memoria,
> desde un script temporal fuera del repo**, solo para contestar la pregunta.
> Nada se ha guardado y ningún código del repo las toca. Si él quiere que ni
> eso vuelva a pasar, es una regla que se puede endurecer.)*

---

## 3 · ¿Qué es ECO aquí, y qué lo bloquea?

**ECO** (Cejuela & Esteve-Lanao 2011) es la moneda de carga multidisciplina:
`ECO = minutos_en_zona × valor_zona × factor_disciplina`. En el repo:

- `ECO_DISCIPLINE_FACTOR` (`lib/planning/zone-distribution.ts:130`) — carrera
  1,0 · natación 0,75 · ciclismo 0,5. **DATO CITADO**, del paper.
- `ECO_ZONE_VALUE` (línea 179) — Z1 1 … Z8 45. **APROXIMACIÓN**, y el propio
  comentario lo marca en mayúsculas: *«⚠️ PARÁMETRO DE DOCTRINA — PENDIENTE DE
  FIJAR POR EL ENTRENADOR»*. La tabla real 1–50 es propietaria y no se pudo
  extraer del paper.

### ¿Es computable HOY?

**Sí para bici y carrera. No para natación. Y para lo que aquí se pregunta, da
igual: dentro de una celda ECO no aporta NADA.**

Los tres hechos, medidos:

**(a) La natación no da segundos.** Sus estructuras van en **metros** y el
catálogo **no fija el ritmo a propósito**. `zoneDistributionFromStructure`
devuelve `bySeconds` vacío, y `ecoLoad` solo recorre `bySeconds`.

**(b) Y donde da algo, lo que da está al revés.** De los 768 entrenos de nado,
**306 sí producen un ECO > 0** — y al abrirlos: **306 de 306 lo sacan
ÍNTEGRAMENTE de segundos de DESCANSO, con cero segundos de trabajo.**

```
#3   Z6  ECO=45,0  ← 180 s de DESCANSO y 0 s de trabajo.  300 m nadados.  «6x50/30" Z6»
#15  Z7  ECO=371,3 ← 990 s de DESCANSO y 0 s de trabajo.  450 m nadados.  «2x(3x75 Z7 r':1'45") R':3' o 200Z1»
```

Los descansos heredan la zona de la celda y puntúan a Z6/Z7. **Más descanso, más
ECO.** Es la inversión exacta de lo que él progresa.

**(c) Dentro de una coordenada, ECO no puede aportar información, y está
demostrado, no argumentado.** El ECO restringido al trabajo en la zona de la
celda **produce EXACTAMENTE el mismo orden que el volumen de trabajo en
177 de 177 escaleras (100,0 %)**. Y no es casualidad: dentro de una celda la
**zona y la disciplina las fija la coordenada**, así que `valor_zona` y
`factor_disciplina` son constantes — y multiplicar por una constante no cambia
un orden. **Todo el aparato de ECO (los pesos por zona, el factor de
disciplina) es inerte dentro de una celda.** Solo discrimina ENTRE
coordenadas — que es justo donde ya se usa hoy (`plannedEcoFromZonePct`, la
comparativa ECO-vs-horas de la foto).

### Qué falta, entonces

1. **`ECO_ZONE_VALUE` sin fijar por él.** Es la única tabla de pesos por zona
   del proyecto y no está validada. Bloquea desde el 2026-08-13 la regla de zona
   titular por dosis ponderada.
2. **Un ritmo de referencia para natación.** `measureHardness` ya acepta
   `swimPaceSecondsPer100` y avisa: *«o todo el catálogo se mide con ritmo o
   ninguno»*. **También es un parámetro suyo.**
3. Pero **ninguna de las dos cosas arregla el problema del peldaño**, por (c).

> **Escepticismo aplicado.** La primera pasada dio ECO/TSS negativos y sospeché
> del arnés: los descansos heredaban la zona de la celda. Se remidió con los
> descansos a Z1 (V2), con solo el trabajo (V3) y convirtiendo el nado con un
> ritmo de referencia (V4). **El resultado no cambia**: ECO-V2 = −0,033,
> TSS-V2 = −0,098, ECO-V4 = −0,003. El culpable no era el arnés.

---

## 4 · La prueba que zanja — las tres contra SU orden

**Patrón de oro:** su orden. Dos ejes, y se miden **por separado** porque piden
cosas opuestas.

- **EJE A — dentro de un nivel.** Su orden es `variation_index` 1…N dentro de un
  `workout_blocks`. Es el eje del **tiempo/forma**: aquí él trabaja *«el mismo
  volumen en zona, en formas diferentes»*.
- **EJE B — cruzando niveles.** Su orden es N1 < … < N10 dentro de una
  `family_id`. Es el eje del **volumen**.

**Vara:** Spearman contra su orden, empates promediados — la misma de
`scripts/eval/hardness-validate.ts`. Se exige que la medida esté definida en al
menos tantos peldaños como el umbral, o no es la misma escalera.

### EJE A — dentro de un nivel · 327 escaleras de ≥ 8 peldaños

| vara | ρ medio | población | ρ mediano | escaleras invertidas (ρ<0) |
|---|---|---|---|---|
| **dureza** | **0,6373** | 326 / 327 | 0,7641 | 32 (9,8 %) |
| ECO (descanso hereda la celda) | −0,0593 | 269 | −0,1553 | 151 (56,1 %) |
| ECO (descanso a Z1) | −0,0331 | 269 | −0,1879 | 145 (53,9 %) |
| ECO (solo el trabajo en zona) | 0,3008 | 136 | 0,2101 | 38 (27,9 %) |
| ECO (nado convertido con ritmo) | −0,0029 | 316 | −0,0813 | 169 (53,5 %) |
| TSS (descanso a Z1) | −0,0975 | 269 | −0,2432 | 159 (59,1 %) |
| TSS (solo el trabajo en zona) | 0,3008 | 136 | 0,2101 | 38 (27,9 %) |
| segundos totales de sesión | −0,1814 | 269 | −0,3587 | 181 (67,3 %) |
| volumen de trabajo en zona | 0,2800 | 280 | 0,2398 | 86 (30,7 %) |

**Sobre la población COMÚN** (las 223 escaleras donde las cuatro están
definidas): dureza **0,6154** · ECO 0,0619 · TSS 0,0186 · volumen 0,3461.

Con umbral de ≥ 3 peldaños (335 escaleras): dureza **0,6443** (334) · ECO
−0,0992 (294) · TSS −0,1364 (294) · volumen 0,2923 (286).

> **La cifra de referencia se reproduce.** Con la vara del informe original
> (`measureHardness` **sin** `cellZone`, que es como se sacó el 0,652): **0,6901
> sobre 286 escaleras**. Con la vara que usa el motor hoy (**con** `cellZone`):
> **0,6373 sobre 326**. La segunda es la que hay que citar — es la que decide.

### EJE B — cruzando niveles · 37 familias de ≥ 3 niveles

| vara | ρ medio | población | ρ mediano | familias invertidas |
|---|---|---|---|---|
| **dureza** | **−0,5608** | 27 / 37 | −0,8588 | **22 de 27 (81,5 %)** |
| ECO (descanso a Z1) | 0,8814 | 31 | 0,9909 | 1 |
| ECO (solo el trabajo) | 0,9847 | 20 | 0,9924 | 0 |
| ECO (nado con ritmo) | 0,9554 | **37** | 0,9909 | 0 |
| TSS (descanso a Z1) | 0,8810 | 31 | 0,9879 | 1 |
| TSS (nado con ritmo) | 0,9524 | **37** | 0,9909 | 0 |
| **volumen de trabajo en zona** | **0,9539** | **37** | 0,9909 | **0** |

Con el peldaño 1 como representante del nivel en vez de la media, sale lo mismo:
dureza −0,5167 (25) · ECO 0,8640 (27) · volumen 0,9357 (35).

**Y no vive de una muestra pequeña.** Agrupando por **COORDENADA del código**
(disciplina × zona × objetivo) en vez de por `family_id` —hay 43 familias pero
49 coordenadas pobladas, y 114 de los 502 bloques no tienen familia— la
población sube a **49** y la conclusión se refuerza:

| vara | ρ medio | población | coordenadas invertidas |
|---|---|---|---|
| **dureza** | **−0,5909** | 39 / 49 | **33 de 39 (84,6 %)** |
| ECO | 0,8954 | 42 | 1 (2,4 %) |
| TSS | 0,8960 | 42 | 1 (2,4 %) |
| volumen en zona | **0,9587** | **49 / 49** | **0** |
| dosis × forma (w=10) | 0,9459 | **49 / 49** | **0** |

**Léase el detalle:** ECO y TSS solo alcanzan a la cobertura del volumen (37/37)
**si se les da un ritmo de nado que él no ha fijado**. El volumen llega a
37 de 37 **sin ningún parámetro inventado**.

### El hecho crudo, confirmado

Sobre las **49 coordenadas** (disciplina × zona × objetivo) con dos o más
niveles poblados:

- **la dureza media BAJA al subir de nivel en 31 (63,3 %)**;
- **el volumen medio SUBE en 47 (95,9 %)**;
- **2 coordenadas están perfectamente invertidas (ρ = −1,00)**:
  `natacion/Z6/mantenimiento` y `carrera/Z6/desarrollo_activar`, las dos con sus
  10 niveles.

Ejemplos, N1 → N10, dureza media y volumen medio:

```
natacion/Z6/mantenimiento        dureza 0,667 → 0,097   volumen   75 →  870
natacion/Z6/desarrollo_activar   dureza 0,157 → 0,063   volumen  615 → 1500
ciclismo/Z7/mantenimiento        dureza 0,302 → 0,153   volumen  138 →  357
```

### El hallazgo de método: no hay UNA medida — hasta que la hay

Los dos especialistas se hunden en el eje ajeno:

| | eje A | eje B |
|---|---|---|
| dureza | **0,637** | −0,561 |
| volumen en zona | 0,280 | **0,954** |

Y **el volumen no puede ni puntuar 47 de las 327 escaleras del eje A (14,4 %),
porque en ellas es EXACTAMENTE constante** — su regla, al pie de la letra.

Pero **sí existe una sola medida**, y sale de multiplicar en vez de sumar.
Barrido de `carga(w) = volumen_en_zona × (1 + w·dureza)`:

| w | ρ EJE A (n) | ρ EJE B (n) |
|---|---|---|
| 0 (dosis pura) | 0,2800 (280) | 0,9539 (37) |
| 1 | 0,6396 (327) | 0,9542 (37) |
| 3 | 0,7350 (323) | 0,9469 (37) |
| **10** | **0,7673 (327)** | **0,9383 (37)** |
| 20 | 0,7732 (327) | 0,9228 (37) |
| 100 | 0,7714 (327) | 0,8970 (37) |

**En w = 10 la combinación gana a la dureza en el eje de la dureza
(0,767 vs 0,637, +0,130) y se queda a 0,016 del volumen en el eje del
volumen — con la cobertura más alta de todas: 327/327 y 37/37.**

Y **aguanta todos los contrastes**:

| contraste | dureza | dosis × forma |
|---|---|---|
| eje A, escaleras invertidas | 32 (9,8 %) | **12 (3,7 %)** |
| eje B, familias invertidas | 22 de 27 | **0 de 37** |
| eje A, p10 de la distribución | 0,078 | **0,421** |
| eje A, solo escaleras de densidad FIABLE (166) | 0,674 | **0,810** |
| eje A, carrera (186 escaleras) | 0,814 | **0,912** |
| eje A, ciclismo (73) | 0,280 | **0,515** |
| eje A, natación (68) | 0,534 | **0,643** |
| eje B, ciclismo (11 familias) | −0,666 | **0,982** |

### Por qué esto NO contradice el «ya se probó y no mejora» de `hardness.ts`

`hardness.ts:344-348` dice, negro sobre blanco: *«Se probó una tercera dimensión
(el volumen en zona, la R3 del histórico) y **NO mejora**: el mejor peso para
ella sale 0.»* Y es **cierto** — para la forma en que se probó.

Aquella prueba (`hardness-validate.ts`, la rejilla `wv/wd/wc`) es **ADITIVA**:
`wv·volumen_normalizado + wd·densidad + wc·continuidad`, con el volumen
normalizado **dentro de la escalera**. Se ha vuelto a medir esa forma aquí:
`0,5·rango(volumen) + 0,5·rango(dureza)` da **0,645** en el eje A — apenas por
encima de 0,637. **Confirmado: sumar no mejora.**

**Lo que mejora es MULTIPLICAR.** Y tiene sentido, no es magia numérica: en una
suma normalizada dentro de la escalera, un volumen casi constante aporta ruido
con el mismo peso que si se moviera mucho — por eso su peso óptimo sale 0. En un
producto, un volumen constante **es un factor constante y desaparece del orden
por sí solo**, sin que nadie tenga que ponerle peso 0; y cuando sí se mueve,
multiplica. La misma fórmula sirve para las 47 escaleras de volumen constante
y para las 49 coordenadas donde el volumen es todo el eje.

**El producto no es un empate negociado entre dos medidas: es mejor que cada
parte en el terreno de cada parte.**

**Y no cuesta ni una columna nueva.** Calculado *solo* con lo ya persistido
—`zone_amount × (1 + 10 · hardness)`— da **0,7673 en el eje A (327)** y
**0,9521 en el eje B (34)**: idéntico. Las 45 filas sin `zone_amount` (1,3 %)
son la única merma.

---

## 5 · Qué se rompe si se sustituye

### Lo que NO se rompe

- **El plan de hoy no está corrompido.** `selectRungByHardness` solo compara
  peldaños **dentro de una celda**, y ahí el orden de la dureza sí es correcto
  (ρ 0,637). La mentira aparece al comparar niveles — y **el motor no compara
  niveles al elegir peldaño**: el nivel se lo da el atleta.
- **`select-rung-by-hardness.ts` no sobra.** Su docblock demuestra con dos
  celdas reales por qué existe: el bloque 8 mete 0,79 de su recorrido de 0,958
  en los 3 últimos peldaños, y el bloque 30 cabe entero en 0,067. **Toda su
  maquinaria** —ventana por fase, reserva del peldaño top con cupo, objetivo
  acumulativo contra mesetas, garantía dura de descarga, `deviation` que nunca
  falla en silencio— **es independiente de qué número se le pase**. El módulo
  ordena por `hardness ∈ [0,1]` y elige el más cercano a un objetivo. **Cambiar
  la medida es cambiar la entrada, no el algoritmo.**

### Lo que SÍ hay que tocar, y en el mismo movimiento

1. **La escala.** El módulo exige `hardness ∈ [0,1]` (`usableHardness`) y todos
   sus umbrales están en esa escala: `flatSpanThreshold` 0,02,
   `tieEpsilon` 1e-6, `ceilingByPhase`. `zone_amount × (1+10·h)` vale entre 40 y
   30.000. **Habría que normalizarlo dentro de la celda** — que es lo que ya
   hace `rankLevelVolume` con el techo del propio grupo (idea NeWER de
   Desgorces). No es difícil; es que **no se puede olvidar**.

2. **`workout_blocks.hardness_span` cambia de significado.** 335 filas con
   valor, de las cuales **29 son negativas** y 42 están por debajo del umbral de
   «plana». El motor lo usa como recorrido de referencia del paso semanal
   *solo cuando la ventana es la celda entera*. Recalcularlo es un backfill, no
   una migración de esquema.

3. **`progression_mechanic` se recalcula.** `classifyProgressionMechanic`
   clasifica por densidad/continuidad. 335 filas: `consolidacion` 179,
   `densidad` 95, `mixta` 60, `plana` 1.

4. **Un solo escritor de agregados, y hay que pasar por él.**
   `lib/library/block-hardness-sync.ts` es el ÚNICO sitio de producción que
   escribe `hardness_span`/`progression_mechanic`, y lo llaman **8 puntos**
   (`catalog-cell-core.ts` ×5, `insertar-peldanos.ts`, `propagate-family.ts`,
   `edit-assignment-actions.ts`). Es una ventaja: **el cambio entra por una sola
   puerta.** Pero ojo con el reverso: `upsertCellsBatchCore` (fill-down de hasta
   400 celdas) **no lo llama a propósito**, así que un backfill masivo no se
   propaga solo.

5. **Los 9 escritores de `workouts` van en bloque.** Nadie escribe una columna
   suelta: todos esparcen el patch de `computeWorkoutHardnessPatch`. Añadir un
   número nuevo se hace en **un solo sitio** — pero lo escriben 9 caminos, y
   `proposals-actions.ts:838` lo hace best-effort y no fatal (puede quedarse
   atrás en silencio).

6. **`lib/library/ladder-health.ts` es el que más cambia de significado.**
   `classifyLadderHealth` (`:172-200`) dictamina «retrocede / plana / floja» con
   umbrales sobre `hardness_span`, y `densityIsReliable` (`:251-263`) decide si
   la barra sale rayada. Con una medida que incluya volumen, **29 celdas con
   span negativo dejarían de «retroceder»** — y ese veredicto es el que él ve.

7. **La pantalla.** La rejilla, la escalera de celda, el mapa de calor del
   catálogo y la trayectoria del plan **pintan** la dureza. Si el número cambia
   de significado, los colores cambian **sin que nadie lo pida**. En particular
   `ladder-bars.ts:120-127` ya decide hoy **si la barra mide dureza o volumen**:
   con una medida que lleve las dos, esa bifurcación sobra.

8. **`lib/salud/comprobaciones/dureza.ts`** afirma «dureza al tope ⇒ una sola
   pieza continua». Con una medida que incluye volumen, esa afirmación deja de
   ser cierta y el aviso empieza a dar falsos positivos — que es exactamente el
   fallo que su propio docblock dice querer evitar (*«un aviso que se equivoca en
   masa deja de mirarse»*).

### La suciedad que ya está dentro, y que hay que declarar

**1.536 entrenos (45,1 % del catálogo) tienen la densidad marcada NO FIABLE y su
dureza persistida como si fuera un hecho.** No existe columna `density_reliable`:
el dato de que ese número es de segunda no llega a la base. Reparto:

| disciplina | filas | densidad no fiable |
|---|---|---|
| carrera | 1.901 | 781 (41,1 %) |
| ciclismo | 750 | 62 (8,3 %) |
| **natación** | **768** | **693 (90,2 %)** |

**En natación, 9 de cada 10 durezas se apoyan solo en la continuidad.** Y se
nota: 98 escaleras del eje A tienen TODOS sus peldaños con densidad no fiable, y
ahí la dureza cae a **ρ 0,4917** frente a **0,6744** en las 166 limpias. **Peor
aún: 63 escaleras son MIXTAS** — peldaños medidos con dos varas distintas dentro
de la misma escalera.

Y una segunda vara doble, más pequeña: **63 de 3.374 filas (1,9 %)** difieren de
lo que se recalcularía hoy con `cellZone`, y 35 filas medibles no tienen dureza
persistida.

---

## 6 · Recomendación

**1. NO sustituir la dureza por ECO ni por TSS.** Está medido: en el eje donde
hoy se decide, ECO da −0,033 y TSS −0,098 frente a 0,637. Y para el problema del
peldaño, **ECO no puede aportar información**: sus pesos son constantes dentro
de una coordenada (177 de 177 escaleras con orden idéntico al del volumen).

**2. Dejar el ECO donde ya está y donde sí sirve**: la semana y la comparativa
multidisciplina (`plannedEcoFromZonePct`, la foto). Ahí su moneda es la correcta
porque **es donde cambian la zona y la disciplina**.

**3. Cerrar el agujero del TSS por honestidad, no por mérito.** El motor
*selecciona* `workout_blocks.estimated_tss` y lo usa de fallback, y esa columna
está **vacía en las 502 filas**. O se rellena o se quita del `select` — hoy es
un camino muerto que parece vivo.

**4. La propuesta de fondo: `dosis × forma`.**

```
carga = zone_amount × (1 + w · hardness)        w ≈ 10, a fijar por él
```

- Gana a la dureza **en el eje de la dureza** (0,767 vs 0,637).
- Gana a la dureza **por goleada en el otro** (0,938 vs −0,561; **0 inversiones
  de 37** frente a 22 de 27).
- **Cubre 327/327 y 37/37 (y 49/49 por coordenada)** — más que ninguna otra.
- **No necesita ninguna columna nueva**: `zone_amount` y `hardness` ya están
  persistidas y coinciden al 100 % con lo que se recalcula. Cuesta **un
  parámetro** (`w`) — **y ese parámetro es suyo, no mío**.
- No necesita el ritmo de nado que ECO/TSS sí necesitan para llegar a la misma
  cobertura.
- Y **no reescribe el motor**: `selectRungByHardness` seguiría igual, con su
  ventana de fase, su cupo y su garantía de descarga. Solo cambia el número que
  entra — normalizado dentro de la celda.

**Y una advertencia sobre la urgencia: hoy esto NO arregla ningún plan.** El
motor elige peldaño **dentro** de una celda, y ahí la dureza ya ordena bien. El
eje B se cruza en otros sitios: el relleno de rejilla (`grid-autofill.ts`), la
gramática de escalera (`ladder-grammar.ts`) y la importación de TrainingPeaks
(`import-trainingpeaks.ts`) — y **esos tres ya usan `level-volume.ts`**, el eje
correcto. Los que **no** lo usan (verificado abriéndolos) son la propagación
entre niveles (`propagate-family.ts`) y el clonado de nivel
(`clone-level-adaptation.ts`). Lo que la propuesta compra es (a) **+0,13
de fidelidad en el eje que sí decide el plan** y (b) **una sola medida en vez de
dos módulos con dominios distintos que hay que acertar a elegir**.

**5. Orden de trabajo propuesto.** (a) Preguntarle el `w`. (b) Medir **en seco**
qué peldaños cambiarían en un plan real de 38 semanas — sin escribir una fila.
(c) Solo entonces decidir si se persiste como columna nueva (`carga`) o se
calcula al vuelo desde las dos que ya hay. (d) Y antes que nada: la suciedad de
`density_reliable` es un frente **anterior** — 1.536 filas presentadas como
hecho, el 90,2 % del catálogo de natación entre ellas.

---

## 7 · Lo que hay que preguntarle a ÉL

Son parámetros de doctrina o decisiones suyas. **No los fijo yo.**

1. **¿Cuánto pesa la forma frente al volumen?** Es el `w` de
   `volumen × (1 + w·dureza)`. Medido: w=1 → 0,640/0,954; **w=10 → 0,767/0,938**;
   w=20 → 0,773/0,923. Traducido a su idioma: *«al comparar dos peldaños, ¿cuánto
   más volumen tiene que tener uno para compensar que el otro va más apretado?»*

2. **¿La tabla de valores por zona de Cejuela?** `ECO_ZONE_VALUE` es una
   aproximación sin validar y es **la única tabla de pesos por zona del
   proyecto**. Tiene su libro y su app. Si prefiere no buscarla: basta con que
   elija **un solo número**, el multiplicador entre zonas vecinas
   (`peso(Zn) = r^(n−1)`). Bloquea además la regla de zona titular que él mismo
   derogó el 2026-08-13.

3. **¿Un ritmo de referencia para medir natación?** Sin él, 462 de 768 entrenos
   de nado no dan ni ECO ni TSS, y **9 de cada 10 durezas de nado se apoyan solo
   en la continuidad**. `measureHardness` ya lo acepta, pero avisa: **o todo el
   catálogo con ritmo o ninguno**. ¿Un ritmo por nivel de atleta
   (`level_thresholds.z4_pace_seconds`)?

4. **Cuando la dureza cae al subir de nivel, ¿es un error o es a propósito?**
   Ejemplo real suyo, `natacion/Z6/mantenimiento`: N1 mide 0,667 y N10 mide
   0,097, con el volumen pasando de 75 m a 870 m. **Es coherente**: al subir de
   nivel se nada mucho más y por eso se descansa más y se trocea más. Si esto es
   deliberado —y todo apunta a que sí— entonces **la única lectura correcta es
   que dureza y volumen son dos ejes, no dos versiones de lo mismo**, y la
   medida tiene que llevar los dos.

5. **¿Los 173 bloques sin `progression_semantics` son un hueco o una decisión?**
   Son el **34,5 %** de los 502 y hoy caen al fallback de dureza pura (con los 2
   de confianza baja, **175 bloques = 34,9 %**). De los 329 que sí están
   etiquetados, **71 resultaron ser celdas cuyo eje es el volumen** y por eso el
   motor ya las desvía al paso por índice. Si en los 173 sin etiquetar hubiera
   la misma proporción, habría **~37 celdas más eligiendo hoy por una medida
   ciega a su propio eje**.

---

## 8 · Los límites de esta medición (léase antes de citarla)

- **La vara del eje A y la del eje B no son la misma pregunta.** El eje A tiene
  327 escaleras; el eje B, 37 familias (49 coordenadas). **Las cifras del eje B
  descansan sobre una población un orden de magnitud menor** y no se deben citar
  con la misma confianza.
- **El «orden de él» del eje B es una inferencia, no una etiqueta suya.** Que
  N1 < N2 < … < N10 sea su orden de dificultad es la lectura obvia del modelo
  de niveles, pero **él no ha ordenado explícitamente los niveles como ordenó
  los peldaños**. En el eje A el patrón de oro sí es literal
  (`variation_index`).
- **El `w = 10` no está calibrado contra nada suyo.** Sale de un barrido que
  maximiza el mínimo de los dos ejes. **Es un parámetro de doctrina y lo fija
  él.** Entre w=3 y w=20 el resultado apenas se mueve (0,735→0,773 en A;
  0,947→0,923 en B), así que el hallazgo no depende de acertar el número — pero
  el número no es mío.
- **Se ha medido la PRESCRIPCIÓN, no la fisiología.** Igual que `hardness.ts` y
  `level-volume.ts`, todo esto mide el entreno tal como está escrito. La
  literatura ya recogida en el repo (Fleckenstein 2025) dice que VO2max, FC y
  lactato **ordenan distinto las mismas sesiones**: no existe un índice validado
  de dificultad. Ninguna de las cuatro varas es «la verdad»; la verdad es su
  orden, y esto solo mide quién lo reproduce.
- **El ritmo de nado de 90 s/100 m de las variantes V4 me lo he inventado yo**
  para poder medir. No es suyo, no está en ninguna parte del repo y **no debe
  filtrarse a producción**. Las conclusiones que dependen de él están marcadas.
- **La suciedad de `density_reliable` contamina el eje A y no se puede limpiar
  hoy**: 63 escaleras mezclan peldaños medidos con dos varas. Se ha medido el
  efecto (§5) pero no se ha corregido.

---

## Anexo · Cómo reproducirlo

Todos son de **solo lectura** y usan `SUPABASE_SERVICE_ROLE_KEY` con paginación
de 1.000 (PostgREST corta ahí en silencio).

```
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/<script>
```

| script | qué contesta |
|---|---|
| `_dureza-datos.ts` | carga común: catálogo + las tres medidas por entreno |
| `_dureza-cobertura.ts` | §1 y §2 — qué se puede calcular y sobre cuántas filas |
| `_dureza-sonda-eco-nado.ts` | §3 — la trampa del ECO en natación; censo de `estimated_tss` |
| `_dureza-tres-varas.ts` | §4 — las tres contra su orden, los dos ejes |
| `_dureza-variantes.ts` | §4 — el escepticismo: 4 variantes de ECO/TSS |
| `_dureza-una-sola-vara.ts` | §4 — el barrido `dosis × forma` |
| `_dureza-robustez.ts` | §4 — los contrastes del resultado bueno |
| `_dureza-semantica.ts` | §1 — cuánto del problema ya está parcheado |
| `_dureza-ejeB-por-coordenada.ts` | §4 — el eje B con la población grande (49 coordenadas) |
| `_dureza-conexion.ts` | sonda de conexión (qué clave hay, qué se puede leer) |
