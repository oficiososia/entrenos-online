/**
 * Sonda de conexión: qué clave hay y qué se puede leer. Solo lectura.
 */
import { createClient } from "@supabase/supabase-js";

async function main() {
  const names = Object.keys(process.env).filter((k) => /SUPABASE|MCP_/.test(k));
  console.log("Variables presentes:", names.join(", "));

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.MCP_SUPABASE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const cual = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? "SUPABASE_SERVICE_ROLE_KEY"
    : process.env.MCP_SUPABASE_KEY
      ? "MCP_SUPABASE_KEY"
      : "ANON";
  console.log("Usando:", cual, "url ok:", Boolean(url));

  const supa = createClient(url, key, { auth: { persistSession: false } });

  for (const t of ["workouts", "workout_blocks", "workout_families", "workout_assignments"]) {
    const { count, error } = await supa.from(t).select("*", { count: "exact", head: true });
    console.log(`${t}: count=${count} error=${error?.message ?? "-"}`);
  }
}
main();
