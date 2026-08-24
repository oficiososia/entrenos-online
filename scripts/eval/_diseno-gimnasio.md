# Gimnasio en la biblioteca — revisión y diseño

**Encargo**: «revisa la sección de gimnasio dentro de la biblioteca y prepara un diseño nuevo mucho
más utilizable por una persona humana». Interfaz para humanos, no para agentes.

**Lienzo**: <https://claude.ai/code/artifact/962d3a6b-76ef-4540-a300-329f966aa944>

> [!NOTE]
> **Repasado el 2026-08-24: sigue siendo verdad, entero.** Ningún commit ha tocado gimnasio
> desde que se escribió. Un solo cambio de contexto: las tres reglas de gimnasio que este
> documento denuncia como escritas-y-no-aplicadas (el mínimo de %1RM contra la escalera que
> arranca en 65, y las dos separaciones horarias) **ya salen contadas** en la comprobación de
> salud que trajo `3ed7e02`. No están arregladas: pasaron de denuncia suelta a indicador
> vigilado.
>
> **Aviso de vocabulario:** aquí «peldaño» se usa para los tres escalones de la escalera de
> fuerza. Es su palabra, pero fuera de su sitio: un peldaño es un paso de una progresión del
> catálogo, y el gimnasio no tiene `variation_index`.

**Nada de esto está implementado.** No se ha tocado código de producción ni se ha escrito una sola
fila en la base. Todo lo medido es de solo lectura, paginado con `.range()`.

**Población de cada cifra**: salvo que se diga otra cosa, «medido» = las 39 filas de
`strength_exercises` en el proyecto `nlxoxzvtykvjuzbwkubs` el **2026-08-21**, leídas con
service-role y paginadas. Los scripts que las producen están en `scripts/eval/_gym-*.ts`.

---

## 1. Qué hay hoy

**Superficie**: `/library?disc=gimnasio` → `app/(app)/library/page.tsx:52-76` corta antes de
`nav.type` y monta `components/library/gym-catalog-view.tsx` (493 líneas) con las filas que lee
`app/(app)/library/gym-catalog-actions.ts`.

Es una lista de 39 tarjetas agrupadas por patrón de movimiento. Cada tarjeta: miniatura de 56 px,
nombre, tres badges (régimen · material · prioridad), la lista de fases en texto corrido, y la nota
del entrenador si la tiene. Un botón «Editar» abre un editor **en la propia fila**, que sustituye a
la tarjeta.

Se puede hacer exactamente esto: cambiar el **nombre**, el **aviso de ejecución**, el **régimen**, y
**subir o quitar** foto/vídeo. Nada más. No hay buscador, ni filtro, ni orden, ni alta, ni baja.

### Medido contra la base

| Qué | Cuánto | Sobre qué población |
|---|---|---|
| Ejercicios en `strength_exercises` | **39** | tabla entera, paginada |
| Con `media_url` | **36/39** (92 %) | ídem |
| Con nota del entrenador | **20/39** (51 %) | ídem |
| **Editados alguna vez desde la pantalla** | **0/39** (`updated_at == created_at` en las 39) | ídem |
| Filas en `strength_session_items` | **0** | tabla entera |
| Ejercicios referenciados en alguna prescripción | **0/39** | ídem |
| Asignaciones de fuerza hoy | **0** (de 8 `workout_assignments` totales) | tabla entera |
| Prioridad | 9 × P1 · 15 × P2 · **15 × P3** | 39 filas |
| Régimen | 21 carga · 9 reps · 6 contactos · 3 tiempo | 39 filas |
| Patrones | rodilla 7 · cadera 6 · pliometría 6 · core 6 · empuje 4 · tracción 4 · tobillo 3 · nado-seco 3 | 39 filas |
| Atletas con `includes_gym = true` | **2/15** | tabla `athletes` entera |
| Atletas con material de gimnasio declarado | **1/15** | ídem |
| Atletas con `body_weight_kg` | **1/15** | ídem |

> **Los números de los comentarios del código están caducados.** `lib/strength/catalog.ts` y las
> migraciones hablan de «149 asignaciones de fuerza» y «124 son `4 x 5 (10) ~80% 1RM`». Hoy hay
> **8 asignaciones en total y ninguna de fuerza**, y **1 sola periodización**. La base se ha
> reconstruido desde entonces. No des por buena ninguna cifra de producción escrita en un comentario
> de este dominio sin volver a contarla.

---

## 2. Capacidades construidas que no se alcanzan

Censo hecho excluyendo `.claude/worktrees/`, `node_modules/` y `.next/`.

### 2.1 Muerto del todo — cero llamantes en producción

| Símbolo | Dónde | Quién lo usa |
|---|---|---|
| `strengthPhaseLabel` | `lib/strength/session-plan.ts:202` | solo su test |
| `formatStrengthItem` | `lib/strength/session-plan.ts:407` | solo su test — y `assignment-detail-sheet.tsx:1410` tiene una copia a mano con el mismo contrato de texto |
| `strengthExerciseByCode` | `lib/strength/catalog.ts:600` | solo tests |
| `STRENGTH_PHASES` | `lib/strength/catalog.ts:82` | solo tests |
| `STRENGTH_EQUIPMENT` | `lib/strength/catalog.ts:106` | **nadie** — `GYM_EQUIPMENT_FLAGS` (`lib/athletes/injuries.ts:239`) redeclara el mismo vocabulario a mano |
| `fetchStrengthExercises` | `lib/periodization/queries.ts:389` | **nadie** — es el tercer camino de lectura de la misma tabla |

Son **seis**. La semana pasada aparecieron ocho piezas construidas y sin enchufar; este dominio
aporta seis más.

### 2.2 Vivo en el motor, invisible en toda la app

- **`buildStrengthSession`** (`lib/strength/session-plan.ts:292`) compone una sesión de fuerza
  entera: un ejercicio por patrón, en el orden que dicta la fase, filtrando por el material del
  atleta, con la dosis por régimen. **Un solo llamante**: `assign-strength-sessions.ts:571`. No hay
  ninguna pantalla que enseñe lo que produce.
- **`PHASE_SHAPES`** (`session-plan.ts:127-199`) — la forma de cada fase: qué patrones y en qué
  orden, la banda de %1RM, la dosis de los accesorios. Nunca se ve.
- **`strengthExercisesForPhase`** — el único filtro «qué sirve a esta fase con este material». Solo
  el motor.
- **La rotación rodilla↔cadera** (`session-plan.ts:308-321`): el principal alterna entre sesiones
  para no repetir sentadilla pesada. Invisible.
- **Toda la doctrina del reparto** — `lib/periodization/doctrina-gimnasio.ts` (434 líneas, con
  citas) y `lib/periodization/reparto-gimnasio.ts` (411). Los dos diales (fase y horas), el tope de
  1-3 días, el suelo de 1, el orden de cesión, la separación de 3-6 h, el `INTENSIDAD_MINIMA_PCT_1RM
  = 80`. De todo eso solo asoman **dos etiquetas de aviso** en `/periodization/[id]`.
- **`availableGymEquipment`**: el coach marca material en `/athletes/[id]` y no ve nunca el efecto.

### 2.3 Alcanzable, pero desde otra pantalla

`app/(app)/periodization/strength-actions.ts` tiene CRUD completo de la prescripción (añadir,
editar, borrar, reordenar) y `assignment-detail-sheet.tsx` lo pinta entero. **Un ejercicio se edita
en dos sitios distintos con dos alcances distintos** — el catálogo en Biblioteca, la prescripción en
Periodización — y no hay navegación entre los dos ni mención de que el otro existe.

---

## 3. Los defectos de la casa, uno por uno

### 3.1 Un dato parcial servido como si fuera el dato — **tres casos**

**(a) «Catálogo de 39 ejercicios» está escrito a mano.** `app/(app)/library/page.tsx:66`. Es un
literal, no una cuenta. Hoy acierta; el día que la migración meta un ejercicio 40, la pantalla
seguirá diciendo 39 encima de una lista de 40. Justo debajo, «36/39 con foto» sí está medido — dos
números vecinos, uno contado y otro no, indistinguibles.

**(b) 6 de las 36 fotos son de OTRO ejercicio.** `scripts/seed-strength-media.ts:22-32` los llama
«análogos» y avisa por escrito: *«no son la foto exacta, son el vecino más parecido del dataset»*, y
exige `--include-analogs` más el OK explícito del entrenador. Están los 36 en la base, luego se
corrió con ese flag. En pantalla **nada los distingue**. Verificados dos a ojo:

- `sentadilla_bulgara` → la foto es correcta (pie trasero en banco). El aviso era conservador.
- `cmj` («Salto con contramovimiento») → la foto es un **jump squat en la posición de abajo**. No hay
  salto. Para un ejercicio cuya nota dice *«máxima intención en cada salto; si baja la altura, se
  corta la serie»*, la foto enseña a alguien parado.

Los otros cuatro (`peso_muerto_una_pierna` → kettlebell, `curl_femoral_nordico` → GHR asistido,
`plancha_lateral` → side bridge, `rotacion_externa_hombro` → rotación genérica) no los he mirado.

**(c) Sin material declarado, el motor asume gimnasio completo.** `availableGymEquipment` devuelve
`undefined` = sin restricción cuando el perfil no trae ningún flag
(`lib/athletes/injuries.ts:269-275`, decisión documentada). Con **14 de 15** atletas sin material
declarado, eso significa prescribir barra y sentadilla trasera a gente de la que no se sabe si tiene
barra. La pantalla de gimnasio no lo dice porque no tiene atleta en contexto — pero la de fuerza sí
debería.

### 3.2 Una regla que se calcula, se muestra y no se aplica — **dos casos**

**(a) `INTENSIDAD_MINIMA_PCT_1RM = 80`.** Definida en `doctrina-gimnasio.ts:434` con su cita
(Llanos-Lagos 2024: 40-79 % 1RM no da efecto significativo). Se importa **en un solo sitio**:
`plan-warnings.ts:20`, para escribir el aviso *«NO bajes la carga — por debajo del 80 % de 1RM el
efecto desaparece»*. Y la escalera que genera las dosis, `STRENGTH_LADDER`
(`strength-volume.ts:238-242`), tiene **dos de sus tres peldaños por debajo de ese suelo**: 65 % y
75 %. El aviso y el motor se contradicen. Puede ser deliberado (rampa de adaptación anatómica), pero
no está escrito en ningún sitio y el aviso lo enuncia como absoluto. **Pregunta para el entrenador.**

**(b) Ejercicios que declaran una fase que su patrón no llena.** `PHASE_SHAPES.mxs` rellena solo
`[rodilla, cadera, tobillo, core]`. Pero **7 ejercicios** de empuje y tracción llevan `mxs` en su
columna `phases` — press banca, press militar, dominada, remo con barra… La pantalla los enseña con
«Fuerza máxima» entre sus fases y el motor **no los coloca nunca ahí**. La regla se muestra y no se
aplica.

### 3.3 Un botón que no puede funcionar

**«+ Nuevo» sigue en la barra con Gimnasio activo.** Sus cuatro opciones
(`components/library/library-new-cta.tsx`) llevan a `/library/new?kind=…` y a `/sessions/new`. El
formulario de pieza (`components/library/new-piece-form.tsx:68-79`) solo ofrece **natación,
ciclismo y carrera**; `workout_blocks` con `discipline_id = 4` = **0 filas**. Desde la pestaña de
gimnasio ese botón no puede crear nada de gimnasio: te saca de la pestaña sin decirlo. El propio
`library-topbar.tsx:87-93` ya oculta la fila de tipos por esta razón exacta — y deja el botón.

(El icono de «Migrar familias» también sigue visible en gimnasio; las familias son de las
disciplinas con escalera. Es menor, pero es el mismo error.)

### 3.4 Un error mostrado como «no hay datos»

El camino de error **está bien resuelto**: `GimnasioPanel` (`page.tsx:197-207`) devuelve
`CatalogReadErrorBanner` cuando la lectura falla. Y `updateGymExercise` hace
`.select("id").maybeSingle()` y devuelve *«Ejercicio no encontrado o sin permiso para editarlo»*
cuando PostgREST contesta 200 con cero filas — la trampa de la policy que no cubre la fila está
cubierta. **Verificado además que la policy sí existe** (`strength_exercises_update_coach`, migración
`20260811211859`) y que el único perfil de la base tiene `role = coach`, así que el guardado
funcionaría.

**Lo que falla es el otro lado.** Si la lectura va bien y devuelve **cero** ejercicios,
`GymCatalogView` filtra los grupos por `items.length > 0` y no queda nada: la pantalla dibuja
`0/0 ejercicios con foto o vídeo.` y **nada más**, debajo de un título que promete 39. Un catálogo
vacío y un catálogo lleno se distinguen; un catálogo vacío y «esto está roto de otra forma», no.
No hay estado vacío.

### 3.5 Vocabulario de máquina en pantalla

- **`P1 · núcleo`, `P2 · complemento`, `P3 · accesorio`** en las 39 tarjetas. El código interno va
  delante de la palabra que lo explica. Y lo que de verdad significa —«el motor lo elige solo» vs.
  «solo entra si lo pones tú»— no se dice en ninguna parte.
- **Texto sin acentos servido crudo.** `lib/strength/catalog.ts` está escrito sin tildes a propósito
  (es un fichero de motor), y sus `name` y `note` van a pantalla tal cual: «Sentadilla bulgara»,
  «Curl femoral nordico», «Jalon al pecho», «corrige asimetrias», «Ensena el patron antes de
  cargarlo», «la caida es la que acumula dano excentrico». Al lado, los badges sí llevan tilde
  («Pliometría», «Tracción»). Es la pantalla más descuidada de la app en esto.
- **Dos tablas de etiquetas de fase que no dicen lo mismo**: `STRENGTH_PHASE_LABELS`
  (`catalog.ts:92`, con tildes, la que se ve) y `PHASE_SHAPES[*].label` (`session-plan.ts`, sin
  tildes, y «Conversion a potencia» en vez de «Conversión»). La segunda no la usa nadie.
- **Las cuatro fases en texto corrido, 39 veces.** «Adaptación anatómica · Fuerza máxima ·
  Conversión · Mantenimiento» son 62 caracteres repetidos en la mayoría de las tarjetas. No es
  vocabulario de máquina, pero es ruido de máquina: nadie lee eso 39 veces.

### 3.6 Uno más, que no estaba en la lista

**Lo que edites se pierde si se resiembra el catálogo.** El seed hace
`on conflict (code) do update set name=…, note=…, regimen=…`
(`20260807065810_strength_exercise_catalog.sql:137-186`). La migración de escritura lo deja escrito
como aviso (`20260811211859:42-49`): si esa migración se reaplica, el nombre, la nota y el régimen
editados desde la pantalla **se pisan** con los de `lib/strength/catalog.ts`; `media_url` sobrevive
porque no está en la lista del conflicto. La pantalla no lo menciona. Que `updated_at == created_at`
en las 39 filas dice que nadie ha perdido nada todavía.

---

## 4. La doctrina de fuerza — contrastada, no reinventada

Lo que traía el encargo, contra lo medido:

| Lo que se sabía | Lo medido | Veredicto |
|---|---|---|
| 39 movimientos | 39 filas exactas en BD, y `catalog.ts` las siembra | ✅ |
| Reparto 1-3 días según horas Y fase, con orden de cesión | `doctrina-gimnasio.ts` + `reparto-gimnasio.ts`, con las 4 cesiones y sus citas | ✅ y más detallado de lo que decía el encargo |
| **Dos fuentes de %1RM que no se mezclan** | Existe **una sola**: la banda doctrinal por fase (`PHASE_SHAPES.accessoryPct`) y la escalera de 3 peldaños (`STRENGTH_LADDER`). **No hay 1RM medido del atleta en ninguna parte** — ni tabla, ni columna, ni migración, ni pantalla | ⚠️ **corregido** |
| Licencia de Gym Visual bloquea la media | Real y documentada (`docs/specs/gym-fuerza/spec-v2-catalogo.md:169-178`), pero **ya esquivada**: la media que hay viene de `yuhonas/free-exercise-db`, **The Unlicense** (dominio público, uso comercial). Los dos textos que hablan de Gym Visual no se actualizaron | ⚠️ **desactualizado** |

### Lo de las dos fuentes de %1RM, con cuidado

Las dos que hay son:

- **La escalera medida** (`strength-volume.ts:238`) — `3×8 @65 %`, `4×6 @75 %`, `4×5 @80 %`,
  indexada por semana. «Medida» quiere decir destilada de dos años del histórico **del entrenador**,
  no medida por atleta.
- **La banda doctrinal por fase** (`session-plan.ts`) — AA 40-60, MxS 80-85, conversión 30-80,
  mantenimiento 80-85.

No se mezclan en el código: el principal toma la escalera, el accesorio toma la banda. Pero
**el resultado sí es raro**, y se ve ejecutando el motor de verdad
(`scripts/eval/_gym-sesion-motor.ts`):

```
mxs · semana 1 · gimnasio completo
  1. Sentadilla trasera — 3 x 8 ~65% 1RM. R:1m30   [PRINCIPAL]
  2. Peso muerto        — 3 x 6 ~85% 1RM. R:2m
```

**El accesorio pesa más que el principal**, en las tres semanas de la escalera (65/85, 75/85,
80/85). Ninguna de las dos fuentes está mal por separado; lo que nadie ha decidido es qué pasa
cuando se ven en la misma sesión. Además, la banda más ancha del catálogo —conversión, 30-80,
«intención explosiva»— colapsa **siempre a su techo de 80** porque la rama de accesorio elige
`accessoryPct.max` (`session-plan.ts:352`) sin mirar lo que la fase pide.

Y el corolario que importa para el diseño: **`pct_1rm` es un porcentaje de un 1RM que la app no
conoce**. El atleta ve `~80 % 1RM` y no hay forma de convertirlo a kilos. Cualquier diseño que
prometa kilos está mintiendo hasta que exista esa tabla.

### La media y la licencia

La foto que hay **no** es de Gym Visual. Es de `yuhonas/free-exercise-db` bajo The Unlicense,
realojada en el bucket propio `strength-media`. El bucket es **público** (`public = true` en la
migración), así que cualquiera con el enlace ve las fotos — está bien para el caso de uso (el atleta
debe verlas sin sesión de Storage) pero conviene saberlo.

**Aviso para quien diseñe sobre esto**: el diseño de aquí se apoya en imagen, pero solo asume la que
ya está en el bucket y las que suba el entrenador. No supone ningún catálogo de imágenes nuevo, y
marca explícitamente las 6 que no son del ejercicio. Si algún día se quiere media de Gym Visual, hay
que licenciarla.

---

## 5. El diseño

Seis artboards, con los tokens leídos de `app/globals.css` (bloque `.dark`, que es como está la app
en pantalla) y la anatomía real de `components/ui/badge.tsx` y `components/ui/button.tsx` (badge
h-20 px, radio 26 px, 12 px/500; botón h-32/28/24 px, radio 10/8 px; Geist y Geist Mono). No hay
un solo color inventado.

1. **Lo que hay hoy** — la pantalla actual recreada, con los seis fallos numerados debajo.
2. **Gimnasio, propuesta** — la pantalla principal.
3. **Dónde llega tu catálogo** — la rejilla fase × patrón.
4. **La sesión que sale** — el motor compuesto en vivo, y el reparto de días.
5. **Los estados honestos** — los cuatro que hoy se confunden, y el cartel de guardar.
6. **Ficha del ejercicio** — el panel de edición.

### La decisión de fondo

La pantalla de hoy contesta una sola pregunta: «¿cómo se llama este ejercicio?». Un entrenador no
abre el catálogo de gimnasio para eso. Abre para: *«para esta fase y con este material, ¿qué entra,
qué no, y con qué dosis?»*.

Así que **la lista de tarjetas se convierte en una tabla que se mira desde una fase y una semana**.
Aparecen dos columnas nuevas:

- **Papel esta semana** — Principal / Accesorio / Suplente / No entra. Es P1-P2-P3 traducido a lo que
  significa operativamente, más el resultado real de `pickForPattern`.
- **Dosis que saldría** — `4 × 5 · 80 % 1RM · R 2m30`. Sale de `buildStrengthSession`, que ya existe.

Ninguna de las dos es invento: las dos son el motor, enseñado. Y las dos hacen visible por primera
vez una regla que hoy se calcula en silencio.

**Dos poblaciones, y el lienzo dice siempre cuál usa.** «Llevan la fase entre sus fases» (todos, 22
en fuerza máxima) no es lo mismo que «elegibles por el motor» (sin los P3, 16 en fuerza máxima) ni
que «los que coloca» (4). Los tres números se enseñan juntos en la barra de filtros, porque
enseñarlos por separado es exactamente cómo nace un dato parcial servido como el dato.

Cambios menores pero deliberados:

- **Las cuatro fases pasan de 62 caracteres de texto a cuatro puntos bajo una cabecera de columna.**
  Las palabras aparecen una vez, arriba, no 39 veces.
- **El editor deja de sustituir a la tarjeta**: es un panel lateral, y mientras editas sigues viendo
  lo que estás editando.
- **«+ Nuevo» desaparece de la pestaña de gimnasio.** No hay nada que crear: la lista es cerrada por
  decisión, y decirlo es mejor que ofrecer un botón que lleva a otro sitio.
- **Las 6 fotos por confirmar se marcan** en la miniatura y se explican en la ficha, con qué foto es
  realmente y por qué se puso.
- **La cabecera cuenta en vez de recitar**: «tienes 39, el motor puede elegir 24, ninguno está
  prescrito todavía». Los tres números salen de la consulta.

### Lo que el diseño NO promete

- Ningún kilo. Solo porcentaje, mientras no exista el 1RM del atleta.
- Ninguna alta ni baja de ejercicios: el GRANT de columna de la base ya lo impide y la pantalla lo
  dice en palabras.
- «La sesión que sale» **no escribe nada**. Es una lectura del motor; el botón que prescribe sigue
  estando donde está, en la periodización.
- La única escritura de todo el diseño es la del panel de ficha, y va detrás de un cartel que dice a
  quién afecta, qué se rompe (contado, no supuesto) y si se puede deshacer — copiando el tono del de
  `/library/reparto`.

---

## 6. Qué te pregunto

1. **Conversión se queda sin core.** La forma de esa fase pide 4 patrones y solo puede llenar 3:
   ningún ejercicio de core declara `conversion`. La sesión sale de 3 ejercicios en silencio.
   ¿Le damos conversión a la plancha lateral y al pallof, o esa fase va sin core a propósito?
2. **El accesorio pesa más que el principal.** 65 % de sentadilla con 85 % de peso muerto detrás en
   la semana 1. ¿Es lo que quieres, o el accesorio debería seguir al principal?
3. **`INTENSIDAD_MINIMA_PCT_1RM = 80` contra una escalera que empieza en 65.** El aviso del plan dice
   que por debajo del 80 % el efecto desaparece; el motor prescribe 65 y 75 en dos de tres semanas.
   ¿La rampa es la excepción, o el suelo hay que revisarlo?
4. **Los cortes de horas** — 10 h → 3 días, 5 h → 2, menos → 1 — están marcados en el código como
   propuesta que tú no has confirmado. ¿Son los tuyos?
5. **Los 3 de natación en seco.** Están en el catálogo y ninguna fase llena su patrón: el motor no
   los coloca nunca. ¿Los quieres alcanzables, o son para poner a mano?
6. **Las 6 fotos análogas.** ¿Las revisaste antes de que se aplicaran? El CMJ enseña a alguien
   parado en el fondo de una sentadilla. ¿Las dejo marcadas como «por confirmar» o las quitas?
7. **El nombre y la nota se pierden si se resiembra el catálogo.** ¿Lo arreglamos (sacar
   `name`/`note`/`regimen` del `on conflict do update`) o lo dejamos escrito y a la vista?
8. **¿Falta algún movimiento?** El comentario del catálogo dice que si detectamos uno que falta —por
   ejemplo la cargada— hay que decirlo, no añadirlo.

---

## 7. Qué no he podido verificar

- **Que «Guardar» funcione de verdad.** El encargo pedía solo lectura contra la base, así que no he
  probado una escritura real. Lo que sí está verificado: la policy de UPDATE existe, el GRANT de
  columna existe, el único perfil tiene `role = coach`, y el código trata el caso de cero filas como
  error. Debería funcionar; no lo he visto funcionar.
- **La subida de foto/vídeo.** Mismo motivo: escribe en Storage.
- **Cuatro de las seis fotos análogas.** Miré `sentadilla_bulgara` (bien) y `cmj` (mal). Las otras
  cuatro las juzgas tú.
- **El comportamiento con catálogo vacío** — deducido leyendo el filtro `items.length > 0`, no
  provocado en pantalla.
- **Responsive.** El lienzo está hecho a 1280 px, el ancho al que se usa la app. No he diseñado el
  comportamiento por debajo de eso.
- **Modo claro.** El lienzo va en oscuro porque es como está la app en tu pantalla. Los tokens del
  modo claro están en `globals.css` y el diseño no usa nada que no exista en los dos.

---

## 8. Scripts que producen estas cifras

Todos de solo lectura, todos paginados con `.range()`:

```
scripts/eval/_gym-censo.ts              censo de strength_exercises + uso real
scripts/eval/_gym-uso-real.ts           media: URLs, extensiones, huecos
scripts/eval/_gym-esquema.ts            qué tablas de fuerza existen de verdad
scripts/eval/_gym-atletas.ts            includes_gym, equipment_profile, peso
scripts/eval/_gym-asignaciones.ts       cuántas asignaciones de fuerza hay HOY
scripts/eval/_gym-permisos.ts           roles de profiles
scripts/eval/_gym-matriz-fase-patron.ts la rejilla fase × patrón, y los huecos
scripts/eval/_gym-sesion-motor.ts       ejecuta buildStrengthSession (puro, sin BD)
```

Se lanzan con:

```
npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_gym-censo.ts
```
