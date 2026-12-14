# Deploy a Vercel — Entrenos Online

> Revisado 2026-10-11: la tabla de variables de entorno se contrastó con las que lee hoy
> `app/` + `lib/` (faltaban once; `SUPABASE_SERVICE_ROLE_KEY` se daba por opcional y está
> vetada en runtime por `lib/supabase/no-service-role-in-runtime.test.ts`). Lo demás no se
> ha re-verificado.

Guía paso a paso para desplegar el proyecto a Vercel.

## Stack relevante

- Next.js 16.2.6 (App Router + Turbopack)
- Supabase SSR (cookies async)
- AI SDK v6 + `@ai-sdk/anthropic` directo (sin Vercel AI Gateway): toda la IA
  con Claude desde el 14-dic-2026 (`lib/ai/model-config.ts`)
- `@ai-sdk/openai` solo para los embeddings del RAG; Whisper directo a OpenAI
- Vercel Analytics (`@vercel/analytics`) ya instalado

## Archivo de configuración

Hoy el proyecto usa **`vercel.json`** (formato legacy estable) con:

- `framework: "nextjs"`
- `buildCommand: "npm run build"`
- `installCommand: "npm install"`
- `Cache-Control: public, max-age=31536000, immutable` para `/_next/static/*`

### TODO: migrar a `vercel.ts` (nueva sintaxis tipada)

Cuando se quiera tener config tipada con TypeScript:

```bash
npm install --save-dev @vercel/config
```

Luego reemplazar `vercel.json` por `vercel.ts` en la raíz:

```ts
import { type VercelConfig } from "@vercel/config/v1";

export const config: VercelConfig = {
  framework: "nextjs",
  buildCommand: "npm run build",
  installCommand: "npm install",
  headers: [
    {
      source: "/_next/static/(.*)",
      headers: [
        { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
      ],
    },
  ],
};
```

Borrar `vercel.json` tras confirmar que el build pasa en preview con `vercel.ts`.

---

## 1. Pre-deploy local

```bash
npm install
npm run build
```

El build debe pasar limpio en local antes de deployar. Si falla, fix local primero — no es problema de Vercel.

## 2. Crear proyecto en Vercel

**Team correcto: `Miguel's projects` (team_obef2IJ6ybXDfBaz7Dj9Wjei).** NO usar `OficiososIA's projects`.

### Opción A — CLI (recomendado)

```bash
npm i -g vercel
vercel login
vercel link
# Seleccionar: team Miguel's projects → crear proyecto nuevo "entrenos-online"
```

### Opción B — Dashboard

1. https://vercel.com/new
2. Importar repo de GitHub `entrenos-online`
3. Seleccionar team `Miguel's projects`
4. Framework: Next.js (autodetectado)
5. Build command / Install command: dejar default (los lee de `vercel.json`)

## 3. Environment variables

En Vercel: **Settings → Environment Variables**. Marcar `Production` + `Preview` + `Development` salvo que se indique otra cosa.

| Variable | Scope | Notas |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | All | URL pública del proyecto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | All | Anon key (público, RLS protege) |
| `ANTHROPIC_API_KEY` | All | Server-only. TODA la IA del entrenador: el copiloto (`/api/chat`), los generadores y «Preparar carrera» (`lib/ai/claude.ts`). Sin ella, el copiloto y los generadores fallan con 401 |
| `OPENAI_API_KEY` | All | Server-only. SOLO los embeddings del RAG (`lib/knowledge/embedder.ts`: búsqueda de conocimiento e ingesta) y la voz (`/api/voice/transcribe`, Whisper). Ya no la usa ningún modelo de texto |
| `AI_GATEWAY_API_KEY` | All | Opcional. Si está, la transcripción de voz va primero por el AI Gateway (`lib/ai/voice.ts`); si no, directa a OpenAI |
| `NEXT_PUBLIC_SITE_URL` | All | URL pública de la app para los enlaces absolutos que genera (recuperar contraseña, acciones de bloque y familia de la biblioteca, OAuth de intervals.icu). Si falta: `VERCEL_URL`, y si no, localhost |
| `NEXT_PUBLIC_ATHLETE_APP_URL` | All | URL de la app del atleta (repo aparte) |
| `INTERVALS_ICU_API_KEY` | Production | Clave de entrenador de intervals.icu: es la que publica entrenos hoy |
| `INTERVALS_ICU_CLIENT_ID` | Production | OAuth de intervals.icu (`lib/intervals/`) |
| `MCP_API_TOKEN` · `MCP_COACH_USER_ID` · `MCP_SUPABASE_KEY` | Production | Servidor MCP de dominio (`lib/mcp/config.ts`, `docs/bd/MCP.md`). Sin `MCP_API_TOKEN` la ruta responde 503 |
| `MOTOR_PATH_B_GENERAR` · `MOTOR_HORIZONTE_MATERIALIZACION` | — | Interruptores del motor, apagados por defecto (`lib/periodization/path-b-config.ts`, `doctrina-horizonte.ts`). Encenderlos es un acto deliberado de despliegue; valen `1`/`true`/`on`/`si`. El horizonte también se enciende por plan sin variable: `periodizations.horizonte_activo` (`horizonte-del-plan.ts`) |
| `SWIM_REASONING_EFFORT` | — | Opcional: esfuerzo de razonamiento del generador de natación (`lib/ai/swim-generator.ts`) |
| ~~`SUPABASE_SERVICE_ROLE_KEY`~~ | **Ninguno** | **No se configura.** La app la sacó del runtime en junio y `lib/supabase/no-service-role-in-runtime.test.ts` lo vigila: lo que necesite saltarse la RLS va en una función `SECURITY DEFINER` |

Tras añadir/cambiar env vars: **redeploy** (las env vars se bakean en build).

## 4. Conectar GitHub

- Branch de producción: `main`
- Auto-deploy on push: ✅ habilitado (default de Vercel)
- Preview deploys: cada PR genera un preview URL automático

## 5. Primer deploy

1. Push a una rama feature → Vercel crea preview en `entrenos-online-<hash>-miguels-projects.vercel.app`
2. Merge a `main` → deploy a producción

## 6. Post-deploy checklist

- [ ] Configurar dominio custom si aplica (Settings → Domains)
- [ ] Verificar Vercel Analytics activo (Settings → Analytics → Web Analytics ON)
- [ ] Smoke test de rutas críticas:
  - [ ] `/library` carga ejercicios
  - [ ] `/chat` responde con streaming
  - [ ] `/api/voice/transcribe` acepta audio multipart
  - [ ] `/dashboard` lee de Supabase con sesión
- [ ] **Supabase Auth Allowed Origins**: añadir el dominio Vercel (production + dominios preview wildcard) en Supabase → Auth → URL Configuration

## 7. Troubleshooting

| Síntoma | Causa probable | Fix |
|---|---|---|
| Anthropic devuelve 401 (copiloto, generadores) | `ANTHROPIC_API_KEY` no propagada | Redeploy desde Vercel dashboard (no basta con cambiar env var) |
| OpenAI devuelve 401 (búsqueda de conocimiento, voz) | `OPENAI_API_KEY` no propagada | Igual: redeploy |
| Supabase auth falla en preview | Dominio preview no está en Allowed Origins | Añadir `https://*.vercel.app` o el dominio exacto en Supabase Auth settings |
| Build falla con "module not found" | Dep en `devDependencies` que se usa en runtime | Mover a `dependencies` |
| Build falla con OOM | Heap insuficiente | Añadir env var `NODE_OPTIONS=--max-old-space-size=4096` |
| `/api/voice/transcribe` timeout | Audio largo + límite Hobby 10s | Pasar a Pro (300s) o usar Fluid Compute |
| Cookies de Supabase no persisten | Middleware mal configurado en Edge | Verificar `middleware.ts` y `lib/supabase/server.ts` (cookies async) |

Build logs en: `vercel logs <deployment-url>` o Dashboard → Deployments → Build Logs.
Runtime logs en: Dashboard → Deployments → Functions → Logs.

## 8. Rollback (Rolling Releases, GA junio 2025)

Vercel soporta Rolling Releases nativamente. Para hacer rollback:

### Opción A — Promote previous deployment (instantáneo, sin rebuild)

```bash
vercel rollback           # vuelve al deployment anterior de producción
vercel rollback <url>     # vuelve a un deployment específico
```

Esto re-apunta el alias de producción al deployment anterior. No reconstruye nada — el deployment ya está en frío listo para servir.

### Opción B — Promote un preview validado

```bash
vercel promote <preview-deployment-url>
```

Usar cuando un preview ya pasó QA y queremos mandarlo a producción sin pasar por `main`.

### Opción C — Git revert (más lento, deja history)

```bash
git revert HEAD
git push origin main
```

Trigger nuevo build. Más lento pero deja audit trail en git.

### Opción D — Rolling Release con traffic split

En Vercel Dashboard → Deployments → habilitar Rolling Release para hacer canary:

1. Nuevo deployment recibe X% del tráfico
2. Monitorear error rate / latencia en Observability
3. Aumentar gradualmente al 100% o rollback si hay regresión

Recomendado para cambios de schema, migraciones de DB o features de pago.

---

## Referencias

- [Vercel — Next.js framework](https://vercel.com/docs/frameworks/full-stack/nextjs)
- [Vercel — Rolling Releases](https://vercel.com/docs/rolling-releases)
- [Vercel — Environment Variables](https://vercel.com/docs/environment-variables)
- [Supabase — Auth URL Configuration](https://supabase.com/docs/guides/auth/redirect-urls)
