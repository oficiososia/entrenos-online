# Gestión de lesiones: que el plan se adapte a cada atleta con su lesión

> **APROBADO (el entrenador, 22-oct-2026): las 12 decisiones de §10 con la
> opción recomendada (en negrita)** — 1b · 2a · 3a · 4b · 5b · 6b · 7b · 8a ·
> 9b · 10b · 11a · 12a. Lo marcado PROPUESTA en este documento pasa a ser el
> diseño aprobado; los números «a calibrar» siguen siendo suyos por calibrar.
> Construidas el 22-oct-2026: L0 (modelo), L1 (ficha) y L2 («Aplicar» del
> grupo) — ver §11. El 24-oct-2026: L3 (los otros caminos), L4 (banner,
> «Revisar» y «Devolver») y L7 (el atleta ve su lesión y apunta su dolor);
> L6 diseñada — ver §12.
>
> **Fecha**: 22-oct-2026, sobre `main-pdlofp` (`8cab0ef2`). **SOLO DISEÑO**: ni
> código, ni migraciones, ni escrituras en BD. Las lecturas de BD son
> recuentos con `SELECT` (MCP `supabase`), sin datos personales.
>
> **Origen (el entrenador, 22-oct-2026).** Cuando mete una LESIÓN, el plan que
> programa para el GRUPO no se adapta. Quiere que «Aplicar» adapte a cada
> atleta y que lo enseñe en la vista previa. Pero añade, literalmente: «hay que
> evaluar qué merece la pena hacer en ese bloque y cómo queremos llevar la
> lesión; por eso no es automático: hay que montar un SISTEMA QUE GESTIONE LAS
> LESIONES». No basta con «sin carrera → quitar / pasar a bici». La sustitución
> depende del bloque (fase, objetivo, carreras cerca) y de cómo se haya
> decidido llevar ESA lesión.
>
> Antecedente: [`../ficha-deportiva-adaptador/spec.md`](../ficha-deportiva-adaptador/spec.md)
> (3-ago). De ahí salen el vocabulario de restricciones y su F0/F1. Su F2, el
> «Adaptador IA», nunca se construyó. Esta propuesta **no lo resucita como
> llamada de IA**. Coge su idea del «banner, no auto-generación» (su D5) y la
> hace determinista y sesión a sesión.

---

## §0 · Cómo se lee esto

Uso la convención de [`../../NUCLEO-PERIODIZACION.md`](../../NUCLEO-PERIODIZACION.md) §0.1:

| Marca | Significa | Cómo se prueba |
|---|---|---|
| **HOY** | Lo que el sistema hace ahora mismo | Lleva `fichero:línea` o `tabla.columna`. Si no lo lleva, no es HOY |
| **DOCTRINA** | Lo que dice el método del entrenador | Lleva la fuente: su histórico medido, un doc, o una decisión suya fechada |
| **PROPUESTA** | Lo que sugiere este documento y **nadie ha aprobado** | Lleva la etiqueta. Los números que él no ha dado van marcados **«a calibrar»** |

Hay además una cuarta marca:

- **RESPALDO**: lo que dice la literatura, con su cita y su grado de certeza.
  Viene de un brief del agente `investigador-cientifico` (22-oct). **No es
  doctrina suya.** Es lo que se le enseña para que decida.

**«Bloque» = mesociclo**, como en
[`../mini-semana-mesociclo/propuesta.md`](../mini-semana-mesociclo/propuesta.md) §0.1.
**«Hueco»** es una fila de `group_plan_slots`. **«Tipo de sesión»** es el
vocabulario de la mini semana: `suave · larga · series · tecnica · gym`
(`lib/periodization/mini-semana.ts:81`).

**DOCTRINA del entrenador sobre lesiones: no hay ninguna escrita.** He buscado
«lesión» en `docs/metodologias/`: solo sale literatura general, no su método.
Por eso todo lo que este documento dice sobre *cómo llevar una lesión* es
PROPUESTA o RESPALDO, y las decisiones van al final (§9).

---

## §1 · Lo que hay HOY (medido)

### H1. La lesión es una ficha, no un objeto que evoluciona

La tabla `athlete_injuries` tiene estas columnas:

- `id`, `athlete_id`
- `body_zone` (CHECK de 15 zonas), `side` (`izq|der|bilateral`)
- `status` (`activa|recuperandose|historica`), `severity` (`leve|moderada|grave`)
- `title` (≤120), `notes` (≤2000)
- `restrictions text[]` (CHECK `fn_injury_restrictions_valid`)
- `started_on`, `resolved_on`
- `source` (`coach|athlete`)
- `created_at`, `updated_at`

Hay un CHECK más: `status = 'historica' ⇔ resolved_on IS NOT NULL`. Migración:
`supabase/migrations/20260803165059_athlete_injuries_ficha.sql`.

La tabla **no tiene**:

- fechas previstas (de vuelta, de alta);
- fases más allá de esos tres estados;
- tipo de tejido;
- plan de gestión;
- relación con las carreras;
- un historial de cambios de estado.

Las restricciones son **una lista única y fija** para toda la vida de la lesión.
No cambian por semana ni por fase.

**Medido 22-oct-2026:** 1 fila en toda la tabla (1 atleta, `activa`, `source='coach'`,
con restricciones).

### H2. El vocabulario de restricciones existe y compila

`lib/athletes/injuries.ts` define 8 kinds (`:321-329`), y sus formas
parseadas están en `:332-340`:

| Kind | Tipo |
|---|---|
| `sin_disciplina` | duro |
| `tope_zona` | duro |
| `tope_duracion` | duro |
| `tope_bloque` | duro |
| `sin_fuerza` | duro |
| `sin_cuestas` | solo aviso |
| `solo_rodillo` | solo aviso (**duro desde el 24-oct-2026**, ver §13) |
| `evitar:<texto>` | solo aviso |

Al entrenador se le ofrecen 8 alias (`COACH_RESTRICTION_ALIASES`, `:464-513`).
Por ejemplo, «Sin impacto» compila a `sin:carrera`, y «Sin series de carrera» a
`tope_zona:carrera:Z2`.

`parseRestrictions` (`:668`) monta la `EngineConstraints` (`:604`):

- **`activa`** pone las duras en vigor.
- **`recuperandose`** degrada **TODAS** sus restricciones a aviso (`:709-716`).
- **`historica`** se ignora.

**Consecuencia**: hoy, la fase de vuelta progresiva («ya corre, pero 20 min y
suave») **no puede imponer nada**. Justo cuando más falta hace un tope, el
estado lo apaga.

### H3. Qué impone el motor: tres kinds, y solo en dos caminos

`ENGINE_ENFORCED_RESTRICTION_KINDS` (`injuries.ts:853-857`) lo deja así:

| Restricción | Qué hace el motor | Dónde |
|---|---|---|
| `sin_disciplina` | quita esas sesiones antes del scheduler | `assign-catalog-workouts.ts:1526,1962-1965` |
| `tope_zona` | `maxZoneNumber`: degrada de zona, o deja hueco | `assign-catalog-workouts.ts:2152-2154` |
| `sin_fuerza` | no crea fuerza | `assign-strength-sessions.ts:267` |
| `tope_duracion`, `tope_bloque` | **solo aviso** | `injuries.ts:836-847`, dicho a propósito |

`computeRestrictionWarnings` (`injuries.ts:896`) avisa kind a kind de lo que se
impone y de lo que no.

¿Quién llama a esos dos motores?

- `assignCatalogWorkouts` lo llaman `foto-fill-core.ts:1269` y `calendar-drift.ts:517`.
- `assignStrengthSessions` lo llaman `foto-fill-core.ts:1412` y `calendar-drift.ts:535`.

Los dos cargan la ficha con `loadEngineConstraints` (`foto-fill-core.ts:697`,
`calendar-drift.ts:480`). **Pero el motor de la Foto está «en reserva» desde
el 15-oct-2026** (NUCLEO §0.2 punto 2, `NUCLEO-PERIODIZACION.md:88`). Lo que el
entrenador usa hoy para poner entrenos (mapa → «＋», «Poner la semana»,
«Duplicar», el plan del grupo) **no pasa por ahí**.

### H4. Quién NO respeta las lesiones (y el encargo suponía que sí en un caso)

| Camino | ¿Lee lesiones? | Prueba |
|---|---|---|
| «Aplicar» del grupo | **No** | `lib/grupos/aplicar-plan.ts`: `AtletaParaAplicar` (`:99-117`) solo trae niveles, días, filas, overrides y carreras. Ningún fichero de `lib/grupos/` nombra `injur`, `lesi` ni `restric` (grep 22-oct) |
| «Poner la semana» | **Solo la piscina** | `poner-la-semana-queries.ts:307` carga `loadEngineConstraints`, pero solo se queda `poolDays` (`:331`). `planDePonerLaSemana` (`poner-la-semana.ts:201`) omite por `vivida`, `no_entrena`, `dia_de_carrera`, `sin_piscina`, `gimnasio`, `vispera` y `transicion` (`:241-259`). **Por lesión, nada** |
| «＋» del día (sugeridor) | No | `sugeridor-de-huecos.ts` y `celda-a-su-nivel.ts`, sin referencias (grep) |
| «Pide un entreno» | No | `lib/ai/pedido-de-entreno.ts` y `app/(app)/library/pedido-actions.ts` solo leen la piscina del destinatario (`pedido-actions.ts:87-111`) |
| «Duplicar semanas» (y su vista previa) | No | `lib/periodization/duplicar-semanas.ts`, con `previsualizarDuplicado` en `:1051`; grep sin referencias |
| «Duplicar semana» del grupo | No | `lib/grupos/duplicar-huecos.ts` |

**Corrección al encargo**: «Poner la semana» **no** respeta las restricciones
de lesión. Solo respeta los días de piscina, que vienen del material
(`equipment_profile`), no de la lesión.

**En la práctica, hoy ningún camino vivo de poner entrenos respeta una lesión.**

### H5. Lo que ya existe y sirve de molde

1. **La vista previa del grupo es la escritura.** `planificarAtleta`
   (`aplicar-plan.ts:297`) devuelve acciones (`crear`, `reemplazar`, `quitar`,
   `conflicto`, `mantener`, `respetado`…, `:156-195`). La vista previa enseña
   esas acciones y `escribirAtleta` (`plan-del-grupo-escritura.ts:700`) ejecuta
   esas mismas. «Una sola fuente de verdad» (`aplicar-plan.ts:37-39`).
2. **Ya hay una decisión por fila en la vista previa.** Es la de los conflictos:
   `DecisionDeConflicto = "adoptar" | "mantener"` (`aplicar-plan.ts:120`),
   con clave `athleteId:slotId` (`:228`).
3. **Los cambios a mano del atleta sobre el grupo se guardan.** Viven en
   `group_slot_overrides` (`athlete_id`, `slot_id`, `tipo`, `assignment_id`,
   `revision_vista`, `antes`, `despues`, `creado_por`…). Si el grupo vuelve a
   cambiar el hueco, sale como conflicto. Ese es el mecanismo de «tu cambio se
   respeta».
4. **Las carreras ya tienen baja explícita.** Las participaciones están en
   `athlete_goal_events`, con `priority`, `participa`, `dias_afinamiento`,
   `dias_transicion` y `tipo_transicion`. `participa=false` es la baja de una
   carrera del grupo (`lib/carreras/carreras-efectivas.ts:47-48`). Los huecos
   «solo para los que van a X» ya se le quitan al que no va
   (`aplicar-plan.ts:27-29`).
5. **Fases del bloque.** `TRAINING_PHASE_CODES` (`lib/periodization/phase-map.ts:59-66`):
   `base · especifico · pico · descarga · transicion · mantenimiento`.
6. **Carácter de cada sesión tipo.** La mini semana pone `caracter` por sesión
   (`base|especifico`) en `mini-semana.ts:85`.
7. **El hueco del grupo NO guarda el tipo de sesión.** Las columnas de
   `group_plan_slots` (BD, 22-oct) son disciplina, zona, familia, peldaño,
   entreno, duración pedida, marco… pero ni `tipo` ni `caracter`. **Es un
   hueco del diseño: la matriz de §5 necesita saber si es una larga o unas
   series.**

### H6. El atleta, en su app

- **No ve sus lesiones.** En `entrenos-atleta` la única referencia a
  `athlete_injuries` es el cuestionario de alta (`lib/altas/cuestionario.ts:25`).
  Lo que manda el atleta lo escribe el entrenador al verificar el alta
  (`lib/altas/de-alta-a-atleta.ts:10`).
- **Puede leer su propia lesión por RLS**:
  - `athlete_injuries_athlete_read` usa `fn_athlete_is_self(athlete_id)` y solo permite leer.
  - `athlete_injuries_coach_all` usa `fn_athlete_managed_by_coach`.
- **Ninguna pantalla se lo enseña.** Ojo: el comentario de
  `20261012500200_lesiones_fuente_unica.sql` dice «lo que ve el atleta en su
  app». **Hoy no es así.**
- **Sí puede valorar cada sesión.** `workout_assignments` tiene
  `athlete_feedback`, `athlete_rpe` (0-10) y `athlete_feeling`
  (`entrenos-atleta/app/(app)/actions.ts:114-145`).
- **No hay campo de dolor ni cuestionario de salud.** Ninguna tabla tiene en el
  nombre `pain`, `wellness` ni `check`. **Medido:** 0 filas con RPE o sensación.

### H7. El catálogo para sustituir

Busqué en los nombres de `workout_sessions` cosas como «aqua», «agua
profunda» o «elíptica»: **0 entrenos**. Con «vuelta», «andar», «caminar» o
«walk» en carrera salen 3 de 20. Lo más probable es que sean vueltas a la
calma, no vueltas a correr (**no verificado**). Las disciplinas son
`natacion, ciclismo, carrera, gimnasio`. **Correr en el agua no tiene sitio
en el modelo.**

### H8. Lo ya escrito no se entera de que llega una lesión

`createAthleteInjury` y `updateAthleteInjury`
(`app/(app)/athletes/[id]/injuries-actions.ts:119,164`) solo revalidan la ruta
(`:110-112`). No miran el calendario ni avisan.

Antes, la única resincronización con la ficha era «Resincronizar con la
Foto» (`foto-actions.ts:793`, `calendar-drift.ts`), y está en reserva.

---

## §2 · Lo que dice la literatura (RESPALDO, para que él decida)

Resumen del brief del agente `investigador-cientifico` (22-oct-2026). Casi todo
está medido en corredores; que valga para el triatleta es una inferencia.

| # | Hallazgo | Certeza | Fuente |
|---|---|---|---|
| R1 | **La vuelta a correr va por criterios, no por fechas.** Hueso (fractura por estrés), en 4 fases: sin carga → carga ligera → trote progresivo → nivel alto. Para empezar a trotar: **caminar 30 min sin dolor y 10 saltos a una pierna sin dolor**. Total: **2-6 meses** hasta nivel alto | opinión experta | Wu Tsai / FASTR (Stanford), *BSI Return to Sport Protocol* |
| R2 | **Si duele, se baja de paso.** Dolor en una sesión → 1 día de descanso y se repite el último paso sin dolor. Si vuelve → 3 días de descanso o cruzado. Si persiste → otros 3 días y se bajan **dos pasos**. **En hueso, el umbral es dolor CERO** | opinión experta | FASTR (ídem) |
| R3 | **Con tendón (Aquiles) se puede seguir corriendo** si el dolor durante es **≤5/10**, a la mañana siguiente vuelve a lo de siempre y no sube de semana en semana. Ensayo sin efectos negativos frente a 6 semanas de reposo | moderada (1 ECA, n=38) | Silbernagel et al. 2007, *AJSM* 35(6):897 |
| R4 | **No encontré respaldo para un umbral genérico de «≤2-3/10».** El umbral depende del tejido: **hueso = 0, tendón ≤5** | — | brief |
| R5 | **Seis semanas de cruzado mantienen la marca de carrera.** Carrera en agua profunda o bici: no cambia el tiempo en 2 millas (el VO2max baja un poco). Con agua profunda frente a cinta, igualando la carga, no cambian ni el VO2max, ni el umbral, ni la economía. **No hay datos de más de 6-8 semanas ni de triatletas** | moderada-baja | Eyestone 1993, *AJSM* 21(1):41; Wilber 1996, *MSSE* 28(8) |
| R6 | **Desentrenar.** En menos de 4 semanas sin estímulo, el VO2max baja un **4-14 %** en deportistas muy entrenados; el volumen plasmático puede caer en 2 días | moderada | Mujika & Padilla 2000, *Sports Med* 30(2):79 |
| R7 | **Bajar volumen y mantener intensidad conserva.** Recortar el volumen un 41-60 % manteniendo intensidad y frecuencia **mejora** el rendimiento en un taper de 2 semanas. Bajar la intensidad hace perder | alta para taper, **baja para lesión** (es extrapolar) | Bosquet 2007, *MSSE* 39(8):1358; Hickson 1985 |
| R8 | **Clasificación de consenso.** Gravedad por días sin estar plenamente disponible: **0 · 1-7 · 8-28 · >28**. Inicio agudo / repetitivo / mixto. Recidiva y exacerbación. Alta = plenamente disponible | consenso | Bahr et al. 2020, *BJSM* 54(7):372 (IOC) |
| R9 | **Seguimiento semanal del atleta, en 4 preguntas sobre los últimos 7 días**: participación, entreno modificado, rendimiento y síntomas, cada una con 4 respuestas. Puntúa 0-100 (ordinal) | consenso (puntuación no validada del todo) | Clarsen et al. 2020, *BJSM* 54(7):390 (OSTRC-H2) |
| R10 | **Mantener una carrera con lesión: no hay guías con datos.** Hay marcos: es gestión del riesgo, un continuo (Berna); riesgo para la salud + riesgo de la actividad + **tolerancia al riesgo según lo que importe la carrera** (StARRT) | opinión experta | Ardern 2016, *BJSM* 50(14):853; Shrier 2015, *BJSM* 49(20):1311 |
| R11 | Carrera es el segmento con el **58-72 %** de las lesiones del triatleta | revisión sistemática | Andersen 2022, citado en `docs/metodologias/reparto-intensidad-por-disciplina.md:39` |

**Lo que el brief no pudo comprobar (no lo uso):**

- las semanas exactas de Warden 2014 (*JOSPT* 44(10)), porque no leí el texto completo;
- los protocolos de HSS, Mass General y Tenforde;
- la elíptica y el AlterG;
- las cifras día a día de Coyle 1984;
- un «recortar el 60-90 % del volumen» como cifra con respaldo.

**Lo que se saca para el diseño:**

1. **La vuelta va por pasos y por criterio.** Las fechas son una previsión, y
   las mueve el dolor (R1, R2). → Hacen falta **etapas** con fecha prevista,
   criterio de paso y regla de retroceso.
2. **El umbral de dolor depende del tejido** (R4). → La lesión necesita un
   **tipo de tejido**, y el umbral es un parámetro **a calibrar** por tejido.
3. **El cruzado sostiene unas 6 semanas** (R5, R6). → El sistema puede
   **avisar** cuando una sustitución de carrera pasa de 6 semanas
   (umbral **a calibrar**).
4. **Lo que se conserva es la intensidad** (R7). → En las fases donde manda la
   calidad, lo primero que se ofrece es **mantener las series en otra
   disciplina**, no quitarlas.
5. **La decisión sobre una carrera es del entrenador, según lo que valga la
   carrera** (R10). → Se le propone una **decisión explícita por carrera**,
   nunca una regla.

---

## §3 · La lesión como objeto vivo (PROPUESTA)

### 3.1 Etapas en vez de estados

Una lesión pasa por **etapas**. Cada etapa tiene sus fechas previstas, sus
restricciones y su criterio para pasar a la siguiente:

| Etapa | Qué es | Equivale HOY a | Ejemplo de restricción (rodilla, carrera) |
|---|---|---|---|
| `aguda` | Proteger. Sin la carga que duele | `activa` | `sin:carrera` |
| `controlada` | Ya no empeora; se carga sin dolor en la vida diaria, pero aún no se hace el gesto | `activa` | `sin:carrera` + fuerza preventiva |
| `vuelta` | Se reintroduce el gesto por pasos (la vuelta a correr) | `recuperandose`, pero **con topes de verdad** | paso k de la escalera de vuelta; `tope_zona:carrera:Z1` |
| `alta` | Plenamente disponible para entrenar y competir (R8) | `historica` | ninguna |

Cómo funciona:

- **No todas las lesiones pasan por las cuatro etapas.** Una sobrecarga leve
  puede ir directa de `controlada` a `alta`. El entrenador decide cuáles monta.
- **`status` queda como la etiqueta gruesa**, derivada de la etapa en la que
  está. **Un solo sitio la escribe**: la acción «Pasar de etapa» (norma «UN
  concepto, UN sitio»). Así no hay que tocar ningún lector actual del estado,
  como el roster o los avisos.
- **Las restricciones se mudan de la lesión a sus etapas.** Hoy
  `athlete_injuries.restrictions` es una sola lista. Con la propuesta, cada
  etapa trae la suya, y lo que rige en una FECHA es lo de la etapa prevista
  para esa fecha. La columna vieja se retira en el mismo paso, con prueba
  (`git grep`), y la fila que hay hoy se migra a una etapa única.
- **Se acaba el «`recuperandose` lo degrada todo a aviso»** (H2). En la etapa
  `vuelta`, sus topes se imponen. Cada etapa puede marcar restricciones como
  «solo aviso» si él quiere (un booleano por restricción).

### 3.2 Las fechas: previstas por defecto, reales cuando él lo dice

Cada etapa tiene `inicio_previsto` y `fin_previsto`. **Nunca se pasa de etapa
sola por llegar la fecha** (R1: se pasa por criterio).

Cuando llega la fecha prevista de fin, el sistema solo **avisa**:

- en la ficha del atleta y en el plan del grupo: «Rodilla de Ana: estaba
  previsto pasar a vuelta progresiva el 3 nov. ¿Pasa?»;
- con tres respuestas: **Pasa** / **Una semana más** / **Atrás una etapa**.

Si él aguanta una etapa, **las fechas previstas de las siguientes se
desplazan** el mismo tiempo. Eso es una propuesta que se le enseña, no algo
que se escriba a escondidas. Lo ya aplicado que dependía de esas fechas entra
en §6.2.

**¿Por qué fechas, si se pasa por criterio?** Porque «Aplicar» trabaja sobre
semanas **futuras**. Para adaptar la semana +3 hay que saber en qué etapa
**se espera** que esté. Sin fechas previstas, el sistema solo podría adaptar
la semana actual.

### 3.3 El plan de gestión: lo que decide al dar de alta la lesión

Al crear una lesión, o al convertirla en «gestionada», él rellena una ficha
corta. Todo se puede dejar en blanco y entonces vale el defecto (marcado):

| Campo | Qué decide | Opciones |
|---|---|---|
| **Tejido** | Fija el umbral de dolor y la plantilla de vuelta (R4) | `hueso` · `tendon` · `musculo` · `articulacion` · `otro` |
| **Inicio** (R8) | Contexto para recidivas | `agudo` · `repetitivo` · `mixto` |
| **Cómo la llevamos** (objetivo) | Fija las sustituciones por defecto de la matriz (§5) | `mantener_forma` (cruzado con estímulo equivalente) · `proteger` (bajar carga general, prioridad curar) · `llegar_a_carrera` (todo subordinado a la carrera X) · `aprovechar` (subir otra disciplina, p. ej. el limitador) |
| **Etapas** | Cuántas, sus fechas previstas y sus restricciones | sale de una **plantilla** por tejido (§3.4) que él retoca |
| **Vuelta progresiva** | Qué escalera usa para volver | una **familia de su biblioteca** (§3.4) |
| **Carreras del periodo** | Qué pasa con cada carrera que cae antes del alta prevista | §3.5 |
| **Nota para el atleta** | Lo que verá en su app | texto. **`notes` sigue siendo privada** |

**Cada decisión lleva su porqué.** Todo ajuste que el sistema proponga sale
etiquetado «por lesión: <zona> · <etapa> · <regla>». Por ejemplo: «por lesión:
rodilla dcha · aguda · series de carrera → series de bici (mantener forma,
bloque específico)».

### 3.4 La vuelta a correr por pasos: la escalera es SUYA

**PROPUESTA (la pieza que evita inventar).** Los pasos de una vuelta a correr
son **contenido**, por ejemplo «6×(4′ trote / 1′ andar)». El repo tiene una
regla innegociable: **nunca se inventa un entreno** (I5 de
`poner-la-semana.ts`, cabecera).

Además, el entrenador **ya tiene el concepto que hace falta**: una
**familia con escalera de peldaños**. «Peldaño» es SU palabra para cualquier
paso de una progresión.

Por eso, la vuelta progresiva es **una familia de su biblioteca**, por ejemplo
«Vuelta a correr». **Cada peldaño es un paso.** La etapa `vuelta` dice:

- **familia**: «Vuelta a correr»;
- **peldaño de entrada**: 1;
- **ritmo previsto**: 1 peldaño por semana (o 2 sesiones por peldaño) — **a calibrar**;
- **criterio de paso**: «sin dolor durante y a la mañana siguiente», con el
  umbral de su tejido;
- **regla de retroceso**: la de FASTR (R2) por defecto, **a calibrar**.

En la etapa `vuelta`, las sesiones de carrera de la semana se sustituyen por
**el peldaño que toca** de esa familia, y el resto de su carrera se quita o se
sustituye según la matriz.

**HOY no existe esa familia** (H7). Hay dos caminos para que exista
(→ decisión D4):

- **(a)** que la escriba él;
- **(b)** que el sistema le ofrezca una **plantilla con respaldo**: las 4 fases
  de FASTR para hueso, el modelo de control del dolor para tendón. Él la
  revisa y la guarda como suya en la biblioteca. Nunca se aplica sin que la
  haya guardado.

**Plantillas de etapas por tejido** (PROPUESTA, todo **a calibrar**; solo es
el punto de partida del formulario):

| Tejido | Etapas | Umbral de dolor | Duración orientativa | Respaldo |
|---|---|---|---|---|
| hueso | aguda (sin carga de impacto) → controlada (caminar 30′ + 10 saltos a una pierna sin dolor) → vuelta (escalera) → alta | **0/10** | 2-6 meses | R1, R2 (opinión experta) |
| tendón | controlada (se sigue corriendo dentro del umbral) → vuelta → alta | **≤5/10** durante, y a la mañana siguiente como siempre | larga: hasta 1 año en Aquiles | R3 (moderada) |
| músculo, articulación, otro | aguda → controlada → vuelta → alta | **a decidir por él** | **a decidir** | **sin respaldo específico en el brief** |

### 3.5 Las carreras del periodo de la lesión

Para cada participación (`athlete_goal_events`) que cae **entre hoy y el alta
prevista + la ventana de afinamiento**, el sistema pregunta **una vez**, al
dar de alta el plan de gestión, y otra vez si se mueven las fechas:

| Opción | Efecto (por los caminos que YA existen) |
|---|---|
| **Se mantiene como objetivo** | Nada cambia en la carrera. El plan de gestión pasa a `llegar_a_carrera` para ese tramo, y la matriz prioriza llegar sano. **Aviso** si el alta prevista + afinamiento no cabe antes de la carrera |
| **Va, pero sin objetivo** (de entreno, o solo parte en relevo) | Su `priority` baja (p. ej. A→C) **en su participación**, no en la carrera del grupo. La ventana de afinamiento se recalcula sola por prioridad (`ventana-de-carrera.ts`, punto 3) |
| **No va** | `participa = false`. Los huecos «solo para los que van a X» ya se le quitan (H5.4) |
| **Pendiente** | No cambia nada. **Aviso** semanal hasta que decida |

Nunca se decide sola (R10). **Si la carrera es A y es la objetivo del plan**,
el aviso se dice en la cabecera del plan, no solo en la ficha.

---

## §4 · Una sola función decide la adaptación, y todos la consultan (PROPUESTA)

### 4.1 La pieza

`adaptarPorLesion` es una función **pura**, sin BD, sin reloj y sin LLM. Iría
en `lib/athletes/lesiones/adaptar.ts`, con su test al lado (`lib/athletes/` ya
es el dominio de las lesiones, `docs/ESTRUCTURA.md:67`).

**Recibe, por sesión**:

- **la sesión propuesta**: fecha, disciplina, zona, **tipo**, duración, entreno y
  `caracter` si lo tiene;
- **la gestión vigente en esa fecha**: la etapa prevista, con sus restricciones
  y su política;
- **el bloque**: la fase de la casilla de esa disciplina y las carreras del
  bloque con su decisión de §3.5;
- **el índice del catálogo a su nivel**: para proponer un entreno real, nunca
  uno inventado.

**Devuelve**:

```ts
type AjustePorLesion =
  | { accion: "mantener" }                                    // la lesión no afecta
  | { accion: "sustituir"; por: SesionPropuesta; porque: string } // otra disciplina / otro entreno
  | { accion: "reducir"; duracionS?: number; zonaMax?: string; porque: string }
  | { accion: "vuelta"; peldano: PeldanoDeVuelta; porque: string } // el paso de la escalera
  | { accion: "quitar"; porque: string }
  | { accion: "sin_propuesta"; porque: string }               // no hay entreno suyo que valga → intención
```

**Reglas**:

- **Nunca inventa.** Si la sustitución no tiene un entreno de su biblioteca a su
  nivel, devuelve `sin_propuesta` con la intención en texto («Bici · series Z4
  · 60′»). Desde ahí, «Pide un entreno», como la I5 de «Poner la semana».
- **Varias lesiones se componen.** Gana la más restrictiva, como hace hoy
  `parseRestrictions` (`injuries.ts:731-753`).
- **Una sustitución no puede romper otra lesión.** Si hay `sin:carrera` y
  `sin:ciclismo`, la carrera no se pasa a bici.
- **Una sustitución respeta lo demás de la semana.** No mete una segunda sesión
  dura el mismo día (las reglas del scheduler: `minRestDaysBetweenHard`,
  `session-scheduler.ts:294-297`) y no cae en un día sin piscina.
- **El tipo de sesión.** Si viene (mini semana, «Poner la semana»), se usa tal
  cual. Si no viene (un hueco del grupo, H5.7), se **deduce**: zona ≥ Z3 →
  `series`; la sesión más larga de esa disciplina en la semana → `larga`;
  familia de técnica → `tecnica`; si no, `suave`. Esa deducción es una
  **heurística marcada** y se enseña en la vista previa («leída como larga»).
  La alternativa es guardar `tipo` en el hueco (→ D7).

### 4.2 Cómo la consulta cada camino

**Principio**: la adaptación **siempre es una propuesta visible**, marcada «por
lesión: …». **Nunca se escribe sin pasar por una pantalla en la que él la ve y
puede cambiarla.**

| Camino | Dónde entra | Qué ve él |
|---|---|---|
| **«Aplicar» del grupo** | `planificarAtleta` (`aplicar-plan.ts:297`) recibe, por atleta, `gestion` (las etapas y las carreras decididas). Cada acción `crear`/`reemplazar` pasa por `adaptarPorLesion`. Sale una acción nueva **`por_lesion`** con `delGrupo` (lo que daría el grupo) y `propuesta` (lo adaptado) | En la vista previa (`aplicar-dialogo.tsx`), una fila «por lesión: …» con lo del grupo y lo propuesto **lado a lado**, igual que los conflictos (`AccionVista.delGrupo`, `plan-del-grupo-escritura.ts:520`). Por fila: **Aceptar** · **Cambiar** (abre el selector del hueco a su nivel) · **Quitar** · **Como el grupo**. Y en bloque: «Aceptar todas las de Ana» |
| **«Poner la semana»** | `planDePonerLaSemana` (`poner-la-semana.ts:201`): una razón más, junto a `sin_piscina`, que no omite sino que **adapta** | En el resumen previo, la línea con «por lesión: …» y las mismas cuatro salidas |
| **«＋» del día** | `sugeridor-de-huecos.ts`: las sugerencias que una lesión prohíbe **no desaparecen sin decirlo**. Se bajan al final con «por lesión: …» y arriba van las sustituciones | La sugerencia propuesta primero, con su etiqueta. Si él elige una prohibida, un aviso (no un bloqueo): **él manda** |
| **«Duplicar semanas»** (atleta y grupo) | `previsualizarDuplicado` (`duplicar-semanas.ts:1051`) y `duplicar-huecos.ts`: lo copiado a cada semana destino pasa por `adaptarPorLesion` **con la etapa prevista de ESA semana** | En el resumen previo, por semana: «3 sesiones por lesión» → se despliegan |
| **«Pide un entreno»** (para un atleta) | El pedido lleva las restricciones vigentes en la fecha, como contexto del prompt. La salida se **valida** con las restricciones duras (disciplina, zona, duración y tramo continuo, con `tope-continuo.ts`) **antes de enseñarla** | Si incumple: «Este entreno pide Z4 en carrera y la rodilla de Ana está en aguda». Puede pedir otro o guardarlo igual |
| **Motor de la Foto** (reserva) | Ya impone tres kinds (H3). **PROPUESTA**: pasa a llamar a la misma función, para no tener dos reglas | — |

**Lo que se decide en la vista previa se guarda como cambio del atleta.** Si
«Aplicar» escribe una sesión adaptada a un atleta del grupo, se crea su
`group_slot_overrides` (tipo `cambiado`), enlazado al ajuste por lesión
(§7). Las aplicaciones siguientes lo tratan como «tu cambio» (se respeta), y
si el grupo vuelve a cambiar el hueco, sale el conflicto de siempre (D6 del
plan del grupo). **No hace falta un mecanismo nuevo de «no pisar».**

### 4.3 El valor por defecto en la vista previa (→ D2)

¿Con qué viene marcada cada fila «por lesión» al abrir la vista previa?

- **Con plan de gestión**: con **la propuesta preseleccionada**. Es lo que él
  decidió al dar de alta la lesión. Lleva un contador en la cabecera: «Ana · 4
  sesiones adaptadas por lesión: revisar».
- **Con lesión activa pero sin plan de gestión** (la ficha vieja, o alguien que
  no lo rellenó): la fila sale como **conflicto por lesión** y **no se escribe
  hasta que decida**. Es lo que ya hacen los conflictos: «no se toca y se
  pregunta» (`aplicar-plan.ts:11-12`). Así nunca se escribe carrera encima de
  una lesión sin que él lo haya visto.

---

## §5 · Qué ofrece el sistema como sustitución (la matriz)

### 5.1 Cómo leer la matriz

- Cada celda es la **opción por defecto** para el objetivo `mantener_forma`.
  Entre corchetes van las alternativas que se le ofrecen.
- **[R]** = hay respaldo (§2). **[D]** = doctrina suya **a decidir**. No hay
  ninguna celda de doctrina medida: él no ha dicho nada sobre lesiones.
- Los otros objetivos mueven la celda así:
  - `proteger` → un paso hacia «reducir/quitar».
  - `llegar_a_carrera` → como `mantener_forma`, pero en `pico` y `descarga`
    gana siempre la opción más conservadora.
  - `aprovechar` → el tiempo liberado va a la disciplina limitadora.
- **Transición y mantenimiento**: todo «quitar o suave». Fuera de la matriz.

### 5.2 Restricción `sin:carrera` (el caso más común, R11)

| Tipo \ Fase | **base** | **específico** | **pico** | **descarga** |
|---|---|---|---|---|
| **series** | → series de **bici** en la zona equivalente [R5, R7] · [quitar; suave en bici] | → series de bici, **misma zona y densidad** [R5, R7] · [agua profunda si existiera, H7] | → series de bici **reducidas** (volumen −40-60 %, misma zona) [R7, extrapolado] · [quitar] | → **quitar** [D] · [suave en bici] |
| **rodaje (suave)** | → bici suave **mismo tiempo** [R5] · [nado suave; quitar] | → bici suave [R5] | → bici suave corta [D] | → quitar o bici suave [D] |
| **larga** | → **larga de bici** con el tiempo equivalente (factor **a calibrar**, p. ej. ×1,3-1,5 [D]) · [dos sesiones] | → larga de bici [D] · [aviso si la carrera A del bloque es de larga distancia: la larga de carrera no se sustituye del todo] | → quitar la larga [D] | → quitar [D] |
| **técnica** (carrera) | → **fuerza preventiva / técnica sin impacto** de su biblioteca [D] · [quitar] | → ídem [D] | → quitar [D] | → quitar [D] |
| **fuerza (gym)** | se **mantiene**, sin los ejercicios de impacto de la zona (hoy no hay filtro por zona corporal, H2) · [quitar = `sin_fuerza`] | ídem | ídem | ídem |

**Avisos de la matriz** (umbrales **a calibrar**):

- «Lleva 6 semanas sin estímulo de carrera; la literatura que mide el cruzado
  no pasa de ahí» [R5].
- «Las horas de bici suben un X % sobre su banda» (cruce con la D2 de la ficha
  deportiva: redistribuir **dentro** de banda).

### 5.3 Restricción `tope_zona:carrera:Z1|Z2` («sin series de carrera»)

| Tipo \ Fase | base | específico | pico | descarga |
|---|---|---|---|---|
| **series** | → series en **bici** [R7] · [carrera suave al tope + series de bici otro día] | → series en bici; la carrera queda en suave [R7] | → series en bici, reducidas [R7, extrapolado] | → quitar [D] |
| **rodaje / larga** | se mantiene (ya está bajo el tope); **reducir** solo si hay `tope_duracion` | ídem | ídem | ídem |
| **técnica** | se mantiene si es ≤ tope | ídem | ídem | ídem |

### 5.4 Restricción `sin:natacion` (hombro, oído, herida)

| Tipo \ Fase | base | específico | pico | descarga |
|---|---|---|---|---|
| **series** | → **quitar**, o series de bici si él quiere mantener la carga [D] · [fuerza de hombro preventiva] | → quitar / bici [D] | → quitar [D] | → quitar [D] |
| **suave / larga / técnica** | → quitar; el tiempo va a bici o carrera **dentro de banda** [D] | ídem | ídem | ídem |

**Sin respaldo en el brief** para sustituir nado por otra disciplina. La
técnica de nado no se sustituye: se pierde y se recupera después [D].

### 5.5 Restricción `sin:ciclismo`

| Tipo \ Fase | base | específico | pico | descarga |
|---|---|---|---|---|
| **series** | → series de **carrera** si no la limita otra lesión [D] · [quitar] | → ídem [D] | → quitar [D] | → quitar [D] |
| **larga** | → **no se pasa a carrera** (el impacto multiplicaría el riesgo, R11) → quitar o dividir [D] | ídem | ídem | ídem |

**`solo_rodillo`** (24-oct-2026, §13): la bici **no** pasa por esta matriz —
no se quita ni se sustituye, se mantiene con el mismo contenido y sale «En
rodillo» al reloj.

### 5.6 Etapa `vuelta` (cualquier disciplina con escalera de vuelta)

- La primera sesión de esa disciplina en la semana se sustituye por **el
  peldaño que toca** de su escalera de vuelta (§3.4).
- La segunda y las siguientes:
  - las de calidad → se sustituyen como en `aguda`/`controlada`;
  - las suaves → se quitan o pasan a bici.
  - Cuántas sesiones de vuelta por semana: **a calibrar**, p. ej. 2-3 [D].
- **El tope de zona y de duración de la etapa se impone de verdad** (fin de la
  degradación de H2).

### 5.7 Lo que la matriz NO hace

- **No decide por él la tolerancia al riesgo de una carrera** (R10). Esa sale de §3.5.
- **No sustituye por agua profunda ni elíptica.** No existen en el modelo (H7)
  → D5.
- **No filtra ejercicios de fuerza por zona corporal.** El catálogo de fuerza
  no tiene ese dato (no verificado a fondo) → fuera de alcance v1.

**Toda la matriz es parámetro, no constante** (norma del repo: los valores de
doctrina los calibra él). Vive en un fichero de doctrina con nombre, al estilo
de `PARAMETROS_MINI_SEMANA`, y él la retoca.

---

## §6 · Lo ya aplicado: cuando entra o sale una lesión (PROPUESTA)

### 6.1 Entra una lesión, o cambia de etapa

Al guardar la lesión (H8: hoy no pasa nada), el sistema **cuenta** las
sesiones **ya puestas** (`workout_assignments` con `status='planned'`, de hoy
en adelante, en todos sus planes) que la gestión cambiaría. Las sesiones
hechas y las pasadas no se tocan nunca.

Con eso se enseña:

- **un banner** en la ficha del atleta y en el plan del grupo: «La rodilla de
  Ana afecta a 7 sesiones ya puestas de aquí al 24 nov. **Revisar**»;
- **«Revisar»** abre **la misma vista previa** de §4.2: una fila por sesión,
  con «por lesión: …» y Aceptar · Cambiar · Quitar · Dejar como está.

Para las sesiones que vienen del grupo, lo aceptado se guarda como override
(§4.2), con lo que el grupo no lo vuelve a pisar.

**Nunca se reescribe sola** (ficha deportiva D5, y la frase del entrenador).

### 6.2 Se mueven las fechas previstas

Si él aguanta una etapa (§3.2), las sesiones ya adaptadas para la etapa
siguiente pueden quedar mal en los dos sentidos: adaptadas de más o de menos.
El banner es el mismo: «Las fechas de la rodilla de Ana se han movido una
semana: 3 sesiones a revisar».

### 6.3 Sale una lesión (alta)

Cada ajuste aceptado guardó **el antes y el después** (§7). Al dar el alta:

- el banner pasa a ser «Ana tiene el alta de la rodilla: 9 sesiones futuras
  siguen adaptadas. **Devolver**»;
- por fila, **Volver a lo de antes** (o **Volver a lo del grupo**, si era un
  hueco: ya existe, `plan-del-grupo-escritura.ts:1270`) o **Dejar**.

Lo que no tenía «antes», porque se creó ya adaptado, vuelve a lo que daría
ahora el grupo o la mini semana.

---

## §7 · Lo que ve y dice el atleta (PROPUESTA)

### 7.1 En su app

Una tarjeta **«Tu lesión»** (la app del atleta habla de TÚ al atleta) con:

- **zona y lado**, y la **etapa** en palabras: «Vuelta progresiva · paso 3 de 6»;
- **qué puede y qué no**: las restricciones de la etapa, en sus alias
  («Nada de correr. Puede nadar y pedalear.»);
- **las fechas previstas**, como previsión y **dicho así**: «Si va bien, a
  partir del 10 nov»;
- **la nota para el atleta** (§3.3). **Nunca `notes`**, que es del entrenador;
- **el criterio de su paso**: «Sube de paso si no duele durante ni a la mañana
  siguiente».

**En su calendario**, cada sesión adaptada lleva su etiqueta corta: «por tu
rodilla».

### 7.2 Lo que reporta, y lo que hace con eso el sistema (nada solo)

Dos canales, ambos opcionales (→ D9):

1. **Por sesión, solo mientras tiene una lesión activa.** En el formulario que
   ya existe de RPE, sensación y nota (H6) se añade **«Dolor (0-10)»**, y al
   día siguiente una pregunta: **«¿Esta mañana, como siempre?» (sí/no)**. Es el
   modelo de control del dolor (R3).
2. **Semanal: las 4 preguntas del OSTRC-H2** (R9), un estándar de consenso,
   sobre los últimos 7 días.

**Lo que hace el sistema con eso** (umbrales por tejido, **a calibrar**):

- **Nunca cambia la etapa.** Avisa al entrenador.
- Si el dolor supera el umbral de su tejido, o «esta mañana» es «no», sale un
  **aviso al entrenador**: «Ana: dolor 4/10 en el paso 3 (rodilla, umbral 0
  por hueso). Según la regla de retroceso: repetir el paso 2». Tiene dos
  botones: **Aplicar retroceso** (abre la vista previa de §6.2) y **Ignorar**.
- **Puntuación OSTRC alta dos semanas seguidas** → aviso de «problema
  sustancial» (definición por confirmar en el original, R9).
- **Atleta sin lesión que marca dolor o síntomas** → aviso «¿abrimos una
  lesión?» (enlaza con la D1 de la ficha deportiva: lo crea el entrenador,
  o un `source='athlete'` sin restricciones que luego mapea él).

---

## §8 · Modelo de datos (PROPUESTA)

Todo con `COMMENT ON` y migración idempotente. **La BD la aplica el dueño** (yo
no escribo en producción).

### 8.1 `athlete_injuries`: se amplía

| Columna | Tipo | Nota |
|---|---|---|
| `tejido` | text CHECK (`hueso`,`tendon`,`musculo`,`articulacion`,`otro`) NULL | §3.3 |
| `inicio` | text CHECK (`agudo`,`repetitivo`,`mixto`) NULL | R8 |
| `objetivo_gestion` | text CHECK (`mantener_forma`,`proteger`,`llegar_a_carrera`,`aprovechar`) NULL | NULL = sin plan de gestión → los conflictos de §4.3 |
| `etapa_actual_id` | uuid FK → `injury_stages` NULL | la escribe SOLO «Pasar de etapa» |
| `alta_prevista` | date NULL | derivada del `fin_previsto` de la última etapa; se guarda para el roster |
| `nota_para_atleta` | text ≤500 NULL | lo único de texto que ve el atleta |
| `restrictions` | — | **se retira**: pasa a las etapas. La única fila se migra a una etapa (H1) |

`status` se queda, escrito solo desde la etapa (§3.1). El CHECK
`historica ⇔ resolved_on` se mantiene.

### 8.2 `injury_stages`: nueva, las etapas

| Columna | Tipo |
|---|---|
| `id` | uuid PK |
| `injury_id` | uuid FK → `athlete_injuries` (cascade) |
| `orden` | smallint, UNIQUE(`injury_id`, `orden`) |
| `etapa` | text CHECK (`aguda`,`controlada`,`vuelta`,`alta`) |
| `inicio_previsto` | date |
| `fin_previsto` | date |
| `inicio_real` | date |
| `fin_real` | date |
| `restrictions` | text[] CHECK `fn_injury_restrictions_valid` (**el mismo vocabulario**) |
| `solo_aviso` | text[]: los códigos que él quiere solo como aviso |
| `politica` | jsonb: sus excepciones a la matriz, por tipo × disciplina; validado con zod; documentado en `docs/bd/JSONB_SCHEMAS.md` |
| `vuelta_family_id` | FK a la familia de su escalera de vuelta (§3.4) |
| `vuelta_peldano_inicial` | smallint |
| `vuelta_ritmo` | smallint |
| `umbral_dolor` | smallint 0-10 NULL: NULL = el defecto del tejido |
| `criterio_paso` | text ≤300 |

### 8.3 `injury_race_decisions`: nueva

| Columna | Tipo |
|---|---|
| `injury_id` | FK |
| `goal_event_id` | FK → `athlete_goal_events` |
| `decision` | CHECK (`mantener`,`sin_objetivo`,`no_va`,`pendiente`) |
| `nota` | text |
| `decidido_en` | timestamp |

PK (`injury_id`, `goal_event_id`). El **efecto** se escribe por los caminos que
ya existen (`priority` y `participa` en `athlete_goal_events`). Esta tabla
guarda **la decisión y su porqué**, no un segundo valor del mismo dato.

### 8.4 `injury_adjustments`: nueva, lo que él aceptó

| Columna | Tipo |
|---|---|
| `id` | uuid PK |
| `injury_id` | FK |
| `stage_id` | FK |
| `assignment_id` | FK → `workout_assignments` (set null) |
| `slot_id` | NULL, si venía del grupo |
| `override_id` | FK → `group_slot_overrides`, NULL |
| `accion` | CHECK (`sustituir`,`reducir`,`vuelta`,`quitar`) |
| `antes` | jsonb |
| `despues` | jsonb |
| `porque` | text |
| `decidido_por` | |
| `decidido_en` | |
| `revertido_en` | NULL |

Es el registro único de §6.3 (devolver). Para el grupo, el override sigue
siendo **el** mecanismo de «no pisar». Esta fila solo lo enlaza: no duplica
`antes`/`despues` como verdad. → D8.

### 8.5 `injury_reports`: nueva, lo que dice el atleta

| Columna | Tipo |
|---|---|
| `id` | |
| `athlete_id` | |
| `injury_id` | NULL: dolor sin lesión abierta |
| `assignment_id` | NULL |
| `fecha` | date |
| `tipo` | CHECK (`sesion`,`manana_siguiente`,`semanal`) |
| `dolor` | smallint 0-10 |
| `como_siempre` | bool |
| `ostrc_q1`…`ostrc_q4` | smallint 0-3 |
| `nota` | text ≤500 |
| `created_at` | |

### 8.6 RLS

Funciones existentes: `fn_athlete_is_self` y `fn_athlete_managed_by_coach`.

| Tabla | Entrenador | Atleta |
|---|---|---|
| `athlete_injuries` | todo (ya) | lee (ya). **Ojo**: hoy también lee `notes`. → **PROPUESTA**: el atleta lee una **vista** sin `notes` (`v_mi_lesion`), o se retira su SELECT directo y lee por RPC. **A verificar** que la app del atleta no lea `notes` hoy (grep: no la nombra fuera del cuestionario) |
| `injury_stages` | todo | lee las de sus lesiones |
| `injury_race_decisions` | todo | no |
| `injury_adjustments` | todo | no (ve el efecto en su calendario) |
| `injury_reports` | lee | inserta y lee los suyos (`with check fn_athlete_is_self(athlete_id)`); no actualiza más allá del mismo día (**a calibrar**) |

**Espejo en la app del atleta.** El vocabulario de zonas y lados ya se copia,
vigilado por un test (`entrenos-atleta/lib/altas/cuestionario.ts:25-31`). Las
etiquetas de etapas y alias irían igual.

---

## §9 · Fases de implementación (pequeñas, cada una se ve en pantalla)

Cada fase se verifica en el iPad (1366×1024 y 1024×1366, sin hover), además de
tsc y tests.

| Fase | Qué | Hecho cuando |
|---|---|---|
| **L0 · Etapas** | Migración §8.1-8.2; la fila actual migrada a una etapa; `restrictions` retirada (con `git grep`); `parseRestrictions` lee la etapa vigente **por fecha**; se acaba la degradación de `recuperandose`. Tarjeta de lesión con etapas y fechas | Todo lo que hoy respeta la lesión (motor de la Foto, piscina) sale igual con la fila migrada (test de no-regresión) |
| **L1 · `adaptarPorLesion`** | Función pura + matriz como parámetros + deducción del tipo + tests por celda | Una tabla de casos por fase × tipo × restricción, con su `porque` |
| **L2 · «Aplicar» del grupo** | Acción `por_lesion` en `aplicar-plan.ts`, fila en `aplicar-dialogo.tsx` con las 4 salidas, override + `injury_adjustments` | Grupo de 3 con 1 lesionado: la vista previa enseña sus N sesiones «por lesión», lo aceptado se escribe y un segundo «Aplicar» lo respeta |
| **L3 · Los otros caminos** | «Poner la semana», «＋», «Duplicar» (atleta y grupo), validación de «Pide un entreno» | Ningún camino escribe carrera a un `sin:carrera` sin que la fila diga «por lesión» |
| **L4 · Lo ya aplicado** | Banner + «Revisar» (§6.1-6.2) + «Devolver» al alta (§6.3) | Alta de lesión con semanas puestas → banner con la cuenta → revisar → devolver |
| **L5 · Carreras** | `injury_race_decisions` + pregunta al dar de alta el plan + avisos | Una carrera A dentro de la lesión no se queda sin decidir sin aviso |
| **L6 · La escalera de vuelta** | Familia de vuelta en la biblioteca (plantilla según D4) + etapa `vuelta` sirviendo su peldaño | En la etapa vuelta, la carrera de la semana es el peldaño que toca |
| **L7 · El atleta** | Tarjeta «Tu lesión» + dolor por sesión + OSTRC semanal + avisos al entrenador | El atleta marca dolor 4/10 → al entrenador le llega el aviso con la regla de retroceso; la etapa no se mueve sola |

**Orden recomendado**: L0 → L1 → L2, que es lo que pidió. L3 y L4 detrás. L5,
L6 y L7 dependen de sus decisiones.

---

## §10 · Decisiones para el entrenador

Todas juntas, como encuesta. La recomendación va en negrita.

1. **¿Etapas con fechas previstas, o solo el estado de hoy?**
   - (a) Los tres estados de hoy, con una sola lista de restricciones.
   - **(b) Etapas (aguda → controlada → vuelta → alta) con fechas previstas y
     restricciones por etapa.**
   - (c) Etapas sin fechas, solo la actual.

   *Por qué (b)*: «Aplicar» trabaja sobre semanas futuras. Sin la etapa
   prevista de cada semana solo se puede adaptar la actual. Y la vuelta
   necesita topes que hoy se apagan (H2).

2. **¿Con qué viene marcada una sesión «por lesión» en la vista previa?**
   - **(a) Con la propuesta preseleccionada si la lesión tiene plan de
     gestión; sin plan, como conflicto que no se escribe hasta decidir.**
   - (b) Siempre como conflicto, decidiendo una a una.
   - (c) Siempre «como el grupo», y él activa la adaptación.

   *Por qué (a)*: el plan de gestión ya es su decisión. (b) multiplica los
   clics por atletas × sesiones. (c) escribe carrera a un lesionado si se le
   pasa.

3. **«Cómo la llevamos»: ¿cuatro objetivos que mueven la matriz?**
   - **(a) Sí: `mantener_forma` · `proteger` · `llegar_a_carrera` · `aprovechar`.**
   - (b) Solo dos (mantener / proteger).
   - (c) Sin objetivo: él retoca la matriz en cada lesión.

4. **La escalera de vuelta (a correr, a nadar…), ¿de dónde sale?**
   - (a) La escribe él en su biblioteca, como cualquier familia.
   - **(b) El sistema le ofrece una plantilla con respaldo por tejido (FASTR
     para hueso, control del dolor para tendón); él la revisa y la guarda como
     suya.**
   - (c) Sin escalera: en la etapa vuelta solo se aplican topes de zona y de
     duración a su carrera normal.

5. **Correr en el agua / elíptica, ¿entran?**
   - (a) No; las sustituciones son solo entre nado, bici y carrera.
   - **(b) Sí, como entrenos de su biblioteca bajo una disciplina existente
     (agua profunda bajo natación por la piscina, elíptica bajo carrera), con
     una etiqueta «sin impacto» que la restricción respete.**
   - (c) Sí, como disciplina nueva.

   *Por qué*: el respaldo de mantener la forma de carrera es tan bueno para
   el agua profunda como para la bici (R5). Pero (b) obliga a etiquetar «sin
   impacto», y eso **está sin verificar** que quepa en el catálogo.

6. **Larga de carrera con `sin:carrera` en base/específico: ¿cuánta bici?**
   - (a) El mismo tiempo.
   - **(b) Un factor de tiempo que fija él (propuesta de partida ×1,3, a
     calibrar).**
   - (c) Se quita la larga y no se sustituye.

   *Sin respaldo específico en el brief*: es doctrina suya.

   > **2-nov-2026 — sustituida.** La investigación
   > [`docs/investigacion/lesion-traslado-y-recorte.md`](../../investigacion/lesion-traslado-y-recorte.md)
   > fija los factores entre disciplinas con la ECO: carrera→bici lo suave ×2 y
   > la calidad ×1; bici→carrera ×0,5 en todo tipo de sesión (con el tope de su
   > carrera más larga de 30 días y sin esprints máximos); y el recorte a un
   > tope de tiempo quita lo suave hasta su suelo y después repeticiones
   > enteras. Son parámetros: `REGLAS_DEL_TRASLADO_Y_EL_RECORTE`
   > (`lib/workouts/trasladar-sesion.ts`).

7. **El tipo de sesión del hueco del grupo (series / larga / suave…):**
   - (a) Se deduce de zona, duración y familia, enseñando «leída como larga».
   - **(b) Se guarda en el hueco al ponerlo (columna `tipo` en
     `group_plan_slots`), y se deduce solo en los huecos viejos.**
   - (c) Se le pregunta en la vista previa cuando haga falta.

8. **Al dar el alta, lo adaptado que sigue en el calendario:**
   - **(a) Banner «N sesiones siguen adaptadas · Devolver», fila a fila.**
   - (b) Se devuelve todo solo.
   - (c) Se queda como está; si quiere, lo cambia a mano.

9. **¿Qué reporta el atleta?**
   - (a) Nada nuevo: el RPE y la nota de siempre.
   - **(b) Dolor 0-10 y «¿esta mañana, como siempre?» solo mientras tiene una
     lesión.**
   - (c) (b) más el cuestionario semanal OSTRC-H2 de 4 preguntas a todos.

   *En todos los casos*: el reporte **avisa**, nunca cambia la etapa.

10. **Umbral de dolor para no subir de paso:**
    - (a) Uno para todos, que fija él.
    - **(b) Por tejido: hueso 0/10, tendón ≤5/10 (con respaldo), el resto lo
      fija él.**
    - (c) Por lesión, siempre a mano.

11. **Una carrera dentro del periodo de la lesión:**
    - **(a) Se pregunta una vez por carrera (mantener / sin objetivo / no va /
      pendiente), con aviso hasta que decida.**
    - (b) Se mantiene todo salvo que él la cambie en el calendario de carreras.

12. **¿El atleta ve su lesión y su plan de vuelta en la app?**
    - **(a) Sí: etapa, qué puede y qué no, fechas previstas («si va bien») y
      una nota para él. Las notas del entrenador, nunca.**
    - (b) Solo «tienes una lesión, habla con tu entrenador».
    - (c) No.

---

## Apéndice · Lo no verificado

- Que no haya otro camino vivo que llame a `assignCatalogWorkouts`: grep de
  llamadas a 22-oct, solo `foto-fill-core.ts` y `calendar-drift.ts`.
- Que las 3 coincidencias de «vuelta/andar» en carrera sean vueltas a la
  calma (H7).
- Que el catálogo de fuerza no tenga dato de zona corporal (§5.7).
- Que una etiqueta «sin impacto» quepa en el catálogo sin columna nueva (D5).
- Las citas que el brief marcó como sin confirmar: el DOI de Silbernagel 2007,
  las páginas de Wilber 1996 y las respuestas exactas del «problema
  sustancial» del OSTRC.

---

## §11 · Lo construido (22-oct-2026): L0 · L1 · L2

**Sin commit y con las migraciones SIN APLICAR.** El encargo agrupó las fases
así: L0 = el modelo (§8.1-8.4 + la regla de §3.1/§3.2), L1 = la ficha de la
lesión (§3.3-3.5), L2 = `adaptarPorLesion` + «Aplicar» del grupo (§4, §5).

| Pieza | Dónde |
|---|---|
| Migración (aditiva, sin `drop`) | `supabase/migrations/20261022120000_gestion_de_lesiones.sql`: columnas del plan de gestión, `injury_stages`, `injury_race_decisions`, `injury_adjustments`, `group_plan_slots.tipo_sesion`, RLS, y la fila que había → una etapa |
| Migración aparte (el `drop`) | `20261022120100_lesiones_retira_restrictions.sql`: re-migra lo escrito entre medias y quita `athlete_injuries.restrictions`. **Después de desplegar** |
| Etapas, estado, «Pasar de etapa», plantillas | `lib/athletes/lesiones/etapas.ts` |
| Fin de la degradación de `recuperandose` | `lib/athletes/injuries.ts` (`parseRestrictions` lee la etapa que rige, por fecha o la actual; `solo_aviso` por código) |
| Matriz (parámetros con procedencia) | `lib/athletes/lesiones/matriz.ts` |
| `adaptarPorLesion` | `lib/athletes/lesiones/adaptar.ts` (+ `adaptarPorLesionEnSuSemana`, la cuenta de la vuelta) |
| Tipo de sesión deducido / guardado | `lib/athletes/lesiones/tipo-de-sesion.ts`; `ponerHueco` lo guarda (de «Poner la semana», el de la sesión tipo; si no, el que se puede afirmar) |
| «Aplicar» por lesión | `lib/grupos/aplicar-plan.ts` (acción `por_lesion`), `plan-del-grupo-escritura.ts` (override + `injury_adjustments`; deshacer los quita), `plan-del-grupo-queries.ts` (lesiones, fases, limitador) |
| Ficha | `components/athletes/athlete-injuries-card.tsx`; acciones finas en `app/(app)/athletes/[id]/injuries-actions.ts` → `lib/athletes/lesiones/lesiones-escritura.ts` |
| Vista previa | `components/grupos/plan-del-grupo/aplicar-dialogo.tsx` (`FilaPorLesion`) |

**Desviaciones del diseño, a validar:**

1. `injury_race_decisions` se identifica por la **carrera** (`carrera_id`), no
   por la participación (`goal_event_id`): una carrera del grupo no tiene fila
   propia del atleta hasta que se le cambia algo. Guarda además `antes` para
   devolver la participación si cambia de idea.
2. Las tablas hijas llevan `athlete_id` (con clave ajena compuesta a la
   lesión) para la RLS con los helpers de siempre, sin EXISTS en línea.
3. `injury_adjustments` admite también `como_el_grupo` y lleva `application_id`.
4. Lo migrado de `recuperandose` queda como etapa `vuelta` con TODO «solo
   aviso»: el efecto es idéntico al de antes; él decide qué endurece.
5. «Cambiar» ofrece las OTRAS opciones de su celda (ya resueltas a entrenos
   suyos), no el selector entero de la biblioteca.
6. «Volver a lo del grupo» en un hueco con lesión se guarda como «Como el
   grupo» (así el próximo «Aplicar» no lo vuelve a adaptar sin preguntar).
7. `sin_propuesta` (no hay entreno suyo que valga) NO se escribe ni como
   intención: queda por decidir (Cambiar · Quitar · Como el grupo).
8. Elección del entreno sustituto: de su índice, misma disciplina destino,
   misma zona y SU nivel; entre varios, el del mismo peldaño; la larga, el de
   más duración. No hay doctrina suya de «qué sustituye a qué».
9. Fase sin decir → la matriz la lee como `base`; transición y
   mantenimiento → «quitar o suave».

**No construido (L3+):** «Poner la semana», «＋», «Duplicar» (atleta y grupo)
y la validación de «Pide un entreno» — `adaptarPorLesion` y
`catalogoDelIndice` están listos para que los llamen con la misma regla —;
banner y «Devolver» de lo ya aplicado (L4); la plantilla de escalera de vuelta
con respaldo (L6, decisión 4b: hoy se elige una familia suya); la app del
atleta, el dolor y el OSTRC (L7); la vista sin `notes` para el atleta (§8.6).

---

## §12 · Lo construido (24-oct-2026): L3 · L4 · L7, y el diseño de L6

**Sin commit.** Rama `feat/lesiones-l3` en los dos repos. Migraciones
**preparadas y SIN APLICAR**: `20261024130000_lesion_del_atleta_y_dolor.sql`
(aditiva) y `20261024130100_lesiones_atleta_sin_notes.sql` (el `drop policy`,
después de desplegar la app del atleta). Las dos probadas sobre PGlite
(`lib/athletes/lesiones/migracion-lesion-del-atleta.test.ts`).

### L3 · Los otros caminos

UNA pieza común, `lib/athletes/lesiones/por-lesion.ts`: la decisión por
defecto (decisión 2), lo que se escribe con cada decisión (Aceptar · Cambiar ·
Quitar · Sin adaptar), `adaptarLasSesiones` (la pasada de una lista: orden de
la vuelta por semana, no dos duras el mismo día, tipo deducido), la vista
(`vistaPorLesion`) y el registro (`registroDeLinea`). «Aplicar» del grupo la
usa también (antes tenía su propia decisión por defecto y su propia vista). La
lectura de lo que hace falta es UNA (`entradaDeLesionDelAtleta`). La fila de
pantalla es UNA (`components/athletes/lesiones/fila-por-lesion.tsx`).

**La lesión se encaja DESPUÉS de elegir el peldaño** (criterio único de
`siguiente-peldano.ts`): cada camino elige como siempre y solo entonces pasa
lo elegido por la lesión, con la etapa PREVISTA de esa fecha.

| Camino | Dónde | Qué ve él |
|---|---|---|
| «Poner la semana» (atleta) | `poner-la-semana.ts` (`EntradaDePoner.lesion`, `LineaDePoner.porLesion`), escritura y registro en `poner-la-semana-queries.ts` | Filas «Por lesión» con las 4 salidas; el botón cuenta solo lo que se escribe; lo por decidir no se escribe; «Deshacer» deja los ajustes como deshechos |
| «＋» del día (atleta) | `sugeridor-por-lesion.ts`, llamado al final de `sugerirParaElHueco` | Lo que la lesión cambia baja al final con «por lesión» y su porqué (no desaparece); lo que propone sube arriba; si pone una prohibida, aviso (no bloqueo); la propuesta puesta queda registrada |
| «Duplicar» (atleta) | `duplicar-por-lesion.ts`, en el pegado y en su resumen (`duplicar-semanas.ts`) | Por semana destino, las copias «Por lesión» con la etapa de ESA semana |
| «Pide un entreno» (para un atleta) | `validar-pedido.ts` en `pedido-actions.ts` | Avisos «Este entreno pide Z4 en carrera y la rodilla … está en aguda: nada por encima de Z2» (disciplina, zona, duración, tramo seguido); puede guardarlo igual |
| Grupo: Poner, ＋ y Duplicar | Escriben HUECOS: a cada atleta le llegan por «Aplicar», que ya adapta por lesión (L2) con la etapa de cada semana | La vista previa de «Aplicar» |

### L4 · Lo ya aplicado

`lib/athletes/lesiones/lo-ya-puesto.ts` (puro) + `-queries.ts`; banner
`components/athletes/lesiones/banner-de-lesion.tsx` en la ficha y en su
temporada: sus lesiones con su etapa, **Revisar N** (lo planificado de hoy en
adelante que su lesión cambiaría y aún no ha revisado: las mismas filas, con
«Dejar como está»), **Devolver N** (tras el alta, lo que sigue adaptado, fila a
fila; lo quitado vuelve a ponerse; lo del grupo, con «Volver a lo del grupo») y
los avisos de dolor con «Visto». «Dejar como está» se guarda como ajuste
`como_el_grupo` para no volver a preguntar.

### L7 · El atleta

- `fn_mis_lesiones()` (SECURITY DEFINER): lo que ve el atleta, **sin `notes`**;
  el título sí (decisión del entrenador del 24-oct, migración
  `20261024190000_mis_lesiones_con_titulo.sql`). Con dos lesiones abiertas, el
  atleta elige a cuál va su dolor (selector de 44 px, solo si hay más de una). La policy `athlete_injuries_athlete_read` se retira en la
  segunda migración (la RLS no filtra columnas y los dos son `authenticated`).
- `injury_reports`: el dolor 0-10 de la sesión y «¿Esta mañana, como
  siempre?». El atleta solo en SUS sesiones y sin «visto»; al corregir no toca
  de quién es ni de qué sesión; el entrenador solo marca «visto» (trigger
  `fn_injury_reports_columnas_de_cada_uno`).
- Lo que ve: `para-el-atleta.ts` (espejo idéntico en la app del atleta).
- El aviso al entrenador: `dolor.ts` (umbral de su etapa o de su tejido —hueso
  0, tendón 5—; sin umbral, solo avisa la mañana «no»; la regla de retroceso
  de FASTR por la vez en la etapa). **Nunca cambia la etapa.**

**Desviaciones, a validar:**

1. El dolor va a la lesión vigente MÁS RECIENTE si tiene varias.
2. El «＋», «Revisar» y «Duplicar» no registran «Sin adaptar» salvo en
   «Revisar» (allí es «Dejar como está», para no volver a preguntar).
3. El «Deshacer» del lote de «Duplicar» (atleta) borra las copias, pero sus
   ajustes por lesión quedan sin marcar como deshechos (sin sesión: no cuentan
   para «Devolver»).
4. Si se mueven las fechas previstas (§6.2), lo ya adaptado no se recalcula
   solo: sale en «Revisar» solo lo que aún no se revisó.
5. La pantalla de «Aplicar retroceso» del aviso de dolor no existe: el aviso
   dice la regla y «Visto»; el paso atrás lo da él con «Atrás una etapa».

### L6 · La escalera de vuelta con respaldo (diseño, NO construido)

**Por qué no es acotado:** una escalera suya es una familia con peldaños en
los diez niveles (la rejilla derivada, `generar-diez-niveles.ts`), con su
celda (disciplina · zona · objetivo) y su linaje. Guardar una plantilla «como
suya» es escribir en su biblioteca por la puerta de siempre
(`escribirPeldanoCore` vía `guardarPropuesta`), y eso arrastra decisiones de
contenido que solo él puede tomar.

**Lo que ya funciona:** la etapa `vuelta` sirve el peldaño que toca de una
familia SUYA (`vuelta_family_id`, `adaptar.ts`), y la ficha deja elegirla.

**Diseño propuesto:**

1. `lib/athletes/lesiones/plantilla-de-vuelta.ts` (puro): por tejido, los
   pasos en SU notación, con su respaldo:
   - hueso (FASTR, R1): de caminar 30′ a trote continuo, en pasos de
     «N×(trote/andar)» con el trote creciendo y el andar bajando;
   - tendón (Silbernagel, R3): carrera continua suave que sube de tiempo con
     el dolor ≤5.
   Todos los números son PROPUESTA a calibrar.
2. En la ficha, con la etapa `vuelta` sin escalera: «Plantilla» enseña los
   pasos tal cual se guardarían (el lector `leerEntreno` los lee uno a uno) y
   él los corrige.
3. «Guardar como mía» los escribe como una familia nueva en carrera · Z1 ·
   objetivo «vuelta» en SU nivel de referencia, por `guardarPropuesta`
   (`coach_approved` lo intacto, `coach_authored` lo corregido), con
   «Deshacer». Los otros nueve niveles, con la bajada de siempre o ninguno: el
   peldaño de vuelta no depende del nivel (decisión a tomar).
4. La etapa enlaza esa familia (`vuelta_family_id`) y lo demás ya funciona.
   Nunca se aplica una plantilla que no haya guardado (decisión 4b).

## §13 · Clavícula: la bici depende de si tiene rodillo (24-oct-2026)

**Validado por el entrenador el 24-oct-2026**: «clavícula: depende de si tiene
rodillo, recuerda eso». Con la clavícula lesionada la bici **en rodillo** sí se
puede hacer; lo que se veta es la bici en carretera (manillar, caídas).

**La regla, en la plantilla** (`plantillaDeEtapas`, `lib/athletes/lesiones/etapas.ts`;
el parámetro es `ZONAS_CON_BICI_EN_RODILLO`):

| Etapa | Natación | Bici, si tiene rodillo | Bici, si no tiene (o no consta) | Carrera |
|---|---|---|---|---|
| aguda | `sin:natacion` | `solo_rodillo` | `sin:ciclismo` | según dolor (no se restringe) |
| controlada | `sin:natacion` | `solo_rodillo` | `sin:ciclismo` | ídem |
| vuelta | `tope_zona:natacion:Z2` | `tope_zona:ciclismo:Z2` | `tope_zona:ciclismo:Z2` | ídem |
| alta | — | — | — | — |

- «Tiene rodillo» es **un solo dato**: `athletes.equipment_profile.rodillo`
  (el que rellena el alta con su material y edita la tarjeta «Material» de la
  ficha). La plantilla lo lee **al montarse**; luego es el punto de partida
  del formulario y él lo cambia etapa a etapa como cualquier restricción.
- **`solo_rodillo` pasa a ser DURA**. Imponerla es: el motor y «Aplicar» dejan
  la bici como está (no la quitan ni la sustituyen) y **la publicación a
  intervals.icu** la marca `indoor: true` con la línea «En rodillo» arriba de la
  descripción (`lib/athletes/lesiones/en-rodillo.ts`), DENTRO del compositor
  compartido `lib/publish/eventos-de-la-semana.ts`: vale igual cuando publica
  el entrenador («Al reloj») que cuando el atleta pulsa «Mandar a mi reloj»
  (`app/api/atleta/publicar`). La marca se **deriva al publicar** de la etapa
  que rige ese día (como la línea de gomas): nada se guarda en la sesión. Si
  `sin:ciclismo` también rige ese día, gana la exclusión.
- Las lesiones las lee `leerLesionesParaElReloj` (`lib/athletes/injuries-queries.ts`):
  el entrenador por su RLS; el atleta por `fn_mis_lesiones()` + sus etapas
  (`injury_stages_athlete_read`), porque su lectura directa de
  `athlete_injuries` ya no existe y devolvería cero filas sin error.
- Si las lesiones no se pueden leer, la semana **no se publica** (nunca a
  carretera a ciegas).
- **No cubierto todavía**: la marca no sale en «Copiar» ni en la exportación a
  TrainingPeaks (ese compositor no sabe de qué atleta ni de qué día es la
  sesión); solo en el reloj vía intervals.icu.
