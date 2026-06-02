import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Helpers para preparar/limpiar datos desde tests E2E.
 *
 * Cleanup idempotente vía service_role (bypassa RLS). Solo se activa si
 * `SUPABASE_SERVICE_ROLE_KEY` está presente en el entorno (NO commitear; va en
 * `.env.test`). Si falta, las funciones devuelven `{ skipped: true }` y el test
 * que las invoque debe avisar/skip en vez de fallar.
 *
 * Estos helpers borran SOLO datos que los tests crean (proposals pending,
 * sessions kind='session'), nunca las plantillas seed ni el catálogo.
 */

/* -------------------------------------------------------------------------- */
/* Constantes de datos de prueba                                              */
/* -------------------------------------------------------------------------- */

export const TEST_DATA = {
  /** Atleta "Miguel" sembrado a mano en la BD. */
  athleteName: "Miguel",
  /** Periodización de prueba (busca por nombre o usa TEST_IDS). */
  periodizationName: "Pretemporada Triatlón Olímpico 2026",
  /** Total esperado de workouts en /library. */
  expectedTotalWorkouts: 2374,
  /** Nº de plantillas warmup del seed. */
  expectedWarmupTemplates: 9,
  /** Nº de plantillas cooldown del seed. */
  expectedCooldownTemplates: 6,
} as const;

/**
 * IDs reales del entorno de prueba (confirmados por el coach). Se pueden
 * sobrescribir vía env para apuntar a otra cuenta sin tocar el código.
 */
export const TEST_IDS = {
  coachUserId:
    process.env["E2E_COACH_USER_ID"] ??
    "9388b85d-83e4-49c9-8627-af64c789cb37",
  athleteId:
    process.env["E2E_ATHLETE_ID"] ??
    "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  periodizationId:
    process.env["E2E_PERIODIZATION_ID"] ??
    "54104a15-cb37-4edf-a1f6-3c27d6087576",
} as const;

/* -------------------------------------------------------------------------- */
/* Cliente service_role (opcional)                                            */
/* -------------------------------------------------------------------------- */

export interface CleanupResult {
  skipped: boolean;
  deleted?: number;
  reason?: string;
}

const SKIPPED: CleanupResult = {
  skipped: true,
  reason:
    "SUPABASE_SERVICE_ROLE_KEY ausente: cleanup omitido. Configúralo en .env.test.",
};

/** Devuelve un cliente admin (service_role) o null si faltan las envs. */
export function getServiceClient(): SupabaseClient | null {
  const url =
    process.env["NEXT_PUBLIC_SUPABASE_URL"] ??
    process.env["SUPABASE_URL"];
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function serviceClientAvailable(): boolean {
  return getServiceClient() !== null;
}

/* -------------------------------------------------------------------------- */
/* Cleanup helpers                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Borra las propuestas pendientes (`ai_workout_proposals.status = 'pending'`)
 * del coach indicado. Idempotente.
 */
export async function cleanupTestProposals(
  userId: string = TEST_IDS.coachUserId,
): Promise<CleanupResult> {
  const supabase = getServiceClient();
  if (!supabase) return SKIPPED;

  const { data, error } = await supabase
    .from("ai_workout_proposals")
    .delete()
    .eq("user_id", userId)
    .eq("status", "pending")
    .select("id");

  if (error) {
    return { skipped: false, reason: error.message, deleted: 0 };
  }
  return { skipped: false, deleted: data?.length ?? 0 };
}

/**
 * Borra las sesiones compuestas (`workout_sessions.kind = 'session'`) creadas
 * por el coach. NO toca plantillas (owner_user_id NULL) ni el catálogo.
 * Idempotente.
 */
export async function cleanupTestSessions(
  userId: string = TEST_IDS.coachUserId,
): Promise<CleanupResult> {
  const supabase = getServiceClient();
  if (!supabase) return SKIPPED;

  const { data, error } = await supabase
    .from("workout_sessions")
    .delete()
    .eq("owner_user_id", userId)
    .eq("kind", "session")
    .select("id");

  if (error) {
    return { skipped: false, reason: error.message, deleted: 0 };
  }
  return { skipped: false, deleted: data?.length ?? 0 };
}

/** Ejecuta todos los cleanups. Útil en `afterAll`. */
export async function cleanupAll(
  userId: string = TEST_IDS.coachUserId,
): Promise<{ proposals: CleanupResult; sessions: CleanupResult }> {
  const [proposals, sessions] = await Promise.all([
    cleanupTestProposals(userId),
    cleanupTestSessions(userId),
  ]);
  return { proposals, sessions };
}
