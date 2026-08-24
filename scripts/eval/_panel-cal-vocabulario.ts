/**
 * SOLO LECTURA — el vocabulario que ÉL usa dentro de sus calentamientos.
 *
 * Sirve para que los títulos semánticos se compongan con SUS palabras y no con
 * las mías. Saca: roles declarados, material, focos técnicos y zonas que toca.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_panel-cal-vocabulario.ts
 */
import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const PAGE = 1000;

async function traerTodo<T>(
  supa: SupabaseClient<Database>,
  tabla: string,
  columnas: string,
  orden: string,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supa
      .from(tabla as never)
      .select(columnas)
      .order(orden as never)
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`${tabla}: ${error.message}`);
    const page = (data ?? []) as unknown as T[];
    out.push(...page);
    if (page.length < PAGE) break;
  }
  return out;
}

async function main() {
  const supa = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } },
  );

  const ses = await traerTodo<{
    id: string;
    piece_kind: string | null;
    discipline_id: number | null;
  }>(supa, "workout_sessions", "id, piece_kind, discipline_id", "id");
  const segs = await traerTodo<{
    session_id: string;
    custom_description: string | null;
    swim_role: string | null;
  }>(
    supa,
    "session_segments",
    "session_id, custom_description, swim_role",
    "session_id",
  );

  const KINDS = new Set(["warmup", "preparation", "activation", "cooldown"]);
  const ids = new Set(
    ses.filter((s) => s.piece_kind && KINDS.has(s.piece_kind)).map((s) => s.id),
  );
  const textos = segs
    .filter((s) => ids.has(s.session_id))
    .map((s) => (s.custom_description ?? "").trim())
    .filter(Boolean);

  console.log(`series de piezas: ${textos.length}`);

  const roles = new Map<string, number>();
  for (const s of segs.filter((x) => ids.has(x.session_id))) {
    const r = s.swim_role ?? "(sin rol)";
    roles.set(r, (roles.get(r) ?? 0) + 1);
  }
  console.log(`\n== ROLES DECLARADOS ==`);
  for (const [k, v] of [...roles].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k.padEnd(12)} ${v}`);
  }

  // Palabras y siglas que aparecen, para ver SU vocabulario tal cual.
  const cuenta = new Map<string, number>();
  for (const t of textos) {
    for (const w of t.split(/[\s./,;:()\-–]+/)) {
      const limpio = w.replace(/["'”“]/g, "").trim();
      if (!limpio) continue;
      if (/^\d/.test(limpio)) continue; // cifras y notación
      if (limpio.length < 2) continue;
      const k = limpio.toLowerCase();
      cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
    }
  }
  console.log(`\n== SU VOCABULARIO (palabras no numéricas, >=2 apariciones) ==`);
  for (const [k, v] of [...cuenta].sort((a, b) => b[1] - a[1])) {
    if (v < 2) continue;
    console.log(`  ${String(v).padStart(4)}  ${k}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
