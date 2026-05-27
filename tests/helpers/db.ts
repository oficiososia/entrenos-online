/**
 * Helpers para preparar/limpiar datos desde tests E2E.
 *
 * En esta v1 NO implementamos un cliente Postgres directo desde Playwright
 * para evitar dependencias extra. Las opciones son:
 *
 * 1. Usar el cliente Supabase de la propia app vía endpoint dev-only
 *    (ej. `/api/dev/seed`) que el agente de tests llama por HTTP. Pendiente.
 *
 * 2. Llamar al MCP `supabase.execute_sql` desde el agente que ejecuta los
 *    tests (no desde Playwright). El agente C puede pre-poblar la BD vía
 *    MCP antes de lanzar `npx playwright test`.
 *
 * 3. Asumir que la BD ya tiene los datos del MVP (1 atleta Miguel, 1
 *    periodización Vichy 2026, 2374 workouts, plantillas seed). Los specs
 *    actuales asumen este escenario.
 */

export const TEST_DATA = {
  /** Atleta "Miguel" sembrado a mano por Borja en la BD. */
  athleteName: "Miguel",
  /** Periodización IM Vichy 2026 (UUID concreto desconocido, busca por nombre). */
  periodizationName: "Vichy",
  /** Total esperado de workouts en /library. */
  expectedTotalWorkouts: 2374,
  /** Nº de plantillas warmup del seed. */
  expectedWarmupTemplates: 9,
  /** Nº de plantillas cooldown del seed. */
  expectedCooldownTemplates: 6,
} as const;
