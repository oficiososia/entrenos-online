# Biblioteca — el porqué

> **Esto está escrito a mano y es corto a propósito.** Aquí solo va lo que el código
> no puede contar de sí mismo: qué decisiones se tomaron, de dónde salieron y cuándo.
>
> El **qué hay** —módulos, funciones, quién llama a quién, qué no llama nadie— no se
> escribe: se genera. Está en [`INVENTARIO.md`](./INVENTARIO.md), y se rehace con un
> comando. Si quieres saber si algo existe, mira ahí, no aquí.

## Por qué está partido así

La documentación escrita a mano de este repo nos mintió toda la semana del 18 al 21 de
agosto de 2026. Una spec describía una barra lateral que no existe, con el listado de
código de dos componentes inexistentes, y estaba marcada «Completed». Un documento de
arquitectura se contradecía a sí mismo sobre qué modelo de IA usa la app. `AGENTS.md`
afirmaba un contrato de tres ficheros donde hay uno. Tres afirmaciones de esquema, las
tres falsas.

El patrón es siempre el mismo: **las propuestas de diseño envejecen bien, y las frases
del tipo «verificado contra el código actual» envejecen fatal** — y son justo las que el
siguiente lector se cree sin comprobar. Por eso todo lo comprobable se genera, y lo
escrito a mano se limita a lo que no se puede medir: la intención.

## Qué es la biblioteca

El catálogo del entrenador y el modelo de datos del entreno. Cinco carpetas:

| Carpeta | Qué guarda |
|---|---|
| `lib/library/` | El catálogo: celdas, familias, escaleras, peldaños, calentamientos, reparto |
| `lib/workouts/` | El modelo del entreno, compartido con todo lo demás: estructura, parser, dureza, notación |
| `lib/strength/` | El catálogo de gimnasio: 39 ejercicios y la composición de la sesión de fuerza |
| `components/library/` | Las pantallas |
| `app/(app)/library/` | Las rutas y las acciones que escriben en la base |

Los tamaños, los ficheros y los llamantes están en [`INVENTARIO.md`](./INVENTARIO.md).
No se repiten aquí — lo repetido es exactamente lo que diverge.

`lib/strength/` entra en el censo porque su pantalla ya estaba dentro
(`components/library/gym-catalog-view.tsx`, `app/(app)/library/gym-catalog-actions.ts`):
contar una mitad y no la otra daba huérfanos falsos. **Dónde está la frontera:**
`fetchStrengthExercises` vive en `lib/periodization/queries.ts` y **queda fuera** de este
censo — es del dominio de periodización, que tendrá el suyo. Si lo buscas aquí y no
aparece, no es que no tenga llamantes: es que no se ha medido.

---

## Las decisiones, con su procedencia

Solo las que el código no explica por sí solo. Cada una dice **dónde vive** para poder
comprobarla; ninguna cifra se copia aquí, porque copiada se queda vieja.

| Decisión | De dónde salió | Cuándo | Dónde vive |
|---|---|---|---|
| **La celda es una matriz**, no una lista: dentro hay una rejilla de continuidad × volumen, y las diez filas son una convención suya — habitualmente serán menos | Suya, sobre sus propios entrenos | 2026-08-14 | **Sustituida el 2026-10-15** por la rejilla derivada (fila de abajo); su código se retiró |
| **La rejilla de un nivel se DERIVA de sus peldaños**, no reparte metros: filas = sus peldaños en su orden (los de máquina, con «máquina»), columnas −vol · −dens · tuyo · +dens · +vol; cada casilla sale de UN peldaño suyo, en su notación, con su referencia (`N9·#1`) si coincide con uno suyo o «nueva», y vacía en blanco. Tocar abre la única puerta de escribir; nada derivado se guarda si él no lo guarda. Fuera la matriz aritmética entera (relleno, «sin forma», «crecer la rejilla», generador IA de casillas) | Suya, 15-oct (layout A de la propuesta) | 2026-10-15 | `lib/library/derivar-nivel.ts`, `lib/library/rejilla-derivada.ts`, `components/library/rejilla-derivada.tsx`; diseño en `docs/specs/rejilla-derivada/propuesta.md` |
| **La rejilla derivada, sus cuatro reglas**: (1) una derivada que guarda TAL CUAL es SUYA (`coach_approved` cuenta en `esDelEntrenador`): entra en sus diez, cuenta para la progresión, lleva su referencia y nunca «máquina»; el mismo texto no entra dos veces en un nivel. (2) Las versiones más fáciles y más difíciles se guardan en el MISMO nivel: no se ofrece ni se guarda tal cual una que pase del peldaño suyo más largo del nivel de arriba o se quede por debajo del más corto del de abajo. (3) «Descartar» veta ESA derivada en ese nivel, entre sesiones, con «Deshacer»; la clave es exacta (descanso y salida incluidos: dos salidas distintas son dos sesiones, su doctrina del 25-ago). (4) En el iPad, la tabla rueda en su caja con la cabecera y la columna «#» fijas | Suya, 15-oct | 2026-10-15 | `lib/library/version-lineage.ts` (`esDelEntrenador`), `lib/library/rejilla-derivada.ts`, `escribirPeldanoCore` (sin duplicados), `fueraDelNivel` en `derivar-nivel.ts`, `lib/library/vetos-de-forma.ts` + `rejected_cell_shapes` (`firmaEnLaCelda`), `components/library/rejilla-derivada.tsx` |
| **La familia es el motor de la progresión.** La regla de escalado vive en la familia, no en el bloque; una familia materializa siempre los diez niveles | Spec `familia-propagacion-niveles` | 2026-08 | **Retirada el 2026-10-16**: bajar a los niveles es la cadena de la rejilla derivada, sin regla de familia (`generarParaDiezNiveles` / `generarNivelParaDiezNiveles`); `propagate-family.ts`, `resolve-or-create-family.ts`, la hoja de la regla de escalado y «Adaptar a todos los niveles» se borraron. `resolveWithRule` queda solo en la lectura (`block-resolver.ts`) |
| **`variation_index` es el índice del peldaño** en la escalera, no un número de versión | Corrección de una decisión anterior que lo daba por fijo | 2026-08 | Lo lee el motor en varios sitios; el aviso está en `docs/_archivo/simplificacion-builder-propuesta.md` |
| **Los parámetros de doctrina se pasan por argumento**, nunca como constante enterrada, para poder recalibrarlos con datos sin tocar la lógica | Preferencia explícita suya | — | `LADDER_HEALTH_THRESHOLDS` en `lib/library/ladder-health.ts` es el ejemplo canónico |
| **Un continuo suave sí es un entreno.** Solo de Z3 en adelante un continuo del volumen entero de la zona deja de serlo | Auditoría que desmintió una primera versión el mismo día que se escribió: eran dos poblaciones distintas, no una | 2026-08 | `lib/library/hueco-sin-rellenar.ts` (su cabecera lo cuenta entero) |
| **El nado no comparte calentamiento**; bici y carrera sí comparten las piezas multidisciplina | `docs/specs/entrenos-complejos/arco-calentamientos.md` | 2026-08 | `SHARED_MULTIDISC_CODES` en `lib/library/queries.ts` |
| **Una sola puerta para meter un entreno**: la casilla de la rejilla (o «Escribir un entreno») abre un panel con escribir / dictar / pegar; la lectura es determinista y la IA solo con botón; guardar escribe EN la casilla tocada, nunca baja solo a otros niveles (en N10 se ofrece) y tiene «Deshacer». El copiloto prepara, no escribe | Suya, sobre el mapa de las 22 puertas | 2026-10-14 | `components/library/ventana-entreno/ventana-de-entreno.tsx` (desde el 20-dic; antes el panel lateral), `app/(app)/library/escribir-entreno-actions.ts`, `escribirPeldanoCore` en `lib/library/catalog-cell-core.ts` |
| **La doctrina de calentamiento de bici y carrera es la misma medida**, y la disciplina entra como parámetro: por eso `lib/ai/run/` reexporta `lib/ai/bike/` en vez de duplicar el generador | Razonado en el propio fichero | 2026-08 | `lib/ai/run/warmup-proposals.ts` |

El vocabulario del dominio —**familia · peldaño · sesión · plantilla**— está definido en
[`../biblioteca-ux-rediseno.md`](../_archivo/biblioteca-ux-rediseno.md) §4. Ese apartado sigue
siendo el bueno; el resto de ese documento lleva un aviso.

---

## Lo que sabemos que está abierto

Salido del censo del 2026-08-21, no de una impresión. El detalle, con nombres y
llamantes, está en [`INVENTARIO.md`](./INVENTARIO.md).

- **Ocho módulos enteros que la app nunca importa** — siete, en realidad: uno de los
  ocho es `parser-catalogo-235-fixture.ts`, un fixture de test, y ahí eso es lo normal.
  Los otros siete están escritos, con tests, y ninguna pantalla ni acción llega a
  usarlos.
  **Actualización 2026-08-29:** de esos siete, uno ya no está.
  `lib/library/build-progression.ts` se borró — no por no tener llamantes (eso solo
  nunca basta, ver la regla de oro de `veredictos.json`), sino porque al ejecutarlo
  sobre el corpus real hacía mal el trabajo (tres semanas idénticas en Z1/Z2, solo la
  primera serie progresaba, y con repeticiones anidadas —26,6 % de las sesiones— su
  `2x(3x50)` salía como `1x(3x50)`) y porque ese trabajo ya lo hace en producción la
  escalera de peldaños (`siguiente-peldano.ts` + `trayectoria-escalera.ts`). El
  porqué completo, medido, está en
  [`../specs/copiloto-biblioteca/progresion-de-entrenos.md`](../specs/copiloto-biblioteca/progresion-de-entrenos.md).
- **Tres acciones de servidor de la ficha del bloque** (aceptar, rechazar y pedir una
  propuesta de progresión) que solo tocan sus tests. Están escritas y no hay botón.
- **`lib/library/hueco-sin-rellenar.ts` completo, sin enchufar.** Detecta los huecos que
  la siembra dejó con pinta de entreno; hasta que se enchufe, la celda sigue contándolos
  como cobertura.
- **Dos constantes de doctrina de calentamiento sin lector** —la frecuencia de activación
  por zona y las repeticiones de activación por nivel—, ambas medidas sobre su histórico.
  Entran o no entran juntas.
- **La deuda de la familia:** `resolveBlockFor` (`lib/library/block-resolver.ts`) sigue
  leyendo la regla del bloque y no de la familia, al contrario de lo que la spec da por
  hecho. Existe `resolveWithRule`, que recibe la regla por parámetro, pero la migración
  no se hizo.
- **Un backfill escrito y sin aplicar, a propósito:**
  `20260810170000_backfill_transition_segment_discipline.sql` rellenaría la disciplina de
  los segmentos de los siete bricks. Su cabecera dice «NO APLICADA A PROPÓSITO» porque
  toca filas que ya existen y esa decisión es suya. No es un olvido: es una pregunta
  abierta esperando respuesta. *Comprobado leyendo el fichero de migración; **no** contra
  la base de datos.*

- **Gimnasio: tres piezas del catálogo sin enchufar** — `strengthPhaseLabel`,
  `formatStrengthItem` y `strengthExerciseByCode` solo los tocan tests y scripts. Las
  etiquetas del entrenador y el formato de su notación de fuerza (`4 x 5 (10) ~80% 1RM.
  R:2m30`) están escritos y no los pinta nadie.
  **Corrección medida el 2026-08-21:** `buildStrengthSession` **sí** tiene llamante de
  producción — `lib/periodization/assign-strength-sessions.ts` lo usa para componer la
  sesión. Nos había llegado como «no se ve en ninguna pantalla»; el censo dice otra
  cosa. Que el resultado llegue o no a una pantalla es una pregunta distinta, y esa **no
  la hemos medido**. Y `STRENGTH_EQUIPMENT` / `STRENGTH_PHASES` no son huérfanos: su
  propio fichero los usa para derivar tipos.

### Lo que NO está verificado

Se deja marcado en vez de rellenado, porque una respuesta inventada es peor que un hueco:
después no sabes de cuál dudar.

- **Cuatro exports sin llamante siguen sin clasificar** — `OBJECTIVE_PARENT_LABEL`,
  `getWarmupOrCooldownTemplates`, `medirMetros` y `structureStatusSchema`. Decidir si son
  trabajo pendiente o restos exige conocer la intención, no solo el código. Salen en el
  inventario como *sin clasificar* y ahí seguirán hasta que alguien los mire.
- **No sabemos si las piezas sin enchufar se aparcaron a propósito o se olvidaron.** El
  censo dice que no las llama nadie; no dice por qué.
- **El estado real de la base de datos no se ha tocado en este trabajo.** Todo lo de aquí
  sale de leer código y migraciones.

---

## Qué documentación vieja hay, y si te puedes fiar

Repasado el 2026-08-21 comprobando cada afirmación contra el código.

| Documento | Estado |
|---|---|
| [`../ESTRUCTURA.md`](../ESTRUCTURA.md) | **Fiable.** Es el más honesto del repo: tiene una tabla de «qué es real hoy» que se corrige a sí misma |
| [`../ARQUITECTURA-copiloto.md`](../ARQUITECTURA-copiloto.md) | **Fiable.** Se le corrigió una fila que daba por vivo un fichero ya borrado |
| [`../bloque-motor-progresion-diseno.md`](../bloque-motor-progresion-diseno.md) | Con aviso: §1-§7 valen, §8-§10 caducaron |
| [`../biblioteca-ux-rediseno.md`](../_archivo/biblioteca-ux-rediseno.md) | Con aviso: la dirección se construyó, el «qué se elimina» no ocurrió |
| [`../biblioteca-entrenamientos-propuesta.md`](../_archivo/biblioteca-entrenamientos-propuesta.md) | Con aviso: la visión se cumplió, el diagnóstico describe una app de junio |
| [`../simplificacion-builder-propuesta.md`](../_archivo/simplificacion-builder-propuesta.md) | **Con aviso grande.** Su apartado «convenciones verificadas» tiene tres hechos falsos |
| [`../specs/familia-propagacion-niveles/design.md`](../specs/familia-propagacion-niveles/design.md) | Con aviso: dice «PROPUESTA» y está implementado, menos una deuda |
| [`../specs/biblioteca-transiciones/design.md`](../specs/biblioteca-transiciones/design.md) | Con aviso: su §5 nació falso |
| [`../specs/entrenos-complejos/transiciones-bricks.md`](../specs/entrenos-complejos/transiciones-bricks.md) | Con aviso: su §1 describe un esquema que ya no es. **No se archiva**: el código de producción cita su §3.2 |
| [`../specs/copiloto-biblioteca/progresion-de-entrenos.md`](../specs/copiloto-biblioteca/progresion-de-entrenos.md) | Con aviso: su «Capa 1 ✅ HECHO» está escrita y sin enchufar |
| [`../_archivo/specs/library-ui-redesign/`](../_archivo/specs/library-ui-redesign/) | Histórico, avisado el 2026-08-18 en sus dos ficheros. Describe la barra lateral que no existe |
| [`../_archivo/specs/copiloto-biblioteca/plan.md`](../_archivo/specs/copiloto-biblioteca/plan.md) | Histórico. **Esta fila decía «ya avisado en agosto» y era falsa: no llevaba aviso ninguno.** Se le puso el 2026-08-24 |
| [`../specs/autoria-directa-entrenador/semantica-progresiones-piloto.md`](../specs/autoria-directa-entrenador/semantica-progresiones-piloto.md) | Corregido el 2026-08-24: decía «nada de esto está escrito en la BD» y llevaba desde el 5 de agosto sembrado. Su §1 lo cita el motor |
| [`../specs/autoria-directa-entrenador/multizona-y-transiciones.md`](../specs/autoria-directa-entrenador/multizona-y-transiciones.md) | Corregido el 2026-08-24: decía «cero código escrito» y se construyó casi entero. Solo queda pendiente su §7.3 |
| [`../specs/entrenos-complejos/`](../specs/entrenos-complejos/) (`plan.md`, `almacenamiento-multizona.md`, `arco-calentamientos.md`, `openswim-inspiracion.md`) | Con aviso del 2026-08-24: los cuatro daban por pendiente cosas ya construidas. `arco-calentamientos.md` **no se retira**: es la procedencia de la decisión del calentamiento compartido, que sigue viva |
| [`../_archivo/specs/calentamientos-coach/plan.md`](../_archivo/specs/calentamientos-coach/plan.md) | Con aviso del 2026-08-24: su Fase 2 (`warmup_associations`) **no está pendiente, está abandonada**. Ganó la vía del motor |
| `docs/biblioteca-bloques-no-excel-revision.md` | **Archivado** en `docs/_archivo/`: pedía una decisión que se tomó al revés, y su tabla describe filas de la base que ya no existen |
| `docs/audit/convencion-nomenclatura-entrenos.md` | **Archivado** en `docs/_archivo/`: su hecho fundacional («el bloque no tiene columna de nombre») es falso |

---

## Los informes de investigación (antes `scripts/eval/_*.md`)

Repasados los 31, uno a uno, el **2026-08-24**. El **2026-10-11** salieron de `scripts/`:

- **Los nueve que siguen vivos están en [`docs/diseno/`](../diseno/)**, sin el `_` delante:
  los ocho que cita el código —`calidad-casillas.md`, `diseno-progresiones.md`,
  `diseno-salud.md`, `dureza-eco-o-tss.md`, `literatura-calentamiento-variantes.md`,
  `matriz-composicion.md`, `rejilla-celda-z3.md`, `titulos-propuestos.md`— y
  `rejilla-tres-disciplinas.md`, que nadie cita pero guarda cinco defectos abiertos y una
  tabla de doctrina que no caduca. Ya están en git: el agujero de «el código apunta a
  documentos que no existen en un clon limpio» queda cerrado para estos.
- **El resto se archivó** con su manifiesto en
  `entrenos-archivo/2026-10-11-scripts-versionados.tar.gz` (fuera del repo; ver
  [`scripts/README.md`](../../scripts/README.md)).

> [!WARNING]
> `docs/diseno/matriz-composicion.md` era **generado** (lo escribía
> `scripts/eval/matriz-composicion.ts` (archivo 2026-10-11-scripts-versionados), archivado). Desde que su generador salió es un
> documento fijo. `lib/ai/cell-matrix-generator.ts` citaba afirmaciones suyas **por número
> de línea**; se retiró el 2026-10-15 con la matriz aritmética.
>
> Los informes que escriben las herramientas que siguen en `scripts/`
> (`eval:calentamiento-agente`, `eval:calentamientos`, `eval:variantes-agente`) van ahora a
> `reports/`, que no se versiona: cada pasada los rehace enteros.

**La cifra «113 entrenos con dureza máxima» no la sostiene ningún documento.** Nació en el
mensaje de `9674cf7` y no aparece en el cuerpo de ninguno, ni siquiera en el que ese commit
escribió. Del mismo fenómeno hay **cuatro medidas con cuatro definiciones distintas** —11,
18, 113 y 210— y solo el 113 no tiene de dónde agarrarse. Está marcada como no verificada
donde aparecía; si te la encuentras otra vez, no la promedies con las demás.

---

## Cómo se mantiene esto

```bash
npm run inventario:biblioteca          # rehace INVENTARIO.md
npm run inventario:biblioteca:check    # no escribe; falla si está desactualizado
```

No necesita `.env`, no toca la base de datos y no llama a ningún modelo: es lectura de
código. Tarda unos segundos.

> [!IMPORTANT]
> **Un diagnóstico de «sin llamante» caduca, y hay precedente.**
> `lib/ai/cell-matrix-generator.ts` figuraba sin llamante y se enchufó el 2026-08-19.
> Borrarlo entonces por «no lo usa nadie» habría tirado el generador de la rejilla de
> entonces; se retiró con ella el 2026-10-15, por decisión suya y con su sustituta montada.
>
> De ahí las dos reglas: **toda afirmación de este tipo lleva fecha**, y **se vuelve a
> comprobar corriendo el censo**, nunca leyendo una lista guardada. Si la fecha de la
> cabecera del inventario no es la de hoy, eso es una foto, no un diagnóstico.

**Cuándo hay que correrlo:**

1. **Antes de borrar cualquier cosa de biblioteca por «parece que no se usa».** El censo
   es la prueba; la impresión no. `tocaZonaDeActivacion` estuvo meses sin que ninguna
   pantalla la llamara, era doctrina correcta suya, y hoy está en producción.
2. **Al cerrar un trabajo** que añada o quite módulos en las carpetas del dominio.
3. **Cuando algo salga como *sin clasificar*:** mirarlo y anotar el veredicto —doctrina
   pendiente o candidato a borrar, **con su prueba**— en
   [`veredictos.json`](./veredictos.json), aquí al lado. Eso es lo único que se escribe
   a mano del inventario.

Este fichero (el que estás leyendo) se toca cuando cambia una **decisión**, no cuando
cambia el código. Si te descubres actualizando aquí una lista de ficheros o unas cifras,
esa lista va en el inventario generado.
