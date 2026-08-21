/**
 * SOLO LECTURA. Cuarta tanda.
 *
 *  M12. EL APLANAMIENTO: peldaños cuyo texto empieza por «NxM» pero que el
 *       parser ha guardado como UNA sola pieza. La mentira ya persistida.
 *  M13. Cobertura de `progression_semantics` / `progression_mechanic` /
 *       `hardness_span` / `progression_rules` — qué ley hay ya escrita.
 *  M14. `detectSemanticDrift` sobre TODO el catálogo (hoy solo lo corre un CLI).
 *  M15. El escalón ENTRE NIVELES de una columna (el sitio del «+10%»).
 */
import { createClient } from "@supabase/supabase-js";

import { detectSemanticDrift } from "@/lib/periodization/semantics-drift";
import { parseProgressionSemantics } from "@/lib/periodization/progression-semantics";
import type { ProgressionMechanic } from "@/lib/workouts/hardness-metrics";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

async function pagina<T>(f: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await f(i, i + 999);
    if (error) throw error;
    if (!data?.length) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
const pct = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;
const q = (a: number[], p: number) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.max(0, Math.min(s.length - 1, Math.floor(p * (s.length - 1))))]!;
};

async function main() {
  const blocks = await pagina<Record<string, unknown>>((a, b) =>
    db
      .from("workout_blocks")
      .select("id,discipline_id,zone_id,objective_id,level_id,family_id,progression_mechanic,progression_semantics,progression_rules,progression_proposal_source,progression_rules_accepted_at,hardness_span")
      .order("id")
      .range(a, b),
  );
  const ws = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workouts").select("id,block_id,description,variation_index,source,structure_status,pieces,zone_amount,hardness,measure_unit").order("id").range(a, b),
  );
  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  const O = Object.fromEntries((await db.from("objectives").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  const B = Object.fromEntries(blocks.map((b) => [b.id as number, b]));

  /* ------------------------------------------------------------------ M12 */
  console.log("=".repeat(78));
  console.log("M12 — EL APLANAMIENTO: «NxM» en el texto pero UNA sola pieza en la medida");
  console.log("=".repeat(78));
  // La N tiene que ser >=2 y estar al principio; el apóstrofo puede ser recto o
  // tipográfico (él escribe el tipográfico) — por eso la clase [’'] y no una sola.
  const RE_SERIE = /^\s*(\d+)\s*[xX]\s*[\d(]/;
  let conSerie = 0, aplanados = 0, sinMedir = 0;
  const ejemplos: string[] = [];
  const porDisc: Record<string, { n: number; ap: number }> = {};
  for (const w of ws) {
    const t = String(w.description ?? "");
    const m = RE_SERIE.exec(t);
    if (!m || Number(m[1]) < 2) continue;
    conSerie++;
    const b = B[w.block_id as number];
    const d = b ? (D[b.discipline_id as number] as string) : "?";
    porDisc[d] ??= { n: 0, ap: 0 };
    porDisc[d].n++;
    if (w.pieces == null) { sinMedir++; continue; }
    if ((w.pieces as number) === 1) {
      aplanados++;
      porDisc[d].ap++;
      if (ejemplos.length < 12)
        ejemplos.push(`${b ? `${d}|${Z[b.zone_id as number]}|N${b.level_id}` : "?"} v${w.variation_index} h=${(w.hardness as number | null)?.toFixed?.(3) ?? "—"} vol=${w.zone_amount} [${w.structure_status}] «${t.slice(0, 76)}»`);
    }
  }
  console.log(`  peldaños cuyo texto empieza por «NxM» con N>=2: ${conSerie} de ${ws.length} (${pct(conSerie, ws.length)})`);
  console.log(`  ...medidos como UNA sola pieza (la serie se perdió): ${aplanados} (${pct(aplanados, conSerie)})`);
  console.log(`  ...sin medir (pieces = NULL):                       ${sinMedir} (${pct(sinMedir, conSerie)})`);
  for (const [d, v] of Object.entries(porDisc)) console.log(`    ${d.padEnd(10)} ${String(v.ap).padStart(3)}/${String(v.n).padStart(4)}  ${pct(v.ap, v.n)}`);
  for (const e of ejemplos) console.log("    ·", e);

  /* ------------------------------------------------------------------ M13 */
  console.log();
  console.log("=".repeat(78));
  console.log("M13 — QUÉ LEY HAY YA ESCRITA en el catálogo");
  console.log("=".repeat(78));
  const n = blocks.length;
  const conSem = blocks.filter((b) => b.progression_semantics != null);
  const conMec = blocks.filter((b) => b.progression_mechanic != null);
  const conSpan = blocks.filter((b) => b.hardness_span != null);
  const conRules = blocks.filter((b) => b.progression_rules != null);
  const aceptadas = blocks.filter((b) => b.progression_rules_accepted_at != null);
  console.log(`  celdas-nivel: ${n}`);
  console.log(`    con progression_semantics:        ${conSem.length} (${pct(conSem.length, n)})`);
  console.log(`    con progression_mechanic:         ${conMec.length} (${pct(conMec.length, n)})`);
  console.log(`    con hardness_span:                ${conSpan.length} (${pct(conSpan.length, n)})`);
  console.log(`    con progression_rules:            ${conRules.length} (${pct(conRules.length, n)})`);
  console.log(`    reglas ACEPTADAS por él:          ${aceptadas.length} (${pct(aceptadas.length, n)})`);
  const porMec: Record<string, number> = {};
  for (const b of conMec) porMec[String(b.progression_mechanic)] = (porMec[String(b.progression_mechanic)] ?? 0) + 1;
  console.log(`    mecánicas: ${Object.entries(porMec).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join("  ")}`);
  const spans = conSpan.map((b) => Number(b.hardness_span));
  console.log(`    hardness_span: p05=${q(spans, 0.05).toFixed(3)}  p25=${q(spans, 0.25).toFixed(3)}  mediana=${q(spans, 0.5).toFixed(3)}  p75=${q(spans, 0.75).toFixed(3)}  p95=${q(spans, 0.95).toFixed(3)}`);
  const planas = spans.filter((s) => Math.abs(s) < 0.05).length;
  const negativas = spans.filter((s) => s < -0.05).length;
  console.log(`      ...casi planas (|span|<0,05): ${planas} (${pct(planas, spans.length)})   ·   NEGATIVAS (<-0,05): ${negativas} (${pct(negativas, spans.length)})`);

  const porOrigen: Record<string, number> = {};
  const porConf: Record<string, number> = {};
  const porDir: Record<string, number> = {};
  const porVol: Record<string, number> = {};
  const porFlag: Record<string, number> = {};
  let conEsqueleto = 0, conPerilla = 0;
  for (const b of conSem) {
    const s = parseProgressionSemantics(b.progression_semantics);
    if (!s) continue;
    porOrigen[s.origen] = (porOrigen[s.origen] ?? 0) + 1;
    porConf[s.confianza] = (porConf[s.confianza] ?? 0) + 1;
    porDir[s.direccion] = (porDir[s.direccion] ?? 0) + 1;
    porVol[s.volumenZona] = (porVol[s.volumenZona] ?? 0) + 1;
    for (const f of s.flags) porFlag[f] = (porFlag[f] ?? 0) + 1;
    if (s.esqueleto) conEsqueleto++;
    if (s.perilla) conPerilla++;
  }
  console.log(`    de las que tienen semántica: origen ${JSON.stringify(porOrigen)} · confianza ${JSON.stringify(porConf)}`);
  console.log(`      dirección ${JSON.stringify(porDir)} · volumen de zona ${JSON.stringify(porVol)}`);
  console.log(`      con «esqueleto» (lo que NO cambia) escrito: ${conEsqueleto} · con «perilla» (lo que SÍ cambia): ${conPerilla}`);
  console.log(`      flags: ${Object.entries(porFlag).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join("  ") || "(ninguno)"}`);

  /* ------------------------------------------------------------------ M14 */
  console.log();
  console.log("=".repeat(78));
  console.log("M14 — `detectSemanticDrift` sobre TODO el catálogo (hoy solo lo corre un CLI)");
  console.log("=".repeat(78));
  let evaluadas = 0, enDrift = 0, conSobrantes = 0;
  const porFlagFalta: Record<string, number> = {};
  const ejemplosDrift: string[] = [];
  for (const b of blocks) {
    const s = parseProgressionSemantics(b.progression_semantics);
    if (!s) continue;
    evaluadas++;
    const r = detectSemanticDrift({
      semantics: s,
      mechanic: (b.progression_mechanic as ProgressionMechanic | null) ?? null,
      hardnessSpan: b.hardness_span == null ? null : Number(b.hardness_span),
    });
    if (r.faltan.length > 0) {
      enDrift++;
      for (const f of r.faltan) porFlagFalta[f.flag] = (porFlagFalta[f.flag] ?? 0) + 1;
      if (ejemplosDrift.length < 8)
        ejemplosDrift.push(`${D[b.discipline_id as number]}|${Z[b.zone_id as number]}|${O[b.objective_id as number]}|N${b.level_id}: ${r.faltan.map((f) => f.flag + " — " + f.motivo).join(" ; ")}`);
    }
    if (r.sobran.length > 0) conSobrantes++;
  }
  console.log(`  celdas con semántica evaluable: ${evaluadas}`);
  console.log(`  EN DRIFT (les falta un flag que los números justifican): ${enDrift} (${pct(enDrift, evaluadas)})`);
  console.log(`    por flag: ${Object.entries(porFlagFalta).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join("  ") || "(ninguno)"}`);
  console.log(`  con flags que los números NO sostienen: ${conSobrantes} (${pct(conSobrantes, evaluadas)})`);
  for (const e of ejemplosDrift) console.log("    ·", e);

  /* ------------------------------------------------------------------ M15 */
  console.log();
  console.log("=".repeat(78));
  console.log("M15 — EL ESCALÓN ENTRE NIVELES de una columna (el sitio del «+10%»)");
  console.log("=".repeat(78));
  const v1 = new Map<number, Record<string, unknown>>();
  for (const w of ws) if (w.variation_index === 1) v1.set(w.block_id as number, w);
  const cols = new Map<string, { level: number; vol: number | null }[]>();
  for (const b of blocks) {
    const w = v1.get(b.id as number);
    if (!w) continue;
    const k = `${D[b.discipline_id as number]}|${Z[b.zone_id as number]}|${O[b.objective_id as number]}`;
    const a = cols.get(k) ?? [];
    a.push({ level: b.level_id as number, vol: w.zone_amount == null ? null : Number(w.zone_amount) });
    cols.set(k, a);
  }
  const saltos: number[] = [];
  let planos = 0, atras = 0;
  for (const [, a] of cols) {
    a.sort((x, y) => x.level - y.level);
    for (let i = 1; i < a.length; i++) {
      const p = a[i - 1]!, c = a[i]!;
      if (p.vol == null || c.vol == null || p.vol <= 0) continue;
      const r = c.vol / p.vol - 1;
      saltos.push(r);
      if (Math.abs(r) < 0.001) planos++;
      if (r < -0.001) atras++;
    }
  }
  console.log(`  saltos de nivel a nivel (v1 contra v1): ${saltos.length} en ${cols.size} columnas`);
  console.log(`    p05=${(100 * q(saltos, 0.05)).toFixed(1)}%  p25=${(100 * q(saltos, 0.25)).toFixed(1)}%  mediana=${(100 * q(saltos, 0.5)).toFixed(1)}%  p75=${(100 * q(saltos, 0.75)).toFixed(1)}%  p95=${(100 * q(saltos, 0.95)).toFixed(1)}%`);
  console.log(`    planos: ${planos} (${pct(planos, saltos.length)})  ·  hacia atrás: ${atras} (${pct(atras, saltos.length)})`);
  const en10 = saltos.filter((r) => r >= 0.05 && r <= 0.15).length;
  const sube = saltos.filter((r) => r > 0.001).length;
  console.log(`    saltos que SUBEN: ${sube} (${pct(sube, saltos.length)})  ·  de ésos, entre +5% y +15%: ${en10} (${pct(en10, sube)})`);
}

void main();
