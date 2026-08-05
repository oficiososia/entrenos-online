# Swim Pro — autoría de natación POR PARTES

> Estado: **F1 CONSTRUIDA** (2026-08-05). Diseño aprobado por el coach el 2026-08-05 con
> sus **tres decisiones ya cerradas** (ver §7). Arco padre: `entrenos-complejos` (Eje A),
> `autoria-directa-entrenador`. Referencia de producto: **MySwimPro** (una sesión son
> secciones —warmup / drill / main / cooldown— y cada una se edita por separado).
>
> **Hermano:** [`swim-pro-tecnica.md`](./swim-pro-tecnica.md) — el generador de BLOQUES DE
> TÉCNICA por carencia (`generate_swim_technique_block`), encargo del coach del mismo día:
> "que nos ayude a hacer planes de natación de más calidad, con más técnicas y demás".
>
> **Qué hay construido y qué no** (2026-08-05):
>
> | Pieza | Estado |
> |---|---|
> | `edit_swim_part` sobre la propuesta VIVA (F1) | ✅ `lib/ai/swim/edit-part.ts` |
> | Invariantes I1-I5 verificados en código | ✅ `lib/ai/swim/part-invariants.ts` |
> | `generate_swim_technique_block` | ✅ `lib/ai/swim/technique-block.ts` |
> | Migración de rol/reutilizables | ✍️ **escrita, NO aplicada** — `supabase/migrations/20260805210000_swim_role_survives_save.sql` |
> | `compose_swim_session` | ⏳ **siguiente lote** |
> | Persistencia de partes + `edit_swim_part` sobre `session_id` guardada | ⏳ **siguiente lote** (necesita la migración aplicada) |
> | `swap_from_library` | ⏳ siguiente lote |
> | UI (acciones por segmento, diff, `/sessions/[id]`) | ⏳ siguiente lote |

## 1. Qué es el Swim Pro

> "tenemos que plantear la parte de Swim Pro, que es el encargado de hacer **LAS PARTES**
> de los entrenos de natación; eso es lo que nos falta ahora mismo"

**Swim Pro = el agente de natación como autor de CADA PARTE de una sesión**, no de la sesión
entera de golpe. Hoy tenemos los dos extremos y nos falta el medio:

| Nivel | Hoy | Quién lo hace |
|---|---|---|
| Sesión ENTERA | ✅ | `generate_swim_session`, `transform_swim_workout`, `vary_swim_session` |
| **Parte DENTRO de una sesión** | ❌ **hueco** | — |
| Pieza SUELTA (sin sesión) | ✅ | `generate_swim_block`, `vary_swim_block`, `propose_swim_warmups` |

La pieza suelta existe, pero nace **huérfana**: `generateSwimBlock` no sabe qué hay antes ni
después. Y la sesión entera se regenera **completa**: pedir otro main hoy significa tirar la
sesión y rezar para que el calentamiento que te gustaba vuelva a salir. El hueco tiene nombre:
**operar sobre UNA parte de una sesión existente dejando el resto intacto — verbatim, no
"parecido"**.

## 2. Inventario: qué cubre cada parte y qué falta de verdad

### Ya existe y se reutiliza tal cual

- **Mains deterministas** — `lib/ai/swim/main-patterns.ts`: `buildStraightSet`,
  `buildProgressiveSet`, `buildBrokenSet`, `buildCompoundSet`, `buildPyramid`,
  `familyForLevel`, `mainPatternForLevel`, `mainVolumeForLevel`. Un main se **construye**, no
  se improvisa.
- **Calentamientos / vueltas a la calma** — `lib/ai/swim/warmup-proposals.ts`: 2-3 propuestas
  variadas (`WARMUP_VARIANT_BRIEFS`), **regla de metros** (`extractMetersFromText` →
  `missingMetersQuestion`: si no los dice, se PREGUNTA), coherencia con el main
  (`warmupCoherenceBrief`, priming obligatorio si Z4+), guardado + asociación
  (`saveSwimWarmupsToLibrary` → `default_warmup_session_id`).
- **Modificar preservando contrato** — `lib/ai/swim/transform-workout.ts` +
  `transform-invariants.ts`: verificación en código, reintento con la violación concreta.
- **Guardas de calidad por pieza** — `assembleSwimStructure` (parseo duro, `repairNotation`,
  `repairBrokenGroupNotation`, redondeo a piscina, anti-degenerado), `capContinuousUmbral`,
  `enforceSingleSeriesPerBlock`, `equipmentNotAvailable`, `runExpertChecks`.
- **Modelo compositivo** — `workout_sessions` + `session_segments` (`position`,
  `segment_kind`, `workout_id` | `custom_description`), `effectiveSegments` (sustitución de
  warmup/cooldown), `saveSwimSessionToLibrary`.
- **Pintado por partes** — `components/chat/swim-session-card.tsx` (`ROLE_LABEL` + `roleIcon`
  por segmento), `SessionBlocksSummary`, `SessionBuilder` (añadir/quitar/reordenar/cambiar
  tipo, y **asignar un workout del catálogo a un segmento** — ya es "ensamblar de biblioteca",
  pero solo a mano).

### Lo que falta de verdad (los cinco huecos)

1. **Ninguna operación con ámbito de PARTE.** Todo es sesión-entera o pieza-huérfana. Falta el
   *splicer*: sustituir el tramo de un rol dejando los demás **byte a byte**. La técnica ya
   está probada — `assembleSwimVariation` inserta `baseMain.steps` verbatim sin re-parsear —,
   pero solo sabe hacerlo con el main.
2. **Sin contexto de sesión al generar una parte.** `SwimBlockParams` no tiene "qué hay
   alrededor". El único brief de coherencia que existe (`warmupCoherenceBrief`) es de
   warmup/cooldown; para `drill`/`preset`/`pull`/`kick` no hay equivalente.
3. **El rol se PIERDE al guardar.** `SEGMENT_KIND_BY_SWIM_ROLE` aplana 7 roles a 3:
   `drill`/`preset`/**`kick`** → `warmup`, `pull` → `main`. Tras un round-trip no sabes
   distinguir la técnica del calentamiento: **editar por partes es imposible sobre lo guardado**.
4. **La estructura se PIERDE al guardar.** `session_segments` no tiene jsonb: solo
   `custom_description` (texto) + `notes` ("crol · brazada · palas"). `stroke`/`mode`/
   `equipment` sobreviven como prosa, no como datos.
5. **Sin invariantes por parte** ni sitio donde editarla: `app/(app)/sessions/` solo tiene
   `new/` — **no existe pantalla de detalle/edición de una sesión guardada**.

## 3. Flujos del coach

| Lo que dice | Qué pasa |
|---|---|
| *"cámbiame solo la serie principal"* | `edit_swim_part(main, regenerate)`. Se reconstruye con `mainPatternForLevel` a los **mismos metros y misma zona** que el main que sale. Warmup/drill/cooldown salen verbatim. Si el patrón cambia de familia, se dice cuál era y cuál es. |
| *"este main con otro calentamiento"* | `edit_swim_part(warmup, regenerate)` → delega en `proposeSwimWarmups` con el main como contexto. Hereda la **regla de metros**: sin metros, PREGUNTA (a menos que ya haya un calentamiento y se tomen sus metros como referencia). Devuelve 2-3 variantes; el coach elige. |
| *"monta una sesión con este main de la biblioteca"* | `compose_swim_session([{main, workout_id}, {warmup, generate}, …])`: el main entra **por referencia** (`session_segments.workout_id`, sin re-parsear) y el resto se genera **alrededor de él** — que es exactamente `assembleSwimVariation` con el origen del main cambiado. |
| *"regenera la técnica pero deja lo demás"* | `edit_swim_part(drill, regenerate)`. "Deja lo demás" **no es una promesa del prompt: es el invariante I1**, verificado en código. |
| *(colateral)* *"el main ahora es Z4"* | El calentamiento sin priming y el cooldown corto quedan **OBSOLETOS**. No se reescriben a la espalda (rompería I1): se marcan como *partes afectadas* y se ofrece regenerarlas. |

## 4. Contrato

### Tools (2 nuevas; ninguna sustituye a las que hay)

```
edit_swim_part(
  session_ref,                 // session_id guardada | la propuesta viva de la card
  part,                        // {role} | {position} — "la serie principal", "la técnica"
  action,                      // regenerate | transform | swap_from_library | remove
  instruction?, meters_m?, keep_zone?
) → { sesión completa nueva, part_before, part_after, invariants[], stale_parts[], warnings[] }

compose_swim_session(parts[])  // cada parte: {role, source: generate|library_ref|inline, …}
```

`transform` reutiliza `transformSwimWorkout` **con el ámbito reducido a un segmento** (mismo
motor de invariantes + reintento). `swap_from_library` acepta un `workouts.id` o una plantilla
de calentamiento. `propose_swim_warmups` **se queda como está** y pasa a ser el back-end de
`edit_swim_part(warmup|cooldown, regenerate)`.

### Invariantes por parte (verificados en código, nunca prometidos por prompt)

- **I1 · Verbatim del resto.** Las partes no seleccionadas salen con sus `steps` idénticos.
  Es *el* invariante que separa "por partes" de "regenera y cruza los dedos". Implementación:
  splicing sobre el array de `steps`, como ya hace `assembleSwimVariation`.
- **I2 · Metros de la parte.** La parte nueva conserva los metros de la vieja ±
  `metersToleranceM` (reutilizada), salvo que el coach pida otra cosa. Parte NUEVA sin metros
  → **se pregunta** (`missingMetersQuestion` generalizada a cualquier rol). **Los metros no se
  inventan** — la regla del coach, ahora de todas las partes, no solo del calentamiento.
- **I3 · Volumen de sesión.** Total = suma de partes. Si el cambio saca la sesión de
  `sessionVolumeRangeForLevel`, se **avisa**; NO se reescala. `enforceVolumeRange` tocaría
  otras partes y violaría I1 — la tensión se resuelve a favor de I1 y en voz alta.
- **I4 · Coherencia de zonas entre partes.** El calentamiento **prima** hacia la zona del main
  si es Z4+ (`warmupCoherenceBrief`); el cooldown **escala** al pico
  (`cooldownRequirementForZone`); el drill no pasa de Z2; el preset puentea. Si cambia la zona
  del main, las partes que dependían de ella se devuelven en `stale_parts` — se **reportan**,
  no se corrigen por la espalda.
- **I5 · Guardas heredadas**, aplicadas a la parte nueva y solo a ella: parseo duro,
  `capContinuousUmbral`, `enforceSingleSeriesPerBlock`, `equipmentNotAvailable`,
  `runExpertChecks` (un P0 dispara reintento con el error concreto).

### Cómo se guarda

- **Sesión = N `session_segments`** ordenados por `position`. Sin cambio de modelo.
- **Fidelidad de rol (hueco 3):** el rol de natación tiene que sobrevivir al guardado. La forma
  la decide el coach (→ decisión 1); sin ella, editar por partes lo ya guardado no funciona.
- **Fidelidad de estructura (hueco 4):** una parte que el coach quiere **reutilizar** se
  promueve a fila de `workouts` (que sí tiene `structure` jsonb) vía `saveSwimBlockToCatalog`
  y el segmento la referencia con `workout_id` — el modelo ya está hecho para esto, y de
  regalo la parte queda reutilizable. Una parte de un solo uso se queda inline en
  `custom_description`.

## 5. UI mínima (sin rediseñar nada)

`SwimSessionCard` ya pinta por rol con icono; `SessionBuilder` ya monta N segmentos. Lo mínimo:

1. **Fila de acciones por segmento**, al estilo MySwimPro: `↻ Regenerar` · `✎ Cambiar` ·
   `⇄ De la biblioteca` · `✕ Quitar`, sobre la tarjeta de segmento que **ya existe** en
   `SwimSessionCard` y en el builder.
2. **Diff de una parte**: al volver, esa parte se resalta y muestra *antes → después* con sus
   metros; el resto se pinta atenuado con un sello de "intacto" (I1, visible).
3. **Aviso de partes afectadas**: cinta discreta sobre las partes en `stale_parts` con un
   "regenerar esta también" (I4).
4. **Pantalla de detalle de sesión** (`/sessions/[id]`): hoy **no existe** y es el sitio natural
   de todo esto. Coste mínimo real: `SessionBuilder` en modo edición (aceptar
   `initialSegments` + `sessionId`), no un componente nuevo.

## 6. Orden de implementación

### F1 — Editar UNA parte (el hueco, en su versión más pequeña) — ✅ **HECHA (2026-08-05)**
Sobre la **propuesta viva de la card** (aún sin tocar persistencia). `edit_swim_part` con
`regenerate` + `transform` + `remove`.
- *Reutiliza:* `proposeSwimWarmups` (warmup/cooldown), `mainPatternForLevel` (main,
  determinista), `generateSwimBlock` (preset/pull/kick), `transformSwimWorkout` con el ámbito
  reducido a un segmento, y `assembleSwimStructure` **parte a parte** (que es como hereda I5
  entera sin reimplementar ni una guarda).
- *Nuevo:* `sliceSegments` (rebanar la sesión en partes con SUS pasos), `selectPart` (que **no**
  resuelve un rol ambiguo a ciegas: devuelve las candidatas y se pregunta), splicer genérico,
  y `checkVerbatim`/`checkPartMeters`/`checkSessionVolume`/`detectStaleParts`.
- *Añadido sobre el diseño:* `drill` → `regenerate` delega en
  **`generateSwimTechniqueBlock`** ([`swim-pro-tecnica.md`](./swim-pro-tecnica.md)), así que
  *"regenera la técnica: se le cae el codo"* ya funciona de punta a punta.
- *Pendiente de F1:* la UI (acciones por segmento y diff). El motor y las tools están.

### F2 — Que sobreviva al guardado — ⏳ **SIGUIENTE LOTE**
Fidelidad de rol y de estructura (huecos 3 y 4) + `swap_from_library` + `compose_swim_session`.
- *Reutiliza:* `saveSwimSessionToLibrary`, `saveSwimBlockToCatalog`, `session_segments`,
  `effectiveSegments`.
- *Nuevo:* la decisión 1 aplicada, promoción parte→`workouts`, y `edit_swim_part` operando
  sobre una `session_id` guardada (no solo sobre la propuesta viva).

### F3 — La pantalla y el juez
`/sessions/[id]` con `SessionBuilder` en modo edición, diff por parte, aviso de `stale_parts`,
y el eje de **coherencia entre partes** en `expert-review` (hoy juzga la sesión como un todo;
no sabe decir "este calentamiento no prepara este main").

---

## 7. Decisiones del coach — **CERRADAS (2026-08-05)**

Las tres estaban abiertas en el diseño. El coach las respondió y están **cableadas en código**,
cada una con su test.

### 7.1 · Cómo sobrevive el rol de natación al guardado → **(c) + (a)**

> **Las partes marcadas como REUTILIZABLES se guardan como ENTRENOS DE PLENO DERECHO**
> —buscables y reutilizables en otras sesiones—, **y una columna de rol para el resto.**

Es la mezcla que se recomendaba, confirmada. Se traduce en dos columnas:

| Qué | Dónde | Para qué |
|---|---|---|
| `workout_blocks.swim_role` | catálogo | una parte promovida declara QUÉ parte es → se puede buscar "calentamientos de 600 m" y reutilizarla |
| `session_segments.swim_role` | sesión | el rol fino de las partes de un solo uso, que se quedan inline |

`segment_kind` **no se toca**: sigue siendo la vista genérica que consumen `effectiveSegments` y
las demás disciplinas. Meterle siete valores habría roto a todo el que hoy hace
`segment_kind = 'warmup'`.

**Migración escrita y NO aplicada**:
`supabase/migrations/20260805210000_swim_role_survives_save.sql`. Deliberadamente **sin
backfill**: un `segment_kind='warmup'` viejo puede ser warmup, drill, preset o kick —el aplanado
es justo lo que perdió esa información—, así que rellenarlo sería fabricar certeza en 3 de cada
4 filas. `NULL` significa "no consta", y eso sí es un dato honesto.

### 7.2 · Al cambiar el main, qué pasa con el calentamiento → **(a) + (c): avisar y proponer al lado**

> **AVISAR y proponer el arreglo AL LADO. Nunca cascada: no se pisa trabajo ya aprobado por él.**

`detectStaleParts` (`part-invariants.ts`) devuelve las partes descolgadas con su *reason* y su
*suggestion*, y `staleWarning` las convierte en un aviso que dice explícitamente **"No la he
tocado — tu trabajo no se pisa"**. Una parte obsoleta **no** invalida la edición
(`achieved` sigue siendo `true`): es información, no un fallo.

Hoy dispara con dos reglas: calentamiento sin puente hacia un main que ha pasado a Z4+, y vuelta
a la calma por debajo del piso que pide la nueva zona pico.

### 7.3 · Volumen fuera del rango del nivel → **(b): manda su palabra**

> **Se hace lo que pide, se AVISA de que se sale del rango del nivel, y no se reescala nada.**

`checkSessionVolume` devuelve `ok: true` **a propósito** —es un aviso, no una violación— más un
warning que dice en voz alta que no se ha reescalado y por qué: *"tocar otras partes rompería el
«deja lo demás»"*. La tensión I1-vs-volumen queda resuelta a favor de I1, una vez y explícitamente.

### 7.4 · Lo que la construcción añadió a las tres decisiones

Un cuarto caso que **no** estaba en el diseño y salió en la sonda en vivo: cuando el main lo
reconstruye el builder DETERMINISTA (`mainPatternForLevel`), sus metros quedan **cuantizados** por
la forma del patrón (un "roto" de `5x(100+50)` suma 750, no 800). Marcar eso como I2 incumplido
hacía que *"cámbiame la serie principal"* saliera `achieved:false` **siempre**, y reintentar no
servía de nada: el builder es determinista y devolvería lo mismo.

Se resuelve con la misma doctrina que las otras tres: **se avisa y decide él**
(`NewPart.metersAreQuantized` → `AVISO DE METROS`). Un invariante solo debe bloquear si hay a
quién reintentar.
