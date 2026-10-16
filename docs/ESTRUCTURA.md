# Estructura del proyecto — el mapa real y dónde va un fichero nuevo

> Mapa de `entrenos-online` (Next.js App Router + Supabase, la app del entrenador
> de triatlón) **tal como está a 2026-10-11**, escrito contra `git ls-files` y no
> contra la intención. `AGENTS.md` manda leer esto antes de crear un fichero:
> la tabla [Dónde va un fichero nuevo](#dónde-va-un-fichero-nuevo) es la parte
> que se usa a diario; la sección [Deuda conocida](#deuda-conocida) dice qué
> partes del árbol **no** cumplen todavía la regla, para que nadie copie el mal
> ejemplo creyendo que es el canon.
>
> Hasta el 2026-10-11 este documento dibujaba un árbol OBJETIVO
> (`lib/ai/{planning,library,shared,voice,methodology}/`, `components/copilot/`,
> `scripts/{sql,seed}/`…) que nunca se construyó. Se reescribió desde el código;
> el objetivo que sigue en pie está en [Hacia dónde](#hacia-dónde).

## La regla

**Organizar por DOMINIO de producto, no por tipo técnico.**

1. **`app/` enruta.** Páginas y, junto a cada ruta, sus server actions
   (`*-actions.ts` / `actions.ts`), que validan el borde y **delegan** en `lib/`.
2. **`lib/` decide, agrupado por dominio.** Dentro de cada dominio, la lógica
   **pura** (testeable sin BD ni LLM) va separada de los ficheros
   `"use server"` — un `"use server"` exige que TODO export sea `async`, así que
   un helper puro no puede vivir ahí. Tests colocados (`x.test.ts` junto a `x.ts`).
3. **`components/` espeja los dominios** + `ui/` (primitivos) + `layout/` (shell).

Convenciones: ficheros **kebab-case**, una responsabilidad por fichero, imports
por alias **`@/…`** (nunca rutas relativas profundas), y **cabecera de módulo**
en cada fichero de `lib/` diciendo qué hace y quién lo llama.

## El árbol, carpeta por carpeta

### Raíz

| Fichero | Qué es |
|---|---|
| `proxy.ts` | El middleware de esta versión de Next (se llama `proxy`): refresca la sesión de Supabase vía `lib/supabase/middleware.ts` |
| `next.config.ts` · `vercel.json` · `tsconfig.json` · `vitest.config.ts` · `playwright.config.ts` · `eslint.config.mjs` | Configuración. `vitest.config.ts` aliasa `server-only` a `lib/__stubs__/server-only.ts` |
| `AGENTS.md` (+ `CLAUDE.md`, que solo lo incluye) · `README.md` | Instrucciones para agentes y la entrada del repo |
| `design-system/entrenos-online/MASTER.md` | El sistema visual |
| `.github/workflows/` | CI |

### `app/` — rutas

| Carpeta | Qué contiene |
|---|---|
| `app/(app)/` | La app autenticada del entrenador, una carpeta por pantalla: `athletes/`, `carreras/`, `library/`, `chat/`, `knowledge/`, `metodologias/`, `mensajes/`, `sessions/`, `dashboard/`, `perfil/`, `settings/`, `usage/`, `agentes/`, `dev/` (página de diseño). Cada una con `page.tsx` y sus actions al lado. `periodization/` ya NO es una pantalla (15-oct-2026: la temporada vive en Atletas): sus páginas solo redirigen (`/periodization` → `/athletes?vista=temporada`, `/nueva` → el borrador del mapa, `/[id]` y subrutas → la pantalla del dueño, `lib/periodization/plan-viejo.ts`), salvo `/comparar` (función en reserva); la carpeta guarda las server actions del plan que siguen vivas |
| `app/(auth)/` | `login/`, `register/`, `forgot-password/`, `logout/` (este último es un `route.ts`) |
| `app/(legal)/` | `privacy/`, `terms/` |
| `app/api/` | Endpoints HTTP: `chat/` (el copiloto, streaming), `ai/` (`generate-week-v2`, `propose-progression`, `regenerate-block-structure`), `voice/transcribe/`, `mcp/` (servidor MCP de dominio), `coach/` (`recompute-tss`, `repair`), `export/trainingpeaks/` (+ `zwo/`), `library/` (`recent-workouts`, `tags`, `workouts`), `search/` |
| `app/` (raíz) | `layout.tsx`, `page.tsx`, `error.tsx`, `not-found.tsx`, `globals.css` |

### `lib/` — la lógica, por dominio

| Carpeta | Qué contiene |
|---|---|
| `lib/periodization/` | **El núcleo de periodización** (88 módulos): alta del plan y macro por defecto, la Foto (`foto-fill-core.ts`, `fetch-foto-core.ts`), el motor determinista que coloca entrenos del catálogo (`assign-catalog-workouts.ts`, `select-rung-by-{hardness,semantics}.ts`), las doctrinas (`doctrina-*.ts`, `block-modes.ts`, `zone-emphasis.ts`, `microcycle-type-factors.ts`), el PATH B de generación (`path-b-*.ts`, `generate-on-miss-*.ts`) y las consultas (`queries.ts`). Subcarpeta `mapa-temporada/`: el motor puro del mapa de temporada (bloques del entrenador con una casilla por deporte —fase, zona de foco, «sin carga» y nota, todo opcional y en blanco si aún no lo sabe— + carreras → carga prevista, CTL/ATL/TSB y avisos por reglas), su BORRADOR y sus gestos (`borrador.ts`), el plan de cambios sobre un plan guardado (`cambios-de-bloques.ts`) y la casilla guardada en `mesocycle_discipline_intent` (`casillas-guardadas.ts`, `casillas-queries.ts`). Pantalla: la pestaña Temporada de la ficha del grupo, `/athletes/grupos/[id]?tab=temporada` (`components/periodization/mapa-temporada/`, y debajo un MES con sus semanas y sus huecos: `components/grupos/plan-del-grupo/`), con su lectura y escritura del grupo en `lib/grupos/mapa-del-grupo*.ts` y `bloques-del-plan-*.ts`. El mismo mapa para el plan de UN atleta: su lectura en `fuente-del-atleta*.ts` y `plan-del-atleta-queries.ts`, sus reglas en `plan-del-atleta.ts`, su escritura en `plan-del-atleta-escritura.ts` (también el nombre y borrar el plan, lo único que el mapa no edita: «Plan», `components/periodization/mapa-temporada/editar-plan.tsx`), acciones en `app/(app)/periodization/temporada-actions.ts` y pantalla `/athletes/[id]/temporada`. Es EL sitio de los planes de un atleta (no hay pantalla de plan): el enlace a cualquier plan sale de `ruta-del-plan.ts` (`rutaDelPlan`: atleta → su temporada, grupo → su pestaña Temporada). Debajo de su tabla, un MES como el calendario de TP (sus semanas apiladas de lunes a domingo, «Octubre 2026 · Hoy · ‹ ›» en `cabecera-del-mes.tsx`; tocar una semana la resalta y salta a su mes; el mes, sus semanas y la apertura —`?mes=YYYY-MM`— en `temporada.ts`, una cuenta para la página y el mapa): `components/periodization/semana-editable.tsx` (contexto, arrastre y hojas, UNA máquina de estado para todo el mes) con un `microcycle-grid.tsx` por semana (la fila de la semana, con su total bajo la cabecera de la semana), cableada para el atleta en `components/periodization/mapa-temporada/mapa-del-atleta.tsx` (lee las semanas del mes de UNA vez); encima, si las hay, las propuestas de IA pendientes. Sus lecturas y cuentas, UNA vez cada una: `asignaciones-de-semanas-queries.ts` (semanas con sus asignaciones; la usa también `fetchPeriodizationById`), `contexto-de-semana-queries.ts` (sesiones, zonas, piezas, escaleras, hecho, plan del grupo), `indice-de-semanas.ts` (nº de semana y semana en el bloque), `totales-por-disciplina.ts` (LA cuenta única de horas, km y sesiones por disciplina —propuestas sin aceptar fuera, segmentos efectivos, brick repartido, fuerza solo como sesiones, sin duración contadas aparte—: la usan el resumen de la semana, la Foto de solo lectura, los avisos de `lib/coaching/analysis-queries.ts`, lo planificado de la tabla de volúmenes del análisis (`lib/strava/volumenes.ts`) y, con sus huecos (`totalesDeCargas`), la semana del grupo) y, compuestas para el atleta, `mapa-temporada/semanas-del-atleta*.ts`. Compartido por los dos, UNA vez: `escribir-cambios.ts` (EL escritor de bloques de cualquier plan), `estructura-guardada-queries.ts` (la lectura de bloques y semanas), `mezclas-queries.ts` y `atletaDelMapa`; `fuente.ts` (DatosDelMapa/AccionesDelMapa: los componentes no saben si el plan es de un grupo o de un atleta), `temporada.ts` (el horizonte es la temporada entera, hasta la última carrera), `descargas.ts` (descarga por bloque y C/D a mano por semana). `bd-pglite.ts` es un Postgres en memoria SOLO para sus tests. Subcarpeta `equipo/`: la tabla del equipo (la vista Temporada de `/athletes`; una fila por atleta, una columna por semana, `C 10,5`) con el tipo y las horas del MISMO motor del mapa (`semanas-del-equipo.ts` puro, `equipo-queries.ts` la lectura en tanda; pantalla `components/periodization/equipo/`, con el desplazamiento compartido con el mapa en `components/periodization/desplazamiento-por-semanas.tsx`). La Foto (`periodization-foto.tsx`, solo lectura: de lo editable, solo la nota de la semana y el test) cuenta sus filas PLAN y de zona desde lo puesto en el calendario (`foto-plan-puesto.ts`, que solo traduce la cuenta de `totales-por-disciplina.ts` a `weeks[].plan_puesto`) y se monta con el par `foto-del-plan.ts` (`cargarFotoDelPlan`, que lee lo puesto con `fetchAsignacionesDeSemanas`) + `components/periodization/foto-del-plan-solo-lectura.tsx`, en el lado «Foto» de `/athletes/[id]/temporada?vista=foto`, con sus Progresiones y su Cumplimiento debajo (`analisis-del-plan.ts`). Las funciones EN RESERVA de un plan (objetivos de bloque, individualización, motor de la Foto —`foto-fill-toolbar.tsx`—…) salen, encendidas, en el menú «Más» de esa cabecera → `/athletes/[id]/temporada/reserva?plan=<id>` (`reserva-del-plan.ts`). La casilla de cada deporte (`mesocycle_discipline_intent`) la edita SOLO el mapa: el énfasis de calidad de la reserva la guarda sin borrar ni pisar (`intencion-de-calidad-escritura.ts`). LA FORMA PREVISTA (CTL/ATL/TSB del plan), UNA vez para la Foto, el mapa (del atleta y del grupo), el roster y el PMC del análisis: la carga en TSS de `carga-del-plan.ts` (lo PUESTO al atleta en cualquier plan, con su TSS y sus horas de la cuenta única, + la estimación del mapa para las horas que faltan: `cargaDiariaDelPlan`; «≈» si algo es estimado o supuesto, `esEstimada`) proyectada por `formaPrevista` (`lib/strava/metrics.ts`) desde el ancla de hoy (`formaDeHoy`/`formaDeHoyDeLaSerie`, `ctl-de-hoy.ts`: `ok` · `desconocido` · `error`). La lectura es UNA y en tanda (`leerMapasDeAtletas`, `mapa-temporada/fuente-del-atleta-queries.ts`, con lo puesto por `leerLoPuestoDeAtletas`, `carga-del-plan-queries.ts`); la Foto, el roster y el análisis la LEEN del mapa del plan guardado (`forma-del-plan.ts` + `-queries.ts`; la previsión del análisis en `prevision-del-pmc-queries.ts`), no la recalculan. Un plan o una carga que no se pudo leer es `error` dicho en pantalla, nunca «sin plan» ni «CTL desconocido». Ver [`NUCLEO-PERIODIZACION.md`](NUCLEO-PERIODIZACION.md) |
| `lib/planning/` | Carga y calendario puros: PMC/CTL (`pmc.ts`, `ctl-objetivo.ts`, `proyeccion-atp.ts`), TSS (`tss-inverse.ts`, `eco-load.ts`), ventanas de evento y taper (`event-windows.ts`), reparto de zonas (`zone-distribution.ts`), selección de entreno del motor semanal (`workout-selector.ts`), `doctrina-carga.ts`, `family-progress.ts`, `peak-weeks.ts` |
| `lib/orchestrator/` | Lo que quedó del orquestador de agosto: contexto y CTL del atleta (`resolve-athlete-context.ts`, `resolve-athlete-ctl.ts`), `peldano-selection.ts`, `db-helpers.ts`, `types.ts`. Los pipelines macro/meso/micro se retiraron en `b4aa91a` |
| `lib/methodologies/` | Metodologías: consultas, mapeo de fases, propuesta de estructura de fases (`propose-structure.ts`), siembra de objetivos de zona (`seed-zone-targets.ts`), cumplimiento |
| `lib/library/` | **El catálogo** (59 módulos): celdas, casillas y escaleras (`catalog-*.ts`, `peldanos-de-una-pieza.ts`), linaje (`version-lineage.ts`), calentamientos (`warmup-*.ts`, `composicion-calentamiento.ts`), consultas (`queries.ts`, `piece-queries.ts`). La **rejilla derivada** ([`specs/rejilla-derivada/propuesta.md`](specs/rejilla-derivada/propuesta.md)): `derivar-nivel.ts` (las derivadas −vol · −dens · +dens · +vol de cada peldaño suyo), subcarpeta `derivar/` (la celda, su tabla de salidas por pieza y nivel, el oráculo de sus pasos, el plan de los diez niveles —cada nivel apunta a su volumen, con mesetas—, los de máquina y su caso (`maquina.ts`: `estadoDeMaquina`, `planearRehacer`) y su lectura de la base), `generar-diez-niveles.ts` (escribe la cadena como `machine_generated`, de un peldaño o de un nivel entero —«Bajar N… a todos los niveles», `components/library/bajar-el-nivel.tsx`—, la ÚNICA bajada desde que se retiró `propagateFamily` el 16-oct; un peldaño suyo nuevo en un nivel lleno sustituye a uno de máquina), `rehacer-maquina.ts` (P7: rehace en su sitio los de máquina desde su peldaño de arriba), `sustituir-peldano.ts` (la ÚNICA sustitución en su sitio: archiva en `peldanos_sustituidos`, nunca lo suyo ni lo que está en uso) y `rejilla-derivada.ts` (la pantalla de un nivel como datos: la pintan `components/library/rejilla-derivada.tsx` vía `app/(app)/library/rejilla-derivada-actions.ts`, y el copiloto) y `vetos-de-forma.ts` (lo que él descarta en un nivel, en `rejected_cell_shapes`) y `firma-exacta.ts` (la ÚNICA definición de «es el mismo entreno»: la notación canónica, descanso y salida incluidos; la usan «Descartar», la referencia de la rejilla y TODAS las puertas que escriben peldaños para no duplicar); `bd-catalogo-pglite.ts` es SOLO de tests. Lo suyo frente a lo de máquina: `esDelEntrenador`/`esDeMaquina` en `version-lineage.ts`, la ÚNICA definición. El selector de planificación lee su escalera con `escaleraDelNivel` (`lib/periodization/progresion-por-orden.ts`); `tope-espina.ts` (los diez peldaños por nivel). La matriz aritmética que había antes (`matriz-celda.ts`, `lib/workouts/cell-matrix.ts`, «crecer la rejilla», el generador IA de casillas) se retiró el 2026-10-15. **«Pide un entreno»** ([`specs/pide-un-entreno/propuesta.md`](specs/pide-un-entreno/propuesta.md)), subcarpeta `pedido/`: `leer-pedido` (el pedido por reglas, números en palabra incluidos; la duración PEDIDA no se redondea a su grano), `serie` (la serie que dice —repeticiones, dosis y descanso— y el descanso REAL entre esfuerzos de una principal), `buscar` + `buscar-queries` («lo encontró»: zona, forma, pieza, serie y que quepa), `marco` (calentamiento de su doctrina + principal + vuelta y el resto en Z1-Z2; cada pieza múltiplo de 5’ y `total` = la suma real), `relleno` (ese resto al COPIAR una sesión puesta con su duración: lo llama `componerSesionParaCopiar`; y su TSS, el mismo resto, en la carga del atleta y del grupo: `tssDelResto`, `lib/periodization/carga-del-plan.ts`), `verificar` (seguridad con la ley dura de `lib/workouts/ley-dura.ts`, paréntesis de una sola repetición incluidos), `descansos` (los descansos de la principal propuesta con SU doctrina, `lib/workouts/repertorio-de-descanso.ts`: lo que él dijo manda; si no, acotado a sus extremos), `dureza` (¿más dura que su peldaño más duro de N10?, con `measureHardness`), `escalera-del-bloque` (la escalera en la semana 1), `guardar` (lo propuesto, suyo en N10 y de máquina en los otros nueve, con «Deshacer») y `pedir` (el flujo de punta a punta); la llamada es `lib/ai/pedido-de-entreno.ts` (tarea `workout_request` en `model-config.ts`), las acciones finas `app/(app)/library/pedido-actions.ts` y la pantalla `components/library/pide-un-entreno.tsx`, montada en el pop-up «Nueva sesión» del atleta y del grupo (con LA tabla de niveles del pop-up, `TablaDeNiveles`) y en la cabecera del catálogo. Censo generado en [`biblioteca/INVENTARIO.md`](biblioteca/INVENTARIO.md) |
| `lib/workouts/` | **El modelo de entreno compartido**: `structure.ts`, `parser.ts`, `stringify.ts`, `codigos.ts` (códigos de disciplina/zona), dureza (`hardness*.ts`), progresión y escalado (`progression.ts`, `escalado-nivel.ts`, `level-volume.ts`), la sesión leída y sus operadores (`sesion-leida.ts`: cada número de su texto, localizado preguntando al lector; `operadores.ts`: cambiar números como él), los granos con que escribe cada número (`grano.ts`), descansos (`descanso-derivado.ts`, `piso-descanso.ts`), la lectura de series compuestas (`composition.ts`), formatos de fuera (`trainingpeaks-format.ts`, `import-trainingpeaks.ts`, `tp-*.ts` —`tp-csv.ts` es el ÚNICO lector de CSV de TP—, `zwo*.ts`). Regla: si algo del modelo de entreno lo usan ≥2 dominios, vive aquí |
| `lib/ai/` | **La IA.** Subcarpetas por disciplina: `swim/` (calentamientos, revisión experta, transformaciones, técnica, pegado — 19 módulos), `bike/` (el trío de calentamiento: `warmup-proposals` · `warmup-understanding` · `warmup-modification`; carrera lo usa con la disciplina como parámetro, no hay `run/`), `messages/` (borrador de respuesta al atleta). Y **36 módulos planos**: el copiloto (`tools.ts`, `agent-router.ts`, `agent-tools.ts`, `agent-identity.ts`, `*-agent-prompt.ts`, `*-context.ts`, `*-conversation.ts`, `chat-presupuesto.ts`), los generadores (`swim-generator.ts`, `rung-generator.ts`, `catalog-generators.ts`, `week-planner.ts`, `season-brief.ts`, `pedido-de-entreno.ts` —«Pide un entreno», tarea `workout_request`—), la voz (`voice*.ts`) y la infraestructura (`model-config.ts`, `pricing.ts`, `usage-recorder.ts`, `generate-object-guarded.ts`). Ver [`ARQUITECTURA-copiloto.md`](ARQUITECTURA-copiloto.md) |
| `lib/knowledge/` | El RAG: troceo (`chunker.ts`), embeddings (`embedder.ts`), ingesta, búsqueda, citas y anclas (`citation.ts`, `slug.ts`) |
| `lib/athletes/` | Ficha, roster, zonas y umbrales (con sus propuestas), lesiones, foto, y el alta (`alta.ts`: el ÚNICO camino por el que nace una ficha; lo usan `createAthlete` y el alta en bloque del importador). La FC: `guardar-fc-core.ts` (el ÚNICO camino de escritura de la FC: upsert parcial, historial y TSS), `recalcular-tss.ts` (el recálculo tras cambiar cualquier umbral: cada actividad con los umbrales de SU día), «vigente desde» y el valor anterior de cada umbral (`umbrales-con-fecha.ts` puro + `umbrales-con-fecha-core.ts`, sobre el historial `athlete_physiology_history` que escribe la base y lee `getUmbralesPorFecha` en `lib/strava/metrics-sql.ts`) y la FC del histórico como propuesta (`fc-del-historico.ts` + `-queries.ts`, sobre `max-hr.ts` y `threshold-hr.ts`, ESPEJO de `entrenos-atleta/lib/athlete/`) |
| `lib/importacion-tp/` | **El importador de TrainingPeaks para atletas y grupos** (diseño: [`specs/importador-tp-atletas/propuesta.md`](specs/importador-tp-atletas/propuesta.md)). Puros: `nombre-del-fichero`, `filas` (45 columnas → hecho/planificado; `filaDeCrudo` es EL sitio donde una fila pasa a hecha, y lo reutiliza el servidor), `huella` (+ `construirHuella` con el id real del atleta), `emparejar`, `asignar-ficheros` (candidatos, propuesta o mano, «Rellenar con los nombres de los ZIP»), `alta-en-bloque`, `deporte` (`WorkoutType` de TP → `sport_type` estilo Strava), `actividad-de-fila` (fila hecha → columnas de `trainingpeaks_activities`, unidades y ceros), `leer-fichero` (bytes → filas, en el navegador), `pasada-en-seco` (+ `planDeGuardado`: lo que viaja y lo que ya estaba sin viajar, para que «ya estaban» sea el mismo número en la tarjeta y en el resultado), `cruce` (qué se funde con Strava/intervals.icu —con `emparejarTp`—, qué entra solo y qué tendrá TSS), `motivo-sin-tss` (el porqué en palabras del entrenador), `sesiones` (lo que viaja y cómo se parte para el límite de 1 MB), `guardar-en-orden` (el recorrido atleta a atleta con parada y reanudación), `resumen`, `temporada` (el corte del 1-jul: el ÚNICO sitio del corte de temporada, también para el corpus), `nombres`, `consentimiento`, `insertar-sin-pisar` (el bucle común de lo hecho, lo planificado y la potencia: de 500 en 500, y un 23505 es «ya estaba»); los ficheros de entreno (.FIT, F5): `fichero-de-entreno` (un .FIT → día local, deporte, duración y su MMP, en el navegador, con `fit-file-parser` (MIT) cargado al vuelo), `casar-entrenos` (fichero ↔ sesión con `emparejarTp`: no hay regla propia), `pasada-entrenos` (sus cifras en la pasada en seco y lo que viaja), `entrenos` (la cuenta, los trozos por días enteros y el recorrido con parada). Reciben el cliente: `aplicar-core`, `sesiones-core` (guarda lo hecho, sin pisar lo ya importado, y en la misma pasada llama a `planificadas-core`), `planificadas-core` (lo planificado → `corpus_sesiones` con la huella del seudónimo, sus temporadas, y su deshacer por sello), `carga-core` (NUESTRO TSS solo de las que van solas + la cuenta), `cruce-core` (lee lo que cada atleta ya tiene), `entrenos-core` (guarda la potencia en `trainingpeaks_mmp` casando en el servidor, la lee para la pasada y la borra por sello), `deshacer-core`, `importaciones`, `anteriores`. `bd-falsa.ts` es SOLO de tests. F1a (núcleo), F1b (pantalla: `app/(app)/athletes/importar/` + `components/athletes/importar-tp/`) y F2b (guardar lo hecho) construidas el 14-oct; F4a (lo planificado al corpus) y F5 (la potencia de los .FIT), el 15-oct |
| `lib/corpus/` | **El corpus histórico** (F4 del importador: lo planificado de TrainingPeaks, el seudónimo del atleta y el resumen de temporada con el veredicto del entrenador). Esquema en la migración `20261015090000_corpus_temporadas.sql` (aplicada) y en [`specs/importador-tp-atletas/propuesta.md`](specs/importador-tp-atletas/propuesta.md) §3.2. `perfil` (el seudónimo: `perfilDelAtleta` es el ÚNICO paso atleta → seudónimo; asegurarlo, olvidarlo si queda vacío, y la foto anónima `perfil_entonces` con su lista blanca), `temporadas-core` (crea las temporadas con el corte de `lib/importacion-tp/temporada.ts`, la que tiene sesiones nuevas vuelve a pendiente, al deshacer la vacía se borra; y `VEREDICTO_PENDIENTE`/`A_PENDIENTE`, lo que escribe todo el que devuelve algo a pendiente), **`leer` (LA ÚNICA puerta de lectura, §3.6: `paraAtleta` —lo propio identificado y los precedentes anónimos— y `temporadasPropias`, su mitad identificada)**, `nombres-del-roster` (la ÚNICA anonimización de nombres: la usan el prompt y los precedentes), `sesiones` (la ÚNICA lectura de filas de `corpus_sesiones`, `leerSesionesDelPerfil`, y la temporada que lee el resumen), `reglas-de-lectura` (las reglas del prompt, cada una con su procedencia), `resumen-core` (generar y guardar el resumen: roster tapado antes de enviar, uso registrado siempre, el veredicto a pendiente), `minimo-para-resumir` (`DIAS_MINIMOS_PARA_RESUMIR`: por debajo, ni botón ni llamada; puro, lo leen la tabla y `resumen-core`), `veredicto` (confirmar · corregir · pendiente), `temporadas-pasadas` (junta lo que pinta la ficha: temporadas por `leer`, filas por `sesiones`). El módulo puro del resumen (prompt, esquema, saneador, estimación de coste) es `lib/ai/resumen-temporada-historica.ts`; la ruta, `app/api/corpus/resumen-temporada/`; la pantalla, `components/athletes/temporadas-pasadas/` (en la pestaña Periodizaciones de la ficha). `migracion-corpus.test.ts` ejecuta la migración sobre PGlite |
| `lib/grupos/` | Grupos de atletas: el ÚNICO resolvedor de «quién manda» (`quien-manda.ts`: excepción del atleta → grupo → ficha), la pertenencia (`pertenencia.ts`), lecturas de pantalla y escrituras. LAS HORAS/SEMANA son tres números —referencia, mínimo y máximo— con la MISMA forma en la ficha y en el grupo (`athlete_groups.min/max_weekly_hours`, migración `20261016210000`; toda lectura del grupo pide sus columnas con `columnasDelGrupo` + `conRangoDelGrupo`, que sin la migración lee sin el rango), resueltos JUNTOS por `horasDelAtleta` (`lib/periodization/horas-del-bloque.ts`, sobre `quienManda`) para el motor, el mapa, la Foto, la lista y la IA; y editados con UN editor, `components/athletes/editor-de-horas.tsx` (ficha del atleta, ficha del grupo, alta y perfil del atleta), con UNA regla de la curva (`validateAtpVolumeBand`, `lib/schemas.ts`). Plan del grupo (fase 2): [`specs/grupos/plan-del-grupo.md`](specs/grupos/plan-del-grupo.md). Su semana se pinta con las MISMAS piezas que la del atleta (`SemanasConCabecera`, `MarcoDelDia`, `WorkoutCardBody`, `ResumenDeLaSemana`, el panel del hueco con `BuscadorDeBiblioteca`): `semana-del-grupo.ts` traduce cada hueco a tarjeta y a carga (la cuenta es `totalesDeCargas`, una vez); «Duplicar semana» del grupo en `duplicar-huecos.ts` (la regla: lo individual no se sustituye, «Progresar» con la MISMA política del atleta —`progresion-por-orden.ts`— sobre la escalera del hueco, lo que eliges en su tabla —la MISMA del atleta, `components/periodization/tabla-de-peldanos.tsx`, con LA lectura de su selector, `lib/periodization/escaleras-para-elegir.ts`— y su «Escribir otro» —el MISMO del atleta, `components/periodization/escribir-otro-peldano.tsx`, en el nivel de referencia del hueco—, y la huella que la escritura comprueba) y `duplicar-huecos-escritura.ts`. La duración que pidió con «Pide un entreno» («2 h bici series Z4») vive en el hueco (`group_plan_slots.duracion_pedida_s`, migración `20261016200000`): «Poner» y «cambiar» la escriben (`plan-del-grupo-escritura.ts`), «Duplicar» la copia, la tarjeta, el TOTAL, «ver como» y las horas y el TSS del mapa del mes (`cargaDeLosHuecos`, con el `tssDeTramo` del atleta) la cuentan por UNA regla (`duracionDelHueco`, `semana-del-grupo.ts`) y «Aplicar» la lleva a `planned_duration_s` de cada atleta, como el camino del atleta (el resto en Z1-Z2 lo pone `lib/library/pedido/relleno.ts`), sin pisar lo cambiado a mano; sin la migración, el 42703 se detecta una vez por cliente (`leerHuecosDelGrupo`) y todo sigue como antes. Su test contra Postgres: `duracion-en-huecos.test.ts` |
| `lib/carreras/` | **LA CARRERA** (una carrera del calendario, compartida) y la participación (atleta o grupo → carrera, con su prioridad): el ÚNICO resolvedor de las carreras de un atleta y del subgrupo de cada carrera (`carreras-efectivas.ts`: las del grupo ∪ las suyas; ESPEJO en la app del atleta), su lectura de BD (`leer-carreras.ts`, la que usan motor, copiloto, MCP y fichas), afinamiento y transición carrera a carrera (`ventana-de-carrera.ts`), el importador (`importar.ts`), el calendario (`carreras-queries.ts`, `carreras-escritura.ts`). Diseño en [`specs/carreras-compartidas/diseno.md`](specs/carreras-compartidas/diseno.md) |
| `lib/strength/` | Fuerza: catálogo de ejercicios, plan de sesión, pantalla de gimnasio |
| `lib/actividades/` | **LA ACTIVIDAD** (una sesión hecha, de Strava, de intervals.icu o de TrainingPeaks): `reglas.ts` (tolerancias y prioridad por campo, y `TP_RELLENA_MEDIDO` / `TSS_RESPALDO_TP`), `fusion.ts` (detección de la misma sesión —la de TrainingPeaks, por día— y fusión), `streams.ts`, `leer.ts` (la ÚNICA lectura de actividades), `emparejar.ts`. ESPEJO idéntico en la app del atleta. Diseño en [`specs/actividades-multifuente/diseno.md`](specs/actividades-multifuente/diseno.md) |
| `lib/strava/` | Métricas de actividades (de cualquier fuente, leídas por `lib/actividades/`): PMC y su continuación (`formaPrevista`, la ÚNICA proyección de CTL/ATL/TSB), MMP/curva de potencia (`mmp-guardada`: la MMP ya calculada de una sesión sin streams —la de los .FIT de TrainingPeaks— y cómo se combina con la de los streams), zonas, emparejado con asignaciones. El periodo de la pestaña «Carga» del análisis (`periodo-curva.ts`, `?curva=…`: lo siguen la curva y la tabla de volúmenes) y la TABLA DE VOLÚMENES hecho/plan por semana o mes (`volumenes.ts` puro + `volumenes-queries.ts`; pantalla `components/strava/tabla-volumenes.tsx`): sin cuentas propias —lo hecho con `cargaDiaria` para el TSS, el plan con `totales-por-disciplina.ts` y `medidaDeCarga`— y el puente fuerza hecha (`esDeporteDeFuerza`, `discipline.ts`) ↔ `gimnasio` planificado |
| `lib/intervals/` | La CONEXIÓN con intervals.icu (credenciales, plataformas, roster) |
| `lib/publish/` | La PUBLICACIÓN del plan hacia intervals.icu y ficheros de entreno (traduce el plan a su formato) |
| `lib/export/` | Exportación CSV/ZWO/TrainingPeaks |
| `lib/messages/` | Mensajería entrenador↔atleta |
| `lib/mcp/` | El servidor MCP de dominio (`app/api/mcp/`): lectura + propuesta |
| `lib/salud/` | El motor de `npm run salud` y sus comprobaciones (`comprobaciones/`) |
| `lib/coaching/` · `lib/sessions/` · `lib/search/` · `lib/chat/` · `lib/auth/` · `lib/schemas/` | Dominios pequeños: análisis del entrenador, sesiones, buscador global, cliente SSE del chat, formulario de logout, esquemas zod de propuestas/plantillas/sesiones |
| `lib/ajustes/` | Preferencias del entrenador que cambian lo que se ve: las **funciones en reserva** (`funciones-en-reserva.ts`, catálogo puro con dónde sale cada una; `-queries.ts`, lectura/escritura de `profiles.funciones_en_reserva_visibles`), que Ajustes › En reserva enciende y apaga |
| `lib/supabase/` | Clientes de Supabase (servidor, navegador, middleware). **No mover** |
| `lib/__stubs__/` | Stub de `server-only` para Vitest |
| `lib/*.ts` (raíz) | Transversal: `auth.ts`, `schemas.ts` (zod de formularios), `errores.ts` + `errores-registro.ts` (la puerta única de los fallos), `logger.ts`, `rate-limit.ts`, `format.ts`, `zones.ts`, `utils.ts`, y `database.types.ts` (**generado**, no se edita) |

### `components/` — espejo de los dominios

| Carpeta | Qué contiene |
|---|---|
| `periodization/` · `library/` · `athletes/` · `grupos/` · `carreras/` · `sessions/` · `strava/` · `intervals/` · `messages/` · `voice/` · `export/` · `publish/` · `profile/` · `settings/` · `dashboard/` · `usage/` | La UI de cada dominio |
| `chat/` | El hilo del copiloto y sus tarjetas (lo usan `/chat` y los paneles de copiloto de biblioteca y planificación) |
| `domain/` | Piezas de vocabulario reutilizables: badges de zona/disciplina/nivel, avatares, `workout-card` |
| `workouts/` | El editor de pasos de un entreno |
| `empty-states/` · `errores/` · `auth/` · `providers/` | Estados vacíos, banner de error de lectura, formularios de acceso, tema |
| `ui/` | Primitivos (wrappers de Base UI) |
| `layout/` | El shell: sidebar, header, breadcrumbs, paleta de comandos |

### Fuera del código de la app

| Carpeta | Qué contiene y su regla |
|---|---|
| `scripts/` | Solo **herramientas que se vuelven a usar**, cada una con su `npm run`; lo puntual no se versiona, se archiva. Las reglas y la lista, en [`scripts/README.md`](../scripts/README.md). La app no importa nada de aquí |
| `supabase/migrations/` | Las migraciones. **Intocable**: no se mueve ni se renombra |
| `tests/` | `e2e/` (Playwright), `helpers/`, `auth.setup.ts`/`auth.teardown.ts`. Los tests unitarios NO van aquí: van colocados junto a su fichero |
| `docs/` | Documentación: índice en [`docs/README.md`](README.md). Canon en la raíz de `docs/` (este fichero, el copiloto, el núcleo), y carpetas `bd/`, `biblioteca/`, `diseno/`, `metodologias/`, `investigacion/`, `research/`, `salud/`, `specs/`, `ui-review/`, `_archivo/` |

## Dónde va un fichero nuevo

| Vas a escribir… | Va en |
|---|---|
| Una pantalla nueva | `app/(app)/<ruta>/page.tsx` |
| Una server action de esa pantalla | `app/(app)/<ruta>/<tema>-actions.ts`, **fina**: valida, llama a `lib/`, revalida |
| La regla de negocio que esa action necesita | `lib/<dominio>/<tema>.ts` (puro) — y si toca BD, un `<tema>-queries.ts` o `*-core.ts` aparte que reciba el cliente de Supabase |
| Un endpoint HTTP (streaming, fetch desde cliente, webhook) | `app/api/<dominio>/<nombre>/route.ts`, delegando en `lib/` |
| Algo del modelo de entreno que usan ≥2 dominios (parser, estructura, códigos, formatos) | `lib/workouts/` |
| Una tool del copiloto | En `lib/ai/` junto a su familia (`tools.ts`, `swim-tools.ts`, `library-write-tools.ts`, `knowledge-tools.ts`, `alternative-tools.ts`) **y** su nombre en el conjunto del agente en `lib/ai/agent-tools.ts` (si no, `/agentes` miente). Si escribe la estructura del plan (bloques, semanas, horas, % por zona), además en `TOOLS_EN_RESERVA` con su función en reserva, y su action con `exigirFuncionEnReserva`: la estructura la edita el mapa |
| IA específica de una disciplina | `lib/ai/<disciplina>/` siguiendo el contrato de `swim/` y `bike/` |
| Un modelo o cambio de modelo | Solo `lib/ai/model-config.ts` |
| Un componente de un dominio | `components/<dominio>/`; si es vocabulario compartido (badge, avatar), `components/domain/`; si es un primitivo, `components/ui/` |
| Un test unitario | Al lado: `x.test.ts` |
| Un test de extremo a extremo | `tests/e2e/` |
| Una herramienta de línea de comandos | `scripts/` con su `npm run` y su línea en `scripts/README.md`; una sonda de un día, no se versiona |
| Un cambio de esquema | `supabase/migrations/` + regenerar `lib/database.types.ts` + tocar `docs/bd/` |
| Un documento de diseño de un arco | `docs/specs/<arco>/`; cuando se cierra, a `docs/_archivo/` |

## Deuda conocida

Partes del árbol que hoy **no** cumplen la regla. No son el ejemplo a seguir:

- **Las actions no son finas.** 69 ficheros `*actions*.ts` en `app/` suman
  ~28.800 líneas; `app/(app)/periodization/actions.ts` sola pasa de 2.300
  (`createPeriodization` orquesta unas 600 líneas de siembra) y
  `athletes/actions.ts`, `chat/proposals-actions.ts`,
  `library/new-piece-actions.ts` y `periodization/[id]/foto-actions.ts` también
  llevan lógica propia. Sus cabeceras dicen cuál. Al tocar una, se extrae a
  `lib/` lo que se toque; no se añade lógica nueva ahí.
- **`lib/ai/` está mayormente plano** (36 módulos en la raíz frente a 3
  subcarpetas). Las agrupaciones del apartado anterior son de lectura, no de
  carpeta.
- **Lo que dejó sin llamante retirar la pantalla del plan (15-oct-2026)**.
  Retirados el 16-oct: `updatePeriodization`, `deletePeriodization`,
  `coach-week-pattern-actions.ts` (con los escritores de la semana tipo del
  coach y el modo `persist` de `weekly-pattern-grid.tsx`). Se quedan, con
  llamante: `createPeriodization` (plantillas, en reserva, y
  `npm run eval:build-plans`), `upsertPeriodizationGoalEvent` (ese arnés) y
  `[id]/materializacion-actions.ts` (la entrada del horizonte, interruptor
  `MOTOR_HORIZONTE_MATERIALIZACION`; sin sitio en pantalla). Retirado el
  16-oct: el modo EDITABLE de la Foto (no lo montaba nadie) con
  `upsertZoneDistribution`, `upsertRecoveryCycleOverride`,
  `saveMesocycleBlockObjective` y `ciclo-recuperacion-field.tsx`; la Foto es
  solo lectura y la barra del motor vive aparte (`foto-fill-toolbar.tsx`,
  reserva «motor_foto»). `upsertMicrocycleType` y `upsertPlanVolume` se
  quedan: son las de las tarjetas del copiloto, con «motor_foto». Quedan sin
  escritor en pantalla `periodizations.recovery_cycle_weeks_override` (el
  motor lo lee; 0 planes lo tienen) y, fuera de la reserva, la rejilla
  `microcycle_zone_distribution` (solo la escribe el motor de la Foto). Y la
  Foto aún acepta `horizonte`/`estadosPorMicrociclo`/`onActiveMicrocycleChange`,
  que no le pasa nadie.
- **`lib/` importa de `app/`** en al menos un sitio:
  `lib/ai/library-write-tools.ts` importa actions de `app/(app)/library/` y
  `app/(app)/sessions/`. La dependencia debería ir al revés.

## Hacia dónde

Lo que sigue en pie del árbol objetivo, sin fecha: subdividir `lib/ai/` por
agente (`planning/`, `library/`, `shared/` para router, modelos y precios),
adelgazar las actions grandes moviendo su lógica a `lib/<dominio>/`, y dar la
vuelta a la dependencia `lib/ai` → `app/`. Cada movimiento es un lote propio
verificado (`tsc → eslint → vitest → next build`), y este documento se
actualiza en el mismo commit.

## NO mover

- Rutas de `app/` (App Router resuelve por path) y sus actions colocadas.
- `supabase/migrations/`, `lib/database.types.ts` (generado), `lib/supabase/`.
