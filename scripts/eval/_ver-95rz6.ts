/**
 * SUS ENTRENOS CON `(95%RZ6)`, PARA QUE LOS JUZGUE ÉL.
 *
 * Pidió verlos: *«enséñame algún entreno para juzgar»*. Esto los saca tal como
 * están en la base, con la celda en la que viven y con lo que el intérprete
 * entendió de cada uno, para que pueda decidir si `(95%RZ6)` es Z5, es Z6, o es
 * un concepto que hoy no cabe en el modelo.
 *
 * SOLO LECTURA. Paginado (PostgREST corta en 1.000 filas sin avisar).
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

interface Zonas {
  trabajo: string[];
  descanso: string[];
}

/** Qué zonas dejó el intérprete en los pasos de trabajo y en los de descanso. */
function zonasDe(structure: unknown): Zonas {
  const trabajo = new Set<string>();
  const descanso = new Set<string>();
  const visitar = (n: unknown): void => {
    if (!n || typeof n !== "object") return;
    const paso = n as Record<string, unknown>;
    const zona = (paso.target as Record<string, unknown> | undefined)?.zone;
    if (typeof zona === "string") {
      (paso.type === "rest" ? descanso : trabajo).add(zona);
    }
    for (const hijo of (paso.children as unknown[]) ?? []) visitar(hijo);
  };
  for (const paso of ((structure as Record<string, unknown>)?.steps as unknown[]) ?? []) {
    visitar(paso);
  }
  return { trabajo: [...trabajo].sort(), descanso: [...descanso].sort() };
}

async function main() {
  const PAGINA = 1000;
  const filas: Array<Record<string, never>> = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, description, structure, variation_index, workout_blocks!inner(id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .ilike("description", "%RZ%")
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    filas.push(...((data ?? []) as never as Array<Record<string, never>>));
    if (!data || data.length < PAGINA) break;
  }

  console.log(`\nEntrenos suyos con una referencia «% del ritmo de otra zona»: ${filas.length}\n`);
  console.log("=".repeat(78));

  for (const r of filas) {
    const wb = (r as never as { workout_blocks: Record<string, never> }).workout_blocks;
    const g = (k: string, f: string) => (wb[k] as never as Record<string, string>)[f];
    const texto = ((r as never as { description: string | null }).description ?? "").trim();
    const z = zonasDe((r as never as { structure: unknown }).structure);
    const nivel = (wb as never as { athlete_levels: { n: number } }).athlete_levels.n;
    const celdaZona = g("zones", "code");

    console.log(
      `\nbloque ${(wb as never as { id: number }).id} · ${g("disciplines", "code")} · celda ${celdaZona} · ${g("objectives", "code")} · N${nivel} · peldaño ${(r as never as { variation_index: number | null }).variation_index}`,
    );
    console.log(`  TÚ ESCRIBES:   ${texto}`);
    console.log(
      `  SE GUARDA EN:  trabajo ${z.trabajo.join(", ") || "(sin zona)"}   ·   descanso ${z.descanso.join(", ") || "(sin zona)"}`,
    );
    const chocan = z.trabajo.length > 0 && !z.trabajo.includes(celdaZona);
    console.log(
      `  ${chocan ? `⚠ el trabajo se guarda en ${z.trabajo.join("/")} y la celda cuenta ${celdaZona}: no se puede medir` : "✓ coincide con la zona de su celda"}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
