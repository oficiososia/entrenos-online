# Propuesta: Cierre de Evals y Seed de Base de Conocimiento

## Contexto

Tras el refactor de agentes (biblioteca / planificación / modificación), el codebase tiene
dos deudas técnicas pendientes que afectan directamente a la calidad de los evals y a la
utilidad del copiloto.

---

## Problema G — Limpieza de Evals (Prompt Huérfano)

### Descripción

Los evals `copilot-design-quality.ts` y `copilot-quality-battery.ts` evalúan el
comportamiento de la IA ante peticiones de diseño de familias de entrenos. Ambos archivos
importan `SYSTEM_PROMPT` de `lib/ai/system-prompt.ts` como contexto del modelo.

Sin embargo, el módulo `lib/ai/system-prompt.ts` ya no es el prompt activo en producción.
El endpoint de chat (`app/api/chat/route.ts`) consume exclusivamente los tres prompts de
agente especializados:

- `buildLibraryAgentPrompt()` — copiloto de biblioteca
- `buildPlanningAgentPrompt()` — copiloto de planificación
- `buildModificationAgentPrompt()` — copiloto de modificación (combinado en los anteriores)

Los evals que ejercitan `propose_family` pertenecen al ámbito del Library Agent. Al
usar `SYSTEM_PROMPT` en lugar de `LIBRARY_AGENT_SYSTEM_PROMPT`, los evals evalúan un
prompt distinto al que ve el usuario en producción, haciendo que los resultados sean
poco confiables o incluso engañosos.

Adicionalmente, `lib/ai/system-prompt.ts` exporta dos artefactos (`buildSystemPrompt` y
`SYSTEM_PROMPT`) que ya no son consumidos por ninguna ruta de producción — solo por
los evals y por los dos API routes que definen sus propias funciones locales
`buildSystemPrompt` (completamente independientes del módulo).

### Objetivo

Actualizar los evals de calidad del copiloto para que ejerciten el prompt correcto
(`LIBRARY_AGENT_SYSTEM_PROMPT` / `buildLibraryAgentPrompt`), y deprecar formalmente
`lib/ai/system-prompt.ts` marcándolo como legacy sin eliminar para no romper importaciones
residuales.

### Alcance

- `scripts/eval/copilot-design-quality.ts`
- `scripts/eval/copilot-quality-battery.ts`
- `lib/ai/system-prompt.ts` (sólo añadir marca de deprecación; no eliminar)

---

## Problema SEED — Sembrado de la Base de Conocimiento RAG

### Descripción

El script `scripts/seed-knowledge-base.ts` y la migración
`supabase/migrations/20250623120000_knowledge_base.sql` están listos, pero la base de
conocimiento no ha sido sembrada en el proyecto de Supabase todavía. El tool
`search_knowledge` referenciado en los tres prompts de agente no puede devolver resultados
si las tablas `knowledge_documents` y `knowledge_chunks` están vacías.

Los tres documentos que deben indexarse ya existen en `scripts/docs/`:

| Archivo | Categoría |
|---------|-----------|
| `scripts/docs/zonas-triathlon.md` | `zonas` |
| `scripts/docs/objetivos-catalogo.md` | `periodizacion` |
| `scripts/docs/escaleras-peldanos.md` | `material_tecnico` |

El script es idempotente: ante una segunda ejecución con el mismo `(title, category)`,
elimina los chunks existentes y los regenera, evitando duplicados.

### Objetivo

Ejecutar el seed y verificar que los tres documentos quedan indexados con sus chunks y
embeddings en Supabase, habilitando el RAG del copiloto.

### Alcance

- Aplicar la migración `20250623120000_knowledge_base.sql` si aún no está aplicada
- Ejecutar `npm run seed:knowledge`
- Verificar el resultado con SQL contra las tablas `knowledge_documents` y
  `knowledge_chunks`

---

## Motivación

| Problema | Impacto si no se resuelve |
|----------|--------------------------|
| G | Los evals puntúan el prompt legacy; el prompt de producción no tiene cobertura de eval |
| SEED | `search_knowledge` siempre devuelve vacío; el copiloto no puede justificar decisiones metodológicas con base científica |
