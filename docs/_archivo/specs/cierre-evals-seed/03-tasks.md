# Tareas: Cierre de Evals y Seed de Base de Conocimiento

## Grupo G — Limpieza de Evals

### G-1: Actualizar copilot-design-quality.ts

**Descripción**: Sustituir la importación de `SYSTEM_PROMPT` por `LIBRARY_AGENT_SYSTEM_PROMPT`
y actualizar la llamada en `generateText`.

**Archivos afectados**:
- `scripts/eval/copilot-design-quality.ts`

**Cambio**:

```diff
- import { SYSTEM_PROMPT } from "@/lib/ai/system-prompt";
+ import { LIBRARY_AGENT_SYSTEM_PROMPT } from "@/lib/ai/library-agent-prompt";
```

En la llamada a `generateText` (línea 67):

```diff
-   system: SYSTEM_PROMPT,
+   system: LIBRARY_AGENT_SYSTEM_PROMPT,
```

**Verificación**:

```bash
grep -n "SYSTEM_PROMPT\|system-prompt" scripts/eval/copilot-design-quality.ts
# Resultado esperado: sin output
grep -n "LIBRARY_AGENT_SYSTEM_PROMPT" scripts/eval/copilot-design-quality.ts
# Resultado esperado: al menos 2 líneas (import + uso)
```

**Dependencias**: ninguna.

---

### G-2: Actualizar copilot-quality-battery.ts

**Descripción**: Sustituir la importación de `SYSTEM_PROMPT` por `LIBRARY_AGENT_SYSTEM_PROMPT`
y actualizar la llamada en `designFamily`.

**Archivos afectados**:
- `scripts/eval/copilot-quality-battery.ts`

**Cambio**:

```diff
- import { SYSTEM_PROMPT } from "@/lib/ai/system-prompt";
+ import { LIBRARY_AGENT_SYSTEM_PROMPT } from "@/lib/ai/library-agent-prompt";
```

En la función `designFamily` (línea 91):

```diff
-   system: SYSTEM_PROMPT,
+   system: LIBRARY_AGENT_SYSTEM_PROMPT,
```

**Verificación**:

```bash
grep -n "SYSTEM_PROMPT\|system-prompt" scripts/eval/copilot-quality-battery.ts
# Resultado esperado: sin output
grep -n "LIBRARY_AGENT_SYSTEM_PROMPT" scripts/eval/copilot-quality-battery.ts
# Resultado esperado: al menos 2 líneas (import + uso)
```

**Dependencias**: ninguna.

---

### G-3: Deprecar lib/ai/system-prompt.ts

**Descripción**: Añadir comentarios `@deprecated` en las exportaciones públicas del módulo
legacy para que los IDEs y la documentación indiquen que no debe usarse en código nuevo.

**Archivos afectados**:
- `lib/ai/system-prompt.ts`

**Cambio** — añadir bloque JSDoc antes de `buildSystemPrompt` y `SYSTEM_PROMPT`:

```diff
+ /**
+  * @deprecated Use buildLibraryAgentPrompt, buildPlanningAgentPrompt, or
+  * buildModificationAgentPrompt from their respective modules.
+  * This module is legacy and will be removed in a future sprint.
+  */
  export function buildSystemPrompt(
```

```diff
+ /** @deprecated Use LIBRARY_AGENT_SYSTEM_PROMPT or PLANNING_AGENT_SYSTEM_PROMPT instead. */
  export const SYSTEM_PROMPT = BASE_SYSTEM_PROMPT;
```

**Verificación**:

```bash
grep -n "@deprecated" lib/ai/system-prompt.ts
# Resultado esperado: 2 líneas (una por exportación)
```

**Dependencias**: ninguna. Se puede hacer en paralelo con G-1 y G-2.

---

### G-4: Verificación final — sin referencias huérfanas en producción

**Descripción**: Comprobar que ningún archivo de producción importa el módulo legacy
tras los cambios anteriores.

**Archivos afectados**: ninguno (solo comprobación).

**Verificación**:

```bash
grep -rn "from.*lib/ai/system-prompt\|from.*@/lib/ai/system-prompt" app/ lib/ components/
# Resultado esperado: sin output (0 líneas)
```

Si hay salida inesperada, revisar qué archivo quedó con la importación y actualizarlo
al módulo correcto.

**Dependencias**: G-1, G-2, G-3 deben estar completas.

---

## Grupo SEED — Sembrado de la Base de Conocimiento

### SEED-1: Verificar que la migración está aplicada

**Descripción**: Confirmar que las tablas `knowledge_documents` y `knowledge_chunks`
existen en el proyecto Supabase antes de ejecutar el seed.

**Archivos afectados**: ninguno.

**Verificación** (ejecutar en Supabase SQL Editor o con `psql`):

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('knowledge_documents', 'knowledge_chunks');
-- Resultado esperado: 2 filas
```

Si no existen las tablas, aplicar la migración primero:

```bash
# Opción A — CLI Supabase local
supabase db push

# Opción B — aplicar manualmente el archivo
# supabase/migrations/20250623120000_knowledge_base.sql
```

**Dependencias**: ninguna.

---

### SEED-2: Ejecutar el seed de conocimiento

**Descripción**: Sembrar los tres documentos de metodología en las tablas
`knowledge_documents` y `knowledge_chunks` con sus embeddings.

**Archivos afectados**: ninguno en el repo (modifica la base de datos).

**Comando**:

```bash
npm run seed:knowledge
```

Prerrequisitos:
- `.env.local` con `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`
- Tablas `knowledge_documents` y `knowledge_chunks` existentes (SEED-1)

**Salida esperada** (éxito):

```
Seeding 3 knowledge base documents...

 Processing: "Zonas de Intensidad en Triatlón — Sistema Z1-Z8"
   ...
   ✅ Indexed N chunks for "Zonas de Intensidad en Triatlón — Sistema Z1-Z8" (category: zonas)

 Processing: "Objetivos del Catálogo de Entrenos — Definición y Uso"
   ...
   ✅ Indexed N chunks for "Objetivos del Catálogo de Entrenos — Definición y Uso" (category: periodizacion)

 Processing: "Escaleras de Peldaños — Doctrina Fraccionado→Continuo"
   ...
   ✅ Indexed N chunks for "Escaleras de Peldaños — Doctrina Fraccionado→Continuo" (category: material_tecnico)

Done! 3 documents indexed into the knowledge base.
```

**Dependencias**: SEED-1.

---

### SEED-3: Verificar el resultado en la base de datos

**Descripción**: Confirmar con SQL que los tres documentos están indexados y todos los
chunks tienen embeddings.

**Archivos afectados**: ninguno.

**Verificaciones** (ejecutar en Supabase SQL Editor):

```sql
-- AC-SEED-1: los 3 documentos existen
SELECT title, category
FROM knowledge_documents
WHERE category IN ('zonas', 'periodizacion', 'material_tecnico')
ORDER BY category;
-- Resultado esperado: 3 filas

-- AC-SEED-2: cada documento tiene chunks
SELECT kd.title, COUNT(kc.id) AS chunks
FROM knowledge_documents kd
JOIN knowledge_chunks kc ON kc.document_id = kd.id
WHERE kd.category IN ('zonas', 'periodizacion', 'material_tecnico')
GROUP BY kd.title
ORDER BY kd.title;
-- Resultado esperado: 3 filas, cada una con chunks > 0

-- AC-SEED-3: sin embeddings nulos
SELECT COUNT(*) AS sin_embedding
FROM knowledge_chunks kc
JOIN knowledge_documents kd ON kd.id = kc.document_id
WHERE kd.category IN ('zonas', 'periodizacion', 'material_tecnico')
  AND kc.embedding IS NULL;
-- Resultado esperado: 0
```

**Dependencias**: SEED-2.

---

## Orden de ejecución recomendado

```
SEED-1                     (verificar migración — sin dependencias)
├── SEED-2                 (ejecutar seed — requiere SEED-1)
│   └── SEED-3             (verificar resultado — requiere SEED-2)

G-1, G-2, G-3              (pueden hacerse en paralelo — sin dependencias entre ellas)
└── G-4                    (verificación final — requiere G-1, G-2, G-3)
```

Los grupos G y SEED son independientes entre sí y pueden ejecutarse en cualquier orden
o en paralelo.
