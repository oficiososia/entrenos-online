# Fase 2 — Intención por disciplina + la fuerza como disciplina de primera clase

> Diseño. Fases 2a, 2b y 2c implementadas (ver §6); Fases 3-5, no. Sale de dos
> decisiones del usuario (2026-07-22): la fuerza
> pasa a ser disciplina de primera clase, y la intención por disciplina debe **mover el
> reparto**, no ser solo texto. Fundado en
> [`metodologia-destilada.md`](../importacion-historico-coach/metodologia-destilada.md)
> y [`mapa-sistema-vs-doctrina.md`](../../_archivo/specs/importacion-historico-coach/mapa-sistema-vs-doctrina.md).

## 0. Veredicto en tres frases

1. **Sí, el reparto por disciplina se puede mover sin reescribir el motor.** El hook
   reservado `FotoFillOptions.disciplineZoneBias` es la vía correcta, pero **él solo no
   basta**: la palanca que de verdad mueve la Foto es su hermano `disciplineQualityFreq`,
   y hace falta un cambio de firma de ~4 líneas para que ambos sepan de qué mesociclo son.
2. **La fuerza NO entra en la rejilla de zonas.** `gimnasio` (id 4) **ya existe** como
   disciplina; lo que falta no es una fila en `disciplines` sino una capa de intención, una
   sesión en el calendario y un modelo de dosis. Meterla en `microcycle_zone_distribution`
   exigiría zonas de gimnasio, nivel de gimnasio y un trozo del presupuesto de horas: eso
   **sí** sería reescribir el motor.
3. **Para la demo entran dos cosas y media**, ninguna toca el reparto validado
   (P1/P6/P8/P13).

---

## 1. Punto de partida real (verificado en código)

| Pieza | Dónde | Estado |
|---|---|---|
| Modo + limitador + frase por bloque | `mesocycles.coach_block_mode` / `coach_limiter_discipline` / `coach_block_objective` | ✅ persiste (G7 F1, `99cbabf`) |
| Paso `/objetivos` | `objetivos/page.tsx` + `block-objective-editor.tsx` | ✅ funciona |
| Guardado + recompute + re-render | `mesocycle-mode-actions.ts:saveMesocycleBlockMode` (L234) | ✅ funciona |
| Fila **GYM Nº ses** en la Foto | `periodization-foto.tsx` (~L1253) | ✅ **ya se pinta** |
| Siembra de sesiones de gym | `seed-plan-volume-core.ts` (~L500) → `strengthSessionsForPhase` | ✅ **ya siembra** si `athletes.includes_gym` |
| Gym en el **calendario** | `assign-catalog-workouts.ts:236` lee **solo** `microcycle_zone_distribution` | ❌ **no llega nunca** |
| Sesgo por disciplina | `foto-fill.ts disciplineZoneBiasFactor` + `disciplineQualityFreqFactor` | ✅ existe, cableado con los defaults de doctrina |
| Hook de intención del coach | `FotoFillOptions.disciplineZoneBias` / `.disciplineQualityFreq` | ✅ **cableado (Fase 2c)**: `fillFotoGridCore` paso 5b los compone desde `mesocycle_discipline_intent` vía `discipline-intent-bias.ts` |
| % de zona por disciplina | `microcycle_zone_targets` PK `(microcycle_id, zone_code)` | ❌ **no distingue disciplina, y no debe empezar** |

---

## 2. El obstáculo central, resuelto

### 2.1 Qué puede y qué no puede el hook

`computeZoneDistribution` reparte, por disciplina y semana, `totalSessions` en dos bolsas:
- `nQuality = qualitySessionCount(...)` → **cuántas** sesiones son de calidad. Decide el eje
  LOW ↔ (MID+HIGH).
- El reparto interno usa `zoneBias(zoneCode)` como multiplicador de peso.

**Lo que el hook SÍ hace**, sin tocar nada almacenado: redistribuye sesiones dentro de
banda. `microcycle_zone_targets` (% de tiempo) queda intacto; solo cambia
`microcycle_zone_distribution`, que **sí tiene `discipline_id`**.

**Lo que el hook NO hace:** en `allocateSessionsByZone` hay una pasada de **cobertura**
previa (`qOrder`, `HARD_FLOOR_PHASES` → Z4 primero). Con `nQuality` = 1 ó 2 —el caso
normal— esa pasada agota el presupuesto **antes** de que los pesos intervengan.

> **El sesgo de banda (MID vs HIGH) es prácticamente inerte en `build`/`peak` con 1-2
> sesiones de calidad.** Muerde en `base`/`taper`, con ≥3 sesiones de calidad, y siempre
> en el eje aeróbico Z1↔Z2.

Por eso el diseño apoya la decisión en **`disciplineQualityFreq`** como palanca primaria.

### 2.2 El único cambio de firma necesario

```ts
// foto-fill.ts — 3ª posición OPCIONAL en ambos hooks
disciplineZoneBias?:    (discipline: string, zoneCode: string, microcycleId?: string) => number;
disciplineQualityFreq?: (discipline: string, microcycleId?: string) => number;
```

Los defaults ignoran el argumento extra; `foto-fill.test.ts:305` sigue verde.
**Cero tests rotos, ~4 líneas.**

> Alternativa **descartada**: trocear las semanas por mesociclo y llamar N veces a
> `computeZoneDistribution`. Rompería la rotación determinista del suelo protegido, que
> depende de `weekIndex` global — cambiaría planes **sin** intención declarada.

### 2.3 La cadena completa

```
mesocycle_discipline_intent (BD)
  └─ fillFotoGridCore: paso 5b → intentByMeso + microToMeso
       └─ closures compuestas: doctrina base × factor de intención
            └─ computeZoneDistribution(weeks, { …, disciplineZoneBias, disciplineQualityFreq })
                 └─ microcycle_zone_distribution  (ya lleva discipline_id)
```

`microcycle_zone_targets` no se toca. **P1, P6, P8, P13 intactos por construcción.**

### 2.4 Magnitudes `[heuristica]`

`quality_emphasis` (−2..+2) → multiplicador compuesto con el factor de doctrina:
−2 → 0.35 · −1 → 0.70 · 0 → 1.00 · +1 → 1.35 · +2 → 1.70

Calibrado contra el redondeo real: con 4 sesiones/sem en `build`, carrera pasa de 1 → 2
duras a +2, y ciclismo baja a 0 a −2. Con 6 sesiones/sem el −2 ya no llega a cero:
correcto, no debe.

`quality_band` (`mid|high`) → **reutiliza `qualityFactorForZone` de `block-modes.ts:233`**.
No se inventa mecánica nueva.

---

## 3. Modelo de datos

### 3.1 Tabla, no columnas

La intención por disciplina es **1:N (hasta 4)** y la *existencia* de la fila es el dato
("esta disciplina participa en este bloque"). Un `jsonb` no admite CHECK ni FK.

```sql
create table public.mesocycle_discipline_intent (
  mesocycle_id     uuid     not null references public.mesocycles(id) on delete cascade,
  discipline_code  text     not null,
  intent_text      text     null,
  quality_emphasis smallint not null default 0,
  quality_band     text     null,
  updated_at       timestamptz not null default now(),
  primary key (mesocycle_id, discipline_code),
  constraint mdi_discipline_check check (discipline_code in ('natacion','ciclismo','carrera','gimnasio')),
  constraint mdi_intent_len_check check (intent_text is null or char_length(intent_text) <= 500),
  constraint mdi_emphasis_check   check (quality_emphasis between -2 and 2),
  constraint mdi_band_check       check (quality_band is null or quality_band in ('mid','high'))
);
```

RLS: calcar la policy de `microcycle_zone_targets` vía `mesocycles → periodizations → coach`.

### 3.2 Qué NO cambia

- `coach_block_objective` se queda (frase de bloque, P14). La frase por disciplina es un
  nivel por debajo, no la sustituye.
- `coach_block_mode` se queda (mueve `microcycle_zone_targets`). La intención por
  disciplina mueve `microcycle_zone_distribution`. **Dos niveles, dos tablas, sin doble conteo.**
- `coach_limiter_discipline` se queda con su CHECK de 3 valores. "Priorizar fuerza" no es
  un limitador de zona.
- **`ENDURANCE_DISCIPLINES` NO gana `gimnasio`.**

### 3.3 La fuerza y "todo lo que asume 3 disciplinas"

Lo que asume 3 son las piezas de **zona y presupuesto** (`resolveDisciplineHours`,
`computeGapNormalizado`, `DISCIPLINE_ZONE_BIAS`, `athlete_discipline_levels`…).
**Ninguna se toca.** Una sesión de fuerza no tiene zona aeróbica: su dosis es
series × reps × %1RM. La fuerza es de primera clase en cuatro sitios —**intención, Foto,
calendario y modelo de sesión**— y deliberadamente ausente en el quinto, la rejilla de zonas.

---

## 4. Modelo de la sesión de fuerza

### 4.1 Encaje en `structure.ts` (no un modelo aparte)

El nodo `repeat` ya expresa series × reps. El bloqueo: `interval`/`rest` exigen
`distance_m XOR duration_s` en el `superRefine`, y una serie de fuerza no tiene ninguno.

```
STEP_TYPES = ["repeat", "interval", "rest", "ramp", "strength"]
// campos nuevos (solo con type:"strength"): exercise?, load_pct_1rm?, load_kg?
// `reps` se REUTILIZA. Metadato de sesión: strength_mode?: "acumulado" | "circuito"
```

`3 x 8 (20) ~65% 1RM. R:1m30` queda:
```
{ type:"repeat", reps:3, children:[
    { type:"strength", exercise:"hip thrust", reps:8, load_pct_1rm:65 },
    { type:"rest", duration_s:90 } ]}
```

**Auditoría de walkers**: `progression.ts:77` y `zwo.ts:244` ya están guardados por tipo.
⚠️ `stringify.ts:131`, `structure-to-description.ts`, `trainingpeaks-format.ts`,
`explain.ts` necesitan rama `strength` o se comerán el paso **en silencio**.

### 4.2 Progresión inversa (P12)

`3x8 ~65% → 4x6 ~75% → 4x5 ~80%`. Es una **tercera mecánica de peldaño** (tras volumen y
densidad de P5) y **no cabe en `progression.ts`**, que solo sabe sumar `delta` a
`repeat.reps`. Hogar: `lib/periodization/strength-volume.ts`.

```ts
export const STRENGTH_LADDER = [
  { sets: 3, reps: 8, pct1rm: 65, restS: 90 },
  { sets: 4, reps: 6, pct1rm: 75, restS: 120 },
  { sets: 4, reps: 5, pct1rm: 80, restS: 150 },
] as const;
```

### 4.3 Choque real: `GYM_SESSIONS_BY_PHASE`

`strength-volume.ts:34-41` da `base→3, build→2, peak→1` (Bompa/Friel). **Contradice P12**:
este entrenador concentra el 56 % de la fuerza en el mes **posterior** a la carrera A y
hace **cero** durante el bloque de más volumen de bici.

No se cambia la tabla por defecto (es doctrina de otro origen, con sus fuentes). **La
intención por bloque la sobrescribe**: `quality_emphasis` de `gimnasio` mapea a
sesiones/semana (−2 → 0, 0 → tabla, +2 → 3). Corolario: la fila de intención **es** el
interruptor; `athletes.includes_gym` pasa a ser el default de plan.

### 4.4 La fuerza en el calendario

`assignCatalogWorkouts` construye sesiones solo desde `microcycle_zone_distribution`, donde
gym nunca tiene filas. Camino limpio, **sin tocar el catálogo**:
1. `assignStrengthSessions`, hermana de `assignCatalogWorkouts`, desde `fillFotoGridCore`.
2. Lee `microcycle_plan_volume` de `gimnasio` (que **ya se siembra**).
3. `workout_assignments` con **`workout_id: null`** + `custom_description` con el título de
   dosis. Cero necesidad de zonas de gimnasio ni `objective_id`.
4. Colocación: **no** pasar por `buildWeekSchedule` (su entrada es `ZoneCount`). Función
   pura `placeStrengthSessions` que coloca tras el endurance evitando los días duros.
   Justificación: la interferencia fuerza + resistencia **sí** está estudiada
   (Robineau 2016, ≥6 h de separación), a diferencia de resistencia+resistencia.

---

## 5. Pre-rellenado desde el alta

```
ALTA → brief en lenguaje natural → ConversationalDraft.preferences_text  [YA existe]
   → createPeriodization → router.push(`/${id}/objetivos`)               [YA existe]
   → prefillBlockIntents(...)  ← server action NUEVA, Modo B
        ├─ fetchMesocyclesForModePicker(id)                  [YA existe]
        ├─ resolveBlockMode(brief + fase)  ← compose-mesocycle.ts:134  [YA existe, testeado]
        └─ composeMesocycle({weeks, mode, distanceBand})     [YA existe]
   → /objetivos pinta los bloques PRE-RELLENADOS → el coach ajusta → "Aplicar todo"
```

**Dos niveles**: determinista (`inferBlockModeFromObjective`, matcher puro ya testeado,
riesgo casi nulo) y LLM (tool `plan_block_intents` para la parte por disciplina; la
matemática sigue siendo determinista, el LLM solo interpreta).

**Coste O(N)**: `saveMesocycleBlockMode` hace un recompute + un `fillFotoGridCore`
completos **por llamada**. Con 4 disciplinas × N bloques es inviable. Nueva action
`saveBlockIntents(periodizationId, intents[])`: persiste todo y hace **un solo** recompute
+ un solo fill al final.

---

## 6. FASES — qué entra en la demo

### ✅ DEMO · Fase 2a — la pantalla de intención por disciplina
Migración + 4 chips (Natación · Bici · Carrera · **Fuerza**) con Textarea de intención y
énfasis (−2..+2) por disciplina + `saveBlockIntents` + regenerar `database.types.ts`.
Reutiliza `MesocycleModeEditor` ampliando el flag `withObjective`.
**Riesgo bajo**: es CRUD + una tabla. Nada del motor cambia. Es lo que más se ve.

### ✅ DEMO · Fase 2b — la fuerza visible de punta a punta
`strengthDoseForStep` + `STRENGTH_LADDER` (puro, con test de monotonía inversa) · override
de sesiones/semana desde la intención de `gimnasio` (la fila GYM de la Foto se mueve sola) ·
`assignStrengthSessions` + `placeStrengthSessions`.
Resultado: la Foto muestra la fuerza donde el coach la quiere y el calendario muestra
`3 x 8 (20) ~65% 1RM` → `4 x 6 ~75%` → `4 x 5 ~80%` semana a semana.
**Riesgo bajo-medio**: no toca `computeZoneDistribution` ni `microcycle_zone_targets`.

### ✅ HECHO · Fase 2c — la intención mueve el reparto
3ª posición opcional `microcycleId?` en ambos hooks (`foto-fill.ts`) + paso 5b en
`foto-fill-core.ts` + el compositor puro `lib/periodization/discipline-intent-bias.ts`
(`quality_emphasis` → frecuencia de calidad, `quality_band` → `qualityFactorForZone`).
El test de regresión exigido vive en `lib/periodization/foto-fill-regression.test.ts`:
congela celda a celda la salida del motor ANTERIOR al cableado (commit base `89d71bf`) en
dos niveles —`computeZoneDistribution` (5 escenarios: 4 fases, 5 tipos de semana, 1 y 3
disciplinas, corta y larga, agenda holgada y apretada) y `fillFotoGridCore` con un fake
Supabase (tabla sin filas / vacía / ausente 42P01)— y quedó verde ANTES y DESPUÉS.
**Sin cablear todavía**: el énfasis de `gimnasio` → sesiones/semana (§4.3, sigue siendo el
stub de `strength-volume.ts`). La AUSENCIA de fila no saca a una disciplina de la rejilla:
sin fila = doctrina intacta (sacarla no es uno de los dos hooks de §2.3 y cambiaría planes
que nunca lo pidieron).

### ⛔ DESPUÉS DE LA DEMO
Fase 3 `type:"strength"` en `structure.ts` + ramas en los walkers · Fase 4 pre-rellenado
desde el alta · Fase 5 recalibrar `GYM_SESSIONS_BY_PHASE` contra P12.

---

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| RSC boundary | Helpers puros fuera de módulos `"use client"` |
| @base-ui Select con `value=""` | Sentinela `__none__` + `<SelectValue>` con children explícitos. El selector de banda cae justo en esta trampa |
| Romper el reparto validado | Test "sin intención = celdas idénticas" **antes** de tocar `foto-fill.ts` |
| Migración sin aplicar | Con una **tabla** nueva el error es `42P01`, no `42703`: ampliar `isMissingColumnError` o try/catch que devuelva `[]` |
| Inversa activa | `saveBlockIntents` hereda el guard de `saveMesocycleBlockMode` |
| O(N) recomputes | Resuelto por diseño: un solo recompute en `saveBlockIntents` |

---

## 8. Lo que choca con la decisión del usuario (dicho, no forzado)

1. **"La intención mueve el reparto" se cumple a medias.** El eje *cuánta calidad* se mueve
   de verdad; el eje *de qué tipo* (MID vs HIGH) queda casi mudo en `build`/`peak` con 1-2
   duras, por la pasada de cobertura. No es un bug: a 4 sesiones/semana un entrenador
   tampoco reparte finamente entre umbral y VO2. **La UI no debe prometer lo que no mueve.**
2. **El dato 78/16/6 vs 55/26/19 no pide un knob nuevo — lo VALIDA.** Esa diferencia
   emerge sola de (nº de sesiones × duración): `resolveDisciplineHours` ya da a la bici más
   presupuesto horario con nº de sesiones similar → 123' vs 50' → misma frecuencia de
   calidad, reparto de tiempo opuesto. **El knob es para la intención del coach, no para
   reproducir ese número.**
3. **`GYM_SESSIONS_BY_PHASE` contradice P12** y se deja intacto a propósito; la intención
   por bloque lo sobrescribe. Cambiar el default es una decisión de doctrina aparte.
4. **La escalera ES el mesociclo** — esta spec construye la capa de intención, no la de
   escalera. `STRENGTH_LADDER` es el primer caso donde peldaño = semana del bloque; la
   generalización es el arco de P4/P5 y no cabe esta semana.
