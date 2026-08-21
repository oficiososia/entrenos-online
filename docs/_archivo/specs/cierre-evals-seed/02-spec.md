# Spec: Cierre de Evals y Seed de Base de Conocimiento

## Problema G — Limpieza de Evals

### Mapa completo de usos de SYSTEM_PROMPT / buildSystemPrompt

#### lib/ai/system-prompt.ts — fuente del prompt legacy

| Archivo | Línea | Símbolo exportado | Destino de uso |
|---------|-------|-------------------|----------------|
| `lib/ai/system-prompt.ts` | 154 | `buildSystemPrompt` | exportado — función pública |
| `lib/ai/system-prompt.ts` | 162 | `SYSTEM_PROMPT` | exportado — constante |

#### Consumidores en producción (rutas de la aplicación)

Ninguno. Los dos archivos siguientes definen su **propia** función `buildSystemPrompt`
local (no relacionada con `lib/ai/system-prompt.ts`):

| Archivo | Línea | Observación |
|---------|-------|-------------|
| `app/api/ai/propose-progression/route.ts` | 181, 279 | `buildSystemPrompt()` definida localmente en ese archivo |
| `app/api/ai/regenerate-block-structure/route.ts` | 251, 360 | `buildSystemPrompt()` definida localmente en ese archivo |

El endpoint de chat activo (`app/api/chat/route.ts`) NO importa nada de
`lib/ai/system-prompt.ts`. Usa:

```
import { buildLibraryAgentPrompt }  from "@/lib/ai/library-agent-prompt";
import { buildPlanningAgentPrompt } from "@/lib/ai/planning-agent-prompt";
```

Los orchestrators de periodización (`lib/orchestrator/`) tienen sus propias funciones
`buildSystemPrompt` locales (en `lib/orchestrator/prompts/macro.ts`,
`lib/orchestrator/prompts/meso.ts`, `lib/orchestrator/prompts/micro.ts`) y también
son independientes del módulo.

#### Consumidores en evals (scripts)

| Archivo | Línea | Símbolo importado | Prompt destino correcto |
|---------|-------|-------------------|------------------------|
| `scripts/eval/copilot-design-quality.ts` | 18, 67 | `SYSTEM_PROMPT` | `LIBRARY_AGENT_SYSTEM_PROMPT` |
| `scripts/eval/copilot-quality-battery.ts` | 22, 91 | `SYSTEM_PROMPT` | `LIBRARY_AGENT_SYSTEM_PROMPT` |

Ambos archivos ejercitan `propose_family` — herramienta que pertenece exclusivamente
al Library Agent. El prompt correcto para estos evals es `LIBRARY_AGENT_SYSTEM_PROMPT`
(exportado por `lib/ai/library-agent-prompt.ts`).

#### Otros usos de la palabra clave (no relacionados con el módulo legacy)

| Archivo | Línea | Observación |
|---------|-------|-------------|
| `scripts/eval/validators/llm-judge.ts` | 58, 105 | Constante `JUDGE_SYSTEM_PROMPT` — local, no importa el módulo |
| `lib/orchestrator/prompts/macro.ts` | 51 | Función local `buildSystemPrompt` |
| `lib/orchestrator/prompts/meso.ts` | 36 | Función local `buildSystemPrompt` |
| `lib/orchestrator/prompts/micro.ts` | 60 | Función local `buildSystemPrompt` |
| `lib/orchestrator/prompts/macro.test.ts` | 8, 12, 121, 129 | Tests de la función local |
| `lib/orchestrator/prompts/micro.test.ts` | 137–176 | Tests de la función local |

Todos estos son independientes de `lib/ai/system-prompt.ts` y no deben tocarse.

### Decisión sobre lib/ai/system-prompt.ts

**No eliminar. Deprecar con comentario JSDoc `@deprecated`.**

Razón: el módulo no tiene consumidores de producción activos, pero eliminarlo podría
romper importaciones en ramas o scripts externos no rastreados. La deprecación documenta
la intención sin riesgo.

### Requisitos de la corrección

**G-REQ-1**: `copilot-design-quality.ts` debe importar y usar `LIBRARY_AGENT_SYSTEM_PROMPT`
de `lib/ai/library-agent-prompt.ts` en lugar de `SYSTEM_PROMPT`.

**G-REQ-2**: `copilot-quality-battery.ts` debe importar y usar `LIBRARY_AGENT_SYSTEM_PROMPT`
de `lib/ai/library-agent-prompt.ts` en lugar de `SYSTEM_PROMPT`.

**G-REQ-3**: `lib/ai/system-prompt.ts` debe tener un comentario `@deprecated` visible en
la exportación de `SYSTEM_PROMPT` y `buildSystemPrompt`.

### Criterios de aceptación (verificables)

**AC-G-1** — Sin referencias al módulo legacy en los evals:

```bash
grep -n "from.*system-prompt" scripts/eval/copilot-design-quality.ts scripts/eval/copilot-quality-battery.ts
# Resultado esperado: sin output (0 líneas)
```

**AC-G-2** — Los evals importan el prompt del Library Agent:

```bash
grep -n "LIBRARY_AGENT_SYSTEM_PROMPT\|library-agent-prompt" \
  scripts/eval/copilot-design-quality.ts \
  scripts/eval/copilot-quality-battery.ts
# Resultado esperado: al menos 1 línea por archivo
```

**AC-G-3** — El módulo legacy está marcado como deprecated:

```bash
grep -n "@deprecated" lib/ai/system-prompt.ts
# Resultado esperado: al menos 1 línea
```

**AC-G-4** — No quedan referencias huérfanas al módulo legacy desde ningún archivo de
producción:

```bash
grep -rn "from.*lib/ai/system-prompt\|from.*@/lib/ai/system-prompt" \
  app/ lib/ components/
# Resultado esperado: sin output (0 líneas)
```

---

## Problema SEED — Sembrado de la Base de Conocimiento RAG

### Documentos a sembrar

| Ruta del archivo fuente | Título en BD | Categoría | Descripción |
|------------------------|--------------|-----------|-------------|
| `scripts/docs/zonas-triathlon.md` | `Zonas de Intensidad en Triatlón — Sistema Z1-Z8` | `zonas` | Sistema de 8 zonas: rangos FTP/FC/ritmo, adaptaciones fisiológicas, duración de series |
| `scripts/docs/objetivos-catalogo.md` | `Objetivos del Catálogo de Entrenos — Definición y Uso` | `periodizacion` | 5 objective_code con reglas de diseño y tabla por fase |
| `scripts/docs/escaleras-peldanos.md` | `Escaleras de Peldaños — Doctrina Fraccionado→Continuo` | `material_tecnico` | Doctrina de escaleras de densidad con ejemplos y notación |

### Prerrequisito: migración aplicada

La migración `supabase/migrations/20250623120000_knowledge_base.sql` debe estar
aplicada antes de ejecutar el seed. Verificar con:

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('knowledge_documents', 'knowledge_chunks');
-- Resultado esperado: 2 filas
```

### Comando exacto de seed

```bash
npm run seed:knowledge
```

Que ejecuta (expandido):

```bash
npx dotenvx run -f .env.local -- npx tsx scripts/seed-knowledge-base.ts
```

Variables de entorno requeridas en `.env.local`:
- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

### Criterios de aceptación (verificables con SQL)

**AC-SEED-1** — Los tres documentos están indexados:

```sql
SELECT title, category, id
FROM knowledge_documents
WHERE category IN ('zonas', 'periodizacion', 'material_tecnico')
ORDER BY category;
-- Resultado esperado: 3 filas, una por categoría
```

**AC-SEED-2** — Cada documento tiene chunks con embeddings:

```sql
SELECT kd.title, COUNT(kc.id) AS chunks
FROM knowledge_documents kd
JOIN knowledge_chunks kc ON kc.document_id = kd.id
WHERE kd.category IN ('zonas', 'periodizacion', 'material_tecnico')
GROUP BY kd.title
ORDER BY kd.title;
-- Resultado esperado: 3 filas, cada una con chunks > 0
```

**AC-SEED-3** — Todos los chunks tienen embedding no nulo:

```sql
SELECT COUNT(*) AS sin_embedding
FROM knowledge_chunks kc
JOIN knowledge_documents kd ON kd.id = kc.document_id
WHERE kd.category IN ('zonas', 'periodizacion', 'material_tecnico')
  AND kc.embedding IS NULL;
-- Resultado esperado: 0
```

### Advertencia de idempotencia

El script es idempotente con clave `(title, category)`:

- Segunda ejecución con el **mismo** `(title, category)`: elimina los chunks existentes
  y los regenera. **Seguro.**
- Segunda ejecución con el mismo `title` pero **diferente** `category`: crea un
  documento duplicado. **No seguro.** Si se cambia la categoría de un documento:
  1. Borrar la fila antigua de `knowledge_documents` (cascade elimina sus chunks):
     ```sql
     DELETE FROM knowledge_documents WHERE title = '<título>' AND category = '<categoría_antigua>';
     ```
  2. Ejecutar `npm run seed:knowledge`.
