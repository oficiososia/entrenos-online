# Gym / fuerza v2 — el EJERCICIO entra en el modelo

> Estado: **implementado y verificado** (2026-08-07). Pendiente del veredicto del entrenador sobre
> el contenido del catálogo (§8).
> v1 (`spec.md`) puso *cuántas* sesiones de fuerza y *qué día*. v2 pone **qué se hace dentro**.

## 1. El hueco que cerraba (verificado en código y BD el 2026-08-07)

El entrenador pidió que las sesiones de fuerza llevaran vídeo del ejercicio. El bloqueo resultó
estar antes: **no existía el ejercicio**.

| Comprobación en BD | Resultado |
|---|---|
| `workout_blocks` con `discipline_id = 4` (gimnasio) | **0** |
| `workouts` de gimnasio | **0** |
| Asignaciones de fuerza (`custom_description ~ '1RM'`) | 149 |
| Textos **distintos** entre esas 149 | **3** |

Los 3 textos son los peldaños de `strengthDoseForStep`; 124 de las 149 son `4 x 5 (10) ~80% 1RM.
R:2m30`. Cero nombres de ejercicio en toda la base de datos.

En la app del atleta, `entrenos-atleta/lib/athlete/queries.ts:282` caía al fallback por no tener
disciplina: **el atleta veía una tarjeta titulada «Entreno» cuyo cuerpo entero era la dosis.**

Lo único con vocabulario de fuerza real era `docs/metodologias/fuerza-resistencia.md` (ya ingestado
al RAG): la tabla de fases con %1RM, la prioridad de tren inferior, el combinado pesado + pliometría
para carrera y el seco de natación como prioridad menor. Doctrina, no catálogo.

## 2. Las tres decisiones de modelo

### 2.1 El %1RM pertenece a (ejercicio × fase), no a la sesión

La tabla de la metodología da el % por fase, pero dentro de una sesión no todo va al mismo
porcentaje: la sentadilla va al 85 % y la plancha no va a ningún %. Si el %1RM vive en la sesión, la
única forma de representar una sesión real es mentir en los accesorios.

### 2.2 Cuatro regímenes de prescripción, excluyentes

| Régimen | Se prescribe con | Ejemplos |
|---|---|---|
| `carga` | series × reps × **%1RM** × descanso | sentadilla, peso muerto, press banca |
| `reps` | series × reps con **peso corporal** | flexiones, dominada, dead bug, nórdico |
| `tiempo` | series × **segundos** | plancha frontal, plancha lateral, pallof |
| `contactos` | series × saltos, por **altura e intención** | salto al cajón, CMJ, drop jump |

`pct_1rm` es **nullable** y solo se rellena en `carga`. Mismo criterio que el `planned_tss: null` de
`assign-strength-sessions.ts:241-245`: «sin %» y «0 %» no son lo mismo para un entrenador. Lo impone
un CHECK en BD (`strength_item_reps_xor_duration`), verificado con un INSERT que debe fallar.

### 2.3 Las DOS fuentes de %1RM no se mezclan

El proyecto tiene dos orígenes de intensidad relativa y **no coinciden**. `strength-volume.ts:24-32`
ya avisaba por escrito de la discrepancia y decía que recalibrar es una decisión de doctrina aparte.

- **MEDIDA** (P12, destilada de 2 años del entrenador — `STRENGTH_LADDER`):
  `3x8 ~65% → 4x6 ~75% → 4x5 ~80%`, indexada por **semana del mesociclo**. Es la que está en
  producción: 124 de las 149 asignaciones son el peldaño alto. Su prescripción real es **pesada**.
- **DOCTRINAL** (`fuerza-resistencia.md`): AA 40-60 %, MxS 80-85 %, Conversión 30-80 %,
  Mantenimiento ≥80 %, indexada por **fase**.

**Regla aplicada** (decisión del entrenador, 2026-08-07):

1. El ejercicio **principal** de mxs/conversión/mantenimiento toma la **escalera medida**. Es su
   dato y está en producción — no se sobrescribe.
2. Los **accesorios** toman la **banda de fase**, con el rango ancho de su tabla y sin estrechar por
   ejercicio. Ahí no hay medición, así que la doctrina es la única fuente.
3. La **adaptación anatómica** es circuito por doctrina explícita (2-3 × 12-20), también para el
   principal: la escalera arranca en 65 %, por encima de la banda AA, y el histórico no tiene
   trabajo de AA que la respalde.

## 3. El catálogo — 39 ejercicios de triatlón

Fuente de verdad: [`lib/strength/catalog.ts`](../../../lib/strength/catalog.ts). El seed SQL se
genera desde ahí.

Criterio de inclusión, derivado de la metodología (§ «Especificidad por deporte»): tren inferior
primero (sirve a bici y carrera), pliometría para la economía de carrera, core transversal, seco de
natación en prioridad menor, y **fuera** todo lo de hipertrofia o aislamiento — la metodología lo
prohíbe explícitamente.

**Catálogo amplio, prescripción estrecha** (decisión del entrenador): tener un P3 no significa
prescribirlo. El motor tira de P1 y P2 (`maxPriority: 2` por defecto); los P3 quedan para edición
manual y para atletas con limitaciones.

| Patrón | P1 | P2 | P3 | Total |
|---|---|---|---|---|
| Rodilla dominante | sentadilla trasera, prensa | goblet, frontal, búlgara, zancada | step-up | 7 |
| Cadera dominante | peso muerto, PM rumano, hip thrust | PM a una pierna | puente, nórdico | 6 |
| Tobillo | — | elevación de talones de pie | sentado, a una pierna | 3 |
| Pliometría | salto al cajón, CMJ | multisaltos, drop jump, comba | skipping | 6 |
| Empuje | — | press banca, press militar | flexiones, press mancuernas | 4 |
| Tracción | — | dominada, remo con barra | remo mancuerna, jalón | 4 |
| Core | plancha frontal, plancha lateral | pallof, dead bug | rueda, bird dog | 6 |
| Natación seco | — | — | tirón gomas, pull-over, rotación hombro | 3 |
| **Total** | **9** | **15** | **15** | **39** |

Las **fases** de cada ejercicio son interpretación de la doctrina, no medición: el histórico no
registra qué ejercicio hizo en cada fase, solo la dosis. Es lo que el entrenador revisa (§8).

## 4. Modelo de datos (aplicado)

Migración: [`20260807100000_strength_exercise_catalog.sql`](../../../supabase/migrations/20260807100000_strength_exercise_catalog.sql).

```
strength_exercises           -- catálogo, 39 filas sembradas
  code, name, pattern, priority, equipment, regimen, phases[], note,
  media_url  (NULL a propósito — §6)

strength_session_items       -- lo prescrito, cuelga de workout_assignments
  assignment_id, exercise_id, ord, sets, reps, duration_s, pct_1rm,
  rest_s, principal, note
  · unique (assignment_id, ord)
  · CHECK reps XOR duration_s
```

**No entra en `workouts.structure`**: `lib/workouts/structure.ts` modela resistencia (`distance_m`,
`duration_s`, `target` de zona, `stroke`). Una serie de fuerza no cabe sin deformar el tipo que usan
las tres disciplinas. Ya lo anticipaba `spec.md` §6.

**RLS**: el catálogo se lee como `disciplines` (cualquier autenticado, sin escritura). Los ítems
espejan las dos policies de `workout_assignments` vía EXISTS sobre la asignación padre, para que la
cadena microciclo → mesociclo → periodización → atleta viva en un solo sitio.

**Compatibilidad**: `custom_description` se sigue escribiendo igual — es el resumen y la clave de
idempotencia de `assignStrengthSessions`. Las 149 asignaciones existentes siguen válidas.

## 5. Qué genera el motor

`buildStrengthSession(fase, { stepIndex, sessionIndexInWeek })`, puro y determinista (sin
aleatoriedad: la misma semana debe dar siempre la misma sesión o se rompe la idempotencia).

```
base temprana → ADAPTACIÓN ANATÓMICA (circuito de 7)
  1. Sentadilla trasera   3 x 15 @ 40%   R 1m   [PRINCIPAL]
  2. Peso muerto          3 x 15 @ 40%   R 1m
  3. Press banca          3 x 15 @ 40%   R 1m
  4. Dominada             3 x 12         R 1m
  5. Elev. de talones     3 x 15 @ 40%   R 1m
  6. Plancha frontal      3 x 45s        R 1m
  7. Salto al cajón       4 x 6          R 1m30

construcción → FUERZA MÁXIMA (4)
  1. Sentadilla trasera   4 x 6 @ 75%    R 2m   [PRINCIPAL ← escalera medida]
  2. Peso muerto          3 x 6 @ 85%    R 2m
  3. Elev. de talones     3 x 6 @ 85%    R 2m
  4. Plancha frontal      3 x 45s        R 1m

pico → CONVERSIÓN (3, pliometría primera: quiere el músculo fresco)
  1. Salto al cajón       4 x 6          R 1m30
  2. Sentadilla trasera   4 x 5 @ 80%    R 2m30 [PRINCIPAL]
  3. Hip thrust           4 x 6 @ 80%    R 2m

descarga → MANTENIMIENTO (2, baja el volumen y NO la carga — Spiering 2021)
  1. Sentadilla trasera   4 x 6 @ 75%    R 2m   [PRINCIPAL]
  2. Plancha frontal      3 x 45s        R 1m
```

**Rotación semanal**: `sessionIndexInWeek` alterna el principal entre rodilla y cadera dominante —
el entrenador no hace sentadilla pesada dos días seguidos. Con 2 sesiones/semana sale sentadilla +
peso muerto, que es la semana tipo de la doctrina.

**Fase → fase de fuerza**: `base #0 → aa`, `base #1+ → mxs`, `build #0 → mxs`, `build #1+ →
conversion`, `peak → conversion`, `race`/`taper` → `mantenimiento`, `recovery → aa`. El índice es el
del mesociclo dentro de su racha de fase, porque la doctrina distingue «base (inicio)» de «base
tardía» y eso no es una fase distinta en nuestro modelo.

## 6. Media — hueco preparado, vacío

Decisión del entrenador (2026-08-07): **sin media en esta fase**.

Los GIFs de `github.com/hasaneyldrm/exercises-dataset` son © Gym Visual. Su LICENSE parte el repo:
el MIT cubre código, estructura e instrucciones/traducciones, pero dice que clonar el repo **no
concede licencia sobre el media** y que hay que obtenerla de Gym Visual. No son redistribuibles en
un producto comercial (la API de GitHub devuelve `spdx_id: NOASSERTION` por eso).

`strength_exercises.media_url` queda nullable. Cuando haya media —licencia propia de Gym Visual,
`yuhonas/free-exercise-db` (Unlicense, fotos inicio/fin), o vídeos grabados por el entrenador— se
rellenan 39 filas y la UI ya la está leyendo.

## 7. Estado

| Pieza | Estado |
|---|---|
| Catálogo (`lib/strength/catalog.ts`) + tests | ✅ 39 ejercicios, 38 tests |
| Motor de sesión (`lib/strength/session-plan.ts`) | ✅ puro y determinista |
| Migración + seed + RLS | ✅ aplicada, invariante del CHECK verificada |
| `assignStrengthSessions` escribe los ítems | ✅ fail-soft si el catálogo no está desplegado |
| App del atleta: query + tarjetas | ✅ hero, compacta y detalle de día |
| Título «Entreno» → «Fuerza» | ✅ |
| **UI del coach para ver/editar los ítems** | 🔲 pendiente |
| **Material de gimnasio en la ficha del atleta** | 🔲 pendiente — `EQUIPMENT_FLAGS` no tiene ninguno |
| **Backfill de las 149 asignaciones existentes** | 🔲 pendiente de decisión |

Verificado: 5273 tests en el repo del coach, 171 en el del atleta, `tsc` y `eslint` limpios en
ambos, y la lista pintada a 375 px en claro y oscuro sin desbordamiento ni errores de consola.

## 8. Lo que el entrenador tiene que juzgar

1. **El contenido del catálogo** (§3): ¿faltan o sobran movimientos? ¿Las fases de cada ejercicio
   son las suyas? Es interpretación de la doctrina, no medición.
2. **Conversión se queda sin core**: ningún ejercicio de core tiene `conversion` entre sus fases, así
   que esas sesiones salen de 3 ejercicios sin core. ¿Correcto, o el core es de todas las fases?
3. **Sin material declarado**, el motor elige siempre barra (sentadilla trasera, peso muerto). Hasta
   que la ficha tenga material de gimnasio, asume gimnasio completo.
4. **El backfill**: las 149 asignaciones existentes siguen sin ejercicios. Se pueden rellenar en un
   script, pero cambia planes ya entregados.
