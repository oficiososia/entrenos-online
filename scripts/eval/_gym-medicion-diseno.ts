/**
 * SOLO LECTURA — la medición que respalda la pantalla nueva de Gimnasio.
 *
 * Cuenta lo que la pantalla va a AFIRMAR, para que ningún número de la interfaz
 * salga de un literal. Pagina siempre con `.range()` (PostgREST corta en 1.000
 * sin avisar) y NUNCA se fía de un `count: exact, head: true` a secas: con
 * tabla inexistente devuelve todo nulo sin dar error.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_gym-medicion-diseno.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import { STRENGTH_CATALOG, STRENGTH_PATTERNS, STRENGTH_PHASES } from "../../lib/strength/catalog";
import { buildStrengthSession } from "../../lib/strength/session-plan";

const supa = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGE = 1000;

async function page<T = Record<string, unknown>>(
  table: string,
  select: string,
  order = "id",
): Promise<{ rows: T[]; err?: string }> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supa
      .from(table)
      .select(select)
      .order(order)
      .range(from, from + PAGE - 1);
    if (error) return { rows: all, err: `${error.code ?? ""} ${error.message}` };
    const p = (data ?? []) as unknown as T[];
    all.push(...p);
    if (p.length < PAGE) break;
  }
  return { rows: all };
}

/** Los 6 que el seed marcó «análogos» (scripts/seed-strength-media.ts:22-32). */
const ANALOGOS = [
  "sentadilla_bulgara",
  "peso_muerto_una_pierna",
  "curl_femoral_nordico",
  "cmj",
  "plancha_lateral",
  "rotacion_externa_hombro",
];

async function main() {
  console.log("=".repeat(78));
  console.log("MEDICIÓN PARA LA PANTALLA DE GIMNASIO — " + new Date().toISOString());
  console.log("=".repeat(78));

  const ex = await page<any>("strength_exercises", "*");
  if (ex.err) {
    console.log("strength_exercises ERROR:", ex.err);
    return;
  }
  const rows = ex.rows;
  console.log(`\n## strength_exercises (paginado): ${rows.length} filas`);
  console.log(`   catálogo en código (lib/strength/catalog.ts): ${STRENGTH_CATALOG.length}`);

  const conMedia = rows.filter((r) => r.media_url);
  const editados = rows.filter((r) => r.updated_at && r.created_at && r.updated_at !== r.created_at);
  console.log(`   con media_url: ${conMedia.length}/${rows.length}`);
  console.log(`   sin media_url: ${rows.filter((r) => !r.media_url).map((r) => r.code).join(", ")}`);
  console.log(`   editados alguna vez (updated_at != created_at): ${editados.length}`);
  if (editados.length) console.log(`     -> ${editados.map((r) => r.code).join(", ")}`);
  console.log(`   con nota: ${rows.filter((r) => r.note).length}`);
  console.log(
    `   análogos declarados por el seed que TIENEN media hoy: ${
      rows.filter((r) => ANALOGOS.includes(r.code) && r.media_url).length
    }/6`,
  );

  // Nombres sin tildes que sí las llevan en castellano
  const sospechosos = rows
    .filter((r) => /bulgara|nordico|Jalon|Rotacion|Tiron|Elevacion|Flexion|Zancada|Pliometria/i.test(String(r.name)))
    .map((r) => `${r.code}: "${r.name}"`);
  console.log(`\n## nombres servidos crudos (muestra): \n   ${sospechosos.join("\n   ")}`);

  // --- prescripciones ---
  for (const t of ["strength_session_items", "strength_sessions"]) {
    const r = await page<any>(t, "*");
    console.log(`\n## ${t}: ${r.err ? "ERROR " + r.err : r.rows.length + " filas"}`);
  }

  const asig = await page<any>("workout_assignments", "id, discipline_id, workout_id");
  if (!asig.err) {
    const porDisc = new Map<string, number>();
    for (const a of asig.rows) porDisc.set(String(a.discipline_id), (porDisc.get(String(a.discipline_id)) ?? 0) + 1);
    console.log(`\n## workout_assignments: ${asig.rows.length} — por discipline_id: ${JSON.stringify(Object.fromEntries(porDisc))}`);
  } else console.log("\n## workout_assignments ERROR:", asig.err);

  const ath = await page<any>("athletes", "id, includes_gym, equipment_profile, body_weight_kg");
  if (!ath.err) {
    console.log(`\n## athletes: ${ath.rows.length}`);
    console.log(`   includes_gym = true: ${ath.rows.filter((a) => a.includes_gym).length}`);
    console.log(`   con body_weight_kg: ${ath.rows.filter((a) => a.body_weight_kg != null).length}`);
    const conMaterial = ath.rows.filter((a) => {
      const p = a.equipment_profile;
      if (!p || typeof p !== "object") return false;
      return Object.entries(p).some(([k, v]) => v === true && /barra|mancuerna|maquina|polea|goma|cajon|comba|rueda|gym|gimnasio/i.test(k));
    });
    console.log(`   con material de gimnasio declarado: ${conMaterial.length}`);
  } else console.log("\n## athletes ERROR:", ath.err);

  // --- ¿la BD coincide con el catálogo del código? ---
  const byCode = new Map(rows.map((r) => [r.code, r]));
  const divergen: string[] = [];
  for (const e of STRENGTH_CATALOG) {
    const r = byCode.get(e.code);
    if (!r) { divergen.push(`${e.code}: FALTA en BD`); continue; }
    if (r.name !== e.name) divergen.push(`${e.code}: name BD="${r.name}" código="${e.name}"`);
    if (r.regimen !== e.regimen) divergen.push(`${e.code}: regimen BD=${r.regimen} código=${e.regimen}`);
    if (String(r.pattern) !== e.pattern) divergen.push(`${e.code}: pattern BD=${r.pattern} código=${e.pattern}`);
    if (Number(r.priority) !== e.priority) divergen.push(`${e.code}: priority BD=${r.priority} código=${e.priority}`);
    const fasesBd = [...(r.phases ?? [])].sort().join(",");
    const fasesCod = [...e.phases].sort().join(",");
    if (fasesBd !== fasesCod) divergen.push(`${e.code}: phases BD=[${fasesBd}] código=[${fasesCod}]`);
  }
  console.log(`\n## BD vs catalog.ts: ${divergen.length === 0 ? "IDÉNTICOS" : divergen.length + " divergencias"}`);
  divergen.forEach((d) => console.log("   " + d));

  // --- la rejilla fase × patrón, calculada SOBRE LAS FILAS DE LA BD ---
  console.log("\n## Rejilla fase × patrón — ELEGIBLES POR EL MOTOR (priority <= 2), desde BD");
  const head = ["patrón".padEnd(20), ...STRENGTH_PHASES.map((p) => p.padStart(14))].join("");
  console.log(head);
  for (const pat of STRENGTH_PATTERNS) {
    const cells = STRENGTH_PHASES.map((ph) => {
      const n = rows.filter(
        (r) => r.pattern === pat && Number(r.priority) <= 2 && (r.phases ?? []).includes(ph),
      ).length;
      const total = rows.filter((r) => r.pattern === pat && (r.phases ?? []).includes(ph)).length;
      return `${n}/${total}`.padStart(14);
    });
    console.log(pat.padEnd(20) + cells.join(""));
  }

  // --- el motor, ejecutado ---
  console.log("\n## buildStrengthSession — ejecutado (puro, sin BD)");
  for (const ph of STRENGTH_PHASES) {
    for (const step of [0, 1, 2]) {
      const items = buildStrengthSession(ph, { stepIndex: step, sessionIndexInWeek: 0 });
      const line = items
        .map((i) => `${i.name}${i.principal ? "*" : ""} ${i.sets}x${i.reps ?? i.durationS + "s"}${i.pct1rm != null ? "@" + i.pct1rm : ""}`)
        .join(" | ");
      console.log(`   ${ph.padEnd(14)} s${step + 1}: (${items.length}) ${line}`);
    }
  }

  console.log("\n" + "=".repeat(78));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
