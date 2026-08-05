/**
 * PROBE end-to-end (LLM + RAG REALES) del Swim Pro por partes:
 *   1. generate_swim_technique_block — SIN metros (¿pregunta?) y CON metros.
 *   2. edit_swim_part — cambiar UNA parte de una sesión real dejando el resto.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_probe-swim-technique.ts
 *
 * Fichero de verificación (prefijo `_`, como `_probe-swim-transform.ts`).
 */

import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { parsePastedSwimWorkout } from "@/lib/ai/swim/paste-parse";
import { generateSwimTechniqueBlock } from "@/lib/ai/swim/technique-block";
import { editSwimPart } from "@/lib/ai/swim/edit-part";
import { modelFor } from "@/lib/ai/model-config";

function sb(): SupabaseClient<Database> {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

const CARENCIA = "a este atleta se le cae el codo en el agarre";

const PASTED = `Calentamiento: 400 crol suave
4x50 técnica r=15"
Serie principal: 8x100 Z4 c/1'40
Vuelta a la calma: 200 espalda suave`;

const line = (n = 78) => "=".repeat(n);

async function main() {
  const db = sb();

  /* ── 1a. TÉCNICA SIN METROS → ¿pregunta? ─────────────────────────────── */
  console.log(line());
  console.log("1a) generate_swim_technique_block — el coach NO dice los metros");
  console.log(line());
  console.log(`carencia: "${CARENCIA}"`);
  const t0 = Date.now();
  const noMeters = await generateSwimTechniqueBlock(db, {
    carencia_text: CARENCIA,
    level_n: 6,
    pool_length_m: 25,
  });
  console.log(
    JSON.stringify(
      {
        status: noMeters.status,
        carencia_code: noMeters.carencia_code,
        carencia_label: noMeters.carencia_label,
        question: noMeters.question,
        drills: noMeters.drills.length,
        segments: noMeters.segments.length,
        attempts: noMeters.attempts,
      },
      null,
      2,
    ),
  );
  console.log(`(${Math.round((Date.now() - t0) / 1000)}s — debe ser ~0s: no llama al modelo)`);

  /* ── 1b. TÉCNICA CON METROS → el bloque de verdad ────────────────────── */
  console.log("\n" + line());
  console.log("1b) generate_swim_technique_block — el coach dice 600 m");
  console.log(line());
  const t1 = Date.now();
  const block = await generateSwimTechniqueBlock(db, {
    carencia_text: CARENCIA,
    meters_m: 600,
    level_n: 6,
    pool_length_m: 25,
    equipment_available: ["snorkel", "palas", "pull_buoy", "tabla", "aletas"],
    sessionMainZone: "Z4",
    sessionVolumeM: 3000,
  });

  console.log(`\ncarencia detectada: ${block.carencia_label} (${block.carencia_code})`);
  console.log(`metros: ${block.metersM} → conseguidos: ${block.total_volume_m}`);
  console.log(`intentos: ${block.attempts} · achieved: ${block.achieved}`);
  console.log("\n--- NOTACIÓN ---");
  console.log(block.text);
  console.log("\n--- LO QUE VE EL COACH (segmento a segmento) ---");
  for (const s of block.segments) {
    const mat = s.equipment?.length ? ` [${s.equipment.join(", ")}]` : "";
    console.log(`  ${s.text}${mat}`);
    console.log(`      ↳ ${s.note ?? "(sin foco — MAL)"}`);
  }
  console.log("\n--- EJERCICIOS USADOS (del repertorio) ---");
  for (const d of block.drills) {
    console.log(`  · ${d.name}${d.equipment.length ? ` (${d.equipment.join(", ")})` : ""}`);
    console.log(`      foco: ${d.focus}`);
    console.log(`      cues: ${d.cues.join(" · ")}`);
    console.log(`      por qué: ${d.why}`);
  }
  console.log("\n--- POR QUÉ ---");
  console.log(block.rationale);
  console.log("\n--- INVARIANTES ---");
  for (const i of block.invariants) console.log(`  [${i.ok ? "OK" : "✗"}] ${i.id}: ${i.detail}`);
  console.log("\n--- FUENTES CITADAS ---");
  for (const c of block.citations) {
    console.log(`  · ${c.documentTitle} — ${c.heading ?? "(sin heading)"} (sim ${c.similarity.toFixed(2)})`);
  }
  if (block.warnings.length) console.log("\navisos: " + block.warnings.join(" | "));
  if (block.unmet.length) console.log("NO CONSEGUIDO: " + block.unmet.join(" | "));
  console.log(`\n(${Math.round((Date.now() - t1) / 1000)}s)`);

  /* ── 1c. OTRA CARENCIA, para ver que el repertorio cambia ────────────── */
  console.log("\n" + line());
  console.log('1c) otra carencia: "patada floja" — 400 m');
  console.log(line());
  const t2 = Date.now();
  const kick = await generateSwimTechniqueBlock(db, {
    carencia_text: "patada floja, casi no propulsa",
    meters_m: 400,
    level_n: 6,
    pool_length_m: 25,
    equipment_available: ["tabla", "aletas", "snorkel"],
  });
  console.log(`carencia: ${kick.carencia_label} · achieved: ${kick.achieved}`);
  console.log("notación: " + kick.text);
  for (const s of kick.segments) console.log(`  ${s.text} ↳ ${s.note ?? "(sin foco)"}`);
  console.log("ejercicios: " + kick.drills.map((d) => d.name).join(", "));
  console.log(`(${Math.round((Date.now() - t2) / 1000)}s)`);

  /* ── 2. EDITAR UNA PARTE DE UNA SESIÓN REAL ──────────────────────────── */
  console.log("\n" + line());
  console.log("2) edit_swim_part — sobre una sesión real pegada");
  console.log(line());
  console.log("\n--- PEGADO POR EL COACH ---\n" + PASTED);

  const parsed = await parsePastedSwimWorkout(PASTED, {
    poolLengthM: 25,
    llm: { model: modelFor("workout_parse") },
  });
  if (!parsed.structure) throw new Error("El pegado no se pudo leer.");
  console.log("\n--- PARTES LEÍDAS ---");
  parsed.segments.forEach((s, i) => console.log(`  ${i + 1}. [${s.role}] ${s.text}`));

  console.log("\n>>> 2a. \"regenera la técnica: se le cae el codo en el agarre\"");
  const t3 = Date.now();
  const edited = await editSwimPart(db, {
    baseSegments: parsed.segments,
    part: { role: "drill" },
    action: "regenerate",
    instruction: CARENCIA,
    level_n: 6,
    pool_length_m: 25,
    equipment_available: ["snorkel", "palas", "pull_buoy", "tabla", "aletas"],
  });

  console.log(`status: ${edited.status} · achieved: ${edited.achieved}`);
  console.log(`\nANTES : [${edited.part_before?.role}] ${edited.part_before?.text} (${edited.part_before?.volumeM} m)`);
  console.log(`        ↳ ${edited.part_before?.note ?? "—"}`);
  console.log(`DESPUÉS: [${edited.part_after?.role}] ${edited.part_after?.text} (${edited.part_after?.volumeM} m)`);
  console.log(`        ↳ ${edited.part_after?.note ?? "—"}`);
  console.log("\n--- PARTES INTACTAS (I1) ---");
  for (const p of edited.untouched) console.log(`  [${p.role}] ${p.text} (${p.volumeM} m)`);
  console.log("\n--- INVARIANTES ---");
  for (const i of edited.invariants) {
    console.log(`  [${i.ok ? "OK" : "✗"}]${i.relaxed ? "(relajado)" : ""} ${i.id}: ${i.detail}`);
  }
  console.log("\nsesión completa: " + edited.text);
  console.log(`volumen total: ${edited.total_volume_m} m`);
  if (edited.stale_parts.length) {
    console.log("\n--- PARTES AFECTADAS ---");
    for (const s of edited.stale_parts) console.log(`  [${s.role}] ${s.reason}\n      → ${s.suggestion}`);
  }
  if (edited.warnings.length) console.log("\navisos:\n  " + edited.warnings.join("\n  "));
  console.log(`\n(${Math.round((Date.now() - t3) / 1000)}s)`);

  /* ── 2b. Cambiar el MAIN: ¿deja el resto y avisa de lo que descoloca? ── */
  console.log("\n" + line());
  console.log('2b) "cámbiame solo la serie principal" (determinista)');
  console.log(line());
  const t4 = Date.now();
  const mainEdit = await editSwimPart(db, {
    baseSegments: parsed.segments,
    part: { role: "main" },
    action: "regenerate",
    level_n: 6,
    pool_length_m: 25,
  });
  console.log(`status: ${mainEdit.status} · achieved: ${mainEdit.achieved}`);
  console.log(`ANTES : ${mainEdit.part_before?.text} (${mainEdit.part_before?.volumeM} m, ${mainEdit.part_before?.zone})`);
  console.log(`DESPUÉS: ${mainEdit.part_after?.text} (${mainEdit.part_after?.volumeM} m, ${mainEdit.part_after?.zone})`);
  console.log("intactas: " + mainEdit.untouched.map((p) => `[${p.role}] ${p.text}`).join(" · "));
  console.log("por qué: " + mainEdit.rationale);
  for (const i of mainEdit.invariants) console.log(`  [${i.ok ? "OK" : "✗"}] ${i.id}: ${i.detail}`);
  if (mainEdit.warnings.length) console.log("avisos:\n  " + mainEdit.warnings.join("\n  "));
  console.log(`(${Math.round((Date.now() - t4) / 1000)}s)`);

  console.log("\n" + line());
  console.log("FIN");
  console.log(line());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
