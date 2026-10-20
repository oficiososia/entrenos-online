# Importador de TrainingPeaks para atletas y grupos — diseño (sin código)

> Estado: **diseño del 14-oct-2026; F1 y F2 construidas el 14-oct, F3, F4 y F5
> (la potencia de los .FIT, [§F5](#f5--los-ficheros-de-entreno-fit-alimentan-la-curva-de-potencia-15-oct))
> el 15-oct** — ver [§4](#4--fases) (el estado de cada fase va al final de §4). Las cuatro decisiones del dueño del
> 14-oct (qué datos, volumen, alta en bloque, privacidad) son entrada y no se
> reabren. Lo que el código y los datos reales desmienten del encargo va en
> [§0](#0--lo-medido-y-lo-que-corrige-el-encargo); las cuatro decisiones que
> quedaban abiertas (peso, corte de temporada, confidencialidad, orden) se
> cerraron el 14-oct y están en [§6](#6--decisiones-cerradas-14-oct).
>
> Medido sin leer filas: cabeceras, recuentos y tamaños de los dos export
> reales de 12 meses que el entrenador tiene en su disco, y la base de
> producción con `SELECT`. Ningún dato personal en este documento.

## 0 · Lo medido y lo que corrige el encargo

| Dato | Valor medido | Consecuencia |
|---|---|---|
| Peso de un ZIP de 12 meses | **25 KB y 37 KB**; dentro, solo `workouts.csv` (130 y 162 KB) | El tamaño no es un problema |
| Límite que muerde primero | **1 MB por llamada a server action** (Next 16.2.6 por defecto; `next.config.ts` no lo cambia), no los 4,5 MB de Vercel | El ZIP se abre en el navegador (como ya hace `import-tp-celda.tsx`) y viajan filas: una llamada por ZIP, ~10-20 % del límite |
| Columnas de `workouts.csv` | **45**, no 42 (25 + 10 HRZone + 10 PWRZone) | — |
| Nombre del ZIP | `WorkoutExport-<Apellido>-<Nombre>-<desde>-<hasta>.zip` | El CSV no dice de quién es, **pero el nombre del fichero sí**, y trae el rango: emparejado propuesto sin renombrar nada |
| Filas por temporada | 592 y 520; con ejecución 342 y 292; con planificado 542 y 469 (duración o descripción). `filas.ts` cuenta también la distancia planificada: **543 y 469**, la fila de más es una de bici ya hecha que solo lleva distancia | 20-90 ZIP ≈ 10.000-50.000 filas en total |
| Solape entre dos descargas | El día frontera (1-jul) sale en las dos: 2 filas idénticas | Deduplicar por huella |
| Dos sesiones del mismo deporte el mismo día | 19 días en dos temporadas; 5 y 10 combinaciones (día, tipo, título) repetidas dentro de un mismo fichero | La clave no puede ser (día, tipo) |
| Relleno de lo hecho | Pulso en el 68 % y 46 %; potencia 242/106; TSS de TP 333/252; RPE 106/69; sensación 102/71; comentario del atleta 46/22 | La FC del histórico tiene base; el TSS por pulso también |
| Hora del entreno | **No existe**: `WorkoutDay` es solo fecha | La detección «misma sesión» contra Strava/intervals (±20 min de comienzo) no sirve: hace falta una regla por día |
| Solape con Strava en producción | El Strava del atleta real empieza el 2026-03-28; su export de TP llega al 2026-07-01 | ~3 meses con la misma sesión por dos vías: el deduplicado contra las fuentes vivas hace falta **desde el primer día** |
| Lo planificado de una temporada (6 columnas) | 40-50 KB ≈ 10-12 mil tokens | Coste del resumen, §5 |

**Supuestos del encargo que el código desmiente** (y cómo queda el diseño):

1. **42 columnas → 45.**
2. **«No identifica al atleta»**: el CSV no, el nombre del ZIP sí. El emparejado
   sale del nombre del fichero y el entrenador lo confirma (§2.2).
3. **4,5 MB**: el límite real es 1 MB por server action, y da igual porque el
   ZIP no viaja.
4. **Peso**: `workouts.csv` no lo trae. Solo está en `metrics.csv`, que la
   decisión 1 deja fuera → el peso NO se importa (decisión **A**, §6): se
   pone a mano en la ficha, como hoy.
5. **«Umbrales calculados del histórico en producción»**: están en la **app del
   atleta** (`entrenos-atleta/lib/athlete/max-hr.ts`, `threshold-hr.ts`, aviso
   en `/zonas`), no en la del entrenador. La FC vive en `athlete_physiology`
   (no en `athlete_thresholds`), y `athlete_threshold_proposals` no puede
   guardarla: su CHECK exige ritmo o W/kg. Y `upsertAthleteHeartRates` (la
   acción del entrenador) guarda la FC **sin recalcular el TSS**: hoy hay que
   pulsar «Recalcular TSS» a mano.
6. **`conLote` no sirve aquí**: es la foto de UN plan (asignaciones, rejilla,
   sellos) atada a una periodización. La importación lleva su propio deshacer
   por sello (§3.4). Sí se reutiliza `restaurarPertenencias` de grupos.
7. **CHECKs de procedencia**: ninguno choca con este diseño (tabla en §5).
   `athlete_performance_history` **no existe** en producción: el corpus §7.2
   está viejo en ese punto.
8. **Riesgo nuevo**: `athletes.email` no es único, y el alta del atleta
   (`handle_new_user`, entrenos-atleta `20260529120000`) le enlaza con
   `update … where lower(email) = … returning id into`. Con dos fichas con el
   mismo email **su registro falla** (más de una fila, y `UNIQUE(user_id)`). El
   alta en bloque necesita un índice único (hoy 1 ficha con email, 0 repetidos).
9. **Orden de fases**: lo hecho va **antes** que el perfil (§4).
10. **Nombre**: el «resumen de temporada» NO es `lib/ai/season-brief.ts` (ese
    traduce el relato del entrenador sobre un plan FUTURO). Va con otro nombre.

Menor: la cabecera de `lib/workouts/tp-zip.ts` decía `WorkoutExport-<fecha>.zip`;
el real lleva apellido, nombre y rango (corregida en F1a).

## 1 · Qué entra y qué no

| Entra | Columnas | Adónde |
|---|---|---|
| **Lo hecho** (filas con `TimeTotalInHours`) | Tipo, día, duración, distancia, FC media/máx, potencia media/máx, energía, velocidad, cadencia, RPE, sensación, comentarios del atleta y del entrenador, IF/TSS de TP (solo referencia) + **la fila entera** en `datos` | Actividades (tercera fuente) → PMC/CTL |
| **Lo planificado** | `Title`, `WorkoutType`, `WorkoutDescription`, `WorkoutDay`, `PlannedDuration`, `PlannedDistanceInMeters` | Corpus → resumen de temporada |
| **Perfil** | FC máx y FC umbral calculadas de las actividades guardadas | Propuesta en la ficha |
| **Atletas y grupos** | La lista que pega el entrenador | `athletes` + `athlete_group_members` |
| **Ficheros de entreno (.FIT)** (F5) | De cada uno, SOLO su MMP (potencia máxima por duración), calculada en el navegador | `trainingpeaks_mmp` → curva de potencia |

| No entra | Por qué |
|---|---|
| Zonas y umbrales de TP | No van en el export; solo en la API de socios (`Coach Get Athlete Zones`), cerrada (`trainingpeaks-export/importacion.md` §2). Y la decisión es usar NUESTRO umbral |
| Roster | TP no lo exporta (solo la API `Coach Get Athletes`): por eso la lista se pega |
| Biblioteca del entrenador | Ni export ni endpoint (`importacion.md` §1.3, §2.3). Ya tiene su importador en `/library` |
| `metrics.csv` (peso, sueño, VFC…) | Decisión 1 |
| Ficheros `.tcx`/`.pwx`/`.gpx` | No hay lector (F5 lee solo .FIT, también `.fit.gz`): se cuentan como «no se leen» |
| La serie de un .FIT (vatios, pulso…) | Cientos de MB en 12 meses: se queda en el navegador; solo viaja su MMP (F5) |
| Minutos por zona de TP | Calculados con zonas de TP que no conocemos: crudos en `datos`, no se usan |
| IF/TSS de TP como carga | Decisión 1: TSS recalculado. Se guardan (`tss_tp`) solo para la comparación de la pasada en seco |
| `Day Off` | No es una sesión |

Nada de scraping ni de API de TrainingPeaks.

## 2 · El flujo del entrenador, de punta a punta

### 2.1 En TrainingPeaks (una vez por atleta y temporada)

1. Cuenta del atleta → *Settings* → *Export Data* (atleta por atleta: TP no
   tiene export de roster).
2. Rango **1-nov → 31-oct** (≤ 12 meses; corte revisado el 20-oct, ver §6 B y
   la guía [`../../importar-trainingpeaks.md`](../../importar-trainingpeaks.md)).
   Dos o tres descargas por atleta: **20-90 en total**.
3. Elegir el **CSV de resumen de entrenos** y, para la curva de potencia, también
   los **ficheros de actividad** (.FIT): pesan, pero se leen en el navegador y
   no se suben (F5). Pueden ir en el mismo ZIP o en otro.
4. **No renombrar ni abrir el ZIP.** TP ya lo nombra con apellido, nombre y
   rango, y eso ES el emparejado. En iPad: dejarlo en Archivos › Descargas sin
   tocarlo — si se toca, Archivos lo descomprime y el `workouts.csv` suelto ya
   no dice de quién es.
5. Las copias («… (1).zip») no molestan: misma huella, se descartan.

### 2.2 En la app: una pantalla, `/athletes/importar`

Se llega desde «Importar de TrainingPeaks» en `/athletes` y desde «Importar
atletas a este grupo» en `/athletes/grupos/[id]` (con el grupo ya puesto). Tres
pasos **en una sola página**, no un asistente de diálogos: en iPad un diálogo
largo pierde el sitio.

**Paso 1 · Atletas** (se salta si ya existen)

- Un cuadro de texto: una línea por atleta, columnas separadas por tabulador
  (pegado de una hoja) o por `;`: **Nombre · Apellidos · Email · Grupo**. Email
  y grupo opcionales.
- «Rellenar con los nombres de los ZIP»: si ya subió los ficheros, propone las
  líneas; él añade emails y grupos.
- Cada línea sale con su estado: *nueva* · *ya existe* (mismo email o mismo
  nombre en su roster: no se duplica) · *error* (email repetido en la lista o
  ya usado). Un grupo que no existe → casilla «crear el grupo X», marcada.
- El email es la puerta del atleta a su app: si se registra con él, el alta lo
  enlaza solo (`handle_new_user`). No hay invitaciones en este repo.

**Paso 2 · Ficheros**

- Botón grande «Elegir ZIP…» (`<input type=file multiple accept=".zip,.csv">`:
  en iPad abre Archivos con selección múltiple) y zona de soltar (vale en
  pantalla dividida).
- Cada ZIP se abre en el navegador (`tp-zip.ts`). Lista agrupada por atleta:
  rango, filas, estado.
- **Emparejado**: las palabras del nombre del fichero contra las del roster y
  las del paso 1, sin tildes, mayúsculas ni orden (así «Apellido1-Apellido2-
  Nombre» no hay que saber partirlo). Exactamente uno → propuesto. Cero o
  varios → desplegable vacío, y ese ZIP no entra hasta que elija. **Nunca se
  empareja en silencio**: misma prudencia que `lib/intervals/roster-match.ts`,
  que por eso no usa el nombre; aquí el nombre es la única señal y por eso se
  enseña.
- Un CSV suelto se admite, siempre con atleta elegido a mano.

**Paso 3 · Pasada en seco** (nada se escribe todavía)

Una tarjeta por atleta, con cifras:

- Sesiones hechas que entran · que ya estaban (importación anterior) ·
  repetidas entre ZIP (descartadas) · que coinciden el mismo día con Strava o
  intervals.icu (se funden: no cuentan dos veces).
- Días planificados que van al corpus y temporadas que salen.
- TSS: cuántas tendrán TSS nuestro con los umbrales de hoy y cuántas no, con el
  porqué («falta FC umbral»); y nuestro TSS frente al de TP por disciplina, solo
  para mirarlo.
- La FC del histórico que se va a proponer (§3.3).

Arriba, la **casilla de consentimiento** (obligatoria, §3.5) y el botón
«Importar N atletas · M sesiones».

**Aplicar**: una llamada por ZIP, en orden, con barra de progreso. Si una
falla se para y dice cuál; lo escrito queda con su sello y se puede deshacer o
reintentar (reintentar no duplica: huella).

**Deshacer**: en la misma pantalla y en «Importaciones anteriores», debajo.
Borra lo que lleva su sello (actividades, corpus, resúmenes), devuelve los
grupos como estaban (`restaurarPertenencias`) y borra los atletas que creó
**si siguen sin cuenta y sin nada más**; si no, los deja y lo dice.

**iPad**: objetivos táctiles ≥ 44 px, nada que dependa del hover, tarjetas en
una columna en vertical; verificado a 1366×1024 y 1024×1366.

## 3 · Modelo de datos

### 3.1 Lo hecho → tercera fuente `trainingpeaks`, tabla propia

**Decidido: tabla `trainingpeaks_activities` y `Fuente = "strava" |
"intervals" | "trainingpeaks"`.** Reutilizar `intervals_activities` se descarta:

| Si se reutilizara `intervals_activities` | Qué pasaría |
|---|---|
| Sus triggers (`private.auto_match_intervals_activity`, `sincronizar_hecho`) | Intentarían marcar «hechas» asignaciones con filas históricas |
| Su `source` | Es la plataforma dentro de intervals.icu; la licencia de Strava (`soloStrava`) lo lee |
| Su detección por comienzo ±20 min | TP no tiene hora: habría que inventarla, y el solape mar-jul 2026 contaría doble |
| Su dueño | La traída de intervals.icu de la app del atleta escribe esa tabla por id |

Coste de la tercera fuente: `reglas.ts` (una regla y un parámetro),
`fusion.ts` (la detección por día), `leer.ts` (lee una tercera tabla,
tolerando que no exista, como ya hace con intervals), `metrics-backfill.ts`
(sabe en qué tabla escribir el TSS). **ESPEJO**: los tres ficheros se copian a
entrenos-atleta en la misma entrega; si no, el CTL del atleta y el del
entrenador difieren («dos CTL»). **Sin triggers**: una fila de TP nunca marca
«hecho» (es anterior al plan; en el solape ya lo hace Strava).

**Las reglas** (en `reglas.ts`, parámetros y no verdades):

- **Misma sesión**: fila de TP ≡ fila viva si mismo día local + misma familia
  (nado/bici/carrera; sin deporte no descarta) + duración ±10 %
  (`TOLERANCIA_DURACION`, la misma). Varias candidatas → la de duración más
  cercana. Cada fila viva reclama como mucho una de TP.
- **Representante**: Strava → intervals → TP (TP solo cuando va sola). La hora
  la da la fila viva; una actividad solo de TP tiene fecha sin hora y la
  pantalla no inventa una.
- **Fusión**: lo medido intervals → strava → trainingpeaks; nombre strava →
  intervals → trainingpeaks. Campos nuevos `rpe`, `sensacion`,
  `comentario_atleta`: trainingpeaks → intervals (`perceived_exertion`, `feel`).
- **TSS**: el NUESTRO, `computeTSS` sobre los campos fundidos, guardado en la
  representante. Parámetro nuevo `TSS_RESPALDO_TP = false` (decisión 1): el TSS
  de TP nunca entra en el PMC; si algún día cambia, es una línea.
- **Entre ZIP de TP**: huella = (atleta, día, tipo, título normalizado, orden de
  ese tipo+título en el día). Misma huella → una vez. **Lo ya importado no se
  pisa**: cuenta como «ya estaba».
- **Tipos**: Bike→`Ride`, Run→`Run`, Swim→`Swim`, Strength→`WeightTraining`,
  MTB→`MountainBikeRide`; Brick, Custom y el resto → `Workout` (sin familia,
  TSS solo por pulso); Day Off → fuera.
- **Id**: `tp-<uuid>`; `leerActividad` elige tabla por el prefijo.

**Columnas** (esbozo): `id`, `athlete_id` (FK, cascada), `importacion_id` (FK a
`tp_importaciones`, cascada), `huella` (único por atleta), `workout_day date`,
`sport_type`, `name`, `moving_time_s` (de la duración total de TP),
`distance_m`, FC media/máx, potencia media/máx, `kilojoules`, velocidad y
cadencia media/máx, `rpe`, `sensacion`, `comentario_atleta`,
`comentario_entrenador`, `tss`, `if_factor` (nuestros), `tss_tp`, `if_tp`
(referencia), `datos jsonb` (la fila entera). Índice (`athlete_id`,
`workout_day`). **RLS**: entrenador todo (`fn_athlete_managed_by_coach`);
atleta lectura + UPDATE solo de `tss`/`if_factor` por grant de columna (su app
también recalcula el TSS, y sin ese permiso PostgREST respondería 204 con cero
filas: el fallo mudo que `metrics-backfill` ya cuenta como `blocked`).

### 3.2 Lo planificado → corpus (tablas `corpus_*`, sin FK al plan vivo)

| Tabla | Qué guarda |
|---|---|
| `corpus_perfiles` | Un seudónimo por atleta (`id`, `coach_id`) |
| `corpus_identidad` | La ÚNICA unión perfil ↔ `athletes.id` (FK en cascada). Al borrarse, un trigger borra el perfil y todo lo suyo: un seudónimo sigue siendo dato personal, y «olvidar a un atleta» tiene que ser de verdad |
| `corpus_sesiones` | Las filas planificadas (6 columnas + huella + `importacion_id`), por perfil. **Sin comentarios, RPE ni nada ejecutado** (regla validada: nunca usar lo ejecutado para detectar estructura) |
| `corpus_temporadas` | Perfil, desde/hasta, el perfil anónimo de entonces (niveles, horas, días, limitador, los que haya), el **resumen** (jsonb, cada afirmación cita sus semanas en `corpus_sesiones`), modelo, coste, y el **veredicto del entrenador** (pendiente · confirmado · corregido + su texto) |

#### Esquema definitivo (15-oct, F4 · esquema)

Migración `supabase/migrations/20261015090000_corpus_temporadas.sql`
(**aplicada en producción el 15-oct**; una tabla del corpus que no se puede
leer es un error dicho y anotado, nunca «no hay corpus»: el aviso «falta
aplicar la migración» se retiró al integrar F4), tipos a
mano en `lib/database.types.ts`, y ejecutada de verdad sobre Postgres en
memoria en `lib/corpus/migracion-corpus.test.ts` (13 casos: RLS, olvido, sello,
CHECKs, idempotencia). **Los nombres de aquí son los EXACTOS**: el importador
(F4 · corpus) y el resumen (F4 · IA) se guían por ellos.

```
corpus_perfiles    id uuid PK default gen_random_uuid()
                   coach_id uuid NOT NULL default auth.uid() → auth.users ON DELETE CASCADE
                   created_at timestamptz NOT NULL default now()
                   índice (coach_id)

corpus_identidad   perfil_id uuid PK → corpus_perfiles ON DELETE CASCADE
                   athlete_id uuid NOT NULL → athletes ON DELETE CASCADE
                   created_at timestamptz NOT NULL default now()
                   UNIQUE (athlete_id)                         corpus_identidad_un_perfil_por_atleta
                   AFTER DELETE → private.corpus_olvidar_perfil() (trigger corpus_identidad_olvido)

corpus_sesiones    id uuid PK default gen_random_uuid()
                   perfil_id uuid NOT NULL → corpus_perfiles ON DELETE CASCADE
                   importacion_id uuid NOT NULL → tp_importaciones ON DELETE CASCADE
                   huella text NOT NULL
                   workout_day date NOT NULL                   ← WorkoutDay
                   tipo text NOT NULL                          ← WorkoutType, tal cual
                   titulo text NOT NULL default ''             ← Title
                   descripcion text NOT NULL default ''        ← WorkoutDescription, sin tocar
                   duracion_planificada_h numeric              ← PlannedDuration (horas)
                   distancia_planificada_m numeric             ← PlannedDistanceInMeters
                   created_at timestamptz NOT NULL default now()
                   UNIQUE (perfil_id, huella)                  corpus_sesiones_huella_unica
                   CHECK starts_with(huella, perfil_id::text||'|')   corpus_sesiones_huella_del_perfil
                   CHECK duracion/distancia null o > 0         corpus_sesiones_{duracion,distancia}_positiva
                   CHECK duración o distancia o descripción con algo no blanco
                                                               corpus_sesiones_es_planificada
                   índices (perfil_id, workout_day), (importacion_id)

corpus_temporadas  id uuid PK default gen_random_uuid()
                   perfil_id uuid NOT NULL → corpus_perfiles ON DELETE CASCADE
                   desde date NOT NULL, hasta date NOT NULL
                   perfil_entonces jsonb NOT NULL default '{}'
                   resumen jsonb                               (null hasta generarlo)
                   estado text NOT NULL default 'pendiente'    pendiente · generado · error
                   modelo text, coste_usd numeric(10,6), error_mensaje text, generado_at timestamptz
                   veredicto text NOT NULL default 'pendiente' pendiente · confirmado · corregido
                   veredicto_texto text, veredicto_at timestamptz
                   created_at timestamptz NOT NULL default now()
                   UNIQUE (perfil_id, desde)                   corpus_temporadas_una_por_inicio
                   CHECK hasta >= desde y hasta - desde <= 365 corpus_temporadas_rango
                   CHECK perfil_entonces objeto; resumen null u objeto
                   CHECK estado 'generado' ⇒ resumen ≠ '{}' + modelo + generado_at
                                                               corpus_temporadas_generado_completo
                   CHECK coste_usd null o >= 0
                   CHECK veredicto ≠ 'pendiente' ⇒ estado = 'generado'
                                                               corpus_temporadas_veredicto_sobre_resumen
                   CHECK (veredicto = 'pendiente') = (veredicto_at is null)
                                                               corpus_temporadas_veredicto_fechado
                   CHECK 'corregido' ⇒ veredicto_texto con algo no blanco
                                                               corpus_temporadas_correccion_con_texto
```

**RLS — solo el entrenador que lo importó** (todas `to authenticated`):

| Tabla | Política | Permisos de tabla |
|---|---|---|
| `corpus_perfiles` | `coach_id = (select auth.uid())` (patrón de `tp_importaciones`) | `select, insert, delete` |
| `corpus_identidad` | `perfil_id in (perfiles míos)`; al INSERTAR, además `fn_athlete_managed_by_coach(athlete_id)` | `select, insert, delete` |
| `corpus_sesiones` | `perfil_id in (perfiles míos)`; al INSERTAR, además `importacion_id in (importaciones mías)` | `select, insert, delete` |
| `corpus_temporadas` | `perfil_id in (perfiles míos)` | `select, insert, delete` + `update (perfil_entonces, resumen, estado, modelo, coste_usd, error_mensaje, generado_at, veredicto, veredicto_texto, veredicto_at)` |

Nada a `anon`; ninguna política para el atleta (su app no lee `corpus_*`).
**Por qué por dueño del perfil y no por `fn_athlete_managed_by_coach` vía la
identidad**: (1) así ninguna lectura del corpus pasa por la identidad, que es lo
que el diseño aísla; (2) si un atleta cambia de entrenador, su corpus NO le
sigue: son las prescripciones del anterior. Consecuencia asumida: mientras
exista el seudónimo del entrenador anterior, el nuevo no puede crear otro para
ese atleta (`UNIQUE (athlete_id)` → 23505); con un solo entrenador hoy, no pasa.

**Reglas para el importador (F4 · corpus)**:

1. **Un seudónimo por atleta, reutilizado**: se busca en `corpus_identidad` por
   `athlete_id`; si no hay, `insert` en `corpus_perfiles` (`returning id`) y
   luego en `corpus_identidad`. Deshacer OLVIDA el seudónimo que se queda
   vacío (sin sesiones ni temporadas): borra su identidad y el trigger se
   lleva el perfil. Un seudónimo sigue siendo dato personal: no se deja uno
   vacío apuntando al atleta. (Esta regla decía lo contrario —«deshacer NO
   borra perfil ni identidad»— y se construyó así desde F4a.)
2. **Qué filas**: las de `filaDeCrudo` con `planificado !== null` (lo hecho va a
   `trainingpeaks_activities`; una fila puede ir a las dos). `workout_day ←
   fila.dia`, `tipo ← fila.tipo`, `titulo ← fila.titulo`, `descripcion ←
   fila.descripcion`, `duracion_planificada_h ← planificado.duracionH`,
   `distancia_planificada_m ← planificado.distanciaM`. Ni una columna más.
3. **Huella**: `construirHuella(perfilId, fila, orden)` — el MISMO `orden` que
   viaja para la actividad, con el SEUDÓNIMO donde la actividad lleva el id del
   atleta (la CHECK niega cualquier otra). «Ya estaban»: leer las huellas del
   perfil paginando (PostgREST corta en 1.000); un 23505 por carrera = ya estaba.
4. **Temporadas**: por cada `temporadaDe(dia)` de lo guardado, `insert …
   on conflict (perfil_id, desde) do nothing` (`upsert` con `ignoreDuplicates:
   true`; un `upsert` que actualice choca con el permiso de columna: 42501).
5. **Deshacer**: borrar `corpus_sesiones` por `importacion_id`, perfil a perfil;
   después, la temporada que se queda sin sesiones en `[desde, hasta]` se borra,
   y la que pierde parte vuelve, en UN `update`, a `estado = 'pendiente'`,
   `resumen = null`, `veredicto = 'pendiente'`, `veredicto_at = null`.
6. **Olvidar a un atleta**: `delete from corpus_identidad where athlete_id = …`
   (o borrar la ficha): el trigger borra el perfil y, en cascada, todo lo suyo.

**Reglas para el resumen (F4 · IA)**:

1. Lee UNA temporada de UN perfil: `corpus_sesiones` del perfil con
   `workout_day` en `[desde, hasta]`, solo esas 6 columnas, con los nombres del
   roster cambiados por «[atleta]» antes de enviar (§3.6.1).
2. Éxito: un `update` con `estado = 'generado'`, `resumen` (objeto NO vacío),
   `modelo`, `generado_at`, `coste_usd`, `error_mensaje = null`. Fallo de una
   temporada SIN resumen: `estado = 'error'`, `error_mensaje` y el `coste_usd`
   si lo hubo; si ya tenía uno generado, el fallo NO toca la fila (ni el
   resumen ni su veredicto). Nunca un
   resumen vacío (la CHECK lo niega). El gasto va además a `ai_usage`
   (`usage-recorder`).
3. Regenerar una temporada con veredicto: en el MISMO `update`, `veredicto =
   'pendiente'` y `veredicto_at = null` (el veredicto es sobre el resumen que él
   leyó, no sobre el siguiente).
4. **Procedencia**: cada afirmación de `resumen` lleva `citas: { semanas:
   ["AAAA-MM-DD" (lunes)], sesiones: [corpus_sesiones.id] }`, al menos una lista
   con algo. La forma del resto de `resumen` la fija su esquema zod (sin
   `.min(1)` en campos opcionales).
5. **Veredicto**: `confirmado` (texto opcional) o `corregido` (texto
   obligatorio), siempre con `veredicto_at`.
6. **`perfil_entonces`** (lo pone el entrenador o se propone; claves
   opcionales): `{ niveles: { natacion, ciclismo, carrera }, horas_semana,
   dias_semana, limitador, distancia_objetivo }`. Nunca nombre, email, grupo,
   fisiología ni fechas más finas que el mes: es lo que ven los precedentes de
   otros atletas (§3.6.2).

El resumen: una llamada por temporada (corpus §10), prompt con las reglas de
lectura ya validadas (la notación cambia entre años, dos calendarios
superpuestos, competiciones sin fila, consolidación = cierre de mesociclo).
Tarea nueva en `model-config.ts`; coste registrado por `usage-recorder`.

### 3.3 Perfil → sin tabla nueva

- **FC máx y FC umbral**: los módulos PUROS de la app del atleta (`max-hr.ts`,
  `threshold-hr.ts`) se copian ESPEJO a `lib/athletes/` (mismos parámetros:
  12 meses, la 3.ª más alta, mínimo 8 sesiones, nado fuera, anclas por sexo).
  Se calculan al vuelo sobre `leerActividades` (todas las fuentes): es una
  propuesta que se recalcula, no hace falta guardarla. El «hoy» de la ventana
  es la última actividad si el atleta no tiene nada reciente.
- En la tarjeta de umbrales de la ficha: «Del histórico: FC máx X (3.ª más alta
  de N sesiones de carrera del último año) · FC umbral ≈ Y» + **Usar**. Solo
  si el campo está vacío (nunca pisa, misma regla que la app del atleta); si
  está lleno y difiere ≥ 5 lpm, una línea discreta, sin botón que pise.
- **Usar** = `upsertAthleteHeartRates` + `backfillTssForAthlete` (el recálculo
  se añade a la acción, y así lo gana también la edición manual) + registro en
  `athlete_field_history` con `updated_by_role = 'coach'`.
- **Peso**: no se importa (decisión A, §6). Se pone a mano en la ficha.

### 3.4 La importación y su deshacer

`tp_importaciones`: `id`, `coach_id`, `created_at`,
`consentimiento_declarado_at`, `consentimiento_version`, `atletas_creados
uuid[]`, `grupos_creados uuid[]`, `pertenencias_antes jsonb`, `resumen jsonb`
(las cifras de la pasada en seco), `deshecha_at`. RLS: `coach_id = auth.uid()`.
Todo lo que escribe la importación lleva `importacion_id`: deshacer es borrar
por sello, sin fotos. Nada salta RLS: no hace falta ni service_role ni RPC.

### 3.5 Consentimiento (decisión 4, anotado)

- **Lo gestiona el entrenador**: él tiene la relación con el atleta y su
  consentimiento; la app trata los datos por cuenta suya. La FC es dato de
  salud (RGPD art. 9): consentimiento explícito, que él declara.
- **La app lo deja escrito**: casilla obligatoria por importación, con fecha,
  quién y versión del texto: «Tengo el consentimiento de estos atletas para
  importar su histórico de TrainingPeaks, incluidos pulso, RPE, sensaciones y
  comentarios».
- **Transparencia**: el atleta ve su histórico importado en su app (lectura
  propia por RLS) — y así su CTL es el mismo que ve el entrenador.
- **Retirada**: deshacer la importación o borrar la ficha borra sus
  actividades de TP y su corpus (cascada + trigger de identidad).
- La lista blanca del importador de la BIBLIOTECA (`TP_ALLOWED_COLUMNS`) **no
  se toca**: es otro importador con otra regla. Este lleva su propia lista de
  columnas, escrita y justificada en su cabecera.

### 3.6 Confidencialidad entre atletas en el corpus (aprobada 14-oct, decisión C)

1. **Lo que no llega no se puede citar.** Al modelo del resumen va UNA
   temporada de UN atleta, solo las 6 columnas planificadas, sin nombre; los
   nombres del roster que aparezcan en títulos o descripciones se cambian por
   «[atleta]» antes de enviar.
2. **Una sola puerta de lectura**: `lib/corpus/leer.ts`, `paraAtleta(id)`: sus
   temporadas, identificadas; las de otros, solo como precedente anónimo
   (perfil + distancia + «temporada 24/25»; sin nombre, email, grupo ni fecha
   más fina que el mes). La garantía no es una instrucción al modelo: es que el
   dato no le llega.
3. **Quién lo ve**: solo el entrenador (RLS solo entrenador; la app del atleta
   no lee `corpus_*`). El borrador de mensajes al atleta (`lib/ai/messages/`)
   no recibe nunca precedentes de otros atletas.
4. **Riesgo residual** (asumido por el dueño al aprobar C): con 10-30 atletas
   en un club, «70.3, N6/N4, 8 h, 24/25» puede reidentificar. Para el
   entrenador no es secreto (son suyos); para un texto que llega a otro atleta
   sí, y por eso el punto 3.

### 3.7 Dónde va cada pieza (`docs/ESTRUCTURA.md`)

| Pieza | Fichero |
|---|---|
| Abrir el ZIP | `lib/workouts/tp-zip.ts` (existe; corre en el navegador) |
| Trocear el CSV | Sacar `parseCsv` (hoy privado) de `lib/workouts/import-trainingpeaks.ts` a `lib/workouts/tp-csv.ts`: un solo lector de CSV de TP |
| Dominio nuevo | `lib/importacion-tp/`: `nombre-del-fichero.ts`, `filas.ts` (45 columnas → hecho/planificado), `huella.ts`, `emparejar.ts`, `alta-en-bloque.ts`, `pasada-en-seco.ts` (puros, tests al lado); `aplicar-core.ts`, `deshacer-core.ts` (reciben el cliente) |
| Crear un atleta | Extraer el núcleo de `createAthlete` (`athletes/actions.ts:82`) a `lib/athletes/alta.ts`: ficha individual y alta en bloque crean por el MISMO camino |
| Actividades | `lib/actividades/{reglas,fusion,leer}.ts` + `lib/strava/metrics-backfill.ts`, ESPEJO en entrenos-atleta |
| FC del histórico | `lib/athletes/max-hr.ts`, `threshold-hr.ts` (ESPEJO de `entrenos-atleta/lib/athlete/`) |
| Corpus | `lib/corpus/` (cortar temporadas, leer con confidencialidad) + `lib/ai/resumen-temporada-historica.ts` + `app/api/corpus/resumen-temporada/route.ts` (`maxDuration = 300`, una temporada por llamada) |
| Pantalla | `app/(app)/athletes/importar/page.tsx` + `importar-actions.ts` (fina) + `components/athletes/importar-tp/` |
| Ficheros de entreno (F5) | `lib/workouts/tp-zip.ts` (`abrirZip` por trozos, `descomprimirGzip`) + `lib/importacion-tp/{fichero-de-entreno,casar-entrenos,pasada-entrenos,entrenos,entrenos-core}.ts` + `lib/strava/mmp-guardada.ts` + `components/athletes/importar-tp/potencia-importada.tsx` |

### 3.8 Migraciones (las aplica el dueño; el código tolera que falten)

| # | Fichero | Fase | Qué | Cuándo |
|---|---|---|---|---|
| 1 | `…_atletas_email_unico.sql` | F1 | Índice único parcial sobre `lower(email)` | Antes del primer alta en bloque (0 repetidos hoy) |
| 2 | `…_importaciones_tp.sql` | F1 | `tp_importaciones` + RLS | Con F1 |
| 3 | `…_actividades_trainingpeaks.sql` | F2 | `trainingpeaks_activities` + índices + RLS + grant de columna | **Después** de desplegar las DOS apps |
| 4 | `20261015090000_corpus_temporadas.sql` (escrita el 15-oct, §3.2) | F4 | Las 4 tablas `corpus_*` + RLS + trigger de olvido | **Aplicada** (15-oct) |
| 5 | `20261015150000_trainingpeaks_mmp.sql` (§F5) | F5 | `trainingpeaks_mmp` + RLS (sin UPDATE) | **SIN APLICAR**: cuando quiera la curva con la potencia de TP |

Cada una con su `database.types.ts` regenerado y su línea en `docs/bd/`.

## 4 · Fases

| Fase | Qué | Entregable verificable | Jornadas |
|---|---|---|---|
| **F1** | Alta en bloque + subida multi-ZIP + emparejado + pasada en seco | (a) Pegar 5 atletas de prueba con grupo → creados en su grupo; Deshacer → roster y grupos como antes. (b) Con los 2 ZIP reales y una copia «(1)»: atleta propuesto por el nombre del fichero; 592 + 520 filas, la copia y las 2 del día frontera descartadas; cifras iguales a las de §0. **Nada de TP escrito.** En iPad, las dos orientaciones | 3 |
| **F2** | Lo hecho → actividades + CTL | Importar los 2 ZIP del atleta real: sus sesiones de mar-jul 2026 salen UNA vez (fundidas con Strava) en el listado y en el PMC; el CTL de hoy es el mismo en la ficha del entrenador y en la app del atleta; Deshacer devuelve el CTL anterior al decimal. Tests de la regla por día (doble sesión, sin deporte, ±10 %) | 3 |
| **F3** | Perfil: FC del histórico | La tarjeta propone FC máx/umbral con las sesiones que la sostienen; Usar → FC guardada, TSS recalculado (las de TP sin umbral pasan a hrTSS) y el CTL se mueve | 1,5 |
| **F4** | Resumen de temporada | Las 2 temporadas reales resumidas con procedencia (cada mesociclo cita sus semanas); coste por temporada visible en `/usage`; él pone su veredicto; un test prueba que el copiloto de OTRO atleta solo ve el precedente anónimo. **Antes de lanzar las 20-90**: él dice «sí, esto es lo que hice» (la prueba barata del corpus §8) | 3 |
| | | **Total** | **10,5** |

### Estado de F1 (14-oct)

F1 se parte en dos entregas:

- **F1a · el núcleo, sin pantalla — construida.** `lib/workouts/tp-csv.ts`
  (el único lector de CSV de TP), `lib/athletes/alta.ts` (el único camino de
  alta de una ficha, lo usan `createAthlete` y el alta en bloque),
  `lib/importacion-tp/` (nombre del fichero, filas, huella, emparejado, alta en
  bloque, pasada en seco, aplicar y deshacer) y las migraciones 1 y 2 **sin
  aplicar**. Medido con los dos ZIP reales de 12 meses: 592 + 520 filas, 342 +
  292 hechas, 543 + 469 planificadas, las 2 filas del día frontera repetidas
  entre las dos descargas, 1.113 repetidas con una copia «(1)» de cada una.
- **F1b · la pantalla — construida (14-oct).** `app/(app)/athletes/importar/`
  con sus tres pasos en una página, la action fina que llama a
  `aplicarImportacion` y `deshacerImportacion`, «Importaciones anteriores»
  y `components/athletes/importar-tp/`.
  Entradas: «Importar de TrainingPeaks» en `/athletes` e «Importar atletas a
  este grupo» en la ficha del grupo (`?grupo=<id>`). Verificada a 1366×1024 y
  1024×1366 con `hasTouch`. **En F1 aplicar solo crea atletas y grupos: la
  pantalla lo dice antes del botón («Crear N atletas», sin prometer sesiones) y
  en el resultado.** Pendiente de probar en vivo (con escritura real) por una
  persona: crear y deshacer.

### Estado de F2a (14-oct) — `trainingpeaks` como tercera fuente, sin el importador

Construida en `entrenos-online` (rama `f2a-tp-actividades`), **sin aplicar la
migración** `20261014140000_actividades_trainingpeaks.sql` (después de
desplegar las DOS apps). Hecho: `Fuente` con `"trainingpeaks"`; `fusion.ts`
(`FilaTp`, `emparejarTp`, `Actividad.sin_hora`, `trainingpeaks_id`, `rpe`,
`sensacion` y los dos comentarios); `leer.ts` (`leerTp` tolera la tabla
ausente, `leerActividad("tp-…")`, la ventana del día entero);
`metrics-backfill.ts` (guarda el TSS en la fila representante, y si va sola en
la de TrainingPeaks); `lib/importacion-tp/deporte.ts`. F2b (escribir las
filas desde el importador) está más abajo; falta copiar los ficheros ESPEJO a
`entrenos-atleta`.

Decisiones que la spec no fijaba: `TP_RELLENA_MEDIDO = false` (una actividad
con fuente viva toma lo medido —y el deporte— solo de Strava/intervals.icu;
TrainingPeaks aporta RPE, sensación y comentarios): así el TSS que se guarda en
la fila viva no depende de la de TrainingPeaks y Deshacer devuelve el CTL
exacto. `solo_strava` sigue siendo `true` para Strava + TrainingPeaks (lo
medido es de Strava); es `false` para una sesión solo de TrainingPeaks.
`rpe`/`sensacion` no se mezclan con `perceived_exertion`/`feel` de intervals.icu
(la app no los lee y sus escalas no están contrastadas). La tabla de
TrainingPeaks no se "recuerda" ausente: es una consulta más, en paralelo, que
PostgREST contesta desde su caché.

Decisiones de F1a que la spec no fijaba: `aplicarImportacion` se **niega a
aplicar si alguna línea tiene error** (no resuelve ambigüedades sola) y salta
las `ya_existe` sin moverlas de grupo; el mismo email en una ficha ajena
(nombre distinto) es error, y con el nombre de la misma persona es
`ya_existe`; el emparejado distingue coincidencia **exacta** de **parcial**
(un segundo apellido que TP no trae) y propone solo con un candidato.

Decisiones de F1b que la spec no fijaba: «crear el grupo X» desmarcado deja a
sus atletas **sin grupo** (`gruposQueNoSeCrean`); el grupo de `?grupo=` entra
como `grupoPorDefecto` del núcleo (lo aplican por igual la pantalla y el
servidor, que vuelve a leer el texto); una línea nueva con el mismo nombre que
otra **avisa pero no bloquea** (dos personas pueden llamarse igual; el email las
distingue); lo que el entrenador elige a mano para un fichero apuntando a una
línea nueva **se invalida si esa línea cambia de nombre** (nunca se mueve en
silencio a otra persona); «Rellenar con los nombres de los ZIP» no repite a
quien ya está en el cuadro o en el roster; el botón de crear se apaga si falta
la migración de `tp_importaciones`; el resumen guardado en la importación son
solo números, sin nombres.

### Estado de F2b (14-oct) — el importador GUARDA lo hecho

Construida en `entrenos-online` (rama `f2b-tp-sesiones`), sobre F2a. Las
migraciones `20261014130100_importaciones_tp.sql` y
`20261014140000_actividades_trainingpeaks.sql` ya están aplicadas
(comprobado en producción el 14-oct): el camino «falta aplicar la migración»
(el aviso con su nombre, el botón apagado por ella) se retiró, y una tabla que
no se puede leer es un error normal, anotado en el registro. Qué hace:

- **Guardar** (`sesiones-core.ts`): una llamada por trozo (`guardarSesionesAction`).
  Al servidor viaja solo `{ orden, crudo }` (las columnas del CSV) y él lo vuelve
  a interpretar con `filaDeCrudo` / `columnasDeActividad`; la huella se recalcula
  con el id REAL del atleta, y el `orden` NO se renumera por trozo (si no, la
  2.ª sesión del día sola en su trozo chocaría con la 1.ª). Lee las huellas ya
  guardadas (paginando), inserta las nuevas de 500 en 500 y trata un 23505 por
  carrera como «ya estaba». Lo ya importado NUNCA se pisa.
- **El TSS, sin tocar lo vivo** (`carga-core.ts`): con el último trozo de cada
  atleta, `backfillTssForAthlete(..., { soloFuente: "trainingpeaks" })` calcula
  NUESTRO TSS solo de las actividades cuya representante es la de TP. Una sesión
  fundida con Strava/intervals.icu no escribe nada en la fila viva: deshacer
  devuelve el CTL exacto (probado: `deshacer-core.test.ts`, ida y vuelta).
- **Pasada en seco** (`cruce.ts`, `cruce-core.ts`, `cruceAction`): por atleta que
  ya existe se lee lo vivo del rango (`leerGruposVivos`: las filas crudas de
  Strava e intervals.icu, no la actividad fundida), las huellas importadas y los
  umbrales; en el navegador se casa con `emparejarTp` (la MISMA regla de la
  lectura real), se cuentan fundidas / solas / ya estaban, y de las solas cuántas
  tendrán TSS con los umbrales de HOY y por qué las otras no (`motivo-sin-tss.ts`,
  comprobado contra `computeTSS`). Por disciplina, nuestro TSS frente al de TP
  (solo para mirar). Atleta nuevo: «sin carga hasta que tenga umbrales».
- **Deshacer** borra las sesiones por sello, atleta a atleta (un DELETE gigante
  se acercaría al timeout y cada fila pasa por la RLS), cuenta antes y después, y
  deja `sesionesBorradas` en el resumen de la importación.
- **Pantalla**: el botón dice «Crear N atletas e importar M sesiones» / «Importar
  M sesiones» / «Crear N atletas»; barra de progreso; si una llamada falla para
  y dice cuál, y «Reintentar donde se quedó» no duplica. Los días planificados
  TODAVÍA no se guardan (F4) y la pantalla lo dice.

Decisiones que la spec no fijaba: la unidad de `VelocityAverage` se midió contra
distancia ÷ tiempo en dos temporadas reales (mediana 1,000: ya viene en m/s); un
0 en distancia, pulso, potencia, cadencia, velocidad o energía se guarda NULL
(«no midió»; el 0 queda en `datos`); `aplicarImportacion` acepta una importación
sin atletas nuevos si la pantalla dice `conFicheros`; el cruce no se lee mientras
se importa y se vuelve a leer al terminar (las huellas guardadas pasan a «ya
estaban»); `getAthleteThresholds` (espejo) traga el error de lectura y devuelve
umbrales a null — el cruce lo hereda y no se ha tocado.

**Por qué F2 (lo hecho) va antes que F3 (perfil)**, al revés que el encargo:

- La FC del histórico se calcula sobre las actividades **guardadas** y de
  todas las fuentes, no sobre el ZIP en memoria: así sirve también al atleta
  que nunca usó TP, y es el mismo cálculo que ya hace su app.
- Aceptar la FC es lo que hace existir el TSS de un atleta sin potencia ni
  ritmo umbral, y **hoy 0 atletas tienen FC umbral**. Un atleta nuevo importado
  tendrá actividades sin carga hasta F3; con F3 detrás, aceptar recalcula todo
  lo importado de una vez.

El orden es el de la tabla: F1 → F2 → F3 → F4 (decisión **D**, §6). F4 solo
depende técnicamente de F1, pero el dueño prefiere cerrar antes la carga y el
perfil.

### Estado de F3 (15-oct) — la FC del histórico

Construida y en `main` (`3564bd5`). La FC máx y la FC umbral salen de
`lib/athletes/max-hr.ts` y `threshold-hr.ts` (ESPEJO idéntico de
`entrenos-atleta/lib/athlete/`) sobre `leerActividades` (Strava +
intervals.icu + TrainingPeaks importado); la propuesta
(`fc-del-historico.ts` + `-queries.ts`) va en la fila FC de los umbrales, en
un `Suspense`, con **Usar** solo para el campo vacío y una línea sin botón si
el lleno difiere ≥ 5 lpm. `guardar-fc-core.ts` es el ÚNICO camino de
escritura de la FC (la edición a mano y Usar): upsert parcial, historial con
rol `coach` y recálculo del TSS de todas las actividades si cambia la FC
umbral; Usar nunca pisa (lo vuelve a comprobar el servidor contra lo
guardado). `recalcular-tss.ts` es el recálculo tras cambiar cualquier umbral
(antes estaba copiado en dos acciones).

En qué se apartó: la ventana de 12 meses acaba SIEMPRE en la última
actividad (la spec lo decía solo para el atleta sin nada reciente; para uno
activo es lo mismo). Verificada en vivo sin errores; **el atleta real no
recibe propuesta** porque Strava no trae su pulso y su histórico de TP se
deshizo: la prueba con datos reales espera a volver a importarlo.

### Estado de F4 (15-oct) — el corpus y el resumen de temporada

Construida en dos ramas e integrada en `f4-integrar`:

- **F4a · guardar lo planificado.** El importador guarda, en la MISMA pasada
  que lo hecho, las 6 columnas planificadas en `corpus_sesiones`
  (`lib/importacion-tp/planificadas-core.ts`, con el bucle común
  `insertar-sin-pisar.ts`), con la huella del seudónimo
  (`lib/corpus/perfil.ts`), y crea sus temporadas
  (`lib/corpus/temporadas-core.ts`, corte de `temporada.ts`). Deshacer borra
  por sello, ajusta las temporadas y olvida el seudónimo vacío. La puerta
  única de lectura es `lib/corpus/leer.ts` (`paraAtleta`, con los precedentes
  anónimos; `temporadasPropias`, su mitad identificada).
- **F4b · el resumen.** `lib/ai/resumen-temporada-historica.ts` (prompt con
  las reglas de `lib/corpus/reglas-de-lectura.ts`, esquema plano, saneador
  que tira la afirmación que no cita o cita lo que no existe, estimación de
  coste), `lib/corpus/resumen-core.ts` + `POST /api/corpus/resumen-temporada`
  (gpt-5, tope de salida, sin reintento, uso registrado SIEMPRE), el
  veredicto (`lib/corpus/veredicto.ts`) y «Temporadas pasadas» en la pestaña
  Periodizaciones de la ficha (`components/athletes/temporadas-pasadas/`). Las
  guardas de dinero viven en `lib/ai/generate-object-guarded.ts`, para
  cualquier llamada.

En qué se apartó de esta spec:

- Deshacer olvida el seudónimo vacío (regla 1 del importador, ya corregida).
- **Un resumen viejo no se queda como bueno**: una temporada generada que
  recibe sesiones guardadas después de su resumen (`created_at >
  generado_at`) vuelve a pendiente, con el veredicto (regla nueva de F4a; se
  decide mirando los datos, así que un reintento lo arregla). Para que valga,
  `generado_at` es el momento en que el resumen LEYÓ las sesiones, y lo que
  entra mientras el modelo escribe deja la temporada en pendiente nada más
  guardarla (409, con su coste).
- Un fallo al regenerar no toca la fila que ya tenía resumen (regla 2 del
  resumen, ya corregida), y un fallo no pisa lo que otra pestaña generó
  mientras tanto.
- `perfil_entonces` se rellena con la foto de HOY de la ficha (no hay otra);
  la distancia objetivo no se rellena sola.
- Al integrar se dejó UNA pieza por concepto: una anonimización de nombres
  del roster (`lib/corpus/nombres-del-roster.ts`; había dos, con partículas
  distintas), una lectura de filas de `corpus_sesiones`
  (`leerSesionesDelPerfil`), la pantalla lee por `leer.ts` (tenía su propio
  paso atleta → seudónimo), un cálculo de semanas (`enumerateWeekStarts`),
  una forma de la fila de temporada, un «volver a pendiente»
  (`VEREDICTO_PENDIENTE`), y «días planificados» cuenta FILAS en las dos
  pantallas (el importador y la ficha).

Pendiente:

- **La primera llamada real al modelo, con permiso del dueño**: nada se ha
  generado todavía. El A/B `scripts/eval/resumen-temporada-ab.ts` (gpt-5
  contra gpt-5-mini, ≈0,05-0,20 $ por llamada) no se ha ejecutado, y antes
  hay que volver a importar el histórico del atleta real (se deshizo).
- Que él lea las 2 temporadas reales y ponga su veredicto («sí, esto es lo
  que hice») antes del lote de 20-90.
- Que el copiloto lea por `paraAtleta`: la puerta existe y está probada,
  pero nadie de la app la llama aún (y el borrador de mensajes al atleta no
  puede llamarla nunca; lo vigila `leer.test.ts`).

### F5 · los ficheros de entreno (.FIT) alimentan la curva de potencia (15-oct)

**Por qué.** La curva de potencia (Análisis y carga → Carga) sale de los STREAMS
de vatios de Strava e intervals.icu. El atleta real tiene 215 salidas de bici y
solo 5 con potencia: el resto está en TrainingPeaks, cuyo `workouts.csv` solo
trae potencia media y máxima. Los ficheros del reloj sí la traen segundo a
segundo, y TP los exporta en un ZIP.

**1 · Se leen en el NAVEGADOR.** 12 meses de .FIT son cientos de MB; no viajan.

- **Lector: `fit-file-parser` 6.2 (MIT)**, con su única dependencia, el
  polyfill `buffer` (MIT; trae `base64-js`, MIT, e `ieee754`, BSD-3). Se le
  pide `force: false`: así comprueba el CRC de la cabecera y el del fichero y
  que lo declarado quepa en lo que hay (por defecto NO lo hace: un fichero
  cortado a la mitad se leería sin avisar). Lo que no pasa eso, o cuyo parseo
  se rompe, es «dañado». Pesa ~287 KB minificado (~60 KB gzip; medido en un
  `next build` de solo compilación, 16-oct) y se carga con `import()` solo
  cuando aparece un fichero de entreno: la pantalla no lo paga con los CSV.
  **Descartado el SDK oficial de Garmin (`@garmin/fitsdk`) por su licencia**
  (decisión del dueño, 16-oct): la «FIT Protocol License Agreement» prohíbe
  «distribuir o poner a disposición de terceros» la tecnología —y en una app
  web su código llega al navegador del cliente—, Garmin puede rescindirla con
  30 días de aviso, se cede si cambia el control de la empresa y su fuero es
  Kansas. Se probó con él del 15 al 16-oct; al cambiar se vio además que
  devolvía los deportes en camelCase (`strengthTraining`) y la traducción a
  Strava los esperaba en snake_case: con el nuevo lector, entrenamiento de
  fuerza, esquí de fondo y e-bike casan por fin con su familia.
- **El ZIP: el lector propio, ampliado** (`tp-zip.ts`). `abrirZip` lee el
  índice del final y luego cada fichero cuando toca, por TROZOS
  (`File.slice`) si el fichero pasa de 32 MB: nunca el ZIP entero en la memoria
  del iPad. El desinflado y el `.fit.gz` usan `DecompressionStream` (deflate-raw
  y gzip), que ya trae la plataforma. **No abre ZIP64** (más de 4 GB o de
  65.535 ficheros): lo dice.
- **.tcx, .pwx, .gpx: no** (no hay lector; solo .FIT). Se cuentan con su
  motivo junto a los dañados, los que no son una actividad (un entreno
  planificado también es .FIT) y un ZIP dentro del ZIP.

**2 · Qué se calcula y qué se guarda.** De cada fichero, su serie de vatios →
`compactarStreams` (cubos de 1 s, como los streams de Strava) → `computeMmp`
(la MISMA cuenta de la curva) en las duraciones de `STANDARD_WINDOWS_S`. Se
guarda SOLO eso (`{"5": 812, …, "1200": 281}`, `lib/strava/mmp-guardada.ts`);
nunca la serie. `mmp.ts` y `power-duration.ts` (ESPEJO) **no se tocan**: lo
nuevo va al lado.

- **El tiempo en zonas NO se guarda.** Depende de los umbrales (los de hoy no
  son los de entonces) y nadie leería ese dato: las zonas del entrenador salen
  de los `*_zone_buckets` de Strava. Si algún día hace falta, lo correcto es
  un histograma de vatios y de pulso (independiente de umbrales) en esta misma
  tabla, y las zonas se calculan al leer.
- **Tampoco la potencia normalizada**, aunque del .FIT sale gratis y
  arreglaría el TSS de bici de TP (riesgo 2 de §5): eso toca el TSS y el
  ESPEJO de `lib/actividades/`. Queda anotado.

**3 · Casar cada fichero con su sesión** (`casar-entrenos.ts`). Sin regla
propia: es `emparejarTp` (mismo día local, misma familia de deporte,
duración a `TOLERANCIA_DURACION` o a `TOLERANCIA_DURACION_TP_S`, la de duración
más cercana, uno a uno y repartido a la vez). El día local sale del propio
reloj (`activity.localTimestamp` − `timestamp`); sin él, la zona del navegador.
El mismo fichero en dos ZIP (mismo comienzo y duración) es uno. El
**servidor vuelve a casar** contra las sesiones GUARDADAS (el navegador no dice
a qué sesión va cada fichero), por eso la potencia va DESPUÉS de las sesiones
del CSV y viajan todos los ficheros del atleta, con o sin vatios.
**Fundida con Strava/intervals.icu con potencia: se guarda igual**, y la
pasada en seco lo dice («N ya con Strava / intervals.icu»). La curva usa los
streams mientras estén; si se borran (la licencia de Strava lo exige al
desconectar), no se pierde esa salida. Es ~150 bytes por sesión.

**4 · Dónde: tabla aparte `trainingpeaks_mmp`** (migración
`20261015150000_trainingpeaks_mmp.sql`, **SIN APLICAR**):
`actividad_id` PK → `trainingpeaks_activities` (cascada), `importacion_id` →
`tp_importaciones` (cascada), `mmp jsonb` (CHECK: objeto no vacío, claves en
segundos, vatios > 0). Por qué no una columna: (1) el sello — el .FIT puede
llegar en OTRA importación que su sesión, y deshacer borra por sello; (2) sin
UPDATE — se inserta o se borra, y el entrenador sigue sin UPDATE en
`trainingpeaks_activities` (solo `tss`, `if_factor`); (3) `lib/actividades/`
(ESPEJO) no cambia. RLS: el entrenador de la sesión (sello de una importación
suya); el atleta lee lo suyo; nada a `anon`. Probada sobre Postgres en memoria
(`migracion-mmp.test.ts`). Deshacer la borra por SU sello antes que las
sesiones (y las de sus sesiones se van en cascada).

**5 · La curva** (`curva-de-potencia.ts` + `fetchAthleteMmp`). Solo para las
salidas de TP SIN streams se lee su MMP guardada; `combinarMmp` da el mejor
valor por duración con su actividad y su día; «N salidas de ciclismo, M con
potencia» cuenta también las de TP con MMP. Una salida con streams nunca usa la
de TP (no cuenta dos veces). Sin la tabla (migración sin aplicar), la curva es
la de siempre: no puede haber nada guardado. Cualquier otro fallo es un error.
Sin MMP de TP la curva es idéntica (test de no regresión).

**6 · La pantalla.** El paso 2 acepta los mismos ZIP (resumen, ficheros o los
dos) y dice de cada uno «N ficheros de entreno · M con potencia» y lo que no
se lee, con el avance mientras lee. En el paso 3, cada atleta lleva su bloque
(casan · potencia nueva · ya guardada · sin sesión con que casar). El botón
dice «Importar la potencia de N sesiones» si es lo único nuevo. El resultado
cuenta lo guardado, para y deja reintentar donde se quedó, y «Deshacer» dice
de cuántas sesiones quitó la potencia. Sin la migración, la pasada en seco da
el error del registro (camino normal): no deja importar. «Importaciones
anteriores» cuenta las sesiones con potencia de cada sello (`contarPotencias`,
el recuento de «Deshacer»; una solo de .FIT dice «N sesiones con potencia», no
«0 sesiones»), y el `resumen` apuntado lleva la cifra del botón (`potencias`,
`potenciasQueEntran`).

Verificado con FIXTURES SINTÉTICOS (potencia conocida → MMP conocida:
`tests/fixtures/fit-sintetico.ts`, un codificador de FIT propio, que no
comparte código con el lector; se cruzó una vez con el SDK de Garmin antes de
quitarlo: mismos valores y CRC bueno). **Falta probar
con ficheros reales**: cómo nombra TP el ZIP de ficheros y los de dentro
(¿`.fit.gz`?, ¿subcarpetas?, ¿el mismo `WorkoutExport-<Apellido>-<Nombre>`?);
que `TimeTotalInHours` de TP sea el cronómetro del .FIT y el `WorkoutDay` su
día local; cuánto tarda y cuánta memoria pide en el iPad un ZIP de 12 meses;
el «smart recording» (muestras cada 1-8 s: igual que con los streams de
Strava, la ventana cuenta cubos y no segundos); los picos de un potenciómetro
roto (no se filtran, como en Strava); y los multideporte.

## 5 · Riesgos y lo que hay que verificar antes de empezar

**CHECKs de procedencia** (verificados en producción el 14-oct):

| CHECK | ¿Lo toca este diseño? |
|---|---|
| `workouts.source` | No: no se escribe en la biblioteca (y ya admite `coach_imported`) |
| `athlete_field_history.updated_by_role` (`coach`, `athlete`) | Sí, con `coach` (acepta el entrenador): cabe |
| `athlete_injuries.source` | No |
| `workout_assignments.actual_tss_source` | No: TP nunca marca «hecho» |
| `lotes_automaticos.tipo` | No: deshacer propio |
| `athlete_threshold_proposals_value_chk` | No se usa (no admite FC) |
| `athlete_performance_history.source` | La tabla no existe |

**Riesgos**:

1. **Sin hora**: la regla es por día. Doble sesión del mismo deporte (19 días
   en 2 temporadas) se resuelve por duración; el peor caso se ve en la pasada
   en seco, no en el CTL.
2. **TSS de bici con potencia MEDIA**: TP no exporta la potencia normalizada,
   así que queda por debajo en la proporción VI² (en rodillo casi nada; con
   cambios de ritmo, más). Deducir el FTP de TP de potencia/IF no es fiable
   (dispersión 181-245 W entre p10 y p90 en una misma temporada): no se hace.
   La pasada en seco enseña nuestro TSS frente al de TP para verlo.
3. **Umbral de hoy sobre historia vieja**: solo pesa en los últimos 545 días
   (`PMC_ARRANQUE_DIAS`); lo anterior no mueve el CTL de hoy.
4. **Atleta sin umbrales → TSS nulo hasta F3**: la pantalla dice «sin carga
   calculada (falta FC umbral)», nunca un CTL 0 a secas.
5. **ESPEJO**: desplegar una app sin la otra da dos CTL. Las dos en la misma
   entrega; `leer.ts` tolera la tabla ausente.
6. **iPad**: Archivos descomprime al tocar y se pierde el nombre. Se admite el
   CSV suelto con atleta a mano, y la pantalla lo avisa.
7. **Email único**: dos atletas con el mismo email (un padre con dos hijos) los
   para el índice. Es correcto: el email es su entrada a la app.
8. **Volumen**: 10.000-50.000 filas. Leer «lo que ya estaba» pagina
   (`leerTodas`): PostgREST corta en 1.000 sin avisar.
9. **Coste del resumen**: entrada medida 10-12 mil tokens por temporada + ~3
   mil de instrucciones; salida con procedencia ~3-6 mil + razonamiento. A los
   precios de `pricing.ts` (gpt-5: 1,25 / 10 $ por millón) ≈ **0,05-0,20 $ por
   temporada → 2-18 $ por 20-90 temporadas, una vez**. Guardas: tope de tokens
   de salida, coste registrado aunque falle, sin reintento automático, abortar
   si vuelve vacío (dos llamadas ya se comieron el 81 % del gasto devolviendo
   cero caracteres), y esquema sin `.min(1)` en campos opcionales (el que
   congeló la tool). A/B de modelo con las 2 temporadas reales antes del lote.
10. **ToS §23 de TP**: el entrenador exporta por la vía oficial lo de sus
    atletas; sin scraping ni API. Bajo y ya documentado (`importacion.md` §5).

**Verificar antes de empezar**:

- [ ] Exportar en TP UN atleta de su roster (no la cuenta propia) con solo el
  resumen: confirmar que el ZIP trae solo `workouts.csv` y el nombre
  `WorkoutExport-<Apellido>-<Nombre>-…`.
- [ ] En su iPad: que Safari deja el `.zip` sin descomprimir y que «Elegir
  ZIP…» deja marcar varios.
- [ ] Antes de F2: confirmar con qué atleta de producción casa el export de
  prueba (si no es el mismo, la prueba del solape con Strava no vale).
- [ ] Migración 1 aplicada antes del primer alta en bloque.

## 6 · Decisiones cerradas (14-oct)

Las cuatro que quedaban abiertas, resueltas por el dueño el 14-oct-2026. Ya no
se reabren; lo que dependía de ellas se ha quitado del resto del documento.

**A · Peso → no se importa.** Ni una columna «Peso» en la lista del alta en
bloque ni `metrics.csv`: no hay columna Peso en la lista ni se lee nada de
métricas. El peso se pone a mano en la ficha, como hoy (`athletes.body_weight_kg`).

**B · Corte de temporada → 1-jul fijo.** La fecha de sus propias descargas
(1-jul → 1-jul). El día 1-jul abre la temporada nueva: la temporada 24/25 es
2024-07-01 → 2025-06-30. No se deduce por carrera A.
**Revisada el 20-oct-2026 por el entrenador**: su temporada real suele ir de
**noviembre a octubre** y las fechas de corte son arbitrarias. El corte es
ahora el parámetro `CORTE_DE_TEMPORADA` (por defecto **1-nov**; la 24/25 es
2024-11-01 → 2025-10-31) en `lib/importacion-tp/temporada.ts`. Las
temporadas ya guardadas con el 1-jul **no se recalculan**: el histórico es una
línea continua y la temporada solo una ventana para resumir (decisión del
entrenador del mismo 20-oct, [`../../importar-trainingpeaks.md`](../../importar-trainingpeaks.md)
§5); un día nuevo va a la guardada que lo contiene o, si no hay, a la del
corte de hoy recortada para no pisar ninguna. Cómo
se cosen los resúmenes de dos temporadas seguidas:
[`../corpus-historico/continuidad-entre-temporadas.md`](../corpus-historico/continuidad-entre-temporadas.md).

**C · Confidencialidad → §3.6 aprobada tal cual.** Precedentes de otros
atletas solo anónimos, solo para el entrenador, y nunca en nada que llegue al
atleta.

**D · Orden → F1 → F2 → F3 → F4.** Primero el alta y los ficheros (F1), luego
lo hecho como actividades (F2), el perfil (F3) y por último el resumen de
temporada (F4).
