# Planificación flexible — el lienzo de temporada y el plan que se deriva

> **Qué es esto.** Una propuesta para que planificar deje de ser «rellenar un
> formulario y recibir un plan entero» y pase a ser «pintar un lienzo y ver cómo
> el plan responde». Responde a ocho preguntas del dueño, y **empieza
> refutando parcialmente su propia tesis de partida**, porque al medirla no
> aguanta entera.
>
> **Convención**: la de [`../../NUCLEO-PERIODIZACION.md`](../../NUCLEO-PERIODIZACION.md) §0.1.
> Cada afirmación va marcada **HOY** (con `fichero:línea` o `tabla.columna`),
> **DOCTRINA** (con fuente) o **PROPUESTA** (sin aprobar por nadie). Los números
> que aquí se proponen y que él no ha dado van marcados **«a calibrar»**.
>
> **Fecha**: 2026-09-21 · **Base**: rama `main`, commit `dcdfe62`.
> **Origen**: medición directa sobre la BD viva (proyecto `nlxoxzvtykvjuzbwkubs`)
> y lectura del código. Nada de aquí sale de la prosa de otro documento: donde un
> doc del repo dice algo, se ha comprobado contra el código antes de repetirlo.

---

## §0 · El veredicto, de entrada

La tesis que se me pidió validar o tumbar era:

> «Hoy el sistema guarda el RESULTADO, y por eso no puede ser flexible. 2.716
> `workout_assignments` materializadas. (…) por eso existe `is_manual_override`,
> que es un **trinquete**: cada celda que toca se congela y deja de responder al
> motor. Cuanto más trabaja, más rígido su plan.»

**Se parte en dos, y hay que separarlas porque llevan a obras distintas.**

| | Veredicto | Prueba |
|---|---|---|
| **La mitad arquitectónica** — «el sistema persiste el resultado en cada escalón, y la cadena NOT NULL obliga a un plan entero para colocar un entreno» | ✅ **CIERTA** | §1.1 y §3.4 |
| **La mitad empírica** — «2.716 filas materializadas congeladas por el trinquete; cuanto más trabaja, más rígido» | ❌ **FALSA HOY** | §1.2 y §1.3 |

**El trinquete es real en el código, y nunca ha disparado.** De 2.717
`workout_assignments` hay **una** con `is_manual_override = true`. En las otras
tres tablas que tienen la columna, **cero**. Y las 2.717 filas no son el plan
rígido de nadie: **2.716 están en el pasado** y las escribió una batería de
medición, no el entrenador.

**Pero al abrirlo resulta ser peor de lo que dice la tesis, no mejor**: no es un
candado sino tres con alcances distintos (casilla, semana, plan), sobre cuatro
marcadores que responden a la misma pregunta, con un vocabulario muerto y cuatro
agujeros por los que se pierde igual (§1.1). **Ese** es el argumento para
rehacerlo — no la rigidez, que todavía no existe.

**Por qué esto no cancela la propuesta, sino que la abarata.** El argumento
correcto no es «hay que soltar el trinquete porque nos está estrangulando»; es
**«el trinquete es una hipoteca firmada y todavía sin pagar, y hoy cuesta cero
cancelarla»**. Rediseñar esto cuando hay 1 fila manual es gratis. Rediseñarlo
cuando el entrenador lleve seis meses editando a mano es una migración con
pérdida. **La ventana está abierta justo ahora, y se cierra sola.**

Y hay un segundo argumento, más fuerte que el de la rigidez, que el propio
canon ya escribió y que la tesis no menciona (§1.1.F): **el trinquete no solo
congela, también protege errores.**

---

# §1 · ¿Es cierta la tesis? Los números

## 1.1 El trinquete en el código: real, exacto — y peor de lo que dice la tesis

No es un candado. Son **tres alcances distintos**, **cuatro marcadores** y
**cuatro agujeros**. Esa incoherencia es el hallazgo, y es un argumento más
fuerte que el de la rigidez.

### A · Candado por CASILLA — `fillFotoGridCore("overwrite")`

**HOY.** En modo `overwrite`, la rejilla se reescribe con **dos guardas, no una**
(`lib/periodization/foto-fill-core.ts:1029-1060`):

1. El `DELETE` excluye las filas manuales:
   `del.not("is_manual_override", "is", true)` (`:1047-1048`).
2. El `upsert` posterior **excluye del payload esas mismas coordenadas**
   (`:1055-1057`), porque comparte `onConflict` y si no las pisaría igual.

El comentario del propio fichero lo dice (`:1020-1022`): *«Son DOS guardas, no
una: no basta con no borrarlas, porque el upsert de abajo tiene el mismo
onConflict y las pisaría igualmente.»*

**Alcance: la casilla** — la clave es `(microcycle_id, zone_id, discipline_id)`.

### B · Candado por SEMANA — `recomputeZoneTargetsForDials`

**HOY.** `lib/periodization/coach-dial-recompute.ts:301`:

```ts
const isLocked = current.some((r) => r.is_manual_override);
if (isLocked) {
  microcyclesLocked += 1;
  diffs.push({ …, after: null, skippedReason: "manual_override" });
  continue;
}
```

El propio tipo lo declara en `:85`: *«Microciclos con al menos una zona con
is_manual_override=true (**excluidos del recompute**)»*.

**Alcance: la semana entera.** Tocar **una** zona de **una** semana deja esa
semana entera sorda a los diales. Es un alcance distinto del de A, sobre el
mismo `is_manual_override`.

### C · Candado por PLAN — y un tercer motivo de salto

**HOY.** En el mismo bucle (`coach-dial-recompute.ts:304-314`) hay **dos
candados más**, que no son `is_manual_override` pero congelan igual:

| `skippedReason` | Alcance | Línea |
|---|---|---|
| `manual_override` | microciclo | `:301-305` |
| `inverse_active` | **el plan ENTERO** | `:306-309` |
| `period_objective` | microciclo | `:310-314` |

`inverse_active` salta el recompute completo *«para no deshacer silenciosamente
invertIntensityArc»* (`:89`).

### D · Y no es un marcador, son CUATRO

**HOY.** `is_manual_override` no está solo. Hay al menos tres marcadores más que
responden a la misma pregunta («¿esto lo puede tocar el motor?»), y **van en OR,
nunca en AND, a propósito** (`assign-catalog-workouts.ts:249-251`):

| Marcador | Dónde | Qué protege |
|---|---|---|
| `is_manual_override` | 4 tablas | La casilla / la semana / la fila |
| `workout_assignments.generated_status` | `assign-catalog-workouts.ts:362` | `accepted` y `rejected` blindan la fila; `pending` y `null` no |
| `microcycle_zone_targets.source` | `20260813140616…sql:28` | **Nada — está muerto** (ver abajo) |
| `fn_protected_microcycle_ids` (SQL) | `20260812072301…sql:113-148` | **Aborta** el recommit con `P0006`, no preserva |

**HOY · un vocabulario muerto.** `source` admite `'coach_manual'` y lo describe
como *«edición puntual de una semana (va de la mano de is_manual_override)»*
(`20260813140616…sql:48`). **Nada en todo el repo lo escribe nunca.** Lo escribe
solo `seed-zone-targets.ts:213,299` con `methodology`/`scaffold`/`coach_block`.
Resultado: una edición del entrenador deja `source='methodology'` apuntando a una
metodología que ya no sigue — justo el bug de «el cumplimiento se mide a sí
mismo» que esa migración decía venir a arreglar (`:10-16`).

### E · Y sin embargo el trinquete tiene AGUJEROS

Esto importa para §2: el candado no solo es incoherente, además **no cubre lo que
promete**.

**HOY.** Caminos que ignoran `is_manual_override` por completo:

| Camino | Qué hace | Línea |
|---|---|---|
| `deleteMesocycleStructural` | `DELETE` sobre `mesocycles` → **FK CASCADE** borra micros, asignaciones, targets, rejilla y volumen, con marca o sin ella | `mesocycle-structure-actions.ts:683` |
| `deletePeriodization` | El mismo cascade desde arriba | `actions.ts:925-929` |
| `duplicateMicrocycleAssignments` con `replace` | Borra la semana destino sin mirar la marca | `actions.ts:1822-1832` |
| Fallback «sin columna» | Si la columna no se ve, **borrado incondicional: se pierden todos los overrides** | `foto-fill-core.ts:206-211` |

**HOY.** Y `microcycle_zone_distribution.is_manual_override` **no está** en el
inventario del guardián SQL (`20260812072301…sql:128-148`): una casilla de rejilla
editada a mano **no aborta** un recommit.

> **Conclusión de 1.1.** El trinquete existe, es deliberado, está bien
> comentado — y aun así: tiene **tres alcances incoherentes** (casilla / semana /
> plan) para la misma idea, **cuatro marcadores** que responden a lo mismo, un
> vocabulario muerto (`coach_manual`) y **cuatro agujeros** por los que se pierde
> igual. Eso solo ya justifica unificarlo, con independencia de la flexibilidad.

### F · El daño que el trinquete ya causa, escrito por el propio canon

**HOY.** `docs/NUCLEO-PERIODIZACION.md` §2.H, invariante **E7**:

> «mover a mano marca `is_manual_override: true`, lo que impide que «Regenerar»
> pise esa fila. **Un movimiento inválido sobrevive a la regeneración, que es la
> única capa capaz de detectarlo.**»

Es decir: el trinquete **no solo congela lo bueno, blinda lo malo**. Esa es una
razón de corrección, no de comodidad, y es independiente de cuántas filas
manuales haya.

**HOY.** Y el hermano: invariante **F3** — *«Nada escribe una semana ya
vivida»* → 🔴 **NADIE lo comprueba**. Lo único que protege es
`.eq("status","planned")` (`assign-catalog-workouts.ts:982`), que responde a otra
pregunta (*¿lo hizo el atleta?*, no *¿pasó la semana?*).

## 1.2 El trinquete en los datos: nunca ha disparado

**HOY.** Medido en la BD viva el 2026-09-21:

| Tabla | Filas | `is_manual_override = true` | % |
|---|---|---|---|
| `workout_assignments` | 2.717 | **1** | 0,04 % |
| `microcycle_zone_targets` | 2.191 | **0** | 0 % |
| `microcycle_zone_distribution` | 2.549 | **0** | 0 % |
| `microcycle_plan_volume` | 888 | **0** | 0 % |

**Una fila.** El trinquete que la tesis describe como la causa de la rigidez
**se ha activado una vez en toda la vida de la aplicación**.

**Nota de método**: esto NO demuestra que el trinquete sea inofensivo. Demuestra
que **no se ha ejercido el camino de edición manual**. Son dos cosas distintas y
la diferencia importa: un mecanismo sin usar no está validado, está *pendiente*.

## 1.3 Qué son de verdad esas 2.717 filas

Aquí es donde la tesis se cae del todo, y conviene que conste con la prueba.

**HOY.** Las 29 periodizaciones de la BD se crearon **todas** entre 2026-08-21 y
2026-09-21 (un mes). Y **29 de 29 son artefactos de banco de pruebas**, por
nombre:

- `IM ancla · batería itv1diff`, `IM ancla · batería v2 it01`,
  `70.3 limitador natación · batería v2 it01`, `Maratón (run) · tier B · batería…`
- `ZZ-TESTER camino completo`, `ZZZ TESTER DUPLICAR — borrar`, `ZZ-TESTER doble clic`

**HOY.** La procedencia es rastreable: `scripts/eval/build-plans-v2.ts` es la
«**BATERÍA v2**» que recorre 12 escenarios por el camino de producción
(`:1-30`). De 28 atletas en la BD, **27 son de banco**.

**HOY.** Y el reparto temporal remata el asunto:

| Dónde caen las 2.717 asignaciones | Filas |
|---|---|
| En el **pasado** (`scheduled_date < hoy`) | **2.716** |
| En las próximas 2 semanas | **1** |
| Más allá de 2 semanas | **0** |

Rango: `2026-02-02` → `2026-09-22`.

> **Las 2.716 filas «materializadas» que la tesis cita como prueba de rigidez no
> son un plan futuro rígido. Son historia sintética generada hacia atrás por un
> script de medición.** No hay un solo plan vivo mirando al futuro en esta base
> de datos.

## 1.4 Veredicto partido, y qué se hace con él

| Afirmación de la tesis | Veredicto |
|---|---|
| «El sistema guarda el resultado en cada escalón» | ✅ **CIERTA** (§1.1, §3.4) |
| «`is_manual_override` es un trinquete» | ✅ **CIERTA en el código**, y además triple e incoherente (§1.1) |
| «Cada celda que toca se congela» | ✅ **CIERTA** — y con alcance mayor del que él cree: una zona congela la semana (§1.1.B) |
| «2.716 filas materializadas [prueban la rigidez]» | ❌ **FALSA** — son historia de banco de pruebas, 2.716 en el pasado (§1.3) |
| «Cuanto más trabaja, más rígido su plan» | ⚠️ **NO MEDIBLE** — no ha trabajado todavía en esta BD. Es una predicción, no un hecho |
| «Si cambia algo aguas arriba hay que regenerar» | ❌ **FALSA** — cambiar las fechas del plan no regenera nada (§1.5) |

**PROPUESTA.** Reescribir el argumento así, porque este sí se sostiene:

> El trinquete no ha hecho daño todavía **porque el entrenador aún no ha
> planificado de verdad en esta app**. En el momento en que lo haga, cada
> corrección suya reducirá la superficie que el motor puede tocar, de forma
> monótona y sin marcha atrás. Cambiar el modelo **ahora** cuesta migrar **una
> fila**. Cambiarlo dentro de seis meses cuesta decidir qué ediciones suyas se
> tiran.

## 1.5 Una sorpresa: hoy, cambiar aguas arriba no regenera casi nada

La tesis dice: *«Si cambia algo aguas arriba hay que regenerar, y regenerar pisa
lo que el entrenador tocó.»* Medido, **la primera mitad tampoco es cierta**.

**HOY.** Qué pasa de verdad al cambiar cada cosa:

| El entrenador cambia… | Qué se regenera | Línea |
|---|---|---|
| **Las fechas del plan** (`updatePeriodization`) | **NADA.** Solo se actualiza la fila de `periodizations`. Mesos, micros y asignaciones quedan intactos. Cambiar `methodology_id` aquí **tampoco** re-siembra las zonas | `actions.ts:835-909` |
| **Fechas o fase de un bloque** (`updateMesocycle`) | Solo la fila del meso. **`microcycles.week_start` NO se re-fecha** → el bloque queda desincronizado de sus propias semanas | `actions.ts:948-1001` |
| Mover/insertar/borrar bloques (camino estructural) | Sí: se re-fechan semanas (`:196-199`) y asignaciones (`:236-241`) | `mesocycle-structure-actions.ts:169` |
| Un dial | **Todo el plan**, sin acotar | `dial-actions.ts:272` |
| Modo/objetivo de bloque | Solo las semanas de ese bloque | `mesocycle-mode-actions.ts:458` |

> **Hay dos problemas opuestos conviviendo.** Mover la fecha del plan no propaga
> **nada** (y deja una desincronización silenciosa entre el bloque y sus
> semanas); mover un dial regenera **el plan entero** sin acotar. Ni lo uno ni
> lo otro es «el resultado se re-deriva de la intención».

**PROPUESTA.** Esto refuerza §2, no lo debilita: el problema real no es *«se
regenera demasiado y pisa»*, es que **no hay una regla de derivación, hay siete
comportamientos distintos según por qué botón entres**. La regla de §2.2 es
exactamente lo que falta.

---

# §2 · Qué se congela y cuándo — LA decisión

Esta es la pregunta del encargo, y tiene una respuesta más barata de lo que
parece porque **la pieza principal ya está construida y ya funciona**.

## 2.1 El sello ya existe, ya se escribe, y es exacto

**HOY.** `microcycles.materialized_at` existe en la BD. Y no es decorativo:

| | Microciclos | Con entrenos | Entrenos |
|---|---|---|---|
| `materialized_at` **no nulo** | 360 | 360 | 2.716 |
| `materialized_at` **nulo** | 28 | 5 | 5 |

**La correlación es perfecta en 360 de 360.** El sello ya distingue hoy, sin
error, «semana con intención pero sin entrenos» de «semana materializada».

**HOY.** Esto es exactamente lo que el canon prescribe en §2.G, invariante
**G6**: *«el estado temporal de una semana debe **derivarse** y solo persistirse
un **sello** (`materialized_at`)»*.

## 2.2 La regla propuesta

**PROPUESTA.** Tres estados, derivados de dos datos que ya existen
(`materialized_at` y la fecha de hoy) — no una columna de estado nueva:

| Estado | Cómo se deriva | Quién manda | Qué ve el atleta |
|---|---|---|---|
| **VIVIDA** | `week_start < hoy` | **Nadie. Inmutable.** Ni motor ni entrenador | Lo que hubo |
| **FIRME** | `materialized_at IS NOT NULL` y no vivida | El entrenador. El motor **propone** y pide permiso | Sus entrenos |
| **FLUIDA** | `materialized_at IS NULL` | El motor, libremente, en cada derivación | Nada todavía |

**PROPUESTA.** Y la regla de una línea que gobierna las tres:

> **Se congela al materializar, no al editar.** Lo que el atleta ya puede ver es
> firme; lo que todavía no existe para él es fluido y se re-deriva sin pedir
> permiso ni avisar.

**Por qué esta regla y no otra.** Es la única que responde a la objeción del
encargo («si todo se re-deriva, el entrenador no puede fiarse de que lo que vio
ayer es lo que el atleta recibe hoy»): **lo que él vio ayer es exactamente lo
que está materializado**, y eso no se mueve solo. Lo fluido nunca lo vio como
compromiso, así que re-derivarlo no rompe ninguna confianza.

Esto además cierra el invariante **F3**, que hoy no comprueba nadie: «vivida» se
deriva de `week_start`, que es la pregunta correcta — no de `status`, que
responde a otra.

## 2.3 Qué pasa con lo que él tocó a mano cuando la semana aún es fluida

Esta es la parte fina, y es donde muere el trinquete.

**PROPUESTA.** Una edición del entrenador sobre una semana **FLUIDA** no crea
una excepción: **entra como intención en el escalón que le corresponde**, y se
re-deriva desde ahí. La cascada E0→E9 del canon
(`NUCLEO-PERIODIZACION.md` §3) ya da el mapa de a qué escalón sube cada gesto:

| Lo que él hace en una semana fluida | Sube a | Persiste en | Efecto |
|---|---|---|---|
| Cambia el % de una zona | E7 | `microcycle_zone_targets` **sin marca manual** | Se re-deriva E8-E9 debajo |
| Mueve un entreno de día | E9 | `periodization_day_preferences` (ver aviso ↓) | Cambia la colocación, no el contenido |
| Cambia el carácter del bloque | E4 | `mesocycles.coach_block_mode` | Se re-deriva E5-E9 |
| Sustituye un entreno concreto | E9 | `workout_assignments` + **sello de la semana** | La semana pasa a FIRME |

> **Aviso sobre la segunda fila, que es el punto flojo de esta propuesta.**
> `coach_week_pattern` es **por ENTRENADOR, no por plan**
> (`20260803161009_coach_week_pattern.sql:25`, clave `coach_id`): es su semana
> tipo por defecto. Lo que el motor obedece de verdad es la **copia por plan**,
> `periodization_day_preferences`, sembrada una vez al crear el plan con
> `ON CONFLICT DO NOTHING` (`coach-week-pattern.ts:265` ← `actions.ts:734`) y
> leída por el scheduler antes que sus heurísticas
> (`session-scheduler.ts:75,436`). **Mover un entreno debe escribir en la copia
> del plan, nunca en la plantilla del entrenador** — si no, arrastraría el cambio
> a todos sus planes futuros sin que él lo pida. **A calibrar**: si además quiere
> promover el cambio a su plantilla, eso es un gesto aparte y explícito.

> **La diferencia con hoy.** Hoy, cualquiera de esos cuatro gestos escribe
> `is_manual_override = true` y saca esa coordenada del motor para siempre.
> En la propuesta, **solo el cuarto** —sustituir el entreno concreto, que es el
> único que no tiene un escalón superior donde expresarse— congela, y congela
> la semana, no la casilla.

**PROPUESTA.** `is_manual_override` **se retira** como concepto. Lo que hoy
significa se reparte en dos cosas que ya existen o son más baratas:

- «esto lo decidió él» → **la intención persistida en su escalón** (ya existe y
  **ya manda sobre el motor** en ocho de once formas, §6.1.b:
  `coach_block_mode`, `coach_dial_overrides`, `mesocycle_discipline_intent`,
  `period_objectives`, `periodization_day_preferences`…).
- «esto no se toca» → **el sello `materialized_at`** (ya existe y ya funciona).

**Norma de limpieza del proyecto**: la retirada va en el mismo paso que el
cableado, con prueba por `git grep`, nunca por fecha.

**HOY · el censo real, contado — y no es pequeño:**

| Alcance | Apariciones | Ficheros |
|---|---|---|
| Código de producción (`.ts`/`.tsx`, sin tests) | **195** | 38 |
| Todo (con tests y migraciones `.sql`) | **511** | 69 |
| **Filas de datos que migrar** | **1** | — |

> **Aviso de honestidad**: esta cifra desmiente una estimación mía anterior de
> «~60 apariciones». **Retirar `is_manual_override` es una obra grande**, no un
> retoque — 195 sitios en producción y 316 más en tests. Lo que es gratis es la
> **migración de datos** (1 fila), no el refactor. Quien planifique N5 (§6.2)
> debe partir de 195, no de 60.

---

# §3 · El lienzo

## 3.1 Qué se pinta, y con qué ya cuenta la BD

**HOY.** `athlete_goal_events` ya tiene **todo** lo que el lienzo necesita
pintar, sin migración:

`event_date` (NOT NULL) · `name` (NOT NULL) · `priority` A/B/C (NOT NULL) ·
`sport` · `distance` · `peak_block_id` · `target_ctl` · `tsb_target_race_day` ·
**`periodization_id` NULLABLE**

**HOY.** Ese `NULLABLE` es la pieza que hace posible el lienzo: **una carrera
puede existir sin plan**, y ya hay 1 evento así de los 25.

**HOY.** El estado del calendario de temporada hoy:

| Medida | Valor |
|---|---|
| Eventos totales | 25 |
| Eventos por atleta | **1** (25 atletas, 1 cada uno) |
| Fechas distintas | 7 |
| Prioridad A / B / C | **23 / 1 / 1** |
| Con `target_ctl` | **0 de 25** |

> **Nadie tiene calendario de temporada.** Y con 23 de 25 eventos en prioridad A,
> la prioridad **existe pero no informa**: si todo es A, nada es A.
> (El encargo decía «2 eventos por atleta, los dos en la misma fecha»; medido,
> es **1 por atleta**. La conclusión no cambia, se refuerza.)

### 3.1.b · Por qué `target_ctl` está vacío en 25 de 25: hay DOS formularios

**HOY.** Se puede dar de alta una carrera por **dos caminos que piden campos
distintos**, y eso —no el olvido— explica el cero absoluto:

| Camino | Dónde | Campos |
|---|---|---|
| **Ficha del atleta** | `components/athletes/athlete-goal-events-card.tsx:407` → `createCoachGoalEvent` | nombre, fecha, deporte, distancia, **prioridad**, **`target_ctl`** (`:571`), **`tsb_target_race_day`** (`:590`, por defecto 20), notas |
| **Al crear/editar el plan** | `upsertPeriodizationGoalEvent` (`lib/periodization/goal-events-actions.ts:192`), usado por `new-periodization-dialog.tsx:539`, `conversational-periodization.tsx:543`, `edit-periodization-dialog.tsx:236` | nombre, fecha, prioridad, deporte, distancia, notas — **y nada más** (`:195-202`) |

> **El camino por el que el entrenador crea planes de verdad es justo el que no
> puede fijar `target_ctl`.** No es que no lo rellene: es que **no se lo
> preguntan**. Por eso el motor ATP cae en su defecto del +10 % en 25 de 25
> (§4.2), y por eso el aviso `ctl_desconocido` tiene 27 filas.

**HOY · defecto conocido en el mismo sitio** (`docs/ui-review/03-periodizacion.md:24`):
el resultado de `upsertPeriodizationGoalEvent` se espera sin comprobar `.ok` en
los dos caminos de creación, así que un fallo se reporta como «Error inesperado
al crear» **después de que el plan ya existe** → riesgo de plan duplicado. El
lienzo tiene que cerrar esto, no heredarlo.

## 3.2 Qué pasa AL PINTAR cada cosa — el antídoto contra el póster

El riesgo que el encargo pide atacar de frente es que **el lienzo sea bonito y
no mande nada**. La defensa no es una promesa de diseño: es que **dos de los
cables ya existen y se pueden enseñar funcionando hoy**.

### Lo que YA manda al pintar una carrera

**HOY · cable 1 — el taper sale de la carrera.**
`taperWeeksForEvent` (`lib/planning/event-windows.ts:321-354`) decide 0-3 semanas
de descarga a partir de **prioridad × distancia × ventana**, y **da forma al
macro** en dos sitios: `lib/methodologies/propose-structure.ts:350-354` y
`lib/periodization/build-default-macro.ts:72`. Prioridad C ⇒ 0 semanas
(`event-windows.ts:327`).

**HOY · cable 2 — el día de la carrera sale del calendario.**
`lib/periodization/reserva-dia-de-carrera.ts` produce tres salidas por semana y
está **cableado en los dos motores de colocación**
(`assign-catalog-workouts.ts:152`, `assign-strength-sessions.ts:44`):

- `diasReservados` — el día del evento sale de los días asignables. *La carrera
  ES la sesión.*
- `diasBlindados` — la víspera del evento objetivo solo admite una activación
  corta Z1/Z2.
- `visperasIntermedias` — la víspera de un B/C no se bloquea, pero si cae algo
  duro **se avisa** (`plan_warnings`, código `vispera_evento_intermedio`).

> **Estos dos cables son la prueba de concepto de que el lienzo puede mandar.**
> No hay que inventar el mecanismo: hay que **extender la lista**.

### Lo que hay que cablear para que el lienzo mande de verdad

**PROPUESTA.** Al pintar cada cosa, esto es lo que debe cambiar y cómo se
comprueba:

| Pintas… | Debe pasar | Prueba de que mandó (test de aceptación) |
|---|---|---|
| **Una carrera A** | Aparece el afinamiento; el bloque anterior se vuelve específico; la semana siguiente es transición | El plan gana ≥1 meso `phase_id=4` y ≥1 `phase_id=5`; el meso previo pasa a `especifico` |
| **Una carrera B/C** | No hay taper (C) o taper corto (B); se reserva el día; se avisa si la víspera es dura | `taperWeeksForEvent(C)=0`; el día sale de `availableDays` |
| **Mueves una carrera** | Todo lo anterior se recoloca; si la ventana ya no da, **se dice antes de guardar** | Aviso `ventana_insuficiente` **antes** del commit, no después |
| **Fijas un objetivo de bloque** | Cambian % de zona y horas del bloque | Ya funciona: `mesocycle-mode-actions.ts` → `recomputeZoneTargetsForDials` → `fillFotoGridCore` |
| **Pintas una fase a mano** | El motor respeta la fase y re-deriva lo de debajo | El meso cambia `phase_id` y E5-E9 se recalculan |

**PROPUESTA · la prueba dura, una sola.** Un test de sistema que pinte **una
carrera A a 20 semanas vista sobre un plan ya derivado** y afirme que el plan
cambió en los cuatro sitios (fase del bloque previo, existencia del taper,
existencia de la transición, día reservado). **Si ese test no existe, el lienzo
es un póster.** Es el criterio de aceptación de toda esta propuesta.

## 3.3 Doce meses frente a dos semanas: un lienzo, dos zooms

**HOY · el punto de partida: no existe ninguna vista de temporada.** La ventana
temporal más ancha que la app sabe pintar es **UN plan, de su `start_date` a su
`end_date`**, y lo hace como la **Foto**: una tabla transpuesta donde **las
semanas son columnas** y se navega con scroll horizontal
(`components/periodization/periodization-foto.tsx:1780`, tabla en `:1845`,
banda de mesociclo con `colSpan` en `:1881`).

Lo que hay alrededor, y que NO es un calendario de temporada:

| Pieza | Qué es de verdad |
|---|---|
| `periodization-timeline.tsx` (639 líneas) | Pila vertical de barras de mesociclo; cada una despliega su semana de 7 días. **No es un gantt** |
| `plan-day-calendar.tsx` (326 líneas) | Vista día a día de **un** plan |
| `season-brief-card.tsx` | «Cuéntame la temporada» es una **caja de texto**, no un calendario |
| `proyeccion-atp-card.tsx:134` | Tarjeta de proyección en la pantalla de análisis del atleta |
| `/periodization` | **Tabla** de planes agrupada por atleta |

> **No hay ninguna superficie que cruce planes, ni que mire más allá de un
> plan.** El lienzo de doce meses es obra nueva de verdad (N1 en §6.2) — es la
> única pieza grande de esta propuesta que no puede reutilizar una pantalla.

**PROPUESTA.** No son dos pantallas, es un eje de zoom con **densidad de
información inversa a la distancia**:

| Zoom | Qué se ve | Qué se puede tocar |
|---|---|---|
| **12 meses** | Carreras por prioridad (A grande, B media, C pequeña), fases como bandas de color, la curva de carga proyectada | Arrastrar carreras, pintar/mover fases, fijar carácter de bloque |
| **Bloque (4-6 semanas)** | Intención por disciplina, % de zona, horas por semana | Los diales, la intención por disciplina, el tipo de semana |
| **2 semanas** | Los entrenos concretos, en su día | Sustituir, mover, editar el entreno |

> **La regla que une los tres zooms**: cuanto más lejos, más intención y menos
> resultado. A doce meses **no hay entrenos que ver** — y eso no es un hueco, es
> lo correcto. El entrenador ya decidió que una semana con plan y sin entrenos
> **no necesita nombre nuevo**: le basta ver la intención de volumen.

## 3.4 El plan por debajo, sin que él lo vea — la cadena NOT NULL

**HOY.** La cadena está confirmada contra la BD, y es dura:

```
workout_assignments.microcycle_id   NOT NULL
  → microcycles.mesocycle_id        NOT NULL
    → mesocycles.periodization_id   NOT NULL
      mesocycles.phase_id           NOT NULL   (sin default)
      mesocycles.start_date         NOT NULL   (sin default)
      mesocycles.end_date           NOT NULL   (sin default)
      mesocycles.order_index        NOT NULL   (sin default)
```

**Para colocar un entreno hace falta un plan entero por encima.** El entrenador
no puede planificar solo la semana que viene, tal y como dice el encargo.

**PROPUESTA.** **No se toca la cadena.** Se crea el andamio por debajo, en
silencio. Tres razones para no migrar a NULLABLE:

1. La cadena NOT NULL es la que hace baratas las consultas y el `scopeIds` de
   las pasadas (`foto-fill-core.ts:920-924`).
2. Aflojarla convierte cada lectura del motor en un caso con `null` — es
   contagioso.
3. **No hace falta**: lo que molesta no es que el plan exista, es que **el
   entrenador tenga que construirlo a mano antes de pintar nada**.

**PROPUESTA · el andamio.** Al pintar la primera carrera de un atleta sin plan:

1. Se crea la `periodization` con la ventana derivada de la carrera (E1) —
   `methodology_id` puede ir nulo, ya es nullable **HOY**.
2. Se crean los `mesocycles` que la cascada proponga (E2-E3), con `phase_id`,
   fechas y `order_index` derivados — nunca inventados.
3. Se crean los `microcycles` de toda la ventana, **todos sin
   `materialized_at`**: existen, tienen intención, y no tienen ni un entreno.
4. Se enlaza el evento (`periodization_id`), que hasta ese momento era nulo.

Coste: **380 microciclos para 29 planes** es lo que ya hay hoy; una temporada de
52 semanas son **52 filas de microciclo** y cero asignaciones. El andamio es
barato precisamente porque **no materializa nada**.

**HOY · la pieza que ya hace esto.** `createPeriodization`
(`app/(app)/periodization/actions.ts:185`) ya ejecuta esa secuencia completa
—incluido `proposeBlockObjectives`, el insert de mesos/micros y
`mesocycle_discipline_intent`—; la batería la recorre entera
(`scripts/eval/build-plans-v2.ts:1-30`). **Lo que falta no es la función: es
llamarla desde el gesto de pintar una carrera en vez de desde un diálogo de
alta.**

---

# §4 · Las cargas: de informar a restringir

## 4.1 Dónde está hoy el motor ATP — medido, no supuesto

**HOY.** `lib/planning/proyeccion-atp.ts` (453 líneas, puro) calcula:
CTL objetivo (`:268-273`), rampa segura y su exceso (`:279-298`), TSS inverso
(`:301-305`), ventana de evento (`:308-312`), tipos de semana (`:331`), un
**régimen** (`rampa | sostener | mantenimiento`, `:256-265`) y una lista
ordenada de avisos (`:334-417`).

**HOY.** El grafo de llamadas completo es de **tres saltos y muere en una
pantalla**:

```
proyeccion-atp.ts
  → lib/planning/fetch-proyeccion-atp.ts     (solo LEE; ni un insert/update)
    → app/(app)/athletes/[id]/analysis/page.tsx:123
      → components/athletes/proyeccion-atp-card.tsx  (import de SOLO TIPOS)
```

**Nada bajo `lib/periodization/`, `lib/methodologies/`, `app/api/ai/*` ni
`scripts/eval/` lo importa.** No escribe en BD y no realimenta la generación.

**HOY.** Su propio commit de alta ya lo dijo, hace tres semanas
(`020527b`, 2026-08-30):

> «estaba cableada la mitad que AVISA y muda la que RESPONDE — y el objetivo lo
> pone el default en 25 de 25 eventos»

**HOY.** Y el `regimen` es la prueba más clara: se calcula, y **no cambia nada
aguas abajo** — `deriveCtlObjetivo` y `computeTssInverse` corren idénticos sea
cual sea (`:268`, `:301`). El fichero lo confiesa en `:69-74`: *«Este umbral hoy
NO lo obedece el motor… hoy el motor hace build normal cuando CTL_obj < CTL_act»*.

## 4.2 `target_ctl` vacío: qué pasa hoy y qué proponer

**HOY.** 25 de 25 eventos con `target_ctl` NULL. No falla ni se calla: cae en un
**defecto declarado con procedencia**
(`lib/planning/ctl-objetivo.ts:149-152`):

- `ctl_objetivo = round(ctl_actual × 1,10)` — **+10 %**
- `objetivo_procedencia = "defecto"` (`proyeccion-atp.ts:274-276`)
- aviso `sin_objetivo` (`:387-394`)
- `rampa_pedida = null`, `dentro_del_cap = true` por cortocircuito (`:286-288`)

**Esto está BIEN hecho y hay que conservarlo**: el patrón «defecto + procedencia
+ aviso» es justo lo que el canon pide en G1/G2, y aquí sí se cumple.

**HOY · la causa raíz no es el olvido, es el formulario.** Como se ve en §3.1.b,
el camino por el que se crean los planes (`upsertPeriodizationGoalEvent`) **ni
siquiera acepta `target_ctl`**. El campo solo existe en la ficha del atleta.

**PROPUESTA.** No rellenar `target_ctl` con un número inventado por el sistema.
Tres movimientos, en este orden:

1. **Que el lienzo lo pregunte cuando importa.** Al pintar una carrera **A**,
   ofrecer el CTL objetivo con el +10 % ya puesto y **marcado como propuesta del
   sistema**. Si él lo acepta, `procedencia` pasa a `"coach"` y el número deja
   de ser un defecto silencioso. *Esto exige antes unificar los dos formularios
   de §3.1.b — que es trabajo de un rato y arregla el cero de 25/25.*
2. **Dejarlo nulo en B y C.** Una B no merece una pregunta.
3. **Hacer visible el aviso `ctl_desconocido`** donde él planifica, no solo en la
   pantalla de análisis. **HOY** ese aviso ya se emite y hay **27 filas** de él en
   `plan_warnings`.

## 4.3 Cómo pasa el motor de informar a restringir

**PROPUESTA.** La conexión que falta es **una sola**, y va del ATP a la cascada
en el escalón E6 (horas):

```
HOY:   evento → E1 ventana → E2 taper → … → E6 horas (presupuesto del coach)
                                                ▲
                                     proyeccion-atp ──✗ (muere en una pantalla)

PROPUESTA: evento → E1 → E2 → … → E6 horas ← rampa segura del ATP como TECHO
                                        │
                                        └→ si el techo < lo que la carrera pide:
                                           ventana_insuficiente ANTES de guardar
```

**PROPUESTA.** Tres cables, de menor a mayor riesgo:

| # | Cable | Qué hace | Riesgo |
|---|---|---|---|
| **1** | `rampCapPerWeek` como **techo** de la subida de horas semana a semana en E6 | La rampa deja de ser un aviso y pasa a ser un límite | Bajo — la función ya existe y ya se usa para avisar (`coach-metrics.ts:207`) |
| **2** | `regimen` manda sobre el carácter del bloque | `mantenimiento` ⇒ mesos `phase_id=6`, no `base` | Medio — cambia la forma del macro |
| **3** | `computeTssInverse` siembra el volumen del bloque | El presupuesto sale de la carrera, no del formulario | Alto — toca E6 entero |

**El 1 es el que hay que hacer primero** y probablemente el único de los tres que
entra en el camino corto: convierte «te aviso de que te pasas» en «no te dejo
pasarte sin decírtelo», que es literalmente lo que pide el encargo.

**HOY · la buena noticia sobre «decirlo ANTES».** El mecanismo existe y ya
dispara:

| Aviso | Filas hoy | Qué dice |
|---|---|---|
| `ctl_desconocido` | 27 | No sé de dónde parte |
| `ventana_insuficiente` | 6 | **La ventana no da para esta carrera** |
| `volumen_recortado` | 5 | Hubo que recortar |
| `frecuencia_recortada` | 5 | |
| `volumen_fuera_de_banda` | 4 | |
| `sin_evento` | 2 | |
| `sin_taper_train_through` | 2 | |

`ventana_insuficiente` se calcula en `proyeccion-atp.ts:324`
(`prioridad !== "C" && semanas_descarga === 0`) y se emite en
`plan-warnings.ts:307`. **Lo que falta no es el cálculo ni el aviso: es
enseñarlo en el momento de pintar, no después de generar.**

---

# §5 · Varias carreras A en doce meses

## 5.1 El motor asume UNA punta. Demostrado por dos vías.

**HOY · vía 1 — el motor no puede ni ver una lista.** `ProyeccionAtpInput`
(`proyeccion-atp.ts:114-133`) recibe escalares `prioridad`, `distancia`,
`semanas`. No hay un array de eventos en todo el fichero.

**HOY · vía 2 — el selector coge una y tira el resto.**
`lib/planning/fetch-proyeccion-atp.ts:127-132`:

```ts
const futuras = filas
  .filter((e) => e.event_date >= hoy)
  .sort((a, b) => a.event_date.localeCompare(b.event_date));
return futuras.find((e) => e.priority === "A") ?? futuras[0] ?? null;
```

La A futura más cercana gana; **una segunda A más adelante no se mira nunca**, y
una B anterior también se descarta.

**HOY · vía 3 — el plan tiene UN evento objetivo, por diseño.**
`selectPlanTargetEvent` (`lib/periodization/resolve-target-event.ts:99`) devuelve
`T | null` — **uno**. De él salen la banda de distancia y la modalidad con las
que se siembra todo (`NUCLEO-PERIODIZACION.md` §3, escalón E0).

## 5.2 Transición post-A y mantenimiento: el vocabulario existe, y está vacío

**HOY.** Las seis fases están en la BD, y dos de ellas son exactamente las que
este caso necesita:

| `phase_id` | `code` | Mesociclos que la usan |
|---|---|---|
| 1 | `base` | 32 |
| 2 | `especifico` | 26 |
| 3 | `pico` | 28 |
| 4 | `descarga` | 26 |
| **5** | **`transicion`** | **0** |
| **6** | **`mantenimiento`** | **6** |

**HOY.** El traductor a modo de bloque también existe
(`lib/periodization/block-modes.ts:260-261`): `transicion / recovery → descarga`
(*«recorte profundo de volumen»*).

> **`transicion` tiene CERO mesociclos en toda la BD.** No porque esté rota, sino
> porque **es inalcanzable**: el macro se construye hacia atrás desde una única
> carrera A y termina en ella. En un macro de una sola punta **no hay «después»**.

**HOY.** Y la transición post-A no está en el ATP: `proyeccion-atp.ts` se detiene
en el evento; reporta `ventana.recovery_days` (`:175`) y no asigna ni una semana
posterior. La doctrina sí está escrita, en el constructor del macro
(`build-default-macro.test.ts:334`, *«la transición es POST-carrera»*).

## 5.3 Qué aguanta y qué no

| Capa | ¿Multi-evento? | Prueba |
|---|---|---|
| **Reserva de día de carrera** | ✅ **SÍ** — ya trata objetivo + B/C intermedios | `reserva-dia-de-carrera.ts` (3 salidas) |
| **Avisos** | ✅ Parcial — `vispera_evento_intermedio` existe | `plan-warnings` |
| **Taper** | ❌ Una sola punta | `taperWeeksForEvent`, un evento |
| **Banda / modalidad** | ❌ Una sola | `selectPlanTargetEvent` → `T \| null` |
| **Proyección de carga** | ❌ Una sola | `fetch-proyeccion-atp.ts:127-132` |
| **Transición post-A** | ❌ Inalcanzable | `phase_id=5`: 0 filas |

> **El motor es de dos velocidades**: la colocación por día ya sabe de varias
> carreras; la forma del plan (banda, taper, carga) asume una.

**PROPUESTA.** Un macro de doce meses es **una secuencia de arcos**, no un arco.
Cada carrera A abre un arco y lo cierra:

```
[A₁ ……… pico → descarga → CARRERA A₁] → transición → [base → … → A₂]
                                          ▲
                        DOCTRINA: si CTL_objetivo(A₂) ≤ CTL_actual tras A₁,
                        el arco intermedio es MANTENIMIENTO, no base
```

**DOCTRINA** (memoria del proyecto, `reference_trainingpeaks_atp_periodization`):
taper por tier, transición post-A, y **mantenimiento cuando CTL_obj ≤ CTL_act**.
Varias A en doce meses es exactamente ese caso.

**PROPUESTA · el cambio mínimo que lo abre.** Sustituir «el evento objetivo» por
«**el evento objetivo DE ESTE MESOCICLO**»: cada arco tiene su A, y
`selectPlanTargetEvent` se llama **por arco** en vez de por plan. No hay que
reescribir el motor: hay que llamarlo N veces con ventanas distintas, y sembrar
el arco intermedio con `phase_id=5` (transición) y `phase_id=6` (mantenimiento)
según el `regimen` del ATP (§4.3, cable 2). **A calibrar**: cuántas semanas de
transición por distancia de la A que acaba de correrse.

---

# §6 · Qué se reusa y qué es nuevo de verdad

Aquí el encargo pide dureza. La conclusión es incómoda para la propuesta y buena
para el proyecto: **esto es mayoritariamente cableado**.

## 6.1 Construido, probado y APAGADO o desconectado

| Pieza | Estado **HOY** | Qué falta |
|---|---|---|
| **Horizonte de materialización** | **Completo, 451 líneas, con tests, APAGADO** | Encender la bandera |
| `microcycles.materialized_at` | **En BD y correcto en 360/360** | Nada |
| `materializacion-automatica.ts` | Claim atómico (`:414-431`), rollback (`:439-450`), traza en `plan_warnings` (`:378-383`), idempotente, probado a dos pestañas | La bandera |
| UI del horizonte | `materializacion-al-abrir.tsx`, `estado-semana.tsx:271` (`HorizonteNota`), integración en rejilla y timeline | La bandera |
| **Motor ATP** | 453 líneas, puro, con tests | **Un cable a E6** (§4.3) |
| `ventana_insuficiente` | Se calcula y se emite; 6 filas | Enseñarlo al pintar |
| Defecto de CTL con procedencia | `+10 %`, `procedencia`, aviso | Preguntarlo en A |
| `reserva-dia-de-carrera` | **Cableado en los dos motores** | Nada |
| `taperWeeksForEvent` | **Da forma al macro** | Nada |
| Fases `transicion` / `mantenimiento` | En BD; traductor a modo de bloque | Que el macro las emita |
| `season-brief.ts` | Contrato **«propone-no-pisa»** completo, con diff que él revisa | Aplicarlo al lienzo |

### 6.1.b · La capa de intención, separando lo que MANDA de lo que DECORA

Esto importa porque §2.3 propone que la edición del entrenador «suba a su
escalón»: hay que saber qué escalones existen de verdad.

| Intención | Filas hoy | ¿Restringe la generación? | Sobre qué |
|---|---|---|---|
| `mesocycles.coach_block_mode` | 59/114 | ✅ **Sí** — 3 mandos: multiplicador de horas (1,12 / 0,88 / 0,67), dial volumen↔intensidad y sesgo de calidad por distancia (`block-modes.ts:43-51,165-167,186`) | `microcycle_zone_targets` |
| `coach_dial_overrides` | 4 | ✅ **Sí** — 3 diales: `volume_vs_intensity` (que además mueve el presupuesto de horas, `seed-plan-volume-core.ts:365-376`), `progresion_base_vs_especifico`, `limiter_emphasis` (`zone-emphasis.ts:298-306`). Alcance: **plan entero**, no por bloque | `microcycle_zone_targets` |
| `mesocycle_discipline_intent.quality_emphasis` / `.quality_band` | 149 | ✅ **Sí** — multiplican la frecuencia de calidad por disciplina (`discipline-intent-bias.ts:70,104`) | `microcycle_zone_distribution` (nº de sesiones), **no** el % de tiempo (`:44-47`) |
| `mesocycles.coach_limiter_discipline` | — | ✅ Sí (`foto-fill-core.ts:347,548`) | sesgo de zona del bloque |
| `mesocycles.loading_pattern` · `weekly_hours_target` | — | ✅ Sí | onda de carga / presupuesto |
| `period_objectives` | — | ✅ Sí, **solo si `status='accepted'`** — el delta **reemplaza** los pesos de zona (`objetivo-de-periodo.ts:40`) | `microcycle_zone_targets` |
| `coach_week_pattern` | 7 | ✅ Sí, **indirecto**: se copia a `periodization_day_preferences` al crear el plan (`coach-week-pattern.ts:265` ← `actions.ts:734`, con `ON CONFLICT DO NOTHING`) y el scheduler lo obedece **antes** que sus propias heurísticas (`session-scheduler.ts:75,436`) | colocación por día |
| `mesocycles.coach_block_objective` | **0/114** | ❌ **Decoración** — se pinta (`periodization-foto.tsx:1866`) y se le pasa al LLM (`lib/mcp/plan.ts:213`); el motor determinista **no lo lee** | — |
| `mesocycle_discipline_intent.intent_text` | — | ❌ Decoración — texto libre, solo se muestra | — |
| Énfasis de `gimnasio` | — | ❌ **No cableado** — punto de enganche declarado y vacío (`strength-volume.ts:92`) | — |
| `periodizations.preferences_text` | — | ❌ Solo LLM; el motor nunca lo lee | — |

> **Buena noticia para §2.3**: de once formas de expresar intención, **ocho ya
> mandan sobre el motor**. El escalón al que subir cada gesto del entrenador ya
> existe casi siempre — lo que falta es que la UI lo ofrezca en vez de ofrecer
> una edición directa de la casilla.
>
> **Aviso**: `coach_week_pattern` es **por entrenador**, no por plan. Es su
> semana tipo por defecto, y eso lo hace la pieza ideal para «mover un entreno de
> día» de §2.3 — pero cambiarla afecta a los planes futuros, no al actual.

**HOY · el detalle de la bandera.** `MOTOR_HORIZONTE_MATERIALIZACION`
(`lib/periodization/doctrina-horizonte.ts:47`) por defecto **false** (`:50-55`).
No está en ningún `.env*`, ni en `vercel.json`. **El único sitio del repo que la
enciende es `.claude/launch.json:56`**, un perfil de desarrollo en el puerto
3005. Horizonte por doctrina: **2 semanas** (`:67`), que es justo lo que el
entrenador pidió.

**HOY · el precio que ya está documentado.** No hay cron y no puede haberlo:
`materializacion-automatica.ts:13-40` lo razona — un cron no tiene `auth.uid()`
(RLS lo bloquea) y la service-role key está prohibida en el runtime por un test
guardián (`lib/supabase/no-service-role-in-runtime.test.ts`). La materialización
corre **en la sesión del entrenador al abrir el plan**, con el precio escrito en
`:36-40`: **si nadie abre el plan, no se materializa nada.**

## 6.2 Lo que de verdad es nuevo

Solo cinco cosas, y solo dos son grandes:

| # | Nuevo | Tamaño |
|---|---|---|
| **N1** | **La pantalla del lienzo** a 12 meses (carreras, fases, curva) | **Grande** — no existe nada parecido; la vista más ancha de hoy es un plan (§3.3) |
| **N2** | **El macro multi-arco**: N carreras A ⇒ N arcos con transición entre ellos | **Grande** — toca E0-E3 |
| N3 | El cable ATP → E6 (rampa como techo) | Pequeño |
| N4 | Crear el andamio al pintar la primera carrera | Pequeño — `createPeriodization` ya hace el trabajo |
| **N5** | Retirar `is_manual_override` y sustituirlo por el sello | **Grande** — **195 apariciones en 38 ficheros** de producción (511 con tests), 4 tablas. Gratis solo en datos: **1 fila**. Arrastra el `source='coach_manual'` muerto y los 4 agujeros de §1.1.E |

> **Proporción honesta**: de las cinco piezas nuevas, **dos son pequeñas** (N3,
> N4) y **tres son grandes** (N1, N2, N5). Todo lo demás —el horizonte entero, el
> sello, el motor ATP, los avisos, la reserva de día de carrera, el taper, las
> fases de transición y mantenimiento, y ocho de las once formas de intención—
> **ya está construido y solo hay que enchufarlo o encenderlo**.
>
> Dicho sin adornos: **el camino corto (§8.1) es casi todo cableado; el camino
> completo no lo es.** N5 en particular son 195 sitios de producción. Conviene no
> venderlo como un retoque.

---

# §7 · Qué NO hace esta propuesta

Para que no se lea como más de lo que es:

1. **No toca la cadena NOT NULL.** El plan sigue siendo obligatorio; solo deja de
   ser un trámite del entrenador (§3.4).
2. **No cambia la doctrina.** Ni zonas, ni escalera, ni descanso, ni
   calentamientos. Los parámetros de doctrina los calibra él, no el código.
3. **No mete IA en la planificación.** La cascada E0-E9 es determinista y sigue
   siéndolo. El copiloto propone, como hoy.
4. **No resuelve el invariante E7** (mover a mano no valida nada). Lo hace
   *posible* al quitar el blindaje (§1.1.F), pero la llamada al auditor desde
   `moveAssignment` es otra obra.
5. **No construye un cron de materialización.** Está descartado con razones en el
   propio repo, y esta propuesta lo respeta: se materializa al abrir el plan.
6. **No resuelve los ~44 defaults silenciosos** (invariante G1).
7. **No inventa `target_ctl`.** Propone preguntarlo en las A y dejarlo nulo en el
   resto (§4.2).
8. **No promete que una carrera pintada arregle un plan ya vivido.** Lo vivido es
   inmutable por diseño (§2.2).

---

# §8 · El camino más corto a algo usable

Separado de lo completo, como pide el encargo. **Lo mínimo que le sirva la semana
que viene.**

## 8.1 El camino corto — cinco pasos, ninguno de obra nueva

| # | Paso | Por qué es barato | Qué gana él |
|---|---|---|---|
| **C0** | **Unificar los dos formularios de alta de carrera** (§3.1.b, H3) | Es añadir dos campos a `upsertPeriodizationGoalEvent`; la validación ya existe en el otro camino | Puede fijar `target_ctl` desde donde planifica. Es requisito de C3 y C4 |
| **C1** | **Encender `MOTOR_HORIZONTE_MATERIALIZACION`** en un plan de prueba | Es una variable de entorno. El código está completo y probado; el perfil de dev ya existe (`.claude/launch.json:56`) | El plan deja de escribir 52 semanas de entrenos. Ve semanas con intención y sin entrenos, que es el lienzo en miniatura |
| **C2** | **Dejarle pintar varias carreras** en el calendario del atleta, con prioridad real | `athlete_goal_events` ya lo admite entero, con `periodization_id` nullable | Por fin hay calendario de temporada. Hoy tiene 1 evento por atleta y 23 de 25 en A |
| **C3** | **Enseñar `ventana_insuficiente` y `ctl_desconocido` al pintar**, no después de generar | Los dos avisos ya se calculan y ya se persisten (6 y 27 filas) | «Si la rampa no da, se dice ANTES» — con el mecanismo que ya existe |
| **C4** | **Rampa como techo** en E6 (§4.3, cable 1) | `rampCapPerWeek` ya existe y ya se usa para avisar | El motor ATP deja de informar y empieza a restringir |

> **C0 + C1 + C2 + C3 son dos campos, una variable de entorno, datos y una
> pantalla de avisos. Ni un motor nuevo.** Y al final de ese camino el
> entrenador ya puede hacer lo que pidió:
> poner sus carreras en el calendario y planificar poco a poco, con el sistema
> materializando solo 1-2 semanas por delante.

**Riesgo conocido de C1, y su mitigación.** Si nadie abre el plan, no se
materializa nada (`materializacion-automatica.ts:36-40`). Para el entrenador que
entra a diario no es un problema; **para el atleta sí lo sería** si el plan se
quedara sin semanas. **PROPUESTA**: no encenderlo para todos hasta que haya una
señal de «este plan lleva N días sin abrirse» — **a calibrar**, y probablemente
tan simple como mirar `max(materialized_at)` contra hoy.

## 8.2 El camino completo, después

| Orden | Pieza | Depende de |
|---|---|---|
| 1 | Retirar `is_manual_override` → sello (§2.3) | C1 |
| 2 | Andamio al pintar la primera carrera (§3.4) | C2 |
| 3 | El lienzo a 12 meses, con sus tres zooms (§3.3) | C2 |
| 4 | Macro multi-arco + transición + mantenimiento (§5.3) | 3 |
| 5 | `regimen` manda sobre el carácter del bloque (§4.3, cable 2) | 4 |
| 6 | `computeTssInverse` siembra el volumen (§4.3, cable 3) | 5 |

## 8.3 El criterio de aceptación, repetido porque es el que importa

> **El test de §3.2**: pintar una carrera A a 20 semanas vista sobre un plan ya
> derivado y comprobar que el plan cambió en cuatro sitios — fase del bloque
> previo, taper, transición, día reservado.
>
> **Sin ese test, esto es un póster.** Con él, el lienzo manda.

---

# §9 · Hallazgos colaterales — defectos encontrados al medir

Esto **no forma parte de la propuesta** y vale aunque se descarte entera. Son
cosas que salieron al comprobar lo anterior y que nadie estaba mirando.

| # | Hallazgo | Dónde | Gravedad |
|---|---|---|---|
| **H1** | `updateMesocycle` cambia `start_date`/`end_date` del bloque **sin re-fechar `microcycles.week_start`** → el bloque queda desincronizado de sus semanas en silencio. El camino estructural sí lo hace bien (`mesocycle-structure-actions.ts:196-199`) | `actions.ts:948-1001` | **Alta** — corrompe la correspondencia bloque↔semana |
| **H2** | `microcycle_zone_targets.source` admite `'coach_manual'` y **nada lo escribe nunca**. Una edición del coach deja `source='methodology'` apuntando a una metodología que ya no sigue — el bug de «el cumplimiento se mide a sí mismo» que la propia migración decía venir a arreglar | `20260813140616…sql:28,48` vs `seed-zone-targets.ts:213,299` | **Alta** — falsea la medida de cumplimiento |
| **H3** | El alta de carrera **desde el plan** no acepta `target_ctl` ni `tsb_target_race_day`; el alta desde la ficha sí. Causa raíz del 0 de 25 | `goal-events-actions.ts:195-202` vs `athlete-goal-events-card.tsx:571,590` | Media |
| **H4** | `upsertPeriodizationGoalEvent` se espera sin comprobar `.ok` en los dos caminos de creación → el error sale **después** de crear el plan, con riesgo de plan duplicado | `docs/ui-review/03-periodizacion.md:24` | Media — ya documentado, sin cerrar |
| **H5** | `docs/bd/DATABASE_SCHEMA.md:118,120` no lista `is_manual_override` en `microcycle_zone_distribution` ni en `workout_assignments`, aunque existe en las cuatro tablas. El doc está caducado en 2 de 4 | `docs/bd/DATABASE_SCHEMA.md` | Baja — pero es justo el doc que leen los agentes |
| **H6** | El fallback «sin columna» de la rejilla hace **borrado incondicional**: si por lo que sea la columna no se ve, se pierden todos los overrides de golpe | `foto-fill-core.ts:206-211` | Baja hoy (la columna existe), alta si se repite el patrón |
| **H7** | `microcycle_zone_distribution.is_manual_override` **no está** en el inventario de `fn_protected_microcycle_ids`: una casilla de rejilla editada a mano no aborta un recommit | `20260812072301…sql:128-148` | Media |

**H1 y H2 merecen arreglo con independencia de todo lo demás.** Ninguno de los
dos depende de que se apruebe esta propuesta.

---

## Apéndice · Todo lo medido el 2026-09-21

Para que cualquiera pueda refutarlo sin volver a medir.

**Trinquete**

| Tabla | Filas | Manuales |
|---|---|---|
| `workout_assignments` | 2.717 | **1** |
| `microcycle_zone_targets` | 2.191 | 0 |
| `microcycle_zone_distribution` | 2.549 | 0 |
| `microcycle_plan_volume` | 888 | 0 |

**Naturaleza del corpus**

- 29 periodizaciones · **29 de banco de pruebas** · creadas 2026-08-21 → 09-21
- 28 atletas · **27 de banco**
- 2.716 de 2.717 asignaciones **en el pasado**; 1 futura; 0 más allá de 2 semanas
- Procedencia: `scripts/eval/build-plans-v2.ts`

**Forma del plan**

- 114 mesociclos · 380 microciclos · 13,1 semanas de media (mín. 4, máx. 24)
- **7,15 entrenos por semana** ⇒ una temporada de 52 semanas son **~372 filas**.
  *Ese es el coste real de re-derivar una temporada entera.*

**Eventos**

- 25 eventos · **1 por atleta** · 7 fechas distintas
- Prioridad: **23 A · 1 B · 1 C**
- `target_ctl`: **0 de 25**
- `periodization_id` nulo: 1 de 25

**Intención ya en uso**

| Tabla / columna | Filas |
|---|---|
| `mesocycle_discipline_intent` | 149 |
| `mesocycles.coach_block_mode` | 59 de 114 |
| `mesocycles.coach_block_objective` | **0 de 114** |
| `coach_week_pattern` | 7 |
| `coach_dial_overrides` | 4 |

**Sello y fases**

- `materialized_at`: 360 de 388 microciclos; correlación con entrenos **360/360**
- `phase_id=5` (transición): **0 mesociclos** · `phase_id=6` (mantenimiento): 6

**Avisos vivos en `plan_warnings`**

`ctl_desconocido` 27 · `bloque_sin_escalera` 25 · `brecha_nivel` 19 ·
`calendario_ajustado` 8 · **`ventana_insuficiente` 6** · `frecuencia_recortada` 5 ·
`volumen_recortado` 5 · `volumen_fuera_de_banda` 4 · `nivel_asumido` 3 ·
`horas_asumidas` 3 · `dias_asumidos` 3 · `sin_evento` 2 ·
`sin_taper_train_through` 2 · `dias_entreno_recortados` 1 · `dial_fuera_doctrina` 1
