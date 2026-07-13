# Arquitectura de planificación en 3 capas + generación con validación del coach

> Estado: propuesta viva (2026-07). Sucede al bucle de mejora continua
> ([`../motor-mejora-continua/rubrica.md`]) que convergió en 89.6/100 con 0 P0/P1;
> el techo restante es el CONTENIDO del catálogo. Este doc define cómo se cubre
> ese hueco sin generar "de principios a ciegas": **adaptando la biblioteca
> existente y validando el coach**.

## Principio rector

La planificación se descompone en **3 capas deterministas** con un **contrato
único entre ellas: la COORDENADA de sesión** `(disciplina, zona, objetivo,
nivel, esLarga)`. Cada capa hace una cosa, es pura/testeable, y no reinventa la
anterior. El LLM NO planifica: como mucho pule una estructura ya generada
(fase posterior). Doctrina del proyecto: determinista donde se pueda, humano en
el bucle donde importe.

```
Capa 1  MACRO / PRINCIPIOS   →  qué fases, qué % de zona, qué OBJETIVO por zona
        (buildDefaultMacro + session-objective)         emite: coordenadas
                                   │
Capa 2  MESOCICLO             →  distribuye zonas/objetivos por semana según la
        (foto-fill + reparto)     fase y el tipo de microciclo   emite: coordenadas por celda
                                   │
Capa 3  COLOCACIÓN + GENERACIÓN → por cada coordenada: RESUELVE un entreno real
        (resolve-catalog-workout    del catálogo; si NO existe, GENERA uno
         + gap-generator + cola)     adaptando el vecino de la biblioteca
                                     (provisional) y lo manda a validar al coach
```

### Por qué la coordenada como contrato
Es exactamente "los principios de qué entrenamiento toca en cada zona": la Capa 1
no genera entrenos, decide el OBJETIVO (recuperación / base / salida larga /
umbral / VO2 / activar…) por zona×fase×nivel. Las capas 2 y 3 solo consumen esa
coordenada. Cambiar una capa no rompe las otras.

## Capa 3 en detalle (lo nuevo)

Por cada coordenada que emite la Capa 2:

1. **RESOLVER** (`resolve-catalog-workout.ts`): busca un `workout_blocks` real
   con esa coordenada (match jerárquico disc×zona×[nivel×objetivo] + rotación
   para variedad). Si existe → se asigna (`workout_assignments`). ✅ hecho.

2. **GENERAR (hueco)** — NUEVO: si NO hay bloque para la coordenada (hoy ~10%:
   bici Z3-Z5, natación Z4, base con 1 solo workout):
   - **Determinista primero**: toma el VECINO más cercano de la biblioteca
     (misma disciplina; misma familia; zona/nivel adyacente) y lo ADAPTA a la
     coordenada objetivo — transponer la zona objetivo de la serie principal,
     escalar volumen por nivel (block-resolver `resolveWithRule`), respetar el
     objetivo. NUNCA inventa de cero: parte de contenido real vetado.
   - El entreno resultante se marca **`generado` + `pendiente_validación`** (con
     su ≈: es carga estimada, no biblioteca aún) y se asigna al plan (así el plan
     queda COMPLETO, sin huecos), pero distinguible.
   - **LLM (fase posterior, opcional)**: pulir la estructura generada. No entra
     hasta que el flujo determinista + validación esté sólido.

3. **VALIDAR (coach)** — NUEVO: por cada meso/ciclo, el motor acumula los
   entrenos generados nuevos y los presenta al coach:
   *"Este ciclo generé N entrenos para cubrir huecos — valida / edita / descarta."*
   - Aprobado → pasa a `workout_blocks` como BIBLIOTECA real (deja de ser
     provisional; la próxima planificación lo resuelve directo). La biblioteca
     **crece orgánicamente con contenido vetado**.
   - Descartado → el motor no lo vuelve a proponer igual (o el coach edita).
   - Es el mismo patrón "propone, no pisa" de la foto; y la semilla del futuro
     **ayudante de entrenos individuales** (mismo generador, otra puerta).

## Modelo de datos (propuesto)

- `workout_blocks`: añadir `is_generated boolean default false`,
  `validation_status text` (`pending`|`approved`|`rejected`|`library`),
  `generated_from_block_id int` (trazabilidad del vecino adaptado). Los de
  biblioteca real = `library`.
- `workout_assignments`: ya soporta el enlace; el flag provisional se lee del
  bloque. `planned_load_is_estimate` sigue true mientras haya bloques generados
  no validados en la semana (honestidad: la carga es estimada).
- Cola de validación: query de `workout_blocks WHERE validation_status='pending'`
  agrupada por periodización/meso (no hace falta tabla nueva).

## Fases de implementación

- **F1 — Generador determinista de huecos** (motor). ✅ HECHO. `resolveOrGenerate`
  en `resolve-catalog-workout.ts`: si el resolver exacto devuelve null, adapta el
  workout de la ZONA ADYACENTE más cercana de la misma disciplina (Z3→Z2/Z4…),
  marcado `generated`. Batería: 0 sesiones sin resolver. 12 tests + determinista.
- **F4 — Resolver+generador en PRODUCCIÓN**. ✅ HECHO (adelantado antes que F2/F3
  porque desbloquea el valor real). `lib/periodization/assign-catalog-workouts.ts`
  (`assignCatalogWorkouts`) crea las `workout_assignments` con carga por sesión
  ponderada (duración×IF²); lo llama `fillFotoGridCore` tras sembrar rejilla+horas
  +TSS (no-fatal). Lee el NIVEL real del atleta (no fijo). La batería quedó
  UNIFICADA: ya no tiene su propio enlazador (se borró ~200 líneas eval-only), lee
  los contadores del resultado de producción → mide el MISMO código que el coach.
- **F2 — Honestidad del contenido generado**. ✅ HECHO (vía avisos, sin migración).
  Cada asignación generada lleva nota `⚙ GENERADO: adaptado de Zx…` en
  `custom_description`; y `fillFotoGridCore` añade un aviso `contenido_generado`
  (`generatedContentWarning` + `appendPlanWarning` en `plan-warnings.ts`) que el
  coach ve en el panel de avisos existente. Verificado en BD: 26/228 marcadas +
  1 aviso con el conteo. (El flag estructurado `is_generated` en `workout_blocks`
  se pospone a cuando F3 lo necesite para escribir en biblioteca.)
- **F3 — Cola de validación del coach** (UI). PENDIENTE. Panel por meso "entrenos
  generados a validar" con aprobar/editar/descartar. DECISIÓN ABIERTA: "aprobar"
  → ¿crea un `workout_blocks` de biblioteca real? Eso requiere primero sanear la
  taxonomía de `objectives` (los objetivos de BASE no existen como filas; hoy los
  bloques Z1/Z2 se taguean con códigos de calidad — ver GOTCHA en
  `resolve-catalog-workout.ts`). V1 read-only (transparencia) no lo necesita.
- **F5 — LLM opcional** para pulir estructuras generadas (encaja con
  `lib/ai/swim` y el futuro ayudante individual). Solo tras F3 sólida.

## Decisión (2026-07): dónde vive la generación de contenido

Tras discutir F1 (adaptar-vecino vs generar-de-cero), la decisión es **separar
por copiloto** (dos superficies, dos posturas):

- **Copiloto de PLANIFICACIÓN** (esta capa): produce el plan y lo edita. Se queda
  con el **esqueleto DETERMINISTA**: T1 match exacto del catálogo + T3
  fallback de vecino (`resolveOrGenerate` actual) → el plan es instantáneo,
  determinista (gate de la batería intacto) y **nunca sale vacío**. NO genera
  contenido rico inline (rompería determinismo/coste/latencia).
- **Copiloto de BIBLIOTECA** (abierto, article-grounded): es donde nace el
  contenido de CALIDAD. El coach conversa, genera entrenos nuevos anclados en
  literatura/metodología (RAG), pide progresiones y novedad, y la biblioteca
  **crece orgánica**. Usa el mismo motor (`generateSwimSession/Block`) pero con
  postura exploratoria. Ver [`../../ARQUITECTURA-copiloto.md`].

El puente entre ambos: la biblioteca crece → planificación resuelve más
coordenadas con T1 (match real) → menos huecos con el tiempo. La generación
**viva y curada** (generar · "me cuadra" · "genera otro" con `avoid_signatures`)
es una superficie del copiloto, no del relleno automático. Por eso F1 queda
**cerrado como fallback determinista**; el "generar de cero de calidad" es trabajo
del copiloto de biblioteca, no un motor nuevo dentro de planificación.

## Relación con lo existente

- Capa 1: `lib/periodization/build-default-macro.ts` + `session-objective.ts`.
- Capa 2: `lib/periodization/foto-fill.ts` (reparto) + `foto-fill-core.ts`.
- Capa 3: `lib/periodization/resolve-catalog-workout.ts` (+ nuevo gap-generator)
  + `lib/library/block-resolver.ts` (`resolveWithRule` para escalar por nivel/
  semana) + familias (`family_id`, propagación de niveles).
- Doctrina de contenido: [`../../metodologias/`], y la pausa de generar-de-
  principios ([[project_z1_z2_aerobic_blocks]]) queda RESUELTA por el flujo
  adaptar-de-biblioteca + validar.

## Criterio de "hecho" (por fase)
F1: batería 0 sesiones sin resolver; los generados marcados; determinista (2×
idéntico). F2: los generados persisten y la foto los marca ≈. F3: el coach puede
validar y la biblioteca crece. F4: un plan real (no eval) trae entrenos. Cada
fase con su test y su verificación en BD, para seguir mejorando en pequeño.
