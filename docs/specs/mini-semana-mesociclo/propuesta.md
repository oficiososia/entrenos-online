# Mini semana por mesociclo

> **19-oct-2026 · APROBADO**: el entrenador aceptó todas las recomendaciones de §8 (I1-I5 y decisiones 0-18, cada una con la opción marcada **(rec.)**).

> **Qué es esto.** El diseño de lo que el entrenador pidió el 19-oct-2026 con
> estas palabras:
>
> > *«Para cada mesociclo me salga un **mini día de la semana** para poner los
> > entrenos que quiero, por ejemplo lunes suave largo nadando, gym y carrera
> > fácil; martes series bici Z4 con nadar Z6, y así; es **unir las dos cosas**
> > y nos podría quitar problemas.»*
>
> Y su decisión del mismo día sobre la otra queja —*«cuando selecciono más de
> una zona a trabajar no me deja que una sea base y la otra específico»*—: se
> resuelve **dentro** de esta mini semana (cada sesión lleva su zona y su
> carácter), **no** en el mapa.
>
> **Fecha**: 2026-10-19 · **Base**: rama `main-pdlofp` sobre `47ef54d8`, **con
> los cambios sin commitear de hoy** leídos como estado actual (los
> `fichero:línea` son de ese árbol).
> **Método**: solo lectura de código y migraciones. **No se ha consultado la BD
> viva**: este documento no da ni una cifra de filas; donde haría falta, dice
> «sin medir».
> **Estado**: DISEÑO. No hay código, ni migración, ni nada aplicado.

---

## §0 · Cómo se lee esto

Convención de [`../../NUCLEO-PERIODIZACION.md`](../../NUCLEO-PERIODIZACION.md) §0.1:

| Marca | Significa | Cómo se prueba |
|---|---|---|
| **HOY** | Lo que el sistema hace ahora mismo | Lleva `fichero:línea` o `tabla.columna`. Si no lo lleva, no es HOY |
| **DOCTRINA** | Lo que dice el método del entrenador | Lleva la fuente: su histórico medido, un doc, o una decisión suya fechada |
| **PROPUESTA** | Lo que este documento sugiere y **nadie ha aprobado** | Lleva la etiqueta. Los números que él no ha dado van **«a calibrar»** |

### 0.1 Vocabulario — tres trampas

De [`../../biblioteca/VOCABULARIO.md`](../../biblioteca/VOCABULARIO.md) y
NUCLEO §1.1:

1. **«Bloque»**. En la biblioteca, su «bloque» es la **familia** del código. En
   periodización, su «bloque» es el **mesociclo** (`mesocycles`), y así lo
   rotula el mapa («Bloque 2 · 3 nov – 30 nov», `etiquetaDelMesociclo`,
   `lib/grupos/por-mesociclo.ts:131`). **Aquí, «bloque» = mesociclo**, siempre.
2. **«Celda» / «casilla»**. Su «celda» es la **casilla** del código. En este
   documento «casilla» es además la del **mapa de temporada**: (mesociclo ×
   deporte) en `mesocycle_discipline_intent`.
3. **«Hueco» ya está ocupado.** En el código un hueco es una fila de
   `group_plan_slots` (`supabase/migrations/20261013200100_plan_del_grupo.sql:181`):
   **una semana concreta**, un día, una disciplina, una familia y un peldaño.
   Lo que pide el entrenador vive un escalón por encima —el mesociclo, sin
   semana ni entreno—, así que **no puede llamarse «hueco»** (norma «UN
   concepto, UN sitio»). **PROPUESTA de nombre**: la entidad es la **mini
   semana** del mesociclo (su palabra) y cada elemento es una **sesión tipo**.

---

# §1 · El problema

## 1.1 Las «dos cosas» que pide unir

**HOY** hay dos superficies que hablan del mismo mesociclo y no se conocen:

| | La semana tipo | La casilla del mapa |
|---|---|---|
| Qué dice | **Qué DÍA** va la larga y qué días la calidad, por disciplina | **Qué fase** y **qué zona(s)** trabaja una disciplina en el bloque |
| Qué NO dice | Ni zona, ni tipo, ni gimnasio, ni cuántas sesiones | Ni día, ni cuántas sesiones, ni qué zona es base y cuál específico |
| Dónde vive | `periodization_day_preferences` (plan) y, por mesociclo, `mesocycle_day_preferences` (sin aplicar) | `mesocycle_discipline_intent.phase_code` + `.focus_zone` (`'Z5,Z7'`) |
| Dónde se edita | `components/grupos/semana-tipo-card.tsx` (pestaña Grupo); para un atleta, solo en la reserva (`app/(app)/athletes/[id]/temporada/reserva/page.tsx:167`, `WeeklyPatternGrid`) | `EditorDeCasilla`, `components/periodization/mapa-temporada/editor-de-bloque.tsx:154` |

Su frase «lunes suave largo nadando, gym y carrera fácil; martes series bici Z4
con nadar Z6» **no cabe en ninguna de las dos**: necesita día + disciplina +
tipo + zona en la misma línea. Eso es la mini semana.

## 1.2 Los problemas que nos quitaría — lo que el motor hoy ADIVINA

Cada fila es una heurística HOY que la mini semana sustituye por un dato suyo.

| # | Lo que hoy se adivina | HOY, dónde | Con la mini semana |
|---|---|---|---|
| H1 | **Qué disciplinas llevan larga.** Por defecto bici y carrera; en triatlón **la natación nunca tiene larga** | `lib/periodization/build-week-schedule.ts:86` (`longDisciplines ?? ["ciclismo","carrera"]`); `lib/periodization/seed-plan-volume-core.ts:599-602` | «Lunes nado suave largo» es una sesión tipo `larga` de natación: existe porque él la puso |
| H2 | **Un pin de larga de natación no hace nada.** La semana tipo deja marcarlo (`DEPORTES_DE_LA_SEMANA_TIPO` incluye natación, `lib/grupos/semana-tipo-del-grupo.ts:30`), pero el scheduler no encuentra larga que fijar y sigue en silencio | `lib/periodization/session-scheduler.ts:496` (`if (!target) continue`) | Desaparece: la sesión existe |
| H3 | **Cuál de las Z1-Z2 es la larga** (Z1 primero) | `build-week-schedule.ts:117-124` (`ORDEN_ZONA_SESION_LARGA`, `lib/periodization/doctrina-z1.ts`) | La larga es la que él marca, en la zona que él pone |
| H4 | **Dos sesiones fijadas el mismo día: la segunda CEDE.** «Martes bici Z4 + nado Z6» con dos pines de calidad: el segundo se va a otro día con el aviso «el día ya está reclamado por otra sesión fijada» | `session-scheduler.ts:520-531` (`claimedByPin`) | El día lleva las dos, en su orden |
| H5 | **≤1 dura por día, también entre disciplinas.** La opción para permitirlo existe pero **nadie la lee** | `session-scheduler.ts:78` (`allowSameDayCrossDisciplineHard`, declarada y sin uso: `git grep` da solo esa línea); `:622` (`usedHardDays`) | Lo que él junta, junto queda (con la regla de 48 h del MISMO sistema intacta, §5.1) |
| H6 | **≤2 sesiones por día.** «Lunes nado + gym + carrera» son tres | `session-scheduler.ts:192` (`DEFAULT_MAX_SESSIONS_PER_DAY = 2`) | Cabe lo que él pone (decisión 11, §8) |
| H7 | **Qué día va el gimnasio.** No se puede fijar: la semana tipo no tiene gimnasio y `placeStrengthSessions` elige por carga del día | `lib/periodization/strength-volume.ts:485`; `semana-tipo-del-grupo.ts:30` | «Lunes gym» fija el día |
| H8 | **En qué días caen las suaves**: el día más vacío y más lejos de la misma disciplina | `session-scheduler.ts` fase 2b (tras `:690`) | Cada suave tiene su día |
| H9 | **Qué objetivo tiene la calidad**: sale de la FASE del bloque (base → progresión, específico → desarrollo…), marcado `[heuristica]` | `lib/periodization/session-objective.ts:77-90` (`QUALITY_OBJECTIVE_BY_PHASE`) | Lo dice el carácter de la sesión: base o específico, sesión a sesión |
| H10 | **Una fase por casilla**: con «Z5,Z7» las dos zonas comparten fase. Es su queja literal | `mesocycle_discipline_intent.phase_code` (una), `focus_zone` (varias, `supabase/migrations/20261017120000_mapa_temporada_varias_zonas.sql`) | Cada sesión lleva su zona y su carácter |
| H11 | **Cómo se reparten varias zonas de foco**: el 20 % a partes iguales, `[SUPOSICIÓN]` | `lib/periodization/mapa-temporada/casillas.ts:74-89` (`mezclaDeCasilla`); `parametros.ts:133` (`pct_zona_foco: 20`) | La mezcla sale de sus sesiones (§5.7) |
| H12 | **La función de una base Z1/Z2**: Z1 → recuperación, Z2 → base aeróbica. `tecnica` existe como función y **nunca se produce** | `session-objective.ts:23` (tipo), `:110-145` (`deriveSessionObjective` no la devuelve) | Tipo `tecnica` explícito |
| H13 | **Qué pone el «＋» en un día de calidad sin más datos**: Z4 o Z3 | `lib/periodization/sugeridor-de-huecos.ts:160` (`zonasDeCalidadPorDefecto`) | La zona de la sesión tipo de ese día |
| H14 | **La segunda larga** se guarda y el motor la ignora (genera una por semana) | `session-scheduler.ts:87-99` (cabecera de `pinnedDays`); `docs/PENDIENTES.md` («Dos días de larga») | Dos sesiones tipo `larga` son dos sesiones (decisión 14) |
| H15 | **El «＋» del atleta no mira el mesociclo**: lee la semana tipo del plan entero | `lib/periodization/sugeridor-de-huecos-datos.ts:197` (sin `mesocycleId`); la de mesociclo solo existe para grupos, `lib/grupos/por-mesociclo-queries.ts:246-252` (exige `group_id`) | La mini semana es del mesociclo, valga para grupo o atleta (§4.6) |
| H16 | **«Pide un entreno» arranca en blanco** desde un día: su `textoInicial` existe y **no tiene ningún llamante** | `components/library/pide-un-entreno.tsx:154,237`; `git grep textoInicial` en `components/` no da otro uso | El día ya sabe qué pedir (§5.5) |

> **Lo que NO quita.** Las horas de la semana (mapa), el peldaño de cada semana
> (`proyectarFila`), la dosis de fuerza (`strengthStepForWeek`), la técnica que
> se trabaja (`tecnica_natacion`), la ley dura y las guardas de lo vivido. La
> mini semana dice **QUÉ y CUÁNDO**; el peldaño y la dosis siguen siendo del
> código (DOCTRINA del repo: *el entrenador manda en la ESTRUCTURA, el código en
> la DOSIS*).

## 1.3 El contexto que cambia el peso de cada consumidor

**HOY** el motor que llena un plan entero (`fillFotoGridCore` →
`assignCatalogWorkouts` → scheduler) es **función en reserva, apagada por
defecto** (`lib/ajustes/funciones-en-reserva.ts:91`, clave `motor_foto`; NUCLEO
§0.2, nota del 15-oct). El camino vivo del entrenador es: **mapa** → **mes**
con sus semanas → **«＋»** de un día (sugeridor) / **«Pide un entreno»** →
**«Duplicar y progresar»**. Es el modelo de tres bloques: planifica a mano dos
semanas y lo demás entra.

Consecuencia de diseño: **el consumidor que importa primero es el «＋» y un acto
nuevo, «Poner la semana»** (§5.2); el scheduler va al final (§7, F6), porque
hoy casi nadie lo ejecuta.

---

# §2 · De dónde parte: `semana-base-progresiones` (29-ago)

[`../semana-base-progresiones/propuesta.md`](../semana-base-progresiones/propuesta.md)
proponía: la semana base es un **microciclo** que él compone a mano; «proyectar»
es una acción que copia y avanza el peldaño.

**HOY casi todo eso está construido**: `lib/periodization/duplicar-semanas.ts`
(varias semanas, progresión que reinicia por bloque, elecciones en el resumen),
`lib/periodization/proyectar-semana.ts` (`proyectarFila`, `:152`) y
`lib/periodization/progresion-por-orden.ts` (el peldaño por **su orden** de la
biblioteca, decisión del 15-oct que sustituyó a la dureza). La fuerza se
re-deriva (`strengthStepForWeek`). Para el grupo, `lib/grupos/duplicar-huecos.ts`.

| | Qué se hace con ello |
|---|---|
| **SE TOMA** | La semana concreta sigue siendo un microciclo con sus asignaciones; «Duplicar y progresar» sigue siendo el camino para llevarla al resto del bloque. El peldaño lo decide `proyectarFila` y nadie más. La fuerza se re-deriva, no se copia. «Nunca inventar un peldaño» (§3.3 de aquel doc) |
| **SE CAMBIA** | Aquel diseño **rechazó** el grano «día × disciplina × zona» sin entreno (`template_slots`, su Alternativa A) por tres razones. Revisadas: **(1)** «libre de nivel»: la sesión tipo no guarda `workouts.id`, guarda la coordenada, así que no congela ningún nivel; **(2)** «si guarda la coordenada ya existe y es la Foto»: no — la Foto (`microcycle_zone_distribution`) cuenta sesiones por zona y semana, **sin día, sin tipo, sin orden**, y la llena el motor en reserva; **(3)** «capa fría»: esta vez la pide él, literal. Lo que sí se respeta de aquella objeción: la mini semana **no es una segunda Foto**; cuando el motor esté encendido, la Foto de ese bloque **se deriva** de la mini semana (§5.1) |
| **SE CAMBIA** | Aquel doc contaba cuatro entidades peleándose el nombre «semana tipo» y prohibía una quinta (su Alternativa D). Esta propuesta **no añade una quinta**: **sustituye** a `mesocycle_day_preferences`, que no está aplicada (§3.2) |
| **SE DESCARTA** | `microcycles.es_semana_base` (su §3.1): la intención del bloque ya tiene casa, la mini semana; la semana concreta de partida es cualquiera que él elija al duplicar |
| **SE DESCARTA** | Revivir `plan_templates`/`template_slots` como sitio de esto: el grano es el mesociclo de un plan vivo, no una plantilla entre atletas (eso sigue siendo «después», como allí) |

> **La relación entre las dos, en una línea**: la **mini semana** es la
> intención del bloque (qué y cuándo, sin entreno); la **semana base** es una
> semana concreta con entrenos. **«Poner la semana»** (§5.2) convierte la
> primera en la segunda; **«Duplicar y progresar»** lleva la segunda al resto
> del bloque. Ninguna de las dos sustituye a la otra.

---

# §3 · Lo que existe HOY y hay que respetar

## 3.1 La semana tipo, hoy

**HOY.**

- **Base del plan**: `periodization_day_preferences` — `(periodization_id,
  discipline_id, slot_kind ∈ {larga, calidad}, day_of_week)`. Topes en código:
  `MAX_QUALITY_PINS_PER_DISCIPLINE = 3` (`lib/periodization/day-preferences.ts:63`),
  `MAX_LONG_PINS_PER_DISCIPLINE = 2` (`:72`). La traduce a pines
  `toPinnedDays` (`:141`) y la lee `assignCatalogWorkouts` UNA vez por plan,
  no por semana (`lib/periodization/assign-catalog-workouts.ts:1476-1486`).
- **Por mesociclo (solo grupo)**: migración
  `supabase/migrations/20261018190000_semana_tipo_y_tecnica_por_mesociclo.sql`,
  **SIN APLICAR** (`docs/PENDIENTES.md`, «Bloqueado»). Añade
  `mesocycles.semana_tipo_propia` (`:64`), `mesocycles.tecnica_natacion` (`:65`)
  y la tabla `mesocycle_day_preferences` (`:73-81`) con RLS
  `fn_mesocycle_managed_by_coach` (`:88-93`). Lógica pura en
  `lib/grupos/por-mesociclo.ts` (herencia `semanaTipoQueRige`, `:67`; primer
  toque que copia la base, `primerToqueDeLaSemanaTipo`, `:119`); lectura y
  escritura en `lib/grupos/por-mesociclo-queries.ts`.
- **Hasta dos largas**: `supabase/migrations/20261019120000_larga_hasta_dos.sql`,
  **SIN APLICAR**; su `:60` borra un índice de `mesocycle_day_preferences` «por
  si acaso».
- **Quién la lee**: el «＋» del grupo (`lib/grupos/sugeridor-del-grupo.ts:128`,
  con el mesociclo) y el del atleta (`sugeridor-de-huecos-datos.ts:197`, sin
  él); el motor en reserva (arriba); clonar plan
  (`lib/periodization/clone-periodization.ts:464-490`); plantillas
  (`lib/periodization/plan-templates.ts:55,80`); el MCP solo la nombra
  (`lib/mcp/domain.ts:73`). **Ningún motor lee `mesocycle_day_preferences`**
  salvo el «＋» del grupo.

## 3.2 Por qué la migración 20261018190000 debe cambiar ANTES de aplicarse

**HOY** no está aplicada y la tabla no tiene ni una fila en producción (no
puede tenerla). Es el momento más barato que habrá nunca de cambiar su forma.
Si se aplica tal cual y luego llega la mini semana, quedan **dos** tablas por
mesociclo diciendo «qué día va la larga» — exactamente el miedo de «UN concepto,
UN sitio».

**PROPUESTA — cambios exactos en `20261018190000_semana_tipo_y_tecnica_por_mesociclo.sql`**:

1. **Se quedan** `mesocycles.semana_tipo_propia` (`:64`) y
   `mesocycles.tecnica_natacion` (`:65`) con sus comentarios. La marca pasa a
   significar «este mesociclo tiene **mini semana** propia (aunque esté
   vacía)»: el motivo que la justificó (`:21-24`, distinguir «propia vacía» de
   «hereda») sigue siendo cierto. Se ajusta el `comment on column` (`:67-68`).
2. **Sale** la tabla `mesocycle_day_preferences` entera: `:73-95` (create,
   comment, RLS, policy, grant).
3. **Entra** en su lugar `mesocycle_week_sessions` (§4.1), con la **misma** RLS
   (`fn_mesocycle_managed_by_coach(mesocycle_id)`) y el mismo
   `ON DELETE CASCADE` desde `mesocycles`.
4. La cabecera (`:1-61`) se reescribe: el modelo ya no es «larga/calidad por
   día» sino «sesiones tipo»; la reversión pasa a `drop table if exists
   public.mesocycle_week_sessions`.
5. En `20261019120000_larga_hasta_dos.sql`, la línea `:60` (`drop index if
   exists public.mesocycle_day_preferences_larga_unica_idx`) y la mención de
   `:17-18` quedan sin objeto. Son inocuas (`if exists`), pero la norma de
   limpieza pide quitarlas en el mismo paso.

Y en código, en el mismo paso (§7, F0): lo que lee/escribe
`mesocycle_day_preferences` en `por-mesociclo-queries.ts` (`TABLA`, `:57`, y
sus funciones de semana tipo), el gesto por mesociclo de `SemanaTipoCard` y su
test de migración `lib/grupos/por-mesociclo-migracion.test.ts`.

> Si el entrenador **no** aprueba la mini semana, la migración se aplica tal
> cual y nada de esto aplica. Por eso es la **decisión 0** de la encuesta (§8).

## 3.3 La casilla del mapa, hoy

**HOY.** `mesocycle_discipline_intent` por (mesociclo, deporte):
`phase_code`, `focus_zone` (una o varias, `'Z5,Z7'`), `load_mode`
(`sin_carga`), `intent_text` (la nota) — `lib/periodization/mapa-temporada/casillas-guardadas.ts:39-42,100-110`.

Qué **mueve** de verdad:

- **La fase** mueve las **horas**: `phaseVolumeFactor`, `timeShareFor` y el plan
  de semanas del bloque por deporte
  (`lib/periodization/mapa-temporada/carga-prevista.ts:186-215`). En blanco se
  supone `fase_si_en_blanco = "base"` (`parametros.ts:131`).
- **La zona de foco** mueve el **TSS previsto** con `mezclaDeCasilla`
  (`casillas.ts:74-89`, llamada en `carga-prevista.ts:328`) y manda en el «＋»
  (regla `mapa_del_bloque`, `sugeridor-de-huecos.ts:32-42`,
  `casillasParaElSugeridor`, `:220`).
- **«Sin carga»** veta la calidad en el «＋» y pone todo en la zona de rodaje.

## 3.4 La técnica por mesociclo, hoy

**HOY.** `mesocycles.tecnica_natacion` (sin aplicar) = **QUÉ** se trabaja en
técnica (carencias + nota), misma forma que `athlete_groups.tecnica_natacion`.
La leen «Pide un entreno» (`lib/library/pedido/tecnica-queries.ts:81`) y Swim
Pro (`leerTecnicaDelTurno`, `lib/athletes/tecnica-natacion-queries.ts:124`).
DOCTRINA (18-oct, «muy importante»): la técnica va en el **calentamiento**,
nunca en el principal fuerte (`docs/PENDIENTES.md`; `lib/library/pedido/tecnica-en-el-calentamiento.ts`).

**PROPUESTA**: la técnica por mesociclo **se queda donde está**. No es lo mismo
que la mini semana: la técnica dice **qué** carencias; la mini semana dice
**qué día** hay nado y de qué tipo. No se fusionan (decisión 16 sobre si existe
un tipo «técnica»).

---

# §4 · El modelo de datos (PROPUESTA)

## 4.1 La sesión tipo

**PROPUESTA.** Tabla `mesocycle_week_sessions`, una fila por sesión tipo:

| Columna | Tipo | Qué es | Obligatorio |
|---|---|---|---|
| `id` | uuid | | sí |
| `mesocycle_id` | uuid → `mesocycles` `ON DELETE CASCADE` | El bloque | sí |
| `day_of_week` | smallint 1..7 | 1 = lunes, igual que todo el repo | sí |
| `orden` | smallint ≥ 0 | Orden dentro del día (nado antes que carrera). Mismo nombre y sentido que `group_plan_slots.orden` | sí, por defecto 0 |
| `discipline` | text | `natacion · ciclismo · carrera · gimnasio` (los códigos de `INTENT_DISCIPLINES`, NUCLEO §1.2) | sí |
| `tipo` | text CHECK | `suave · larga · series · tecnica · gym` (**lista a calibrar**, decisión 1) | sí |
| `zonas` | text | `'Z2'` o `'Z4,Z6'`, **el mismo formato que `focus_zone`** y las mismas funciones (`zonasDeFoco`, `zonaDeFocoAColumna`, `lib/periodization/mapa-temporada/zonas-de-foco.ts:36,62`). `null` en gimnasio | no |
| `caracter` | text CHECK `base · especifico` | Lo que su queja pedía: **por sesión**, no por casilla. `null` = lo de la fase del bloque | no |
| `duracion_s` | integer > 0 | Si la pone él, manda; si no, la pone el motor (§5.8) | no (decisión 4) |
| `nota` | text ≤ 200 | Texto libre corto, como el título de un hueco | no |
| `created_at` | timestamptz | | sí |

Restricciones:

- `UNIQUE (mesocycle_id, day_of_week, orden)`.
- `tipo = 'gym'` ⇔ `discipline = 'gimnasio'` (CHECK). El gimnasio no lleva zona
  (NUCLEO §4.4, regla 1) ni carácter: su fase de fuerza sigue en la casilla
  de gimnasio del mapa (`CasillaDeFuerza.fase`, `tipos.ts:73-76`).
- **Topes en código, no en SQL** (el criterio de `day-preferences.ts:57-62`):
  largas por disciplina ≤ `MAX_LONG_PINS_PER_DISCIPLINE`; sesiones por día y
  días de entreno → **avisos**, no bloqueos (decisiones 11 y 12).

**Por qué `tipo` y `zonas` van separados.** El tipo es la **función** (lo que
`BaseFunction` ya modela a medias, `session-objective.ts:23`); la zona es la
**intensidad**. «Suave largo nadando» = `natacion · larga · Z2`; «series bici
Z4» = `ciclismo · series · Z4`; «nadar Z6» = `natacion · series · Z6`. Así el
tipo no tiene que adivinarse de la zona (H12) ni la zona del tipo (H13).

**Cómo traduce cada tipo a lo que el catálogo ya entiende** (PROPUESTA, sin
vocabulario nuevo en el motor):

| `tipo` | `isLong` | `baseFunction` / objetivo | Zona por defecto si no pone |
|---|---|---|---|
| `suave` | no | Z1 → `recuperacion`, Z2 → `base_aerobica` (lo de hoy) | Z2 (a calibrar) |
| `larga` | **sí** | `salida_larga` — **en cualquier disciplina, natación incluida** | Z2 (a calibrar; hoy el motor prefiere Z1, `ORDEN_ZONA_SESION_LARGA`) |
| `tecnica` | no | `tecnica` (hoy nunca se produce) | Z1-Z2 |
| `series` | no | Objetivo de calidad por el **carácter** (§4.2) | sin defecto: series sin zona no se guarda |
| `gym` | — | Fuerza: dosis de `strengthStepForWeek` | — |

## 4.2 El carácter base / específico

**DOCTRINA (su queja, 19-oct)**: quiere poder decir que una zona es de base y
otra específica dentro del mismo bloque. **HOY** la casilla tiene una sola fase
(`phase_code`) para todas sus zonas (H10).

**PROPUESTA**: `caracter` es la **fase de esa sesión**, con el vocabulario que
ya existe (`base`, `especifico` de `TRAINING_PHASE_CODES`,
`lib/periodization/phase-map.ts:59-62`), y entra en el motor **por la misma
puerta que la fase**: `QUALITY_OBJECTIVE_BY_PHASE` (`session-objective.ts:83`)
con la fase de la sesión en vez de la del bloque. Sin tabla nueva y sin
heurística nueva: base → `desarrollo_progresion`, específico →
`desarrollo_generico` (los valores de hoy, que **siguen marcados
`[heurística]`** y los calibra él).

Qué **no** mueve el carácter (PROPUESTA, decisión 3): las **horas** del deporte.
Esas las sigue moviendo la fase de la casilla (§3.3), porque son la forma del
bloque entero, no de una sesión.

## 4.3 La mini semana NO sustituye a la técnica

Ver §3.4. `mesocycles.tecnica_natacion` se queda; el tipo `tecnica`
(decisión 16) solo dice **que** ese día hay una sesión de técnica; **qué**
técnica, lo sigue diciendo la técnica del mesociclo.

## 4.4 Relación con la semana tipo: la larga y la calidad se DERIVAN

**PROPUESTA.** Con mini semana, los «días de larga» y «días de calidad» dejan de
guardarse y **se derivan**, con una función pura (`pinesDeLaMiniSemana`, en
`lib/periodization/`, junto a `day-preferences.ts`):

- **día de larga** de una disciplina = un día con una sesión tipo `larga` de
  esa disciplina;
- **día de calidad** = un día con una sesión `series` de zona ≥
  `ZONA_MINIMA_DE_CALIDAD` (= 3, `lib/periodization/mapa-temporada/casilla-deducida.ts:45`,
  el umbral que ya usa el mapa).

Salida: los mismos `DayPreferenceItem` de hoy (`day-preferences.ts:175`). Así
**todo consumidor que ya lee pines sigue funcionando sin cambiar**, y los que
puedan leer más (sugeridor, «Poner la semana», scheduler) leen la mini semana
entera.

## 4.5 La herencia «usar la de la temporada»

**HOY**: lo de la pestaña Grupo es la base («Temporada»); un mesociclo sin la
suya hereda; el primer toque copia la base (`por-mesociclo.ts:1-30`).

**PROPUESTA** (decisiones 8 y 17):

- La base de la temporada **sigue siendo** `periodization_day_preferences`
  (solo días de larga y calidad). No se crea una «mini semana de temporada»:
  una semana entera de sesiones no tiene sentido para doce meses con fases
  distintas.
- Un bloque **sin** mini semana hereda los **pines** de la temporada, como hoy:
  ningún bloque viejo cambia.
- El **primer toque** en un bloque sin mini semana arranca de: **la del bloque
  anterior** si la tiene; si no, de los pines de la temporada traducidos
  (larga → `larga` Z2 sin duración; calidad → `series` sin zona, que pide zona
  antes de guardarse).
- **«Usar la de la temporada»** = borrar la mini semana del bloque y bajar
  `semana_tipo_propia` (el gesto de hoy, `por-mesociclo-queries.ts:331-345`).

## 4.6 Grupo y atleta

**HOY** la semana tipo por mesociclo es **solo del grupo**: la escritura
comprueba `periodizations.group_id` (`por-mesociclo-queries.ts:246-252`). El
atleta solo tiene la del plan, y en la reserva.

**PROPUESTA**: la tabla cuelga de `mesocycles`, y `fn_mesocycle_managed_by_coach`
ya cubre los dos dueños (comentario de la migración, `:38-42`). Por tanto:

| Caso | Qué mini semana rige |
|---|---|
| Plan de un **grupo** | La del bloque del plan del grupo |
| Atleta **en un grupo**, sin plan propio | La del grupo, a través de sus huecos (lo que «Aplicar» ya lleva). Su «＋» lee la del bloque del grupo (cierra el «Por hacer» de `docs/PENDIENTES.md`: «＋ del calendario del atleta: usar la semana tipo de su grupo por mesociclo») |
| Atleta con **plan propio** | La de su bloque |
| Excepción individual dentro del grupo | **No en la primera versión** (decisión 9). La excepción por atleta ya existe a nivel de hueco (`group_slot_overrides`) y basta |

El resolutor de «quién manda» sigue siendo UNO, `lib/grupos/quien-manda.ts`; no
se escribe otro.

## 4.7 Relación con la casilla del mapa: ¿quién deriva de quién?

**PROPUESTA** (decisión 7), partida en dos porque mueven cosas distintas:

| Campo de la casilla | Con mini semana en ese bloque y deporte | Por qué |
|---|---|---|
| **Fase** (`phase_code`) | **La sigue poniendo él en la casilla** | Mueve las horas del deporte (§3.3); es del bloque entero |
| **Zona(s) de foco** (`focus_zone`) | **Se DERIVA** de las sesiones `series` de ese deporte (la unión de sus zonas ≥ Z3) y se pinta en la casilla **sin edición**: tocar la zona abre la mini semana | UN sitio: si la zona viviera en los dos, se contradirían |
| **«Sin carga»** | Se deriva: sin sesiones `series` ⇒ sin carga | Ídem |
| **Nota** | Se queda en la casilla | No compite con nada |

Sin mini semana, la casilla funciona **exactamente como hoy**. Esto también
reaprovecha lo que el mapa ya sabe hacer: hoy una casilla en blanco enseña la
zona **deducida de lo puesto** (`casilla-deducida.ts`); la derivada de la mini
semana es el mismo dibujo con otro origen.

> El veredicto sobre la queja «una base y la otra específico»: **se resuelve en
> la mini semana, no en la casilla**, como decidió él. La casilla no gana una
> segunda fase.

---

# §5 · Cómo la consume cada motor (PROPUESTA)

## 5.1 Scheduler (`session-scheduler.ts`) y motor de catálogo (`assign-catalog-workouts.ts`)

Hoy en reserva (§1.3). Cuando un bloque tiene mini semana, en ese bloque:

1. **Cuántas sesiones**: `microcycle_zone_distribution` de cada semana del bloque
   **se deriva** de la mini semana (una sesión tipo = una sesión en su
   disciplina × zona). Con `is_manual_override` de la celda, manda la celda,
   como hoy. Así no hay dos Fotos (la objeción de §2).
2. **Qué día**: un pin **exacto** por sesión tipo — un `pinnedDays` nuevo con
   `kind: "exact"`, disciplina **y zona**, que se queda su día **sin** pasar por
   `claimedByPin` (H4) ni por `usedHardDays` (H5). `toPinnedDays`
   (`day-preferences.ts:141`) sigue para los bloques sin mini semana.
3. **Las guardas que NO se relajan**: días fuera de `availableDays`, días sin
   piscina (`allowedDays`), víspera blindada y transición suave
   (`session-scheduler.ts:498-519`). Un pin exacto que choque **cede con
   aviso**, como cualquier pin hoy. DOCTRINA del juez, innegociable.
4. **Las que pasan a aviso**: ≤1 dura/día entre disciplinas, ≤2 sesiones/día,
   fuerza junto a una dura (E1, E3, E4 de NUCLEO §2.E). **E8 ya dice que los
   pines del coach mandan sobre las heurísticas**; esto lo extiende. La regla de
   48 h del **mismo sistema** se respeta y avisa, igual que la fase 0b de hoy
   (`session-scheduler.ts:556-571`).
5. **Qué objetivo**: `deriveSessionObjective` recibe `tipo` y `caracter` en vez
   de inferirlos: `larga` → `salida_larga` en cualquier disciplina (H1, H3);
   `tecnica` → `baseFunction: "tecnica"` (H12); `series` → objetivo por el
   carácter (H9).
6. **La semana de descarga**: las mismas sesiones (decisión 6). Lo que cambia
   lo deciden los mecanismos de hoy: las horas por el factor de descarga
   (`lib/periodization/factor-de-descarga.ts`), el peldaño un paso atrás
   (`progresion-por-orden.ts`), la fuerza al primer peldaño (decisión del
   19-oct, cabecera de `lib/periodization/assign-strength-sessions.ts`).
   - **19-oct-2026 · varias zonas:** una sesión con varias zonas («Z4 + Z6») no cuenta como una sesión en la primera: la Foto la REPARTE entre las suyas a partes iguales (`repartoPorZona`, la misma regla que `mezclaDeLaMiniSemana`), redondeada por restos mayores a sesiones enteras; sigue siendo UNA sesión, un día, un pin exacto (en la zona de la celda que la Foto le dejó) y nunca se inventa un entreno (I5). Detalle en la cabecera de `lib/periodization/motor-de-la-mini-semana.ts`.

## 5.2 «Poner la semana» — el acto nuevo (el consumidor principal)

**PROPUESTA.** En la vista de una semana del mes (atleta y grupo), un botón
**«Poner la semana»** que, para cada sesión tipo del bloque de esa semana:

- busca el entreno **con la misma lógica que el «＋»** (§5.3): celda a su nivel
  por `resolveCatalogWorkout`, peldaño de su semana por `proyectarFila`. **Ni
  una regla nueva de elección**;
- lo escribe en ese día y en ese `orden`: en el grupo como hueco
  (`group_plan_slots`, que ya tiene `day_of_week`, `orden`, `discipline`,
  `zone`, `duracion_pedida_s`); en el atleta como `workout_assignments`;
- **no pisa nada**: un día que ya tiene una sesión de esa disciplina se salta
  y se dice en el resumen;
- **no toca semanas vividas** (`isWeekLived`/`isDateLived`,
  `lib/periodization/plan-temporal-state.ts`);
- enseña antes un **resumen** con lo que va a poner, como el de «Duplicar»
  (`previsualizarDuplicado`, `duplicar-semanas.ts`), y él puede cambiar el
  peldaño de cada uno en la misma tabla de peldaños
  (`components/periodization/tabla-de-peldanos.tsx`).
- Sin peldaño en su catálogo para esa coordenada: la sesión queda como hueco
  **sin entreno** con su título («Nado · larga · Z2»), nunca se genera solo
  (DOCTRINA: «nunca inventar», semana-base §3.3). Desde ahí, «Pide un entreno».

Después, lo de siempre: **«Duplicar y progresar»** al resto del bloque.

Alcance (decisión 15): una semana cada vez (recomendado), las dos siguientes
(horizonte), o el bloque entero de una vez.

## 5.3 El «＋» del día — sugeridor de huecos

**HOY** las reglas (0) `mapa_del_bloque` y (S) semana tipo
(`sugeridor-de-huecos.ts:30-60`), con puntos en `PARAMETROS_SUGERIDOR`
(`:143-163`).

**PROPUESTA.** Regla nueva **(M) `mini_semana`**, por encima de (0):

- Si el bloque tiene mini semana y ese día tiene sesiones tipo de esa
  disciplina, se sugieren **primero** esas: su zona, su tipo, su carácter, con
  la celda a su nivel y el peldaño de su semana (el camino de `celdaASuNivel`
  que ya usan (0) y (b)). Etiqueta corta: «mini semana».
- En ese bloque, (S) **no se evalúa** (sus pines saldrían derivados de la misma
  mini semana: contaría dos veces) y (0) se evalúa con la zona **derivada**
  (§4.7), que es la misma.
- Sin mini semana, todo como hoy.
- Parámetro: `puntosMiniSemana` **a calibrar** (por encima de
  `puntosMapaDelBloque = 120`).
- El atleta lee la del bloque de su plan o de su grupo (§4.6, H15).

## 5.4 Fuerza (`assign-strength-sessions.ts`)

- **Día**: si el bloque tiene sesiones `gym`, sus días **mandan** y
  `placeStrengthSessions` (`strength-volume.ts:485`) no se llama para esa
  semana (H7).
- **Cuántas**: la mini semana manda sobre `sesionesDeGymPorSemana`
  (`lib/periodization/doctrina-gimnasio.ts:219`, el techo por horas y fase),
  con aviso si lo supera (decisión 13).
- **Dosis**: no cambia — `strengthStepForWeek` y el formato de su corpus.

## 5.5 «Pide un entreno»

- Abierto desde un día con sesión tipo, el campo llega **escrito**:
  `textoInicial` («natación larga Z2 1 h 30» si hay duración) — el prop existe y
  no tiene llamante (H16). Él lo cambia o lo manda tal cual.
- La técnica: sin cambios, `leerTecnicaDelPedido` (§3.4). Con tipo `tecnica`,
  el pedido lleva su técnica como hoy (en el calentamiento).
- Fuerza: hoy no la reconoce (`docs/PENDIENTES.md`); la mini semana no lo
  arregla.

## 5.6 Swim Pro

- En un turno de grupo o atleta con fecha, el turno recibe la **sesión tipo de
  natación de ese día** (tipo, zona, carácter, duración) como contexto, igual
  que hoy recibe la técnica del mesociclo vigente (`leerTecnicaDelTurno`).
- Sin cambios en lo que ya decidió él: principal variado, técnica del
  repertorio, técnica en el calentamiento.

## 5.7 La Foto y el mapa

- **La Foto de solo lectura** cuenta lo **puesto** (`lib/periodization/foto-plan-puesto.ts`):
  **no cambia**. Lo que no está puesto no aparece; la mini semana no se pinta
  como si fueran entrenos (DOCTRINA de planificación flexible §3.3: a distancia,
  intención; de cerca, resultado).
- **El TSS previsto del mapa**: en un bloque con mini semana, la mezcla de zonas
  de ese deporte sale de sus sesiones —por duración si la tienen, a partes
  iguales entre las que no (**a calibrar**)— en vez de `mezclaDeCasilla`
  (H11). Sin mini semana, `mezclaDeCasilla` como hoy.

## 5.8 Las horas: qué pasa si no caben

**DOCTRINA (NUCLEO §4.4, regla 3)**: orden de cesión cuando no cabe todo:
compartir día → recortar gym → recortar horas → **la frecuencia la última**;
y *«hacer menos sesiones pero más largas es pésimo»*.

**PROPUESTA** (decisiones 4 y 5):

- **Las horas de la semana las sigue poniendo el mapa**: `horasDelBloque`
  (`lib/periodization/horas-del-bloque.ts:160`), las horas a mano
  (`microcycles.planned_hours_override`) y la descarga. La mini semana **no
  cambia las horas**; dice cómo se reparten.
- Sesiones **con** `duracion_s`: fijas. Sesiones **sin** ella: se reparten lo
  que queda de las horas de su deporte (`timeShareFor`), la larga primero con
  su duración de hoy (`resolveLongSessionDuration`).
- **Si lo fijo no cabe**, cede en este orden (adaptado del suyo):
  1. las **suaves sin duración** se acortan hasta un mínimo (**a calibrar**);
  2. el **gimnasio** baja al suelo de su fase (`minimoDeGymPorSemana`,
     `doctrina-gimnasio.ts:234`);
  3. las **suaves con duración** se recortan (**% a calibrar**);
  4. **nunca** se quita una sesión ni se recorta una `series` o una `larga`
     automáticamente: la semana sale con más horas que el mapa y la celda
     «Horas» lo enseña con su número (sin texto), para que él decida.
- **En descarga**: el factor de descarga se aplica sobre las duraciones; si
  alguna es suya, se aplica también (**a calibrar con él**, decisión 6).

## 5.9 Duplicar, clonar, plantillas, MCP

- **Duplicar y progresar**: sin cambios. Duplicar hacia un bloque con otra mini
  semana copia la semana origen tal cual (manda lo que él compuso); el resumen
  marca con un punto los días que no cuadran con la mini semana destino.
- **Clonar plan** (`clone-periodization.ts`): copia también las sesiones tipo
  de cada mesociclo (hoy copia los pines, `:464-490`). Si no, el clon pierde la
  mini semana en silencio: es la «pérdida silenciosa» que ese fichero ya
  documenta para la fuerza.
- **Plantillas**: en reserva; no se toca hasta que se usen.
- **MCP** (`lib/mcp/domain.ts`): una lectura de la mini semana del bloque, al
  final (§7).

---

# §6 · La pantalla (PROPUESTA)

## 6.1 Dónde

**HOY no existe «la ficha del mesociclo»** como pantalla: lo que hay es el
pop-up de la fila «Bloque» del mapa (`EditorDeBloque`, `editor-de-bloque.tsx`,
anclado a la celda) y, para el grupo, `SemanaTipoCard` con su
`SelectorDeMesociclo` (`components/grupos/selector-de-mesociclo.tsx`) en la
pestaña Grupo.

**PROPUESTA**: la mini semana se pinta **debajo de la tabla del mapa**, en el
mismo sitio y con el mismo gesto que hoy abre un MES debajo
(`tabla-del-mapa.tsx`, cabecera: «tocar el lunes de una semana → abre esa
semana debajo»): **tocar el nombre del bloque** abre su mini semana. Es la misma
pantalla para grupo y atleta (`fuente.ts`: los componentes no saben de quién es
el plan). Y en la pestaña Grupo, `SemanaTipoCard` deja la parte «por
mesociclo» (se retira, F1) y conserva la de «Temporada».

Un pop-up anclado es demasiado pequeño para siete días con dos o tres sesiones
cada uno; por eso es panel, no pop-up.

## 6.2 Boceto

iPad horizontal (1366 × 1024): siete columnas de ~180 px; vertical
(1024 × 1366): ~140 px. Sin leyendas, sin frases. Dianas de 44 px.

```
┌ Bloque 2 · 3 nov – 30 nov ─────────────────── [Bloque 1 ▸ copiar] [Temporada] ┐
│        L          M          X          J          V          S          D    │
│  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ │
│  │◯ Nado  │ │■ Bici  │ │◯ Carr. │ │■ Carr. │ │◯ Nado  │ │◯ Bici  │ │◯ Carr. │ │
│  │ Larga  │ │ Z4 Esp │ │  Z2    │ │ Z5 Base│ │  Téc.  │ │ Larga  │ │ Larga  │ │
│  │ Z2 1h30│ │  1h30  │ │        │ │        │ │        │ │ Z2 3h  │ │ Z2     │ │
│  ├────────┤ ├────────┤ ├────────┤ └────────┘ ├────────┤ └────────┘ └────────┘ │
│  │▲ Gym   │ │■ Nado  │ │◯ Nado  │    ＋      │▲ Gym   │    ＋         ＋      │
│  ├────────┤ │ Z6     │ │  Z2    │            └────────┘                       │
│  │◯ Carr. │ └────────┘ └────────┘               ＋                            │
│  │  Z1    │    ＋         ＋                                                    │
│  └────────┘                                                                    │
│    ＋                                                                          │
├───────────────────────────────────────────────────────────────────────────────┤
│  Nado 4 · 4h10    Bici 2 · 4h30    Carr. 4 · 3h40    Gym 2      Σ 12h20 / 12h │
└───────────────────────────────────────────────────────────────────────────────┘
```

- **Una sesión = una tarjeta** de 44 px de alto mínimo: disciplina, tipo o zona,
  carácter si lo tiene, duración si la tiene. El tipo se distingue **por color
  y por forma**, como ya hace `SemanaTipoCard` con larga (redonda) y calidad
  (cuadrada): `◯` suave/larga/técnica, `■` series, `▲` gym. El color nunca es el
  único indicador.
- **Tocar una tarjeta** → pop-up anclado (el de `EditorDeCasilla`, mismo
  aspecto) con filas de chips de 44 px: **disciplina** (4) · **tipo** (5) ·
  **zonas** Z1…Z8 (varias, el mismo `alternarZonaDeFoco`) · **Base / Esp** ·
  **duración** (− / campo / +, paso **a calibrar**) · **Quitar**. Elegir ya lo
  deja puesto; tocar lo elegido lo quita: el gesto del mapa.
- **＋** al pie de cada día: añade una sesión con la disciplina más frecuente de
  ese día (o natación) y abre su pop-up.
- **Arrastrar** una tarjeta a otro día u otro orden (el asa de 44 px del mapa).
- **Pie**: por disciplina, nº de sesiones y horas; a la derecha, lo puesto
  frente a las horas del bloque. Si se pasa, el número va en el color de aviso
  del mapa. **Ningún texto**.
- **Cabecera**: «Bloque 1 ▸ copiar» (solo si el anterior tiene mini semana) y
  «Temporada» (= «Usar la de la temporada», solo si este bloque tiene la suya).
- Bloque **sin** mini semana: la misma rejilla con los pines heredados en
  borde de puntos (el «propuesta» del mapa); el primer toque la hace suya
  (§4.5).
- Guardado: **cada gesto se guarda** (como la semana tipo hoy, optimista y con
  reversión), no con «Guardar cambios…» del borrador del mapa: no cambia
  bloques ni fechas. **A confirmar en pantalla** con él (decisión 18).

---

# §7 · Fases de implementación

Cada fase se entrega sola y deja la app funcionando. En cada una se retira lo
viejo **en el mismo paso**, con prueba (`git grep` a cero), nunca por fecha.

| Fase | Qué entrega | Qué se retira en el mismo paso |
|---|---|---|
| **F0 · La migración, antes de aplicarse** · ✅ HECHA 19-oct | `20261018190000` reescrita (§3.2): fuera `mesocycle_day_preferences`, dentro `mesocycle_week_sessions`. Tipos y lectura fail-soft (42P01/42703, el patrón de `por-mesociclo-queries.ts`). **Solo si la decisión 0 es sí** | La tabla en la migración; `TABLA`/lectura y escritura de semana tipo por mesociclo en `por-mesociclo-queries.ts`; `primerToqueDeLaSemanaTipo` (`por-mesociclo.ts:119`); el caso de la tabla en `por-mesociclo-migracion.test.ts`; la línea `:60` y la mención `:17-18` de `20261019120000` |
| **F1 · El modelo y el panel** · ✅ HECHA 19-oct | Lo puro (`lib/periodization/mini-semana.ts`: gestos, topes, `pinesDeLaMiniSemana`, herencia y copia del bloque anterior), su lectura y escritura (`-queries.ts`), acciones finas, y el panel bajo el mapa (§6) para grupo y atleta. `cargarSemanaTipoDelDia` pasa a leer los pines **derivados**: el «＋» sigue igual sin saberlo | La parte «por mesociclo» de `SemanaTipoCard` y su selector en esa tarjeta (la de «Temporada» se queda); la rama `mesocycleId` de `cargarSemanaTipoDelDia` que leía `mesocycle_day_preferences` (`sugeridor-de-huecos-datos.ts:119-125`) |
| **F2 · El «＋» y «Pide un entreno»** · ✅ HECHA 19-oct | Regla (M) del sugeridor; el atleta lee la del bloque de su plan o su grupo (H15); `textoInicial` desde el día (H16). **Hecho:** `cargarReglasDelDia` (sugeridor-de-huecos-datos.ts) da al «＋» las sesiones del día del bloque —con `puntosMiniSemana`—, y `pedido-del-dia.ts` abre «Pide un entreno» con su texto | La regla (S) **en los bloques con mini semana** (queda para los que no). El «Por hacer» del «＋» del atleta en `docs/PENDIENTES.md` |
| **F3 · «Poner la semana»** · ✅ HECHA 19-oct | El acto de §5.2 con su resumen, para grupo (huecos) y atleta (asignaciones). **Hecho:** `poner-la-semana.ts` (puro) + `-queries.ts` (resumen con huella, escribir, deshacer) y el diálogo del panel; las tres elecciones de entreno, compartidas con el «＋», en `celda-a-su-nivel.ts`; las horas, de `horas-de-poner-la-semana.ts` (§5.8) | Nada que retirar: es una entrada nueva sobre `proyectarFila` y `resolveCatalogWorkout`, sin regla de elección propia |
| **F4 · El mapa** · ✅ HECHA 19-oct | Zona de foco y «sin carga» **derivadas** en la casilla (§4.7) y mezcla del TSS previsto desde la mini semana (§5.7). **Hecho:** `mapa-temporada/mini-semana-del-mapa.ts`; `mapaDelBorrador` acepta `miniSemanas` y la pasan la pantalla, la forma del plan, la tabla del equipo y el plan del hueco (`leerMiniSemanasParaElMapa`, fail-soft) | La edición de zona de foco de `EditorDeCasilla` **en los bloques con mini semana** (el chip queda pintado, sin gesto); `mezclaDeCasilla` deja de llamarse para esos |
| **F5 · Fuerza y horas** · ✅ HECHA 19-oct | Días de gym de la mini semana; reparto de horas y orden de cesión de §5.8. **Hecho:** `assign-strength-sessions.ts` pone el gym en los días de la mini semana (los vetados por el atleta o una carrera se cuentan); `mini-semana-horas.ts` (`repartirLasHoras`) enganchado a «Poner la semana»; falta que la celda «Horas» del mapa lea `excesoS`/`holguraS` | `placeStrengthSessions` deja de llamarse en semanas con gym en la mini semana |
| **F6 · El motor en reserva** — ✅ HECHA 19-oct: pin exacto `ExactDayPin` (decisiones 10, 11, 12, 14; guardas innegociables intactas), objetivo por tipo y carácter, Foto derivada en `fillFotoGridCore` (los overrides mandan), duraciones con `repartirLasHoras` (`motor-de-la-mini-semana.ts`), clonar copia la mini semana, `allowSameDayCrossDisciplineHard` retirado; corregido además el bug de `assignDays` que intercambiaba larga y rodaje de misma disciplina y zona | Pines exactos en el scheduler, `deriveSessionObjective` con tipo y carácter, Foto derivada (§5.1). Clonar plan copia la mini semana | `allowSameDayCrossDisciplineHard` (declarada y sin uso, H5) se retira: la sustituye el pin exacto. Lo demás (H1, H3, H8, `QUALITY_OBJECTIVE_BY_PHASE`) **no se puede retirar** mientras haya bloques sin mini semana: se dice así, no se finge (decisión 17) |
| **F7 · MCP** · ✅ HECHA 19-oct | Lectura de la mini semana del bloque. **Hecho:** el estado del plan (`lib/mcp/plan.ts`) lleva `mini_semana` por bloque (propia o la de la temporada) | — |

Verificación de cada fase (norma del proyecto): tests puros colocados, test
contra Postgres en memoria para la migración (`bd-pglite.ts`), y **mirarlo en
pantalla** a 1366×1024 y 1024×1366, sin hover.

---

# §8 · DECISIONES PARA EL ENTRENADOR

Para la encuesta. En su vocabulario: **«bloque» = el bloque del mapa
(mesociclo)**. Cada una con la recomendación marcada **(rec.)**.

## 8.1 Lo innegociable (se pregunta solo para confirmarlo)

Lo que se propone que se cumpla **siempre**, haga él lo que haga en la mini
semana:

- **I1.** Lo que él pone (día, deporte, tipo, zona, carácter, duración) **manda**
  sobre cualquier regla automática. El sistema no lo mueve: como mucho, avisa.
- **I2.** Nunca se escribe en semanas ya vividas ni se pisa un entreno que él
  puso.
- **I3.** Siguen mandando, por encima de la mini semana: los días que el
  atleta no puede entrenar, los días sin piscina, la víspera de la carrera
  objetivo (solo activación) y los días de transición «baja volumen e
  intensidad».
- **I4.** El peldaño de cada semana y la dosis de fuerza los sigue decidiendo
  su orden de la biblioteca y su escalera de fuerza; la mini semana no los
  toca.
- **I5.** Nunca se inventa un entreno: si no hay ninguno suyo para esa sesión,
  queda el hueco con su título y él decide (o «Pide un entreno»).

## 8.2 Lo que es variación (sus decisiones)

**0. ¿Hacemos la mini semana y cambiamos ya la migración pendiente de la semana
tipo por bloque?**
- a) Sí: se cambia antes de aplicarla, y la «semana tipo por bloque» de días se
  sustituye por la mini semana **(rec.)**
- b) Se aplica la de días tal cual ahora y la mini semana llega después como
  otra cosa
- c) No hacemos la mini semana

**1. ¿Qué tipos de sesión hay?**
- a) Suave · Larga · Series · Técnica · Gym **(rec.)**
- b) Los de (a) más «Test»
- c) Los de (a) más «Test» y «Brick/transición»

**2. ¿Cuántas zonas lleva una sesión?**
- a) Una sola; si quieres dos zonas, son dos sesiones
- b) Una o varias («Z4 + Z6» en la misma sesión), con un solo carácter base /
  específico para la sesión **(rec.)**
- c) Una o varias, y cada zona con su propio carácter

**3. ¿Qué cambia que una sesión sea de base o específica?**
- a) El tipo de entreno que se busca en tu biblioteca (progresión en base,
  desarrollo en específico), nada más **(rec.)**
- b) Eso y además las horas del deporte en el bloque
- c) Solo es una etiqueta para ti

**4. ¿Quién pone la duración de cada sesión?**
- a) Tú, si quieres; la que dejes en blanco la pone el sistema con las horas del
  bloque **(rec.)**
- b) Siempre tú
- c) Siempre el sistema; la mini semana no lleva duraciones

**5. Si lo que pones no cabe en las horas del bloque, ¿qué cede primero?**
- a) Las horas del mapa mandan: se acortan primero las suaves sin duración,
  luego el gym baja a su mínimo, luego las suaves con duración; las series y
  las largas nunca se tocan ni se quita ninguna sesión — si aun así no cabe, la
  semana sale con más horas y lo ves en la celda «Horas» **(rec.)**
- b) La mini semana manda y sube las horas del bloque
- c) No se recorta nada; solo lo ves en el número

**6. En la semana de descarga, ¿qué pasa con la mini semana?**
- a) Las mismas sesiones; bajan las horas (tu % de descarga), el peldaño baja
  uno y la fuerza vuelve al primero, como ya hace hoy **(rec.)**
- b) Lo de (a) y además las series bajan a Z2
- c) Lo de (a) y además se quitan las series
- d) Una mini semana aparte para la descarga

**7. La casilla del deporte en el mapa, cuando el bloque tiene mini semana:**
- a) La fase la sigues poniendo en la casilla; la zona de foco sale sola de tus
  series de la mini semana (y para cambiarla, cambias la mini semana) **(rec.)**
- b) Todo sale de la mini semana, fase incluida
- c) Las dos se editan por separado

**8. Un bloque sin mini semana, la primera vez que la tocas, ¿de dónde arranca?**
- a) Copia la del bloque anterior; si no hay, tus días de larga y calidad de la
  temporada **(rec.)**
- b) Siempre de tus días de larga y calidad de la temporada
- c) En blanco

**9. Atleta dentro de un grupo:**
- a) Sigue la mini semana del grupo; lo que cambies a un atleta se cambia en
  sus entrenos, como hoy **(rec.)**
- b) Cada atleta puede tener su propia mini semana dentro del grupo

**10. Dos sesiones duras el mismo día de deportes distintos (bici Z4 + nado
Z6):**
- a) Se respeta sin avisar; solo se avisa si son del mismo deporte a menos de
  48 h **(rec.)**
- b) Se respeta y se avisa siempre
- c) No se permite

**11. ¿Cuántas sesiones puede haber en un día?**
- a) Las que pongas **(rec.)**
- b) Hasta 3
- c) Hasta 2, como hoy

**12. Días de descanso: hoy el sistema exige al menos 2 a la semana. Si tu mini
semana entrena 6 o 7 días:**
- a) Se respeta tal cual
- b) Se respeta y se marca el día de más en el pie (sin texto) **(rec.)**
- c) No se permite

**13. Días de gimnasio:**
- a) Los que pongas en la mini semana mandan, aunque superen lo que el sistema
  pondría por tus horas y la fase **(rec.)**
- b) El tope por horas y fase manda y quita los que sobren

**14. Dos largas del mismo deporte en la semana:**
- a) Son dos sesiones, cada una con su duración (o la que ponga el sistema)
  **(rec.)**
- b) La larga de siempre se parte en dos
- c) Solo una larga por deporte

**15. «Poner la semana» desde la mini semana:**
- a) Pone la semana que tú elijas y el resto lo llevas con «Duplicar y
  progresar» **(rec.)**
- b) Pone las dos semanas siguientes
- c) Pone el bloque entero con la progresión hecha

**16. La sesión de «Técnica» de natación:**
- a) Existe: es una sesión suave con más técnica (que sigue yendo en el
  calentamiento, como decidiste el 18-oct) **(rec.)**
- b) Existe y es una sesión entera de técnica
- c) No existe: la técnica va siempre en el calentamiento de cualquier nado

**17. ¿Tiene que haber mini semana en todos los bloques?**
- a) No: el bloque que no la tenga funciona como hoy **(rec.)**
- b) Sí: cada bloque nuevo nace con una (copiada del anterior)

**18. ¿Cómo se guarda?**
- a) Cada toque se guarda al momento, como la semana tipo de hoy **(rec.)**
- b) Con «Guardar cambios…», junto con el resto del mapa

---

## Apéndice · Lo que este documento no ha podido comprobar

- **Nada de BD viva**: ni filas de `periodization_day_preferences`, ni de
  `mesocycle_discipline_intent`, ni si el motor en reserva está encendido para
  algún plan. Antes de F0 hay que mirar que `20261018190000` sigue **sin
  aplicar** (`list_migrations`), porque toda la §3.2 depende de eso.
- **Nada en pantalla**: el boceto de §6 es texto; la decisión 18 y el tamaño de
  las tarjetas se cierran viéndolo en el iPad.
