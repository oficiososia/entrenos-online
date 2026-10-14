# Carreras compartidas y subgrupos por objetivo — diseño

14-oct-2026. Código en `lib/carreras/`, migración
`supabase/migrations/20261014100000_carreras_compartidas.sql` (sin aplicar).

## Lo que pidió el dueño

- «Cada uno pueda tener objetivos A, y si varios tienen el mismo, puedan tener
  el mismo entrenamiento.» «Podemos incluso hacer subgrupos con los objetivos.»
- Su calendario 2027 del grupo Adarraga (`docs/calendarios/2027-adarraga.json`):
  5 carreras del GRUPO (liga por clubes + Copa del Rey/Reina) y 5 Campeonatos
  de España para SUBGRUPOS. Todas A.
- «Asociar la página web (el enlace) a cada carrera.»
- Con tantas A seguidas (liga cada 3-4 semanas): «lo decido carrera a carrera»
  — días de AFINAMIENTO y de TRANSICIÓN por carrera, y por participante si va
  con otra intención.

## El modelo: una carrera, muchas participaciones

**No hay un concepto nuevo al lado del de siempre.** La «carrera objetivo»
vivía en `athlete_goal_events`, una fila por atleta o por grupo; la misma Copa
del Rey para diez atletas eran diez filas que no sabían que eran la misma.

| Tabla | Qué es | Campos |
|---|---|---|
| `carreras` (nueva) | **LA carrera** del calendario del entrenador | nombre, fecha (primer día: la que usa el motor), fecha_fin, lugar, deporte y distancia del motor (vocabulario cerrado), distancia_oficial («supersprint»), por_equipos, categorías, **enlace**, fuente, notas de la carrera, días de afinamiento/transición, alta (cómo entró) |
| `athlete_goal_events` (la de siempre) | **LA PARTICIPACIÓN**: un atleta o un grupo → una carrera | carrera_id, prioridad A/B/C **de ese participante**, notas suyas, plan vinculado, CTL/TSB objetivo, `participa` (false = baja), días de afinamiento/transición propios |

- `name`, `event_date`, `sport`, `distance` de la participación quedan como
  **espejo de lectura** de su carrera, mantenido por triggers: la fuente es
  `carreras`. Existe para que el código YA desplegado de las dos apps siga
  leyendo y escribiendo como hoy mientras se despliega el nuevo, en cualquier
  orden. Se retira en una migración posterior cuando `git grep` diga que nadie
  lo lee.
  - Insertar una participación sin carrera (el alta de siempre, la app del
    atleta) crea su carrera y la enlaza.
  - Cambiar nombre/fecha desde una participación cambia la carrera solo si
    nadie más la comparte; **si la comparten, error explícito** («cámbiala en
    el Calendario de carreras»). Nunca se cambia en silencio la carrera de otros.
  - Borrar la última participación de una carrera nacida de una participación
    la borra (lo que hacía «borrar carrera» en la ficha); las del calendario o
    importadas se quedan aunque no vaya nadie.
- Una participación por participante y carrera (índices únicos).
- La baja (`participa = false`) es de un atleta, sin plan, y **la quita su
  entrenador, no el atleta desde su app** (trigger).
- **Migración de lo que hay** (probada sobre Postgres en memoria,
  `lib/carreras/migracion-carreras.test.ts`, 17 casos, idempotente): cada fila
  → carrera + participación; filas del mismo entrenador con el mismo nombre
  exacto, fecha, deporte, distancia y datos estructurados de participantes
  DISTINTOS comparten carrera; las notas «clave: valor» de
  `scripts/demo-grupo.ts` pasan a sus campos (lugar, fin, distancia real,
  formato, categorías, fuente, enlace, alta) y lo que no se entiende se queda
  en las notas. Un `custom` con distancia real «supersprint» pasa a `sprint`.
- **Cómo revertir**: en la cabecera de la migración (devuelve a notas lo que
  solo existe en la carrera, borra las bajas, quita columnas y tabla).

## La herencia: las del grupo ∪ las suyas

UN resolvedor (`lib/carreras/carreras-efectivas.ts`, puro; ESPEJO idéntico en
la app del atleta) y UNA lectura de BD (`lib/carreras/leer-carreras.ts`):

- Las carreras de un atleta = **las de su grupo ∪ las suyas** (antes: el grupo
  sustituía a las suyas sin plan).
- Sin duplicar: si está apuntado él a una carrera del grupo, cuenta la suya
  (su prioridad, su plan). Sin el modelo (sin migración) «la misma» es mismo
  día + mismo nombre, o mismo día si la suya es la de un plan.
- La baja quita esa carrera del grupo para él y **se enseña** (`noVa`).
- **`objetivos_propios` pasa a significar «no hereda las carreras del grupo»**
  — solo cuando el entrenador lo marca; por defecto se heredan. En la ficha el
  botón dice «No heredar las carreras del grupo».
- El **subgrupo de una carrera** (`subgruposPorCarrera`) son los atletas para
  los que esa carrera cuenta, calculados con la MISMA función: lo que se ve en
  el calendario es lo que lee el motor.

Lectores que pasan por ahí: alta del plan, Foto (rellenar y leer), siembra de
volumen, reserva del día de carrera, diales, re-siembra de zonas, clonar,
troceado de bloques, proyección ATP, plan del grupo (crear y aplicar),
copiloto (ficha del atleta), MCP (roster y contexto), roster, resumen de
temporada, comparar planes, la ficha del atleta y la del grupo, y la app del
atleta (/objetivos, Hoy, Perfil).

## Afinamiento y transición carrera a carrera

`lib/carreras/ventana-de-carrera.ts`: participación → carrera → **defecto por
prioridad y distancia** (`computeEventWindow`, la tabla de siempre: A sprint
7+7, A olímpico 7+14, B 3+3, C 0+0). El origen viaja con el número.

- **Carrera objetivo del plan**: el afinamiento fijado da las semanas del
  bloque de descarga (`taperWeeksForEvent({ taper_days })`, con el suelo de 4
  semanas de carga) y la transición las de la cola posterior
  (`buildPostEventTail`, techo 4 semanas; 0 = vuelta a base). Sin fijar, lo de
  siempre bit a bit. Lo leen el macro por defecto, la propuesta con
  metodología, el plan del grupo y la proyección ATP.
- **Carreras intermedias** (la liga): `efectoDeCarrerasEnLaSemana` recorta las
  horas de la semana en la que caen sus días de afinamiento y de transición
  (recorte de su prioridad, 50 % A / 30 % B, prorrateado por día, suelo 0,4).
  Lo aplica la siembra de volumen. Una liga A con 4+0 no toca la semana de
  carga siguiente; con el 7+7 por defecto sí (test).

## El mismo entreno para el subgrupo

Reutiliza el plan del grupo (huecos escalera + peldaño, «Aplicar» con vista
previa, cambios individuales visibles); no hay un segundo plan:

- Un hueco del plan del grupo puede ser **«solo para los que van a X»**
  (`group_plan_slots.carrera_id`, menú del hueco → «Para quién»). Su chip lo
  dice: «Solo los 2 que van a Cto. España Duatlón».
- «Aplicar» se lo da a los que van a X —cada uno a su nivel, como cualquier
  hueco— y a los demás no (`no_va`, contado en la vista previa). Si alguien
  deja de ir, se le quita lo que tenía y no estaba tocado ni hecho; lo tocado
  a mano se respeta. «Ver como Luis» dice «no le llega».
- Así, el bloque específico/afinamiento de un campeonato se pone como huecos
  del subgrupo en esas semanas, y el resto del grupo sigue con lo suyo.
- `ON DELETE RESTRICT`: borrar una carrera con huecos de subgrupo da un error
  que lo explica (si no, esos huecos pasarían a ser de todo el grupo).

## Pantallas

- **/carreras** (lateral, junto a Periodización): por meses, cada carrera con
  fechas, lugar, deporte/distancia (la oficial y la del motor), por equipos,
  categorías, **enlace** y fuente; **quién va** (grupos con su prioridad y
  cada atleta: «del grupo» o «apuntado», con su prioridad); **quién no va y
  por qué** (baja · no hereda) con «Volver a apuntar»; afinamiento y
  transición con − / + (44 px) y «por defecto (A, Sprint)»; alta y edición;
  apuntar grupos o atletas; prioridad propia de un heredado; días propios de
  un participante; borrar con lo que arrastra dicho. **Importar** pegando el
  JSON del calendario o un CSV, con vista previa fila a fila y las del bloque
  «grupo» apuntadas al grupo elegido; lo que ya está no se duplica.
- Sin la migración: «pendiente de activar» y las carreras de hoy, agrupadas
  como las agrupará la migración, en solo lectura.
- Ficha del atleta: de dónde le vienen («hereda 5 del grupo + la suya»), las
  del grupo (solo lectura), las bajas y las suyas, con lugar, web y «la
  comparten N». Ficha del grupo: sus carreras con lo mismo.
- App del atleta: las de su grupo y las suyas; las del grupo, sin editar.

## Decisiones que el dueño debe validar

1. **Espejo temporal** de nombre/fecha/deporte/distancia en la participación
   (mantenido por trigger, una sola fuente). Alternativa: retirarlo ya, a
   costa de desplegar migración y las dos apps a la vez.
2. **Supersprint = sprint para el motor** (con la palabra oficial a la vista).
   Si quiere doctrina propia de supersprint (volumen, taper), es otra decisión.
3. **Fusión en la migración** de filas idénticas de atletas distintos (eran la
   misma carrera dada de alta a varios).
4. **`objetivos_propios` = «no hereda las del grupo»**, y por defecto se
   heredan Y cuentan las suyas sueltas (antes, sin plan, no contaban).
5. **Carreras intermedias recortan volumen por defecto** (7+7 en una A
   sprint). Es lo que pidió «carrera a carrera», pero cambia el volumen de
   quien tenga A intermedias sin tocar nada: con la liga, fijar 4+0 (o lo que
   decida) en cada jornada.
6. **La transición de una intermedia solo recorta volumen**: no veta todavía
   la intensidad de esos días (haría falta una restricción «solo suave» en el
   repartidor de días; hoy solo existe la de la víspera).
7. **El atleta no puede quitarse una baja** desde su app; sí editar y borrar
   lo suyo. Si edita una carrera compartida, error explícito.
8. **Borrar una carrera con huecos de subgrupo** está bloqueado hasta pasar
   esos huecos a todo el grupo.

## Lo que queda escrito y no hecho

- El **alta de plan individual** (diálogo clásico/conversacional) aún escribe
  la carrera a mano y no lee los días fijados de una carrera del calendario:
  el plan del grupo y la proyección sí. Engancharlo es pasar
  `event_taper_days`/`event_transition_days` a `buildMesocycleStructure`.
- Huecos «solo para los que NO van a X» (la alternativa para el resto).
- Un atleta de fuera del grupo apuntado a un campeonato no recibe huecos del
  plan del grupo (no es miembro): va con su plan.
- `database.types.ts` sin `carreras` hasta regenerarlo tras aplicar; las
  lecturas nuevas van por el cliente estructural.
- Retirar el espejo de la participación (migración posterior).
