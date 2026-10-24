# Temporada continua — propuesta

> 23-oct-2026. Petición del entrenador mirando la pestaña Temporada de Adarraga
> (`/athletes/grupos/660892d4-…?tab=temporada`): «esta parte de arriba se puede
> quitar, ya que podemos usarlo sin crear un plan como tal; la periodización ya
> no es algo cerrado como la primera versión, ahora es diferente». Y después:
> «con lo cual se puede quitar».
>
> Este documento hace el censo de lo que HOY cuelga de «un plan con fechas»,
> propone el modelo continuo con sus opciones, y separa lo que ya se ha hecho
> (§3, sin decisiones de arquitectura) de lo que necesita sus respuestas (§4).

---

## 0 · El estado medido (BD, 23-oct, solo lectura)

| Plan | Dueño | Empieza | Termina | Bloques | Semanas | Huecos | Entrenos |
|---|---|---|---|---|---|---|---|
| Adarraga · Liga · Cto. España Duatlón SuperSprint… | grupo Adarraga | 28-sep-2026 | 31-ene-2027 | 6 | 18 | 50 | — |
| Gonzalo · temporada 26-27 | atleta, colgado del grupo | 31-ago-2026 | 31-ene-2027 | 6 | 22 | — | 77 |
| Alejandro · temporada 26-27 | atleta, colgado del grupo | 31-ago-2026 | 31-ene-2027 | 6 | 22 | — | 70 |
| Iván · temporada 26-27 | atleta, colgado del grupo | 28-sep-2026 | 31-ene-2027 | 6 | 18 | — | 47 |
| Adarraga · Liga… (copia) | Miguel Benito (`atleta.demo@entrenos.test`, **`is_test = false`**) | 19-oct-2026 | 31-ene-2027 | 5 | 15 | — | 8 |

- Un solo entrenador en la BD, un solo grupo, 11 atletas. 202 entrenos
  asignados en total (1-sep → 9-nov).
- `workout_assignments.microcycle_id` y `group_plan_slots.microcycle_id` son
  **NOT NULL**: hoy no puede existir un entreno ni un hueco fuera de una semana
  de un plan. Ese es el candado de fondo, no la pantalla.
- Los planes de Gonzalo y Alejandro empiezan 4 semanas antes que el del grupo:
  es el bloque previo que añadió la importación de lo planificado en TP
  (`estructuraConSemanasPrevias`). O sea: **ya hoy el plan del atleta y el del
  grupo no tienen las mismas fechas**, y nada se ha roto por eso.

---

## 1 · Censo: qué depende hoy de que exista un plan con fechas

`periodizations.start_date/end_date` → `mesocycles` (bloques, con sus fechas)
→ `microcycles` (una fila por semana, `week_start`) → lo que cuelga de la
semana. Se lee/escribe `periodizations` en ~55 ficheros y `microcycle_id` en ~80
(sin tests). Lo que importa para esta decisión:

### 1.1 · Lo que el entrenador VE (las dos vistas)

| Pieza | Grupo | Atleta | Depende de… | Ficheros |
|---|---|---|---|---|
| «Plan nuevo» / botones de otros planes | sí | «Borrador de un plan nuevo», «Abrir «…»», otros planes | que haya N planes por dueño | `app/(app)/athletes/grupos/[id]/page.tsx` (`Temporada`), `app/(app)/athletes/[id]/temporada/page.tsx` (`actions` del `PageHeader`) |
| Tarjeta del plan (nombre · fechas · huecos · «aplicado N veces») | sí | sí | `datos.plan` | `components/periodization/mapa-temporada/mapa-de-temporada.tsx` (sección «Estado del mapa») |
| «Empieza / Termina» + nombre + «Proponer bloques» | sí | sí | inicio y fin del borrador | `mapa-de-temporada.tsx` (sección «Inicio y fin», `Limite`), `lib/periodization/mapa-temporada/borrador.ts` (`cambiarInicio`, `cambiarFin`, `finEnCarrera`, `inicioTrasCarrera`, `proponerBorrador`) |
| La tabla (Foto) de la temporada | sí | sí | pinta del inicio del plan a la última carrera + transición; lo que el plan no cubre sale `enPlan: false` | `lib/periodization/mapa-temporada/temporada.ts` (`semanasDeLaTemporada`), `tabla-del-mapa.tsx` |
| El mes debajo (TP) | huecos del grupo | entrenos del atleta | solo semanas con `microcycles`; sin plan guardado no hay mes | `components/grupos/plan-del-grupo/semanas-del-grupo.tsx`, `mapa-del-atleta.tsx`, `lib/periodization/mapa-temporada/semanas-del-atleta-queries.ts`, `components/periodization/day-cell.tsx` (`withinPeriodization` apaga «＋» fuera del plan) |
| Mini semana del bloque | sí | sí | `mesocycles.semana_tipo_propia` | `mini-semana-del-bloque.tsx`, `lib/periodization/mini-semana*` (**del otro agente**) |
| Semana tipo del grupo | sí | — | se lee **del plan abierto** (`leerSemanaTipoDelGrupo(plan.id)`) | `components/grupos/semana-tipo-card.tsx`, `lib/grupos/semana-tipo-del-grupo*` (**del otro agente**) |
| Forma / PMC por semana (CTL·ATL·TSB) | mediana del grupo | el atleta | las semanas del borrador (`mapaDelBorrador`) + `formaDeLaSemana` | `lib/periodization/mapa-temporada/fuente.ts`, `lib/periodization/resumen-de-la-semana.ts`, `forma-prevista.tsx` |
| «TrainingPeaks» (precarga) | sí | — | lee `desde = inicio`, `hasta = fin del borrador` | `mapa-de-temporada.tsx` (`traerDeTrainingPeaks`), `leerTrainingPeaksParaElMapaAction`, `lib/periodization/mapa-temporada/desde-trainingpeaks.ts` |
| «Poner la semana» | — | sí | la semana tiene que ser del plan | `poner-la-semana.tsx`, `lib/periodization/poner-la-semana-queries.ts` |
| Duplicar semana | sí | sí | origen y destino con `microcycle_id` | `lib/grupos/duplicar-huecos*.ts`, `lib/periodization/duplicar-semanas.ts`, `duplicate-week.ts` |
| Foto solo lectura (`?vista=foto`) | — | sí | `?plan=<id>` | `lib/periodization/foto-del-plan.ts` |
| Tabla del equipo (`/athletes?vista=temporada`) | — | un plan por atleta | el plan vigente de cada uno | `lib/periodization/equipo/equipo-queries.ts` |
| Exportar plan (.zwo, CSV), «Más», `EditarPlan` (nombre, borrar) | — | sí | `periodization_id` | `app/(app)/athletes/[id]/temporada/page.tsx` |

### 1.2 · Lo que se ESCRIBE

| Pieza | Depende de… | Ficheros |
|---|---|---|
| Crear el plan (grupo / atleta) | inicio, fin y bloques del borrador; escribe `periodizations` + `mesocycles` + `microcycles` | `lib/grupos/plan-del-grupo-escritura.ts` (`crearPlanDelGrupo`, `insertarEstructura`), `lib/periodization/mapa-temporada/plan-del-atleta-escritura.ts` |
| Guardar cambios de bloques (incluye alargar/acortar) | crea/borra `microcycles` al mover el fin | `lib/periodization/mapa-temporada/escribir-cambios.ts`, `lib/grupos/bloques-del-plan-escritura.ts` |
| Hueco del grupo | `group_plan_slots.microcycle_id` NOT NULL | `plan-del-grupo-escritura.ts` |
| Entreno del atleta | `workout_assignments.microcycle_id` NOT NULL | `app/(app)/periodization/actions.ts` (`assignWorkout`), `app/(app)/sessions/actions.ts`, `lib/mcp/proposals.ts` («no tiene ninguna periodización que cubra el …») |
| «Aplicar a los atletas» | crea el plan del atleta colgado del grupo (`periodizations.group_plan_id`) con la estructura del grupo (`estructuraParaElAtleta`) y lleva cada hueco a su semana | `plan-del-grupo-escritura.ts` (`escribirAtleta`), `lib/grupos/aplicar-plan.ts` |
| Vínculo plan del atleta ↔ del grupo | guardar bloques del atleta pide `confirmarVinculo` | `plan-del-atleta-escritura.ts`, `components/grupos/plan-del-grupo/vinculo-en-el-plan.tsx` |
| Lo planificado de TP → calendario | busca su plan colgado del grupo; si no, lo crea como «Aplicar»; si hay OTRO suelto que se solapa, PARA | `lib/importacion-tp/planificadas-al-calendario-escritura.ts` |
| Lesiones | escriben `injury_adjustments` y `group_slot_overrides` al aplicar; leen las semanas del plan para la deriva | `plan-del-grupo-escritura.ts`, `lib/periodization/calendar-drift.ts`, `lib/athletes/injuries-queries.ts` |
| Materialización / horizonte | `periodizations.horizonte_activo`, `microcycles.materialized_at` | `lib/periodization/materializacion-automatica.ts`, `lib/periodization/horizonte-del-plan.ts` |
| Copiloto / MCP | resuelven «el plan del atleta» por fecha | `lib/ai/tools.ts`, `lib/ai/planning-context.ts`, `lib/mcp/plan.ts` |

### 1.3 · Lo que LEE la app del atleta (`Desktop\entrenos-atleta`)

`lib/athlete/microcycle.ts` lee la semana actual por `microcycles` (TSS
objetivo, etiqueta del bloque en «Hoy»). Sin semana creada, «Hoy» se queda sin
cabecera de bloque. Cualquier modelo tiene que seguir creando la semana antes
de que el atleta la vea.

### 1.4 · Lectura del censo

El «plan» tiene hoy **tres papeles mezclados**:
1. **Contenedor** de semanas (lo que exige `microcycle_id`): imprescindible, pero
   no tiene por qué verse.
2. **Rango de fechas** (`start/end`): solo sirve para decidir qué semanas existen.
3. **Identidad** (nombre, «Plan nuevo», varios planes por dueño, borrar, exportar):
   es lo que él pide quitar.

El modelo continuo conserva (1), convierte (2) en algo que crece solo, y deja
(3) sin pantalla.

---

## 2 · El modelo continuo

**Principio:** el entrenador ve UN calendario por dueño (grupo o atleta) que no
empieza ni acaba; las carreras están en él; los bloques se marcan sobre él. Por
debajo sigue habiendo `periodizations → mesocycles → microcycles` porque todo lo
de §1.2 cuelga de ahí; **no se crea un segundo calendario** (ni una tabla
`semanas` paralela, ni entrenos sin semana): UN concepto, UN sitio.

### 2.1 · El contenedor: tres opciones

| | A · Uno por temporada (corte 1-nov) | B · Uno solo que crece | C · Sin contenedor (`microcycle_id` NULL) |
|---|---|---|---|
| Qué es | Un plan implícito por dueño y temporada (`temporadaDe`, `lib/importacion-tp/temporada.ts`, el mismo corte del corpus: 1-nov → 31-oct). Se crea solo al poner la primera cosa en esa temporada. | Un único plan por dueño que se alarga (y se adelanta) al navegar o al poner algo fuera. | Las semanas y los entrenos cuelgan del atleta/grupo directamente. |
| Pros | Coincide con su corpus y con «Temporadas pasadas»; cada temporada se resume y se compara sola; el tope de 52 semanas (`SEMANAS_MAX`) no estorba nunca; exportar / Foto / tabla del equipo siguen funcionando por temporada. | Lo más fiel a «no es algo cerrado»; un solo id por dueño, cero cortes. | Lo más limpio a largo plazo. |
| Contras | Una carrera A de octubre y su transición caen en la temporada siguiente (el corte es fijo); hay que coser el CTL entre dos contenedores (ya lo hace `lib/corpus/continuidad.ts` para el histórico). | Choca con `SEMANAS_MAX = 52` (hay que levantarlo o quitarlo); el plan de 3 años pesa en cada lectura del mapa; «Temporadas pasadas» tiene que recortar por fecha. | Migración de esquema de 80 ficheros + la app del atleta; rompe RLS y «Aplicar»; contradice que el núcleo (`lib/periodization/` + `lib/planning/`) habla en mesociclos. **Descartada** salvo que él lo pida. |
| Coste | Medio: «resolver el contenedor de una fecha» en un solo sitio y usarlo en los caminos de escritura. | Medio: lo mismo + levantar el tope + recortar lecturas. | Alto. |

**Recomendada: A** (por temporada, corte 1-nov), con la navegación cruzando el
corte sin que él lo note (el mapa pinta las dos temporadas seguidas).

### 2.2 · Las semanas se crean solas

- **Al navegar** más allá del fin: el mapa alarga el último bloque
  (`finParaVerElMes`, hecho, §3). Hoy queda como cambio sin guardar; la
  pregunta 2 decide si se escribe solo.
- **Al poner algo en una fecha** sin semana (hueco del grupo, entreno del
  atleta, importación de TP, copiloto): un único helper de servidor
  `asegurarSemana(dueño, fecha)` → busca el contenedor de esa fecha (A/B),
  lo crea si falta, alarga su último bloque hasta esa semana y devuelve el
  `microcycle_id`. Sitio propuesto: `lib/periodization/semanas-del-dueno.ts`
  (pura la cuenta, `-escritura.ts` la escritura), y lo usan `assignWorkout`,
  `plan-del-grupo-escritura.ts`, `planificadas-al-calendario-escritura.ts` y
  `lib/mcp/proposals.ts`. Así el «＋» deja de apagarse fuera del plan
  (`day-cell.tsx`).
- Un bloque que crece solo es un bloque «sin marcar» (fase vacía), no una Base
  inventada: el motor no rellena nada que él no haya marcado (modelo de tres
  bloques: los motores no bloquean lo manual).

### 2.3 · La carrera deja de ser «el fin del plan»

Hoy «Termina → En <carrera>» (`finEnCarrera`) y «Proponer bloques» toman la A
que cierra el plan. En continuo, la carrera es una marca en el calendario (ya lo
es en la tabla: `carrilesDeCarreras` en `temporada.ts`) y lo que hace falta de ella es
**su afinamiento y su transición como bloques**, marcados desde la propia
carrera («Preparar esta carrera» → propone los bloques hacia atrás desde ella,
sobre lo que no esté marcado). «Proponer bloques» deja de necesitar inicio/fin.

### 2.4 · Los bloques se marcan sobre el calendario

Ya se hace en la tabla (arrastrar límites, `EditorDeBloque` con sus semanas).
Lo que cambia: el primer bloque puede empezar en cualquier semana y entre
bloques puede haber semanas sin marcar. Eso pide que `mesocycles` admita huecos
entre bloques (hoy el borrador es una lista de bloques seguidos, cada uno con su número de semanas: `borrador.ts`). Es la
única regla del borrador que hay que relajar.

### 2.5 · Grupo ↔ atleta

- El contenedor del atleta colgado del grupo (`group_plan_id`) se mantiene, uno
  por temporada. «Aplicar» deja de crear un plan con la estructura del grupo y
  pasa a **asegurar las semanas** del atleta donde caen los huecos
  (`asegurarSemana`) y, si él lo pide, copiar los bloques del grupo a las semanas
  del atleta que no tengan bloque propio.
- La regla de «otro plan suelto que se solapa, PARA» de la importación de TP
  desaparece: con un contenedor por temporada no hay solape posible.

### 2.6 · Migración de lo que existe

Con A (por temporada 26/27 = 1-nov-2026 → 31-oct-2027):

| Plan | Qué pasa |
|---|---|
| Adarraga (28-sep → 31-ene) | Se queda tal cual como contenedor 26/27 del grupo. Sus 5 semanas de antes del 1-nov (28-sep → 1-nov) quedan dentro: **el corte se aplica a lo NUEVO, no se parte lo que existe**. Nada se mueve. |
| Gonzalo, Alejandro, Iván | Igual: cada uno es su contenedor 26/27, colgado del grupo. Sus 77/70/47 entrenos no se tocan. |
| Miguel Benito (demo) | Ojo: `is_test = false` aunque su correo es `atleta.demo@entrenos.test`. Decidir si se marca de prueba o se borra (pregunta 4). |
| Atletas sin plan (7 de 11) | Nada: su contenedor nace solo la primera vez que se les ponga algo. |

Cero `UPDATE` sobre datos para arrancar: la migración es de comportamiento
(qué contenedor se elige y que crezca), no de filas. Si se elige B, igual: el
plan existente de cada dueño pasa a ser «el único».

### 2.7 · Riesgos

1. **Segundo calendario.** La tentación es una tabla `semanas_del_dueño` o
   entrenos con fecha sin semana. No: el contenedor es `periodizations`, y la
   semana es `microcycles`. Cualquier cosa nueva escribe ahí.
2. **Dos caminos para crear semanas.** Hoy las crean `insertarEstructura`,
   `escribir-cambios.ts`, la importación de TP y el clonado. `asegurarSemana`
   tiene que ser EL camino para «una semana que falta»; al meterlo se retira lo
   que lo hacía a mano en cada sitio (con `git grep` como prueba).
3. **Escribir sin vista previa.** La regla del mapa es «nada se escribe hasta
   que él lo pide». Alargar en silencio rompe esa regla; por eso hoy el alargado
   queda como cambio sin guardar (pregunta 2).
4. **El tope de 52 semanas** (`SEMANAS_MAX`) con B.
5. **Planes varios por dueño** que ya existan en otros entrenadores (hoy no hay
   otros, pero el código los admite): con A, dos planes en la misma temporada
   necesitan regla («el más reciente manda» y los demás se ven en «Temporadas
   pasadas»/otros planes).
6. **Semana tipo y mini semana** se leen del plan abierto: con A cambian solas
   al cruzar el 1-nov. Coordinar con el trabajo del otro agente
   (`semana-tipo-del-grupo*`, `mini-semana*`) antes de tocar su lectura.

---

## 3 · Lo hecho YA (sin decisiones de arquitectura)

Sin migración, sin tocar los ficheros del otro agente:

1. **Grupo · sin «Plan nuevo».** La fila de planes solo sale si hay OTROS planes
   del grupo (hoy ninguno, así que no sale nada). `?nuevo=1` sigue abriendo el
   borrador si alguien lo necesita. — `app/(app)/athletes/grupos/[id]/page.tsx`
2. **Sin tarjeta del plan.** Con el plan guardado, la sección «Estado del mapa»
   (nombre · fechas · huecos · «aplicado N veces») desaparece; solo sale cuando
   hay algo que hacer con lo cambiado («Cambios sin guardar», Deshacer,
   Descartar, Guardar cambios…). En el borrador de un plan nuevo sigue igual.
   Vale para el grupo y para el atleta (el mismo componente). —
   `components/periodization/mapa-temporada/mapa-de-temporada.tsx`
3. **Sin «Empieza / Termina».** Con el plan guardado no sale; sigue en el
   borrador del primer plan. El fin se cambia estirando el último bloque en la
   tabla (como ya se podía) o navegando (punto 5). — mismo fichero
4. **«TrainingPeaks» en la cabecera del mapa**, junto a «Ver como» (la barra de
   la tabla). — mismo fichero
5. **El fin se alarga solo al navegar.** Pasar de mes («›») más allá del fin
   alarga el último bloque hasta el domingo de la última semana de ese mes; es
   un gesto como los demás (Deshacer, «Guardar cambios…»), con el aviso
   «Temporada hasta el … · sin guardar». Nunca acorta. Cuenta pura:
   `finParaVerElMes` en `lib/periodization/mapa-temporada/temporada.ts`.

Tests: `temporada.test.ts` (la cuenta: más allá del fin, dentro, semana partida),
`mapa-de-temporada-mes.test.tsx` (sin tarjeta ni «Empieza/Termina» con plan;
alargar al navegar + Deshacer; dentro del plan no toca nada; el borrador nuevo
los conserva), `mapa-de-temporada-trainingpeaks.test.tsx` (el botón, ahora en la
barra). `tsc` limpio, vitest de `components/periodization/mapa-temporada`,
`components/grupos` y `temporada.test.ts`: 20 ficheros, 131 tests en verde.
`imports:check` OK.

**Lo que se pierde con el plan guardado** (y vuelve con §2.3): «Proponer bloques»
sobre un plan guardado sin trabajo, y elegir «Termina en <carrera>» con un
toque.

**No mirado en pantalla:** en la BD solo hay un entrenador (la cuenta real, que
es el dueño de Adarraga) y no existe un entrenador de prueba; no he entrado con
la cuenta real ni he creado cuentas.

---

## 4 · Preguntas para el entrenador (encuesta)

**1 · ¿Cómo se agrupan las semanas por debajo (lo que no verás)?**
- **Una temporada por año, del 1-nov al 31-oct, como tu histórico de TP** (recomendada)
- Una sola temporada que crece sin cortes
- Por objetivo: una por cada carrera A

**2 · Cuando pasas de mes más allá de lo planificado, ¿la semana nueva se guarda sola?**
- **Sí, se guarda sola (sin preguntar), vacía y sin bloque** (recomendada)
- No: se alarga en pantalla y la guardo yo con «Guardar cambios» (como está hoy)

**3 · Cuando pones algo en una fecha sin semana (un hueco, un entreno, lo que entra de TP), ¿qué hacemos?**
- **Se crea la semana sola y lo pones** (recomendada)
- Te aviso y lo confirmas
- Solo se puede poner dentro de lo planificado (como hoy)

**4 · El plan de «Miguel Benito» (atleta.demo, copia del de Adarraga del 15-oct, 8 entrenos), ¿qué es?**
- **Es de prueba: márcalo como atleta de prueba y que no cuente** (recomendada)
- Bórralo
- Es un atleta real, déjalo

**5 · La carrera, ahora que no es «el fin del plan»: ¿cómo preparas una?**
- **Desde la propia carrera: «Preparar esta carrera» propone los bloques hacia atrás, sobre lo que no esté marcado** (recomendada)
- Marco yo los bloques a mano, sin propuesta
- Como antes: elijo hasta qué carrera llega y propone todo

---

## 5 · Sus respuestas (23-oct) y lo construido con ellas

| Pregunta | Respuesta | Cómo queda |
|---|---|---|
| 1 · Contenedor | (no se preguntó) la recomendada, **transparente** | Uno por dueño y temporada (corte 1-nov, `temporadaDe`). Al cruzar el 1-nov nace el siguiente solo y el mapa se pasa a él sin costura. |
| 2 · Pasar de mes más allá | **Sí, se guarda sola** (vacía, sin bloque) | «›» crea las semanas que faltan del mes y vuelve a leer la página. Con cambios sin guardar no escribe: el borrador crece igual y entra con «Guardar cambios». |
| 3 · Poner algo en una fecha sin semana | **Sí, la semana se crea sola**, un solo camino | `asegurarSemanas` (abajo). |
| 4 · Miguel Benito (atleta.demo) | **Es real**: no se toca | Nada. |
| 5 · La carrera | «no hay fin; o si al final las planificaciones terminan, seguimos como estábamos» | La carrera es un evento del calendario. Fuera de la pantalla: «Termina en <carrera>», «Empieza tras <carrera>», el fin por defecto en la primera A y «Proponer bloques» (que proponía hacia la A del final). Sin «Preparar esta carrera» por ahora. |

### 5.1 · El único camino: `asegurarSemanas(dueño, fechas)`

- Puro: `lib/periodization/semanas-del-dueno.ts` — `contenedorDeLaSemana` (el que la tiene; si no, el de la misma temporada justo antes o después, sin pasar de 52 semanas; si no, uno nuevo que empieza en esa semana), `conSemanasEnBlanco` (las semanas que faltan, en un bloque en blanco; si el del borde ya lo es, crece él), `borradorDeContenedorNuevo`, `nombreDelContenedor` («Adarraga · temporada 27/28»).
- Escritura: `lib/periodization/semanas-del-dueno-escritura.ts`. Alargar = «guardar los bloques» con un **gesto sobre lo guardado** (`BorradorOGesto`, `cambios-de-bloques.ts`): `guardarBloquesDelPlan` / `guardarBloquesDelAtleta` (con `confirmarVinculo`), que escriben con `escribirCambiosDeBloques`; nacer = `crearPlanDelGrupo` / `crearPlanDelAtleta`. No hay un segundo escritor ni un segundo calendario. Nunca quita nada.
- Server action: `app/(app)/periodization/semanas-actions.ts` (`asegurarSemanasAction`).

### 5.2 · Quién lo usa

| Sitio | Qué hace |
|---|---|
| Mapa (grupo y atleta) · «›» | Crea las semanas del mes que faltan (`AccionesDelMapa.asegurarSemanas`); si son de otro contenedor del dueño, el mapa se pasa a él (`?plan=…&mes=…`, `DatosDelMapa.contenedores`). «‹» antes del inicio no crea nada. |
| Mapa · sin ningún plan | Al entrar nace el calendario con las semanas del mes de hoy (sin borrador). Si falla, queda el borrador de siempre. Con `?nuevo=1` sobre un dueño que ya tiene, el borrador. |
| Mes · día sin semana | `SemanaFueraDelPlan` lleva su «＋» (`useCrearSemana`): en el grupo crea la semana y abre el hueco; en el atleta la crea y la página se vuelve a leer. |
| «Aplicar a los atletas» | Las semanas del grupo que el plan del atleta no tiene (y ningún otro plan suyo cubre) entran como «por crear» y se crean al escribir (ya no salen «fuera de su plan»). |
| «Duplicar semana» del grupo | Hasta 12 semanas siempre: las que no existen se crean solas antes de la vista previa (las que nacerían en otra temporada no reciben copia). |
| Importación de lo planificado de TP | Una sesión en una semana sin crear: la semana se crea (ya no queda fuera por «su plan no tiene esa semana»). |
| «Poner la semana» | Nada que hacer: elige una semana DEL BLOQUE, que siempre existe. |

### 5.3 · Lo que queda

- Horas, CTL y TSB de las semanas vecinas, en la tabla y en el mes: salen «·». La forma prevista es del contenedor abierto (ancla de hoy + su carga). La de antes ya es pasado: su CTL es el real, que lee el análisis. La de después tendría que encadenar el final de la previsión del abierto. Las dos cosas son otra cuenta, no se pueden pintar sin más.

Hecho el 23-oct-2026 (segunda tanda):

| Qué | Cómo |
|---|---|
| «Duplicar semana» del ATLETA | Hasta 12 semanas siempre, como el del grupo: las destino que no existen (`lunesQueFaltan`, `lib/periodization/duplicate-week.ts`) se crean solas antes de la vista previa (`asegurarSemanasDesdeLaSemanaAction` → `asegurarSemanasDelDuenoDe`, con el dueño sacado de la semana origen). En la última semana del plan también hay «Duplicar»: crea la siguiente. Las que nacen en la temporada siguiente no reciben copia. |
| Entradas a «plan nuevo» | Fuera: el botón «Plan nuevo» de la ficha del atleta, el de la paleta de comandos y `rutaDePlanNuevo`. `/periodization/nueva` redirige como `/periodization` (a la temporada del atleta o del equipo, sin borrador). |
| Ficha del atleta | Sin lista de planes: la pestaña «Periodizaciones» pasa a «Carreras» (próximos eventos y temporadas pasadas) y hay una pestaña «Temporada» que lleva directa a `/athletes/[id]/temporada`. Fuera `fetchPeriodizationsByAthlete` y `periodization-list-card.tsx`. |
| Cabecera de la temporada del atleta | Sin «Plan» (nombre): fuera `editar-plan.tsx`, `renombrarPlanDelAtleta*`. Quedan, discretos: «.zwo» y «CSV» (exportan la temporada abierta). «Borrar temporada» se quitó también (decisión del entrenador, 24-oct): fuera `borrar-temporada.tsx`, `borrarPlanDelAtleta*`. |
- `plan-template-apply-dialog.tsx` («Termina en la fecha del evento A») es de las plantillas, no del plan: no se ha tocado.

Hecho el 23-oct-2026 (tercera tanda, la temporada sin costura):

| Qué | Cómo |
|---|---|
| Tabla del mapa (atleta y grupo) | Las temporadas vecinas del abierto (la de justo antes y la de justo después, `contenedoresVecinos`) salen seguidas, en solo lectura: sus bloques y casillas atenuados y su tipo de semana; tocarlas pasa a ellas (`?plan=` + `?mes=`). Los bloques no cruzan. Lectura: `leerTemporadasVecinas` (`leerEstructurasGuardadas` en tanda, fail-soft). |
| Mes del ATLETA que cruza el 1-nov | Las semanas de la vecina que caen en el mes (`contenedoresQueTocanElMes`) se leen enteras (`leerSemanasDelAtleta`) y se pintan con SU plan, en tramos (`tramosDelMes`), cada uno con su `SemanaEditable`. La semana del 26-oct ya no sale como «sin semana». |
| Mes del GRUPO que cruza el 1-nov | Igual que en el atleta: la página lee el plan entero de cada vecina (`leerPlanDelGrupo` con su `planId`; como mucho dos, porque el grupo cambia de mes sin volver a leer), y `SemanasDelGrupo` pinta cada semana con SU plan (`semanasPorLunes`): sus huecos, su «Ver como», su «Duplicar». El hueco que se abre lleva su `planId` al panel. El «＋» de una semana que nace en la temporada vecina ya no pasa el mapa a ella: abre su hueco ahí mismo. |
