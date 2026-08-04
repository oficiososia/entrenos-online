# Swim Pro — autoría de natación POR PARTES

> Estado: **DISEÑO** (2026-08-04). Sin código. Arco padre: `entrenos-complejos` (Eje A),
> `autoria-directa-entrenador`. Referencia de producto: **MySwimPro** (una sesión son
> secciones —warmup / drill / main / cooldown— y cada una se edita por separado).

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

### F1 — Editar UNA parte (el hueco, en su versión más pequeña)
Sobre la **propuesta viva de la card** (aún sin tocar persistencia). `edit_swim_part` con
`regenerate` + `transform`.
- *Reutiliza:* `generateSwimBlock`, `generateSwimBlockVariation`, `proposeSwimWarmups`,
  `mainPatternForLevel`, todas las guardas, el splicing verbatim de `assembleSwimVariation`.
- *Nuevo:* selector de parte, splicer genérico por rol, chequeo I1/I2/I3, `partCoherenceBrief`
  (generalización de `warmupCoherenceBrief` a los 7 roles), acciones por segmento en la card.

### F2 — Que sobreviva al guardado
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

## Decisiones abiertas para el coach

1. **¿Cómo sobrevive el rol de natación al guardado?** Hoy `drill`/`preset`/`kick` se aplanan a
   `warmup` y `pull` a `main` — y sin rol no hay edición por partes de lo guardado. Opciones:
   (a) columna nueva `session_segments.swim_role` (limpio, migración); (b) prefijo legible en
   `notes` (cero migración, frágil); (c) que cada parte sea una fila de `workouts` referenciada
   por `workout_id`, con el rol viviendo ahí (más escritura, pero **hace la parte reutilizable**
   y arregla también la estructura perdida). Mi recomendación: **(c) para las partes que el
   coach marca como reutilizables, (a) para el resto**.

2. **Al cambiar el main, ¿qué pasa con el calentamiento?** Tres posturas: (a) **avisar** y que
   el coach decida —respeta I1, pero deja sesiones incoherentes si no mira—; (b) **regenerar en
   cascada** las partes dependientes —coherente, pero pisa trabajo que el coach había aprobado—;
   (c) **proponer** la parte afectada al lado, sin aplicarla. El diseño de arriba asume (a)+(c);
   confírmalo o cámbialo, porque define el carácter del Swim Pro.

3. **Si al cambiar una parte la sesión se sale del rango de volumen del nivel, ¿qué manda?**
   (a) el **volumen** —reescalar otras partes, rompiendo el "deja lo demás"—; (b) el
   **verbatim** —dejarlo fuera de rango con aviso—. Arriba mando (b) por I1. Es la misma tensión
   que ya vive entre el piso absoluto de calentamiento y el techo del 25%, y prefiero
   resolverla explícitamente una vez que arrastrarla.
