# Plan — Propuesta automática de calentamiento por tipo de sesión

> [!IMPORTANT]
> **Repasado el 2026-08-24. Su Fase 2 no está pendiente: está ABANDONADA, y eso es una
> decisión, no un olvido.**
>
> Este plan proponía resolver el calentamiento con una tabla de asociaciones,
> `warmup_associations`. **Esa tabla no existe y no se va a crear**: el arco hermano
> ([`../entrenos-complejos/arco-calentamientos.md`](../../../specs/entrenos-complejos/arco-calentamientos.md),
> que se declara su contra-tesis) ganó la discusión y el problema se resolvió **por el motor**
> — `warmup-ramp.ts`, `warmup-picker.ts` y `warmup-doctrine.ts`, con `generateOnMiss` cableado.
> Si buscas `warmup_associations` y no la encuentras, no es que falte: es que se descartó.
>
> Caducó también «falta **poblar** los defaults por coordenada»: están sembrados en tres
> migraciones de agosto. Y la nota de que la propuesta es «herencia del bloque, sin criterio»
> — hoy hay propuesta con criterio en `app/(app)/library/warmup-proposal-actions.ts`.
>
> **Lo que no caduca**, y es lo que hay que conservar de aquí, son sus rituales medidos del
> histórico: `20'Z1 + 4x40" progresivos` en carrera, `50'Z1 + 4x1'Z5` en bici, y que **sus
> calentamientos ya llevan la activación dentro** — reconfirmado después por `5bb54a3`.

> SOLO DISEÑO. Autocontenido. Escrito sobre el código real de `entrenos-online`
> a 2026-07-23 (rama `main`).

## 0. Objetivo

Que al **asignar/generar** una sesión, el sistema **proponga el calentamiento
adecuado** según el tipo de main (disciplina + zona/objetivo + nivel), en vez de
que el coach lo elija siempre a mano. Los calentamientos salen del **histórico
real del entrenador** (2 años): sus calentamientos ya incluyen la **activación
(P2)** dentro, así que importarlos resuelve ese principio sin motor nuevo (ver
`docs/specs/importacion-historico-coach/metodologia-destilada.md` §P2, §P3).

---

## 1. Corrección de partida: el marcador de calentamiento YA existe

El brief decía que los calentamientos se guardan "sin marcador warmup explícito".
**El código lo contradice**:

- `workout_sessions.piece_kind` admite **7 valores**, no 3 — el CHECK dice
  `warmup` · `preparation` · `activation` · `main_block` · `cooldown` ·
  `transition` · `full_session`
  (`supabase/migrations/20260805154637_split_warmup_into_preparation_and_activation.sql:30-40`;
  `warmup` quedó marcado ahí como «legado: calentamiento sin partir»). Las
  sesiones normales tienen `piece_kind IS NULL`; las piezas modulares llevan el
  marcador. *(Corregido 2026-08-18: este documento es del 2026-07-23 y decía
  ∈ {`warmup`, `cooldown`, `NULL`}, de antes de partir el calentamiento en dos
  actos.)*
- Se **crea** en `app/(app)/library/new-piece-actions.ts` → `createPiece`
  (inserta `piece_kind`, un `session_segments`, y auto-etiqueta con `inferPieceTags`).
- Se **consulta** en `app/(app)/periodization/[id]/page.tsx:158-166` — hoy con
  `.in("piece_kind", ["warmup", "preparation", "activation"])` → `warmupOptions`
  (el `.eq(…, "warmup")` que decía aquí ya no existe; el `.eq` que queda es el
  de `cooldown`, `:166`) y en la ficha de bloque.
- Se **siembra** en `scripts/eval/seed-z4-swim-decomposed.ts`, que **descompone**
  cada sesión del coach en pieza `warmup` + main rico + pieza `cooldown`.

**Implicación**: NO hay que inventar marcador ni tabla "esto es un calentamiento".
El catálogo de calentamientos ya existe y es consultable por disciplina.

### 1.1 El bloque ya es media asociación

El catálogo se indexa por la **coordenada** con UNIQUE en `workout_blocks`:
`(discipline_id, zone_id, objective_id, level_id)` (`session-objective.ts`). Un
bloque tiene `default_warmup_session_id` / `default_cooldown_session_id`. Por
tanto **el `default_warmup_session_id` del bloque YA ES una asociación
coordenada→calentamiento**; el resolver lo lee y la UI lo pinta como "herencia
bloque". Lo que falta no es el modelo: es (a) **datos** (calentamientos sembrados
+ defaults por coordenada) y (b) una capa **gruesa** para reglas que no encajan
1:1 con un bloque (el ritual de carrera; el camino del generador de nado Z4+).

---

## 2. Mecanismos existentes que reutilizamos

| Pieza | Fichero:símbolo | Qué hace hoy |
|---|---|---|
| Catálogo de calentamientos | `workout_sessions.piece_kind='warmup'` | Piezas modulares reutilizables. |
| Default por bloque | `workout_blocks.default_warmup_session_id` | Un warmup por coordenada. `blocks/[blockId]/actions.ts:updateBlockWarmupCooldown` (L348). |
| Override por asignación | `workout_assignments.override_warmup_session_id` | Selección manual. `periodization/actions.ts:updateAssignment`. |
| Resolver de precedencia | `lib/library/warmup-cooldown-resolver.ts:resolveWarmupCooldown` | override > block_default > none. Choke point de render y export. |
| Selector UI | `assignment-warmup-cooldown-override.tsx` | Select @base-ui con sentinelas `__none__`/`inherit`. |
| Auto-asignación mains | `assign-catalog-workouts.ts:assignCatalogWorkouts` | Crea assignments con `workout_id`; no toca warmup. |
| Generador nado | `swim-generator.ts` (`include_warmup`) | Genera su calentamiento como segmento del `structure` si `include_warmup !== false`. |
| Hook nado on-miss | `swim-generate-hook.ts:makeSwimGenerateOnMissHook` | Coordenada→`SwimGenParams`→generador (nado Z4+). |
| Helper IA sesión | `sessions-helper.ts:createSessionFromMain` (L324) | Elige warmup de plantillas del sistema o `FALLBACK_WARMUP`. **Sí usa `piece_kind`** — selecciona por él (`lib/ai/sessions-helper.ts:173` `.eq("piece_kind", pieceKind)`, y `:353-357` toma `preparation` + `activation` + `cooldown`); lo que sigue ignorando es **el default de bloque**. *(Corregido 2026-08-18; decía «ignora `piece_kind`».)* |

> **Se da por hecho** (fix en curso): el override/default de calentamiento **por
> fin se aplica** en render y export.

### 2.1 Tres orígenes de calentamiento conviven hoy (fuente del riesgo)
1. **Pieza separada** por ID (`default`/`override` → `piece_kind='warmup'`).
2. **Embebido en el `structure` del main**: el generador de nado mete el warmup
   como hojas Z1 al principio (`workout-to-proposal.ts:inferRoleFromZone`). Si ese
   main se guarda bajo un bloque con default → **dos calentamientos** al renderizar.
3. **Plantilla del sistema / fallback de texto** (`createSessionFromMain`).

Reducir estos tres a **uno** es el núcleo (§5).

---

## 3. Modelo de asociación: dos capas, mínima huella

### Capa 0 — el default del bloque (ya existe; base de la DEMO)
La asociación coordenada→calentamiento **es** `default_warmup_session_id`. Sin
schema nuevo. La "propuesta" = la herencia del bloque que el picker ya muestra.
Falta **poblar** esos defaults por coordenada (§6).

### Capa 1 — tabla `warmup_associations` (FASE 2; reglas gruesas y generador)
Solo para lo que el default de bloque no cubre: el **ritual invariable de
carrera/bici** (aplica a todas las zonas → una fila `(carrera,*,*,*)` en vez de N
defaults) y el **camino del generador** de nado Z4+ (sesiones sin bloque).

```sql
create table public.warmup_associations (
  id                uuid primary key default gen_random_uuid(),
  warmup_session_id uuid not null references workout_sessions(id) on delete cascade,
  discipline_id     int  not null references disciplines(id),
  zone_id           int  null references zones(id),        -- null = cualquier zona
  objective_id      int  null references objectives(id),
  level_min         int  null,
  level_max         int  null,
  priority          int  not null default 0,
  owner_user_id     uuid null references auth.users(id),   -- null = global (semilla)
  created_at        timestamptz not null default now()
);
-- NULL != NULL en Postgres → COALESCE en el índice de idempotencia:
create unique index warmup_associations_coord_uniq on public.warmup_associations (
  discipline_id, coalesce(zone_id,0), coalesce(objective_id,0),
  coalesce(level_min,-1), coalesce(level_max,-1),
  coalesce(owner_user_id,'00000000-0000-0000-0000-000000000000'::uuid)
);
```
RLS: SELECT de globales + propias; escritura solo propias (patrón de piezas).
**Tabla y no columnas** porque un calentamiento sirve para muchas coordenadas
(N:M gruesa); meter la coordenada en la pieza forzaría duplicarla. **Lo mínimo que
la indexa**: `discipline_id` (obligatorio) + `zone_id` (nullable). Objetivo/nivel:
refinamiento opcional, fuera de la demo.

---

## 4. La regla de propuesta (determinista)

### 4.1 Resolución (FASE 2)
4º origen en el resolver, param opcional (no rompe firma):
```
override > block_default > association(match más específico) > none
```
La asociación va **por debajo** del default de bloque. `warmup_source` gana valor
`"association"` para el chip.

**Match determinista** dado `(disciplina, zona, objetivo, nivel)`: filtrar por
disciplina + (zona null o =) + (objetivo null o =) + (nivel en rango o cotas null);
puntuar especificidad (zona +4, objetivo +2, nivel +1); desempate `priority` desc →
`created_at` asc → `id` asc. **Nunca aleatorio.** Función pura testeable.

### 4.2 Dónde se engancha
- **DEMO (sin código de propuesta)**: la propuesta = herencia del bloque, ya
  pintada. El trabajo es **datos** (§6).
- **FASE 2**: resolver la asociación **en servidor** (`periodization/[id]/page.tsx`)
  y pasarla como prop al override component; chip "propuesta". **No se escribe** en
  `override_warmup_session_id`: el override sigue siendo "intención humana"; la
  propuesta es capa viva que el coach puede pisar.

> Regla de oro: la propuesta es **derivada** (resolución en render), no
> materializada. Determinista, reversible, el coach manda.

---

## 5. Convivencia con el generador de nado (lo más delicado)

**Regla: "un solo calentamiento — el del catálogo manda; el generado es fallback".**

1. **Decisión ANTES de generar** (no parchear después), en
   `swim-generate-hook.ts:makeSwimGenerateOnMissHook` (construcción de
   `SwimGenParams`, L119-127): si para esa coordenada **resuelve** un calentamiento,
   pasar `include_warmup: false` → el `structure` sale **solo main** y el del coach
   es el único. Si **no** resuelve ninguno → `include_warmup` por defecto: el
   generador conserva su warmup (comportamiento validado intacto; rama ya testeada
   en `swim-generator.test.ts:768`).
2. **Invariante de catálogo**: los mains guardados son **solo main** (el seed ya
   descompone; `swim-catalog-actions.ts:saveSwimBlockToCatalog` debe respetarlo
   — ese es el nombre real del export, `saveSwimSessionToCatalog` no existe).
3. **Guarda defensiva en render**: si la asignación resuelve pieza warmup **y** la
   primera hoja del `structure` es rol warmup → suprimir la del structure, pintar
   solo la pieza. Cinturón, no mecanismo.
4. **Sesión standalone del chat**: mantener `include_warmup` true (artefacto
   autocontenido; la regla aplica al camino de asignación/periodización).

### 5.1 `createSessionFromMain` (deuda)
Ignora `piece_kind`/default/asociaciones (cuarto origen inconsistente). Se deja para
fase 2: que consulte asociación/default antes de plantilla/fallback. Anotar, no
tocar esta semana.

---

## 6. Ingesta (sembrar los calentamientos del histórico)

Patrón: **reutilizar `scripts/eval/seed-z4-swim-decomposed.ts`** (descompone en
warmup + main + cooldown; DRY-RUN por defecto, `--apply` para escribir).

### 6.1 Qué entra
- **Nado técnico — 68 descripciones (grupo C del filtro)**: candidatas directas a
  pieza `piece_kind='warmup'` de natación (P3: en nado el calentamiento **es** el
  trabajo técnico del día).
- **Rituales de carrera/bici**: `20'Z1 + 4x40" progresivos` (carrera); `50'Z1 +
  4x1'Z5/2'` (bici). Con la activación (P2) dentro. Pocas piezas, alto valor.

### 6.2 Cómo
1. Insertar cada uno como `workout_sessions(piece_kind='warmup', discipline_id,
   owner_user_id)` + `session_segments`.
2. Etiquetado inicial con `lib/library/piece-detection.ts:inferPieceTags`
   (`aerobico_bajo`, `drill_tecnica`, `progresivo`). Conservador.
3. Asociación por coordenada — DEMO: fijar `default_warmup_session_id` por bloque
   (carrera/bici → ritual en todos sus bloques; nado Z1/Z2 → técnica; nado Z4+ →
   priming ascendente). FASE 2: filas en `warmup_associations`.

### 6.3 Dimensiones mínimas
Disciplina (obligatoria, intrínseca) + zona/banda (la única que cambia el
calentamiento hoy: priming Z4+ vs técnica Z1/Z2; nullable = ritual). Objetivo/nivel
fuera de la demo.

---

## 7. Fases (criterio: demo esta semana, bajo riesgo)

**Fase 0 (otro agente)**: el override/default se aplica en render y export.

**Fase 1 — DEMO. Cero schema nuevo.** "Calentamientos del coach sembrados +
etiquetados + heredables, ya con efecto":
1. Ingesta de los 68 de nado + rituales carrera/bici (reusar el seed; DRY-RUN →
   revisar → `--apply` con OK del coach).
2. Fijar `default_warmup_session_id` por coordenada (heurística §6.2).
3. Verificar que el picker muestra la herencia y que render+export la incluyen (Fase 0).
4. Convivencia nado: mains sembrados **solo main** (el seed ya descompone).
**Riesgo bajo. Sin migración.**

**Fase 2 — Propuesta automática (después)**: migración `warmup_associations` +
RLS; 4º origen en el resolver; resolución en servidor + chip "propuesta";
`include_warmup:false` en el hook cuando haya calentamiento resuelto; alinear
`createSessionFromMain`.

---

## 8. Riesgos

- **Duplicidad de calentamientos** (el mayor): tres orígenes (§2.1). Mitigación:
  regla §5 (catálogo manda; `include_warmup:false` al adjuntar) + invariante "mains
  solo main" + guarda de render. Para la demo basta con que los mains sembrados no
  lleven warmup embebido.
- **No romper el nado validado**: la rama `include_warmup:false` ya existe y está
  testeada; el caso "sin asociación" conserva el comportamiento actual. No se toca
  el prompt del generador.
- **RSC**: resolver la asociación en el servidor (`page.tsx`), bajar como prop. No
  consultar `warmup_associations` desde el cliente.
- **@base-ui Select `__none__`**: la propuesta NO es una opción nueva del Select, es
  estado de visualización (chip). En fase 2, extender el value `"inherit"` para
  representar también la asociación sin colisionar con los sentinelas.
- **NULL en UNIQUE**: mitigado con índice por `COALESCE(...)` (§3).
- **Choke point del resolver**: lo consumen render y export; añadir el 4º origen en
  la función pura propaga a todos — verificar que cada llamador pasa el argumento
  nuevo (o queda `undefined` → comportamiento actual).

## 9. Ficheros críticos
`warmup-cooldown-resolver.ts` · `assignment-warmup-cooldown-override.tsx` ·
`periodization/[id]/page.tsx` · `swim-generate-hook.ts` ·
`seed-z4-swim-decomposed.ts` · (Fase 2) `migrations/…_warmup_associations.sql`.
