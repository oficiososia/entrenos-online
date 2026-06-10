# Spec D4.3 — Endpoint IA Orquestador (macro/meso/micro)

## Problema

Los 6 endpoints IA actuales operan en aislamiento: `propose-progression` genera reglas de progresión para un block puntual, `regenerate-block-structure` genera la estructura de un bloque vacío. No existe ningún mecanismo que genere un **plan coherente macro→meso→micro** en una sola operación.

El resultado práctico: el coach tiene que (a) crear manualmente la periodización, (b) distribuir los mesociclos, (c) clasificar semana a semana, (d) asignar workouts uno a uno. Cada paso manual introduce incoherencias que el motor matemático de D1-D4.2 sí puede detectar pero no tiene forma de prevenir ex-ante.

Puntualmente, lo que falta:

1. No hay forma de traducir "quiero llevar a este atleta de CTL 40 a CTL 70 en 24 semanas con metodología polarizada" en una estructura DB completa.
2. No hay forma de obtener la distribución semanal (CARGA/IMPACTO/REC + target_tss) de un mesociclo calculada con `computePeakWeeks` y persistida automáticamente.
3. No hay forma de poblar los assignments diarios de un microciclo escogiendo workouts del catálogo coherentes con la metodología y la fase.

Los motores puros de D1-D4.2 ya resuelven la matemática. Lo que falta es un orquestador que los encadene y escriba en DB en una sola llamada autenticada.

## Solución propuesta

**Un único endpoint** `POST /api/ai/orchestrate` con un campo discriminante `mode: "macro" | "meso" | "micro"`. Los tres modos comparten autenticación, manejo de errores, y el contrato de respuesta base (`executed_writes`, `rationale`, `warnings`).

El LLM interviene **solo para añadir rationale en lenguaje natural** — nunca calcula cargas. Todo el cálculo pesado (TSS inverso, peak weeks, score) lo hacen las funciones puras de `lib/planning/`. Las escrituras en DB se hacen con atomicidad garantizada por 2 stored procs `SECURITY DEFINER` en PL/pgSQL.

El flag `cascade: boolean` permite encadenar macro→meso→micro en una sola llamada (útil para generar un plan completo desde cero), con ejecución secuencial para no saturar cuota AI.

## Alternativas consideradas

### 3 endpoints separados (`/orchestrate-macro`, `/orchestrate-meso`, `/orchestrate-micro`)
Descartada. Triplica la superficie de auth, manejo de errores, y middleware de rate limit. El discriminante `mode` cumple la misma función con una sola ruta y un único handler. Además, `cascade: true` requiere que el orquestador sea una unidad que puede encadenar internamente — con 3 rutas se necesitaría client-side coordination.

### Client-side composition (frontend llama a los 6 endpoints existentes en secuencia)
Descartada. No es atómica: si falla el paso 4 de 8 el estado en DB queda a medias. El frontend no tiene acceso al motor matemático puro (algunos módulos son `server-only`). La lógica de ordenación y validación cruzada no debería vivir en el cliente.

### Workflow durable (Inngest / Temporal)
Descartada para V1. Añade infraestructura externa y latencia de bootstrap. El orquestador en V1 es síncrono (modo `cascade` tarda ~90s máx); no justifica un sistema de colas hasta que los planes tengan >100 microciclos o necesiten reintentos autónomos. Revisitar en D5.

## Decisión

Endpoint único `POST /api/ai/orchestrate` con `discriminatedUnion("mode")`. Why:

- **Principio de la menor sorpresa**: un coach que conoce la API AI actual espera una URL nueva por cada feature; pero con 3 modos tan relacionados semánticamente, unificarlos reduce el overhead cognitivo y simplifica la documentación.
- **DRY en middleware**: auth, rate limit, AbortController 30s, y formato de error son idénticos para los 3 modos. Con 3 rutas habría que replicarlos (o inventar un middleware wrapper que complica más).
- **Cascada natural**: el handler de `macro` puede invocar directamente el pipeline de `meso` y `micro` como funciones locales, sin HTTP round-trips adicionales.
- **Zod discriminatedUnion**: TypeScript infiere el tipo correcto en cada rama. Un solo schema de validación.

## Out of scope — qué NO entra en D4.3

| Feature | Track |
|---|---|
| UI de revisión/aceptación del plan propuesto | D4.4 |
| Dashboard de calidad IA (histórico de scores, tendencias) | D4.5 |
| Regression gold standards (test suite con plans reales) | D4.6 |
| Replanificación dinámica ante cambios de evento (lesión, cancelación) | D5 |
| Cascada de cambios (modificar semana 3 y re-calcular el resto) | D6 |
| Sugerencias en tiempo real mientras el coach edita | D6 |
| Soporte para disciplinas fuera de triatlón (ultratrail, halterofilia) | indefinido |
| Generación de planes multi-atleta en batch | indefinido |
