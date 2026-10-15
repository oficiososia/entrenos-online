# El plan de temporada del grupo — diseño (fase 2, sin código)

> Estado: **construido el 13-oct-2026** (decisiones del dueño D1-D9 abajo,
> todas como la recomendación salvo D8, que es más exigente). Migración
> `20261013200100_plan_del_grupo.sql`, SIN APLICAR, que va encima del arreglo
> de RLS de main `20261013090000_grupos_rls_sin_recursion.sql` (usa su
> `fn_grupo_del_entrenador`). Lo que se construyó y en
> qué se apartó de este diseño, en [§11](#11--lo-construido-13-oct-2026).
> La fase 1 (grupos, pertenencia, herencia de ciclo y carreras, resolvedor
> único) está en `lib/grupos/` y en la migración
> `20261012400000_grupos_de_atletas.sql` (sin aplicar).
> Las decisiones que tiene que tomar el dueño van marcadas **[D1]…[D9]** y
> reunidas al final.

## 0 · Lo que ya está decidido (no se vuelve a abrir)

- Un atleta está en **un** grupo o en ninguno.
- El grupo decide y el atleta hereda: ciclo de recuperación, carreras A/B/C,
  **plan de temporada**, días y horas de referencia.
- Precedencia única: **excepción explícita del atleta → grupo → ficha**. «Al
  generar y al progresar, si está en un grupo, manda el grupo.» El resolvedor
  es uno: `lib/grupos/quien-manda.ts`. El plan del grupo no inventa otro.
- **Vínculo vivo**: un cambio del plan del grupo llega a todos, **salvo a lo que
  el entrenador tocó a mano en un atleta**, y de esos casos se avisa.
- Lo pasado nunca se toca. Todo es deshacible. Nada de LLM aquí.

## 1 · Qué hay ya y se reutiliza

| Pieza que existe | Dónde | Qué aporta al plan del grupo |
|---|---|---|
| Clonar un plan a otro atleta **adaptando el nivel** | `clone-periodization-actions.ts` + `lib/periodization/clone-level-adaptation.ts` | La operación «este entreno, al nivel de ESTE atleta»: misma familia, misma coordenada (disciplina × zona), nivel del destino; si no hay equivalente, deja el original y avisa (`levelGapWarning`). Es el corazón de «llegar a cada atleta a su nivel». |
| Duplicar semanas con progresión | `lib/periodization/duplicar-semanas.ts`, `proyectar-semana.ts`, `duplicate-week.ts` | Subir peldaños desde la semana base, reiniciar al cambiar de bloque, techo de la escalera, garantía de descarga. Es lo que convierte «peldaño relativo» en un entreno concreto. |
| Guarda de semanas del entrenador | `lib/periodization/semanas-del-entrenador.ts` | El motor no escribe en una semana que tiene algo del entrenador (`is_manual_override`). El plan del grupo tiene que respetar la misma regla y **ampliarla** (ver §4). |
| Lotes de deshacer | `lib/periodization/lotes-deshacer.ts` (`conLote`, `deshacerLote`, tabla `lotes_automaticos`, sin aplicar) | Foto antes/después de una pasada y «Deshacer» exacto. Cada propagación del grupo a un atleta es una pasada más. |
| Pasado intocable | `isWeekLived` (`plan-temporal-state.ts`), estados `completed/skipped` | Ninguna propagación escribe en días vividos ni en lo hecho/saltado. |
| Progreso por familia del atleta | `athlete_family_progress` (`current_level` 1..10 por familia) | El peldaño en el que está cada atleta en cada escalera: el ancla del «peldaño relativo». |
| Niveles por disciplina | `athlete_discipline_levels` | El nivel (fila de la matriz) de cada atleta. |
| Alta del plan y mesociclos desde la carrera | `createPeriodization`, `buildMesocycleStructure`, `build-default-macro.ts` | La estructura de bloques del grupo sale de la carrera A del grupo, con el ciclo del grupo (fase 1 ya lo resuelve así). |

## 2 · Cómo vive el plan del grupo

### 2.1 Dos capas: estructura y huecos

1. **Estructura** (bloques y semanas): la misma de cualquier plan —
   mesociclos, microciclos, tipo de semana— calculada desde la carrera A del
   grupo y su ciclo.
2. **Huecos**: lo que el entrenador pone en cada día de la semana del grupo.
   Un hueco es **una coordenada de su doctrina, no un entreno concreto**:

   | Campo del hueco | Ejemplo | Para qué |
   |---|---|---|
   | semana (índice en el plan) y día (1..7) | semana 5, jueves | cuándo |
   | disciplina | carrera | qué |
   | familia / escalera | «series de umbral en llano» | qué tipo de trabajo |
   | **peldaño relativo** | +2 sobre el peldaño de partida del bloque | cuánto, sin decir a qué nivel |
   | entreno de referencia (opcional) | el que él eligió al poner el hueco | lo que ve en la vista del grupo y el contenido si la familia no resuelve |
   | fijado (sí/no) | — | «este entreno exacto para todos», sin resolver por nivel (p. ej. un test) |
   | notas | «en pista» | se copian tal cual |

   Para cada atleta: `entreno = resolver(hueco, nivel del atleta en la
   disciplina, su peldaño en esa familia)`, con las piezas de §1 (clonar
   adaptando nivel + proyectar peldaño). Subir a un atleta de N4 a N5 en
   carrera regenera **solo sus** huecos futuros no tocados, sin tocar el grupo.

**[D1] ¿Huecos en coordenadas o filas concretas?** Recomendación:
coordenadas (familia + peldaño relativo), con la opción «fijado» por hueco.
La alternativa —el plan del grupo es un plan normal con entrenos concretos y
cada atleta es un «clon adaptado» que se rehace— es más rápida de construir
(es clonar en bucle), pero no sabe qué significaba cada entreno: al cambiar el
nivel de un atleta no puede volver a resolverlo, y al propagar un cambio
compara entrenos, no intenciones.

### 2.2 Dónde se guarda

**[D2] El plan del grupo, ¿es una periodización con dueño grupo o tablas
propias?**

- **Opción A (recomendada): una `periodizations` con `group_id`** y
  `athlete_id` nulo (mismo patrón que las carreras de la fase 1: una fila es
  de un atleta o de un grupo). Reutiliza mesociclos, microciclos, tipos de
  semana, la Foto y el alta. Los huecos van en una tabla nueva
  `group_plan_slots` colgando de `microcycles`. Coste: los lectores de
  `periodizations` que asumen atleta (muchos) tienen que filtrar
  `athlete_id is not null` —censarlos antes, como se hizo con
  `athlete_goal_events`—.
- Opción B: tablas propias (`group_plans`, `group_plan_weeks`,
  `group_plan_slots`). Aísla del motor, pero **duplica el concepto
  «plan/bloque/semana»**, justo el miedo del dueño.

### 2.3 Qué se guarda por atleta

Nada de un «plan paralelo»: cada atleta del grupo tiene **su periodización
normal** (la que ya ve y usa toda la app), con un vínculo:

- `periodizations.group_plan_id` → de qué plan de grupo deriva (null = plan
  propio).
- En cada `workout_assignments` derivado de un hueco:
  - `group_slot_id` → el hueco del que sale;
  - `group_plan_version` → la versión del plan del grupo que lo produjo;
  - `desvinculado_en` (timestamp, null = sigue vivo) → **«tocado a mano»**.

Así el atleta sigue teniendo un calendario normal (la app del atleta, la
exportación, intervals.icu, el emparejado con Strava no cambian), y el vínculo
es una columna, no una copia.

## 3 · «Tocado a mano»: cómo se marca

Se marca `desvinculado_en = now()` en la fila del atleta cuando el entrenador,
**en la vista de ese atleta**, hace cualquiera de estas cosas sobre una fila
con `group_slot_id`:

| Acción | Camino que ya existe | Marca |
|---|---|---|
| Editar el entreno o su estructura | `updateAssignment`, `editAssignmentStructure` | desvincula la fila |
| Moverla de día | `moveAssignment` | desvincula la fila |
| Cambiar el entreno por otro | ficha del entreno | desvincula la fila |
| Borrarla | `deleteAssignment` | **[D3]** ¿borrado real o «hueco anulado para este atleta» (lápida) para que el grupo no se la vuelva a poner? Recomendación: lápida (una fila `group_slot_overrides` con `estado = 'quitado'`), si no, la siguiente propagación la resucita. |
| Añadir un entreno suyo en un día del grupo | `assignWorkout` | la fila nueva es suya (`is_manual_override`), no toca las del grupo |

Lo que **no** desvincula: marcarla hecha/saltada (lo hace el atleta), ni los
cambios de nivel del atleta (eso re-resuelve, §2.1).

Hay que poder **volver a vincular**: «Volver al plan del grupo» por fila o por
semana (borra la desvinculación y aplica la versión vigente). Ni TrainerPlan
ni TrainHeroic lo documentan; aquí es parte del diseño.

## 4 · Cómo se propaga un cambio

1. El entrenador edita el plan del grupo (añade/quita/cambia huecos, mueve un
   bloque) y pulsa **«Aplicar a los atletas»**. No hay propagación silenciosa
   en cada clic: **[D4]** ¿botón explícito (recomendado, como el *Apply
   Changes* de Intervals pero con vista previa) o automático al guardar?
2. Se sube la **versión** del plan del grupo y se calcula la diferencia por
   hueco (nuevo / cambiado / quitado).
3. **Vista previa** antes de escribir: «Afecta a 9 atletas · 31 entrenos
   cambian · 4 atletas con ajustes a mano en 6 huecos: no se tocarán ·
   2 semanas ya vividas: no se tocan».
4. Por atleta y por hueco, solo en días **no vividos** y filas **no hechas ni
   saltadas**:

   | Fila del atleta | Qué pasa |
   |---|---|
   | no existe (hueco nuevo) | se crea, resuelta a su nivel |
   | vinculada y sin tocar | se reemplaza por la nueva versión |
   | desvinculada (tocada a mano) | **no se toca** → conflicto (§5) |
   | lápida (quitada para él) | no se crea; si el hueco cambió, conflicto informativo |
   | en una semana con excepción de objetivos (§6) | no se toca |

5. Cada atleta se escribe dentro de `conLote` (una pasada por plan, como
   «Rellenar»): su «Deshacer» de siempre funciona. **[D5]** Además, un
   «Deshacer la última aplicación del grupo» que deshaga los N lotes de esa
   aplicación de una vez (un `lote_de_grupo_id` que los agrupe).
6. Guarda de semanas: la regla de `semanas-del-entrenador.ts` se amplía —una
   fila con `group_slot_id` vivo **no** hace la semana «del entrenador» (es del
   grupo), una desvinculada **sí**—. Así «Rellenar foto» y el horizonte tampoco
   pisan lo del grupo ni lo retocado.

## 5 · Conflictos y su aviso

Un conflicto = el grupo cambió un hueco que en un atleta está tocado a mano.
Se guarda (`group_slot_conflicts`: atleta, hueco, versión del grupo, estado) y
se avisa en tres sitios: el resultado de «Aplicar», la ficha del grupo
(«3 atletas con cambios pendientes de decidir») y el plan del atleta (marca en
el día).

Para cada conflicto, tres opciones:

- **Mantener el mío**: el conflicto se cierra; la fila sigue desvinculada.
- **Adoptar el del grupo**: se re-vincula y se aplica la versión vigente.
- **Ver los dos**: lado a lado, el suyo y el del grupo (resuelto a su nivel).

**[D6]** ¿Se puede resolver en bloque («adoptar el del grupo en todos los
conflictos de este atleta / de esta semana»)? Recomendación: sí, con vista
previa.

## 6 · Excepciones del atleta frente al plan

Siguen la precedencia de la fase 1:

- **Ciclo propio** (`ciclo_propio`): el atleta mantiene la estructura del grupo
  pero su tipo de semana (carga/descarga) sale de su ciclo. **[D7]** ¿Se
  permite que un atleta tenga descargas en semanas distintas que el grupo
  dentro del mismo plan, o la excepción de ciclo solo vale para planes
  propios? Recomendación: permitirlo; el hueco se resuelve con la semana del
  atleta y la descarga baja peldaño con su garantía de siempre.
- **Carreras propias** (`objetivos_propios`): **rama de objetivo propio** —
  dentro de la ventana de su carrera A (taper + recuperación) las semanas son
  suyas y no reciben el grupo; al acabar, vuelve al grupo. Fuera de esa
  ventana, manda el grupo.
- **Días/horas propios**: cuando el motor lea los días del grupo (pendiente de
  la unificación de horas), un hueco que cae en un día que el atleta no tiene
  se mueve al día disponible más cercano de esa semana. **[D8]** ¿o se queda
  sin poner y se avisa?

## 7 · Altas y bajas en el grupo

- **Entra un atleta** con el plan ya en marcha: se materializa **desde hoy**
  (nunca hacia atrás) a su nivel; lo que tuviera en esas fechas de un plan
  propio se queda y la guarda de semanas lo protege.
- **Sale un atleta**: **[D9]** ¿sus filas futuras del grupo se quedan como
  suyas (desvinculadas todas, recomendado: no pierde nada) o se borran?

## 8 · Versión y deshacer

- Cada «Aplicar» crea una versión del plan del grupo (número + quién + cuándo +
  resumen de la diferencia). Las filas de los atletas guardan qué versión las
  produjo: así se sabe qué falta por llegar y se evitan los duplicados que
  sufren Intervals y TrainerRoad.
- Deshacer = los lotes de cada atleta (ya existe) + el agrupador de §4.5.
- Volver a una versión anterior del plan del grupo = aplicar esa versión como
  nueva (no se reescribe la historia).

## 9 · Orden de construcción propuesto

1. Censo de lectores de `periodizations` que asumen atleta (si [D2] = A).
2. Migración: `periodizations.group_id`/`group_plan_id`, `group_plan_slots`,
   columnas de vínculo en `workout_assignments`, lápidas y conflictos.
3. Resolver de hueco → entreno (puro + test), sobre `clone-level-adaptation`
   y `proyectar-semana`.
4. Vista del plan del grupo (semanas + huecos), reutilizando la de semanas.
5. «Aplicar a los atletas» con vista previa, por lotes.
6. Marcar «tocado a mano» en los caminos de §3 y ampliar la guarda de semanas.
7. Conflictos: guardar, avisar, resolver.

## 10 · Decisiones que tiene que tomar el dueño

| # | Pregunta | Recomendación |
|---|---|---|
| D1 | Huecos en coordenadas (familia + peldaño relativo) o entrenos concretos | Coordenadas, con «fijado» por hueco |
| D2 | Plan del grupo como periodización con `group_id` o tablas propias | Periodización con `group_id` (no duplicar «plan») |
| D3 | Borrar en un atleta un entreno del grupo: borrado o lápida | Lápida, para que no vuelva |
| D4 | Propagar con botón «Aplicar» o automáticamente al guardar | Botón con vista previa |
| D5 | Deshacer una aplicación del grupo entera de una vez | Sí, agrupando los lotes |
| D6 | Resolver conflictos en bloque | Sí, con vista previa |
| D7 | Ciclo propio dentro de un plan de grupo | Permitido; descarga con la semana del atleta |
| D8 | Hueco en un día que el atleta no tiene | Moverlo al día disponible más cercano |
| D9 | Al salir del grupo, sus entrenos futuros | Se quedan como suyos (desvinculados) |

## 11 · Lo construido (13-oct-2026)

| Pieza | Dónde |
|---|---|
| Hueco → entreno de SU nivel (D1, D7) | `lib/grupos/hueco.ts` |
| Día del hueco cuando no entrena ese día (D8) | `lib/grupos/dia-del-hueco.ts` |
| Vista previa y guion de «Aplicar» (D3-D6) | `lib/grupos/aplicar-plan.ts` |
| Registrar y decir el cambio individual | `lib/grupos/cambios-del-atleta.ts` |
| Estructura del plan del grupo y la copia para un atleta | `lib/grupos/estructura-del-plan.ts` |
| Lecturas / escrituras | `lib/grupos/plan-del-grupo-queries.ts`, `plan-del-grupo-escritura.ts` |
| «＋» del grupo con el mismo sugeridor | `lib/grupos/sugeridor-del-grupo.ts` |
| Pantallas | `components/grupos/plan-del-grupo/*` |

**D8, como lo pidió el dueño** (no «el más cercano»): se prueba cada día
disponible de su semana con el hueco puesto y se compara en este orden — dos
duras el mismo día, fuerza con dura, duras del mismo sistema a menos de 48 h
(`countPlacementBreaches`), dos duras en días seguidos, más de 2 sesiones,
misma disciplina ese día, víspera de su carrera, carga del día y, al final, la
cercanía. La fila queda marcada «para revisar» con el porqué.

**Dónde se apartó del diseño:**
- §4.6 decía que una fila del grupo NO hace la semana «del entrenador». Se
  escriben con `is_manual_override = true`: SÍ la hacen, para que «Rellenar»,
  los diales y el horizonte no pongan la semana del motor encima (la carga
  doblada que cerró `semanas-del-entrenador.ts`). A cambio, el grupo tiene su
  propia guarda: una semana con entrenos suyos a la que el grupo aún no llegó
  no recibe nada («semana suya»).
- §3: «tocado a mano» no es una columna `desvinculado_en` sino UNA fila en
  `group_slot_overrides` con lo que tenía el grupo y lo que tiene ahora (para
  poder decirlo). Un conflicto no es otra tabla: es `revision_vista` menor
  que la `revision` del hueco.
- Reemplazar es un UPDATE en su sitio (conserva mensajes y feedback); el lote
  de deshacer guarda la fila de antes.
- Destino del atleta: su plan ya vinculado → su plan que se solapa (se
  enlaza) → uno nuevo con la estructura del grupo.

**Pendiente:** la «rama de objetivo propio» de §6 (dentro de la ventana de su
carrera A las semanas son suyas) — hoy `objetivos_propios` solo bloquea el día
de su carrera y su víspera; los días de piscina de la ficha no entran en D8.

## Huecos del subgrupo de una carrera (14-oct-2026)

Un hueco puede ser «solo para los que van a X» (`group_plan_slots.carrera_id`):
«Aplicar» lo da a los miembros que van a esa carrera —a su nivel— y no a los
demás (`no_va`). Diseño en
[`../carreras-compartidas/diseno.md`](../carreras-compartidas/diseno.md).

## El mapa de temporada: crear y cambiar los bloques (14-oct-2026)

Queja del entrenador (14-oct): «Crear el plan del grupo» creó de un clic un
plan 19-oct→31-ene con 5 bloques y fases elegidas por el motor. Desde hoy:

- «Crear el plan del grupo» abre `/athletes/grupos/[id]/temporada` en
  BORRADOR: él elige inicio y fin (una carrera o una fecha) y los bloques;
  «Proponer bloques (sin IA)» mete la doctrina de siempre como borrador
  editable (fases como pista, casillas en blanco); nada se escribe hasta
  «Crear el plan» con vista previa. Deshacer = borrar el plan recién creado
  si aún no llegó a nadie (`bloques-del-plan-escritura.ts`).
- El plan que ya existe se abre en el mismo mapa: dividir, unir, mover
  límites y la casilla de cada deporte, con vista previa y deshacer. Las
  semanas se REASIGNAN (no se borran), así que sus huecos siguen donde
  estaban; una semana con huecos no puede salir del plan. Los planes de los
  atletas no se tocan («Aplicar» lleva los huecos, no los bloques).
- La casilla por deporte vive en `mesocycle_discipline_intent` (migración
  20261014163000, sin aplicar). «Aplicar» todavía no copia las casillas a los
  planes de los atletas: es parte de la propuesta de entrenos, que va después.

## El mapa como TABLA (14-oct-2026, tarde)

Queja del entrenador: «tiene que ser mucho más usable, en una TABLA; esto es
muy IA, con un montón de descripciones». Primer paso, sin tirar lo anterior
(borrador, guardar, motor):

- La rejilla y la gráfica grande salen: el mapa es una tabla con el aspecto de
  la Foto (`estilo-tabla-de-semanas.ts`, compartido con ella) sobre la
  TEMPORADA entera (`temporada.ts`: como poco 52 semanas y hasta la última
  carrera + transición), cabecera por MESES; filas Carreras (banderas en su
  semana, en carriles), Natación/Bici/Carrera/Fuerza, Bloque, Tipo, Horas, CTL
  y TSB. Lo que el plan no cubre sale rayado «sin plan».
- Tocar la celda de un deporte abre un pop-up SOLO de ese deporte (tipo, zona,
  sin carga, nota, «No entra», «Vaciar»; la palabra «a mano» desaparece);
  tocar la celda «Bloque», el de semanas, DESCARGA, carga/descarga por semana,
  nombre, horas, dividir y unir. El editor grande de cuatro tarjetas se retiró.
- Descarga por bloque: `mesocycles.loading_pattern` (sin descarga = `custom`
  sin ninguna REC; ver `descargas.ts`). Semana a mano en carga/descarga:
  `microcycles.microcycle_type`, la misma columna que la fila «Tipo» de la
  Foto; sin columna nueva (al leer, «a mano» = lo guardado no coincide con el
  patrón). Todo con la vista previa de «Guardar cambios…» y deshacer.
- Fuera textos explicativos y avisos que explican la pantalla
  (`avisosALaVista`).
- Los componentes ya no importan `lib/grupos`: reciben `DatosDelMapa` y
  `AccionesDelMapa` (`fuente.ts`) para poder abrir el mismo mapa en el plan de
  un atleta.

Pendiente (pasos siguientes, cuando él vea este): la pestaña «Cargas (Foto)»
en la misma pantalla — hoy `/periodization/[id]` da 404 con el plan del grupo
(su lectura asume atleta) — y «Alargar hasta <carrera>».


## La ficha con pestañas y el mapa para planificar (15-oct-2026)

Lo que pidió el entrenador y cómo quedó:

- **Pestañas Grupo · Carreras · Temporada** en `/athletes/grupos/[id]`
  (`?tab=`, con el mismo control que la ficha del atleta; las tres se quedan
  montadas, así que cambiar de pestaña no pierde el borrador del mapa). Grupo:
  lo que decide y sus atletas. Carreras: las del grupo y las de sus subgrupos.
  Temporada: el mapa. `/athletes/grupos/[id]/temporada` redirige a la pestaña.
- **El mapa es el único sitio donde se planifica**: la sección «Plan de
  temporada del grupo» (la rejilla de todas las semanas) se retiró. Tocar una
  semana del mapa (su lunes, sus horas, CTL o TSB) abre DEBAJO de la tabla sus
  7 días con sus huecos, «Añadir», «Ver como» y «Aplicar a los atletas», con
  los mismos componentes de antes (`semanas-del-grupo.tsx` para UNA semana,
  `panel-hueco-grupo.tsx`, `aplicar-dialogo.tsx`). Abre con la semana de hoy
  (o la primera del plan).
- **Columnas-semana de 64 px** con scroll horizontal dentro de la tabla,
  etiquetas fijas, ajuste por semana (scroll-snap), ◀ ▶ y selector de mes.
- **La gráfica de forma** (CTL, ATL, TSB) vuelve como última fila de la tabla,
  alineada con las columnas y en el mismo scroll, sin leyenda.
- **El límite de un bloque se arrastra** (dedo o ratón, asa de 44 px, por
  semanas): el mismo gesto que «semanas − N +» (`cambiarSemanas`), en el
  borrador, con «Guardar cambios…» y «Deshacer».
- **Avisos acortados a datos** («Sin CTL de partida para Ana»).

Pendiente: abrir la semana bajo el mapa de un ATLETA
(`/athletes/[id]/temporada`). Su vista de semana (`PeriodizationTimeline` /
`MicrocycleGrid`) necesita los datos que carga `/periodization/[id]` (sesiones,
zonas, calentamientos, horizonte, escaleras, lo hecho…), y sacarlos de esa
página es reescribir su lectura; va en su propio paso.
