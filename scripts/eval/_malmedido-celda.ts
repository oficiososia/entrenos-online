/** Vuelca una celda entera (bloque = un nivel) con texto y métricas. SOLO LECTURA. */
import { readFileSync } from "node:fs";

const { workouts, blocks } = JSON.parse(
  readFileSync("scripts/eval/_malmedido-catalogo.json", "utf8"),
) as { workouts: any[]; blocks: any[] };

const B = new Map<number, any>(blocks.map((b: any) => [b.id, b]));

function resumenEstructura(st: any): string {
  const partes: string[] = [];
  const anda = (steps: any[], pre = "") => {
    for (const s of steps ?? []) {
      if (s.type === "repeat") {
        partes.push(`${pre}${s.reps}x(`);
        anda(s.children ?? [], pre + " ");
        partes.push(`${pre})`);
        continue;
      }
      const d =
        s.duration_s != null ? `${s.duration_s}s` : s.distance_m != null ? `${s.distance_m}m` : "SIN-MEDIDA";
      const z = s.type === "ramp" ? `${s.ramp_from?.zone ?? "?"}->${s.ramp_to?.zone ?? "?"}` : (s.target?.zone ?? "-");
      const so = s.send_off_s != null ? ` c/${s.send_off_s}s` : "";
      partes.push(`${pre}${s.type}:${d}:${z}${so}`);
    }
  };
  anda(st?.steps ?? []);
  return partes.join(" ");
}

for (const arg of process.argv.slice(2)) {
  const bid = Number(arg);
  const b = B.get(bid);
  const ws = workouts.filter((w: any) => w.block_id === bid).sort((a: any, c: any) => (a.variation_index ?? 0) - (c.variation_index ?? 0));
  console.log(
    `\n##### bloque ${bid} = ${b ? `${b.disciplines.code}·${b.zones.code}·${b.objectives.code}·N${b.athlete_levels.n}` : "?"} · ${ws.length} peldaños`,
  );
  for (const w of ws) {
    console.log(
      `  vi=${String(w.variation_index).padStart(2)} #${String(w.id).padStart(5)} st=${(w.structure_status ?? "").padEnd(7)} hard=${String(w.hardness ?? "—").slice(0, 6).padStart(6)} pz=${String(w.pieces ?? "—").padStart(3)} zона=${String(w.zone_amount ?? "—").padStart(6)} rec=${String(w.recovery_amount ?? "—").padStart(5)} lb=${String(w.longest_bout ?? "—").padStart(6)}`,
    );
    console.log(`        texto : ${String(w.description).replace(/\s+/g, " ")}`);
    console.log(`        estruc: ${resumenEstructura(w.structure)}`);
  }
}
