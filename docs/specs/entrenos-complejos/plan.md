# Entrenos complejos — hacer el sistema "un entrenador de verdad"

> [!IMPORTANT]
> **Repasado el 2026-08-24: el arco avanzó bastante más de lo que este plan refleja.**
> Lo que aquí se da por pendiente y ya no lo está:
>
> - «la celda guarda y muestra solo el MAIN, aplanado» y «los MAIN son simples» → **falso**:
>   `lib/ai/swim/main-patterns.ts` construye recto, roto, compuesto, pirámide y progresivo, y
>   está cableado en el generador; la pantalla ya enseña la sesión entera con su perfil de zonas.
> - **F1 (gramática de patrones)** → **hecha**.
> - **F2 (que el juez mida complejidad)** → **a medias**: los hard-checks ya separan validez de
>   riqueza, pero la rúbrica del juez sigue con las cinco dimensiones viejas. Ese es el pendiente.
> - «hoy todo esto es solo natación» (F4) → **falso**: la rampa de calentamiento es
>   multidisciplina y bici y carrera tienen ya doctrina propia.
> - «pendiente: el flag `is_test`» → **hecho**, tiene migración.
>
> Queda **sin comprobar** —y no se rellena— si las celdas «crol» se regeneraron: eso solo se
> ve contra la base, y aquí no se ha tocado la base.
>
> No caduca §5: los límites duros del nado, con sus cinco citas.

> Estado: **ARCO ABIERTO** (arrancado 2026-07-17). Es un arco de varias sesiones, no un fix.
> Memoria: `project_entrenos_complejos`, `project_nado_limites_duros`.

## 0. De dónde viene

El coach, probando la app en vivo como "entrenador que la usa por primera vez", dio dos
apuntes de **producto** (no bugs sueltos):

1. **"Al sistema le falta hacer entrenamientos más complejos de verdad, ser un entrenador."**
2. **"En la foto esa no distingues los bloques que tiene."**

Y, sobre natación Z4, tres quejas concretas ya **resueltas** (ver §5) que son el aperitivo del
mismo problema: el contenido salía plano, duro y sin criterio porque el sistema **no imponía**
la forma de un entrenador.

## 1. Diagnóstico: la riqueza se GENERA y se APLANA

El modelo compositivo de un entrenador de verdad **ya existe end-to-end**:

- `workout_sessions` (kind session/template, `piece_kind`) + `session_segments`
  (`segment_kind`: warmup / main / cooldown / transition / free; `workout_id` ref) →
  **una sesión = bloques de rol ordenados**.
- `default_warmup_session_id` / `default_cooldown_session_id` en `workout_blocks`
  + `resolveWarmupCooldown` (override > block_default > none) → **pool intercambiable**
  de calentamientos/vueltas a la calma.
- El generador de nado ya emite segmentos etiquetados (`SwimSegmentMeta`:
  warmup/drill/preset/main/pull/kick/cooldown).
- `components/chat/swim-session-card.tsx` ya sabe **pintar** una sesión por segmentos.
- F6 (commit b206408): `saveSwimSessionToLibrary` ya persiste una sesión completa como
  `workout_sessions` + `session_segments` por rol.

**El cuello de botella:** la **celda del catálogo** (lo que ve el coach en la foto y en la
biblioteca) guarda y muestra **solo el MAIN, aplanado** a una línea de notación — o, cuando la
estructura se degenera, a un "crol" a secas. El calentamiento, la técnica, la pre-serie y la
vuelta a la calma **existen en el generador pero se pierden** antes de llegar a la vista.
Además los MAIN que se generan son **simples** (`16x100`) en vez de las formas compuestas que
usa un entrenador.

→ El salto no es "generar más": es **dejar de aplanar** + **subir el techo de complejidad del
MAIN** + **enseñar los bloques**.

## 2. Los dos ejes

### Eje A — VER / editar la sesión por BLOQUES
Que el coach vea (y edite) `calentamiento · técnica · pre-serie · MAIN · [pull/kick] · suave`
en la celda / card, no una línea. Reusa `swim-session-card` (ya pinta segmentos) + el picker de
warmup/cooldown (pool intercambiable). Primer paso tangible del arco.

### Eje B — MAINS COMPLEJOS
Formas canónicas de entrenador (doctrina §3), no sets rectos:
- **Roto (broken):** `4x(200+100)` con micro-pausa interna.
- **Pirámide:** `400/300/200/100` (asc/desc/diamante).
- **Compuesto (nested):** `3x(4x100)`.
- **Progresión / negativo split**, descendentes, cambios de ritmo.

## 3. Cómo hacer el sistema "MÁS LISTO" (la tesis del arco)

Un entrenador no genera un set plano: **compone desde un vocabulario de PATRONES**. La forma de
subir la inteligencia del sistema es reproducir eso, no pedirle al LLM "hazlo más complejo":

1. **Gramática / librería de PATRONES canónicos.** Codificar las formas de §2-B como patrones
   parametrizables. El generador **elige + parametriza** un patrón (por volumen, zona, nivel)
   en vez de generar libre → complejidad **reproducible y correcta** (respeta ya los límites de
   §5: piscina, tope de continuo, volumen por nivel).
2. **Composición por slots de rol** (aprovechando `session_segments`):
   `warmup → drill → preset(activa a zona) → MAIN(patrón) → [pull/kick] → cooldown`.
   Cada slot se llena con un patrón apropiado a su rol.
3. **Complejidad escalada por nivel / objetivo.** Nivel bajo → set recto simple; nivel alto →
   compuesto / pirámide / roto. `desarrollo_progresion` → patrones que **construyen** a lo largo
   del mesociclo; `mantenimiento` → variedad.
4. **"Complejidad" como propiedad MEDIBLE + el juez la puntúa.** Hoy el juez mide volumen, zona
   y fidelidad; le falta un eje de **riqueza estructural** (profundidad de anidamiento, variedad,
   tipo de patrón) para poder empujarla en generación y ponerle un gate.
5. **UI que renderiza los bloques** (Eje A) → el coach ve el entreno completo, no "crol".

## 4. Plan por fases (borrador)

- **F0 — Ver los bloques (Eje A, primer paso).** La celda / card muestra la sesión descompuesta
  por rol reusando `swim-session-card` + segmentos. Sin cambiar el generador. *Entregable
  tangible y verificable en el navegador.*
- **F1 — Gramática de patrones (Eje B).** Definir los patrones canónicos como piezas
  parametrizables + tests. Integrar en el generador de nado (elige patrón por nivel/zona/vol,
  respetando §5).
- **F2 — Complejidad medible + juez.** Añadir el eje de riqueza estructural al juez (lo puntúo yo
  cualitativamente primero — ver `feedback_claude_es_el_juez` — luego se codifica el check).
- **F3 — Composición por slots** (warmup/drill/preset/main/…): ensamblar la sesión completa
  desde patrones por rol, persistida como `session_segments`.
- **F4 — Multideporte.** Mismo contrato para bici/carrera (hoy todo esto es solo natación).

Cada fase se juzga por CALIDAD (yo como coach), no por métricas pasa/no-pasa deterministas.

---

## 5. Decisiones de HOY que sostienen este arco (registro accesible)

Contexto de la sesión 2026-07-17 (15 commits en `main`, **nada desplegado** — el usuario
despliega él). Punteros durables para que las decisiones sean recuperables:

### Calidad de contenido de natación — LÍMITES DUROS DEL SISTEMA
El coach vio Z4 **"muy duro"**, distancias que **"no cuadran con la piscina"**, peldaños **"crol"**.
Principio fijado: **el sistema impone la calidad por defecto, "no hacer medias", fundamentado en
literatura** (no heurísticas).

- **Doctrina** `docs/metodologias/umbral-natacion-z4.md` §4 (commit `2c7f3da`): recalibrada a
  perfil **TRIATLETA** (N10 tope **~2000m** de Z4, antes 2600; centro 1000-1600m). **Máximo
  CONTINUO en umbral ≤800m** (fracciona >600m); el `1x1600` continuo es atípico. 5 citas
  peer-reviewed (Dekerle 2005, Martin&Whyte 2000, Nikitakis 2019, Toubekis 2013, Wakayoshi 1993).
- **Generador** `lib/ai/swim-generator.ts` (commit `022bcad`, 96/96 tests):
  `roundSwimDistancesToPool` en **toda** la generación · `capContinuousUmbral` (Z4>800m→fracciona
  200-400m) · `defaultVolumeForLevel` recalibrado (N1 1400…N10 3704) · `SWIM_SYSTEM` con las
  reglas · **guarda anti-degenerado** (interval ≤10m descartado → no más "crol").
- **Fix lateral** `lib/ai/swim/expert-checks.ts`: duplicaba la fórmula vieja de volumen → falsos
  positivos del juez N8-N10; ahora importa `defaultVolumeForLevel`.
- **PENDIENTE:** regenerar las celdas **"crol" ya existentes** en catálogo (la guarda solo evita
  las nuevas).

### Revisión interactiva de la app (F1-F10)
Docs: `docs/specs/review-interactiva-entrenador.md`, `review-diseno-entrenador.md`,
`gaps-ui-objetivos.md`. Arreglados F2 (chat borrador `.nullable()`), F3 (empty-state con datos
reales del plan), F4 (jerarquía + MODOS + diales en "Ajuste avanzado"), F5 (`generate_swim_ladder`
en `NATACION_TOOLS`), F6 (guardar sesión — base del Eje A), F7 (frescura de umbrales), F8
(remontar hilo al cambiar conversación). Accent de marca oklch hue **286**.
- **F1 pendiente:** flag `is_test` para atletas de la batería (necesita migración → aplica en deploy).

### Otras decisiones fijadas
- **El juez de calidad soy yo (Claude), no un subagente**, y cualitativo (`feedback_claude_es_el_juez`).
- **Modelos:** GPT-5.6 (sol/terra/luna) verificados; terra ≈ gpt-5 más rápido/barato. **A/B primero,
  NO flip a prod.** gpt-4 eliminado.
- **No desplegar** hasta que el usuario decida; no sembrar natación al catálogo sin OK.
- **Gotcha infra:** HMR de Next.js no recompila ediciones hechas ANTES de arrancar el dev server.
