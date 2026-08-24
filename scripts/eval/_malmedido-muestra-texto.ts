import { readFileSync } from "node:fs";
const { workouts, blocks } = JSON.parse(readFileSync("scripts/eval/_malmedido-catalogo.json", "utf8")) as { workouts: any[]; blocks: any[] };
const B = new Map<number, any>(blocks.map((b: any) => [b.id, b]));
const porDisc = new Map<string, any[]>();
for (const w of workouts) {
  const b = B.get(w.block_id); if (!b) continue;
  const d = b.disciplines.code;
  if (!porDisc.has(d)) porDisc.set(d, []);
  porDisc.get(d)!.push({ w, b });
}
for (const [d, xs] of porDisc) {
  console.log(`\n########## ${d}: ${xs.length} entrenos · unidades: ${[...new Set(xs.map((x:any)=>x.w.measure_unit))].join(",")}`);
  const zonas = new Map<string, number>();
  for (const x of xs) zonas.set(x.b.zones.code, (zonas.get(x.b.zones.code) ?? 0) + 1);
  console.log("   zonas:", [...zonas].sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${k}=${v}`).join(" "));
  // muestra aleatoria estable
  for (let i = 0; i < xs.length; i += Math.max(1, Math.floor(xs.length / 14))) {
    const { w, b } = xs[i];
    console.log(`   ${b.zones.code} N${b.athlete_levels.n} #${w.id} | ${String(w.description).replace(/\s+/g," ").slice(0,110)}`);
  }
}
