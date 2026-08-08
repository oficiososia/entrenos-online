# Fase 2 — Materializar la propuesta de `composeMesocycle` (portar desde `track/fase2-materializar`)

> Diseño. Nada codificado en `main` todavía — **el coach aprueba esta spec antes de implementar**.
> Origen: rama `track/fase2-materializar`, commit `10e5350`
> (*"feat(periodizacion): F2 materializar propuesta de compose_mesocycle"*).
> Esa rama añade 2 ficheros que `main` NO tiene. Portarlos **no es un cherry-pick**:
> la rama y `main` divergieron en `lib/periodization/compose-mesocycle.ts` (el
> contrato de la propuesta cambió de forma), así que el port exige una capa de
> adaptación de tipos que es el grueso de esta spec.

---

## 0. Veredicto en tres frases

1. **El hueco es real y quirúrgico**: en `main`, `composeMesocycle` PROPONE una rejilla de
   mesociclo pero **nada la persiste**; el tool `composeMesocycleTool` (`lib/ai/tools.ts:4030`)
   lo dice explícitamente en sus `caveats` (*"El cableado aceptar→materializar … es del
   siguiente incremento"*). Este incremento es ese cableado.
2. **La rama trae el materializador entero y verificado**, pero fue escrito contra un
   `compose-mesocycle.ts` que **divergió** del de `main`: la rama devuelve
   `ComposeMesocycleResult` (con `periodization_id`, `phase_code`, `start_date`,
   `proposed[].week_start/targets`); `main` devuelve `MesocycleComposition` (con
   `microcycles[].weekIndex/type/loadFactor/zoneTargets` y **sin** fechas ni
   `periodization_id`). Los campos que el materializador consume **no existen** en el tipo
   de `main` → hay que construir un adaptador, no re-mapear campo a campo.
3. **Hay UNA decisión de arquitectura para el coach** (§5): esta vía siembra
   `microcycle_zone_targets` con `is_manual_override`, mientras que la vía existente
   `macro_materialize` siembra `microcycle_plan_volume` (horas). Son ejes distintos y
   **complementarios**, pero conviven sin dueño claro del `order_index` y del ciclo de vida
   del mesociclo. La recomendación es **dejarlas coexistir** con una regla explícita de reparto.

---

## 1. Problema / hueco

### 1.1 Qué falta

`composeMesocycle` (`lib/periodization/compose-mesocycle.ts`, `main`) es **puro y sin BD**:
dado un brief `{weeks, mode, distanceBand, discipline}` devuelve un `Mesocyclecomposition`
con la ondulación de carga y las zonas por semana. El tool `composeMesocycleTool`
(`lib/ai/tools.ts:4030-4136`) lo envuelve en una propuesta **Modo-B** (`kind: "compose_mesocycle"`)
que el chat muestra al coach — **pero no hay ningún camino de aceptación que la escriba en BD**.

- `app/(app)/periodization/[id]/ai-proposal-actions.ts:acceptAiProposal` sólo entiende
  `mode ∈ {macro, meso, micro}` (leídos de `input_snapshot.mode`). El `kind`
  `compose_mesocycle` **no está contemplado** — cae al *fallback* que sólo marca la fila
  `accepted` sin materializar nada.
- No existe ninguna otra action que reciba la propuesta de `composeMesocycle` y cree el
  mesociclo + microciclos + targets de zona.

Resultado: el tool produce una propuesta bonita que **muere en el chat**. Aceptar no hace nada.

### 1.2 Por qué la vía `macro_materialize` NO lo cubre

La periodización YA tiene un camino de materialización — pero es de otro eje y **destructivo**:

| | `macro_materialize` (existe) | `materializeComposedMesocycle` (a portar) |
|---|---|---|
| Qué crea | TODOS los mesociclos de la periodización, desde una fila `ai_plan_proposals` guardada | UN mesociclo nuevo, añadido al final |
| Efecto colateral | **BORRA** todos los mesociclos previos (y por CASCADE: microciclos, Foto, objetivos de bloque) — ver el "fail-closed" en `ai-proposal-actions.ts:90-152` | No borra nada; `INSERT` directo |
| Qué siembra | `microcycle_plan_volume` (**horas** por disciplina) vía `seedPlanVolumeCore` | `microcycle_zone_targets` (**% de zona**) con `is_manual_override=true` |
| Zone-targets | esqueleto genérico (lo que ponga la RPC / metodología) | los `targets` propuestos por el coach, marcados como override manual |

Reusar `orchestrate_macro_materialize` para "añadir un mesociclo" **borraría los mesociclos
hermanos** de la periodización. Es la herramienta correcta para *reemplazar el macrociclo
entero*, no para *añadir un bloque*. Por eso el materializador de la rama inserta el
mesociclo **directamente** contra `public.mesocycles` (la RLS `mesocycles_owner` ya exige la
cadena coach→atleta→periodización, así que un insert directo es tan seguro como pasar por una
RPC *security-definer*).

Además, las dos vías siembran **tablas distintas** (horas vs. zonas), así que ni siquiera
compiten por el mismo dato — ver §5.

---

## 2. Qué se porta

Dos ficheros nuevos (más su test). Rutas exactas en la rama:

### 2.1 `lib/periodization/materialize-composed-mesocycle.ts` — el materializador (IO)

Responsabilidad: recibir una propuesta de `composeMesocycle` ACEPTADA + el cliente Supabase, y
persistirla. Exporta builders puros (testeables sin BD) y la función IO.

**Builders puros:**
- `buildMaterializePlan(proposal, {phaseId, orderIndex, loadingPattern?})` → arma la fila del
  mesociclo (`MesocycleInsertRow`), los `MesoMicrocycleInput[]` (en el mismo orden que
  `proposal.proposed`) y `weekTargets: Array<ZoneTargets|null>` alineado 1:1. `target_tss`/`notes`
  quedan `null` (fuera del alcance de F2 — el TSS lo siembra otra vía).
- `buildZoneTargetRows(microcycleIds, weekTargets)` → empareja por índice y arma las filas
  `microcycle_zone_targets` con `is_manual_override: true`. Semanas con `targets=null` se omiten
  (las cubre el fallback). Como los `microcycleIds` son SIEMPRE recién creados, no hay filas
  previas que pisar: el upsert es, en la práctica, un insert.

**Función IO — `materializeComposedMesocycle(supabase, coachId, proposal, options)`**, paso a paso:
1. **Resolver `phase_id`**: `SELECT id FROM training_phases WHERE code = proposal.phase_code`.
   Si no existe → `{ ok:false, error }`.
2. **Resolver `order_index`**: si `options.orderIndex` no viene, `MAX(order_index)+1` de los
   mesociclos de la periodización (append al final). Resolverlo aquí, no en `compose`, evita que
   quede obsoleto entre "proponer" y "aceptar".
3. **Insertar el mesociclo** directo en `public.mesocycles` (`periodization_id`, `phase_id`,
   `start_date`, `end_date`, `order_index`, `loading_pattern`). Devuelve `mesocycle_id`.
4. **Crear los N microciclos** vía `callMesoCommit` / `orchestrate_meso_commit`
   (`lib/orchestrator/db-helpers.ts`). Contrato: crea N microciclos para un mesociclo YA
   existente, devuelve `microcycle_ids` **en el mismo orden** del array de entrada
   (`jsonb_array_elements` preserva orden). Rollback *best-effort* (borra el mesociclo huérfano)
   si falla o si el nº de ids no cuadra.
5. **Sembrar `microcycle_zone_targets`**:
   - `buildZoneTargetRows` para las semanas con `targets` explícitos → `upsert` con
     `onConflict: "microcycle_id,zone_code"`, `is_manual_override: true`.
   - Semanas SIN `targets` → *fallback* `seedMicrocycleZoneTargets` (plantilla de la
     metodología), si `options.methodologyId` viene. Si no, se avisa en `warnings` (no fatal).
   - Devuelve `{ ok:true, mesocycle_id, microcycle_ids, zone_target_rows_written, warnings }`.

No es una única transacción (igual que `acceptAiProposal` para `macro`, que encadena
`callMacroMaterialize` + `seedPlanVolumeCore` como pasos sueltos).

### 2.2 `app/(app)/periodization/[id]/compose-mesocycle-actions.ts` — la action `"use server"`

Responsabilidad: `acceptComposedMesocycle(proposal, options?)` — validar con `zod` el payload que
trae la card de chat (sin volver a llamar al modelo, igual que `setPeriodizationInverse` /
`acceptPeriodObjective`), llamar a `materializeComposedMesocycle`, y `revalidatePath` de
`/periodization/[id]` y `/periodization`. Devuelve `{ ok, mesocycleId, microcycleIds, warnings }`.
Contiene el schema `composeMesocycleResultSchema` (espejo zod del `ComposeMesocycleResult`).

### 2.3 Test a portar

`lib/periodization/materialize-composed-mesocycle.test.ts` (existe en la rama). Cubre los builders
puros y el flujo IO con un mock de Supabase. **Debe adaptarse** a la forma final del contrato de
propuesta (§3).

---

## 3. Adaptaciones obligatorias (el grueso del port)

> **La razón de fondo**: la rama fue escrita contra su PROPIO `compose-mesocycle.ts`, que
> `main` reescribió de otra forma. `git diff main track/fase2-materializar --
> lib/periodization/compose-mesocycle.ts` es casi un fichero nuevo (352→171 líneas), NO una
> evolución. Los tipos NO coinciden.

### 3.1 El choque de tipos

| Lo que el materializador consume (rama, `ComposeMesocycleResult`) | ¿Existe en `main` (`MesocycleComposition`)? |
|---|---|
| `proposal.periodization_id` | ❌ NO |
| `proposal.phase_code` | ❌ NO |
| `proposal.start_date` / `end_date` | ❌ NO |
| `proposal.proposed[]` | ⚠️ existe como `microcycles[]`, otro nombre y otros campos |
| `proposed[].week_start` (lunes ISO) | ❌ NO (main no calcula fechas) |
| `proposed[].type` | ✅ `microcycles[].type` |
| `proposed[].is_deload` | ✅ `microcycles[].isDeload` (camelCase) |
| `proposed[].load_factor` | ✅ `microcycles[].loadFactor` (camelCase) |
| `proposed[].targets` (`ZoneTargets` = `Record<string,number>` \| null) | ⚠️ `microcycles[].zoneTargets` es `ZoneTargetRow[]` (`{zone_code,target_pct}[]`), nunca null |
| `proposal.plan_phase` / `mode` / `weeks` / `rationale` | parcial (`mode` sí; el resto no) |

**Conclusión**: `MesocycleComposition` de `main` es un tipo de **zonas/carácter** (sin fechas ni
periodización), no un tipo de **propuesta persistible**. Faltan los datos vivos que sólo se
conocen al aceptar: `periodization_id`, `phase_code`, `start_date`, y por tanto los `week_start`
por semana.

### 3.2 Dos opciones de adaptación (elegir una; recomiendo B)

**Opción A — portar TAMBIÉN el `compose-mesocycle.ts` de la rama.**
Sustituir/mergear el de `main` por el de la rama (que ya emite `ComposeMesocycleResult`). Coste:
`main` tiene un tool y un test cableados al `MesocycleComposition` actual (`composeMesocycleTool`
lee `composition.microcycles`, `.blockZoneTargets`, `.hoursMultiplier`, `.zonesPhase`…). Portar el
tipo de la rama **rompe el tool** y su semántica de zonas/modo, que es más rica que la de la rama
(la rama ni siquiera modula zonas por modo/distancia — deja `targets:null` y delega en la
metodología). **No recomendado**: se perdería trabajo bueno de `main`.

**Opción B (recomendada) — adaptador `main` → contrato de materialización.**
Mantener `MesocycleComposition` de `main` intacto. Introducir un tipo/función que combine la
composición de `main` con los datos vivos que sólo el aceptador conoce, y que produzca lo que el
materializador necesita. Dos sub-caminos:

- **B1 (mínimo)**: cambiar la firma de `materializeComposedMesocycle` para que reciba lo que ya
  produce `main` + los datos vivos por parámetro, en vez de un `ComposeMesocycleResult` monolítico:

  ```ts
  materializeComposedMesocycle(supabase, coachId, {
    periodizationId: string,
    phaseCode: string,           // training_phases.code
    startDate: string,           // lunes ISO de la semana 1
    composition: MesocycleComposition,   // el tipo de main, tal cual
  }, options)
  ```

  El materializador deriva internamente, por cada `composition.microcycles[i]`:
  - `week_start` = `addDays(parseDate(startDate), i*7)` (usar `lib/periodization/utils`:
    `addDays`/`formatDate`/`parseDate`, que ya existen y usa el compose de la rama).
  - `microcycle_type` = `w.type`; `is_deload` = `w.isDeload`; `load_factor` = `w.loadFactor`.
  - `targets` = `zoneRowsToRecord(w.zoneTargets)` — main SIEMPRE trae `zoneTargets` poblado, así
    que en la práctica el *fallback* `seedMicrocycleZoneTargets` casi nunca se dispara (pero se
    conserva por robustez). `zoneRowsToRecord` ya existe en `lib/ai/tools.ts:4022` — extraerlo a
    `foto-copilot-helpers.ts` para reutilizarlo sin importar desde `tools.ts`.
  - `end_date` = `formatDate(addDays(parseDate(week_start_última), 6))`.

- **B2 (equivalente, más aislado)**: mantener la firma `ComposeMesocycleResult` de la rama y
  escribir un **adaptador puro** `compositionToProposal(composition, {periodizationId, phaseCode,
  startDate}): ComposeMesocycleResult` en `compose-mesocycle.ts` de `main` (añadido, no
  reescritura). El materializador se porta casi sin cambios; el adaptador absorbe todo el mapeo.
  Recomiendo **B2**: el diff del materializador queda ~idéntico al de la rama (menos riesgo de
  regresión en el código verificado), y todo el pegamento vive en un helper testeable.

### 3.3 Firmas de helpers reutilizados (verificadas en `main`, NO cambian)

- `callMesoCommit(supabase, {p_coach_id, p_mesocycle_id, p_microcycles})` →
  `Promise<{ microcycle_ids: string[] }>` (`lib/orchestrator/db-helpers.ts:81+`). `MesoMicrocycleInput`
  = `{ week_start, microcycle_type, target_tss?, notes? }` — **coincide exactamente** con lo que
  arma la rama. ✅ Sin cambios.
- `OrchestrateError` (`db-helpers.ts:21`) tiene `.code` y `.detail` — el `catch` de la rama los usa. ✅
- `seedMicrocycleZoneTargets(supabase, methodologyId, micros: {id, mesocycle_id}[],
  mesoIdToPhaseCode: Map<string,string>, emphasisContext?, mesoIdToBlockMode?)` →
  `Promise<{ inserted, error }>` (`lib/methodologies/seed-zone-targets.ts:147`). La rama lo llama con
  5 args (sin `mesoIdToBlockMode`). ✅ Compatible.
- `ZoneTargets = Record<string, number>` y `renormalizeTo100` viven en
  `lib/periodization/foto-copilot-helpers.ts:26/57`. ✅

### 3.4 Ajustes de imports

- `materialize-composed-mesocycle.ts`: cambiar `import type { ComposeMesocycleResult } from
  "./compose-mesocycle"` según la opción elegida (B2: sigue importándolo, pero el tipo lo produce
  el adaptador `compositionToProposal`; B1: se elimina y se usa la nueva firma). El import de
  `ZoneTargets` viene de `./foto-copilot-helpers` (existe). ✅
- `compose-mesocycle-actions.ts`: el schema `composeMesocycleResultSchema` debe reflejar el
  contrato final (B2 lo deja igual que la rama; B1 exige reescribir el schema a la nueva firma).
- **No** hay que tocar `orchestrate_meso_commit` ni ninguna migración: se reusan tal cual.

---

## 4. Cableado del aceptador

Dos formas de exponer la aceptación. Recomiendo la **acción dedicada** (la de la rama), no meterlo
en `acceptAiProposal`.

### 4.1 Acción dedicada (recomendado — es lo que trae la rama)

Portar `compose-mesocycle-actions.ts:acceptComposedMesocycle`. Es el patrón Modo-B ya usado por
`foto-actions.ts` y `period-objective-actions.ts`: la propuesta **completa viaja en el payload**
desde el chat hasta la action (no se relee de `ai_plan_proposals`). Ventaja: no obliga a persistir
la propuesta en `ai_plan_proposals` sólo para poder aceptarla; encaja con que
`composeMesocycleTool` es Modo-B y NO escribe la fila de propuesta.

**Qué falta en `main` para cerrar el lazo (UI):**
- El tool `composeMesocycleTool` devuelve `kind: "compose_mesocycle"`. Hay que localizar el
  renderer de cards de propuesta del chat (los `kind` de Modo-B: `shape_foto_distribution`,
  `set_period_objective`…) y **añadir una card para `compose_mesocycle`** con un botón
  **"Aceptar"** que llame a `acceptComposedMesocycle(proposalPayload, {methodologyId})`.
- El payload de la card actual (`tools.ts:4104-4133`) trae `proposed[]`, `block_zone_targets`,
  `mode`, `weeks`… pero **NO** trae `periodization_id`, `phase_code` ni `start_date` (el tool es
  agnóstico del contexto). La card/renderer debe **inyectar** esos tres datos vivos (los conoce la
  página `/periodization/[id]`) antes de llamar a la action. Éste es el trabajo de pegamento nuevo
  de F2 que la rama no tenía que resolver (su compose ya los traía).

### 4.2 Alternativa: extender `acceptAiProposal` (NO recomendado)

Añadir `if (mode === "compose_mesocycle")` en `ai-proposal-actions.ts`. Exigiría **persistir la
propuesta en `ai_plan_proposals`** primero (hoy no se hace para Modo-B) y meter en `input_snapshot`
los datos vivos. Más acoplamiento, más BD, sin ganancia. Descartar salvo que el coach quiera un
historial persistente de propuestas de compose.

---

## 5. Decisión de arquitectura pendiente para el coach

**Pregunta**: ¿esta materialización COEXISTE con `macro_materialize`, o hay que unificarlas?

**Los hechos:**
- `macro_materialize` siembra `microcycle_plan_volume` (**horas** por disciplina) y crea/reemplaza
  el macrociclo entero.
- `materializeComposedMesocycle` siembra `microcycle_zone_targets` (**% de zona**, con
  `is_manual_override`) y añade UN mesociclo.
- Son **ejes ortogonales** (horas ≠ zonas) y **granularidades distintas** (macro ≠ meso). No
  escriben la misma tabla, así que no se pisan el dato.

**Riesgo de coexistencia**: un mesociclo creado por compose **no tendrá `microcycle_plan_volume`
sembrado** (horas) hasta que algo lo rellene → aparecerá en la Foto con zonas pero sin horas por
disciplina. Simétricamente, `macro_materialize` crea mesociclos con horas pero con zonas de
esqueleto (sin el override del coach).

**Recomendación: COEXISTIR, con una regla explícita.**
- Son dos gestos de coach distintos: "genera el plan entero" (macro) vs. "añádeme este bloque
  compuesto" (compose). Unificarlas forzaría a compose a borrar hermanos (indeseable) o a macro a
  volverse aditivo (rompe su contrato de reemplazo).
- **Cerrar el hueco de las horas**: tras `materializeComposedMesocycle`, llamar a
  `seedPlanVolumeCore(supabase, periodizationId, coachId)` (el mismo que usa el `macro` en
  `ai-proposal-actions.ts:169`) para sembrar `microcycle_plan_volume` del mesociclo nuevo, de forma
  **no fatal** (warning si falla). Así el bloque compuesto sale completo en la Foto: horas +
  zonas-override. **Esto es un añadido sobre lo que trae la rama** (la rama sólo siembra zonas) y
  conviene que el coach lo apruebe.
- Documentar en el fichero que `compose` es **aditivo** y `macro` es **reemplazo**, para que nadie
  intente reusar uno por el otro.

**Alternativa (unificar) — sólo si el coach la pide**: una RPC `mesocycle_materialize` que cree UN
mesociclo con horas + zonas-override en una transacción. Más limpio a largo plazo, pero es trabajo
nuevo de SQL/migración fuera del alcance de "portar la rama". **Recomiendo NO hacerlo ahora.**

---

## 6. Riesgos y tests

### 6.1 Riesgos

- **Idempotencia**: aceptar dos veces la MISMA propuesta crea DOS mesociclos (cada uno con su
  `order_index++`). La rama no deduplica. Mitigación mínima: la card debería deshabilitar "Aceptar"
  tras el primer éxito. Riesgo bajo (gesto manual), pero anotarlo. Los `microcycle_zone_targets` sí
  son idempotentes por microciclo (PK `(microcycle_id, zone_code)` + upsert), pero como cada accept
  crea microciclos nuevos, no protege del doble mesociclo.
- **Colisión con `microcycle_plan_volume`**: ver §5 — el bloque queda sin horas salvo que se añada
  `seedPlanVolumeCore`. Es la decisión pendiente.
- **Colisión con `macro_materialize`**: si el coach acepta un compose y LUEGO acepta un macro, el
  macro **borra** el mesociclo compuesto (CASCADE). Es coherente con "macro = reemplazo total", pero
  el diálogo fail-closed de `acceptAiProposal` (ya existente) debe avisar. No hay que tocar nada;
  sólo verificar que el conteo de mesociclos incluye el compuesto (lo incluye — cuenta todos).
- **`order_index` bajo concurrencia**: `MAX+1` no es atómico; dos accepts simultáneos podrían chocar.
  Riesgo teórico (un coach, un plan). Aceptable; anotar.
- **`week_start` derivado**: si la opción B deriva las fechas de `startDate + i*7`, hay que garantizar
  que `startDate` es lunes ISO (la card debe pasarlo así). Un `startDate` a mitad de semana
  desalinearía los microciclos con la rejilla de la Foto.

### 6.2 Tests

- **Portar** `materialize-composed-mesocycle.test.ts` de la rama (builders puros + flujo IO con
  Supabase mockeado), **adaptado** al contrato final (§3.2). Los builders puros
  (`buildMaterializePlan`, `buildZoneTargetRows`) se testean sin BD — mantener esa cobertura.
- **Añadir** un test del adaptador (B2: `compositionToProposal`; B1: la derivación de `week_start`/
  `end_date`): que las fechas salen alineadas a lunes, que `zoneTargets: ZoneTargetRow[]` → `Record`
  correcto, y que `is_manual_override` es `true` en todas las filas de zona explícitas.
- **Añadir** un caso: semana con `targets` presentes NO dispara el fallback; semana sin targets +
  sin `methodologyId` → `warning`, no error.
- **Verificar en la UI** (regla del coach: no basta tsc/tests): componer un mesociclo desde el chat,
  aceptar, y MIRAR que aparece en `/periodization/[id]` con sus N semanas y las zonas del override.
  Si se adopta §5, comprobar además que salen las horas por disciplina.

### 6.3 Orden de implementación sugerido

1. Adaptador `compositionToProposal` (B2) + su test. *(puro, sin riesgo)*
2. Portar `materialize-composed-mesocycle.ts` + test, apuntando al adaptador.
3. Portar `compose-mesocycle-actions.ts` (`acceptComposedMesocycle`).
4. (Decisión §5 aprobada) añadir `seedPlanVolumeCore` no-fatal en la action.
5. UI: card `compose_mesocycle` con botón "Aceptar" que inyecta `{periodizationId, phaseCode,
   startDate}` + `methodologyId`.
6. Verificar en pantalla.
