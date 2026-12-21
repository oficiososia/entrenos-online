# Errores de lo que subió a producción con `1d40b2ef` (20-dic-2026)

Revisión del rango `d197a080..1d40b2ef`: el rediseño de la biblioteca, el de la periodización y el reloj. Se ha hecho en tres partes:

- **Producción (solo lectura, Supabase Nexo `nlxoxzvtykvjuzbwkubs`):**
  - Logs de API y de Postgres desde el despliegue.
  - `get_advisors` de seguridad y de rendimiento.
  - Políticas RLS y esquema vivo.
- **Código:** dos revisores independientes, uno para la biblioteca y otro para la temporada, más el reloj revisado aparte. Cada hallazgo está cruzado con el esquema vivo.
- **Arreglos:** en la rama `claude/errores-pro-184786`. Cada uno lleva su test, y la sección «Qué está arreglado en la rama» dice cuáles.

No se ha escrito nada en la base de producción ni se ha aplicado ninguna migración.

## Lo que dice producción

- **Casi no hay tráfico en lo nuevo.** Las tablas nuevas están vacías: `ultimos_cambios`, `peldano_suaves`, `temporada_instantaneas` y `group_plan_avisos_vistos` tienen 0 filas, y `clubs` tiene 1. Por eso los logs no enseñan errores de lo nuevo: nadie lo ha usado todavía.
- **Logs desde el despliegue:**
  - API: solo dos respuestas ≥400. Un 400 en `rpc/icu_traida_turno` y uno al refrescar un token. Ninguno es de lo nuevo.
  - Postgres: dos errores `column "created_at" does not exist`. Venían de consultas hechas por MCP desde otra sesión, no de la app.
- **El esquema vivo casa con el código:**
  - Las columnas que leen y escriben las acciones nuevas existen.
  - Ningún NOT NULL se queda sin valor.
  - Los `onConflict` tienen su índice único.
  - Las RLS permiten lo que hace el código con la sesión del usuario.
- **Avisos (advisors) que tocan lo nuevo, ninguno grave:**
  - Las funciones nuevas `fn_*` son SECURITY DEFINER y se pueden ejecutar como `authenticated`. Es intencionado, y ninguna se puede ejecutar como `anon`.
  - `group_plan_avisos_vistos.athlete_id` y `temporada_instantaneas.owner_id` son claves ajenas sin índice. Es una mejora.
  - Hay políticas permisivas duplicadas con `super_admin_todo`: un coste pequeño por consulta. Es una mejora.
- **La migración 170000 (reloj) no está aplicada:** no existe `reloj_preparados` ni sus RPC. El cron `/api/cron/reloj` ya está en `vercel.json` (05:30 UTC). Sin la migración responde `sinMigracion: true` y no hace nada. Si falta `RELOJ_CRON_DB_SECRET` en Vercel, responde 500 cada día. **No lo he podido comprobar:** el proyecto de Vercel no está en la cuenta conectada a esta sesión.

## Lista priorizada

Leyenda:
- **B** = bloqueante: rompe o corrompe datos en el camino normal.
- **M** = molesto: falla en casos comunes o deja mal la pantalla.
- **Mj** = mejora.

### Temporada (periodización)

| # | Qué | Dónde | Cómo se reproduce | Arreglo propuesto |
|---|---|---|---|---|
| B1 | Deshacer un «Mover los bloques» choca con el UNIQUE `(mesocycle_id, week_start)` y deja la temporada a medias. Los bloques vuelven y las semanas no. | `lib/temporada/instantanea-queries.ts` (`restaurarInstantanea`), `lib/temporada/instantanea.ts` | Mueve +2 semanas un bloque que se estira (se crean semanas nuevas) y pulsa «Deshacer» en Últimos cambios. | Restaurar en un orden que no pise, o negarse antes de escribir nada. Lo de verdad es una RPC transaccional. |
| B2 | Deshacer «Mover» no devuelve `start_date`, `end_date` ni `carrera_ancla_fecha` del plan: el ancla se queda en la fecha nueva. | `lib/temporada/instantanea.ts`, `lib/temporada/ancla-mover.ts` | Mueve y deshaz. El ancla ya no propone «Mover» y las fechas del plan no cuadran con sus bloques. | Guardar esas columnas en la instantánea y restaurarlas. |
| B3 | «Mover» se hace en 6 pasos sin transacción. Si falla a medias, reintentar mueve dos veces. | `lib/temporada/ancla-mover.ts` | Un plan largo con un timeout o un corte de red a mitad, y luego reintentar. | RPC `mover_bloques` en plpgsql, en una transacción. Necesita una decisión y una migración. |
| B4 | «Mover» en un atleta que recibe el plan del grupo se deshace solo en la siguiente aplicación automática del grupo. | `lib/temporada/ancla-mover.ts` (`planDelEntrenador`), `lib/grupos/aplicar-plan.ts` | Un atleta vinculado a un grupo: mueve sus bloques y edita cualquier sesión del grupo. | Negarse a mover si el plan tiene `group_plan_id` («muévelo en el grupo»). |
| M5 | Deshacer borra sin avisar sesiones creadas por caminos que no apuntan el cambio («Proponer», completar la semana, el copiloto). | `lib/temporada/instantanea.ts`, `ultimos-cambios.ts` | Haz un cambio a mano, luego «Proponer» en otra semana, y deshaz el cambio a mano. | Apuntar el cambio en esos caminos, o que el aviso cuente las sesiones que se borrarán. |
| M6 | «Opcional» marcado en la sesión de un atleta: el grupo lo pisa cuando cambia ese hueco, y no se puede deshacer desde la lista. | `lib/periodization/sesion-opcional-escritura.ts`, `lib/grupos/plan-del-grupo-escritura.ts` | Márcala opcional en el atleta y cambia la hora del hueco en el grupo. | Apuntar el cambio. Para que el grupo no lo pise hay que decidir qué manda. |
| M7 | La vista previa de «Nueva temporada» desde plantilla no coincide con lo que se crea: con la carrera en sábado, todo sale corrido un día. | `components/temporada/nueva-temporada.tsx`, `lib/temporada/nueva.ts` | Crea una temporada desde plantilla con la carrera en sábado y compara. | Escribir con el mismo inicio que la vista previa. |
| M8 | «Mover» hacia atrás deja sesiones planificadas en días ya pasados de esta semana. | `lib/temporada/ancla.ts` (`propuestaDeMover`) | Un jueves, mueve −1 semana. | Que ninguna sesión movida caiga antes de hoy. |
| M9 | «Hoy» se calcula en UTC (Vercel), no en Europe/Madrid: entre las 00:00 y las 01:00/02:00 de Madrid, hoy es ayer. | `app/(app)/temporada/ancla-actions.ts` (`todayIso`) | Mover un lunes de madrugada. | `hoyEnMadrid()`. |
| M10 | Los cambios a mano se agrupan en 10 minutos aunque entre medias haya otro apunte, como una aplicación automática del grupo. | `lib/temporada/ultimos-cambios-queries.ts` | Un cambio a mano, una aplicación del grupo y otro cambio a mano a los 7 minutos. | Agrupar solo si el último apunte de esa temporada es el `a_mano`. |
| Mj | `ApuntarAlPulsar` apunta antes de saber si la escritura ocurre: deja cambios fantasma. «Opcional» del grupo sube `revision` sin comprobar la versión y no se aplica solo. Las propuestas de IA que fallan al mover se tragan el error. | `components/temporada/ultimos-cambios.tsx`, `marcarHuecoOpcional`, `ancla-mover.ts` | — | — |

### Biblioteca

| # | Qué | Dónde | Cómo se reproduce | Arreglo propuesto |
|---|---|---|---|---|
| B5 | El mismo calentamiento en bici y en carrera no se guarda como pieza: choca con el índice único (23505) y sale «No se ha podido guardar la pieza». | `supabase/migrations/20261220130000_piezas_compartidas.sql:31-33`, `lib/library/piezas/firma-de-pieza.ts` | Guarda un entreno de bici con el calentamiento «10' Z1» y luego uno de carrera con el mismo. | Índice con `discipline_id`: migración nueva sin aplicar. Mientras tanto, un mensaje claro. |
| B6 | Deshacer un guardado borra una pieza que ya usa otro nivel: N9 se queda sin calentamiento sin aviso. | `app/(app)/library/escribir-entreno-actions.ts:437-442` | Guarda N10 con el calentamiento X, guarda N9 con el mismo X y deshaz N10. | Mirar las referencias antes de borrar; si hay, solo descolgar. |
| B7 | Deshacer desde «Últimos cambios» días después borra entrenos ya puestos en planes: el atleta se queda con el hueco vacío (ON DELETE SET NULL). | `lib/library/catalog-cell-core.ts:1729-1735`, `app/(app)/library/transiciones-actions.ts:121` | Guarda un entreno nuevo, asígnalo a un atleta y deshazlo desde la lista. | Comprobar el uso (`peldanosEnUso`) y negarse. |
| M11 | La cuenta super admin ve y deshace los últimos cambios de **todos** los entrenadores. La purga también borra filas de otros. | `lib/ultimos-cambios/queries.ts`, `lib/temporada/ultimos-cambios-queries.ts` | Con la cuenta super admin, abre Últimos cambios después de que otro entrenador guarde algo. | Filtrar siempre por `owner_id`. |
| M12 | «Marcar deshecho» busca la fila por el token entero, que va en la URL del PATCH (riesgo de 414) y cuyo error solo va al log. Además, deshacer dos veces (toast más lista, u otra pestaña) vuelve a aplicar la foto vieja. | `lib/ultimos-cambios/queries.ts:107-114`, `ultimos-cambios-actions.ts:326-335` | Guarda un entreno largo, deshazlo en el toast y pulsa «Deshacer» en la lista sin recargar. | Reclamo atómico por id (`where deshecho_at is null returning id`) antes de deshacer. |
| M13 | Si falla un entreno de un lote, dice «No ha quedado nada del lote» aunque el rollback falle. | `escribir-entreno-actions.ts:553-556` | Pega un lote con uno que falle y fuerza un fallo del rollback. | Recoger los fallos y decirlos. |
| M14 | No avisa al deshacer un guardado al que después se le bajaron niveles: el `donde` no casa. | `generar-diez-niveles-actions.ts:89`, `lib/ultimos-cambios/cambios.ts:96-99` | Guarda en N10, «Bajar a otros niveles» y deshaz el guardado. | La misma clave de sitio, la celda sin nivel. |
| M15 | Deshacer en desorden resucita lo deshecho. | `lib/library/catalog-cell-core.ts:1709-1728` | Guarda A en la casilla #3 y luego B en la misma. Deshaz A y después B. | Deshacer primero los de encima, o desactivar los de debajo. |
| M16 | `peldano_suaves` no lo usa nadie: el suave entre bloques que pinta la ventana no se guarda. | Toda la app; solo lo usa su test de migración | — | Cablearlo o retirar la tabla. **Decisión.** |
| Mj | Deshacer un guardado no es atómico: primero quita piezas y luego restaura el peldaño. Los niveles marcados que no se bajan no se dicen. | `escribir-entreno-actions.ts:425-463`, `generar-diez-niveles.ts:305-307` | — | — |

### Las progresiones de la rejilla (el primer fallo que dijo el usuario)

| # | Qué | Dónde | Arreglo |
|---|---|---|---|
| B8 | Las cuatro variantes del peldaño (−vol, −dens, +dens, +vol) no son realistas. No es IA: es el motor determinista `derivarPeldano`. En densidad gana la «diagonal» (trocear o concentrar), que cambia repeticiones y distancia y redondea hacia arriba sin tocar el descanso: `10x500 r=1'` → −dens `11x500 r=1'` (+10 % de volumen), +dens `9x600 r=1'`. En volumen cambia una sola pieza. | `lib/library/derivar-nivel.ts` (`candidatasDeDensidad`, `ordenar`) | **Densidad arreglada** (`85099f9d`, con su decisión del 20-dic): el volumen no se mueve (±5 %); primero los descansos ×1,25 / ×0,75, luego partir o juntar (con el descanso de la serie larga), y solo si las dosis nuevas caen en su grano. **Volumen: sigue el motor viejo** hasta que vea la comparación de 10 casillas (abajo). |

#### −vol y +vol: el motor viejo frente al nuevo en 10 casillas reales

Leído de producción (solo lectura, peldaños `coach_imported` con su celda entera). «—» es que el generador nuevo no da variante, y por qué.

| Celda | Su peldaño | −vol viejo | −vol nuevo | +vol viejo | +vol nuevo |
|---|---|---|---|---|---|
| ciclismo Z4 mantenimiento N10#8 | `13x2’ PZ4 en llano. R’:2’PZ1` | `12x2’ PZ4 en llano. R’:2’PZ1` | `— (volumen -25 % (pide −5–15 %); la densidad cambia 33.3 %)` | `14x2’ PZ4 en llano. R’:2’PZ1` | `— (volumen 25 % (pide +5–15 %); la densidad cambia -20 %)` |
| carrera Z4 mantenimiento N10#1 | `2x(8x2’Z4 r=1’Z1) r=3’Z1` | `2x(7x2’Z4 r=1’Z1) r=3’Z1` | `2x(7x2’Z4 r=1’Z1) r=3’Z1` | `2x(9x2’Z4 r=1’Z1) r=3’Z1` | `2x(9x2’Z4 r=1’Z1) r=3’Z1` |
| carrera Z4 mantenimiento N10#8 | `3x10’Z4 r=3’Z1` | `3x9’Z4 r=2’30Z1` | `3x9’Z4 r=2’45Z1` | `3x11’Z4 r=3’30Z1` | `3x11’Z4 r=3’15Z1` |
| carrera Z4 desarrollo_activar N7#5 | `10x4’Z4 r=1’20"Z1` | `9x4’Z4 r=1’20"Z1` | `9x4’Z4 r=1’20"Z1` | `11x4’Z4 r=1’20"Z1` | `11x4’Z4 r=1’20"Z1` |
| carrera Z4 desarrollo_activar N3#7 | `8x3’Z4 r=1’ Z1` | `7x3’Z4 r=1’ Z1` | `7x3’Z4 r=1’ Z1` | `9x3’Z4 r=1’ Z1` | `9x3’Z4 r=1’ Z1` |
| carrera Z5 mantenimiento N4#3 | `9x1’Z5 r=1’Z1` | `8x1’Z5 r=1’Z1` | `8x1’Z5 r=1’Z1` | `10x1’Z5 r=1’Z1` | `10x1’Z5 r=1’Z1` |
| carrera Z5 mantenimiento N5#5 | `7x1’30"Z5 r=1’30"Z1` | `6x1’30"Z5 r=1’30"Z1` | `6x1’30"Z5 r=1’30"Z1` | `8x1’30"Z5 r=1’30"Z1` | `8x1’30"Z5 r=1’30"Z1` |
| carrera Z5 desarrollo_activar N9#6 | `2x(3x800Z5 r=3’ +4x500Z5 r=1’)r=3’` | `2x(3x700Z5 r=3’ +4x500Z5 r=1’)r=3’` | `— (volumen -15.9 % (pide −5–15 %))` | `2x(3x1000Z5 r=3’ +4x500Z5 r=1’)r=3’` | `— (volumen 15.9 % (pide +5–15 %))` |
| carrera Z5 desarrollo_habilidad N8#9 | `2x4000Z5 r=5’Z1` | `2x3000Z5 r=5’Z1` | `2x3500Z5 r=4’30Z1` | `2x5000Z5 r=5’Z1` | `2x4500Z5 r=5’30Z1` |
| carrera Z5 desarrollo_progresion N3#8 | `2x7’ Z5 R=5’Z1` | `2x6’ Z5 R=5’Z1` | `— (la densidad cambia 16.7 %)` | `2x8’ Z5 R=5’Z1` | `— (la densidad cambia -12.5 %)` |

En 6 de las 10 salen iguales o casi (en `3x10’` el nuevo redondea el descanso a 15" y el viejo a 30"). En `2x4000` el nuevo es mejor: el viejo salta a 3000 y 5000 (±25 %), el nuevo se queda en 3500 y 4500 (±12,5 %). En 3 el nuevo no da nada:

- `13x2’ PZ4 … R’:2’` de bici: no entiende la notación `R’:` y la cuenta mal.
- `2x(3x800 + 4x500)`: el grano de 1000 m en carrera no le deja una pieza que dé entre el 5 y el 15 %.
- `2x7’ R=5’`: no escala el `R=`, así que la densidad cambia más del 12 %.

Por eso −vol y +vol se quedan con el viejo. Si quiere el nuevo, antes hay que arreglar esos tres casos.

### Reloj

| # | Qué | Dónde | Arreglo |
|---|---|---|---|
| M17 | La cabecera decía «En el reloj hasta el 3 ene» aunque una sesión de entre medias no se hubiera podido componer, y no salía. | `lib/publish/envio-continuo.ts` (`relojDelPlan`) | **Arreglado** (`d582f5b5`): los días que fallan cortan el «hasta». |
| B9 (latente) | Cuando se aplique la 170000, el cron mandará lo PREPARADO al abrir la Temporada. Si después se cambia el plan por otra pantalla y nadie vuelve a abrir la Temporada, el cron manda la versión vieja y pisa en el reloj la buena (por ejemplo, la que mandó «Al reloj»). Las sesiones borradas del plan tampoco se quitan de intervals.icu. | `lib/temporada/reloj-queries.ts` (`prepararEnLaCola`), RPC `reloj_cron_por_enviar` | **Antes de aplicar la 170000:** invalidar la cola cuando cambia una asignación (un trigger que borre las filas de ese plan desde la fecha cambiada) o no mandar lo preparado hace más de 24 h. **Decisión.** |
| Mj | «Enviar ahora» dice «0 sesiones enviadas» si no quedaba nada. Además se lee intervals.icu cada vez que se abre la Temporada (latencia). | `components/temporada/estado-del-reloj.tsx` | — |

## Qué está arreglado en la rama

Rama `claude/errores-pro-184786`, sin push. Nada escrito en producción; las migraciones nuevas están **sin aplicar**. `npx tsc --noEmit`, `npm run build` y la batería entera (16.710 tests) en verde, salvo 2 tests que ya fallaban antes de esta rama y no tocan nada de aquí: `components/competiciones/pintores-con-ocultas.test.tsx` y `lib/preparacion-carrera/bibliotecas/alimentos-desde-csv.test.ts`.

| Commit | Qué | Items |
|---|---|---|
| `d582f5b5` | El «hasta» del reloj se corta en el primer día que no se pudo componer. | M17 |
| `af31f7af`, `8829c923` | Generador determinista de las cuatro variantes con su validador; el volumen nunca pasa del 15 %. | B8 (base) |
| `85099f9d` | −dens y +dens de la rejilla con el generador nuevo: el volumen no cambia, los descansos ×1,25 / ×0,75, partir o juntar en su grano. | B8 (densidad) |
| `87bcff19` | «Mover» no toca un plan del grupo; su deshacer ordena las semanas o se niega sin escribir; la instantánea guarda fechas y ancla; la plantilla con carrera en sábado; nada movido a días pasados; «hoy» en Madrid; «Opcional» se puede deshacer. | B4, B1, B2, M7, M8, M9, M6 (la parte del atleta) |
| `b3cd8237` | Deshacer no borra piezas ni entrenos en uso; Últimos cambios solo lo tuyo; reclamo atómico contra el doble deshacer; el lote dice lo que no pudo quitar; migración de la firma por disciplina (sin aplicar) y un mensaje claro mientras. | B6, B7, M11, M12, M13, B5 (código y migración) |
| `ad3ce842` | Este documento. Y el test de Últimos cambios de la Temporada lee la migración del repo: antes se saltaba 3 de sus 4 pruebas. | — |
| `b11c5ef7` | Reloj: un trigger en `workout_assignments` vacía la cola de ese plan desde el día cambiado; lo que apunta el atleta (hecho, sensaciones) no la vacía. Va en la 170000, **sin aplicar**. | B9 |
| `0cfec387` | Los cambios a mano solo se juntan si el último apunte de esa temporada es el suyo; Últimos cambios de la Temporada exige el dueño. | M10, M11 (resto) |
| `60f2f72a` | El generador nuevo da −vol y +vol en las 3 casillas que fallaban; comparación en `docs/progresiones-10-casillas.md`. La rejilla sigue con el motor viejo en volumen. | B8 (volumen, preparado) |
| `08a3d306`, `5db077e3` | «Mover los bloques» y su deshacer en una transacción: funciones `mover_bloques` y `restaurar_instantanea` (SECURITY INVOKER, la RLS sigue mandando). Si la función no existe, la app sigue por el camino de antes. Migración **sin aplicar**. | B3 (y B1, B2 en SQL) |
| `8165d187` | Proponer, el copiloto y completar la semana apuntan el cambio antes de escribir. La marca «opcional» puesta al atleta queda como cambio suyo y el grupo no la pisa. | M5, M6 |
| `558396e3` | Los suaves entre bloques se guardan como piezas (`peldano_suaves`). Bajar y Meter un entreno usan la misma clave de sitio. Deshacer algo con otro guardado encima se niega. El deshacer restaura primero el peldaño. Bajar dice qué niveles no bajó y por qué. | M16, M14, M15, Mj |

**Migraciones nuevas, todas SIN APLICAR** (cada una con su `REVERTIR_NO_APLICADA_…` y su test en PGlite):

- `20261221100000_piezas_firma_por_disciplina.sql` (B5): la firma de pieza, única por deporte.
- `20261221110000_mover_bloques_transaccional.sql` (B3): `mover_bloques` y `restaurar_instantanea`. Antes de aplicarla, conviene ensayarla en una rama de Supabase con el esquema real: solo está probada en PGlite con un esquema mínimo.
- `20261220170000_reloj_envio_continuo.sql` (ya existía, sin aplicar): ahora lleva el trigger de B9.

**Sin arreglar**, y por qué:

- La cola del reloj no se vacía si cambia el entreno de la biblioteca, la pieza o los umbrales del atleta (sin tocar la asignación). **Migración escrita, SIN aplicar (21-dic): `20261223110000_reloj_invalidar_por_biblioteca_y_umbrales.sql`**, con su `REVERTIR_NO_APLICADA_…` y su test en PGlite (`lib/temporada/reloj-invalidar-biblioteca-migracion.test.ts`). Triggers en `workouts`, `workout_blocks`, `session_segments` y `athlete_thresholds`: sacan de `reloj_preparados` los eventos (y tramos de brick) de las asignaciones que usan lo cambiado (directo, por el hueco del grupo o como pieza); en los umbrales, todo lo de los planes del atleta. Lo sacado no se manda hasta que se vuelve a preparar al abrir la Temporada, como en B9. Ojo: cualquier cambio real en la fila de `workouts` cuenta; si alguna tarea masiva toca muchos entrenos, vacía mucha cola.
- ~~Las sesiones borradas del plan no se quitan de intervals.icu.~~ **Arreglado (21-dic):** al publicar una semana («Al reloj»), se leen sus eventos y se quitan los NUESTROS que sobran de hoy en adelante: sesiones cuya asignación ya no está en la base y tramos viejos de un brick (`lib/publish/sobrantes-en-icu.ts`, `borrarEventoDeIcu`). Lo de otras apps, lo pasado y lo que no se pudo componer no se toca. El cron (sin sesión) no borra: no puede mirar la base con la RLS del entrenador. **Acotado (21-dic):** solo quita quien es EL entrenador de la ficha (`athletes.coach_id`) y si ninguna ficha de otro entrenador apunta al mismo calendario de intervals.icu: la asignación de otro no se ve con su RLS y parecía borrada. Lo pregunta `icu_puede_quitar_sobrantes` (**migración `20261223120000_icu_puede_quitar_sobrantes.sql`, SIN aplicar**, con revertir y test en PGlite); sin ella no se quita nada. Un responsable de club o el super admin que publica por otro tampoco quita. Queda: si una ficha de otro entrenador se BORRA, sus `eo-<id>` futuros sí se quitarían (ya nadie los planifica).
- ~~`purgarInstantaneas` borra por plan sin mirar el dueño.~~ **Arreglado (21-dic):** filtra por `owner_id`.
- ~~`ORIGENES_QUE_ESCRIBEN.foto` sin uso.~~ **Quitado (21-dic).**
- Los caminos del grupo que escriben en muchos planes a la vez (`plan-del-grupo-escritura`, `duplicar-huecos`) y fuerza, lesiones e importar de TrainingPeaks no apuntan el cambio (M5, resto).
- Las filas viejas de Últimos cambios guardan la clave de sitio con el nivel: solo los guardados nuevos avisan (M14).
- Sin mirar en el navegador: la marca «· pieza» de los suaves y los avisos nuevos.

## Lo que necesita una decisión del usuario

1. **−vol y +vol** (B8): ¿pasan al generador nuevo? La comparación está en `docs/progresiones-10-casillas.md`: iguales en 6 de 10, mejor el nuevo en 2 (`2x4000`, `2x7’ R=5’`), casi iguales en 1 y de gusto en 1 (`2x(3x800+4x500)`: el viejo sube 800→1000, el nuevo pone o quita un 500).
2. **«Opcional» del atleta** (M6): hoy la marca a mano deja la sesión entera como cambio del atleta, así que cualquier cambio posterior del grupo en ese hueco sale como conflicto. Para proteger solo la marca y dejar pasar lo demás hace falta una columna nueva (`opcional_a_mano`). ¿Se queda así o se añade la columna?
3. **El suave entre bloques vive en dos sitios** (M16): en el texto del peldaño (`R=200Z1`) y en su pieza. Editar la pieza no reescribe el texto. ¿Vale así?
4. **Aplicar las tres migraciones**, en este orden: 100000 (piezas), 110000 (mover, tras ensayarla en una rama) y 170000 (reloj, con el secreto `RELOJ_CRON_DB_SECRET`).

## Pruebas a mano con el entrenador de prueba

Hazlas con el entrenador de prueba (`1e1f7ebe-…`) y **solo con atletas `is_test`**.

### Biblioteca
1. **Guardar con pieza en dos deportes (B5):**
   1. En la biblioteca, guarda un entreno de **bici** Z2 con el calentamiento «10' Z1» marcado.
   2. Guarda uno de **carrera** Z2 con el mismo «10' Z1».
   3. ¿Sale un aviso sobre la pieza? Hasta aplicar la migración nueva, debe salir un mensaje claro, no uno genérico.
2. **Pieza compartida y deshacer (B6):**
   1. Guarda en N10 de una casilla un entreno con el calentamiento X.
   2. Guarda en N9 otro con el mismo X: debe reusar la pieza.
   3. Abre «Últimos cambios» y deshaz el de N10.
   4. Abre N9: su calentamiento debe seguir colgado.
3. **Deshacer algo en uso (B7):**
   1. Guarda un entreno nuevo.
   2. Asígnalo a un atleta de prueba.
   3. Deshazlo desde «Últimos cambios»: debe negarse y decir que está en uso.
   4. Mira el calendario del atleta: la sesión sigue.
4. **Doble deshacer (M12):** guarda un entreno largo de natación y pulsa «Deshacer» en el toast. Sin recargar, pulsa «Deshacer» en la lista, o en otra pestaña: debe decir «Ya estaba deshecho».
5. **Lote:** pega 3 entrenos separados por una línea en blanco, guárdalos y deshazlos desde la lista. Comprueba que no queda ninguno.
6. **Bajar y deshacer (M14):** guarda en N10 y pulsa «Bajar a otros niveles». Deshaz el guardado de N10: ¿avisa de lo bajado?
7. **Transición:** guarda «3 × (20' bici + 3 km carrera)» con 3' entre bricks. Ábrela y deshazla desde la lista.
8. **Las variantes (B8):** abre una casilla de carrera Z4 con un `10x500 r=1'`.
   - −dens debe dar `10x500 r=1'15` (o `20x250 r=40"` detrás) y +dens `10x500 r=45"` (o `5x1000 r=1'30`): las mismas repeticiones y metros, otro descanso.
   - −vol y +vol siguen como antes.

### Temporada
9. **Mover los bloques:**
   1. En la temporada de un atleta de prueba anclada a una carrera A futura, cambia la fecha de la carrera +2 semanas.
   2. En «Mover los bloques», comprueba en la vista previa qué se mueve, qué se respeta y qué semanas son nuevas.
   3. Mueve y comprueba:
      - cada semana empieza en lunes;
      - las sesiones caen dentro de su semana;
      - la semana con una sesión hecha no se ha movido.
10. **Deshacer ese movimiento (B1, B2):** pulsa «Deshacer» en Últimos cambios.
    - Si deshace: comprueba que vuelven bloques, semanas, sesiones y la fecha del ancla.
    - Si se niega: no debe haber cambiado nada.
11. **Atleta del grupo (B4):** en un atleta vinculado a un grupo, «Mover» debe negarse («muévelo en el grupo»).
12. **Mover hacia atrás (M8):** un día que no sea lunes, mueve −1 semana. Ninguna sesión planificada debe quedar en un día ya pasado.
13. **Opcional:**
    1. En la ficha de un atleta, marca una sesión como opcional: ¿sale en «Últimos cambios»?
    2. Deshazlo.
    3. Márcala de nuevo y cambia la hora de ese hueco en el grupo: ¿se pierde la marca? (M6, sin arreglar.)
14. **Nueva temporada desde plantilla (M7):** usa una carrera en sábado. Compara la vista previa con lo creado: deben coincidir el día de inicio y los bloques.
15. **Reloj:**
    1. Con un atleta de prueba conectado a intervals.icu, abre su Temporada y mira la frase de la cabecera.
    2. Pulsa «Enviar ahora» y mira que llegan a intervals.icu.
    3. Cambia «Semanas por delante» a 3 y vuelve a mirar.
    4. En Vercel, mira la respuesta del cron `/api/cron/reloj` de las 05:30. Sin la 170000 debe decir `sinMigracion`; si dice 500, falta `RELOJ_CRON_DB_SECRET`.
