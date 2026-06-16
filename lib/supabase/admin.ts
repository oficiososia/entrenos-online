import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

/**
 * Service-role Supabase client for trusted server-side "admin actions".
 *
 * Bypasses RLS and the `authenticated` role's tight statement_timeout, so it's
 * the right tool for deterministic internal writes that would otherwise be
 * throttled per-row under a coach session (e.g. seeding microcycle_plan_volume
 * after a macro accept). The service-role key is a secret: use ONLY in server
 * code, NEVER expose it to the client, and ONLY after an ownership/authz check.
 *
 * Returns `null` when SUPABASE_SERVICE_ROLE_KEY is not configured (it's optional
 * per docs/DEPLOY.md) so callers can degrade gracefully to the SSR client.
 */
export function createAdminClient() {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !key) return null;
  return createClient<Database>(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
