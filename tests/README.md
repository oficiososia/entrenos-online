# Batería de tests — Entrenos Online

Dos baterías independientes:

| Batería | Tooling | Propósito |
|---------|---------|-----------|
| **Unit** | Vitest + jsdom | Helpers puros (`lib/format`, `lib/ai/pricing`, schemas zod, `lib/library/types`). Sin DB, sin red. |
| **E2E** | Playwright (chromium) | Flujos de usuario reales contra el dev server. |

---

## 1. Unit tests (Vitest)

Sin prerrequisitos. Cubren:

- `lib/format.test.ts` — `formatDuration`, `formatPace`, `formatCyclingPower`, `formatVolume`, `formatDays`, `eventTypeLabel`, `disciplineLabel`.
- `lib/ai/pricing.test.ts` — `computeCost` (incluye descuento prompt cache, modelos GPT-5/Sonnet), `computeWhisperCost`, integridad de `MODEL_PRICING`.
- `lib/schemas.test.ts` — `signInSchema`, `signUpSchema`, `workoutInsertSchema`, `workoutUpdateSchema`, `athleteCreateSchema`, `periodizationCreateSchema`, `assignmentCreateSchema`.
- `lib/library/types.test.ts` — `CONTENT_TYPE_DEFAULT`, `CONTENT_TYPE_VALUES`, `GROUP_BY_DEFAULT`, `GROUP_BY_VALUES`.

Ejecución:

```bash
npm run test           # run único
npm run test:watch     # modo watch
```

---

## 2. E2E tests (Playwright)

Cubren los flujos críticos del MVP v1:

| Spec | Cubre | Tag |
|------|-------|-----|
| `auth.spec.ts` | Redirect sin sesión, copy /login, logout | parcial `@auth-required` |
| `library.spec.ts` | Total global, toggles content type (main/warmup/cooldown/sessions), toggle group-by, filtro disciplina, dialog Nuevo workout | `@auth-required` |
| `periodization.spec.ts` | Lista, detalle con timeline, botón `+` día abre sheet de 2 tabs | `@auth-required` |
| `chat.spec.ts` | Empty state + starter prompts, prefill composer, mensaje real | `@auth-required` + `@ai-required` (uno) |
| `sessions-builder.spec.ts` | `/sessions/new` con 3 slots, validación al guardar vacío | `@auth-required` |
| `usage-viewer.spec.ts` | `/usage` renderiza, toggle de rango cambia URL | `@auth-required` |

### Prerrequisitos

1. **Dev server corriendo**: `npm run dev` en otra terminal (puerto 3000).
2. **Datos de BD**: el atleta "Miguel", la periodización "Vichy 2026" y los 2374 workouts sembrados deben existir. Si no, los specs marcados `@auth-required` se skippean o fallan asserts específicos.
3. **Usuario de tests autenticado**. Tres estrategias (elige una):

   **A. storageState pre-grabado (recomendado, una vez)**
   - Loguéate en el navegador como coach de tests vía magic-link.
   - Exporta el state: `npx playwright codegen --save-storage=tests/.auth/coach.json`.
   - Añade en `playwright.config.ts` dentro de `use`: `storageState: 'tests/.auth/coach.json'`.
   - `tests/.auth/` está fuera del repo (gitignore).

   **B. Variables de entorno con sign-in por password**
   - Sólo si el usuario test tiene password en `auth.users` (vía SQL admin o `auth.admin.updateUserById`).
   - `export E2E_USER_EMAIL=coach-test@... E2E_USER_PASSWORD=...`
   - Los specs con `@auth-required` detectarán las envs y NO se skippearán.

   **C. service_role JWT directo (CI)**
   - TODO — generar access_token con la admin API y setearlo como cookie en un `global-setup`. No implementado aún.

4. **Tests IA**: ejecutar `RUN_AI_TESTS=true` para no skippear los tests `@ai-required` (cuestan crédito OpenAI).

### Ejecución

```bash
# Toda la suite (skippea auth-required si no hay envs)
npm run test:e2e

# UI interactiva
npm run test:e2e:ui

# Sólo tests sin auth (smoke público)
npx playwright test --grep-invert "@auth-required|@ai-required"

# Excluir solo los caros de IA
npx playwright test --grep-invert "@ai-required"
```

### Variables de entorno (resumen)

```bash
E2E_BASE_URL=http://localhost:3000   # opcional, default localhost:3000
E2E_USER_EMAIL=...                   # habilita @auth-required vía password sign-in
E2E_USER_PASSWORD=...
RUN_AI_TESTS=true                    # habilita @ai-required (gasta $)
```

### Instalar navegadores Playwright (primera vez)

```bash
npx playwright install chromium
```

---

## 3. Notas de diseño

- **Selectores robustos**: `getByRole`, `getByText` con regex. Evitar selectores CSS frágiles.
- **AAA**: cada test tiene comentarios `// Arrange / Act / Assert` cuando aporta claridad.
- **No mutamos datos sin limpiar**: ningún spec crea workouts/atletas/periodizaciones nuevos. Los tests son read-only sobre la BD semilla.
- **TS estricto, sin `any`**. Lint pasa.
