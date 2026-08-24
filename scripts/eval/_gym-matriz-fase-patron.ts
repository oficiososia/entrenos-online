/**
 * SOLO LECTURA — la matriz FASE × PATRÓN del catálogo de gimnasio, contra la
 * forma que cada fase pide (PHASE_SHAPES, lib/strength/session-plan.ts).
 * Responde: ¿qué casilla que el motor PIDE está vacía en el catálogo?
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const supa = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

// Copiado de PHASE_SHAPES (session-plan.ts) — patrones que cada fase RELLENA.
const FORMA: Record<string, string[]> = {
  aa: ["rodilla_dominante", "cadera_dominante", "empuje", "traccion", "tobillo", "core", "pliometria"],
  mxs: ["rodilla_dominante", "cadera_dominante", "tobillo", "core"],
  conversion: ["pliometria", "rodilla_dominante", "cadera_dominante", "core"],
  mantenimiento: ["rodilla_dominante", "core"],
};
const FASES = ["aa", "mxs", "conversion", "mantenimiento"];
const PATRONES = ["rodilla_dominante", "cadera_dominante", "tobillo", "pliometria", "empuje", "traccion", "core", "natacion_seco"];

async function main() {
  const all: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa.from("strength_exercises")
      .select("code, name, pattern, priority, phases, equipment, regimen, media_url")
      .order("code").range(from, from + 999);
    if (error) throw new Error(error.message);
    all.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  console.log(`población: ${all.length} filas de strength_exercises (BD real, paginado)\n`);

  const cell = (f: string, p: string, filtro?: (r: any) => boolean) =>
    all.filter((r) => r.pattern === p && (r.phases ?? []).includes(f) && (!filtro || filtro(r)));

  const w = 22;
  console.log("### TODOS los ejercicios (P1+P2+P3)");
  console.log("patrón".padEnd(w) + FASES.map((f) => f.padStart(14)).join(""));
  for (const p of PATRONES) {
    let line = p.padEnd(w);
    for (const f of FASES) {
      const n = cell(f, p).length;
      const pedido = FORMA[f].includes(p);
      line += `${pedido ? "•" : " "}${String(n).padStart(3)}${pedido && n === 0 ? " ¡VACÍO!" : "      "}`.padStart(14);
    }
    console.log(line);
  }
  console.log("  (• = la fase RELLENA ese patrón según PHASE_SHAPES)\n");

  console.log("### SOLO lo que el motor prescribe solo (P1+P2 — los P3 no los elige)");
  console.log("patrón".padEnd(w) + FASES.map((f) => f.padStart(14)).join(""));
  const huecos: string[] = [];
  for (const p of PATRONES) {
    let line = p.padEnd(w);
    for (const f of FASES) {
      const n = cell(f, p, (r) => r.priority <= 2).length;
      const pedido = FORMA[f].includes(p);
      if (pedido && n === 0) huecos.push(`${f} × ${p}`);
      line += `${pedido ? "•" : " "}${String(n).padStart(3)}${pedido && n === 0 ? " ¡VACÍO!" : "      "}`.padStart(14);
    }
    console.log(line);
  }
  console.log(`\nCASILLAS QUE EL MOTOR PIDE Y NO PUEDE LLENAR (P1+P2): ${huecos.length}`);
  huecos.forEach((h) => console.log(`  · ${h}`));

  // ejercicios que el motor NUNCA elegirá solo
  const p3 = all.filter((r) => r.priority === 3);
  console.log(`\nEjercicios que el motor NUNCA prescribe solo (P3): ${p3.length}/${all.length} (${Math.round(100*p3.length/all.length)}%)`);
  // patrones que ninguna fase rellena
  const nuncaPedidos = PATRONES.filter((p) => !FASES.some((f) => FORMA[f].includes(p)));
  console.log(`Patrones que NINGUNA fase rellena: ${nuncaPedidos.join(", ") || "(ninguno)"}`);
  for (const p of nuncaPedidos) {
    const n = all.filter((r) => r.pattern === p).length;
    console.log(`  · ${p}: ${n} ejercicios en el catálogo, 0 vías de prescripción automática`);
  }

  // material: qué se cae si el atleta solo tiene mancuernas
  console.log("\n### Si el atleta solo tiene MANCUERNAS + peso corporal");
  const dispo = new Set(["ninguno", "mancuernas"]);
  for (const f of FASES) {
    const cubiertos = FORMA[f].filter((p) => all.some((r) => r.pattern === p && (r.phases??[]).includes(f) && r.priority <= 2 && dispo.has(r.equipment)));
    console.log(`  ${f}: cubre ${cubiertos.length}/${FORMA[f].length} patrones — faltan ${FORMA[f].filter(p=>!cubiertos.includes(p)).join(", ") || "ninguno"}`);
  }
}
main().catch((e) => { console.error("ERROR:", e); process.exit(1); });
