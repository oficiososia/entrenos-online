/**
 * Mide la cobertura REAL del parser determinista sobre todas las descripciones
 * del catálogo (los datos importados del Excel de Borja) y categoriza los
 * fallos para guiar la mejora (#6).
 *
 *   npx dotenvx run -f .env.local -- npx tsx scripts/analyze-parser-coverage.ts
 */

import { createClient } from "@supabase/supabase-js";
import { parseWorkoutDescription, type DisciplineCode } from "../lib/workouts/parser";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

async function main() {
  const sb = createClient(url, key);

  // Traer todas las descripciones con su disciplina.
  const rows: Array<{ disc: DisciplineCode; description: string }> = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await sb
      .from("workouts")
      .select("description, workout_blocks!inner(disciplines!inner(code))")
      .not("description", "is", null)
      .range(from, from + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const r of data as any[]) {
      const disc = r.workout_blocks?.disciplines?.code as DisciplineCode;
      const description = (r.description as string)?.trim();
      if (disc && description) rows.push({ disc, description });
    }
    if (data.length < pageSize) break;
  }

  // Deduplicar por (disc, description).
  const seen = new Set<string>();
  const distinct = rows.filter((r) => {
    const k = `${r.disc}::${r.description}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const counts = { parsed: 0, partial: 0, unparsed: 0 };
  const byDisc: Record<string, { parsed: number; partial: number; unparsed: number }> = {};
  const failures: Array<{ disc: string; status: string; description: string }> = [];

  for (const { disc, description } of distinct) {
    const res = parseWorkoutDescription(description, disc);
    counts[res.status]++;
    byDisc[disc] ??= { parsed: 0, partial: 0, unparsed: 0 };
    byDisc[disc][res.status]++;
    if (res.status !== "parsed") failures.push({ disc, status: res.status, description });
  }

  // Categorías heurísticas de los fallos (no excluyentes).
  const CATS: Array<{ name: string; re: RegExp }> = [
    { name: "free-text ciclismo (cuesta/PZ/al%/prog/de pie)", re: /cuesta|PZ\d|al\s*\d+\s*%|\d-\d\s*%|de pie|sentad|progresiv|\bprog\b/i },
    { name: "alternativa ' o '", re: /\s+o\s+/ },
    { name: "recupero min+seg (r=1'30\")", re: /[rR]['’]?\s*[=:]\s*\d+\s*['’]\s*\d/ },
    { name: "lista recupero con / (R=1'/2'/3')", re: /[rR]['’]?\s*[=:]\s*[^+;]*\/[^+;]*\//, },
    { name: "pirámide tiempos (1'+2'+3')", re: /\d\s*['’]\s*\+\s*\d/ },
    { name: "secuencia distancias (2000+1500+1000)", re: /\d{3,}\s*\+\s*\d{3,}/ },
    { name: "esfuerzo único sin reps (26'Z4 / 4000Z4)", re: /^\s*\d+\s*['’"]?\s*z\s*\d\s*$/i },
    { name: "sin espacio antes de r= (Z6r=1')", re: /\dr['’]?=/i },
    { name: "':' como separador de recupero (R:5')", re: /[rR]\s*:\s*\d/ },
    { name: "punto/typo (R=3'. / r=2z / r=4x)", re: /r=\dz\b|r=\dx\b|['’]\s*\./i },
  ];

  const catCounts: Record<string, number> = {};
  for (const f of failures) {
    for (const c of CATS) if (c.re.test(f.description)) catCounts[c.name] = (catCounts[c.name] ?? 0) + 1;
  }

  console.log("\n===== COBERTURA REAL DEL PARSER ACTUAL =====");
  console.log("Descripciones distintas:", distinct.length);
  console.log(counts);
  const pct = (n: number) => `${((n / distinct.length) * 100).toFixed(1)}%`;
  console.log(`parsed ${pct(counts.parsed)} · partial ${pct(counts.partial)} · unparsed ${pct(counts.unparsed)}`);
  console.log("\nPor disciplina:");
  for (const [d, c] of Object.entries(byDisc)) {
    const tot = c.parsed + c.partial + c.unparsed;
    console.log(`  ${d}: ${c.parsed}/${tot} parsed (${((c.parsed / tot) * 100).toFixed(0)}%), partial ${c.partial}, unparsed ${c.unparsed}`);
  }

  console.log("\n===== CATEGORÍAS DE FALLO (no excluyentes) =====");
  const totalFail = failures.length;
  for (const [name, n] of Object.entries(catCounts).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${n.toString().padStart(4)} (${((n / totalFail) * 100).toFixed(0)}%)  ${name}`);
  }
  const uncategorized = failures.filter((f) => !CATS.some((c) => c.re.test(f.description)));
  console.log(`  ${uncategorized.length.toString().padStart(4)} (${((uncategorized.length / totalFail) * 100).toFixed(0)}%)  SIN CATEGORÍA`);

  console.log("\n===== MUESTRA SIN CATEGORÍA (primeras 40) =====");
  for (const f of uncategorized.slice(0, 40)) console.log(`  [${f.disc}/${f.status}] ${f.description}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
