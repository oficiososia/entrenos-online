/**
 * LA SERIE SOLDADA.
 *
 * `6x8’ PZ4, subiendo puerto` tiene la estructura BIEN — `6x(interval 480s Z4)`,
 * seis vueltas — y aun así se guarda con `pieces = 1`, `longest_bout = 2880`,
 * `continuity = 1` y `hardness = 1`: el entreno más duro que la escala admite.
 *
 * La causa no es la estructura: es que la medida aplana las repeticiones y,
 * cuando la vuelta NO termina en un paso de descanso escrito, los seis trozos
 * quedan pegados uno detrás de otro y se leen como una sola tirada. El coach
 * escribió SEIS. El número dice UNA.
 *
 * Aquí se cuenta el alcance: cuántos entrenos tienen una repetición de más de
 * una vuelta sin descanso escrito dentro, y qué le pasa a sus piezas.
 *
 * SOLO LECTURA.
 */
import { readFileSync } from "node:fs";

const { workouts, blocks } = JSON.parse(
  readFileSync("scripts/eval/_malmedido-catalogo.json", "utf8"),
) as { workouts: any[]; blocks: any[] };

const B = new Map<number, any>(blocks.map((b: any) => [b.id, b]));
const co = (w: any) => {
  const b = B.get(w.block_id);
  return b ? `${b.disciplines.code}·${b.zones.code}·${b.objectives.code}·N${b.athlete_levels.n}` : `bloque ${w.block_id}`;
};

/** Vueltas que declara la estructura: producto de los `reps` de cada rama. */
function vueltasDeclaradas(st: any): number {
  let total = 0;
  const anda = (steps: any[], factor: number) => {
    for (const s of steps ?? []) {
      if (s.type === "repeat") {
        anda(s.children ?? [], factor * (s.reps ?? 1));
        continue;
      }
      if (s.type === "interval" || s.type === "ramp") total += factor;
    }
  };
  anda(st?.steps ?? [], 1);
  return total;
}

/** ¿Hay una repetición de >1 vuelta cuyos hijos NO incluyen ningún descanso? */
function repeticionSinDescanso(st: any): boolean {
  let hay = false;
  const anda = (steps: any[]) => {
    for (const s of steps ?? []) {
      if (s.type === "repeat") {
        if ((s.reps ?? 1) > 1 && !(s.children ?? []).some((c: any) => c.type === "rest")) hay = true;
        anda(s.children ?? []);
      }
    }
  };
  anda(st?.steps ?? []);
  return hay;
}

const conRepSinDescanso = workouts.filter((w: any) => repeticionSinDescanso(w.structure));

console.log(`entrenos del catálogo ................................. ${workouts.length}`);
console.log(`con una repetición de >1 vuelta SIN descanso escrito ... ${conRepSinDescanso.length}`);

const medibles = conRepSinDescanso.filter((w: any) => w.pieces != null);
const soldados = medibles.filter((w: any) => w.pieces < vueltasDeclaradas(w.structure));
console.log(`   de ellos, con métricas medidas ..................... ${medibles.length}`);
console.log(`   ...y con MENOS piezas que vueltas declara ........... ${soldados.length}`);
const aTope = soldados.filter((w: any) => (w.hardness ?? 0) >= 0.9995);
console.log(`   ...y además con la dureza AL TOPE .................. ${aTope.length}`);
const aUna = soldados.filter((w: any) => w.pieces === 1);
console.log(`   ...y además guardados con pieces = 1 ............... ${aUna.length}`);

const agrupa = (ws: any[]) => {
  const m = new Map<string, any[]>();
  for (const w of ws) {
    const k = co(w).split("·").slice(0, 3).join("·");
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(w);
  }
  return [...m].sort((a, b) => b[1].length - a[1].length);
};

console.log("\n── LOS SOLDADOS, por coordenada ──");
for (const [k, ws] of agrupa(soldados)) {
  const niveles = ws.map((w: any) => co(w).split("N")[1]).join(",");
  console.log(`  ${String(ws.length).padStart(3)}×  ${k}   niveles: ${niveles}`);
  for (const w of ws.slice(0, 4)) {
    console.log(
      `        #${w.id} vueltas=${vueltasDeclaradas(w.structure)} pieces=${w.pieces} lb=${w.longest_bout} cont=${String(w.continuity).slice(0, 5)} hard=${String(w.hardness).slice(0, 6)} · ${String(w.description).replace(/\s+/g, " ").slice(0, 62)}`,
    );
  }
  if (ws.length > 4) console.log(`        … y ${ws.length - 4} más`);
}

console.log("\n── LOS QUE NO SE SUELDAN (misma forma, piezas correctas): control ──");
const sanos = medibles.filter((w: any) => w.pieces >= vueltasDeclaradas(w.structure));
console.log(`  ${sanos.length} entrenos`);
for (const [k, ws] of agrupa(sanos).slice(0, 8)) {
  console.log(
    `  ${String(ws.length).padStart(3)}×  ${k}   ej #${ws[0].id} vueltas=${vueltasDeclaradas(ws[0].structure)} pieces=${ws[0].pieces} · ${String(ws[0].description).replace(/\s+/g, " ").slice(0, 52)}`,
  );
}
