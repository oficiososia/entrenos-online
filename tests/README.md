# Batería de tests — Entrenos Online

> Revisado 2026-10-11: `lib/library/types.test.ts` se borró en `d8e2e69` y sale de la lista;
> la lista de unit tests de §1 es una muestra (hoy hay 413 ficheros `*.test.ts(x)`
> versionados), no el inventario.

Dos baterías independientes:

| Batería | Tooling | Propósito |
|---------|---------|-----------|
| **Unit** | Vitest + jsdom | Helpers puros (`lib/format`, `lib/ai/pricing`, schemas zod…). Sin DB, sin red. |
| **E2E** | Playwright (chromium) | Flujos de usuario reales contra el dev server, incluida la feature IA + voz. |

---

## 1. Unit tests (Vitest)

Sin prerrequisitos. Cubren:

- `lib/format.test.ts` — `formatDuration`, `formatPace`, `formatCyclingPower`, `formatVolume`, `formatDays`, `eventTypeLabel`, `disciplineLabel`.
- `lib/ai/pricing.test.ts` — `computeCost`, `computeWhisperCost`, integridad de `MODEL_PRICING`.
- `lib/schemas.test.ts` — schemas zod de auth, workout, athlete, periodization, assignment.

```bash
npm run test           # run único
npm run test:watch     # modo watch
```

---

## 2. E2E tests (Playwright)

### Tags

| Tag | Qué significa | Cuesta dinero |
|-----|---------------|---------------|
| _(sin tag)_ | Público (redirect sin sesión, copy de /login) | No |
| `@flow` | Flujo con **mocks** de `/api/voice` y `/api/chat`. Verifica voz→IA→ProposalCard sin micrófono, sin Whisper y sin tokens. Necesita auth (storageState). | **No** |
| `@auth-required` | Necesita usuario test logueado (storageState). | No |
| `@ai-required` | Llama a **GPT-5 real**. Requiere `RUN_AI_TESTS=true`. | **Sí** |

> Un test puede llevar varios tags en su título (p.ej. `@flow @auth-required`).

### Specs

| Spec | Cubre |
|------|-------|
| `auth.spec.ts` | Redirect sin sesión, copy /login, logout |
| `library.spec.ts` | Total global, toggles content type, group-by, filtro disciplina, dialog nuevo workout |
| `periodization.spec.ts` | Lista, detalle con timeline, botón `+` abre sheet |
| `sessions-builder.spec.ts` | `/sessions/new` con 3 slots, validación al guardar vacío |
| `usage-viewer.spec.ts` | `/usage` renderiza, toggle de rango cambia URL |

### Qué cuenta: la de PRUEBA (24-oct-2026)

> **Para verificar en pantalla usad `tests/.auth/coach-prueba.json`;
> `tests/.auth/coach.json` es la cuenta REAL del entrenador y no se usa.**

Lo decide un solo sitio, `tests/helpers/cuenta.ts`:

| `E2E_CUENTA` | cuenta | sesión | credenciales para re-loguear |
|---|---|---|---|
| _(sin poner)_ = `prueba` | `entrenador.prueba@entrenos.test`, rol `'prueba'` | `tests/.auth/coach-prueba.json` | `E2E_TEST_COACH_EMAIL`/`E2E_TEST_COACH_PASSWORD` de `.env.local` (de ahí se leen SOLO esas dos) |
| `real` | la del entrenador | `tests/.auth/coach.json` | `E2E_USER_EMAIL`/`E2E_USER_PASSWORD` de `.env.test` |

La cuenta de prueba y sus datos (todos inventados) los crea
`npm run entrenador:prueba -- --apply` (`scripts/crear-entrenador-de-prueba.ts`):
«Grupo de prueba» con Ana, Luis, Carla (lesión con etapas) y Marta, su temporada
(Base con mini semana + Construcción), huecos, «Aplicar» y tres semanas de Libres
«de TP» con distancia, lo pasado hecho. Su rol LEE la biblioteca compartida pero
NO la escribe (la RLS de la biblioteca pide `'coach'`): con esta cuenta, lo que
escribe en la biblioteca —guardar en el catálogo, editar la estructura de un
entreno asignado, que hace una copia en `workouts`— falla a propósito. Sus
atletas son `is_test`: en `/athletes` se ven con `?testAthletes=1` (en la página
del grupo, siempre).

**Atletas con usuario (la APP DEL ATLETA).** El mismo script da usuario a Carla
(`carla.prueba@entrenos.test`) y a Ana (`ana.prueba@entrenos.test`): creados ya
confirmados por la API de administración, enlazados a su ficha por
`handle_new_user` (por el email) y con sus credenciales SOLO en los `.env.local`
de este repo y de `entrenos-atleta` (`E2E_TEST_ATHLETE_EMAIL`/`_PASSWORD` para
Carla, `E2E_TEST_ATHLETE_2_*` para Ana). En la app del atleta, su arnés graba la
sesión de Carla en `tests/.auth/atleta-prueba.json` (ver su `tests/README.md`):
con ella los agentes escriben COMO EL ATLETA (feedback, dolor, mensajes…) y lo
ven aquí, con `coach-prueba.json`, como su entrenador. `--check` comprueba la RLS
de los dos atletas además de la del entrenador; `--clean` borra también sus usuarios.

Grabar (o regrabar) la sesión, con el servidor en marcha:

```bash
npx playwright test --project=setup        # lee las credenciales de .env.local
npx playwright test tests/e2e/devtest-crawl.spec.ts --project=chromium
```

### Estrategia de auth (Opción A — login vía UI)

`playwright.config.ts` define dos proyectos con **project dependencies**:

1. `setup` → corre `tests/auth.setup.ts`: navega a `/login`, hace login con
   las credenciales de la cuenta (arriba), espera el redirect a `/dashboard` y
   guarda el `storageState` en su fichero (`coach-prueba.json` por defecto).
2. `chromium` → depende de `setup` y reutiliza ese storageState, así que **todos
   los specs arrancan ya autenticados**.

Si NO hay credenciales, `setup` genera un storageState vacío válido y los specs
`@auth-required` / `@flow` se **autoskippean** (no fallan).

`tests/.auth/` está en `.gitignore` (contiene cookies de sesión).

#### Cómo se valida la sesión pre-grabada (afirmativa, no por descarte)

`tests/helpers/session-probe.ts`, que comparten `auth.setup.ts`, `auth.teardown.ts`
y el crawl de salud:

1. **Sin navegar** — ¿las cookies `sb-*` guardadas sirven para el `baseURL` del
   run? Una cookie de dominio `localhost` no viaja a `vercel.app`: descarte
   inmediato y el setup FALLA diciendo el dominio y el `baseURL`.
2. **Navegando** — se exige ver una señal que solo existe autenticado
   (`#app-sidebar` o `[aria-label="Menú de cuenta"]`, que monta
   `app/(app)/layout.tsx` tras resolver `supabase.auth.getUser()`). Nunca se
   concluye «hay sesión» por no haber acabado en `/login`.

Por qué: hasta el 2026-09-21 la comprobación era «no acabé en /login», leída en
el `commit` de la navegación. `/dashboard` responde 200 con un shell (en
producción cacheado) y el `redirect("/login")` llega DESPUÉS, así que el setup
daba por buena una sesión BASURA — y el crawl recorrió 22 rutas sin autenticar
devolviendo 0 hallazgos.

### Mocks (cómo los `@flow` no gastan dinero)

`tests/helpers/mocks.ts`:

- `mockVoiceTranscribe(page)` → intercepta `POST /api/voice/transcribe` y
  devuelve `{ text, duration_ms }` fijo. Evita micrófono + Whisper.
- `mockChatStream(page, events)` → intercepta `POST /api/chat` y responde con un
  **UIMessageStream SSE pregrabado** (`data: {json}\n\n`), idéntico en forma al
  que produce `streamText().toUIMessageStreamResponse()`. Builders disponibles:
  - `textOnlyEvents(text)` — respuesta de solo texto (resumen).
  - `singleProposalEvents(fixture)` — texto + tool `propose_assignment` → render de `ProposalCard`.
  - `batchProposalEvents(fixture)` — texto + tool `propose_microcycle_plan` → render de `ProposalBatchCard`.

**Decisión `@flow` vs `@ai-required`:** los 5 escenarios se cubren como `@flow`
(mock, coste 0) verificando el render del flujo hasta la card de propuesta. NO
pulsan "Aceptar" porque eso dispara una **server action** real que muta la BD.
La aceptación end-to-end real + las llamadas reales a GPT-5 viven en los 5
`@ai-required`, que solo corren con `RUN_AI_TESTS=true`.

### Variables de entorno

Crea `.env.test` a partir de la plantilla de abajo (el archivo
`.env.test.example` **no se puede commitear** por restricciones del entorno;
usa esta plantilla). Playwright **no** carga `.env.test` automáticamente: expórtalas.

```bash
# --- .env.test (NO commitear) ---
E2E_BASE_URL=http://localhost:3000          # o https://entrenos-online.vercel.app para smoke en prod
E2E_USER_EMAIL=miguelbenito2003@gmail.com
E2E_USER_PASSWORD=...                        # password del coach en Supabase Auth
# RUN_AI_TESTS=true                          # solo para @ai-required (gasta $); el script test:e2e:ai ya lo pone
# SUPABASE_SERVICE_ROLE_KEY=...              # opcional, habilita cleanup (bypassa RLS). NO commitear.
# E2E_COACH_USER_ID=9388b85d-83e4-49c9-8627-af64c789cb37   # defaults ya en tests/helpers/db.ts
# E2E_ATHLETE_ID=f9c80290-70b2-4c30-8bfd-158a38746fd5
# E2E_PERIODIZATION_ID=54104a15-cb37-4edf-a1f6-3c27d6087576
```

Cargar las envs antes de correr:

```bash
# bash / zsh
export $(grep -v '^#' .env.test | xargs)

# PowerShell
Get-Content .env.test | Where-Object { $_ -and $_ -notmatch '^\s*#' } | ForEach-Object {
  $k,$v = $_ -split '=',2; [Environment]::SetEnvironmentVariable($k.Trim(), $v.Trim())
}
```

### Ejecución

```bash
# Instalar navegadores (primera vez)
npx playwright install chromium

# Listar los tests sin ejecutarlos
npm run test:e2e:list

# Toda la suite (skippea auth-required/flow si no hay credenciales)
npm run test:e2e

# Solo los flujos baratos con mock (necesita credenciales para el storageState)
npm run test:e2e:flows

# Solo los tests de IA real (GASTAN crédito OpenAI; pone RUN_AI_TESTS=true)
npm run test:e2e:ai

# Excluir los caros de IA
npx playwright test --grep-invert "@ai-required"

# Solo tests públicos sin sesión
npx playwright test --grep-invert "@auth-required|@ai-required|@flow"
```

### Cleanup de datos (idempotente)

`tests/helpers/db.ts` expone `cleanupTestProposals(userId)`,
`cleanupTestSessions(userId)` y `cleanupAll(userId)`. Usan un cliente
`service_role` (bypassa RLS) **solo si** `SUPABASE_SERVICE_ROLE_KEY` está
presente; si falta, devuelven `{ skipped: true }` con aviso en vez de fallar.
Borran únicamente propuestas `pending` y sesiones `kind='session'` del coach
(nunca plantillas ni catálogo).

---

## 3. Notas de diseño

- **Selectores robustos**: `getByRole`, `getByLabel`, `getByText` con regex.
- **TS estricto, sin `any`**.
- Los `@flow` no mutan la BD; los `@ai-required` sí (y por eso conviene correr
  un cleanup después si se ejecutan a menudo).
