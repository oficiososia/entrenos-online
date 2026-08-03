# docs/bd — Capa semántica de la BD para agentes (MCP/LLM)

Esta carpeta existe para que un modelo conectado por MCP (o un dev nuevo) entienda la BD de
Supabase (proyecto `nlxoxzvtykvjuzbwkubs`) **sin ingeniería inversa**. Es el F0 del plan
`docs/specs/autoria-directa-entrenador/review-3-en-vivo-y-mcp.md` §4.3.

| Fichero | Qué contiene |
| --- | --- |
| [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) | Las ~57 tablas por dominio: propósito, columnas clave, FKs, RLS por rol, valores de dominio. |
| [`JSONB_SCHEMAS.md`](JSONB_SCHEMAS.md) | Esquema + ejemplo real (de fixtures/tipos, nunca de datos de producción) de cada columna JSONB opaca. |
| [`RPC_REFERENCE.md`](RPC_REFERENCE.md) | Cada función SQL: firma, params (con el JSONB esperado), retorno, errores y desde dónde la llama el código. |
| [`MCP.md`](MCP.md) | El servidor MCP PROPIO de dominio (app/api/mcp): cómo conectarse, catálogo de tools, postura de seguridad (lectura + propuesta, propone-no-pisa). |
| `supabase/migrations/20260802140000_comment_on_core_tables.sql` | `COMMENT ON` para que el MCP oficial de Supabase transmita esta semántica en `list_tables`. |

**Mantenimiento**: toda migración que añada tabla, columna opaca o RPC debe (1) llevar su
`COMMENT ON` en la propia migración y (2) actualizar el fichero correspondiente de esta carpeta.
Fuente de verdad del estado actual: la BD remota (`information_schema`), no `lib/database.types.ts`
(ver divergencias documentadas en `DATABASE_SCHEMA.md` §0).
