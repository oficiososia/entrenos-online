/**
 * Cliente de Supabase para el navegador (anon key). Lo usa
 * `components/messages/use-messages-realtime.ts`.
 */
import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
