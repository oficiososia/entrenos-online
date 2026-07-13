/**
 * regen-foto.ts — Regenera la foto de una periodización (overwrite) con el motor
 * ya corregido (rampa progresiva intra-mesociclo). Utilidad puntual de demo/QA.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/regen-foto.ts
 */
import { createClient } from "@supabase/supabase-js";
import { fillFotoGridCore } from "@/lib/periodization/foto-fill-core";

const PERIO = process.env.REGEN_PERIO ?? "513b3c97-fa0e-4e7f-8de2-ec39780a18c8";
const COACH = process.env.REGEN_COACH ?? "9388b85d-83e4-49c9-8627-af64c789cb37";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await fillFotoGridCore(supabase as any, PERIO, "overwrite", COACH);
  console.log("[regen-foto]", JSON.stringify(res, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("[regen-foto] FAILED", e);
    process.exit(1);
  });
