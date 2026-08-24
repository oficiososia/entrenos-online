/**
 * ¿CUÁNTOS PASOS DEL CATÁLOGO NO LLEVAN LA MEDIDA QUE EL TEXTO SÍ ESCRIBE?
 * SOLO LECTURA.
 */
import { readFileSync } from "node:fs";

const { workouts, blocks } = JSON.parse(
  readFileSync("scripts/eval/_malmedido-catalogo.json", "utf8"),
) as { workouts: any[]; blocks: any[] };

const coord = new Map<number, string>();
for (const b of blocks)
  coord.set(b.id, `${b.disciplines.code}·${b.zones.code}·${b.objectives.code}·N${b.athlete_levels.n}`);

type Hallazgo = { tipo: string; nota?: string };

function anda(steps: any[], out: Hallazgo[], dentro = false) {
  for (const s of steps ?? []) {
    if (s.type === "repeat") {
      anda(s.children ?? [], out, true);
      continue;
    }
    const tiene = s.duration_s != null || s.distance_m != null;
    if (!tiene) out.push({ tipo: s.type, nota: s.note });
  }
}

const filas: Array<{ w: any; h: Hallazgo[] }> = [];
for (const w of workouts) {
  const st = w.structure as any;
  if (!st?.steps) continue;
  const h: Hallazgo[] = [];
  anda(st.steps, h);
  if (h.length) filas.push({ w, h });
}

console.log(`entrenos con AL MENOS un paso sin medida: ${filas.length} de ${workouts.length}\n`);

// Reparto por tipo de paso sin medida
const porTipo = new Map<string, number>();
for (const { h } of filas) for (const x of h) porTipo.set(x.tipo, (porTipo.get(x.tipo) ?? 0) + 1);
console.log("pasos sin medida por tipo:", [...porTipo].sort((a,b)=>b[1]-a[1]).map(([k, v]) => `${k}=${v}`).join("  "));
console.log();

// Los que además NO tienen métricas
const sinMetricas = filas.filter((f) => f.w.hardness == null);
console.log(`de esos, sin hardness: ${sinMetricas.length}`);
console.log();

// Separar: sin medida en un paso de TRABAJO (interval/ramp) vs en un rest
const trabajoSinMedida = filas.filter((f) => f.h.some((x) => x.tipo === "interval" || x.tipo === "ramp"));
const soloRest = filas.filter((f) => f.h.every((x) => x.tipo === "rest"));
console.log(`TRABAJO sin medida (interval/ramp): ${trabajoSinMedida.length} entrenos`);
console.log(`SOLO descansos sin medida         : ${soloRest.length} entrenos`);
console.log();

console.log("── TRABAJO SIN MEDIDA, agrupado por texto ──");
const porTexto = new Map<string, any[]>();
for (const f of trabajoSinMedida) {
  const clave = String(f.w.description).replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
  if (!porTexto.has(clave)) porTexto.set(clave, []);
  porTexto.get(clave)!.push(f.w);
}
for (const [k, ws] of [...porTexto].sort((a, b) => b[1].length - a[1].length).slice(0, 30)) {
  const cs = [...new Set(ws.map((w) => coord.get(w.block_id)?.split("·").slice(0, 3).join("·")))];
  console.log(`  ${String(ws.length).padStart(4)}×  ${k.slice(0, 80)}`);
  console.log(`        coords: ${cs.join(" | ").slice(0, 120)}  ·  sin hardness: ${ws.filter((w) => w.hardness == null).length}`);
  console.log(`        ids: ${ws.slice(0, 12).map((w) => w.id).join(",")}${ws.length > 12 ? "…" : ""}`);
}
