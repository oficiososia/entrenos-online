# Entrenador experto — pase de pulido de entrenos (runtime)

> **Estado:** spec v1 · **Alcance:** natación (mismo contrato que el generador OpenSwim; multideporte queda para después) · **Contrato:** *propone, no pisa* (Modo B).

## 1. Problema

Hoy la calidad del generador de sesiones/bloques de natación (`generateSwimSession`,
`generateSwimVariation`, `generate_swim_block`, `vary_swim_block`) se audita **offline y a
mano** con el agente `entrenador-juez` (`.claude/agents/entrenador-juez.md`) sobre un dump
(`scripts/eval/_swim-generations.json`). No existe un lazo generar→criticar→refinar en
producto: el coach ve la card generada tal cual, con sus warnings, y edita a mano.

Queremos que, tras generar o editar una sesión, un **entrenador experto de IA** la revise
con el **mismo rubric que el juez** y **proponga** una versión pulida (sin aplicarla),
citando doctrina. El coach acepta o rechaza, igual que el resto del copiloto.

## 2. Objetivo y no-objetivos

**Objetivo:** un núcleo reutilizable `reviewSwimSession()` que (a) corre checks
deterministas, (b) puntúa con el rubric del juez vía LLM, (c) si hay issues, devuelve una
**propuesta** de sesión mejorada + rationale citado, sin persistir nada por su cuenta.
Expuesto como botón "Pulir con experto" en la card de la biblioteca.

**No-objetivos (v1):** auto-aplicar cambios; multideporte (bike/run); tocar el motor de
periodización; loop offline (posible v2, mismo núcleo).

**Restricción dura:** **NO modificar** `lib/ai/swim-tools.ts` ni
`app/(app)/chat/proposals-actions.ts`. La integración se hace con ficheros nuevos y, como
mucho, un punto de montaje mínimo en la card de biblioteca.

## 3. Arquitectura

```
                 ┌─────────────────────────────────────────────┐
  sesión (nueva  │  reviewSwimSession(session, ctx)             │
  o editada) ───▶│                                             │
                 │  1. runExpertChecks()   [determinista]      │──▶ hardIssues[]
                 │  2. LLM critic (rubric) [gpt-5-mini]        │──▶ scores + issues[]
                 │  3. si issues → propose improved session    │──▶ proposedSession?
                 │     (reusa generateSwimVariation cuando      │
                 │      el fix es "trabajo correctivo")         │
                 └─────────────────────────────────────────────┘
                                     │
                                     ▼
                     ExpertReviewResult (propuesta, NO persiste)
                                     │
                        card "Pulir con experto" → coach acepta/rechaza
```

### 3.1 Ficheros nuevos

| Fichero | Rol |
|---|---|
| `lib/ai/swim/expert-checks.ts` | Checks deterministas (port a `lib/` de la lógica de `scripts/eval/validators/hard-checks.ts` (archivo 2026-10-11-scripts-versionados), sin depender de `scripts/`). Puro, testeable. |
| `lib/ai/swim/expert-checks.test.ts` | Tests de los checks (colocado). |
| `lib/ai/swim/expert-review.ts` | `reviewSwimSession()` + schema `ExpertReviewResult` (zod) + prompt del crítico. |
| `lib/ai/swim/expert-review.test.ts` | Tests: schema, rama sin-issues (verdict OK), rama con-issues (propuesta presente), etiquetado evidencia/heurística. LLM mockeado. |
| `lib/ai/swim/expert-review-rubric.ts` | El rubric del juez como constante estructurada (5 dims), fuente única compartida por el prompt y (futuro) el loop offline. |
| `app/(app)/library/expert-review-action.ts` | Server action `"use server"` fina que llama `reviewSwimSession` y devuelve el resultado. No persiste. |
| `components/library/expert-review-button.tsx` | Botón "Pulir con experto" + render de la propuesta (diff issues + preview) con Aceptar/Rechazar. |

### 3.2 Rubric (idéntico al juez, encodado)

5 dimensiones, cada una 1–10:
1. **coherencia** — estructura lógica (warm→técnica/preset→main→cooldown), transiciones sensatas.
2. **progresion_intensidad** — warm/cooldown Z1-Z2 con volumen suficiente; main en la zona declarada; priming antes de alta intensidad.
3. **ataca_objetivo** — respeta objetivo+zona+nivel; en variación, ataca la debilidad de verdad.
4. **variedad** — estilos/modos/material variados y coherentes; evita sesión todo-crol.
5. **realismo** — ejecutable por nadador real; salidas realistas por nivel; descansos claros; material bien usado.

### 3.3 Checks deterministas (fail-fast, antes del LLM)

Portar de `hard-checks.ts` (archivo 2026-10-11-scripts-versionados) / `entrenador-juez.md`:
- Errores de parseo de la estructura → issue P0 (bloquea).
- Zona del main ≠ zona declarada; volumen fuera de rango del nivel.
- Cooldown demasiado corto tras Z4+ (`cooldownRequirementForZone`, ≥300-400 m).
- Incoherencia de material: no palas+snorkel; no ≥3 equipos simultáneos; warm/cooldown no en modo técnica-solo si la zona pide nado.
- (Variación) main preservado.

Cada check devuelve `{ id, severity: "P0"|"P1"|"P2", dimension, message, suggestedFix }`.

### 3.4 Contrato de veracidad (regla de oro, igual que el motor)

El rationale del crítico y de la propuesta **debe** etiquetar:
- `[evidencia]` **solo** para lo medido con fuente real (Bosquet, Mujika, Nielsen,
  Impellizzeri, Buist, Silva Oliveira, Filipas-dirección, Karsten, Joyner-dirección).
- `[heuristica]` para todo lo demás (magnitudes exactas, elección de material, longitud de
  cooldown, número de repeticiones). Ver `docs/specs/copiloto-individualizacion/pre-implementacion-gate.md`.

Reusar `searchKnowledge(query, { sport: "swimming", methodology })` para citar doctrina, y
persistir citas por la misma vía que el copiloto (`buildCitations`) **solo si** el coach acepta.

### 3.5 `ExpertReviewResult` (forma)

```ts
type ExpertReviewResult = {
  verdict: "ok" | "needs_work" | "blocked";     // blocked si algún check P0
  overall: number;                               // 0-10 (media ponderada de las 5 dims)
  scores: { coherencia; progresion_intensidad; ataca_objetivo; variedad; realismo };
  issues: Array<{
    id; severity: "P0"|"P1"|"P2"; dimension; message;
    rationale: string;                           // con [evidencia]/[heuristica]
    citations?: Citation[];
  }>;
  proposedSession?: SwimSessionProposal;          // presente solo si hay fix aplicable; NO persiste
  summary: string;
};
```

## 4. Integración (sin tocar ficheros prohibidos)

- El botón vive en la card de biblioteca (`components/library/…`), llama a la server action
  nueva, y muestra la propuesta con Aceptar/Rechazar. **Aceptar** reusa el flujo de guardado
  existente de la card (edición de la sesión ya soportada), no una ruta nueva de persistencia.
- **No** se registra como tool del agente en `swim-tools.ts` (prohibido). Es una acción
  directa de UI. (Si más adelante se quiere en el chat, se añade el tool en un fichero nuevo
  y se registra donde corresponda, fuera de esta v1.)

## 5. Modelo y coste

- Crítico: `gpt-5-mini` (mismo que el generador, `lib/ai/model-config.ts`), structured output.
- Un solo pase LLM por review; los checks deterministas filtran antes y pueden bloquear sin LLM.

## 6. Criterios de aceptación

1. `reviewSwimSession` sobre una sesión sana (sin issues) → `verdict:"ok"`, sin `proposedSession`.
2. Sobre una sesión con cooldown corto tras Z4 → issue P1 + `proposedSession` con cooldown alargado; rationale con `[heuristica]`.
3. Ningún rationale emite `[evidencia]` para una magnitud no medida (test lo asegura).
4. La server action no escribe en BD; solo devuelve la propuesta.
5. `tsc` limpio, tests nuevos verdes, sin lint nuevo, sin tocar los 2 ficheros prohibidos.
6. Botón visible en la card; Aceptar reusa el guardado existente; Rechazar descarta sin efectos.

## 7. v2 (fuera de alcance, mismo núcleo)

- Loop offline `scripts/eval/expert-refine-loop.ts`: generar→review→refinar→re-juzgar con
  convergencia + backlog de parches de prompt.
- Multideporte (bike/run) cuando exista generador equivalente.
- Tool de chat "pulir" registrado para el copiloto.
